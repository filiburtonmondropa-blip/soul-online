'use strict';
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const { Server } = require('socket.io');
const E = require('./engine');

const PUB = __dirname;
const OK = ['/index.html', '/assets.js', '/audio.js', '/game.js'];
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8' };
const srv = http.createServer((req, res) => {
  let f = decodeURIComponent(req.url.split('?')[0]); if (f === '/') f = '/index.html';
  if (!OK.includes(f)) { res.writeHead(404); return res.end('No encontrado'); }
  const p = path.join(PUB, f);
  fs.readFile(p, (err, data) => {
    if (err) { res.writeHead(404); return res.end('No encontrado'); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(p)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(data);
  });
});
const io = new Server(srv);
const rooms = new Map();

function push(r) {
  for (const p of r.players) if (p.sid) io.to(p.sid).emit('state', E.view(r, p.id));
  r.toast = null; r.cast = null; r.flip = null; r.burst = null; E.watch(r);
}
function code() {
  const L = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  for (;;) { const c = Array.from({ length: 4 }, () => L[Math.floor(Math.random() * L.length)]).join(''); if (!rooms.has(c)) return c; }
}
function mkPlayer(name, sid) {
  return { id: crypto.randomBytes(8).toString('hex'), name: String(name || 'Jugador').trim().slice(0, 14) || 'Jugador', sid, hand: [], score: 0, called: false, connected: true };
}
function attach(sock, r, p) { sock.data = { code: r.code, pid: p.id }; p.sid = sock.id; p.connected = true; }

io.on('connection', sock => {
  sock.on('create', (d, ack) => {
    const r = E.newRoom(code()); r.notify = () => push(r); rooms.set(r.code, r);
    const p = mkPlayer(d && d.name, sock.id); r.players.push(p); attach(sock, r, p);
    ack({ code: r.code, token: p.id }); push(r);
  });
  sock.on('join', (d, ack) => {
    const r = rooms.get(String((d && d.code) || '').toUpperCase().trim());
    if (!r) return ack({ error: 'Esa sala no existe.' });
    if (r.phase !== 'lobby') return ack({ error: 'La partida ya empezó.' });
    if (r.players.length >= 6) return ack({ error: 'La sala está llena (máx. 6).' });
    const p = mkPlayer(d.name, sock.id); r.players.push(p); attach(sock, r, p);
    ack({ code: r.code, token: p.id }); push(r);
  });
  sock.on('rejoin', (d, ack) => {
    const r = d && rooms.get(d.code), p = r && r.players.find(x => x.id === d.token);
    if (!p) return ack({ error: 'La sala ya no existe.' });
    attach(sock, r, p); ack({ code: r.code, token: p.id }); push(r);
  });
  const act = (ev, fn) => sock.on(ev, (d, ack) => {
    const r = rooms.get(sock.data && sock.data.code); if (!r) return;
    const err = fn(r, sock.data.pid, d || {});
    if (typeof ack === 'function') ack(err ? { error: err } : {});
    push(r);
  });
  act('start', (r, pid) => E.start(r, pid));
  act('next', (r, pid) => E.start(r, pid));
  act('opts', (r, pid, d) => { if (r.phase === 'lobby' && E.idx(r, pid) === 0 && [1, 200, 500].includes(d.target)) r.target = d.target; return null; });
  act('play', (r, pid, d) => E.play(r, pid, d.id, d.color, d.num));
  act('draw', (r, pid) => E.drawAct(r, pid));
  act('pass', (r, pid) => E.passAct(r, pid));
  act('take', (r, pid) => E.take(r, pid));
  act('soul', (r, pid) => E.soulAct(r, pid));
  act('mirror', (r, pid, d) => E.mirrorAct(r, pid, d.color));
  act('legend', (r, pid) => E.legendAct(r, pid));
  sock.on('leave', () => { const r = rooms.get(sock.data && sock.data.code); if (r) drop(r, sock.data.pid, true); });
  sock.on('disconnect', () => { const r = rooms.get(sock.data && sock.data.code); if (r) drop(r, sock.data.pid, false); });
});

function drop(r, pid, hard) {
  const p = r.players.find(x => x.id === pid); if (!p) return;
  p.connected = false; p.sid = null;
  if (r.phase === 'lobby' || hard && r.phase === 'between') { r.players.splice(r.players.indexOf(p), 1); }
  if (!r.players.some(x => x.connected)) { setTimeout(() => { if (!r.players.some(x => x.connected)) { E.clearSoul(r); clearTimeout(r.at); rooms.delete(r.code); } }, 10 * 60 * 1000); return; }
  push(r);
}
srv.listen(process.env.PORT || 3000, () => console.log('Soul online en el puerto ' + (process.env.PORT || 3000)));
