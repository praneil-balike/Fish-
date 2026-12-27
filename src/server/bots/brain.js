import { botConfig, DEFAULT_BOT_DIFFICULTY, newBotRandom } from './config.js';
import { createBotMemory } from './memory.js';
import { estimateBeliefs } from './belief.js';

const choice = (items, random) => items[Math.min(items.length - 1, Math.floor(random() * items.length))];
const openSets = view => view.sets.filter(set => !view.resolved[set.id]);
const myCardsIn = (view, set) => set.cards.filter(card => view.hand.includes(card.id));
const otherPlayers = (view, team) => view.seats.filter(seat => seat.team === team && seat.count > 0);

function guessOwners(view, set, team, random, belief, config) {
  const candidates = otherPlayers(view, team);
  return Object.fromEntries(set.cards.map(card => [card.id,
    team === view.viewerSeatId[0] && view.hand.includes(card.id)
      ? view.viewerSeatId
      : (() => {
        const probabilities = belief.cards[card.id]?.probabilities || {};
        const bestProbability = Math.max(...candidates.map(seat => probabilities[seat.id] || 0));
        const best = candidates.filter(seat => (probabilities[seat.id] || 0) === bestProbability);
        return choice(random() < config.probabilityNoise ? candidates : best, random).id;
      })()
  ]));
}

function chooseDeclaration(view, random) {
  const sets = openSets(view);
  if (!sets.length) return null;
  const complete = sets.find(set => myCardsIn(view, set).length === 6);
  if (complete) return { type: 'claim:call', kind: 'FISH', halfSuitId: complete.id };
  const noFishSets = sets.filter(set => myCardsIn(view, set).length === 0);
  if (noFishSets.length && random() < 0.2) return { type: 'claim:call', kind: 'NO_FISH', halfSuitId: choice(noFishSets, random).id };
  const represented = sets.filter(set => myCardsIn(view, set).length > 0);
  return { type: 'claim:call', kind: 'FISH', halfSuitId: choice(represented.length ? represented : sets, random).id };
}

export function createBotBrain({ difficulty = DEFAULT_BOT_DIFFICULTY, random = newBotRandom() } = {}) {
  const config = botConfig(difficulty);
  const memory = createBotMemory(config, random);
  const beliefs = view => estimateBeliefs(view, memory.recall(), config, memory.requestCount());
  return {
    difficulty,
    observe(event, view) { memory.observe(event, view); },
    observedRequestCount() { return memory.requestCount(); },
    recall() { return memory.recall(); },
    decide(view) {
      const me = view.viewerSeatId, team = me[0];
      if (view.phase === 'PLAYING') {
        if (view.pendingTurnSeatId === me) {
          const teammates = view.seats.filter(seat => seat.team === team && seat.id !== me && seat.count > 0);
          return teammates.length ? { type: 'game:chooseInheritor', targetSeatId: choice(teammates, random).id } : null;
        }
        if (view.activeSeatId !== me) return null;
        const opponents = view.seats.filter(seat => seat.team !== team && seat.count > 0);
        const shouldDeclare = !view.legalCards.length || random() < 0.12 * config.declarationAwareness;
        if (shouldDeclare) return chooseDeclaration(view, random);
        if (!opponents.length) return null;
        return { type: 'game:ask', targetSeatId: choice(opponents, random).id, cardId: choice(view.legalCards, random) };
      }
      if (view.phase === 'NO_FISH_GRACE') {
        if (view.claim.claimantSeatId[0] === team) return null;
        const set = view.sets.find(item => item.id === view.claim.halfSuitId);
        return random() < (myCardsIn(view, set).length === 6 ? 1 : 0.25 * config.declarationAwareness)
          ? { type: 'claim:call', kind: 'FISH', halfSuitId: set.id } : null;
      }
      if (view.phase === 'DECLARING' && view.claim.claimantSeatId === me) {
        const set = view.sets.find(item => item.id === view.claim.halfSuitId);
        return { type: 'claim:submit', claimId: view.claim.id, mapping: guessOwners(view, set, view.claim.assertedTeamId, random, beliefs(view), config) };
      }
      if (view.phase === 'FORCED_ENDGAME') {
        if (!view.seats.some(seat => seat.team === team && seat.count > 0)) return null;
        if (!view.finalDeclarerSeatId) return { type: 'endgame:volunteer' };
        if (view.finalDeclarerSeatId !== me) return null;
        const set = choice(openSets(view), random);
        return set ? { type: 'endgame:submit', halfSuitId: set.id, mapping: guessOwners(view, set, team, random, beliefs(view), config) } : null;
      }
      return null;
    }
  };
}
