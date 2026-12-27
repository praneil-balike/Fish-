import { describe, expect, it } from 'vitest';
import { botConfig } from '../../src/server/bots/config.js';
import { estimateBeliefs } from '../../src/server/bots/belief.js';

const seat = (id, count) => ({ id, team:id[0], count });
const view = (cards = ['S:2','S:3','S:4'], counts = { A1:0, A2:1, A3:0, B1:1, B2:1, B3:0 }, hand = []) => ({
  viewerSeatId:'A1', hand, seats:Object.entries(counts).map(([id, count]) => seat(id, count)),
  sets:[{ id:'S_LOW', cards:cards.map(id => ({ id })) }], resolved:{}
});
const record = (cardId, actor, target, success, observedAtRequest = 1) => ({ cardId, actor, target, success, observedAtRequest, retentionFactor:1, reinforcements:1 });

describe('information-isolated ownership beliefs', () => {
  it('treats the bot hand as exact and excludes empty seats', () => {
    const input = view(['S:2','S:3'], { A1:1, A2:0, A3:0, B1:1, B2:0, B3:0 }, ['S:2']);
    const result = estimateBeliefs(input, [], botConfig('Normal'), 0);
    expect(result.cards['S:2']).toEqual({ knownOwner:'A1', possibleOwners:['A1'], probabilities:{ A1:1 } });
    expect(result.cards['S:3']).toEqual({ knownOwner:'B1', possibleOwners:['B1'], probabilities:{ B1:1 } });
  });
  it('knows a just observed transfer but treats older transfers as uncertain for Normal', () => {
    const input = view(); const observed = [record('S:2','B1','A2',true,3)];
    expect(estimateBeliefs(input, observed, botConfig('Normal'), 3).cards['S:2'].knownOwner).toBe('B1');
    const older = estimateBeliefs(input, observed, botConfig('Normal'), 4).cards['S:2'];
    expect(older.knownOwner).toBe(null);
    expect(older.probabilities.B1).toBeGreaterThan(older.probabilities.B2);
  });
  it('uses the latest transfer for Expert and never resurrects unobserved events', () => {
    const input = view(); const remembered = [record('S:2','A2','B1',true,1), record('S:2','B2','A2',true,3)];
    const result = estimateBeliefs(input, remembered, botConfig('Expert'), 5);
    expect(result.cards['S:2'].knownOwner).toBe('B2');
    expect(estimateBeliefs(input, [], botConfig('Expert'), 5).cards['S:2'].knownOwner).toBe(null);
  });
  it('eliminates a just-failed target without naming the requester’s other set card', () => {
    const input = view(); const remembered = [record('S:2','B1','B2',false,2)];
    const result = estimateBeliefs(input, remembered, botConfig('Normal'), 2);
    expect(result.cards['S:2'].possibleOwners).not.toContain('B2');
    expect(result.setParticipation.S_LOW.B1).toBeGreaterThan(0);
    expect(result.cards['S:3'].knownOwner).not.toBe('B1');
    expect(result.cards['S:4'].knownOwner).not.toBe('B1');
  });
  it('propagates a public capacity after a known transfer', () => {
    const input = view(['S:2','S:3'], { A1:0, A2:0, A3:0, B1:1, B2:1, B3:0 });
    const result = estimateBeliefs(input, [record('S:2','B1','A2',true,1)], botConfig('Expert'), 2);
    expect(result.cards['S:2'].knownOwner).toBe('B1');
    expect(result.cards['S:3'].knownOwner).toBe('B2');
  });
});
