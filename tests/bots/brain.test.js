import { describe, expect, it } from 'vitest';
import { createBotBrain } from '../../src/server/bots/brain.js';
import { BOT_PRESETS, seededRandom } from '../../src/server/bots/config.js';
import { snapshot } from '../../src/server/projection.js';
import { createRoom, startGame, expireReview, callClaim } from '../../src/shared/engine.js';
import { HALF_SUITS, SEAT_IDS } from '../../src/shared/cards.js';

function game() {
  const state = createRoom('bot-test', 'Host');
  state.seats.forEach((seat, index) => { seat.name = `Player ${index}`; seat.connected = true; seat.isBot = index !== 0; });
  return expireReview(startGame(state, 'A1', () => 0), { now:() => Infinity });
}

describe('information-isolated basic bot brain', () => {
  it('has five presets and reproducible independent randomness', () => {
    expect(Object.keys(BOT_PRESETS)).toEqual(['Beginner', 'Casual', 'Normal', 'Hard', 'Expert']);
    const first = seededRandom(42), second = seededRandom(42);
    expect([first(), first(), first()]).toEqual([second(), second(), second()]);
  });
  it('uses only the public/private projection to make a legal request', () => {
    const state = game(), actor = state.activeSeatId;
    const view = snapshot(state, actor);
    expect(view).not.toHaveProperty('owners'); expect(view).not.toHaveProperty('history');
    const guarded = new Proxy(view, { get(target, key) { if (key === 'owners' || key === 'history') throw Error('Hidden state read'); return target[key]; } });
    const action = createBotBrain({ random: () => 0.9 }).decide(guarded);
    expect(action.type).toBe('game:ask');
    expect(view.legalCards).toContain(action.cardId);
    expect(view.seats.find(seat => seat.id === action.targetSeatId)).toMatchObject({ count: 9 });
    expect(action.targetSeatId[0]).not.toBe(actor[0]);
  });
  it('keeps observations independent and submits only a guessed six-owner mapping', () => {
    let state = game(); const actor = 'B1';
    const first = createBotBrain({ random: () => 0.5 }), second = createBotBrain({ random: () => 0.5 });
    first.observe({ type:'ask', actor:'A1', target:'B1', cardId:'S:2', success:false });
    expect(first.observedRequestCount()).toBe(1); expect(second.observedRequestCount()).toBe(0);
    state = callClaim(state, actor, state.gameId, 'FISH', HALF_SUITS[0].id);
    const view = snapshot(state, actor), action = first.decide(view);
    expect(action).toMatchObject({ type:'claim:submit', claimId:state.claim.id });
    expect(Object.keys(action.mapping)).toEqual([...HALF_SUITS[0].cards]);
    expect(Object.values(action.mapping).every(id => id[0] === 'B')).toBe(true);
    for (const id of view.hand.filter(id => HALF_SUITS[0].cards.includes(id))) expect(action.mapping[id]).toBe(actor);
  });
  it('uses a remembered public transfer when assigning an unknown card', () => {
    let state = game(); const bot = createBotBrain({ difficulty:'Expert', random:() => 0.5 });
    const privateView = snapshot(state, 'B1');
    const cardId = HALF_SUITS[0].cards.find(id => !privateView.hand.includes(id));
    bot.observe({ type:'ask', actor:'B2', target:'A2', cardId, success:true }, privateView);
    state = callClaim(state, 'B1', state.gameId, 'FISH', HALF_SUITS[0].id);
    expect(bot.decide(snapshot(state, 'B1')).mapping[cardId]).toBe('B2');
  });
  it('handles a counter, inheritance, and forced declarations from snapshots', () => {
    let state = game(); state = callClaim(state, 'A1', state.gameId, 'NO_FISH', HALF_SUITS[0].id);
    expect(createBotBrain({ random: () => 0 }).decide(snapshot(state, 'B1'))).toMatchObject({ type:'claim:call', kind:'FISH', halfSuitId:HALF_SUITS[0].id });
    state = game(); state.activeSeatId = 'B1'; state.pendingTurnSeatId = 'B1';
    for (const id of Object.keys(state.owners)) if (state.owners[id] === 'B1') state.owners[id] = 'B2';
    const inherit = createBotBrain({ random: () => 0 }).decide(snapshot(state, 'B1'));
    expect(inherit.type).toBe('game:chooseInheritor'); expect(['B2','B3']).toContain(inherit.targetSeatId);
    state = game(); state.phase = 'FORCED_ENDGAME'; state.finalDeclarerSeatId = 'A2';
    for (const id of Object.keys(state.owners)) if (state.owners[id]?.[0] === 'B') state.owners[id] = 'A1';
    const forced = createBotBrain({ random: () => 0.4 }).decide(snapshot(state, 'A2'));
    expect(forced.type).toBe('endgame:submit');
    expect(Object.keys(forced.mapping)).toHaveLength(6);
    expect(Object.values(forced.mapping).every(id => SEAT_IDS.includes(id) && id[0] === 'A')).toBe(true);
  });
});
