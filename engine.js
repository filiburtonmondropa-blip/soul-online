'use strict';
// Motor de Soul: toda la lógica vive aquí, el cliente solo muestra y pide acciones.
const SUITS = ['red', 'yellow', 'green', 'blue'];
const NAMES = { red: 'rojo', yellow: 'amarillo', green: 'verde', blue: 'azul' };
const VN = { skip: 'Salto', reverse: 'Reversa', draw2: '+2', wild: 'Comodín', wild4: 'Comodín +4', mirror: 'Caballero del Espejo', poison: 'Veneno de Bruja', burst: 'Ráfaga de Color', cat: 'Rey Gato', wheel: 'Ruleta del Loco' };
const isLegend = c => ['mirror', 'poison', 'burst', 'cat', 'wheel'].includes(c.v);
const isMirror = c => c.c === 'mirror';
let uid = 0;
const mk = (c, v) => ({ id: ++uid, c, v });
const isNum = c => /^\d$/.test(c.v);
const value = c => (c.c === 'wild' || c.c === 'mirror' ? 50 : isNum(c) ? +c.v : 20);
const label = c => (c.c === 'wild' || c.c === 'mirror' ? VN[c.v] : `${VN[c.v] || c.v} ${NAMES[c.c]}`);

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

function buildLegend() {
  const d = [];
  for (const v of ['mirror', 'poison', 'burst', 'cat', 'wheel']) for (let i = 0; i < 2; i++) d.push(mk(v === 'mirror' ? 'mirror' : 'wild', v));
  return shuffle(d);
}

function newRoom(code) {
  return { code, players: [], phase: 'lobby', target: 200, round: 0, deck: [], discard: [], cur: 0, dir: 1,
    color: null, drawnId: null, pending: null, soul: null, poison: null, legend: [], cast: null, flip: null, burst: null, msg: '', toast: null, result: null, notify() {} };
}
const N = r => r.players.length;
const idx = (r, pid) => r.players.findIndex(p => p.id === pid);
const nx = (r, i, k = 1) => ((i + r.dir * k) % N(r) + N(r)) % N(r);
const say = (r, t) => { r.msg = t; };
const toast = (r, t) => { r.toast = { id: ++uid, text: t }; };
const cast = (r, by, card, text) => { r.cast = { id: ++uid, by, card: { c: card.c, v: card.v }, text }; };

function reshuffle(r) {
  if (r.discard.length <= 1) return;
  const top = r.discard.pop();
  r.deck = shuffle(r.discard.filter(c => !isLegend(c))); r.discard = [top];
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
  if (c.c === 'mirror') return false; // solo responde a un ataque
  if (r.pending) return !!r.pending.stackable && (c.v === 'draw2' || c.v === 'wild4'); // solo se puede sumar al combo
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
  r.round++; r.phase = 'play'; r.dir = 1; r.drawnId = null; r.pending = null; r.poison = null; r.cast = null; r.flip = null; r.burst = null; r.result = null; clearSoul(r);
  r.deck = shuffle(buildDeck()); r.discard = [];
  r.players.forEach(p => { p.hand = []; p.called = false; });
  for (let i = 0; i < 7; i++) r.players.forEach(p => p.hand.push(r.deck.pop()));
  r.legend = buildLegend();
  r.players.forEach(p => { if (r.legend.length) p.hand.push(r.legend.pop()); p.skip = false; });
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
  enter(r);
}
function start(r, pid) {
  if (r.phase !== 'lobby' && r.phase !== 'between') return 'No se puede empezar ahora.';
  if (idx(r, pid) !== 0) return 'Solo el anfitrión puede empezar.';
  if (N(r) < 2) return 'Se necesitan al menos 2 jugadores.';
  if (r.phase === 'lobby' || (r.result && r.result.over)) { r.round = 0; r.players.forEach(p => { p.score = 0; }); }
  startRound(r); return null;
}
function endRound(r, wi, noCat) { // devuelve true si la ronda terminó, false si el Rey Gato la salvó
  r.pending = null; r.drawnId = null; clearSoul(r);
  const w = r.players[wi];
  for (let k = 1; !noCat && k < N(r); k++) {
    const j = nx(r, wi, k), h = r.players[j], ci = h.hand.findIndex(c => c.v === 'cat');
    if (ci < 0) continue;
    const cc = h.hand.splice(ci, 1)[0]; r.discard.push(cc); give(r, wi, 1);
    toast(r, '¡Rey Gato!'); cast(r, h.name, cc, `El Rey Gato de ${h.name} le da una carta extra a ${w.name} y el juego continúa.`);
    say(r, `El Rey Gato de ${h.name} le da una carta extra a ${w.name}.`); r.cur = nx(r, wi); return false;
  }
  let pts = 0;
  r.players.forEach((p, i) => { if (i !== wi) pts += p.hand.reduce((s, c) => s + value(c), 0); });
  w.score += pts;
  r.phase = 'between';
  r.result = { winner: w.name, wi, pts, over: w.score >= r.target,
    rows: r.players.map(p => ({ name: p.name, count: p.hand.length, score: p.score })) };
  return true;
}

