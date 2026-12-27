import { describe, expect, it } from 'vitest';
import { CARDS, HALF_SUITS, SEAT_IDS, CARD_BY_ID } from '../src/shared/cards.js';
import { createRoom, joinSeat, addBot, removeBot, shuffleTeams, startGame, readyForPlay, expireReview, HAND_REVIEW_MS, ask, legalCards, callClaim, submitClaim, expireGrace, volunteer, submitForced, chooseInheritor, scores, count, assertInvariants, rematch } from '../src/shared/engine.js';

const clock = (ms = 1000) => ({ now: () => ms, wall: () => 1_700_000_000_000 + ms });
function game() { let s = createRoom('room', 'Host'); s.seats.forEach((x, i) => { x.name = `P${i}`; x.connected = true; }); return expireReview(startGame(s, 'A1', () => 0, clock()), clock(HAND_REVIEW_MS + 1000)); }
const actual = (s, setId) => Object.fromEntries(HALF_SUITS.find(x => x.id === setId).cards.map(id => [id, s.owners[id]]));
const mapped = (setId, owner) => Object.fromEntries(HALF_SUITS.find(x => x.id === setId).cards.map(id => [id, owner]));
function distribute(s, bySet) { for (const [setId, owner] of Object.entries(bySet)) for (const id of HALF_SUITS.find(x => x.id === setId).cards) s.owners[id] = owner; return s; }
function resolveWith(s, actor, setId, mapping, kind = 'FISH') { s = callClaim(s, actor, s.gameId, kind, setId, clock()); if (kind === 'NO_FISH') s = expireGrace(s, s.claim.id, clock(7000)); return submitClaim(s, actor, s.gameId, s.claim.id, mapping, clock(7000)); }

describe('hand review after the deal', () => {
  const dealt = () => { const room = createRoom('review', 'Host'); room.seats.forEach((x, i) => { x.name = `P${i}`; x.connected = true; }); return startGame(room, 'A1', () => 0, clock()); };
  it('deals private hands but blocks asks and declarations while reviewing', () => {
    const s = dealt();
    expect(s.phase).toBe('REVIEWING');
    expect(SEAT_IDS.map(id => count(s, id))).toEqual([9,9,9,9,9,9]);
    expect(s.reviewDeadlineMono).toBe(1000 + HAND_REVIEW_MS);
    expect(s.reviewReadySeatIds).toEqual([]);
    expect(legalCards(s, s.activeSeatId)).toEqual([]);
    expect(() => ask(s, s.activeSeatId, s.gameId, 'B1', 'S:2')).toThrow();
    expect(() => callClaim(s, 'A1', s.gameId, 'FISH', 'S_LOW', clock())).toThrow();
    expect(assertInvariants(s)).toBe(true);
  });
  it('begins as soon as all six are ready and rejects duplicate or stale marks', () => {
    let s = dealt();
    expect(() => readyForPlay(s, 'A1', 'stale', clock())).toThrow();
    s = readyForPlay(s, 'A1', s.gameId, clock());
    expect(() => readyForPlay(s, 'A1', s.gameId, clock())).toThrow();
    for (const id of SEAT_IDS.slice(1)) s = readyForPlay(s, id, s.gameId, clock());
    expect(s.phase).toBe('PLAYING'); expect(s.reviewDeadlineWall).toBe(null); expect(s.reviewReadySeatIds).toEqual([]);
    expect(legalCards(s, s.activeSeatId).length).toBeGreaterThan(0);
  });
  it('opens at the exact 2.5 minute boundary with absent players', () => {
    let s = dealt();
    expect(expireReview(s, clock(1000 + HAND_REVIEW_MS - 1))).toBe(s);
    s = expireReview(s, clock(1000 + HAND_REVIEW_MS));
    expect(s.phase).toBe('PLAYING');
    expect(expireReview(s, clock(1000 + HAND_REVIEW_MS + 1))).toBe(s);
  });
  it('counts bot seats as ready from the deal', () => {
    const room = createRoom('review-bots', 'Host'); room.seats[0].connected = true;
    for (const id of SEAT_IDS.slice(1)) { const player = room.seats.find(x => x.id === id); player.name = id; player.connected = true; player.isBot = true; }
    let s = startGame(room, 'A1', () => 0, clock());
    expect(s.reviewReadySeatIds).toEqual(SEAT_IDS.slice(1));
    s = readyForPlay(s, 'A1', s.gameId, clock());
    expect(s.phase).toBe('PLAYING');
  });
});

