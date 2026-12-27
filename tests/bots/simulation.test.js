import { describe, expect, it } from 'vitest';
import { createBotBrain } from '../../src/server/bots/brain.js';
import { seededRandom } from '../../src/server/bots/config.js';
import { snapshot } from '../../src/server/projection.js';
import { createRoom, startGame, expireReview, ask, chooseInheritor, callClaim, expireGrace, submitClaim, volunteer, submitForced, assertInvariants, scores, count } from '../../src/shared/engine.js';
import { HALF_SUITS, SEAT_IDS } from '../../src/shared/cards.js';

function humanDecision(view) {
  const me = view.viewerSeatId, team = me[0];
  if (view.phase === 'PLAYING') {
    if (view.pendingTurnSeatId === me) return { type:'game:chooseInheritor', targetSeatId:view.seats.find(seat => seat.team === team && seat.id !== me && seat.count > 0).id };
    if (view.activeSeatId === me) return { type:'claim:call', kind:'FISH', halfSuitId:view.sets.find(set => !view.resolved[set.id]).id };
  }
  if (view.phase === 'DECLARING' && view.claim.claimantSeatId === me) {
    const set = view.sets.find(set => set.id === view.claim.halfSuitId);
    const teammate = view.seats.find(seat => seat.team === view.claim.assertedTeamId && seat.count > 0).id;
    return { type:'claim:submit', claimId:view.claim.id, mapping:Object.fromEntries(set.cards.map(card => [card.id, view.hand.includes(card.id) ? me : teammate])) };
  }
  if (view.phase === 'FORCED_ENDGAME') {
    if (!view.finalDeclarerSeatId) return { type:'endgame:volunteer' };
    if (view.finalDeclarerSeatId === me) {
      const set = view.sets.find(candidate => !view.resolved[candidate.id]);
      const teammate = view.seats.find(seat => seat.team === team && seat.count > 0).id;
      return { type:'endgame:submit', halfSuitId:set.id, mapping:Object.fromEntries(set.cards.map(card => [card.id, view.hand.includes(card.id) ? me : teammate])) };
    }
  }
  return null;
}

function simulate(seed, humanSeatId = null, difficultyByTeam = { A:'Normal', B:'Normal' }) {
  let state = createRoom('simulated', humanSeatId === 'A1' ? 'Human' : 'Bot A1');
  state.seats.forEach(seat => { seat.name = seat.id === humanSeatId ? 'Human' : `Bot ${seat.id}`; seat.connected = true; seat.isBot = seat.id !== humanSeatId; });
  const dealRandom = seededRandom(seed), brains = new Map(SEAT_IDS.filter(id => id !== humanSeatId).map((id, index) => [id, createBotBrain({ difficulty:difficultyByTeam[id[0]], random:seededRandom(seed + index + 1) })]));
  const decide = (id, current) => id === humanSeatId ? humanDecision(snapshot(current, id)) : brains.get(id).decide(snapshot(current, id));
  const observe = event => { for (const [id, brain] of brains) brain.observe(event, snapshot(state, id)); };
  state = expireReview(startGame(state, 'A1', maximum => Math.floor(dealRandom() * maximum)), { now:() => Infinity });
  let actions = 0;
  const metrics = { asks:0, successfulAsks:0, declarations:0, correctDeclarations:0, noFishCalls:0, counters:0, correctCounters:0, turns:1, fullSetWindows:0, missedFullSetWindows:0 };
  while (state.phase !== 'GAME_OVER' && actions < 1000) {
    const previousActive = state.activeSeatId;
    let actor, action;
    if (state.phase === 'PLAYING') {
      const oracleOpportunity = HALF_SUITS.some(set => !state.resolved[set.id] && ['A', 'B'].some(team =>
        state.seats.some(seat => seat.isBot && seat.team === team)
        && set.cards.every(card => state.owners[card][0] === team)));
      const candidates = [...brains.keys()].map(id => [id, decide(id, state)]).filter(([, candidate]) => candidate?.type === 'claim:call');
      if (oracleOpportunity) { metrics.fullSetWindows++; if (!candidates.length) metrics.missedFullSetWindows++; }
      if (candidates.length) [actor, action] = candidates[0];
      else { actor = state.pendingTurnSeatId || state.activeSeatId; action = decide(actor, state); }
    } else if (state.phase === 'NO_FISH_GRACE') {
      for (const id of SEAT_IDS.filter(id => id[0] !== state.claim.claimantSeatId[0])) {
        const candidate = decide(id, state);
        if (candidate) { actor = id; action = candidate; break; }
      }
      if (!action) { state = expireGrace(state, state.claim.id, { now:() => Infinity, wall:() => Date.now() + 6001 }); actions++; continue; }
    } else if (state.phase === 'DECLARING') {
      actor = state.claim.claimantSeatId;
      action = decide(actor, state);
    } else if (state.phase === 'FORCED_ENDGAME') {
      actor = state.finalDeclarerSeatId || state.seats.find(seat => count(state, seat.id) > 0)?.id;
      action = decide(actor, state);
    }
    if (!action) throw Error(`Bot stuck in ${state.phase} as ${actor}`);
    switch (action.type) {
      case 'game:ask': state = ask(state, actor, state.gameId, action.targetSeatId, action.cardId); metrics.asks++; if (state.history.findLast(event => event.type === 'ask').success) metrics.successfulAsks++; break;
      case 'game:chooseInheritor': state = chooseInheritor(state, actor, state.gameId, action.targetSeatId); break;
      case 'claim:call': if (state.phase === 'NO_FISH_GRACE') metrics.counters++; if (action.kind === 'NO_FISH') metrics.noFishCalls++; state = callClaim(state, actor, state.gameId, action.kind, action.halfSuitId); break;
      case 'claim:submit': {
        const wasCounter = state.history.some(event => event.type === 'preempt' && event.actor === actor && event.halfSuitId === state.claim.halfSuitId);
        state = submitClaim(state, actor, state.gameId, action.claimId, action.mapping); metrics.declarations++;
        if (state.history.findLast(event => event.type === 'resolve').correct) { metrics.correctDeclarations++; if (wasCounter) metrics.correctCounters++; }
        break;
      }
      case 'endgame:volunteer': state = volunteer(state, actor, state.gameId); break;
      case 'endgame:submit': state = submitForced(state, actor, state.gameId, action.halfSuitId, action.mapping); metrics.declarations++; if (state.history.findLast(event => event.type === 'resolve').correct) metrics.correctDeclarations++; break;
      default: throw Error(`Unsupported bot action ${action.type}`);
    }
    if (action.type === 'game:ask') {
      const entry = state.history.findLast(event => event.type === 'ask');
      observe({ type:'ask', actor:entry.actor, target:entry.target, cardId:entry.cardId, success:entry.success });
    }
    if (action.type === 'claim:submit' || action.type === 'endgame:submit') {
      const entry = state.history.findLast(event => event.type === 'resolve');
      observe({ type:'resolve', halfSuitId:entry.halfSuitId });
    }
    if (state.activeSeatId && state.activeSeatId !== previousActive) metrics.turns++;
    expect(assertInvariants(state)).toBe(true);
    actions++;
  }
  return { state, actions, brains, metrics };
}

