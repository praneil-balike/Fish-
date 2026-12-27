import { describe, expect, it } from 'vitest';
import { createBotController, resetBotBrain, reconcileBots, clearBotTimers } from '../../src/server/bots/controller.js';

describe('bot controller lifecycle', () => {
  it('clears remembered requests and a pending timer on rematch', async () => {
    const bot = createBotController('B1', { difficulty:'Expert', seed:11 });
    bot.brain.observe({ type:'ask', actor:'A1', target:'B1', cardId:'S:2', success:false }, { viewerSeatId:'B1', hand:[] });
    expect(bot.brain.observedRequestCount()).toBe(1);
    let fired = false;
    bot.timer = setTimeout(() => { fired = true; }, 15);
    resetBotBrain(bot);
    expect(bot.brain.observedRequestCount()).toBe(0);
    await new Promise(resolve => setTimeout(resolve, 25));
    expect(fired).toBe(false);
  });
  it('discards a decision after its room is deleted or its action serial changes', async () => {
    const bot = createBotController('B1', { seed:7 });
    bot.brain.decide = () => ({ type:'game:ask', targetSeatId:'A1', cardId:'S:2' });
    const room = { state:{ phase:'PLAYING', gameId:'game', claim:null }, actionSerial:1,
      botOptions:{ delayMs:10 }, bots:new Map([['B1',bot]]), botErrors:[] };
    let dispatches = 0, present = true;
    const adapter = { getView:() => ({ phase:'PLAYING', gameId:'game' }), dispatch:() => dispatches++, isCurrent:() => present };
    reconcileBots(room, adapter);
    present = false;
    await new Promise(resolve => setTimeout(resolve, 20));
    expect(dispatches).toBe(0);
    present = true;
    reconcileBots(room, adapter);
    room.actionSerial++;
    await new Promise(resolve => setTimeout(resolve, 20));
    expect(dispatches).toBe(0);
    clearBotTimers(room);
  });
  it('only schedules a Fish counter when its reaction fits the six-second window', async () => {
    const bot = createBotController('B1', { seed:3 });
    bot.brain.decide = () => ({ type:'claim:call', kind:'FISH', halfSuitId:'S_LOW' });
    const room = { state:{ phase:'NO_FISH_GRACE', gameId:'game', claim:{ id:'claim' } }, actionSerial:1,
      botOptions:{ delayMs:15 }, bots:new Map([['B1',bot]]), botErrors:[] };
    let dispatches = 0;
    const adapter = { getView:() => ({ phase:'NO_FISH_GRACE', claim:{ id:'claim', deadlineWall:Date.now() + 100 } }),
      dispatch:() => dispatches++, isCurrent:() => true };
    reconcileBots(room, adapter);
    await new Promise(resolve => setTimeout(resolve, 25));
    expect(dispatches).toBe(1);
    room.actionSerial++;
    const tooLate = { ...adapter, getView:() => ({ phase:'NO_FISH_GRACE', claim:{ id:'claim', deadlineWall:Date.now() + 20 } }) };
    reconcileBots(room, tooLate);
    await new Promise(resolve => setTimeout(resolve, 25));
    expect(dispatches).toBe(1);
  });
});