describe('bot seat infrastructure', () => {
  it('lets only the host add or remove a bot in an open lobby seat', () => {
    let s = createRoom('bots', 'Host');
    expect(() => addBot(s, 'B1', 'B1')).toThrow();
    s = addBot(s, 'A1', 'B1', 'Mackerel');
    expect(s.seats.find(x => x.id === 'B1')).toMatchObject({ name: 'Mackerel', connected: true, isBot: true });
    expect(() => joinSeat(s, 'B1', 'Human')).toThrow();
    expect(() => removeBot(s, 'B1', 'B1')).toThrow();
    s = removeBot(s, 'A1', 'B1');
    expect(s.seats.find(x => x.id === 'B1')).toMatchObject({ name: null, connected: false, isBot: false });
    expect(joinSeat(s, 'B1', 'Human').seats.find(x => x.id === 'B1').isBot).toBe(false);
  });
  it('keeps bot identity through shuffle and rematch', () => {
    let s = createRoom('bots', 'Host'); s.seats[0].connected = true;
    for (const id of SEAT_IDS.slice(1)) s = addBot(s, 'A1', id);
    s = shuffleTeams(s, 'A1', () => 0);
    expect(s.seats.filter(x => x.isBot)).toHaveLength(5);
    s = expireReview(startGame(s, s.hostSeatId, () => 0, clock()), clock(HAND_REVIEW_MS + 1000));
    expect(assertInvariants(s)).toBe(true);
    for (const set of HALF_SUITS.slice(0, 5)) { s = distribute(s, { [set.id]: s.hostSeatId }); s = resolveWith(s, s.hostSeatId, set.id, mapped(set.id, s.hostSeatId)); }
    s = rematch(s, s.hostSeatId);
    expect(s.seats.filter(x => x.isBot)).toHaveLength(5);
  });
});

describe('catalog, deal and asks', () => {
  it('has 54 unique cards in nine disjoint sets and deals six hands of nine', () => { const s = game(); expect(new Set(CARDS.map(x => x.id)).size).toBe(54); expect(HALF_SUITS).toHaveLength(9); expect(HALF_SUITS.every(x => x.cards.length === 6)).toBe(true); expect(SEAT_IDS.map(id => count(s, id))).toEqual([9,9,9,9,9,9]); expect(assertInvariants(s)).toBe(true); });
  it('respects low/high/special eligibility and distinct jokers', () => { const s = game(); s.owners = Object.fromEntries(CARDS.map((x, i) => [x.id, SEAT_IDS[(i % 5) + 1]])); s.owners['S:2'] = 'A1'; s.owners['H:8'] = 'A1'; s.activeSeatId = 'A1'; expect(legalCards(s, 'A1')).toContain('S:3'); expect(legalCards(s, 'A1')).not.toContain('S:9'); expect(legalCards(s, 'A1')).toContain('C:8'); expect(legalCards(s, 'A1')).toContain('JOKER:RED'); expect(legalCards(s, 'A1')).toContain('JOKER:BLACK'); expect(CARD_BY_ID['JOKER:RED']).not.toEqual(CARD_BY_ID['JOKER:BLACK']); });
  it('rejects invalid asks without changing state or revealing ownership', () => { const s = game(); s.activeSeatId = 'A1'; const own = Object.keys(s.owners).find(id => s.owners[id] === 'A1'); const initialHistory = s.history.length; for (const [actor, target, id] of [['A1','B1',own],['A1','A2',legalCards(s,'A1')[0]],['B1','A1',own],['A1','B1','FAKE']]) { expect(() => ask(s,actor,s.gameId,target,id)).toThrow(); expect(s.history).toHaveLength(initialHistory); } });
  it('transfers one card on a hit and passes turn to target on a miss', () => { let s = game(); s.activeSeatId = 'A1'; const card = legalCards(s,'A1').find(id => s.owners[id] === 'B1'), owner = s.owners[card]; s = ask(s,'A1',s.gameId,owner,card); expect(s.owners[card]).toBe('A1'); expect(s.activeSeatId).toBe('A1'); const miss = legalCards(s,'A1').find(id => s.owners[id] !== 'B1'); const before = { ...s.owners }; s = ask(s,'A1',s.gameId,'B1',miss); expect(s.owners).toEqual(before); expect(s.activeSeatId).toBe('B1'); });
});

