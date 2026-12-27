import express from 'express';
import { createServer } from 'node:http';
import { Server } from 'socket.io';
import { createHash, randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { createRoom, joinSeat, chooseSeat, clearSeat, addBot, fillBots, configureBot, configureBots, removeBot, setTeamName, shuffleTeams, startGame, readyForPlay, expireReview, ask, callClaim, submitClaim, expireGrace, volunteer, submitForced, chooseInheritor, rematch, realClock, assertInvariants } from '../shared/engine.js';
import { SEAT_IDS } from '../shared/cards.js';
import { snapshot } from './projection.js';
import { createBotController, clearBotTimer, clearBotTimers, resetBotBrain, reconcileBots } from './bots/controller.js';

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '12kb' }));
const server = createServer(app);
const io = new Server(server, { transports: ['websocket', 'polling'], maxHttpBufferSize: 12000,
  allowRequest: (req, callback) => { try { callback(null, !req.headers.origin || new URL(req.headers.origin).host === req.headers.host); } catch { callback(null, false); } } });
const rooms = new Map();
const hash = token => createHash('sha256').update(token).digest('hex');
const token = () => randomBytes(32).toString('base64url');
const roomId = () => randomBytes(16).toString('hex');
const inputName = name => typeof name === 'string' && name.trim().length > 0 && name.trim().length <= 24;
const httpError = (res, status, message) => res.status(status).json({ error: message });
const sameOrigin = req => { try { return !req.headers.origin || new URL(req.headers.origin).host === req.headers.host; } catch { return false; } };
const attempts = new Map();
function throttle(req, key, max, windowMs) {
  const id = `${req.ip}:${key}`; const now = Date.now(); const record = attempts.get(id) || { count: 0, until: now + windowMs };
  if (record.until < now) { record.count = 0; record.until = now + windowMs; }
  record.count++; attempts.set(id, record); return record.count <= max;
}
function publish(room) {
  for (const [seatId, socket] of room.sockets) if (socket.connected) socket.emit('state:snapshot', snapshot(room.state, seatId));
}
function announce(room, type, state) {
  const entry = state.history.findLast(event => event.type === (type === 'game:ask' ? 'ask' : 'resolve'));
  if (!entry) return;
  const payload = entry.type === 'ask'
    ? { type: 'ask', gameId: state.gameId, serial:room.actionSerial, actor: entry.actor, target: entry.target, cardId: entry.cardId, success: entry.success }
    : { type: 'resolve', gameId: state.gameId, serial:room.actionSerial, halfSuitId: entry.halfSuitId, correct: entry.correct, awardedTeam: entry.awardedTeam, submitted: entry.submitted, actual: entry.actual };
  for (const socket of room.sockets.values()) if (socket.connected) socket.emit('game:announcement', payload);
  for (const bot of room.bots.values()) bot.brain.observe(structuredClone(payload), snapshot(room.state, bot.seatId));
}
function setState(room, state, announcementType = null) {
  assertInvariants(state);
  clearTimeout(room.reviewTimer); room.reviewTimer = null;
  room.state = state; room.touchedAt = Date.now(); room.actionSerial++; publish(room);
  if (announcementType === 'game:ask' || announcementType === 'claim:submit' || announcementType === 'endgame:submit') announce(room, announcementType, state);
  if (state.phase === 'NO_FISH_GRACE') {
    const claimId = state.claim.id;
    const delay = Math.max(1, state.claim.deadlineWall - Date.now() + 2);
    setTimeout(() => {
      const next = expireGrace(room.state, claimId, realClock);
      if (next !== room.state) setState(room, next);
    }, delay).unref();
  }
  if (state.phase === 'REVIEWING') {
    const gameId = state.gameId;
    room.reviewTimer = setTimeout(() => {
      if (room.state.gameId !== gameId) return;
      const next = expireReview(room.state, realClock);
      if (next !== room.state) setState(room, next);
    }, Math.max(1, state.reviewDeadlineMono - realClock.now() + 2));
    room.reviewTimer.unref();
  }
  reconcileBots(room, {
    getView: seatId => snapshot(room.state, seatId),
    isCurrent: () => rooms.get(room.state.roomId) === room,
    dispatch: (seatId, command) => {
      if (!['game:ask', 'game:chooseInheritor', 'claim:call', 'claim:submit', 'endgame:volunteer', 'endgame:submit'].includes(command.type)) throw new Error('Invalid bot action.');
      return applyAction(room, seatId, command);
    }
  });
}
app.use('/api', (req, res, next) => {
  if (req.method !== 'GET' && !sameOrigin(req)) return httpError(res, 403, 'Invalid origin.');
  next();
});
app.get('/api/health', (_req, res) => res.json({ ok: true }));
app.post('/api/rooms', (req, res) => {
  if (!throttle(req, 'create', 10, 60_000)) return httpError(res, 429, 'Please wait before creating another room.');
  if (!inputName(req.body?.name)) return httpError(res, 400, 'Enter a name up to 24 characters.');
  const id = roomId(), credential = token();
  const state = createRoom(id, req.body.name);
  rooms.set(id, { state, tokens: new Map([[hash(credential), 'A1']]), sockets: new Map(), bots: new Map(), botOptions: {}, botErrors: [], seen: new Map(), actionSerial: 0, touchedAt: Date.now() });
  res.status(201).json({ roomId: id, token: credential });
});
app.get('/api/rooms/:id', (req, res) => {
  const room = rooms.get(req.params.id);
  if (!room) return httpError(res, 404, 'Room not found.');
  res.json({ roomId: req.params.id, phase: room.state.phase, availableSeats: room.state.phase === 'LOBBY' ? room.state.seats.filter(x => !x.name).map(x => x.id) : [] });
});
app.post('/api/rooms/:id/join', (req, res) => {
  if (!throttle(req, 'join', 30, 60_000)) return httpError(res, 429, 'Please wait before joining again.');
  const room = rooms.get(req.params.id);
  if (!room) return httpError(res, 404, 'Room not found.');
  if (!inputName(req.body?.name) || !SEAT_IDS.includes(req.body?.seatId)) return httpError(res, 400, 'Choose a seat and enter a name.');
  try {
    const next = joinSeat(room.state, req.body.seatId, req.body.name);
    const credential = token(); room.tokens.set(hash(credential), req.body.seatId);
    setState(room, next); res.status(201).json({ roomId: req.params.id, token: credential });
  } catch (error) { httpError(res, 409, error.message); }
});

