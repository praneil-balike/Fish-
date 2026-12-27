import { CARD_BY_ID } from '../../shared/cards.js';

const clamp = (value, lower, upper) => Math.max(lower, Math.min(upper, value));
const choice = (items, random) => items[Math.min(items.length - 1, Math.floor(random() * items.length))];

export function stableSoftmax(scores, temperature = 1) {
  if (!scores.length) return [];
  const scale = Math.max(0.05, temperature);
  const maximum = Math.max(...scores);
  const weights = scores.map(score => Math.exp((score - maximum) / scale));
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  return weights.map(weight => weight / total);
}

export function scoreLegalRequests(view, belief, config) {
  const opponents = view.seats.filter(seat => seat.team !== view.viewerSeatId[0] && seat.count > 0);
  const ownCount = Object.fromEntries(view.sets.map(set => [set.id, set.cards.filter(card => view.hand.includes(card.id)).length]));
  const otherTeam = view.viewerSeatId[0] === 'A' ? 'B' : 'A';
  const urgency = (view.scores[view.viewerSeatId[0]] >= 4 ? 1 : 0) + (view.scores[otherTeam] >= 4 ? 0.5 : 0);
  const weights = config.requestWeights;
  return view.legalCards.flatMap(cardId => opponents.map(target => {
    const probability = clamp(belief.cards[cardId]?.probabilities[target.id] || 0, 0, 1);
    const setId = CARD_BY_ID[cardId].halfSuitId;
    const progress = ownCount[setId] / 6;
    const information = probability <= 0 || probability >= 1 ? 0 : -(probability * Math.log2(probability) + (1 - probability) * Math.log2(1 - probability));
    const score = weights.success * probability + weights.setProgress * progress + weights.information * information
      + weights.turnControl * probability + weights.disclosure * progress + weights.urgency * urgency * (probability + progress) / 2;
    return { type:'game:ask', cardId, targetSeatId:target.id, score, successProbability:probability };
  }));
}

export function chooseRequest(view, belief, config, random) {
  const actions = scoreLegalRequests(view, belief, config);
  if (!actions.length) return null;
  const command = action => ({ type:'game:ask', cardId:action.cardId, targetSeatId:action.targetSeatId });
  if (random() < config.randomMoveProbability) return command(choice(actions, random));
  const probabilities = stableSoftmax(actions.map(action => action.score), config.temperature);
  const draw = random(); let cumulative = 0;
  for (let index = 0; index < actions.length; index++) {
    cumulative += probabilities[index];
    if (draw < cumulative || index === actions.length - 1) return command(actions[index]);
  }
}

// Fréchet/union lower bound for all six owners being right. This does not
// multiply six marginals as though their owners were independent.
export function evaluateDeclaration(view, belief, set, kind) {
  const assertedTeam = kind === 'FISH' ? view.viewerSeatId[0] : view.viewerSeatId[0] === 'A' ? 'B' : 'A';
  const candidates = view.seats.filter(seat => seat.team === assertedTeam && seat.count > 0);
  const mapping = {}, marginals = [];
  for (const card of set.cards) {
    const probabilities = belief.cards[card.id]?.probabilities || {};
    const bestProbability = Math.max(0, ...candidates.map(seat => probabilities[seat.id] || 0));
    const selected = candidates.find(seat => (probabilities[seat.id] || 0) === bestProbability);
    if (!selected) return { kind, halfSuitId:set.id, mapping:{}, confidence:0 };
    mapping[card.id] = selected.id;
    marginals.push(bestProbability);
  }
  const confidence = clamp(1 - marginals.reduce((sum, probability) => sum + (1 - probability), 0), 0, Math.min(...marginals));
  return { kind, halfSuitId:set.id, mapping, confidence };
}

export function chooseDeclaration(view, belief, config, random, { mustCall = false, active = false, counterSetId = null } = {}) {
  const open = view.sets.filter(set => !view.resolved[set.id] && (!counterSetId || set.id === counterSetId));
  if (!open.length) return null;
  if (!mustCall && random() >= config.declarationAwareness) return null;
  const candidates = open.flatMap(set => {
    const fish = evaluateDeclaration(view, belief, set, 'FISH');
    const noFish = !counterSetId && set.cards.every(card => !view.hand.includes(card.id))
      ? evaluateDeclaration(view, belief, set, 'NO_FISH') : null;
    return noFish ? [fish, noFish] : [fish];
  });
  candidates.sort((a, b) => b.confidence - a.confidence);
  const ownTeam = view.viewerSeatId[0], otherTeam = ownTeam === 'A' ? 'B' : 'A';
  const urgency = view.scores[ownTeam] >= 4 || view.scores[otherTeam] >= 4;
  const threshold = candidate => (candidate.kind === 'FISH' ? config.fishConfidenceThreshold : config.noFishConfidenceThreshold)
    - (urgency ? config.riskTolerance * 0.12 : 0);
  const confident = candidates.find(candidate => candidate.confidence >= threshold(candidate));
  if (confident) return { type:'claim:call', kind:confident.kind, halfSuitId:confident.halfSuitId };
  if (mustCall || (active && random() < config.riskTolerance * 0.08)) {
    const plausible = candidates.filter(candidate => candidate.confidence >= candidates[0].confidence - 0.15);
    const selected = choice(plausible, random);
    return { type:'claim:call', kind:selected.kind, halfSuitId:selected.halfSuitId };
  }
  return null;
}
