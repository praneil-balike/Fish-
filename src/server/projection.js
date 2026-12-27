import { CARD_BY_ID, HALF_SUITS, SEAT_IDS } from '../shared/cards.js';
import { count, legalCards, scores } from '../shared/engine.js';

export function snapshot(s, viewerSeatId, clock = Date.now) {
  const hand = s.phase === 'LOBBY' ? [] : Object.keys(s.owners).filter(id => s.owners[id] === viewerSeatId);
  return {
    roomId: s.roomId, gameId: s.gameId, revision: s.revision, phase: s.phase, serverTime: clock(),
    viewerSeatId, hostSeatId: s.hostSeatId, teamNames: { ...s.teamNames },
    seats: s.seats.map(x => ({ id: x.id, team: x.team, name: x.name, connected: x.connected, isBot: x.isBot, botDifficulty:x.isBot ? x.botDifficulty : null, botSliders:x.isBot ? x.botSliders : null, count: s.phase === 'LOBBY' ? 0 : count(s, x.id) })),
    hand, legalCards: legalCards(s, viewerSeatId), activeSeatId: s.activeSeatId, pendingTurnSeatId: s.pendingTurnSeatId,
    review: s.phase === 'REVIEWING' ? { deadlineWall:s.reviewDeadlineWall, readySeatIds:[...s.reviewReadySeatIds] } : null,
    scores: scores(s), resolved: Object.fromEntries(Object.entries(s.resolved).map(([id, result]) => [id, { awardedTeam: result.awardedTeam, correct: result.correct, kind: result.kind }])),
    claim: s.claim && { id: s.claim.id, kind: s.claim.kind, halfSuitId: s.claim.halfSuitId,
      claimantSeatId: s.claim.claimantSeatId, assertedTeamId: s.claim.assertedTeamId, deadlineWall: s.claim.deadlineWall },
    finalDeclarerSeatId: s.finalDeclarerSeatId,
    sets: HALF_SUITS.map(x => ({ id: x.id, name: x.name, short: x.short, cards: x.cards.map(id => ({ id, label: CARD_BY_ID[id].label })) })),
    seatOrder: SEAT_IDS
  };
}