function applyAction(room, seatId, command, actorSocket = null) {
  const { type, gameId } = command;
  if (type !== 'game:ready' && room.state.phase === 'REVIEWING' && realClock.now() >= room.state.reviewDeadlineMono) setState(room, expireReview(room.state, realClock));
  let next;
  switch (type) {
    case 'lobby:chooseSeat': next = chooseSeat(room.state, seatId, command.seatId); break;
    case 'lobby:clearSeat': next = clearSeat(room.state, seatId, command.seatId); break;
    case 'lobby:addBot': next = addBot(room.state, seatId, command.seatId, command.name, command.difficulty, command.sliders); break;
    case 'lobby:fillBots': next = fillBots(room.state, seatId, command.difficulty, command.sliders); break;
    case 'lobby:configureBot': next = configureBot(room.state, seatId, command.seatId, command.difficulty, command.sliders); break;
    case 'lobby:configureBots': next = configureBots(room.state, seatId, command.difficulty, command.sliders); break;
    case 'lobby:removeBot': next = removeBot(room.state, seatId, command.seatId); break;
    case 'lobby:teamName': next = setTeamName(room.state, seatId, command.team, command.name); break;
    case 'lobby:shuffleTeams': next = shuffleTeams(room.state, seatId); break;
    case 'game:start': next = startGame(room.state, seatId, undefined, realClock, process.env.NODE_ENV === 'test' ? room.reviewDurationMs : undefined); break;
    case 'game:ready': next = readyForPlay(room.state, seatId, gameId); break;
    case 'game:ask': next = ask(room.state, seatId, gameId, command.targetSeatId, command.cardId); break;
    case 'game:chooseInheritor': next = chooseInheritor(room.state, seatId, gameId, command.targetSeatId); break;
    case 'claim:call': next = callClaim(room.state, seatId, gameId, command.kind, command.halfSuitId); break;
    case 'claim:submit': next = submitClaim(room.state, seatId, gameId, command.claimId, command.mapping); break;
    case 'endgame:volunteer': next = volunteer(room.state, seatId, gameId); break;
    case 'endgame:submit': next = submitForced(room.state, seatId, gameId, command.halfSuitId, command.mapping); break;
    case 'game:rematch': next = rematch(room.state, seatId); break;
    default: throw new Error('Unknown command.');
  }
  if (type === 'lobby:chooseSeat') {
    if (!actorSocket) throw new Error('Only a connected human can change seats.');
    for (const [credentialHash, id] of room.tokens) if (id === seatId) room.tokens.set(credentialHash, command.seatId);
    room.sockets.delete(seatId); room.sockets.set(command.seatId, actorSocket);
    actorSocket.data.seatId = command.seatId;
  }
  if (type === 'lobby:clearSeat') for (const [credentialHash, id] of room.tokens) if (id === command.seatId) room.tokens.delete(credentialHash);
  const botController = id => { const occupant = next.seats.find(x => x.id === id); return createBotController(id, { ...room.botOptions, difficulty:occupant.botDifficulty, sliders:occupant.botSliders }); };
  if (type === 'lobby:addBot' || type === 'lobby:configureBot') { clearBotTimer(room.bots.get(command.seatId)); room.bots.set(command.seatId, botController(command.seatId)); }
  if (type === 'lobby:fillBots' || type === 'lobby:configureBots') for (const occupant of next.seats.filter(x => x.isBot)) {
    clearBotTimer(room.bots.get(occupant.id)); room.bots.set(occupant.id, botController(occupant.id));
  }
  if (type === 'lobby:removeBot') { clearBotTimer(room.bots.get(command.seatId)); room.bots.delete(command.seatId); }
  if (type === 'lobby:shuffleTeams') {
    const moves = next.history.at(-1).moves;
    for (const [credentialHash, id] of room.tokens) room.tokens.set(credentialHash, moves[id]);
    const sockets = new Map(); for (const [id, client] of room.sockets) { const destination = moves[id]; client.data.seatId = destination; sockets.set(destination, client); }
    room.sockets = sockets;
    room.bots = new Map([...room.bots].map(([id, bot]) => { bot.seatId = moves[id]; return [moves[id], bot]; }));
  }
  if (type === 'game:rematch') for (const bot of room.bots.values()) resetBotBrain(bot);
  setState(room, next, type);
  return { ok: true, revision: next.revision };
}

