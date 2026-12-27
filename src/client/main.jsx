import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { io } from 'socket.io-client';
import { CARDS, CARD_BY_ID, HALF_SUITS, SEAT_IDS } from '../shared/cards.js';
import { BOT_DIFFICULTIES, BOT_SLIDER_KEYS, DEFAULT_BOT_SLIDERS } from '../shared/bot-options.js';
import './style.css';

const roomFromPath = () => location.pathname.match(/^\/room\/([a-f0-9]{32})$/)?.[1] || null;
const stored = id => localStorage.getItem(`fish:${id}`);
const nameOf = (state, id) => state?.seats.find(s => s.id === id)?.name || id;
const setOf = id => HALF_SUITS.find(set => set.id === id);
const cardName = id => CARD_BY_ID[id]?.label || id;
const teamMark = team => team === 'A' ? 'A' : 'B';
const publicError = error => error?.message || 'Something went wrong.';
function useRoom(roomId, credential) {
  const [socket, setSocket] = useState(null), [state, setState] = useState(null), [connection, setConnection] = useState('connecting'), [error, setError] = useState(''), [announcement, setAnnouncement] = useState(null), [failedAsks, setFailedAsks] = useState([]);
  const announcementTimer = useRef(null);
  const failedAskTimers = useRef(new Set());
  useEffect(() => {
    setState(null); setAnnouncement(null); setFailedAsks([]); clearTimeout(announcementTimer.current);
    for (const timer of failedAskTimers.current) clearTimeout(timer);
    failedAskTimers.current.clear();
    if (!roomId || !credential) return;
    const next = io({ auth: { roomId, token: credential }, transports: ['websocket', 'polling'], reconnection: true, reconnectionDelay: 500, reconnectionDelayMax: 5000 });
    setSocket(next); setConnection('connecting');
    next.on('connect', () => { setConnection('connected'); setError(''); next.emit('state:sync'); });
    next.on('disconnect', () => setConnection('reconnecting'));
    next.on('connect_error', err => { setConnection('reconnecting'); setError(err.message); });
    next.on('session:replaced', () => { setConnection('replaced'); setError('This seat was opened in another browser.'); next.disconnect(); });
    next.on('state:snapshot', incoming => {
      setState(old => !old || incoming.revision >= old.revision ? incoming : old);
      if (['LOBBY', 'NO_FISH_GRACE', 'DECLARING'].includes(incoming.phase)) { clearTimeout(announcementTimer.current); setAnnouncement(null); }
    });
    next.on('game:announcement', incoming => {
      setAnnouncement(incoming);
      clearTimeout(announcementTimer.current);
      announcementTimer.current = setTimeout(() => setAnnouncement(null), incoming.type === 'resolve' ? 7000 : 5000);
      if (incoming.type === 'ask' && !incoming.success) {
        setFailedAsks(old => [...old, incoming]);
        const timer = setTimeout(() => { setFailedAsks(old => old.filter(event => event.serial !== incoming.serial)); failedAskTimers.current.delete(timer); }, 5000);
        failedAskTimers.current.add(timer);
      }
    });
    const heartbeat = setInterval(() => { if (next.connected) next.emit('session:heartbeat'); }, 60_000);
    return () => { clearInterval(heartbeat); clearTimeout(announcementTimer.current); for (const timer of failedAskTimers.current) clearTimeout(timer); failedAskTimers.current.clear(); next.disconnect(); };
  }, [roomId, credential]);
  return { socket, state, connection, error, announcement, failedAsks };
}
function Button({ children, className = '', ...props }) { return <button className={`button ${className}`} {...props}>{children}</button>; }
function Brand() { return <div className="brand"><img className="brand-mark" src="/art/reel-stamp.svg" alt=""/><span>FISH</span><small>THE REEF CLUB</small></div>; }
function App() {
  const [roomId, setRoomId] = useState(roomFromPath), [credential, setCredential] = useState(roomFromPath() ? stored(roomFromPath()) : null);
  const [name, setName] = useState(''), [joinInfo, setJoinInfo] = useState(null), [seatChoice, setSeatChoice] = useState(''), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const { socket, state, connection, error: connectionError, announcement, failedAsks } = useRoom(roomId, credential);
  useEffect(() => { if (!roomId || credential) return; fetch(`/api/rooms/${roomId}`).then(r => r.json().then(data => { if (!r.ok) throw Error(data.error); setJoinInfo(data); setSeatChoice(data.availableSeats[0] || ''); })).catch(e => setError(publicError(e))); }, [roomId, credential]);
  useEffect(() => { const onPop = () => { const id = roomFromPath(); setRoomId(id); setCredential(id ? stored(id) : null); }; window.addEventListener('popstate', onPop); return () => window.removeEventListener('popstate', onPop); }, []);
  async function api(url, body) { const response = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); const result = await response.json(); if (!response.ok) throw Error(result.error || 'Request failed.'); return result; }
  function enter(result) { localStorage.setItem(`fish:${result.roomId}`, result.token); history.pushState({}, '', `/room/${result.roomId}`); setRoomId(result.roomId); setCredential(result.token); setError(''); }
  async function create() { setBusy(true); setError(''); try { enter(await api('/api/rooms', { name })); } catch (e) { setError(publicError(e)); } finally { setBusy(false); } }
  async function join() { setBusy(true); setError(''); try { enter(await api(`/api/rooms/${roomId}/join`, { name, seatId: seatChoice })); } catch (e) { setError(publicError(e)); } finally { setBusy(false); } }
  function leave() { history.pushState({}, '', '/'); setRoomId(null); setCredential(null); setJoinInfo(null); setError(''); }
  function forgetSeat() { localStorage.removeItem(`fish:${roomId}`); setCredential(null); setError(''); }
  if (!roomId) return <Landing name={name} setName={setName} create={create} busy={busy} error={error} />;
  if (!credential) return <main className="shell join-shell"><div className="topline"><button className="link" onClick={leave}>← Home</button><Brand/></div><div className="join-card panel"><div className="join-illustration"><img src="/art/mascot.svg" alt="An illustrated fish carrying a card"/></div><div className="join-form"><p className="edition">INVITATION · PRIVATE TABLE</p><h1>Take your seat.</h1><p>Choose a team seat and join the table. Your name will be visible to the other players.</p>{joinInfo?.phase !== 'LOBBY' && joinInfo && <p className="error">This game is already underway. Only seated players can reconnect.</p>}<label>Your name<input value={name} maxLength={24} onChange={e => setName(e.target.value)} placeholder="e.g. Maya" autoFocus/></label><label>Team seat<select value={seatChoice} onChange={e => setSeatChoice(e.target.value)}><option value="">Choose a seat</option>{joinInfo?.availableSeats.map(id => <option key={id} value={id}>{id[0] === 'A' ? 'A · Reef' : 'B · Current'} · {id}</option>)}</select></label><Button disabled={busy || !name.trim() || !seatChoice} onClick={join}>Take this seat →</Button>{error && <p role="alert" className="error">{error}</p>}</div></div></main>;
  if (!state) return <main className="shell loading"><img src="/art/mascot.svg" alt=""/><h1>Finding your reef…</h1><p>{connectionError || 'Connecting to the table'}</p>{connectionError && <Button onClick={forgetSeat}>Try a new seat</Button>}<Button onClick={leave} className="ghost">Home</Button></main>;
  return <Game state={state} socket={socket} connection={connection} connectionError={connectionError} announcement={announcement} failedAsks={failedAsks} leave={leave}/>;
}
function Landing({ name, setName, create, busy, error }) {
  const [code, setCode] = useState('');
  const joinByLink = () => { const id = code.trim().match(/[a-f0-9]{32}/)?.[0]; if (id) location.assign(`/room/${id}`); };
  return <main className="shell landing">
    <header className="site-header"><Brand/><a href="#rules">How to play</a></header>
    <section className="hero">
      <div className="hero-copy">
        <p className="edition">A CARD GAME FOR SIX · PRIVATE TABLES</p>
        <h1>Good cards.<br/><em>Better memory.</em></h1>
        <p className="hero-lede">Ask for a card. Remember who has what. Call the exact six-card set before the other team does.</p>
        <div className="create-form panel"><label>Your name<input value={name} onChange={e => setName(e.target.value)} maxLength={24} placeholder="What should we call you?" onKeyDown={e => e.key === 'Enter' && !busy && name.trim() && create()}/></label><Button disabled={busy || !name.trim()} onClick={create}>Create a room <span aria-hidden="true">→</span></Button></div>
        <div className="join-line"><label htmlFor="join-link">Have an invitation?</label><input id="join-link" aria-label="Paste a room link or ID" value={code} onChange={e => setCode(e.target.value)} placeholder="Paste your invite link"/><Button className="ghost" onClick={joinByLink} disabled={!/[a-f0-9]{32}/.test(code)}>Join</Button></div>
        {error && <p role="alert" className="error">{error}</p>}
      </div>
      <div className="hero-art"><div className="art-orbit"><img src="/art/mascot.svg" alt="An illustrated fish carrying an ace of hearts"/></div><div className="art-caption">THE REEF CLUB <span>EST. AT YOUR TABLE</span></div></div>
    </section>
    <section id="rules" className="rules-section"><div className="section-heading"><h2>The rules, in a hand</h2><p>Nine sets. Six cards each. First team to five.</p></div><div className="rule-grid"><article><strong>ASK</strong><h3>Find the missing card</h3><p>Ask an opponent for a card from a set in your hand. A hit keeps your turn; a miss passes it to them.</p></article><article><strong>CALL</strong><h3>Name every owner</h3><p>Anyone can call Fish or No Fish. Assign each of the six cards to an exact player. A mistake gives the point away.</p></article><article><strong>COUNTER</strong><h3>Beat the clock</h3><p>After No Fish, the opposing team has six seconds to counter with Fish for the same set.</p></article></div></section>
    <footer>One link. Six seats. No accounts.</footer>
  </main>;
}
function Game({ state, socket, connection, connectionError, announcement, failedAsks, leave }) {
  const [error, setError] = useState(''), [busy, setBusy] = useState(false), [showRules, setShowRules] = useState(false), [copied, setCopied] = useState(false);
  const [selectedSetId, setSelectedSetId] = useState(''), [selectedTargetId, setSelectedTargetId] = useState('');
  const rulesButton = useRef(null);
  const poolRef = useRef(null);
  const viewer = state.viewerSeatId, invite = `${location.origin}/room/${state.roomId}`;
  const canAsk = state.phase === 'PLAYING' && state.activeSeatId === viewer && !state.pendingTurnSeatId;
  const opponents = state.seats.filter(seat => seat.team !== viewer[0] && seat.count > 0);
  const targetId = opponents.some(seat => seat.id === selectedTargetId) ? selectedTargetId : opponents[0]?.id || '';
  const currentAsk = announcement?.type === 'ask' && announcement.gameId === state.gameId ? announcement : null;
  const visibleFailedAsks = failedAsks.filter(event => event.gameId === state.gameId && event.serial !== currentAsk?.serial);
  const highlightedAsk = currentAsk || visibleFailedAsks.at(-1) || null;
  useEffect(() => { setSelectedSetId(''); setSelectedTargetId(''); }, [state.gameId]);
  async function send(type, data = {}) { if (!socket?.connected || busy) return; setBusy(true); setError(''); try { const response = await new Promise(resolve => socket.timeout(8000).emit('command', { type, commandId: crypto.randomUUID(), gameId: state.gameId, ...data }, (err, result) => resolve(err ? { ok: false, error: 'Connection timed out. Check the table before trying again.' } : result))); if (!response.ok) setError(response.error); } catch (e) { setError(publicError(e)); } finally { setBusy(false); } }
  async function copyInvite() { try { await navigator.clipboard.writeText(invite); setCopied(true); setTimeout(() => setCopied(false), 1800); } catch { window.prompt('Copy your private invite link:', invite); } }
  const scores = state.scores;
  return <main className={`shell game-shell phase-${state.phase.toLowerCase()} ${canAsk ? 'my-turn' : ''}`}>
    <header className="game-header"><Brand/><div className="header-actions"><span className={`connection ${connection}`}>{connection === 'connected' ? 'Live table' : connection === 'replaced' ? 'Seat opened elsewhere' : 'Reconnecting…'}</span><button className="link" ref={rulesButton} onClick={() => setShowRules(true)}>Rules</button><button className="link" onClick={leave}>Leave view</button></div></header>
    {announcement?.gameId === state.gameId && state.phase !== 'LOBBY' && <Announcement state={state} announcement={announcement}/>}
    <div className="sr-only" role="status" aria-live={state.phase === 'NO_FISH_GRACE' ? 'assertive' : 'polite'}>{state.phase === 'NO_FISH_GRACE' ? `No Fish called for ${setOf(state.claim.halfSuitId).name}. The opposing team has six seconds to counter with Fish.` : state.phase === 'DECLARING' ? `${nameOf(state, state.claim.claimantSeatId)} is declaring ${setOf(state.claim.halfSuitId).name}.` : state.phase === 'GAME_OVER' ? `${state.teamNames[scores.A >= 5 ? 'A' : 'B']} wins, ${scores.A} to ${scores.B}.` : state.phase === 'PLAYING' && state.activeSeatId === viewer ? 'Your turn to ask or declare.' : ''}</div>
    {connectionError && connection !== 'connected' && <div role="status" className="notice">{connectionError}. Your seat stays reserved while the server is running.</div>}
    {error && <div role="alert" className="notice error-notice">{error}<button aria-label="Dismiss error" onClick={() => setError('')}>×</button></div>}
    {state.phase === 'LOBBY' ? <Lobby state={state} viewer={viewer} send={send} busy={busy} copyInvite={copyInvite} copied={copied} invite={invite}/> : <div className="game-layout">
      <section className="table-column" aria-label="Game table">
        <div className="scoreboard"><div className="score-side reef"><span><b className="team-seal">A</b>{state.teamNames.A}</span><strong>{scores.A}</strong></div><div className="score-middle">FIRST TO FIVE</div><div className="score-side current"><strong>{scores.B}</strong><span>{state.teamNames.B}<b className="team-seal">B</b></span></div></div>
        <div className="pool" ref={poolRef}><div className="pool-top"><span>THE TABLE</span><span>{Object.keys(state.resolved).length} of 9 sets claimed</span></div><div className="seat-ring">{seatOrderFor(viewer).map(id => <Seat key={id} id={id} state={state} own={id === viewer} ask={highlightedAsk} canTarget={canAsk && opponents.some(seat => seat.id === id)} targetSelected={canAsk && targetId === id} onSelectTarget={setSelectedTargetId}/>)}</div>{visibleFailedAsks.map(event => <AskTrace key={event.serial} poolRef={poolRef} announcement={event}/>)}{currentAsk && <AskTrace key={currentAsk.serial} poolRef={poolRef} announcement={currentAsk}/>}<div className="pool-center"><img src="/art/reel-stamp.svg" alt=""/><h2>{state.phase === 'REVIEWING' ? 'Study your hand' : state.phase === 'GAME_OVER' ? `${state.teamNames[scores.A >= 5 ? 'A' : 'B']} wins!` : state.pendingTurnSeatId ? `${nameOf(state, state.pendingTurnSeatId)} chooses who goes next` : state.phase === 'FORCED_ENDGAME' ? 'Final declarations' : state.phase === 'NO_FISH_GRACE' ? 'Counter window open' : state.phase === 'DECLARING' ? 'A set is being declared' : state.activeSeatId === viewer ? 'Your turn' : `${nameOf(state, state.activeSeatId)}’s turn`}</h2></div></div>
        <SetBoard state={state}/><Hand state={state} selectedSetId={selectedSetId} onSelectSet={setSelectedSetId} canSelect={canAsk}/>
      </section>
      <aside className="side-column"><div className="sticky-actions">{state.phase === 'REVIEWING' ? <ReviewPanel state={state} viewer={viewer} send={send} busy={busy}/> : state.phase === 'GAME_OVER' ? <Result state={state} viewer={viewer} send={send} busy={busy}/> : state.pendingTurnSeatId === viewer ? <Inherit state={state} viewer={viewer} send={send} busy={busy}/> : state.phase === 'PLAYING' ? <><AskPanel state={state} viewer={viewer} send={send} busy={busy} selectedSetId={selectedSetId} onSelectSet={setSelectedSetId} target={targetId} onSelectTarget={setSelectedTargetId}/><CallPanel state={state} send={send} busy={busy}/></> : state.phase === 'NO_FISH_GRACE' || state.phase === 'DECLARING' ? <ClaimPanel state={state} viewer={viewer} send={send} busy={busy}/> : <EndgamePanel state={state} viewer={viewer} send={send} busy={busy}/>}</div></aside>
    </div>}
  {showRules && <RulesDialog onClose={() => { setShowRules(false); requestAnimationFrame(() => rulesButton.current?.focus()); }}/>}</main>;
}
function Announcement({ state, announcement }) {
  if (announcement.type === 'ask') return <div className="move-flash ask-flash" role="status"><strong>JUST ASKED</strong><span>{nameOf(state, announcement.actor)} asked {nameOf(state, announcement.target)} for {cardName(announcement.cardId)}. {announcement.success ? 'Yes — the card moved.' : 'No — the turn passed.'}</span></div>;
  const set = setOf(announcement.halfSuitId);
  return <div className="move-flash resolve-flash" role="status"><div className="move-flash-head"><strong>SET REVEALED</strong><span>{set.name}: {announcement.correct ? 'correct' : 'incorrect'}. Point to {state.teamNames[announcement.awardedTeam]}.</span></div><div className="flash-cards">{set.cards.map(id => <div key={id}><b>{cardName(id)}</b><span>{nameOf(state, announcement.actual[id])}{announcement.submitted[id] !== announcement.actual[id] ? ` · called ${nameOf(state, announcement.submitted[id])}` : ''}</span></div>)}</div></div>;
}
function ReviewClock({ state }) {
  const [seconds, setSeconds] = useState(150);
  useEffect(() => {
    const offset = state.serverTime - Date.now();
    const tick = () => setSeconds(Math.max(0, Math.ceil((state.review.deadlineWall - Date.now() - offset) / 1000)));
    tick(); const timer = setInterval(tick, 250);
    return () => clearInterval(timer);
  }, [state.gameId, state.review.deadlineWall, state.serverTime]);
  return <time className="review-clock" aria-label={`${seconds} seconds left to review cards`}>{Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}</time>;
}
function ReviewPanel({ state, viewer, send, busy }) {
  const ready = state.review.readySeatIds.includes(viewer);
  return <section className="action-panel panel review-panel" aria-label="Review your hand">
    <p className="review-kicker">CARDS DEALT · QUIET TABLE</p>
    <h3>Look through your hand.</h3>
    <p>Take time to see your cards and plan. No asks, Fish, or No Fish can be made until everyone is ready or 2½ minutes have passed.</p>
    <div className="review-progress"><div><strong>{state.review.readySeatIds.length} of 6 ready</strong><small>The table opens when everyone is ready.</small></div><ReviewClock state={state}/></div>
    {ready ? <p className="review-confirmation">✓ You’re ready. Keep studying your cards while the others finish.</p> : <button className="review-ready-button" disabled={busy} onClick={() => send('game:ready')}>I’m ready →</button>}
  </section>;
}
function RulesDialog({ onClose }) {
  const dialog = useRef(null);
  useEffect(() => {
    const focusable = () => [...dialog.current.querySelectorAll('button, a, input, select, [tabindex]:not([tabindex="-1"])')];
    focusable()[0]?.focus();
    const onKey = event => {
      if (event.key === 'Escape') { event.preventDefault(); onClose(); }
      if (event.key !== 'Tab') return;
      const elements = focusable(); if (!elements.length) return;
      const first = elements[0], last = elements.at(-1);
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);
  return <div className="modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}><section ref={dialog} className="modal panel" role="dialog" aria-modal="true" aria-label="Game rules"><button className="modal-close" onClick={onClose} aria-label="Close rules">×</button><h2>Rules of the reef</h2><p>There are nine sets of six: low and high cards in each suit, plus the four eights and two distinct jokers. Your team wins when it reaches five sets.</p><p>After the deal, everyone gets up to 2½ minutes to study their hand. Play begins sooner if all six are ready. No asks or declarations are allowed during this time.</p><p>Ask an opponent with cards for a card you do not hold from a set represented in your hand. A correct ask moves the card to you and keeps your turn. A miss passes the turn to that opponent.</p><p>Anyone may call Fish or No Fish in normal play. Assign every card in the set to its exact owner on the claimed team. A wrong answer awards the point to the other team. A No Fish call gives the other team six seconds to counter with Fish for the same set.</p><p>When one team runs out of cards, the other team chooses one final declarer to answer remaining sets. The first team to five points wins immediately.</p><Button onClick={onClose}>Back to the table</Button></section></div>;
}
function seatOrderFor(viewer) { const index = SEAT_IDS.indexOf(viewer); return [...SEAT_IDS.slice(index + 1), ...SEAT_IDS.slice(0, index + 1)]; }
function BotFish({ id }) {
  const colors = { A1:['#84b8a0','#e8ce8e'], B1:['#dc8d76','#f4c9a4'], A2:['#83bfc1','#efe0a7'], B2:['#d79987','#9cc5b8'], A3:['#a3b58a','#e7b990'], B3:['#b79dc0','#edc59a'] };
  const [body, fin] = colors[id] || colors.A1;
  return <svg className="bot-fish" viewBox="0 0 60 60" role="img" aria-label="Bot fish portrait"><circle cx="30" cy="30" r="29" fill="#f1e4c7"/><path d="M17 31 5 20v22z" fill={fin} stroke="#173a39" strokeWidth="2"/><path d="M23 21 30 11l7 12" fill={fin} stroke="#173a39" strokeWidth="2"/><ellipse cx="33" cy="31" rx="23" ry="15" fill={body} stroke="#173a39" strokeWidth="2"/><path d="M27 37q7 5 14 0" fill="none" stroke="#173a39" strokeWidth="2"/><circle cx="44" cy="27" r="2.8" fill="#173a39"/><circle cx="45" cy="26" r=".8" fill="#fff"/></svg>;
}
function Seat({ id, state, own, ask, canTarget, targetSelected, onSelectTarget }) {
  const person = state.seats.find(x => x.id === id);
  const role = ask?.actor === id ? 'asking' : ask?.target === id ? 'asked' : null;
  const reviewing = state.phase === 'REVIEWING', reviewReady = reviewing && state.review.readySeatIds.includes(id);
  const step = Math.min(5, 75 / Math.max(1, person.count - 1));
  const Banner = canTarget ? 'button' : 'div';
  return <div data-seat-id={id} className={`seat ${id[0] === 'A' ? 'reef' : 'current'} ${state.phase !== 'REVIEWING' && state.activeSeatId === id ? 'active' : ''} ${own ? 'own' : ''} ${role || ''} ${canTarget ? 'pick-target' : ''} ${targetSelected ? 'target-selected' : ''}`}>
    <div className="card-stack" aria-hidden="true">{Array.from({ length:person.count }, (_, index) => <span key={index} className="card-back-mini" style={{ '--card-index':index, '--stack-step':`${step}px` }}/>)}</div>
    <Banner className="seat-banner" type={canTarget ? 'button' : undefined} aria-label={canTarget ? `Choose ${person.name} as ask target` : undefined} aria-pressed={canTarget ? targetSelected : undefined} onClick={canTarget ? () => onSelectTarget(id) : undefined}><div className="avatar" aria-hidden="true">{person.isBot ? <BotFish id={id}/> : person.name?.slice(0, 1).toUpperCase()}</div>
    <div className="seat-copy"><strong>{person.name}{own ? ' (you)' : ''}{person.isBot ? ' · BOT' : ''}</strong><span>{state.teamNames[id[0]]} · {person.count} cards</span><small>{reviewing ? reviewReady ? 'Ready' : 'Studying cards' : `${state.activeSeatId === id ? own ? 'YOUR TURN · ' : 'TURN · ' : ''}${person.isBot ? person.botDifficulty : person.connected ? 'Connected' : 'Disconnected'}${person.count === 0 ? ' · Empty hand' : ''}`}</small></div>{role ? <b className="seat-role">{role === 'asking' ? 'ASKS' : 'ASKED'}</b> : targetSelected ? <b className="seat-role">TARGET</b> : reviewReady ? <b className="seat-role review-ready-mark">READY</b> : null}</Banner>
  </div>;
}
function AskTrace({ poolRef, announcement }) {
  const [geometry, setGeometry] = useState(null);
  useLayoutEffect(() => {
    const pool = poolRef.current;
    if (!pool) return;
    const fromElement = pool.querySelector(`[data-seat-id="${announcement.actor}"] .seat-banner`);
    const toElement = pool.querySelector(`[data-seat-id="${announcement.target}"] .seat-banner`);
    if (!fromElement || !toElement) return;
    const measure = () => {
      const box = pool.getBoundingClientRect(), fromBox = fromElement.getBoundingClientRect(), toBox = toElement.getBoundingClientRect();
      const center = rect => ({ x:rect.left - box.left + rect.width / 2, y:rect.top - box.top + rect.height / 2, w:rect.width, h:rect.height });
      const fromCenter = center(fromBox), toCenter = center(toBox);
      const tableCenter = { x:box.width / 2, y:box.height / 2 };
      const sameRow = Math.abs(toCenter.y - fromCenter.y) < Math.min(fromCenter.h, toCenter.h) * 0.6;
      const inwardSide = (fromCenter.y + toCenter.y) / 2 < tableCenter.y ? 1 : -1;
      const from = { x:fromCenter.x, y:fromCenter.y + (sameRow ? inwardSide : Math.sign(toCenter.y - fromCenter.y)) * (fromCenter.h / 2 + 3) };
      const to = { x:toCenter.x, y:toCenter.y + (sameRow ? inwardSide : -Math.sign(toCenter.y - fromCenter.y)) * (toCenter.h / 2 + 3) };
      const dx = to.x - from.x, dy = to.y - from.y, distance = Math.hypot(dx, dy) || 1;
      const ux = dx / distance, uy = dy / distance;
      const midpoint = { x:(from.x + to.x) / 2, y:(from.y + to.y) / 2 };
      const normal = { x:-uy, y:ux };
      const centerDot = normal.x * (tableCenter.x - midpoint.x) + normal.y * (tableCenter.y - midpoint.y);
      const side = sameRow ? (inwardSide * normal.y >= 0 ? 1 : -1) : Math.abs(centerDot) > 3 ? Math.sign(centerDot) : 1;
      const bendAmount = Math.min(box.width < 600 ? 44 : 100, Math.max(34, distance * 0.42));
      const bend = { x:midpoint.x + normal.x * side * bendAmount, y:midpoint.y + normal.y * side * bendAmount };
      const returnBend = { x:midpoint.x + normal.x * side * bendAmount * 1.42, y:midpoint.y + normal.y * side * bendAmount * 1.42 };
      const pointOnCurve = t => ({ x:from.x * (1 - t) ** 2 + bend.x * 2 * t * (1 - t) + to.x * t ** 2, y:from.y * (1 - t) ** 2 + bend.y * 2 * t * (1 - t) + to.y * t ** 2 });
      const longPhoneRoute = box.width < 600 && Math.abs(toCenter.y - fromCenter.y) > fromCenter.h * 2;
      const labelPoint = longPhoneRoute ? pointOnCurve(from.y < to.y ? .07 : .12) : pointOnCurve(.5);
      const towardCenter = { x:tableCenter.x - labelPoint.x, y:tableCenter.y - labelPoint.y };
      const centerDistance = Math.hypot(towardCenter.x, towardCenter.y) || 1;
      const stackCenter = (seatId, fallback) => {
        const card = pool.querySelector(`[data-seat-id="${seatId}"] .card-back-mini:last-child`);
        if (!card) return fallback;
        const rect = card.getBoundingClientRect();
        return { x:rect.left - box.left + rect.width / 2, y:rect.top - box.top + rect.height / 2 };
      };
      const cardFrom = stackCenter(announcement.target, to), cardTo = stackCenter(announcement.actor, from);
      setGeometry({ width:box.width, height:box.height, from, to, bend, returnBend,
        cardFrom, cardTo, cardMiddle:{ x:(cardFrom.x + 2 * returnBend.x + cardTo.x) / 4, y:(cardFrom.y + 2 * returnBend.y + cardTo.y) / 4 },
        label:{ x:labelPoint.x + towardCenter.x / centerDistance * (box.width < 600 ? 0 : 27), y:labelPoint.y + towardCenter.y / centerDistance * (box.width < 600 ? 0 : 27) },
        miss:{ x:to.x - ux * 15, y:to.y - uy * 15 } });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(pool); observer.observe(fromElement); observer.observe(toElement);
    window.addEventListener('resize', measure);
    return () => { observer.disconnect(); window.removeEventListener('resize', measure); };
  }, [poolRef, announcement.actor, announcement.target, announcement.serial]);
  if (!geometry) return null;
  const { width, height, from, to, bend, returnBend, cardFrom, cardTo, cardMiddle, label, miss } = geometry;
  return <div data-ask-serial={announcement.serial} className={`ask-scene ${announcement.success ? 'ask-yes' : 'ask-no'}`} aria-hidden="true">
    <svg className="ask-lines" viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none"><defs><marker id="ask-tip" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto"><path d="M0 0 8 4 0 8" fill="none" stroke="#f5cb70" strokeWidth="2"/></marker><marker id="return-tip" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto"><path d="M0 0 8 4 0 8" fill="none" stroke="#9ae5d6" strokeWidth="2"/></marker></defs><path className="ask-outbound" d={`M ${from.x} ${from.y} Q ${bend.x} ${bend.y} ${to.x} ${to.y}`} pathLength="1" markerEnd="url(#ask-tip)"/>{announcement.success && <path className="ask-return" d={`M ${to.x} ${to.y} Q ${returnBend.x} ${returnBend.y} ${from.x} ${from.y}`} pathLength="1" markerEnd="url(#return-tip)"/>}{!announcement.success && <g className="ask-miss-mark" transform={`translate(${miss.x} ${miss.y})`}><circle r="15"/><path d="M-6 -6 6 6 M6 -6 -6 6"/></g>}</svg>
    <div className="ask-card-label" style={{ left:label.x, top:label.y }}><span>ASK</span><b>{cardName(announcement.cardId)}</b><span>{announcement.success ? 'YES' : 'NO'}</span></div>
    {announcement.success && <div className="travel-card" style={{ left:cardFrom.x, top:cardFrom.y, '--travel-x':`${cardTo.x - cardFrom.x}px`, '--travel-y':`${cardTo.y - cardFrom.y}px`, '--travel-bend-x':`${cardMiddle.x - cardFrom.x}px`, '--travel-bend-y':`${cardMiddle.y - cardFrom.y}px`, '--mid-x':`${cardMiddle.x}px`, '--mid-y':`${cardMiddle.y}px` }}><div className="travel-card-inner"><div className="travel-back"/><div className="travel-front">{cardName(announcement.cardId)}</div></div></div>}
  </div>;
}
function SetBoard({ state }) {
  return <section className="set-board" aria-label="Half-suit scoreboard"><div className="panel-title"><h3>Sets on the table</h3><small>{Object.keys(state.resolved).length} claimed</small></div><div className="set-grid">{state.sets.map(set => { const result = state.resolved[set.id]; return <div key={set.id} className={`set-token ${result ? result.awardedTeam === 'A' ? 'reef' : 'current' : ''}`} title={result ? `${state.teamNames[result.awardedTeam]} · ${result.correct ? 'correct' : 'incorrect'} ${result.kind}` : 'Unclaimed'}><span aria-hidden="true">{result ? teamMark(result.awardedTeam) : '·'}</span>{set.short}</div>; })}</div></section>;
}
function Hand({ state, selectedSetId, onSelectSet, canSelect }) {
  const hand = [...state.hand].sort((a, b) => CARDS.findIndex(x => x.id === a) - CARDS.findIndex(x => x.id === b));
  return <section className="hand-panel" aria-label="Your private hand"><div className="panel-title"><h3>Your hand <small>({hand.length})</small></h3><span>Only you can see these cards</span></div>{hand.length ? <><span className="hand-swipe">{canSelect ? 'Tap a card to choose its set · scroll for more →' : 'Scroll to see all cards →'}</span><div className="hand" tabIndex={0} role="region" aria-label="Your cards, scroll horizontally">{hand.map((id, i) => { const halfSuitId = CARD_BY_ID[id].halfSuitId; const Tag = canSelect ? 'button' : 'div'; return <Tag type={canSelect ? 'button' : undefined} key={id} data-card-id={id} aria-label={canSelect ? `Choose ${setOf(halfSuitId).name} for your ask` : undefined} aria-pressed={canSelect ? selectedSetId === halfSuitId : undefined} onClick={canSelect ? () => onSelectSet(halfSuitId) : undefined} className={`playing-card ${CARD_BY_ID[id].red ? 'red' : ''} ${id.startsWith('JOKER') ? 'joker' : ''} ${canSelect ? 'selectable' : ''} ${selectedSetId === halfSuitId && canSelect ? 'selected' : ''} ${i && CARD_BY_ID[hand[i - 1]].halfSuitId !== halfSuitId ? 'group-start' : ''}`}><span className="corner">{cardName(id)}</span><strong>{id.startsWith('JOKER') ? id.endsWith('RED') ? 'R' : 'B' : cardName(id).slice(-1)}</strong><small>{setOf(halfSuitId).short}</small></Tag>; })}</div></> : <div className="empty-hand">Your hand is empty. You may still declare during normal play.</div>}</section>;
}
function BotSliders({ values, onChange }) {
  return <div className="bot-sliders">{BOT_SLIDER_KEYS.map(key => <label key={key}>{key[0].toUpperCase() + key.slice(1)} <output>{values[key]}</output><input type="range" min="0" max="100" value={values[key]} onChange={event => onChange({ ...values, [key]: Number(event.target.value) })}/></label>)}</div>;
}
function BotEditor({ occupant, send, busy }) {
  const [sliders, setSliders] = useState(occupant.botSliders || DEFAULT_BOT_SLIDERS);
  useEffect(() => setSliders(occupant.botSliders || DEFAULT_BOT_SLIDERS), [occupant.botDifficulty, JSON.stringify(occupant.botSliders)]);
  return <div className="bot-editor"><label className="sr-only" htmlFor={`bot-${occupant.id}`}>{occupant.name} difficulty</label><select id={`bot-${occupant.id}`} value={occupant.botDifficulty} disabled={busy} onChange={event => send('lobby:configureBot', { seatId:occupant.id, difficulty:event.target.value, sliders:event.target.value === 'Custom' ? sliders : null })}>{BOT_DIFFICULTIES.map(level => <option key={level}>{level}</option>)}</select>{occupant.botDifficulty === 'Custom' && <div className="bot-editor-detail"><BotSliders values={sliders} onChange={setSliders}/><Button className="ghost" disabled={busy} onClick={() => send('lobby:configureBot', { seatId:occupant.id, difficulty:'Custom', sliders })}>Save settings</Button></div>}</div>;
}
function Lobby({ state, viewer, send, busy, copyInvite, copied, invite }) {
  const [names, setNames] = useState(state.teamNames);
  const [botDifficulty, setBotDifficulty] = useState('Normal');
  const [botSliders, setBotSliders] = useState(DEFAULT_BOT_SLIDERS);
  useEffect(() => setNames(state.teamNames), [state.teamNames.A, state.teamNames.B]);
  const host = viewer === state.hostSeatId;
  const ready = state.seats.filter(x => x.name && x.connected).length;
  return <div className="lobby-layout">
    <section className="lobby-main">
      <div className="lobby-intro"><p className="edition">PRIVATE TABLE · ROOM FOR SIX</p><h1>Set the table.</h1><p>Invite friends or add fish players, then let the host deal.</p></div>
      <div className="lobby-teams">{['A', 'B'].map(team => <section key={team} className={`team-panel ${team === 'A' ? 'reef' : 'current'}`}><div className="team-heading"><span>{teamMark(team)}</span>{host ? <input aria-label={`${team} team name`} value={names[team]} maxLength={24} onChange={e => setNames({ ...names, [team]: e.target.value })} onBlur={() => names[team].trim() && names[team] !== state.teamNames[team] && send('lobby:teamName', { team, name: names[team] })}/> : <h2>{state.teamNames[team]}</h2>}</div>{state.seats.filter(x => x.team === team).map(x => <div key={x.id} className={`lobby-seat ${x.isBot ? 'bot-occupied' : ''}`}><span className="seat-num">{x.isBot ? <BotFish id={x.id}/> : x.id}</span>{x.name ? <><div className="lobby-seat-name"><strong>{x.name}{x.id === viewer ? ' (you)' : ''}{x.id === state.hostSeatId ? ' · host' : ''}</strong><small>{x.isBot ? `BOT · ${x.botDifficulty}` : x.connected ? 'Here' : 'Away'}</small></div>{host && x.isBot && <><BotEditor occupant={x} send={send} busy={busy}/><button className="link" disabled={busy} onClick={() => send('lobby:removeBot', { seatId:x.id })}>Remove</button></>}{host && !x.connected && x.id !== viewer && <button className="link" onClick={() => send('lobby:clearSeat', { seatId: x.id })}>Clear</button>}</> : <><span className="vacant">Open seat</span>{host && <button className="link" disabled={busy} onClick={() => send('lobby:addBot', { seatId:x.id, difficulty:botDifficulty, sliders:botDifficulty === 'Custom' ? botSliders : null })}>+ Add bot</button>}</>}</div>)}</section>)}</div>
      <div className="invite panel"><div><span>INVITATION LINK</span><strong>{invite}</strong></div><div className="invite-actions"><Button onClick={copyInvite}>{copied ? 'Copied ✓' : 'Copy invite'}</Button>{navigator.share && <Button className="ghost" onClick={() => navigator.share({ title: 'Join our Fish game', url: invite })}>Share</Button>}</div></div>
    </section>
    <aside className="lobby-side"><div className="setup-panel panel"><div className="ready-count"><strong>{ready}</strong><span>of 6 at the table</span></div><p>Teams alternate around the table. Move to any open seat before the deal.</p><label>Change your seat<select value={viewer} onChange={e => send('lobby:chooseSeat', { seatId: e.target.value })}><option value={viewer}>{viewer} · current</option>{state.seats.filter(x => !x.name).map(x => <option key={x.id} value={x.id}>{x.id} · {state.teamNames[x.team]}</option>)}</select></label>{host ? <><div className="bot-setup"><h2>Fish players</h2><label>Difficulty<select value={botDifficulty} onChange={event => setBotDifficulty(event.target.value)}>{BOT_DIFFICULTIES.map(level => <option key={level}>{level}</option>)}</select></label>{botDifficulty === 'Custom' && <BotSliders values={botSliders} onChange={setBotSliders}/>}<Button className="ghost full" disabled={busy || !state.seats.some(x => !x.name)} onClick={() => send('lobby:fillBots', { difficulty:botDifficulty, sliders:botDifficulty === 'Custom' ? botSliders : null })}>Fill empty seats with bots</Button><button className="link apply-bots" disabled={busy || !state.seats.some(x => x.isBot)} onClick={() => send('lobby:configureBots', { difficulty:botDifficulty, sliders:botDifficulty === 'Custom' ? botSliders : null })}>Apply to all fish players</button></div><Button className="ghost full" disabled={busy} onClick={() => send('lobby:shuffleTeams')}>Shuffle seats</Button><Button className="full" disabled={busy || !state.seats.every(x => x.name && x.connected)} onClick={() => send('game:start')}>Deal the cards →</Button><small>All six seats must be filled and connected.</small></> : <p className="waiting">Waiting for the host to deal…</p>}</div><div className="lobby-stamp"><img src="/art/reel-stamp.svg" alt=""/><span>KEEP YOUR CARDS CLOSE.</span></div></aside>
  </div>;
}
function AskPanel({ state, viewer, send, busy, selectedSetId, onSelectSet, target, onSelectTarget }) {
  const [setId, setSetId] = useState(''), [cardId, setCardId] = useState('');
  const opponents = state.seats.filter(x => x.team !== viewer[0] && x.count > 0);
  const represented = state.sets.filter(set => state.hand.some(id => CARD_BY_ID[id].halfSuitId === set.id) && !state.resolved[set.id]);
  const options = setId ? setOf(setId).cards.filter(id => !state.hand.includes(id) && !state.resolved[setId]) : [];
  useEffect(() => { if (!represented.some(x => x.id === setId)) setSetId(represented[0]?.id || ''); }, [state.revision]);
  useEffect(() => { if (selectedSetId && represented.some(x => x.id === selectedSetId)) setSetId(selectedSetId); }, [selectedSetId]);
  useEffect(() => { if (!options.includes(cardId)) setCardId(options[0] || ''); }, [setId, state.revision]);
  const turn = state.activeSeatId === viewer && !state.pendingTurnSeatId;
  if (!turn) return null;
  return <section className="action-panel panel ask-panel"><h3>Make your ask</h3>{options.length && opponents.length ? <><label>Ask an opponent<select value={target} onChange={e => onSelectTarget(e.target.value)}>{opponents.map(x => <option key={x.id} value={x.id}>{x.name} · {x.count} cards</option>)}</select></label><label>Choose a set in your hand<select value={setId} onChange={e => { setSetId(e.target.value); onSelectSet(e.target.value); }}>{represented.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label><label>Which card?<select value={cardId} onChange={e => setCardId(e.target.value)}>{options.map(id => <option key={id} value={id}>{cardName(id)}</option>)}</select></label><Button className="full" disabled={busy || !target || !cardId} onClick={() => send('game:ask', { targetSeatId: target, cardId })}>Ask {nameOf(state, target)} for {cardName(cardId)} →</Button></> : <p>You have no legal request right now. Call a declaration to move the game forward.</p>}</section>;
}
function CallPanel({ state, send, busy }) {
  const [kind, setKind] = useState('FISH'), [setId, setSetId] = useState('');
  const available = state.sets.filter(set => !state.resolved[set.id]);
  useEffect(() => { if (!available.some(x => x.id === setId)) setSetId(available[0]?.id || ''); }, [state.revision]);
  return <section className="action-panel panel declaration"><div className="action-heading"><h3>Call a set</h3><span>ANY PLAYER</span></div><p>Know the exact owner of all six cards? A wrong answer gives the other team the point.</p><div className="choice-row"><button aria-pressed={kind === 'FISH'} className={kind === 'FISH' ? 'chosen' : ''} onClick={() => setKind('FISH')}>Fish <small>Name the owners on your team</small></button><button aria-pressed={kind === 'NO_FISH'} className={kind === 'NO_FISH' ? 'chosen' : ''} onClick={() => setKind('NO_FISH')}>No Fish <small>Name the owners on their team</small></button></div><label>Half-suit<select value={setId} onChange={e => setSetId(e.target.value)}>{available.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label><Button className="full coral-button" disabled={busy || !setId} onClick={() => window.confirm(`Commit ${kind === 'FISH' ? 'Fish' : 'No Fish'} for ${setOf(setId).name}? You cannot change this call. Your exact card assignments come next.`) && send('claim:call', { kind, halfSuitId: setId })}>Call {kind === 'FISH' ? 'Fish' : 'No Fish'} for {setOf(setId)?.short} →</Button></section>;
}
function Countdown({ state }) { const [remaining, setRemaining] = useState(0); useEffect(() => { const offset = state.serverTime - Date.now(); const tick = () => setRemaining(Math.max(0, (state.claim.deadlineWall - (Date.now() + offset)) / 1000)); tick(); const timer = setInterval(tick, 100); return () => clearInterval(timer); }, [state.claim?.id, state.claim?.deadlineWall, state.phase]); return <strong className="countdown">{remaining.toFixed(1)}s</strong>; }
function Assignment({ state, setId, team, onSubmit, busy, storageKey }) {
  const [mapping, setMapping] = useState({}), [reviewing, setReviewing] = useState(false);
  useEffect(() => { setMapping({}); setReviewing(false); }, [storageKey, setId]);
  const set = setOf(setId), seats = state.seats.filter(x => x.team === team), assigned = set.cards.filter(id => mapping[id]).length;
  return <div className="assignment"><div className="assignment-heading"><h4>{reviewing ? 'Check your six owners' : 'Who holds each card?'}</h4><span>{assigned}/6 assigned</span></div>{reviewing ? <><div className="assignment-review">{set.cards.map(id => <div key={id}><span>{cardName(id)}</span><strong>{nameOf(state, mapping[id])}</strong></div>)}</div><p className="assignment-note">One submission. Any incorrect owner gives the point to the other team.</p><div className="review-actions"><Button className="ghost" disabled={busy} onClick={() => setReviewing(false)}>Edit owners</Button><Button disabled={busy} onClick={() => onSubmit(mapping)}>Submit exact owners →</Button></div></> : <><div className="assignment-grid">{set.cards.map(id => <label className="assignment-card" key={id}><span className={CARD_BY_ID[id].red ? 'red-text' : ''}>{cardName(id)}</span><select aria-label={`Owner of ${cardName(id)}`} value={mapping[id] || ''} onChange={e => setMapping({ ...mapping, [id]: e.target.value })}><option value="">Choose owner</option>{seats.map(x => <option value={x.id} key={x.id}>{x.name}</option>)}</select></label>)}</div><p className="assignment-note">This is one attempt. Check every card before you submit.</p><Button className="full" disabled={busy || assigned !== 6} onClick={() => setReviewing(true)}>Review exact owners →</Button></>}</div>;
}
function ClaimPanel({ state, viewer, send, busy }) {
  const claim = state.claim, own = claim.claimantSeatId === viewer, grace = state.phase === 'NO_FISH_GRACE';
  const counter = grace && viewer[0] !== claim.claimantSeatId[0];
  const counterButton = useRef(null);
  useEffect(() => { if (counter) counterButton.current?.focus(); }, [counter, claim.id]);
  return <section className="action-panel panel claim-panel"><h3>{claim.kind === 'FISH' ? 'Fish called' : 'No Fish called'}</h3><p><strong>{nameOf(state, claim.claimantSeatId)}</strong> called {claim.kind === 'FISH' ? 'Fish' : 'No Fish'} for <strong>{setOf(claim.halfSuitId).name}</strong>. The table is paused.</p>{grace && <div className="grace"><span>Counter window</span><Countdown state={state}/></div>}{counter && <Button ref={counterButton} className="full coral-button" disabled={busy} onClick={() => window.confirm(`Counter with Fish for ${setOf(claim.halfSuitId).name}? Your team must assign every card exactly.`) && send('claim:call', { kind: 'FISH', halfSuitId: claim.halfSuitId })}>Counter with Fish →</Button>}{own && <><p className="asserted">Assign cards to {state.teamNames[claim.assertedTeamId]}.</p><Assignment state={state} setId={claim.halfSuitId} team={claim.assertedTeamId} storageKey={claim.id} busy={busy || grace} onSubmit={mapping => send('claim:submit', { claimId: claim.id, mapping })}/>{grace && <p className="waiting">You can prepare your answer, then submit when the counter window closes.</p>}</>}{!own && !counter && <p className="waiting">Waiting for the claimant's exact answer…</p>}</section>;
}
function EndgamePanel({ state, viewer, send, busy }) {
  const [setId, setSetId] = useState(''); const remainingTeam = state.seats.find(x => x.count > 0)?.team;
  const sets = state.sets.filter(x => !state.resolved[x.id]);
  useEffect(() => { if (!sets.some(x => x.id === setId)) setSetId(sets[0]?.id || ''); }, [state.revision]);
  const declarer = state.finalDeclarerSeatId;
  return <section className="action-panel panel endgame-panel"><span className="eyebrow">FINAL DECLARATIONS</span><h3>One team holds the reef.</h3><p>{state.teamNames[remainingTeam]} holds every unresolved card. One volunteer must assign the exact owner of each remaining card. A mistake awards the point to {state.teamNames[remainingTeam === 'A' ? 'B' : 'A']}.</p>{!declarer && viewer[0] === remainingTeam && <Button className="full" disabled={busy} onClick={() => send('endgame:volunteer')}>I’ll make the final declarations →</Button>}{declarer && <p className="asserted">Final declarer: <strong>{nameOf(state, declarer)}</strong></p>}{declarer === viewer && <><label>Choose next set<select value={setId} onChange={e => setSetId(e.target.value)}>{sets.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>{setId && <Assignment state={state} setId={setId} team={remainingTeam} storageKey={`${state.gameId}:${setId}`} busy={busy} onSubmit={mapping => send('endgame:submit', { halfSuitId: setId, mapping })}/>}</>}{declarer && declarer !== viewer && <p className="waiting">Waiting for {nameOf(state, declarer)} to answer…</p>}</section>;
}
function Inherit({ state, viewer, send, busy }) { const teammates = state.seats.filter(x => x.team === viewer[0] && x.id !== viewer && x.count > 0); return <section className="action-panel panel inherit-panel"><span className="eyebrow">YOUR TURN TO SHARE</span><h3>Pass the current.</h3><p>Your hand is empty. Choose which teammate with cards inherits your turn.</p>{teammates.map(x => <Button key={x.id} className="full ghost" disabled={busy} onClick={() => send('game:chooseInheritor', { targetSeatId: x.id })}>{x.name} · {x.count} cards →</Button>)}</section>; }
function Result({ state, viewer, send, busy }) { const winner = state.scores.A >= 5 ? 'A' : 'B'; return <section className="action-panel panel result-panel"><img src="/art/reel-stamp.svg" alt=""/><h2>{state.teamNames[winner]} wins the table.</h2><p>Final score: {state.teamNames.A} {state.scores.A} · {state.teamNames.B} {state.scores.B}</p><div className="result-sets">{state.sets.filter(x => state.resolved[x.id]).map(set => <div key={set.id}><span>{set.name}</span><strong>{teamMark(state.resolved[set.id].awardedTeam)} · {state.teamNames[state.resolved[set.id].awardedTeam]}</strong></div>)}</div>{viewer === state.hostSeatId && <Button className="full" disabled={busy} onClick={() => send('game:rematch')}>Play again →</Button>}{viewer !== state.hostSeatId && <p className="waiting">The host can start a rematch with this same room link.</p>}</section>; }
createRoot(document.getElementById('root')).render(<App/>);
