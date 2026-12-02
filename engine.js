'use strict';
// Motor de Soul: toda la lógica vive aquí, el cliente solo muestra y pide acciones.
const SUITS = ['red', 'yellow', 'green', 'blue'];
const NAMES = { red: 'rojo', yellow: 'amarillo', green: 'verde', blue: 'azul' };
const VN = { skip: 'Salto', reverse: 'Reversa', draw2: '+2', wild: 'Comodín', wild4: 'Comodín +4' };
let uid = 0;
const mk = (c, v) => ({ id: ++uid, c, v });
const isNum = c => /^\d$/.test(c.v);
const value = c => (c.c === 'wild' ? 50 : isNum(c) ? +c.v : 20);
const label = c => (c.c === 'wild' ? VN[c.v] : `${VN[c.v] || c.v} ${NAMES[c.c]}`);

function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
function buildDeck() {
  const d = [];
  for (const c of SUITS) {
    d.push(mk(c, '0'));
    for (let n = 1; n <= 9; n++) d.push(mk(c, String(n)), mk(c, String(n)));
    for (const v of ['skip', 'reverse', 'draw2']) d.push(mk(c, v), mk(c, v));
  }
  for (let i = 0; i < 4; i++) d.push(mk('wild', 'wild'), mk('wild', 'wild4'));
  return d; // 108 cartas
}

function newRoom(code) {
  return { code, players: [], phase: 'lobby', target: 200, round: 0, deck: [], discard: [], cur: 0, dir: 1,
    color: null, drawnId: null, pending: null, soul: null, msg: '', toast: null, result: null, notify() {} };
}
const N = r => r.players.length;
const idx = (r, pid) => r.players.findIndex(p => p.id === pid);
const nx = (r, i, k = 1) => ((i + r.dir * k) % N(r) + N(r)) % N(r);
const say = (r, t) => { r.msg = t; };
const toast = (r, t) => { r.toast = { id: ++uid, text: t }; };

function reshuffle(r) {
  if (r.discard.length <= 1) return;
  const top = r.discard.pop();
  r.deck = shuffle(r.discard); r.discard = [top];
}
function give(r, i, k) {
  const p = r.players[i]; let got = 0;
  for (; k > 0; k--) {
    if (!r.deck.length) reshuffle(r);
    if (!r.deck.length) break;
    p.hand.push(r.deck.pop()); got++;
  }
  if (p.hand.length > 1) p.called = false;
  return got;
}
function canPlay(r, c) {
  if (r.pending) return c.v === 'draw2' || c.v === 'wild4'; // solo se puede sumar al combo
  if (c.c === 'wild') return true;
  return c.c === r.color || c.v === r.discard[r.discard.length - 1].v;
}
function clearSoul(r) { if (r.soul) { clearTimeout(r.soul.t); r.soul = null; } }
function openSoul(r, i) {
  clearSoul(r);
  r.soul = { idx: i, t: setTimeout(() => { r.soul = null; r.notify(); }, 3500) };
  r.msg += ` ¡A ${r.players[i].name} le queda una carta!`;
}