io.use((socket, next) => {
  try {
    const { roomId: id, token: credential } = socket.handshake.auth || {};
    const room = typeof id === 'string' && rooms.get(id);
    const seatId = room && typeof credential === 'string' && room.tokens.get(hash(credential));
    if (!seatId) return next(new Error('Seat credential is missing or invalid.'));
    socket.data.roomId = id; socket.data.seatId = seatId; next();
  } catch { next(new Error('Could not authenticate.')); }
});
io.on('connection', socket => {
  const room = rooms.get(socket.data.roomId), seatId = socket.data.seatId;
  let rejected = { count: 0, until: Date.now() + 60_000 };
  const old = room.sockets.get(seatId);
  if (old && old.id !== socket.id) { old.emit('session:replaced'); old.disconnect(true); }
  room.sockets.set(seatId, socket);
  room.state = structuredClone(room.state);
  room.state.seats.find(x => x.id === seatId).connected = true; room.state.revision++;
  publish(room);
  socket.on('session:heartbeat', () => { room.touchedAt = Date.now(); });
  socket.on('state:sync', () => socket.emit('state:snapshot', snapshot(room.state, seatId)));
  socket.on('command', (command, ack) => {
    const seatId = socket.data.seatId;
    const reply = typeof ack === 'function' ? ack : () => {};
    try {
      if (Date.now() > rejected.until) rejected = { count: 0, until: Date.now() + 60_000 };
      const graceCounter = room.state.phase === 'NO_FISH_GRACE' && command?.type === 'claim:call' && command?.kind === 'FISH';
      if (rejected.count >= 80 && !graceCounter) throw Object.assign(new Error('Too many rejected commands. Please wait a moment.'), { code: 'RATE_LIMITED' });
      if (!command || typeof command !== 'object' || Array.isArray(command) || JSON.stringify(command).length > 10000) throw new Error('Invalid command.');
      const { type, commandId } = command;
      if (typeof type !== 'string' || typeof commandId !== 'string' || !/^[a-zA-Z0-9_-]{8,80}$/.test(commandId)) throw new Error('Invalid command.');
      if (room.sockets.get(seatId)?.id !== socket.id) throw new Error('This connection was replaced.');
      const key = `${seatId}:${commandId}`;
      if (room.seen.has(key)) { reply(room.seen.get(key)); return; }
      const result = applyAction(room, seatId, command, socket);
      room.seen.set(key, result);
      if (room.seen.size > 5000) room.seen.delete(room.seen.keys().next().value);
      reply(result);
    } catch (error) { if (error.code !== 'RATE_LIMITED') rejected.count++; reply({ ok: false, code: error.code || 'INVALID', error: error.message || 'Command rejected.' }); }
  });
  socket.on('disconnect', () => {
    const seatId = socket.data.seatId;
    if (room.sockets.get(socket.data.seatId)?.id !== socket.id) return;
    room.sockets.delete(socket.data.seatId);
    room.state = structuredClone(room.state); room.state.seats.find(x => x.id === socket.data.seatId).connected = false; room.state.revision++;
    room.touchedAt = Date.now(); publish(room);
  });
});

const ttl = (Number(process.env.ROOM_TTL_HOURS) || 24) * 60 * 60 * 1000;
setInterval(() => { const now = Date.now(); for (const [id, room] of rooms) if (room.sockets.size === 0 && now - room.touchedAt > ttl) { clearBotTimers(room); clearTimeout(room.reviewTimer); rooms.delete(id); } for (const [id, record] of attempts) if (record.until < now) attempts.delete(id); }, 60_000).unref();
server.on('close', () => { for (const room of rooms.values()) { clearBotTimers(room); clearTimeout(room.reviewTimer); } });

if (process.env.NODE_ENV === 'production') {
  const dist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../dist');
  if (!existsSync(path.join(dist, 'index.html'))) throw new Error('Frontend build missing. Run npm run build first.');
  app.use(express.static(dist));
  app.get(/.*/, (req, res) => { if (req.path.startsWith('/api/') || req.path.startsWith('/socket.io/')) return res.status(404).end(); res.sendFile(path.join(dist, 'index.html')); });
}
const port = Number(process.env.PORT) || 3000;
if (process.env.NODE_ENV !== 'test') server.listen(port, '0.0.0.0', () => console.log(`Fish server listening on ${port}`));
export { app, server, io, rooms };
