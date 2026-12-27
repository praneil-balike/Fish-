import { beforeAll, afterAll, describe, expect, it } from 'vitest';
import { io as clientIo } from 'socket.io-client';
import { server, io, rooms } from '../src/server/index.js';
import { HALF_SUITS, SEAT_IDS } from '../src/shared/cards.js';

let base, clients = [];
beforeAll(async () => { if (!server.listening) await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)); base = `http://127.0.0.1:${server.address().port}`; });
afterAll(async () => { clients.forEach(x => x.disconnect()); await new Promise(resolve => io.close(resolve)); await new Promise(resolve => server.close(resolve)); });
async function post(url, body) { const res = await fetch(base + url, { method:'POST', headers:{'content-type':'application/json'}, body:JSON.stringify(body) }); return { status:res.status, ...await res.json() }; }
function connect(roomId, token) { return new Promise((resolve, reject) => { const socket = clientIo(base, { auth:{roomId,token}, transports:['websocket'], reconnection:false }); socket.latest = null; socket.announcements = []; socket.on('state:snapshot', x => { socket.latest = x; }); socket.on('game:announcement', x => socket.announcements.push(x)); socket.once('connect', () => { clients.push(socket); const check = () => socket.latest ? resolve(socket) : setTimeout(check, 5); check(); }); socket.once('connect_error', reject); }); }
function waitFor(socket, predicate, timeout = 3000) { return new Promise((resolve, reject) => { const started = Date.now(); const check = () => { if (predicate(socket.latest)) resolve(socket.latest); else if (Date.now() - started > timeout) reject(Error('Timed out waiting for state')); else setTimeout(check, 5); }; check(); }); }
function command(socket, type, data = {}, commandId = crypto.randomUUID()) { return new Promise(resolve => socket.emit('command', { type, commandId, gameId:socket.latest.gameId, ...data }, resolve)); }
async function table() { const host = await post('/api/rooms', { name:'Host' }); const sockets = [await connect(host.roomId,host.token)], tokens = [host.token]; for (let i=1;i<6;i++) { const joined = await post(`/api/rooms/${host.roomId}/join`, { name:`Player ${i}`, seatId:SEAT_IDS[i] }); expect(joined.status).toBe(201); tokens.push(joined.token); sockets.push(await connect(host.roomId,joined.token)); } await waitFor(sockets[0],s => s.seats.every(x => x.connected)); return { roomId:host.roomId, sockets, tokens }; }
async function readyHumans(sockets) { await Promise.all(sockets.map(socket => waitFor(socket, state => state.phase === 'REVIEWING'))); for (const socket of sockets) expect((await command(socket, 'game:ready')).ok).toBe(true); }
const mapping = (set, seat) => Object.fromEntries(set.cards.map(id => [id,seat]));

