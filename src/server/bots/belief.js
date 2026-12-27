import { CARD_BY_ID } from '../../shared/cards.js';
import { retentionProbability } from './memory.js';

const clamp = (value, minimum, maximum) => Math.max(minimum, Math.min(maximum, value));
const normalize = weights => {
  const total = Object.values(weights).reduce((sum, value) => sum + value, 0);
  return total > 0 ? Object.fromEntries(Object.entries(weights).map(([id, weight]) => [id, weight / total])) : {};
};

// Only an allowlisted per-seat snapshot and that bot's surviving observations
// enter this module. A remembered fact from an older request is soft evidence
// for imperfect bots: an unseen later transfer may have changed ownership.
export function estimateBeliefs(view, observations, config, requestCount) {
  const seats = view.seats.map(seat => seat.id), me = view.viewerSeatId;
  const counts = Object.fromEntries(view.seats.map(seat => [seat.id, seat.count]));
  const ownHand = new Set(view.hand);
  const activeSets = view.sets.filter(set => !view.resolved[set.id]);
  const activeCards = activeSets.flatMap(set => set.cards.map(card => card.id));
  const records = observations.filter(record => CARD_BY_ID[record.cardId] && activeCards.includes(record.cardId))
    .sort((a, b) => a.observedAtRequest - b.observedAtRequest);
  const perfectObservation = config.observationProbability === 1 && config.memoryHalfLife === Infinity;
  const cells = {};
  const setParticipation = Object.fromEntries(activeSets.map(set => [set.id, {}]));

  for (const record of records) {
    const setId = CARD_BY_ID[record.cardId].halfSuitId;
    if (!setParticipation[setId] || !counts[record.actor]) continue;
    const age = Math.max(0, requestCount - record.observedAtRequest);
    const halfLife = config.memoryHalfLife === Infinity ? Infinity : config.memoryHalfLife * record.retentionFactor;
    const strength = retentionProbability(age, halfLife);
    setParticipation[setId][record.actor] = Math.max(setParticipation[setId][record.actor] || 0, strength);
  }

  for (const cardId of activeCards) {
    if (ownHand.has(cardId)) { cells[cardId] = { fixed: me, weights: { [me]: 1 } }; continue; }
    const candidates = seats.filter(id => id !== me && counts[id] > 0);
    const weights = Object.fromEntries(candidates.map(id => [id, 1 + config.handSizeReasoningStrength * Math.max(0, counts[id] - 1)]));
    const evidence = records.filter(record => record.cardId === cardId);
    const latestSuccess = evidence.filter(record => record.success).at(-1);
    const exact = latestSuccess && (perfectObservation || latestSuccess.observedAtRequest === requestCount)
      && candidates.includes(latestSuccess.actor)
      && !evidence.some(record => !record.success && record.target === latestSuccess.actor && record.observedAtRequest > latestSuccess.observedAtRequest);
    if (exact) { cells[cardId] = { fixed: latestSuccess.actor, weights: { [latestSuccess.actor]: 1 } }; continue; }
    for (const record of evidence) {
      const age = Math.max(0, requestCount - record.observedAtRequest);
      const halfLife = config.memoryHalfLife === Infinity ? Infinity : config.memoryHalfLife * record.retentionFactor;
      const strength = retentionProbability(age, halfLife);
      if (record.success && weights[record.actor] !== undefined) weights[record.actor] *= 1 + 7 * strength;
      if (!record.success && weights[record.target] !== undefined) {
        if (perfectObservation || age === 0) delete weights[record.target];
        else weights[record.target] *= 1 - 0.75 * strength;
      }
    }
    const setId = CARD_BY_ID[cardId].halfSuitId;
    if (config.deductionIterations > 0) for (const [actor, strength] of Object.entries(setParticipation[setId])) {
      if (weights[actor] !== undefined && !evidence.some(record => record.actor === actor && record.cardId === cardId)) weights[actor] *= 1 + 0.35 * strength;
    }
    // Contradictory or stale observations must not make a live card ownerless.
    cells[cardId] = { fixed: null, weights: Object.keys(weights).length ? weights : Object.fromEntries(candidates.map(id => [id, 1])) };
  }

  // Public hand counts are hard capacities for known cards. Bounded passes
  // propagate singleton/cardinality constraints without exhaustive search.
  const passes = Math.min(12, Math.max(0, config.deductionIterations));
  for (let pass = 0; pass < passes; pass++) {
    let changed = false;
    const fixedCount = Object.fromEntries(seats.map(id => [id, 0]));
    for (const cell of Object.values(cells)) if (cell.fixed) fixedCount[cell.fixed]++;
    for (const id of seats) {
      const capacity = Math.max(0, counts[id] - fixedCount[id]);
      const possible = Object.entries(cells).filter(([, cell]) => !cell.fixed && cell.weights[id] !== undefined);
      if (capacity === 0 || capacity === possible.length) for (const [, cell] of possible) {
        if (capacity === 0) { delete cell.weights[id]; changed = true; }
        else { cell.fixed = id; cell.weights = { [id]: 1 }; changed = true; }
      }
    }
    for (const cell of Object.values(cells)) if (!cell.fixed && Object.keys(cell.weights).length === 1) {
      cell.fixed = Object.keys(cell.weights)[0]; changed = true;
    }
    if (!changed) break;
  }

  // Iterative proportional scaling nudges expected card totals toward the
  // public counts. It remains a lightweight marginal estimate, not a joint
  // Bayesian model or a claim of exact declaration confidence.
  const fixedCount = Object.fromEntries(seats.map(id => [id, 0]));
  for (const cell of Object.values(cells)) if (cell.fixed) fixedCount[cell.fixed]++;
  const remaining = Object.fromEntries(seats.map(id => [id, Math.max(0, counts[id] - fixedCount[id])]));
  const uncertain = Object.values(cells).filter(cell => !cell.fixed);
  for (const cell of uncertain) for (const id of Object.keys(cell.weights)) if (remaining[id] === 0) delete cell.weights[id];
  const scalingPasses = Math.min(8, Math.max(0, config.deductionIterations));
  for (let pass = 0; pass < scalingPasses; pass++) {
    const expected = Object.fromEntries(seats.map(id => [id, 0]));
    for (const cell of uncertain) for (const [id, probability] of Object.entries(normalize(cell.weights))) expected[id] += probability;
    for (const cell of uncertain) for (const id of Object.keys(cell.weights)) {
      const factor = expected[id] > 0 ? remaining[id] / expected[id] : 1;
      cell.weights[id] *= clamp(factor, 0.2, 5) ** config.handSizeReasoningStrength;
    }
  }
  return {
    cards: Object.fromEntries(Object.entries(cells).map(([cardId, cell]) => {
      const probabilities = cell.fixed ? { [cell.fixed]: 1 } : normalize(cell.weights);
      return [cardId, { knownOwner: cell.fixed, possibleOwners: Object.keys(probabilities), probabilities }];
    })),
    setParticipation
  };
}