/* ---- Partida ---- */
function startRound(r) {
  r.round++; r.phase = 'play'; r.dir = 1; r.drawnId = null; r.pending = null; r.result = null; clearSoul(r);
  r.deck = shuffle(buildDeck()); r.discard = [];
  r.players.forEach(p => { p.hand = []; p.called = false; });
  for (let i = 0; i < 7; i++) r.players.forEach(p => p.hand.push(r.deck.pop()));
  let c = r.deck.pop();
  while (c.v === 'wild4') { r.deck.unshift(c); shuffle(r.deck); c = r.deck.pop(); }
  r.discard.push(c);
  r.color = c.c === 'wild' ? SUITS[Math.floor(Math.random() * 4)] : c.c;
  const st = (r.round - 1) % N(r);
  r.cur = st;
  let m = `Ronda ${r.round}. Empieza ${r.players[st].name}.`;
  if (c.v === 'skip') { r.cur = nx(r, st); m = 'La carta inicial es un Salto: el primer jugador pierde el turno.'; }
  else if (c.v === 'reverse') { r.dir = -1; r.cur = nx(r, st); m = 'La carta inicial invierte el sentido.'; }
  else if (c.v === 'draw2') { give(r, st, 2); r.cur = nx(r, st); m = `La carta inicial es +2: ${r.players[st].name} roba 2 y pierde el turno.`; }
  else if (c.c === 'wild') m = `Comodín inicial: el color es ${NAMES[r.color]}.`;
  say(r, m);
}
function start(r, pid) {
  if (r.phase !== 'lobby' && r.phase !== 'between') return 'No se puede empezar ahora.';
  if (idx(r, pid) !== 0) return 'Solo el anfitrión puede empezar.';
  if (N(r) < 2) return 'Se necesitan al menos 2 jugadores.';
  if (r.phase === 'lobby' || (r.result && r.result.over)) { r.round = 0; r.players.forEach(p => { p.score = 0; }); }
  startRound(r); return null;
}
function endRound(r, wi) {
  clearSoul(r);
  let pts = 0;
  r.players.forEach((p, i) => { if (i !== wi) pts += p.hand.reduce((s, c) => s + value(c), 0); });
  const w = r.players[wi]; w.score += pts;
  r.phase = 'between';
  r.result = { winner: w.name, wi, pts, over: w.score >= r.target,
    rows: r.players.map(p => ({ name: p.name, count: p.hand.length, score: p.score })) };
}

/* ---- Acciones ---- */
function stack(r) { // si la víctima no puede sumar, roba el combo sin preguntar
  const v = r.players[r.cur];
  if (v.hand.some(c => c.v === 'draw2' || c.v === 'wild4')) {
    r.msg += ` Combo +${r.pending.total}: ${v.name} puede sumar o robar.`; return;
  }
  const t = r.pending.total; give(r, r.cur, t); r.pending = null;
  r.msg += ` ${v.name} roba ${t} cartas y pierde el turno.`; r.cur = nx(r, r.cur);
}
function play(r, pid, id, color) {
  const i = idx(r, pid);
  if (r.phase !== 'play' || i !== r.cur) return 'No es tu turno.';
  const p = r.players[i], card = p.hand.find(c => c.id === id);
  if (!card || !canPlay(r, card) || (r.drawnId && id !== r.drawnId)) return 'Esa carta no se puede jugar.';
  if (card.c === 'wild' && !SUITS.includes(color)) return 'Elige un color.';
  p.hand.splice(p.hand.indexOf(card), 1); r.discard.push(card); r.drawnId = null;
  r.color = card.c === 'wild' ? color : card.c;
  say(r, `${p.name} juega ${label(card)}${card.c === 'wild' ? ' y elige ' + NAMES[color] : ''}.`);
  clearSoul(r);
  if (!p.hand.length) { endRound(r, i); return null; }
  if (p.hand.length === 1) { if (p.called) toast(r, '¡Soul!'); else openSoul(r, i); } else p.called = false;
  if (r.pending || card.v === 'wild4') {
    r.pending = r.pending || { total: 0 }; r.pending.total += card.v === 'wild4' ? 4 : 2;
    r.cur = nx(r, i); stack(r); return null;
  }
  switch (card.v) {
    case 'skip': r.cur = nx(r, i, 2); r.msg += ` ${r.players[nx(r, i)].name} pierde el turno.`; break;
    case 'reverse': r.dir *= -1; r.cur = N(r) === 2 ? i : nx(r, i); r.msg += ' ¡Cambia el sentido!'; break;
    case 'draw2': give(r, nx(r, i), 2); r.msg += ` ${r.players[nx(r, i)].name} roba 2 y pierde el turno.`; r.cur = nx(r, i, 2); break;
    default: r.cur = nx(r, i);
  }
  return null;
}
function take(r, pid) {
  if (r.phase !== 'play' || idx(r, pid) !== r.cur || !r.pending) return 'No tienes un combo que robar.';
  const t = r.pending.total, p = r.players[r.cur];
  give(r, r.cur, t); r.pending = null; r.cur = nx(r, r.cur);
  say(r, `${p.name} roba ${t} cartas y pierde el turno.`); return null;
}
function drawAct(r, pid) {
  const i = idx(r, pid);
  if (r.phase !== 'play' || i !== r.cur) return 'No es tu turno.';
  if (r.pending) return take(r, pid);
  if (r.drawnId) return 'Ya robaste: juega esa carta o pasa.';
  const p = r.players[i];
  if (!give(r, i, 1)) { say(r, 'El mazo está vacío.'); r.cur = nx(r, i); return null; }
  const c = p.hand[p.hand.length - 1];
  if (canPlay(r, c)) { r.drawnId = c.id; say(r, `${p.name} roba una carta y puede jugarla.`); }
  else { say(r, `${p.name} roba una carta y pasa.`); r.cur = nx(r, i); }
  return null;
}
function passAct(r, pid) {
  if (r.phase !== 'play' || idx(r, pid) !== r.cur || !r.drawnId) return 'No puedes pasar ahora.';
  r.drawnId = null; say(r, `${r.players[r.cur].name} pasa.`); r.cur = nx(r, r.cur); return null;
}
function soulAct(r, pid) {
  const i = idx(r, pid);
  if (r.phase !== 'play') return null;
  if (r.soul && r.soul.idx !== i) {
    const v = r.soul.idx; clearSoul(r); give(r, v, 2);
    toast(r, '¡Atrapado!'); say(r, `${r.players[i].name} atrapó a ${r.players[v].name}: roba 2 cartas.`); return null;
  }
  const p = r.players[i];
  if (p.hand.length <= 2) { p.called = true; toast(r, '¡Soul!'); if (r.soul && r.soul.idx === i) clearSoul(r); return null; }
  return 'Aún tienes demasiadas cartas para cantar Soul.';
}

