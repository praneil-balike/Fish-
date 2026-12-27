import { describe, expect, it } from 'vitest';
import { botConfig } from '../../src/server/bots/config.js';
import { snapshot } from '../../src/server/projection.js';
import { addBot, configureBot, configureBots, createRoom, fillBots, removeBot, shuffleTeams, startGame, rematch } from '../../src/shared/engine.js';
import { DEFAULT_BOT_SLIDERS } from '../../src/shared/bot-options.js';

describe('bot lobby settings', () => {
  it('validates presets and all seven Custom values', () => {
    expect(() => botConfig('Impossible')).toThrow();
    expect(() => botConfig('Custom', { ...DEFAULT_BOT_SLIDERS, speed:101 })).toThrow();
    expect(() => botConfig('Custom', { ...DEFAULT_BOT_SLIDERS, speed:22.5 })).toThrow();
    expect(() => botConfig('Custom', { memory:50 })).toThrow();
    expect(botConfig('Custom', { ...DEFAULT_BOT_SLIDERS, speed:100 }).speedBias).toBeGreaterThan(botConfig('Custom', { ...DEFAULT_BOT_SLIDERS, speed:0 }).speedBias);
    expect(botConfig('Custom', { ...DEFAULT_BOT_SLIDERS, speed:100 }).askDelayRangeMs).toEqual([10_000, 60_000]);
    expect(botConfig('Custom', { ...DEFAULT_BOT_SLIDERS, memory:100 }).memoryHalfLife).toBe(Infinity);
  });
  it('fills open seats atomically and preserves bot settings through shuffle and rematch', () => {
    let room = createRoom('settings', 'Host');
    expect(() => fillBots(room, 'B1')).toThrow();
    room = addBot(room, 'A1', 'B1', undefined, 'Hard');
    room = fillBots(room, 'A1', 'Casual');
    expect(room.seats.filter(seat => seat.isBot)).toHaveLength(5);
    expect(room.seats.find(seat => seat.id === 'B1').botDifficulty).toBe('Hard');
    expect(room.seats.find(seat => seat.id === 'A2').botDifficulty).toBe('Casual');
    room = configureBots(room, 'A1', 'Expert');
    room = configureBot(room, 'A1', 'B1', 'Custom', DEFAULT_BOT_SLIDERS);
    expect(snapshot(room, 'A1').seats.find(seat => seat.id === 'B1').botSliders).toEqual(DEFAULT_BOT_SLIDERS);
    room = shuffleTeams(room, 'A1', () => 0);
    expect(room.seats.find(seat => seat.name === 'Bubbles').botDifficulty).toBe('Custom');
    room.seats.find(seat => seat.id === room.hostSeatId).connected = true;
    room = startGame(room, room.hostSeatId, () => 0);
    room.phase = 'GAME_OVER';
    room = rematch(room, room.hostSeatId);
    expect(room.seats.find(seat => seat.name === 'Bubbles').botDifficulty).toBe('Custom');
  });
  it('clears settings when a bot is removed', () => {
    let room = createRoom('remove', 'Host');
    room = addBot(room, 'A1', 'B1');
    room = removeBot(room, 'A1', 'B1');
    expect(room.seats.find(seat => seat.id === 'B1')).toMatchObject({ name:null, isBot:false, botDifficulty:null, botSliders:null });
  });
});
