import { describe, expect, it } from 'vitest';
import { botConfig } from '../../src/server/bots/config.js';
import { createBotMemory, retentionProbability } from '../../src/server/bots/memory.js';

const observed = (cardId, success = true) => ({ type:'ask', actor:'A1', target:'B1', cardId, success });
const view = (seat = 'A2', hand = []) => ({ viewerSeatId: seat, hand });

describe('bot request memory', () => {
  it('uses exponential conditional survival by request count', () => {
    expect(retentionProbability(3, 3)).toBeCloseTo(0.5);
    expect(retentionProbability(6, 3)).toBeCloseTo(0.25);
    expect(retentionProbability(200, Infinity)).toBe(1);
    const oneRequest = retentionProbability(1, 3);
    expect(oneRequest ** 6).toBeCloseTo(retentionProbability(6, 3));
  });
  it('forgets once and never restores a missed observation without new evidence', () => {
    const samples = [0, 0.99, 0.99, 0.99], random = () => samples.shift() ?? 0.99;
    const memory = createBotMemory(botConfig('Beginner'), random);
    memory.observe(observed('S:2'), view());
    expect(memory.recall()).toHaveLength(1);
    memory.observe(observed('H:2'), view());
    expect(memory.recall()).toHaveLength(0);
    memory.observe(observed('D:2'), view());
    expect(memory.recall()).toHaveLength(0);
    expect(memory.requestCount()).toBe(3);
  });
  it('reinforces repeats and retains successful, relevant, direct observations longer', () => {
    const memory = createBotMemory(botConfig('Expert'), () => 0);
    const detailed = { ...observed('S:2'), owners: { 'S:2':'A1' } };
    memory.observe(detailed, view('A1', ['S:3']));
    memory.observe(detailed, view('A1', ['S:3']));
    expect(memory.recall()).toHaveLength(1);
    expect(memory.recall()[0].reinforcements).toBe(2);
    expect(memory.recall()[0]).not.toHaveProperty('owners');
    const directFactor = memory.recall()[0].retentionFactor;
    const failed = createBotMemory(botConfig('Expert'), () => 0);
    failed.observe(observed('S:2', false), view('A2'));
    expect(directFactor).toBeGreaterThan(failed.recall()[0].retentionFactor);
  });
  it('caps memory and removes resolved cards without changing request count', () => {
    const config = { ...botConfig('Expert'), maxMemoryRecords: 2 }, memory = createBotMemory(config, () => 0);
    for (const id of ['S:2','S:3','H:2']) memory.observe(observed(id), view());
    expect(memory.recall().map(record => record.cardId)).toEqual(['S:3','H:2']);
    memory.observe({ type:'resolve', halfSuitId:'S_LOW' }, view());
    expect(memory.recall().map(record => record.cardId)).toEqual(['H:2']);
    expect(memory.requestCount()).toBe(3);
  });
});