describe('declarations and priority', () => {
  it('scores correct Fish and No Fish and removes exactly six cards', () => { let s = game(); s = distribute(s,{ S_LOW:'A1', S_HIGH:'B1' }); s = resolveWith(s,'A2','S_LOW',mapped('S_LOW','A1')); expect(scores(s).A).toBe(1); s = resolveWith(s,'A3','S_HIGH',mapped('S_HIGH','B1'),'NO_FISH'); expect(scores(s).A).toBe(2); expect(HALF_SUITS[0].cards.every(id => s.owners[id] === null)).toBe(true); expect(assertInvariants(s)).toBe(true); });
  it('scores split ownership as wrong, including a plausible complete mapping', () => { let s = game(); s.owners['S:2'] = 'B1'; s = resolveWith(s,'A2','S_LOW',mapped('S_LOW','A1')); expect(scores(s).B).toBe(1); expect(s.resolved.S_LOW.correct).toBe(false); });
  it('rejects malformed mappings without scoring', () => { let s = game(); s = callClaim(s,'B2',s.gameId,'FISH','H_LOW',clock()); for (const mapping of [{}, { ...mapped('H_LOW','B1'), FAKE:'B1' }, mapped('H_LOW','A1'), { ...mapped('H_LOW','B1'), 'H:2':'BAD' }]) expect(() => submitClaim(s,'B2',s.gameId,s.claim.id,mapping,clock())).toThrow(); expect(scores(s).A + scores(s).B).toBe(0); });
  it('lets a non-active empty hand call Fish', () => { let s = game(); for (const id of Object.keys(s.owners)) if (s.owners[id] === 'A3') s.owners[id] = 'A1'; s = callClaim(s,'A3',s.gameId,'FISH','D_LOW',clock()); expect(s.phase).toBe('DECLARING'); });
  it('Fish first locks; No Fish first permits only opposite Fish for same set before 6000ms', () => { let s = game(); s = callClaim(s,'A1',s.gameId,'FISH','S_LOW',clock()); expect(() => callClaim(s,'B1',s.gameId,'NO_FISH','S_LOW',clock(1001))).toThrow(); let n = game(); n = callClaim(n,'A1',n.gameId,'NO_FISH','S_LOW',clock()); expect(() => submitClaim(n,'A1',n.gameId,n.claim.id,mapped('S_LOW','B1'),clock(2000))).toThrow(); expect(() => callClaim(n,'A2',n.gameId,'FISH','S_LOW',clock(2000))).toThrow(); expect(() => callClaim(n,'B1',n.gameId,'FISH','H_LOW',clock(2000))).toThrow(); const old = n.claim.id; n = callClaim(n,'B1',n.gameId,'FISH','S_LOW',clock(6999)); expect(n.phase).toBe('DECLARING'); expect(n.claim.id).not.toBe(old); expect(() => submitClaim(n,'A1',n.gameId,old,mapped('S_LOW','B1'),clock(6999))).toThrow(); expect(scores(n).A + scores(n).B).toBe(0); });
  it('closes grace at the exact boundary even if timer is late, and ignores stale callbacks', () => { let s = game(); s = callClaim(s,'A1',s.gameId,'NO_FISH','H_HIGH',clock()); expect(() => callClaim(s,'B1',s.gameId,'FISH','H_HIGH',clock(7000))).toThrow(); s = expireGrace(s,s.claim.id,clock(6999)); expect(s.phase).toBe('NO_FISH_GRACE'); s = expireGrace(s,s.claim.id,clock(7000)); expect(s.phase).toBe('DECLARING'); const old = s; s = expireGrace(s,'stale',clock(9000)); expect(s).toBe(old); });
  it('ends immediately at five points with unresolved sets', () => { let s = game(); for (const set of HALF_SUITS.slice(0,5)) { s = distribute(s,{ [set.id]:'A1' }); s = resolveWith(s,'A2',set.id,mapped(set.id,'A1')); } expect(scores(s).A).toBe(5); expect(Object.keys(s.resolved)).toHaveLength(5); expect(s.phase).toBe('GAME_OVER'); expect(assertInvariants(s)).toBe(true); });
  it('requires a choice when an active player becomes empty, auto selects one eligible teammate', () => { let s = game(); s.activeSeatId = 'A1'; for (const id of Object.keys(s.owners)) if (s.owners[id] === 'A1') s.owners[id] = 'A2'; s.owners['S:2'] = 'A1'; s = resolveWith(s,'B1','S_LOW',mapped('S_LOW','B1')); expect(s.pendingTurnSeatId).toBe('A1'); expect(() => chooseInheritor(s,'B1',s.gameId,'A2')).toThrow(); s = chooseInheritor(s,'A1',s.gameId,'A3'); expect(s.activeSeatId).toBe('A3'); expect(s.pendingTurnSeatId).toBe(null); });
  it('automatically transfers the turn only when one teammate has cards', () => { let s = game(); s.activeSeatId = 'A1'; for (const id of Object.keys(s.owners)) if (s.owners[id]?.[0] === 'A') s.owners[id] = 'A2'; s.owners['S:2'] = 'A1'; s = resolveWith(s,'B1','S_LOW',mapped('S_LOW','B1')); expect(s.phase).toBe('PLAYING'); expect(s.activeSeatId).toBe('A2'); expect(s.pendingTurnSeatId).toBe(null); });
  it('enters forced endgame when a successful transfer empties the last opponent', () => { let s = game(); s.activeSeatId = 'A1'; for (const id of Object.keys(s.owners)) s.owners[id] = 'A1'; s.owners['S:2'] = 'B1'; s = ask(s,'A1',s.gameId,'B1','S:2'); expect(s.phase).toBe('FORCED_ENDGAME'); expect(s.owners['S:2']).toBe('A1'); expect(assertInvariants(s)).toBe(true); });
  it('serializes simultaneous ask attempts against the new turn state', () => { let s = game(); s.activeSeatId = 'A1'; const requested = legalCards(s,'A1')[0]; const first = ask(s,'A1',s.gameId,'B1',requested); expect(first.history.filter(e => e.type === 'ask')).toHaveLength(1); expect(() => ask(first,'A1',first.gameId,'B2',requested)).toThrow(); expect(first.history.filter(e => e.type === 'ask')).toHaveLength(1); });
});

