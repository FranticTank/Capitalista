// Servidor de Capitalista: salas privadas con código y partidas en tiempo real.
const express = require('express');
const http = require('http');
const path = require('path');
const crypto = require('crypto');
const { Server } = require('socket.io');
const R = require('./public/rules.js');
const { Game } = require('./game.js');

const PORT = process.env.PORT || 3000;
const MAX_PLAYERS = 8;
const LOBBY_GRACE_MS = 60 * 1000;        // en la sala, un desconectado se borra tras 1 min
const ROOM_IDLE_MS = 2 * 60 * 60 * 1000; // sala vacía se borra tras 2 h

const app = express();
app.use(express.static(path.join(__dirname, 'public')));
app.get('/health', (_req, res) => res.send('ok'));
const server = http.createServer(app);
const io = new Server(server);

const rooms = new Map();

const randId = () => crypto.randomBytes(8).toString('hex');
function genCode() {
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  let c;
  do { c = Array.from({ length: 4 }, () => A[crypto.randomInt(A.length)]).join(''); } while (rooms.has(c));
  return c;
}
const cleanName = (s) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, 16);
const cleanToken = (s) => (typeof s === 'string' && /^[a-zA-Z0-9-]{8,64}$/.test(s) ? s : null);

function newPlayer(name, token, socket) {
  return { id: randId(), name, token, socketId: socket.id, connected: true, wins: 0, losses: 0, games: 0 };
}

function namesOf(room) {
  const m = {};
  for (const p of room.players) m[p.id] = p.name;
  return m;
}

function view(room, pid) {
  const g = room.game;
  const me = room.players.find((p) => p.id === pid);
  const v = {
    code: room.code,
    me: pid,
    hostId: room.hostId,
    phase: room.phase,
    gameNumber: room.gameNumber,
    notice: room.notice || null,
    players: room.players.map((p) => ({
      id: p.id, name: p.name, connected: p.connected,
      wins: p.wins, losses: p.losses, games: p.games,
    })),
    lastResult: room.lastResult || null,
    game: null,
  };
  if (g) {
    v.game = {
      seats: g.seats.map((id) => ({
        id,
        name: g.names[id],
        cards: g.hands[id].length,
        passed: g.passed.has(id) && !g.skipped.has(id),
        skipped: g.skipped.has(id),
        finishedPos: g.finished.indexOf(id) + 1 || 0,
        abandoned: (g.abandoned || []).includes(id),
      })),
      turn: g.turn,
      table: g.table,
      lastCleared: g.lastCleared || null,
      mustInclude: g.turn === pid ? g.mustInclude : null,
      hand: g.hands[pid] ? R.sortHand(g.hands[pid]) : null,
      log: g.log.slice(-8),
      over: g.over,
      finished: g.finished,
      exchanges: g.exchanges.map((x) => ({
        from: x.from, to: x.to, why: x.why, count: x.cards.length,
        // Las cartas concretas solo las ven quien da y quien recibe.
        cards: x.from === pid || x.to === pid ? x.cards : null,
      })),
    };
  }
  return v;
}

function broadcast(room) {
  for (const p of room.players) {
    if (p.connected && p.socketId) io.to(p.socketId).emit('state', view(room, p.id));
  }
}

function setNotice(room, text) {
  room.notice = text ? { text, at: Date.now() } : null;
}

function finishIfOver(room) {
  const g = room.game;
  if (!g || !g.over || room.phase !== 'playing') return;
  room.phase = 'ended';
  const ranking = g.finished;
  room.lastRanking = ranking;
  for (const id of ranking) {
    const p = room.players.find((x) => x.id === id);
    if (p) p.games++;
  }
  const w = room.players.find((x) => x.id === ranking[0]);
  const l = room.players.find((x) => x.id === ranking[ranking.length - 1]);
  if (w) w.wins++;
  if (l) l.losses++;
  room.lastResult = { ranking: ranking.map((id) => ({ id, name: g.names[id] })) };
}

function removeFromRoom(room, pid, reason) {
  const p = room.players.find((x) => x.id === pid);
  if (!p) return;
  if (room.game && !room.game.over && room.game.hands[pid] && room.game.hands[pid].length) {
    room.game.removePlayer(pid);
    finishIfOver(room);
  }
  room.players = room.players.filter((x) => x.id !== pid);
  if (room.hostId === pid && room.players.length) {
    const next = room.players.find((x) => x.connected) || room.players[0];
    room.hostId = next.id;
  }
  setNotice(room, `${p.name} ${reason}`);
  if (!room.players.length) rooms.delete(room.code);
  else broadcast(room);
}

