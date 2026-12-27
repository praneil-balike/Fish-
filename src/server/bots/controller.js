import { createBotBrain } from './brain.js';
import { botConfig, DEFAULT_BOT_DIFFICULTY, newBotRandom, seededRandom } from './config.js';
import { sampleBotDelay } from './pacing.js';

const seatSeed = (seed, seatId) => [...seatId].reduce((value, char) => Math.imul(value ^ char.charCodeAt(0), 16777619) >>> 0, seed >>> 0);

export function createBotController(seatId, options = {}) {
  const difficulty = options.difficulty || DEFAULT_BOT_DIFFICULTY;
  const sliders = options.sliders || null;
  const config = botConfig(difficulty, sliders);
  const random = options.seed === undefined ? newBotRandom() : seededRandom(seatSeed(options.seed, seatId));
  return { seatId, difficulty, sliders, config, random, brain: createBotBrain({ difficulty, config, random }), timer: null, plan: null };
}

export function clearBotTimer(bot) { if (bot?.timer) clearTimeout(bot.timer); if (bot) { bot.timer = null; bot.plan = null; } }
export function clearBotTimers(room) { for (const bot of room.bots.values()) clearBotTimer(bot); }
export function resetBotBrain(bot) { clearBotTimer(bot); bot.brain = createBotBrain({ difficulty:bot.difficulty, config:bot.config, random:bot.random }); }

function decisionRole(view, seatId) {
  if (view.phase === 'PLAYING') {
    if (view.pendingTurnSeatId === seatId) return 'inherit';
    return view.activeSeatId === seatId ? 'active' : 'declaration';
  }
  if (view.phase === 'NO_FISH_GRACE') return view.claim?.claimantSeatId?.[0] !== seatId[0] ? 'counter' : null;
  if (view.phase === 'DECLARING') return view.claim?.claimantSeatId === seatId ? 'mapping' : null;
  if (view.phase === 'FORCED_ENDGAME') {
    if (view.finalDeclarerSeatId === seatId) return 'forced';
    if (!view.finalDeclarerSeatId && view.seats?.some(seat => seat.team === seatId[0] && seat.count > 0)) return 'forced';
  }
  return null;
}

// This is a server adapter, allowed to inspect room lifecycle state. The brain
// receives only getView(seatId), an allowlisted per-player projection.
export function reconcileBots(room, { getView, dispatch, isCurrent }) {
  if (room.state.phase === 'LOBBY' || room.state.phase === 'GAME_OVER') { clearBotTimers(room); return; }
  const serial = room.actionSerial, gameId = room.state.gameId, claimId = room.state.claim?.id;
  for (const bot of room.bots.values()) {
    const view = getView(bot.seatId);
    const role = decisionRole(view, bot.seatId);
    if (bot.plan?.role === 'declaration' && role === 'declaration' && bot.plan.gameId === gameId) continue;
    clearBotTimer(bot);
    if (!role) continue;
    const obvious = role === 'active' ? bot.brain.obviousReask?.(view) : null;
    const pace = obvious ? 'obvious' : role;
    const delay = room.botOptions?.delayMs ?? sampleBotDelay(pace, bot.config, bot.random);
    if (role === 'counter' && Date.now() + delay >= view.claim.deadlineWall - 50) continue;
    const plan = { role, gameId, claimId, serial };
    bot.plan = plan;
    bot.timer = setTimeout(() => {
      bot.timer = null;
      bot.plan = null;
      if (!isCurrent() || room.bots.get(bot.seatId) !== bot || room.state.gameId !== gameId) return;
      const current = getView(bot.seatId);
      if (decisionRole(current, bot.seatId) !== role || room.state.claim?.id !== claimId
        || (role !== 'declaration' && room.actionSerial !== serial)
        || (role === 'counter' && Date.now() >= current.claim.deadlineWall - 50)) return;
      try {
        const action = obvious || bot.brain.decide(current);
        if (!action || (role === 'declaration' && action.type !== 'claim:call')) return;
        dispatch(bot.seatId, { ...action, gameId });
      }
      catch (error) { room.botErrors.push({ seatId: bot.seatId, code: error.code || 'INVALID', message: error.message }); if (room.botErrors.length > 20) room.botErrors.shift(); }
    }, delay);
    bot.timer.unref?.();
  }
}