/* ---- Acciones ---- */
function enter(r) { // al empezar un turno: Ráfaga pendiente y Veneno
  for (;;) {
    const p = r.players[r.cur];
    if (p.skip) { p.skip = false; r.msg += ` ${p.name} pierde el turno por la Ráfaga de Color.`; r.cur = nx(r, r.cur); continue; }
    if (r.poison && r.poison.target === r.cur && !r.pending) {
      if (p.hand.some(isMirror)) { r.pending = { total: 2, att: r.poison.by, poison: true, stackable: false }; r.msg += ` ☠ El veneno alcanza a ${p.name}: puede usar el Espejo o robar 2.`; return; }
      give(r, r.cur, 2); r.msg += ` ☠ ${p.name} roba 2 por el Veneno de Bruja.`;
    }
    return;
  }
}
function oneCard(r, i) { const p = r.players[i]; if (p.hand.length === 1) { if (p.called) toast(r, '¡Soul!'); else openSoul(r, i); } else p.called = false; }
function stack(r) { // la víctima decide si suma, devuelve con el Espejo o roba
  const v = r.players[r.cur], P = r.pending;
  if (v.hand.some(isMirror) || (P.stackable && v.hand.some(c => c.v === 'draw2' || c.v === 'wild4'))) {
    r.msg += ` Combo +${P.total}: ${v.name} puede ${P.stackable ? 'sumar, ' : ''}usar el Espejo o robar.`; return;
  }
  give(r, r.cur, P.total); r.pending = null;
  r.msg += ` ${v.name} roba ${P.total} cartas y pierde el turno.`; r.cur = nx(r, r.cur); enter(r);
}
function wheelDraw(r) {
  const skipped = [];
  for (let k = 0; k < 30; k++) {
    if (!r.deck.length) reshuffle(r);
    const c = r.deck.pop(); if (!c) break;
    if (c.c === 'wild') { skipped.push(c); r.deck.splice(Math.floor(Math.random() * (r.deck.length + 1)), 0, c); continue; }
    return { skipped, card: c };
  }
  return { skipped, card: null };
}
const CASTS = {
  poison: 'El siguiente jugador roba 2 y, mientras el color no cambie, vuelve a robar 2 al empezar cada turno.',
  burst: 'Tira todas sus cartas del color elegido y pierde su siguiente turno.',
  cat: 'Comodín. Si alguien gana mientras otro lo tiene, le da una carta extra y el juego continúa.',
  wheel: 'Apuesta un color y un número y se revela una carta del mazo.',
};
function play(r, pid, id, color, num) {
  const i = idx(r, pid);
  if (r.phase !== 'play' || i !== r.cur) return 'No es tu turno.';
  const p = r.players[i], card = p.hand.find(c => c.id === id);
  if (!card || !canPlay(r, card) || (r.drawnId && id !== r.drawnId)) return 'Esa carta no se puede jugar.';
  if (card.c === 'wild' && !SUITS.includes(color)) return 'Elige un color.';
  if (card.v === 'wheel' && !(Number.isInteger(num) && num >= 0 && num <= 9)) return 'Elige un número del 0 al 9.';
  p.hand.splice(p.hand.indexOf(card), 1); r.discard.push(card); r.drawnId = null;
  r.color = card.c === 'wild' ? color : card.c;
  if (r.poison && r.color !== r.poison.color) { r.poison = null; toast(r, '¡Veneno roto!'); }
  say(r, `${p.name} juega ${label(card)}${card.c === 'wild' ? ' y elige ' + NAMES[color] : ''}.`);
  clearSoul(r);
  if (isLegend(card)) cast(r, p.name, card, CASTS[card.v] || '');
  if (!p.hand.length) { if (!endRound(r, i, card.v === 'cat')) enter(r); return null; }
  if (card.v !== 'burst' && card.v !== 'wheel') oneCard(r, i);
  if (r.pending || card.v === 'wild4') {
    const P = r.pending = r.pending || { total: 0 };
    P.total += card.v === 'wild4' ? 4 : 2; P.att = i; P.stackable = true;
    r.cur = nx(r, i); stack(r); return null;
  }
  switch (card.v) {
    case 'skip': r.cur = nx(r, i, 2); r.msg += ` ${r.players[nx(r, i)].name} pierde el turno.`; break;
    case 'reverse': r.dir *= -1; r.cur = N(r) === 2 ? i : nx(r, i); r.msg += ' ¡Cambia el sentido!'; break;
    case 'draw2': {
      const v = nx(r, i);
      if (r.players[v].hand.some(isMirror)) { r.pending = { total: 2, att: i, stackable: false }; r.cur = v; stack(r); break; }
      give(r, v, 2); r.msg += ` ${r.players[v].name} roba 2 y pierde el turno.`; r.cur = nx(r, i, 2); enter(r); return null;
    }
    case 'poison': r.poison = { color: r.color, by: i, target: nx(r, i) }; toast(r, '¡Veneno!'); r.msg += ` ☠ ${r.players[r.poison.target].name} robará 2 al empezar cada turno mientras el color siga siendo ${NAMES[r.color]}.`; r.cur = nx(r, i); break;
    case 'burst': {
      const dump = p.hand.filter(c => c.c === color); p.hand = p.hand.filter(c => c.c !== color); r.discard.push(...dump);
      r.burst = { id: ++uid, by: p.name, pi: i, color, cards: dump.map(c => ({ id: c.id, c: c.c, v: c.v })) };
      p.skip = true; toast(r, '¡Ráfaga!'); r.msg += ` Tira ${dump.length} cartas de color ${NAMES[color]} y perderá su siguiente turno.`;
      if (!p.hand.length) { if (!endRound(r, i)) enter(r); return null; }
      oneCard(r, i); r.cur = nx(r, i); break;
    }
    case 'wheel': {
      const { skipped, card: c } = wheelDraw(r);
      if (c) {
        p.hand.push(c);
        const cm = c.c === color, nm = isNum(c) && +c.v === num, nf = isNum(c) ? +c.v : 2;
        r.flip = { id: ++uid, by: p.name, color, num, list: [...skipped, c].map(x => ({ c: x.c, v: x.v })), nf, res: cm && nm ? 'both' : cm ? 'color' : nm ? 'num' : 'miss' };
        if (cm && nm) {
          const vi = nx(r, i), k = r.players[vi].hand.length; give(r, vi, k);
          p.hand.length = 0; toast(r, '¡Color y número!');
          r.msg += ` ¡Color y número! ${r.players[vi].name} roba ${k} cartas.`;
          if (!endRound(r, i)) enter(r); return null;
        } else if (cm || nm) {
          p.hand = [c]; toast(r, cm ? '¡Color!' : '¡Número!');
          r.msg += ` ¡Acierta ${cm ? 'el color' : 'el número'}! Se queda con una sola carta.`;
        } else {
          give(r, i, nf); toast(r, '¡Fallo!');
          r.msg += ` Falla y roba ${nf} cartas.`;
        }
        oneCard(r, i);
      }
      r.cur = nx(r, i); break;
    }
    default: r.cur = nx(r, i);
  }
  enter(r); return null;
}
function take(r, pid) {
  if (r.phase !== 'play' || idx(r, pid) !== r.cur || !r.pending) return 'No tienes nada que robar.';
  const P = r.pending, p = r.players[r.cur];
  give(r, r.cur, P.total); r.pending = null;
  say(r, `${p.name} roba ${P.total} cartas${P.poison ? ' por el veneno.' : ' y pierde el turno.'}`);
  if (!P.poison) { r.cur = nx(r, r.cur); enter(r); }
  return null;
}
function mirrorAct(r, pid, color) {
  const v = idx(r, pid);
  if (r.phase !== 'play' || v !== r.cur || !r.pending) return 'No hay nada que devolver.';
  const p = r.players[v], card = p.hand.find(isMirror), P = r.pending;
  if (!card) return 'No tienes el Caballero del Espejo.';
  if (!SUITS.includes(color)) return 'Elige un color.';
  p.hand.splice(p.hand.indexOf(card), 1); r.discard.push(card);
  r.color = color;
  if (r.poison && !P.poison && r.poison.color !== color) { r.poison = null; toast(r, '¡Veneno roto!'); }
  toast(r, '¡Espejo!'); cast(r, p.name, card, `El efecto vuelve contra ${r.players[P.att].name}: roba ${P.total}. El color cambia a ${NAMES[color]}.`);
  if (!p.hand.length) { if (!endRound(r, v)) enter(r); return null; }
  r.pending = null; give(r, P.att, P.total);
  if (P.poison) { r.poison = { color, by: v, target: P.att }; toast(r, '¡Veneno devuelto!'); }
  say(r, `${p.name} invoca al Caballero del Espejo: ${r.players[P.att].name} roba ${P.total} y el color cambia a ${NAMES[color]}.`);
  oneCard(r, v); r.cur = nx(r, v); enter(r); return null;
}
function legendAct(r, pid) {
  const i = idx(r, pid), p = r.players[i];
  if (r.phase !== 'play') return null;
  if (p.hand.length !== 1 || !p.called) return 'Canta ¡Soul! cuando te quede una carta para tomar una legendaria.';
  if (p.hand.some(isLegend)) return 'Ya tienes una carta legendaria: solo una a la vez.';
  if (!r.legend.length) return 'Ya no quedan cartas legendarias.';
  const c = r.legend.pop(); p.hand.push(c); p.called = false; if (r.soul && r.soul.idx === i) clearSoul(r);
  toast(r, '¡Legendaria!'); say(r, `${p.name} toma una carta legendaria.`); return null;
}
function drawAct(r, pid) {
  const i = idx(r, pid);
  if (r.phase !== 'play' || i !== r.cur) return 'No es tu turno.';
  if (r.pending) return take(r, pid);
  if (r.drawnId) return 'Ya robaste: juega esa carta o pasa.';
  const p = r.players[i];
  if (!give(r, i, 1)) { say(r, 'El mazo está vacío.'); r.cur = nx(r, i); enter(r); return null; }
  const c = p.hand[p.hand.length - 1];
  if (canPlay(r, c)) { r.drawnId = c.id; say(r, `${p.name} roba una carta y puede jugarla.`); }
  else { say(r, `${p.name} roba una carta y pasa.`); r.cur = nx(r, i); enter(r); }
  return null;
}
function passAct(r, pid) {
  if (r.phase !== 'play' || idx(r, pid) !== r.cur || !r.drawnId) return 'No puedes pasar ahora.';
  r.drawnId = null; say(r, `${r.players[r.cur].name} pasa.`); r.cur = nx(r, r.cur); enter(r); return null;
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
  const vo = c => (isNum(c) ? +c.v : { skip: 10, reverse: 11, draw2: 12, wild: 13, wild4: 14, poison: 14.5, burst: 14.7, cat: 14.8, wheel: 14.9, mirror: 15 }[c.v]);
  const co = c => (c.c === 'mirror' ? 100 : c.c === 'wild' ? 99 : SUITS.indexOf(c.c));
  const hand = p0.hand.slice().sort((a, b) => co(a) - co(b) || vo(a) - vo(b));
  const myTurn = r.phase === 'play' && r.cur === me;
  return {
    code: r.code, phase: r.phase, host: me === 0, target: r.target, round: r.round,
    players: Array.from({ length: n }, (_, k) => { const p = r.players[(me + k) % n]; return { name: p.name, count: p.hand.length, score: p.score, online: p.connected, leg: p.hand.some(isLegend), venom: !!(r.poison && r.poison.target === (me + k) % n) }; }),
    hand, playable: myTurn ? hand.filter(c => canPlay(r, c) && (!r.drawnId || c.id === r.drawnId)).map(c => c.id) : [],
    deck: r.deck.length, discard: r.discard.slice(-4), color: r.color, dir: r.dir, cur: rel(r.cur),
    drawnId: myTurn ? r.drawnId : null, pending: r.pending ? r.pending.total : 0,
    legend: r.legend.length, canTake: r.phase === 'play' && p0.hand.length === 1 && p0.called && !p0.hand.some(isLegend) && r.legend.length > 0,
    canMirror: !!(myTurn && r.pending && p0.hand.some(isMirror)), cast: r.cast, flip: r.flip, burst: r.burst && { ...r.burst, mine: r.burst.pi === me },
    soul: r.soul ? rel(r.soul.idx) : null, msg: r.msg, toast: r.toast, result: r.result && { ...r.result, mine: r.result.wi === me },
  };
}

module.exports = { newRoom, start, startRound, play, take, mirrorAct, legendAct, drawAct, passAct, soulAct, view, watch, clearSoul, idx, buildDeck };