io.on('connection', (socket) => {
  const err = (msg) => socket.emit('errorMsg', msg);
  const ctx = () => {
    const room = rooms.get(socket.data.code);
    if (!room) return {};
    const me = room.players.find((p) => p.id === socket.data.pid);
    return { room, me };
  };
  function attach(room, p) {
    socket.data.code = room.code;
    socket.data.pid = p.id;
    p.socketId = socket.id;
    p.connected = true;
    clearTimeout(p.dropTimer);
    room.lastActive = Date.now();
  }

  socket.on('create', ({ name, token } = {}) => {
    name = cleanName(name); token = cleanToken(token);
    if (!name) return err('Escribe tu nombre');
    if (!token) return err('Recarga la página');
    const code = genCode();
    const p = newPlayer(name, token, socket);
    const room = { code, hostId: p.id, players: [p], phase: 'lobby', game: null, gameNumber: 0, lastRanking: null, lastActive: Date.now() };
    rooms.set(code, room);
    attach(room, p);
    broadcast(room);
  });

  socket.on('join', ({ code, name, token } = {}) => {
    name = cleanName(name); token = cleanToken(token);
    code = String(code || '').toUpperCase().trim();
    const room = rooms.get(code);
    if (!room) return err('No existe ninguna sala con ese código');
    if (!token) return err('Recarga la página');
    const existing = room.players.find((p) => p.token === token);
    if (existing) {
      if (name) existing.name = name;
      attach(room, existing);
      return broadcast(room);
    }
    if (!name) return err('Escribe tu nombre');
    if (room.players.length >= MAX_PLAYERS) return err(`La sala está llena (máx. ${MAX_PLAYERS})`);
    if (room.players.some((p) => p.name.toLowerCase() === name.toLowerCase()))
      return err('Ya hay alguien con ese nombre en la sala');
    const p = newPlayer(name, token, socket);
    room.players.push(p);
    attach(room, p);
    setNotice(room, `${name} ha entrado en la sala`);
    broadcast(room);
  });

  // Reconexión automática (al recargar o volver a la app en el móvil).
  socket.on('resume', ({ code, token } = {}) => {
    token = cleanToken(token);
    const room = rooms.get(String(code || '').toUpperCase());
    const p = room && room.players.find((x) => x.token === token);
    if (!p) return socket.emit('resumeFailed');
    attach(room, p);
    broadcast(room);
  });

  socket.on('start', () => {
    const { room, me } = ctx();
    if (!room || !me) return;
    if (room.hostId !== me.id) return err('Solo el creador de la sala puede empezar');
    if (room.phase === 'playing') return;
    const seats = room.players.filter((p) => p.connected).map((p) => p.id);
    if (seats.length < 2) return err('Hace falta al menos otro jugador conectado');
    const isFirst = !room.lastRanking;
    room.game = new Game(seats, { isFirst, prevRanking: room.lastRanking, names: namesOf(room) });
    room.phase = 'playing';
    room.gameNumber++;
    room.lastResult = null;
    setNotice(room, null);
    broadcast(room);
  });

  socket.on('play', ({ cards } = {}) => {
    const { room, me } = ctx();
    if (!room || !me || room.phase !== 'playing') return;
    const r = room.game.play(me.id, cards);
    if (!r.ok) return err(r.error);
    finishIfOver(room);
    room.lastActive = Date.now();
    broadcast(room);
  });

  socket.on('pass', () => {
    const { room, me } = ctx();
    if (!room || !me || room.phase !== 'playing') return;
    const r = room.game.pass(me.id);
    if (!r.ok) return err(r.error);
    room.lastActive = Date.now();
    broadcast(room);
  });

  // El creador puede cancelar una partida (p. ej. si alguien se ha quedado sin conexión).
  socket.on('abort', () => {
    const { room, me } = ctx();
    if (!room || !me || room.hostId !== me.id || room.phase !== 'playing') return;
    room.game = null;
    room.phase = 'lobby';
    setNotice(room, 'El creador ha cancelado la partida (no cuenta en el marcador)');
    broadcast(room);
  });

  socket.on('kick', ({ id } = {}) => {
    const { room, me } = ctx();
    if (!room || !me || room.hostId !== me.id || id === me.id) return;
    const target = room.players.find((p) => p.id === id);
    if (!target) return;
    if (target.socketId) io.to(target.socketId).emit('kicked');
    removeFromRoom(room, id, 'ha sido expulsado de la sala');
  });

  socket.on('leave', () => {
    const { room, me } = ctx();
    socket.data.code = null;
    if (!room || !me) return;
    removeFromRoom(room, me.id, 'ha salido de la sala');
  });

  socket.on('disconnect', () => {
    const { room, me } = ctx();
    if (!room || !me || me.socketId !== socket.id) return;
    me.connected = false;
    broadcast(room);
    // En la sala de espera, si no vuelve en un rato, se le quita.
    me.dropTimer = setTimeout(() => {
      if (!me.connected && room.phase !== 'playing' && rooms.get(room.code) === room)
        removeFromRoom(room, me.id, 'se ha desconectado');
    }, LOBBY_GRACE_MS);
  });
});

// Limpieza de salas abandonadas.
setInterval(() => {
  const now = Date.now();
  for (const [code, room] of rooms) {
    if (!room.players.some((p) => p.connected) && now - room.lastActive > ROOM_IDLE_MS) rooms.delete(code);
  }
}, 10 * 60 * 1000).unref();

server.listen(PORT, () => console.log(`Capitalista escuchando en http://localhost:${PORT}`));
module.exports = { server, rooms };
