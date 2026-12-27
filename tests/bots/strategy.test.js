import { describe, expect, it } from 'vitest';
import { botConfig } from '../../src/server/bots/config.js';
import { stableSoftmax, scoreLegalRequests, chooseRequest, evaluateDeclaration, chooseDeclaration } from '../../src/server/bots/strategy.js';
import { HALF_SUITS, SEAT_IDS } from '../../src/shared/cards.js';

const set = HALF_SUITS[0];
const seats = SEAT_IDS.map(id => ({ id, team:id[0], count:9 }));
const view = (hand = ['S:2']) => ({ viewerSeatId:'A1', hand, seats, sets:[{ ...set, cards:set.cards.map(id => ({ id })) }], resolved:{},
  legalCards:set.cards.filter(id => !hand.includes(id)), scores:{ A:0, B:0 } });
const belief = probabilities => ({ cards:Object.fromEntries(set.cards.map(id => [id, { probabilities:probabilities[id] || { A1:1 } }])) });

describe('bot strategy', () => {
  it('uses numerically stable softmax with adjustable temperature', () => {
    const probabilities = stableSoftmax([10000, 9999, -10000], 1);
    expect(probabilities.every(Number.isFinite)).toBe(true);
    expect(probabilities.reduce((sum, value) => sum + value, 0)).toBeCloseTo(1);
    expect(probabilities[0]).toBeGreaterThan(probabilities[1]);
    expect(stableSoftmax([2, 1], 0.2)[0]).toBeGreaterThan(stableSoftmax([2, 1], 2)[0]);
  });
  it('scores every legal card-target pair and favors a plausible hit', () => {
    const input = view(), probabilities = Object.fromEntries(set.cards.map(id => [id, { B1:id === 'S:3' ? .95 : .2, B2:id === 'S:3' ? .05 : .8, B3:0 }]));
    const config = { ...botConfig('Normal'), randomMoveProbability:0, temperature:0.05,
      requestWeights:{ success:1, setProgress:0, information:0, turnControl:0, disclosure:0, urgency:0 } };
    const scored = scoreLegalRequests(input, belief(probabilities), config);
    expect(scored).toHaveLength(input.legalCards.length * 3);
    expect(scored.find(action => action.cardId === 'S:3' && action.targetSeatId === 'B1').score).toBeCloseTo(.95);
    expect(chooseRequest(input, belief(probabilities), config, () => .5)).toMatchObject({ type:'game:ask', cardId:'S:3', targetSeatId:'B1' });
  });
  it('uses a conservative six-owner confidence bound without multiplying marginals', () => {
    const high = belief(Object.fromEntries(set.cards.map(id => [id, { A1:.9, A2:.1 }])));
    const estimate = evaluateDeclaration(view(set.cards), high, view(set.cards).sets[0], 'FISH');
    expect(estimate.confidence).toBeCloseTo(.4);
    expect(estimate.confidence).toBeLessThan(.9 ** 6);
    expect(chooseDeclaration(view(set.cards), high, botConfig('Normal'), () => 0, { active:false })).toBe(null);
  });
  it('can miss a certain call and can make a forced speculative call', () => {
    const input = view(), certain = belief(Object.fromEntries(set.cards.map(id => [id, { A1:1 }])));
    expect(chooseDeclaration(input, certain, botConfig('Normal'), () => .99, { active:true })).toBe(null);
    const uncertain = belief(Object.fromEntries(set.cards.map(id => [id, { B1:.34, B2:.33, B3:.33 }])));
    expect(chooseDeclaration(input, uncertain, botConfig('Normal'), () => .5, { mustCall:true })).toMatchObject({ type:'claim:call', halfSuitId:set.id });
  });
});