describe('forced cleanup and rematch', () => {
  it('first volunteer controls forced cleanup; wrong answers can give empty team the win', () => { let s = game(); s = distribute(s,Object.fromEntries(HALF_SUITS.map(x => [x.id,'A1']))); s = resolveWith(s,'A2','S_LOW',mapped('S_LOW','A1')); expect(s.phase).toBe('FORCED_ENDGAME'); s = volunteer(s,'A3',s.gameId); expect(() => volunteer(s,'A2',s.gameId)).toThrow(); for (const set of HALF_SUITS.slice(1,6)) { expect(() => submitForced(s,'A2',s.gameId,set.id,mapped(set.id,'A1'))).toThrow(); s = submitForced(s,'A3',s.gameId,set.id,mapped(set.id,'A2')); } expect(s.phase).toBe('GAME_OVER'); expect(scores(s)).toEqual({ A:1, B:5 }); expect(Object.keys(s.resolved)).toHaveLength(6); });
  it('rematches with a new game and rejects stale commands', () => { let s = game(), old = s.gameId; for (const set of HALF_SUITS.slice(0,5)) { s = distribute(s,{ [set.id]:'A1' }); s = resolveWith(s,'A2',set.id,mapped(set.id,'A1')); } s = rematch(s,'A1'); expect(s.phase).toBe('LOBBY'); s = startGame(s,'A1',()=>0); expect(s.gameId).not.toBe(old); expect(() => callClaim(s,'A1',old,'FISH','S_LOW',clock())).toThrow(); });
  it('preserves invariants through randomized declaration sequences', () => { for (let trial=0;trial<25;trial++) { let s = game(); const order = [...HALF_SUITS].sort(() => Math.random()-.5); for (const set of order) { if (s.phase === 'GAME_OVER') break; if (s.phase === 'FORCED_ENDGAME') { if (!s.finalDeclarerSeatId) s = volunteer(s,Object.values(s.owners).find(x => x)?.[0] + '1',s.gameId); const actor = s.finalDeclarerSeatId; s = submitForced(s,actor,s.gameId,set.id,Math.random()<.5?actual(s,set.id):mapped(set.id,actor)); } else { s = resolveWith(s,'A2',set.id,mapped(set.id,Math.random()<.5?'A1':'A3')); if (s.pendingTurnSeatId) s = chooseInheritor(s,s.pendingTurnSeatId,s.gameId,SEAT_IDS.find(id => id[0] === s.pendingTurnSeatId[0] && count(s,id)>0)); } expect(assertInvariants(s)).toBe(true); } expect(s.phase).toBe('GAME_OVER'); } });
});
