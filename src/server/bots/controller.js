import { createBotBrain } from './brain.js';
import { botConfig, DEFAULT_BOT_DIFFICULTY, newBotRandom, seededRandom } from './config.js';

const seatSeed = (seed, seatId) => [...seatId].reduce((value, char) => Math.imul(value ^ char.charCodeAt(0), 16777619) >>> 0, seed >>> 0);

export function createBotController(seatId, options = {}) {
  const difficulty = options.difficulty || DEFAULT_BOT_DIFFICULTY;
  const sliders = options.sliders || null;
  const config = botConfig(difficulty, sliders);
  const random = options.seed === undefined ? newBotRandom() : seededRandom(seatSeed(options.seed, seatId));
  return { seatId, difficulty, sliders, config, random, brain: createBotBrain({ difficulty, config, random }), timer: null };
}

export function clearBotTimer(bot) { if (bot?.timer) clearTimeout(bot.timer); if (bot) bot.timer = null; }
export function clearBotTimers(room) { for (const bot of room.bots.values()) clearBotTimer(bot); }
export function resetBotBrain(bot) { clearBotTimer(bot); bot.brain = createBotBrain({ difficulty:bot.difficulty, config:bot.config, random:bot.random }); }

// This is a server adapter, allowed to inspect room lifecycle state. The brain
// receives only getView(seatId), an allowlisted per-player projection.
export function reconcileBots(room, { getView, dispatch, isCurrent }) {
  clearBotTimers(room);
  if (room.state.phase === 'LOBBY' || room.state.phase === 'GAME_OVER') return;
  const serial = room.actionSerial, gameId = room.state.gameId, phase = room.state.phase, claimId = room.state.claim?.id;
  for (const bot of room.bots.values()) {
    const view = getView(bot.seatId);
    const action = bot.brain.decide(view);
    if (!action) continue;
    const [minimum, maximum] = bot.config.delayRangeMs;
    const delay = room.botOptions?.delayMs ?? Math.floor(minimum + bot.random() * (maximum - minimum));
    if (phase === 'NO_FISH_GRACE' && Date.now() + delay >= view.claim.deadlineWall - 50) continue;
    bot.timer = setTimeout(() => {
      bot.timer = null;
      if (!isCurrent() || room.bots.get(bot.seatId) !== bot || room.actionSerial !== serial || room.state.gameId !== gameId || room.state.phase !== phase || room.state.claim?.id !== claimId) return;
      try { dispatch(bot.seatId, { ...action, gameId }); }
      catch (error) { room.botErrors.push({ seatId: bot.seatId, code: error.code || 'INVALID', message: error.message }); if (room.botErrors.length > 20) room.botErrors.shift(); }
    }, delay);
    bot.timer.unref?.();
  }
}
