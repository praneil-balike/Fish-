import { randomInt, randomUUID } from 'node:crypto';
import { CARDS, CARD_BY_ID, HALF_SUITS, SEAT_IDS, SET_BY_ID, otherTeam } from './cards.js';
import { BOT_FISH_NAMES, normalizeBotOptions } from './bot-options.js';

export const realClock = { now: () => performance.now(), wall: () => Date.now() };
export const HAND_REVIEW_MS = 150_000;
const fail = (code, message) => { const error = new Error(message); error.code = code; throw error; };
const check = (ok, code, message) => { if (!ok) fail(code, message); };
export const count = (s, seat) => Object.values(s.owners).filter(owner => owner === seat).length;
export const scores = s => ({ A: Object.values(s.resolved).filter(r => r.awardedTeam === 'A').length, B: Object.values(s.resolved).filter(r => r.awardedTeam === 'B').length });
export const teamCount = (s, team) => SEAT_IDS.filter(id => id[0] === team).reduce((n, id) => n + count(s, id), 0);
const event = (s, type, data) => s.history.push({ type, ...data, at: Date.now() });
const bump = s => { s.revision++; return s; };
const assertGame = (s, gameId) => check(typeof gameId === 'string' && gameId === s.gameId, 'STALE_GAME', 'This game has changed.');
const seat = (s, actor) => { const found = s.seats.find(x => x.id === actor); check(found?.name, 'NO_SEAT', 'Join a seat first.'); return found; };
const host = (s, actor) => check(actor === s.hostSeatId, 'HOST_ONLY', 'Only the host can do that.');
const nameOk = name => typeof name === 'string' && name.trim().length >= 1 && name.trim().length <= 24;
const clone = s => structuredClone(s);
const unique = (s, type, data) => { event(s, type, data); return bump(s); };