describe('six independent socket clients', () => {
  it('keeps hand review locked and restores readiness after reconnecting', async () => {
    const { roomId, sockets, tokens } = await table();
    expect((await command(sockets[0], 'game:start')).ok).toBe(true);
    await Promise.all(sockets.map(socket => waitFor(socket, state => state.phase === 'REVIEWING')));
    const deadline = sockets[0].latest.review.deadlineWall;
    expect(sockets.every(socket => socket.latest.review.deadlineWall === deadline && socket.latest.hand.length === 9)).toBe(true);
    const actor = sockets.find(socket => socket.latest.viewerSeatId === socket.latest.activeSeatId);
    expect((await command(actor, 'game:ask', { targetSeatId:'B1', cardId:'S:2' })).ok).toBe(false);
    expect((await command(sockets[0], 'claim:call', { kind:'FISH', halfSuitId:HALF_SUITS[0].id })).ok).toBe(false);
    expect((await command(sockets[0], 'game:ready')).ok).toBe(true);
    await waitFor(sockets[0], state => state.review?.readySeatIds.length === 1);
    sockets[1].disconnect();
    const resumed = await connect(roomId, tokens[1]); sockets[1] = resumed;
    expect(resumed.latest.review).toMatchObject({ deadlineWall:deadline, readySeatIds:['A1'] });
    for (const socket of sockets.slice(1)) expect((await command(socket, 'game:ready')).ok).toBe(true);
    await Promise.all(sockets.map(socket => waitFor(socket, state => state.phase === 'PLAYING')));
    expect(sockets[0].latest.review).toBe(null);
  });
  it('opens play at the server deadline even when a human stays unready', async () => {
    const { roomId, sockets } = await table();
    rooms.get(roomId).reviewDurationMs = 250;
    expect((await command(sockets[0], 'game:start')).ok).toBe(true);
    await waitFor(sockets[0], state => state.phase === 'REVIEWING');
    sockets[5].disconnect();
    await waitFor(sockets[0], state => state.phase === 'PLAYING');
    expect(rooms.get(roomId).state.reviewReadySeatIds).toEqual([]);
    expect(sockets[0].latest.review).toBe(null);
  });
  it('validates host bot settings and exposes no bot credentials', async () => {
    const host = await post('/api/rooms', { name:'Host' });
    const socket = await connect(host.roomId, host.token);
    expect((await command(socket, 'lobby:fillBots', { difficulty:'Impossible' })).ok).toBe(false);
    expect((await command(socket, 'lobby:fillBots', { difficulty:'Custom', sliders:{ speed:50 } })).ok).toBe(false);
    expect(socket.latest.seats.filter(seat => seat.isBot)).toHaveLength(0);
    expect((await command(socket, 'lobby:fillBots', { difficulty:'Hard' })).ok).toBe(true);
    await waitFor(socket, state => state.seats.filter(seat => seat.isBot).length === 5);
    expect(rooms.get(host.roomId).tokens.size).toBe(1);
    expect(socket.latest.seats.filter(seat => seat.isBot).every(seat => seat.botDifficulty === 'Hard' && seat.botSliders === null)).toBe(true);
    expect((await command(socket, 'lobby:configureBot', { seatId:'B1', difficulty:'Expert' })).ok).toBe(true);
    await waitFor(socket, state => state.seats.find(seat => seat.id === 'B1').botDifficulty === 'Expert');
    expect(rooms.get(host.roomId).bots.get('B1').config.memoryHalfLife).toBe(Infinity);
  });
  it('reserves bot seats without human credentials and preserves them through a lobby shuffle', async () => {
    const host = await post('/api/rooms', { name:'Host' });
    const socket = await connect(host.roomId, host.token);
    for (const id of SEAT_IDS.slice(1)) expect((await command(socket, 'lobby:addBot', { seatId:id, name:`Bot ${id}` })).ok).toBe(true);
    await waitFor(socket, state => state.seats.filter(seat => seat.isBot).length === 5);
    expect((await post(`/api/rooms/${host.roomId}/join`, { name:'Intruder', seatId:'B1' })).status).toBe(409);
    expect(rooms.get(host.roomId).tokens.size).toBe(1);
    expect((await command(socket, 'lobby:removeBot', { seatId:'B1' })).ok).toBe(true);
    await waitFor(socket, state => !state.seats.find(seat => seat.id === 'B1').name);
    expect((await command(socket, 'lobby:addBot', { seatId:'B1' })).ok).toBe(true);
    expect((await command(socket, 'lobby:shuffleTeams')).ok).toBe(true);
    await waitFor(socket, state => state.seats.filter(seat => seat.isBot).length === 5 && state.viewerSeatId === state.hostSeatId);
    const room = rooms.get(host.roomId);
    expect([...room.bots.keys()].sort()).toEqual(socket.latest.seats.filter(seat => seat.isBot).map(seat => seat.id).sort());
    expect(socket.latest).not.toHaveProperty('history');
    expect((await command(socket, 'game:start')).ok).toBe(true);
    await waitFor(socket, state => state.phase === 'REVIEWING');
    expect(socket.latest.review.readySeatIds).toHaveLength(5);
    expect((await command(socket, 'game:ready')).ok).toBe(true);
    await waitFor(socket, state => state.phase === 'PLAYING');
    expect(socket.latest.seats.every(seat => seat.count === 9)).toBe(true);
  });
  it('lets a bot take a live turn using only its private projection', async () => {
    const host = await post('/api/rooms', { name:'Host' });
    const socket = await connect(host.roomId, host.token), room = rooms.get(host.roomId);
    room.botOptions = { delayMs: 0, seed: 19 };
    for (const id of SEAT_IDS.slice(1)) expect((await command(socket, 'lobby:addBot', { seatId:id })).ok).toBe(true);
    expect((await command(socket, 'game:start')).ok).toBe(true);
    await waitFor(socket, state => state.phase === 'REVIEWING');
    expect((await command(socket, 'game:ready')).ok).toBe(true);
    await waitFor(socket, state => state.phase !== 'REVIEWING');
    if (room.state.activeSeatId === room.state.hostSeatId && room.state.phase === 'PLAYING') {
      const cardId = socket.latest.legalCards[0];
      const target = room.state.seats.find(seat => seat.team !== room.state.hostSeatId[0] && seat.id !== room.state.owners[cardId]);
      expect((await command(socket, 'game:ask', { targetSeatId:target.id, cardId })).ok).toBe(true);
    }
    await waitFor(socket, () => room.state.history.some(event => ['ask','call','inherit','volunteer'].includes(event.type) && event.actor && room.bots.has(event.actor)), 3000);
    expect(room.botErrors).toEqual([]);
    if (room.state.history.some(event => event.type === 'ask')) expect([...room.bots.values()].some(bot => bot.brain.observedRequestCount() > 0)).toBe(true);
    expect(socket.latest).not.toHaveProperty('history');
  });
  it('finishes a live one-human, five-bot table at five points', async () => {
    const created = await post('/api/rooms', { name:'Host' });
    const socket = await connect(created.roomId, created.token), room = rooms.get(created.roomId);
    room.botOptions = { delayMs:0, seed:73 };
    expect((await command(socket, 'lobby:fillBots', { difficulty:'Normal' })).ok).toBe(true);
    expect((await command(socket, 'game:start')).ok).toBe(true);
    await waitFor(socket, state => state.phase === 'REVIEWING');
    expect((await command(socket, 'game:ready')).ok).toBe(true);
    for (let step = 0; step < 200 && room.state.phase !== 'GAME_OVER'; step++) {
      const before = room.state.revision, phase = room.state.phase;
      if (phase === 'PLAYING') {
        const set = HALF_SUITS.find(candidate => !room.state.resolved[candidate.id]);
        await command(socket, 'claim:call', { kind:'FISH', halfSuitId:set.id });
      } else if (phase === 'DECLARING' && room.state.claim.claimantSeatId === socket.latest.viewerSeatId) {
        const set = HALF_SUITS.find(candidate => candidate.id === room.state.claim.halfSuitId);
        await command(socket, 'claim:submit', { claimId:room.state.claim.id, mapping:mapping(set, socket.latest.viewerSeatId) });
      } else await new Promise(resolve => setTimeout(resolve, 5));
      if (room.state.revision === before) await new Promise(resolve => setTimeout(resolve, 5));
    }
    expect(room.state.phase).toBe('GAME_OVER');
    expect(Math.max(...Object.values(socket.latest.scores))).toBe(5);
    expect(room.botErrors).toEqual([]);
    expect(socket.latest).not.toHaveProperty('history');
  }, 15_000);
  it('keeps mixed rooms isolated and reconnects a human without replaying bot observations', async () => {
    const first = await post('/api/rooms', { name:'First' });
    const second = await post('/api/rooms', { name:'Second' });
    const hostA = await connect(first.roomId, first.token);
    const hostB = await connect(second.roomId, second.token);
    rooms.get(first.roomId).botOptions = { delayMs:0, seed:5 };
    rooms.get(second.roomId).botOptions = { delayMs:0, seed:7 };
    expect((await command(hostA, 'lobby:fillBots')).ok).toBe(true);
    expect((await command(hostB, 'lobby:fillBots')).ok).toBe(true);
    expect((await command(hostA, 'game:start')).ok).toBe(true);
    expect((await command(hostB, 'game:start')).ok).toBe(true);
    await waitFor(hostA, state => state.phase === 'REVIEWING');
    await waitFor(hostB, state => state.phase === 'REVIEWING');
    expect((await command(hostA, 'game:ready')).ok).toBe(true);
    expect((await command(hostB, 'game:ready')).ok).toBe(true);
    const gameA = hostA.latest.gameId, gameB = hostB.latest.gameId;
    expect(gameA).not.toBe(gameB);
    hostA.disconnect();
    await waitFor(hostB, state => state.gameId === gameB);
    const resumed = await connect(first.roomId, first.token);
    expect(resumed.latest.gameId).toBe(gameA);
    expect(resumed.latest.viewerSeatId).toBe('A1');
    expect(resumed.latest).not.toHaveProperty('history');
    expect(resumed.announcements.every(event => event.gameId === gameA)).toBe(true); // Live bot moves may arrive during reconnect.
    expect(rooms.get(first.roomId).bots.size).toBe(5);
    expect(rooms.get(second.roomId).bots.size).toBe(5);
    expect(rooms.get(second.roomId).state.gameId).toBe(gameB);
  });
  it('cancels a pending bot request when a human declaration changes the phase', async () => {
    const host = await post('/api/rooms', { name:'Host' });
    const socket = await connect(host.roomId, host.token), room = rooms.get(host.roomId);
    room.botOptions = { delayMs: 120, seed: 5 };
    for (const id of SEAT_IDS.slice(1)) expect((await command(socket, 'lobby:addBot', { seatId:id })).ok).toBe(true);
    expect((await command(socket, 'game:start')).ok).toBe(true);
    await waitFor(socket, state => state.phase === 'REVIEWING');
    expect((await command(socket, 'game:ready')).ok).toBe(true);
    await waitFor(socket, state => state.phase === 'PLAYING');
    if (room.state.activeSeatId === room.state.hostSeatId) {
      const cardId = socket.latest.legalCards[0];
      const target = room.state.seats.find(seat => seat.team !== room.state.hostSeatId[0] && seat.id !== room.state.owners[cardId]);
      expect((await command(socket, 'game:ask', { targetSeatId:target.id, cardId })).ok).toBe(true);
    }
    expect((await command(socket, 'claim:call', { kind:'FISH', halfSuitId:HALF_SUITS[0].id })).ok).toBe(true);
    await new Promise(resolve => setTimeout(resolve, 180));
    expect(room.state.phase).toBe('DECLARING');
    expect(room.state.history.filter(event => event.type === 'ask' && room.bots.has(event.actor))).toHaveLength(0);
    expect(room.botErrors).toEqual([]);
  });
  it('plays through a five-point victory, arbitrates simultaneous calls, reconnects, protects hands and rematches', async () => {
    const { roomId, sockets, tokens } = await table();
    expect((await post(`/api/rooms/${roomId}/join`, { name:'Seventh', seatId:'A1' })).status).toBe(409);
    const rogue = clientIo(base, { auth:{ roomId, token:'forged' }, transports:['websocket'], reconnection:false });
    let leaked = false; rogue.on('state:snapshot', () => { leaked = true; });
    await new Promise(resolve => rogue.once('connect_error', resolve));
    expect(rogue.connected).toBe(false); expect(leaked).toBe(false); rogue.disconnect();
    expect((await command(sockets[1],'game:start')).ok).toBe(false);
    expect((await command(sockets[0],'game:start')).ok).toBe(true);
    await readyHumans(sockets);
    await Promise.all(sockets.map(s => waitFor(s,x => x.phase === 'PLAYING')));
    const gameId = sockets[0].latest.gameId;
    for (const socket of sockets) { const own = rooms.get(roomId).state; expect(socket.latest.hand).toHaveLength(9); expect(socket.latest.hand.every(id => own.owners[id] === socket.latest.viewerSeatId)).toBe(true); expect(JSON.stringify(socket.latest)).not.toContain('"owners"'); expect(socket.latest).not.toHaveProperty('history'); }
    const actor = sockets.find(s => s.latest.viewerSeatId === sockets[0].latest.activeSeatId);
    const target = sockets.find(s => s.latest.viewerSeatId[0] !== actor.latest.viewerSeatId[0]);
    const cardId = actor.latest.legalCards[0];
    const askId = crypto.randomUUID(); const beforeAskRevision = sockets[0].latest.revision; const asked = await command(actor,'game:ask',{ targetSeatId:target.latest.viewerSeatId,cardId },askId);
    expect(asked.ok).toBe(true); expect(await command(actor,'game:ask',{ targetSeatId:target.latest.viewerSeatId,cardId },askId)).toEqual(asked);
    await waitFor(sockets[0],x => x.revision > beforeAskRevision);
    for (const socket of sockets) { expect(socket.latest).not.toHaveProperty('history'); expect(socket.announcements.filter(x => x.type === 'ask')).toHaveLength(1); expect(socket.announcements[0]).toMatchObject({ type:'ask', actor:actor.latest.viewerSeatId, target:target.latest.viewerSeatId, cardId }); }
    const previous = sockets[2]; previous.disconnect();
    await waitFor(sockets[0],x => !x.seats[2].connected);
    const resumed = await connect(roomId,tokens[2]); sockets[2] = resumed;
    expect(resumed.latest.viewerSeatId).toBe('A2'); expect(resumed.latest.hand.every(id => rooms.get(roomId).state.owners[id] === 'A2')).toBe(true);
    expect(resumed.latest).not.toHaveProperty('history'); expect(resumed.announcements).toHaveLength(0);
    let set = HALF_SUITS[0];
    const first = command(sockets[0],'claim:call',{ kind:'NO_FISH',halfSuitId:set.id });
    const competing = command(sockets[4],'claim:call',{ kind:'NO_FISH',halfSuitId:HALF_SUITS[1].id });
    const outcomes = await Promise.all([first,competing]); expect(outcomes.filter(x => x.ok)).toHaveLength(1);
    await waitFor(sockets[1],x => x.phase === 'NO_FISH_GRACE');
    const pending = sockets[1].latest.claim; const oldId = pending.id;
    set = HALF_SUITS.find(x => x.id === pending.halfSuitId);
    sockets[5].disconnect();
    await waitFor(sockets[0],x => !x.seats[5].connected);
    sockets[5] = await connect(roomId,tokens[5]);
    expect(sockets[5].latest.claim.id).toBe(oldId);
    expect(sockets[5].latest.claim.deadlineWall).toBe(pending.deadlineWall);
    expect((await command(sockets[0],'claim:submit',{ claimId:oldId,mapping:mapping(set,'B1') })).ok).toBe(false);
    const counter = await command(sockets[1],'claim:call',{ kind:'FISH',halfSuitId:set.id });
    expect(counter.ok).toBe(true);
    await waitFor(sockets[0],x => x.phase === 'DECLARING' && x.claim.id !== oldId);
    expect((await command(sockets[0],'claim:submit',{ claimId:oldId,mapping:mapping(set,'B1') })).ok).toBe(false);
    const claimId = sockets[1].latest.claim.id;
    sockets[1].disconnect();
    await waitFor(sockets[0],x => !x.seats[1].connected);
    sockets[1] = await connect(roomId,tokens[1]);
    expect(sockets[1].latest.claim.id).toBe(claimId);
    expect((await command(sockets[1],'claim:submit',{ claimId,mapping:mapping(set,'B1') })).ok).toBe(true);
    await waitFor(sockets[0],x => !!x.resolved[set.id]);
    expect(sockets[0].latest).not.toHaveProperty('history');
    expect(sockets[0].latest.resolved[set.id]).toEqual({ awardedTeam:expect.any(String), correct:expect.any(Boolean), kind:'FISH' });
    expect(sockets[0].announcements.findLast(x => x.type === 'resolve').actual).toBeDefined();
    for (const nextSet of HALF_SUITS.filter(x => x.id !== set.id)) {
      if (sockets[0].latest.phase === 'GAME_OVER') break;
      if (sockets[0].latest.phase === 'FORCED_ENDGAME') {
        const team = rooms.get(roomId).state.seats.find(x => Object.values(rooms.get(roomId).state.owners).includes(x.id)).team;
        const volunteer = sockets.find(s => s.latest.viewerSeatId[0] === team);
        if (!sockets[0].latest.finalDeclarerSeatId) await command(volunteer,'endgame:volunteer');
        await command(volunteer,'endgame:submit',{ halfSuitId:nextSet.id,mapping:mapping(nextSet,volunteer.latest.viewerSeatId) });
      } else {
        const caller = sockets[0];
        const called = await command(caller,'claim:call',{ kind:'FISH',halfSuitId:nextSet.id }); expect(called.ok).toBe(true);
        await waitFor(caller,x => x.claim?.halfSuitId === nextSet.id);
        await command(caller,'claim:submit',{ claimId:caller.latest.claim.id,mapping:mapping(nextSet,'A1') });
      }
      await waitFor(sockets[0],x => x.resolved[nextSet.id] || x.phase === 'GAME_OVER');
    }
    expect(sockets[0].latest.phase).toBe('GAME_OVER');
    expect(Math.max(...Object.values(sockets[0].latest.scores))).toBe(5);
    expect(Object.keys(sockets[0].latest.resolved).length).toBeLessThan(9);
    expect((await command(sockets[0],'game:rematch')).ok).toBe(true);
    await waitFor(sockets[0],x => x.phase === 'LOBBY');
    expect((await command(sockets[0],'game:start',{ gameId })).ok).toBe(true); // lobby start takes no game ID
    await readyHumans(sockets);
    await waitFor(sockets[0],x => x.phase === 'PLAYING' && x.gameId !== gameId);
    expect((await command(sockets[0],'claim:call',{ gameId,kind:'FISH',halfSuitId:set.id })).ok).toBe(false);
  }, 15000);
});