// Si el jugador en turno se desconectó, juega por él pasados 12 s.
function watch(r) {
  clearTimeout(r.at);
  if (r.phase !== 'play') return;
  const p = r.players[r.cur];
  if (p.connected) return;
  r.at = setTimeout(() => {
    if (r.phase !== 'play' || r.players[r.cur] !== p || p.connected) return;
    if (r.pending) take(r, p.id);
    else { if (!r.drawnId) drawAct(r, p.id); if (r.drawnId) passAct(r, p.id); }
    r.notify();
  }, 12000);
}

/* ---- Vista: cada jugador solo ve su propia mano ---- */
function view(r, pid) {
  const me = idx(r, pid), n = N(r), rel = k => (k - me + n) % n;
  const p0 = r.players[me];
  const vo = c => (isNum(c) ? +c.v : { skip: 10, reverse: 11, draw2: 12, wild: 13, wild4: 14 }[c.v]);
  const co = c => (c.c === 'wild' ? 99 : SUITS.indexOf(c.c));
  const hand = p0.hand.slice().sort((a, b) => co(a) - co(b) || vo(a) - vo(b));
  const myTurn = r.phase === 'play' && r.cur === me;
  return {
    code: r.code, phase: r.phase, host: me === 0, target: r.target, round: r.round,
    players: Array.from({ length: n }, (_, k) => { const p = r.players[(me + k) % n]; return { name: p.name, count: p.hand.length, score: p.score, online: p.connected }; }),
    hand, playable: myTurn ? hand.filter(c => canPlay(r, c) && (!r.drawnId || c.id === r.drawnId)).map(c => c.id) : [],
    deck: r.deck.length, discard: r.discard.slice(-4), color: r.color, dir: r.dir, cur: rel(r.cur),
    drawnId: myTurn ? r.drawnId : null, pending: r.pending ? r.pending.total : 0,
    soul: r.soul ? rel(r.soul.idx) : null, msg: r.msg, toast: r.toast, result: r.result && { ...r.result, mine: r.result.wi === me },
  };
}

module.exports = { newRoom, start, startRound, play, take, drawAct, passAct, soulAct, view, watch, clearSoul, idx, buildDeck };
