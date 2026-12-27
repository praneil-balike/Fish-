import { describe, expect, it } from 'vitest';
import { createBotBrain } from '../../src/server/bots/brain.js';
import { seededRandom } from '../../src/server/bots/config.js';
import { snapshot } from '../../src/server/projection.js';
import { createRoom, startGame, ask, chooseInheritor, callClaim, expireGrace, submitClaim, volunteer, submitForced, assertInvariants, scores } from '../../src/shared/engine.js';
import { SEAT_IDS } from '../../src/shared/cards.js';

function simulate(seed) {
  let state = createRoom('simulated', 'Bot A1');
  state.seats.forEach(seat => { seat.name = `Bot ${seat.id}`; seat.connected = true; seat.isBot = true; });
  const dealRandom = seededRandom(seed), brains = new Map(SEAT_IDS.map((id, index) => [id, createBotBrain({ random:seededRandom(seed + index + 1) })]));
  state = startGame(state, 'A1', maximum => Math.floor(dealRandom() * maximum));
  let actions = 0;
  while (state.phase !== 'GAME_OVER' && actions < 1000) {
    let actor, action;
    if (state.phase === 'PLAYING') {
      actor = state.pendingTurnSeatId || state.activeSeatId;
      action = brains.get(actor).decide(snapshot(state, actor));
    } else if (state.phase === 'NO_FISH_GRACE') {
      for (const id of SEAT_IDS.filter(id => id[0] !== state.claim.claimantSeatId[0])) {
        const candidate = brains.get(id).decide(snapshot(state, id));
        if (candidate) { actor = id; action = candidate; break; }
      }
      if (!action) { state = expireGrace(state, state.claim.id, { now:() => Infinity, wall:() => Date.now() + 6001 }); actions++; continue; }
    } else if (state.phase === 'DECLARING') {
      actor = state.claim.claimantSeatId;
      action = brains.get(actor).decide(snapshot(state, actor));
    } else if (state.phase === 'FORCED_ENDGAME') {
      actor = state.finalDeclarerSeatId || state.seats.find(seat => seat.count !== 0 && Object.values(state.owners).includes(seat.id))?.id;
      action = brains.get(actor).decide(snapshot(state, actor));
    }
    if (!action) throw Error(`Bot stuck in ${state.phase} as ${actor}`);
    switch (action.type) {
      case 'game:ask': state = ask(state, actor, state.gameId, action.targetSeatId, action.cardId); break;
      case 'game:chooseInheritor': state = chooseInheritor(state, actor, state.gameId, action.targetSeatId); break;
      case 'claim:call': state = callClaim(state, actor, state.gameId, action.kind, action.halfSuitId); break;
      case 'claim:submit': state = submitClaim(state, actor, state.gameId, action.claimId, action.mapping); break;
      case 'endgame:volunteer': state = volunteer(state, actor, state.gameId); break;
      case 'endgame:submit': state = submitForced(state, actor, state.gameId, action.halfSuitId, action.mapping); break;
      default: throw Error(`Unsupported bot action ${action.type}`);
    }
    expect(assertInvariants(state)).toBe(true);
    actions++;
  }
  return { state, actions };
}

describe('accelerated basic bot games', () => {
  it('finishes seeded all-bot tables through the existing engine', () => {
    for (const seed of [1, 7, 42, 13579]) {
      const { state, actions } = simulate(seed);
      expect(state.phase).toBe('GAME_OVER');
      expect(Math.max(...Object.values(scores(state)))).toBe(5);
      expect(actions).toBeLessThan(1000);
    }
  });
});
