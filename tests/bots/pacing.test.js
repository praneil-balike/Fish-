import { afterEach, describe, expect, it, vi } from 'vitest';
import { botConfig, seededRandom } from '../../src/server/bots/config.js';
import { createBotController, reconcileBots, clearBotTimers } from '../../src/server/bots/controller.js';
import { sampleBotDelay } from '../../src/server/bots/pacing.js';
import { createBotBrain } from '../../src/server/bots/brain.js';

afterEach(() => vi.useRealTimers());

describe('readable bot pacing', () => {
  it('keeps ordinary asks between ten and sixty seconds with a lower-time bias', () => {
    const random = seededRandom(41), config = botConfig('Normal');
    const samples = Array.from({ length:10_000 }, () => sampleBotDelay('active', config, random));
    expect(Math.min(...samples)).toBeGreaterThanOrEqual(10_000);
    expect(Math.max(...samples)).toBeLessThanOrEqual(60_000);
    expect(samples.reduce((sum, value) => sum + value, 0) / samples.length).toBeLessThan(27_000);
    expect(sampleBotDelay('obvious', config, () => 0)).toBe(800);
    expect(sampleBotDelay('obvious', config, () => 1)).toBe(1_700);
    expect(sampleBotDelay('declaration', config, () => 0)).toBe(8_000);
    expect(sampleBotDelay('counter', config, () => 1)).toBe(5_200);
  });
  it('recognizes only a recently transferred card as an immediate re-ask', () => {
    const brain = createBotBrain({ random:() => 0 });
    const view = { phase:'PLAYING', activeSeatId:'B1', viewerSeatId:'B1', pendingTurnSeatId:null,
      hand:[], legalCards:['S:2'], seats:[{ id:'A1', count:9 }] };
    expect(brain.obviousReask(view)).toBeNull();
    brain.observe({ type:'ask', actor:'A1', target:'B1', cardId:'S:2', success:true }, view);
    expect(brain.obviousReask(view)).toEqual({ type:'game:ask', targetSeatId:'A1', cardId:'S:2' });
    brain.observe({ type:'ask', actor:'A2', target:'B2', cardId:'S:3', success:false }, view);
    brain.observe({ type:'ask', actor:'A2', target:'B2', cardId:'S:4', success:false }, view);
    expect(brain.obviousReask(view)).toBeNull();
  });
  it('waits to decide, but acts quickly on the obvious re-ask', () => {
    vi.useFakeTimers();
    const bot = createBotController('B1', { seed:7 });
    const action = { type:'game:ask', targetSeatId:'A1', cardId:'S:2' };
    const decide = vi.fn(() => action);
    bot.brain.decide = decide;
    const view = { phase:'PLAYING', gameId:'game', viewerSeatId:'B1', activeSeatId:'B1', pendingTurnSeatId:null,
      hand:[], legalCards:[], seats:[] };
    const room = { state:{ phase:'PLAYING', gameId:'game', claim:null }, actionSerial:1,
      botOptions:{}, bots:new Map([['B1',bot]]), botErrors:[] };
    const dispatch = vi.fn();
    const adapter = { getView:() => view, dispatch, isCurrent:() => true };
    reconcileBots(room, adapter);
    expect(decide).not.toHaveBeenCalled();
    vi.advanceTimersByTime(9_999);
    expect(dispatch).not.toHaveBeenCalled();
    vi.advanceTimersByTime(50_001);
    expect(dispatch).toHaveBeenCalledTimes(1);
    bot.brain.obviousReask = () => action;
    reconcileBots(room, adapter);
    vi.advanceTimersByTime(1_700);
    expect(dispatch).toHaveBeenCalledTimes(2);
    clearBotTimers(room);
  });
  it('keeps one declaration thought across public asks and evaluates when ready', () => {
    vi.useFakeTimers();
    const bot = createBotController('B1', { seed:11 });
    const decide = vi.fn(() => ({ type:'claim:call', kind:'FISH', halfSuitId:'S_LOW' }));
    bot.brain.decide = decide;
    const view = { phase:'PLAYING', gameId:'game', viewerSeatId:'B1', activeSeatId:'A1', pendingTurnSeatId:null, seats:[] };
    const room = { state:{ phase:'PLAYING', gameId:'game', claim:null }, actionSerial:1,
      botOptions:{}, bots:new Map([['B1',bot]]), botErrors:[] };
    const dispatch = vi.fn(), adapter = { getView:() => view, dispatch, isCurrent:() => true };
    reconcileBots(room, adapter);
    const timer = bot.timer;
    room.actionSerial++;
    reconcileBots(room, adapter);
    expect(bot.timer).toBe(timer);
    expect(decide).not.toHaveBeenCalled();
    vi.advanceTimersByTime(24_000);
    expect(decide).toHaveBeenCalledTimes(1);
    expect(dispatch).toHaveBeenCalledTimes(1);
    clearBotTimers(room);
  });
});
