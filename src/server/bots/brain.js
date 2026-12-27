import { botConfig, DEFAULT_BOT_DIFFICULTY, newBotRandom } from './config.js';
import { createBotMemory } from './memory.js';
import { estimateBeliefs } from './belief.js';
import { chooseDeclaration, chooseRequest } from './strategy.js';

const choice = (items, random) => items[Math.min(items.length - 1, Math.floor(random() * items.length))];
const openSets = view => view.sets.filter(set => !view.resolved[set.id]);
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

export function createBotBrain({ difficulty = DEFAULT_BOT_DIFFICULTY, config = botConfig(difficulty), random = newBotRandom() } = {}) {
  const memory = createBotMemory(config, random);
  const beliefs = view => estimateBeliefs(view, memory.recall(), config, memory.requestCount());
  return {
    difficulty,
    observe(event, view) { memory.observe(event, view); },
    observedRequestCount() { return memory.requestCount(); },
    recall() { return memory.recall(); },
    obviousReask(view) {
      if (view.phase !== 'PLAYING' || view.activeSeatId !== view.viewerSeatId || view.pendingTurnSeatId) return null;
      const recent = memory.recall().filter(record => record.success && record.target === view.viewerSeatId
        && memory.requestCount() - record.observedAtRequest <= 1
        && view.legalCards?.includes(record.cardId)
        && view.seats?.some(seat => seat.id === record.actor && seat.count > 0));
      const last = recent.at(-1);
      return last ? { type:'game:ask', targetSeatId:last.actor, cardId:last.cardId } : null;
    },
    decide(view) {
      const me = view.viewerSeatId, team = me[0];
      if (view.phase === 'PLAYING') {
        if (view.pendingTurnSeatId === me) {
          const teammates = view.seats.filter(seat => seat.team === team && seat.id !== me && seat.count > 0);
          return teammates.length ? { type: 'game:chooseInheritor', targetSeatId: choice(teammates, random).id } : null;
        }
        const active = view.activeSeatId === me;
        const belief = beliefs(view);
        const declaration = chooseDeclaration(view, belief, config, random, { active, mustCall: active && !view.legalCards.length });
        if (declaration) return declaration;
        if (!active) return null;
        const opponents = view.seats.filter(seat => seat.team !== team && seat.count > 0);
        if (!opponents.length) return null;
        return chooseRequest(view, belief, config, random);
      }
      if (view.phase === 'NO_FISH_GRACE') {
        if (view.claim.claimantSeatId[0] === team) return null;
        const belief = beliefs(view);
        return chooseDeclaration(view, belief, config, random, { counterSetId:view.claim.halfSuitId, active:true });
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