export function createRoom(roomId, name) {
  check(nameOk(name), 'BAD_NAME', 'Enter a name up to 24 characters.');
  return { roomId, gameId: null, hostSeatId: 'A1', phase: 'LOBBY', revision: 1,
    seats: SEAT_IDS.map(id => ({ id, team: id[0], name: id === 'A1' ? name.trim() : null, connected: false, isBot: false, botDifficulty: null, botSliders: null })),
    teamNames: { A: 'Reef', B: 'Current' }, activeSeatId: null, pendingTurnSeatId: null,
    reviewReadySeatIds: [], reviewDeadlineWall: null, reviewDeadlineMono: null,
    owners: {}, resolved: {}, claim: null, finalDeclarerSeatId: null, history: [] };
}
export function joinSeat(state, id, name) {
  const s = clone(state);
  check(s.phase === 'LOBBY', 'GAME_STARTED', 'This game has already started.');
  check(SEAT_IDS.includes(id) && !s.seats.find(x => x.id === id).name, 'SEAT_TAKEN', 'Choose an open seat.');
  check(nameOk(name), 'BAD_NAME', 'Enter a name up to 24 characters.');
  const occupant = s.seats.find(x => x.id === id); occupant.name = name.trim(); occupant.connected = false; occupant.isBot = false; occupant.botDifficulty = null; occupant.botSliders = null;
  return unique(s, 'join', { seatId: id, name: occupant.name });
}
export function addBot(state, actor, id, name = BOT_FISH_NAMES[id], difficulty = 'Normal', sliders = null) {
  const s = clone(state); host(s, actor);
  check(s.phase === 'LOBBY', 'BAD_PHASE', 'Bots can be added only in the lobby.');
  check(SEAT_IDS.includes(id) && !s.seats.find(x => x.id === id).name, 'SEAT_TAKEN', 'Choose an open seat.');
  const options = normalizeBotOptions(difficulty, sliders);
  check(nameOk(name), 'BAD_NAME', 'Use a bot name up to 24 characters.');
  const occupant = s.seats.find(x => x.id === id);
  occupant.name = name.trim(); occupant.connected = true; occupant.isBot = true; occupant.botDifficulty = options.difficulty; occupant.botSliders = options.sliders;
  return unique(s, 'addBot', { seatId: id });
}
export function fillBots(state, actor, difficulty = 'Normal', sliders = null) {
  const s = clone(state); host(s, actor);
  check(s.phase === 'LOBBY', 'BAD_PHASE', 'Bots can be added only in the lobby.');
  const options = normalizeBotOptions(difficulty, sliders);
  for (const occupant of s.seats.filter(x => !x.name)) {
    occupant.name = BOT_FISH_NAMES[occupant.id]; occupant.connected = true; occupant.isBot = true;
    occupant.botDifficulty = options.difficulty; occupant.botSliders = options.sliders && { ...options.sliders };
  }
  return unique(s, 'fillBots', {});
}
export function configureBot(state, actor, id, difficulty, sliders = null) {
  const s = clone(state); host(s, actor);
  check(s.phase === 'LOBBY', 'BAD_PHASE', 'Bots can be configured only in the lobby.');
  const occupant = s.seats.find(x => x.id === id);
  check(occupant?.isBot, 'NOT_BOT', 'Choose a bot seat.');
  const options = normalizeBotOptions(difficulty, sliders);
  occupant.botDifficulty = options.difficulty; occupant.botSliders = options.sliders;
  return unique(s, 'configureBot', { seatId:id });
}
export function configureBots(state, actor, difficulty, sliders = null) {
  const s = clone(state); host(s, actor);
  check(s.phase === 'LOBBY', 'BAD_PHASE', 'Bots can be configured only in the lobby.');
  const options = normalizeBotOptions(difficulty, sliders);
  for (const occupant of s.seats.filter(x => x.isBot)) { occupant.botDifficulty = options.difficulty; occupant.botSliders = options.sliders && { ...options.sliders }; }
  return unique(s, 'configureBots', {});
}
export function removeBot(state, actor, id) {
  const s = clone(state); host(s, actor);
  check(s.phase === 'LOBBY', 'BAD_PHASE', 'Bots can be removed only in the lobby.');
  check(SEAT_IDS.includes(id) && s.seats.find(x => x.id === id).isBot, 'NOT_BOT', 'Choose a bot seat.');
  const occupant = s.seats.find(x => x.id === id);
  occupant.name = null; occupant.connected = false; occupant.isBot = false; occupant.botDifficulty = null; occupant.botSliders = null;
  return unique(s, 'removeBot', { seatId: id });
}
export function chooseSeat(state, actor, id) {
  const s = clone(state); seat(s, actor);
  check(s.phase === 'LOBBY', 'BAD_PHASE', 'Seats can change only in the lobby.');
  check(SEAT_IDS.includes(id) && !s.seats.find(x => x.id === id).name, 'SEAT_TAKEN', 'Choose an open seat.');
  const from = s.seats.find(x => x.id === actor), to = s.seats.find(x => x.id === id);
  to.name = from.name; to.connected = from.connected; to.isBot = from.isBot; to.botDifficulty = from.botDifficulty; to.botSliders = from.botSliders;
  from.name = null; from.connected = false; from.isBot = false; from.botDifficulty = null; from.botSliders = null;
  if (s.hostSeatId === actor) s.hostSeatId = id;
  return unique(s, 'seat', { from: actor, to: id });
}
export function clearSeat(state, actor, id) {
  const s = clone(state); host(s, actor);
  check(s.phase === 'LOBBY', 'BAD_PHASE', 'Seats can be cleared only in the lobby.');
  check(id !== actor && SEAT_IDS.includes(id), 'BAD_SEAT', 'Choose another occupied seat.');
  const target = s.seats.find(x => x.id === id);
  check(target.name && !target.connected && !target.isBot, 'CONNECTED', 'Only disconnected human seats can be cleared.');
  target.name = null; target.isBot = false; target.botDifficulty = null; target.botSliders = null;
  return unique(s, 'clear', { seatId: id });
}
export function setTeamName(state, actor, team, name) {
  const s = clone(state); host(s, actor);
  check(s.phase === 'LOBBY' && ['A', 'B'].includes(team) && nameOk(name), 'BAD_TEAM_NAME', 'Use a team name up to 24 characters in the lobby.');
  s.teamNames[team] = name.trim(); return bump(s);
}
export function shuffleTeams(state, actor, rng = randomInt) {
  const s = clone(state); host(s, actor);
  check(s.phase === 'LOBBY', 'BAD_PHASE', 'Teams can be shuffled only in the lobby.');
  const occupied = s.seats.filter(x => x.name).map(x => ({ name: x.name, connected: x.connected, isBot: x.isBot, botDifficulty:x.botDifficulty, botSliders:x.botSliders, old: x.id }));
  for (let i = occupied.length - 1; i > 0; i--) { const j = rng(i + 1); [occupied[i], occupied[j]] = [occupied[j], occupied[i]]; }
  s.seats.forEach((x, i) => { x.name = occupied[i]?.name ?? null; x.connected = occupied[i]?.connected ?? false; x.isBot = occupied[i]?.isBot ?? false; x.botDifficulty = occupied[i]?.botDifficulty ?? null; x.botSliders = occupied[i]?.botSliders ?? null; });
  const moves = Object.fromEntries(occupied.map((x, i) => [x.old, SEAT_IDS[i]]));
  s.hostSeatId = moves[actor];
  return unique(s, 'shuffle', { moves });
}
export function startGame(state, actor, rng = randomInt, clock = realClock, reviewMs = HAND_REVIEW_MS) {
  const s = clone(state); host(s, actor);
  check(s.phase === 'LOBBY' && s.seats.every(x => x.name && x.connected), 'NOT_READY', 'All six players must be connected.');
  const deck = CARDS.map(card => card.id);
  for (let i = deck.length - 1; i > 0; i--) { const j = rng(i + 1); [deck[i], deck[j]] = [deck[j], deck[i]]; }
  check(Number.isFinite(reviewMs) && reviewMs > 0, 'INVARIANT', 'Review duration must be positive.');
  s.gameId = randomUUID(); s.phase = 'REVIEWING'; s.revision++; s.resolved = {}; s.claim = null; s.pendingTurnSeatId = null; s.finalDeclarerSeatId = null; s.history = [];
  s.reviewReadySeatIds = s.seats.filter(x => x.isBot).map(x => x.id);
  s.reviewDeadlineWall = clock.wall() + reviewMs; s.reviewDeadlineMono = clock.now() + reviewMs;
  s.owners = Object.fromEntries(deck.map((card, index) => [card, SEAT_IDS[Math.floor(index / 9)]]));
  s.activeSeatId = SEAT_IDS[rng(6)]; event(s, 'start', { activeSeatId: s.activeSeatId });
  return s;
}
function beginPlay(s) {
  s.phase = 'PLAYING'; s.reviewReadySeatIds = []; s.reviewDeadlineWall = null; s.reviewDeadlineMono = null;
  return unique(s, 'reviewEnded', { activeSeatId: s.activeSeatId });
}
export function expireReview(state, clock = realClock) {
  if (state.phase !== 'REVIEWING' || clock.now() < state.reviewDeadlineMono) return state;
  return beginPlay(clone(state));
}
export function readyForPlay(state, actor, gameId, clock = realClock) {
  const s = clone(state); assertGame(s, gameId); seat(s, actor);
  check(s.phase === 'REVIEWING', 'BAD_PHASE', 'Hand review has ended.');
  if (clock.now() >= s.reviewDeadlineMono) return beginPlay(s);
  check(!s.reviewReadySeatIds.includes(actor), 'ALREADY_READY', 'You are already ready.');
  s.reviewReadySeatIds.push(actor);
  if (s.reviewReadySeatIds.length === SEAT_IDS.length) return beginPlay(s);
  return unique(s, 'reviewReady', { actor });
}
export function legalCards(s, actor) {
  if (s.phase !== 'PLAYING' || s.activeSeatId !== actor || s.pendingTurnSeatId) return [];
  const represented = new Set(CARDS.filter(c => s.owners[c.id] === actor).map(c => c.halfSuitId));
  return CARDS.filter(c => represented.has(c.halfSuitId) && s.owners[c.id] !== actor && !s.resolved[c.halfSuitId]).map(c => c.id);
}
export function ask(state, actor, gameId, target, cardId) {
  const s = clone(state); assertGame(s, gameId); seat(s, actor);
  check(s.phase === 'PLAYING' && !s.pendingTurnSeatId && actor === s.activeSeatId, 'NOT_YOUR_TURN', 'It is not your turn to ask.');
  check(CARD_BY_ID[cardId] && legalCards(s, actor).includes(cardId), 'ILLEGAL_CARD', 'You cannot ask for that card.');
  check(SEAT_IDS.includes(target) && target[0] !== actor[0] && count(s, target) > 0, 'ILLEGAL_TARGET', 'Choose an opponent with cards.');
  const success = s.owners[cardId] === target;
  if (success) s.owners[cardId] = actor; else s.activeSeatId = target;
  event(s, 'ask', { actor, target, cardId, success });
  evaluate(s);
  return bump(s);
}
function evaluate(s) {
  const score = scores(s);
  if (score.A >= 5 || score.B >= 5) { s.phase = 'GAME_OVER'; s.claim = null; s.pendingTurnSeatId = null; event(s, 'gameOver', { winner: score.A >= 5 ? 'A' : 'B' }); return; }
  if (HALF_SUITS.every(set => s.resolved[set.id])) { s.phase = 'GAME_OVER'; s.claim = null; s.pendingTurnSeatId = null; event(s, 'gameOver', { winner: score.A > score.B ? 'A' : 'B' }); return; }
  const empty = ['A', 'B'].find(team => teamCount(s, team) === 0);
  if (empty) {
    check(teamCount(s, otherTeam(empty)) > 0, 'INVARIANT', 'Unresolved cards have no owner.');
    s.phase = 'FORCED_ENDGAME'; s.claim = null; s.pendingTurnSeatId = null; s.finalDeclarerSeatId = null;
    event(s, 'forced', { remainingTeam: otherTeam(empty) }); return;
  }
  s.phase = 'PLAYING';
  if (s.activeSeatId && count(s, s.activeSeatId) === 0) {
    const eligible = SEAT_IDS.filter(id => id[0] === s.activeSeatId[0] && count(s, id) > 0);
    if (eligible.length === 1) { const from = s.activeSeatId; s.activeSeatId = eligible[0]; event(s, 'inherit', { from, to: eligible[0] }); }
    else { s.pendingTurnSeatId = s.activeSeatId; event(s, 'chooseInheritor', { actor: s.activeSeatId }); }
  }
}
export function chooseInheritor(state, actor, gameId, target) {
  const s = clone(state); assertGame(s, gameId);
  check(s.phase === 'PLAYING' && s.pendingTurnSeatId === actor, 'NOT_CHOICE', 'No turn choice is waiting for you.');
  check(SEAT_IDS.includes(target) && target[0] === actor[0] && target !== actor && count(s, target) > 0, 'ILLEGAL_TARGET', 'Choose a teammate with cards.');
  s.activeSeatId = target; s.pendingTurnSeatId = null; return unique(s, 'inherit', { from: actor, to: target });
}
export function expireGrace(state, claimId, clock = realClock) {
  if (state.phase !== 'NO_FISH_GRACE' || state.claim?.id !== claimId || clock.now() < state.claim.deadlineMono) return state;
  const s = clone(state); s.phase = 'DECLARING'; event(s, 'graceEnded', { claimId }); return bump(s);
}
export function callClaim(state, actor, gameId, kind, halfSuitId, clock = realClock) {
  let s = clone(state); assertGame(s, gameId); seat(s, actor);
  check((kind === 'FISH' || kind === 'NO_FISH') && SET_BY_ID[halfSuitId] && !s.resolved[halfSuitId], 'BAD_CLAIM', 'Choose an unresolved set.');
  if (s.phase === 'NO_FISH_GRACE' && clock.now() >= s.claim.deadlineMono) s = expireGrace(s, s.claim.id, clock);
  if (s.phase === 'NO_FISH_GRACE') {
    const old = s.claim;
    check(kind === 'FISH' && actor[0] !== old.claimantTeamId && halfSuitId === old.halfSuitId, 'CLAIM_LOCKED', 'Only the opposing team can counter with Fish for this set.');
    s.claim = { id: randomUUID(), kind, halfSuitId, claimantSeatId: actor, claimantTeamId: actor[0], assertedTeamId: actor[0], interruptedActiveSeatId: old.interruptedActiveSeatId, acceptedAtWall: clock.wall(), deadlineWall: null, deadlineMono: null };
    s.phase = 'DECLARING'; return unique(s, 'preempt', { oldClaimant: old.claimantSeatId, actor, halfSuitId });
  }
  check(s.phase === 'PLAYING', 'CLAIM_LOCKED', 'A declaration is in progress.');
  const now = clock.now(), wall = clock.wall();
  s.pendingTurnSeatId = null;
  s.claim = { id: randomUUID(), kind, halfSuitId, claimantSeatId: actor, claimantTeamId: actor[0], assertedTeamId: kind === 'FISH' ? actor[0] : otherTeam(actor[0]), interruptedActiveSeatId: s.activeSeatId, acceptedAtWall: wall, deadlineWall: kind === 'NO_FISH' ? wall + 6000 : null, deadlineMono: kind === 'NO_FISH' ? now + 6000 : null };
  s.phase = kind === 'FISH' ? 'DECLARING' : 'NO_FISH_GRACE';
  return unique(s, 'call', { actor, kind, halfSuitId });
}
function validMapping(s, halfSuitId, mapping, team) {
  const ids = SET_BY_ID[halfSuitId].cards;
  check(mapping && typeof mapping === 'object' && !Array.isArray(mapping) && Object.keys(mapping).length === 6 && ids.every(id => Object.hasOwn(mapping, id)) && Object.values(mapping).every(id => SEAT_IDS.includes(id) && id[0] === team), 'BAD_MAPPING', 'Assign all six cards to players on the named team.');
}
function resolve(s, halfSuitId, claimantSeatId, kind, assertedTeamId, mapping) {
  validMapping(s, halfSuitId, mapping, assertedTeamId);
  check(!s.resolved[halfSuitId], 'RESOLVED', 'That set is already resolved.');
  const actual = Object.fromEntries(SET_BY_ID[halfSuitId].cards.map(id => [id, s.owners[id]]));
  const correct = SET_BY_ID[halfSuitId].cards.every(id => actual[id] === mapping[id]);
  const awardedTeam = correct ? claimantSeatId[0] : otherTeam(claimantSeatId[0]);
  s.resolved[halfSuitId] = { halfSuitId, claimantSeatId, kind, assertedTeamId, submitted: { ...mapping }, actual, correct, awardedTeam };
  for (const id of SET_BY_ID[halfSuitId].cards) s.owners[id] = null;
  event(s, 'resolve', { halfSuitId, claimantSeatId, kind, correct, awardedTeam, submitted: { ...mapping }, actual });
}
export function submitClaim(state, actor, gameId, claimId, mapping, clock = realClock) {
  let s = clone(state); assertGame(s, gameId);
  if (s.phase === 'NO_FISH_GRACE' && clock.now() >= s.claim.deadlineMono) s = expireGrace(s, s.claim.id, clock);
  check(s.claim?.id === claimId && s.claim.claimantSeatId === actor, 'STALE_CLAIM', 'That declaration is no longer active.');
  check(s.phase === 'DECLARING', 'GRACE_ACTIVE', 'Wait for the counter window to close.');
  const claim = s.claim;
  resolve(s, claim.halfSuitId, actor, claim.kind, claim.assertedTeamId, mapping);
  s.claim = null; s.activeSeatId = claim.interruptedActiveSeatId;
  evaluate(s); return bump(s);
}
export function volunteer(state, actor, gameId) {
  const s = clone(state); assertGame(s, gameId); seat(s, actor);
  check(s.phase === 'FORCED_ENDGAME' && !s.finalDeclarerSeatId, 'VOLUNTEER_CLOSED', 'A final declarer has already volunteered.');
  const team = teamCount(s, 'A') > 0 ? 'A' : 'B';
  check(actor[0] === team, 'WRONG_TEAM', 'Only the team holding cards can volunteer.');
  s.finalDeclarerSeatId = actor; return unique(s, 'volunteer', { actor });
}
export function submitForced(state, actor, gameId, halfSuitId, mapping) {
  const s = clone(state); assertGame(s, gameId);
  check(s.phase === 'FORCED_ENDGAME' && s.finalDeclarerSeatId === actor, 'NOT_DECLARER', 'Only the final declarer can submit.');
  check(SET_BY_ID[halfSuitId] && !s.resolved[halfSuitId], 'BAD_CLAIM', 'Choose an unresolved set.');
  resolve(s, halfSuitId, actor, 'FORCED_FISH', actor[0], mapping);
  evaluate(s);
  if (s.phase === 'FORCED_ENDGAME') s.finalDeclarerSeatId = actor;
  return bump(s);
}
export function rematch(state, actor) {
  const s = clone(state); host(s, actor); check(s.phase === 'GAME_OVER', 'BAD_PHASE', 'Finish the game first.');
  s.phase = 'LOBBY'; s.gameId = null; s.activeSeatId = null; s.pendingTurnSeatId = null; s.owners = {}; s.resolved = {}; s.claim = null; s.finalDeclarerSeatId = null; s.history = [];
  s.reviewReadySeatIds = []; s.reviewDeadlineWall = null; s.reviewDeadlineMono = null;
  return bump(s);
}
export function assertInvariants(s) {
  if (s.phase === 'LOBBY') return true;
  check(s.seats.length === 6 && s.seats.every((x, i) => x.id === SEAT_IDS[i] && typeof x.isBot === 'boolean' && (!x.isBot || x.connected)), 'INVARIANT', 'Seats changed.');
  check(Object.keys(s.owners).length === 54, 'INVARIANT', 'Deck size changed.');
  for (const set of HALF_SUITS) for (const id of set.cards) check(s.resolved[set.id] ? s.owners[id] === null : SEAT_IDS.includes(s.owners[id]), 'INVARIANT', 'Card ownership invalid.');
  const total = SEAT_IDS.reduce((n, id) => n + count(s, id), 0);
  check(total === 54 - 6 * Object.keys(s.resolved).length, 'INVARIANT', 'Card count invalid.');
  const score = scores(s); check(score.A + score.B === Object.keys(s.resolved).length, 'INVARIANT', 'Score invalid.');
  if (s.phase === 'REVIEWING') check(s.reviewReadySeatIds.length <= 6 && new Set(s.reviewReadySeatIds).size === s.reviewReadySeatIds.length && s.reviewReadySeatIds.every(id => SEAT_IDS.includes(id)) && Number.isFinite(s.reviewDeadlineWall) && Number.isFinite(s.reviewDeadlineMono) && SEAT_IDS.includes(s.activeSeatId), 'INVARIANT', 'Hand review invalid.');
  if (s.phase === 'PLAYING') check(teamCount(s, 'A') > 0 && teamCount(s, 'B') > 0 && (s.pendingTurnSeatId || count(s, s.activeSeatId) > 0), 'INVARIANT', 'Turn invalid.');
  if (s.phase === 'FORCED_ENDGAME') check(teamCount(s, 'A') === 0 || teamCount(s, 'B') === 0, 'INVARIANT', 'Forced phase invalid.');
  if (s.phase === 'GAME_OVER') check(score.A >= 5 || score.B >= 5, 'INVARIANT', 'Victory invalid.');
  return true;
}