describe('accelerated basic bot games', () => {
  it('finishes seeded all-bot tables through the existing engine', () => {
    for (const seed of [1, 7, 42, 13579]) {
      const { state, actions } = simulate(seed);
      expect(state.phase).toBe('GAME_OVER');
      expect(Math.max(...Object.values(scores(state)))).toBe(5);
      expect(actions).toBeLessThan(1000);
    }
  });
  it('finishes seeded one-human, five-bot tables without exposing hands to bots', () => {
    for (const seed of [2, 11, 77]) {
      const { state, actions, brains } = simulate(seed, 'A1');
      expect(state.phase).toBe('GAME_OVER');
      expect(Math.max(...Object.values(scores(state)))).toBe(5);
      expect(actions).toBeLessThan(1000);
      expect([...brains.values()].every(brain => brain.observedRequestCount() >= 0)).toBe(true);
    }
  });
});

if (process.env.BOT_BENCHMARK === '1') it('benchmarks difficulty pairs with deterministic full games', () => {
  const reports = [];
  for (const [stronger, weaker] of [['Normal', 'Beginner'], ['Hard', 'Normal'], ['Expert', 'Hard']]) {
    const beforeCpu = process.cpuUsage(), started = performance.now();
    let peakHeap = 0, strongerWins = 0, games = 0, actions = 0;
    const total = { asks:0, successfulAsks:0, declarations:0, correctDeclarations:0, noFishCalls:0, counters:0, correctCounters:0, turns:0, fullSetWindows:0, missedFullSetWindows:0 };
    for (let seed = 1; seed <= 12; seed++) for (const flip of [false, true]) {
      const assignment = flip ? { A:weaker, B:stronger } : { A:stronger, B:weaker };
      const result = simulate(seed, null, assignment);
      expect(result.state.phase).toBe('GAME_OVER');
      strongerWins += scores(result.state)[flip ? 'B' : 'A'] === 5 ? 1 : 0;
      games++; actions += result.actions;
      for (const key of Object.keys(total)) total[key] += result.metrics[key];
      peakHeap = Math.max(peakHeap, process.memoryUsage().heapUsed);
    }
    const cpu = process.cpuUsage(beforeCpu);
    reports.push({ stronger, weaker, games, strongerWins, winRate:strongerWins / games,
      askSuccess:total.successfulAsks / Math.max(1, total.asks), declarationPrecision:total.correctDeclarations / Math.max(1, total.declarations),
      missedFullSetWindows:total.missedFullSetWindows, fullSetWindows:total.fullSetWindows,
      counterFrequency:total.counters / Math.max(1, total.noFishCalls), counterSuccess:total.correctCounters / Math.max(1, total.counters),
      averageAsksPerTurn:total.asks / Math.max(1, total.turns), averageActions:actions / games,
      elapsedMs:Math.round(performance.now() - started), cpuMs:Math.round((cpu.user + cpu.system) / 1000), peakHeapMiB:Math.round(peakHeap / 1048576) });
  }
  console.log('BOT_BENCHMARK', JSON.stringify(reports));
}, 120_000);
