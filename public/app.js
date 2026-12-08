/* global io, Rules */
(() => {
  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  };
  // Palos dibujados en SVG (los emojis de oros y bastos no salen en todos los dispositivos).
  const SUIT_SVG = {
    o: '<svg viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="16" fill="#f2c335" stroke="#9a6a00" stroke-width="2.5"/><circle cx="20" cy="20" r="10.5" fill="#e3a91c" stroke="#9a6a00" stroke-width="1.8"/><circle cx="20" cy="20" r="4" fill="#fff1b8" stroke="#9a6a00" stroke-width="1.5"/></svg>',
    c: '<svg viewBox="0 0 40 40" aria-hidden="true"><path d="M7 5h26c0 11-5 17-13 18C12 22 7 16 7 5z" fill="#d84a3a" stroke="#7d1b12" stroke-width="2" stroke-linejoin="round"/><path d="M11 9h18" stroke="#f6c1b8" stroke-width="2" stroke-linecap="round"/><rect x="17.5" y="22.5" width="5" height="8" fill="#e0a91b" stroke="#7d1b12" stroke-width="1.5"/><ellipse cx="20" cy="33.5" rx="10" ry="3.5" fill="#d84a3a" stroke="#7d1b12" stroke-width="2"/></svg>',
    e: '<svg viewBox="0 0 40 40" aria-hidden="true"><path d="M20 2l3.5 6v18h-7V8z" fill="#cfdcf0" stroke="#22457a" stroke-width="1.8" stroke-linejoin="round"/><path d="M20 6v19" stroke="#8aa3c8" stroke-width="1.2"/><rect x="9" y="25.5" width="22" height="4" rx="2" fill="#2b5797" stroke="#16325e" stroke-width="1.2"/><rect x="18" y="29.5" width="4" height="6" fill="#e0a91b" stroke="#16325e" stroke-width="1"/><circle cx="20" cy="37" r="2.4" fill="#2b5797" stroke="#16325e" stroke-width="1"/></svg>',
    b: '<svg viewBox="0 0 40 40" aria-hidden="true"><path d="M17.5 38L14 9c-.6-4.5 2.4-7.5 6-7.5s6.6 3 6 7.5L22.5 38z" fill="#a8743f" stroke="#4e2f12" stroke-width="2" stroke-linejoin="round"/><circle cx="13.6" cy="15" r="2.6" fill="#a8743f" stroke="#4e2f12" stroke-width="1.6"/><circle cx="26.4" cy="21" r="2.6" fill="#a8743f" stroke="#4e2f12" stroke-width="1.6"/><circle cx="15" cy="27" r="2.3" fill="#a8743f" stroke="#4e2f12" stroke-width="1.6"/><path d="M17 6c2-1.5 4-1.5 6 0" stroke="#d8a874" stroke-width="1.5" fill="none" stroke-linecap="round"/><ellipse cx="29" cy="10" rx="4" ry="2" transform="rotate(-35 29 10)" fill="#3f9a44" stroke="#1f5e23" stroke-width="1.2"/></svg>',
  };

  // Identidad local (para reconectar al recargar o volver a la app).
  const store = {
    get(k) { try { return localStorage.getItem(k); } catch { return null; } },
    set(k, v) { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch { /* sin almacenamiento */ } },
  };
  let token = store.get('cap_token');
  if (!token) {
    token = (crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now().toString(36));
    store.set('cap_token', token);
  }

  const socket = io();
  let state = null;
  let selected = new Set();
  let lastNoticeAt = 0;
  let dismissedExchangeFor = 0;
  let receivedCards = new Set();
  let receivedFor = 0;

  // ---------- Inicio ----------
  $('nameInput').value = store.get('cap_name') || '';
  const urlCode = new URLSearchParams(location.search).get('sala');
  if (urlCode) $('codeInput').value = urlCode.toUpperCase().slice(0, 4);

  function readName() {
    const n = $('nameInput').value.trim();
    if (!n) { toast('Escribe tu nombre'); $('nameInput').focus(); return null; }
    store.set('cap_name', n);
    return n;
  }
  $('createBtn').onclick = () => { const name = readName(); if (name) socket.emit('create', { name, token }); };
  $('joinBtn').onclick = () => {
    const name = readName(); if (!name) return;
    const code = $('codeInput').value.trim().toUpperCase();
    if (code.length !== 4) return toast('El código tiene 4 letras');
    socket.emit('join', { code, name, token });
  };
  $('codeInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('joinBtn').click(); });
  $('codeInput').addEventListener('input', (e) => { e.target.value = e.target.value.toUpperCase(); });

  // ---------- Conexión ----------
  socket.on('connect', () => {
    const code = store.get('cap_room');
    if (code) socket.emit('resume', { code, token });
  });
  socket.on('resumeFailed', () => { store.set('cap_room', null); state = null; render(); });
  socket.on('errorMsg', (m) => toast(m));
  socket.on('kicked', () => { store.set('cap_room', null); state = null; render(); toast('Te han expulsado de la sala'); });
  socket.on('disconnect', () => toast('Conexión perdida… reconectando'));
  socket.on('state', (s) => {
    const prevTurn = state && state.game && state.game.turn;
    const prevGame = state && state.gameNumber;
    state = s;
    store.set('cap_room', s.code);
    if (s.gameNumber !== prevGame) selected.clear();
    if (s.game && s.game.hand) {
      for (const c of [...selected]) if (!s.game.hand.includes(c)) selected.delete(c);
    }
    if (s.notice && s.notice.at !== lastNoticeAt) { lastNoticeAt = s.notice.at; toast(s.notice.text); }
    if (s.game && s.game.turn === s.me && prevTurn !== s.me && navigator.vibrate) navigator.vibrate(60);
    if (history.replaceState && location.search) history.replaceState(null, '', location.pathname);
    render();
  });

  // ---------- Utilidades ----------
  let toastTimer;
  function toast(msg) {
    const t = $('toast');
    t.textContent = msg;
    t.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.add('hidden'), 2600);
  }
  const nameOf = (id) => {
    const p = state.players.find((x) => x.id === id);
    if (p) return p.name;
    const s = state.game && state.game.seats.find((x) => x.id === id);
    return s ? s.name : '?';
  };
  const isHost = () => state && state.hostId === state.me;

  function cardEl(id) {
    const r = Rules.rankOf(id), s = Rules.suitOf(id);
    const c = el('div', `card ${s}${id === Rules.CLOSER ? ' special' : ''}`);
    c.title = Rules.cardName(id);
    c.appendChild(el('span', 'rk', r));
    const su = el('span', 'su');
    su.innerHTML = SUIT_SVG[s]; // SVG fijo del propio código, no datos de usuarios
    c.appendChild(su);
    c.appendChild(el('span', 'rk2', r));
    return c;
  }
  function show(screen) {
    for (const s of ['home', 'lobby', 'game']) $(s).classList.toggle('hidden', s !== screen);
  }

  // ---------- Render ----------
  function render() {
    if (!state) return show('home');
    if (state.phase === 'playing') { show('game'); renderGame(); }
    else { show('lobby'); renderLobby(); }
    if (!$('sheet').classList.contains('hidden')) renderSheet();
  }

  function scoreRows(tbody, withKick) {
    tbody.textContent = '';
    const players = state.players.slice().sort((a, b) => b.wins - a.wins || a.losses - b.losses);
    for (const p of players) {
      const tr = el('tr');
      const d = el('td'); d.appendChild(el('span', `dot${p.connected ? '' : ' off'}`)); tr.appendChild(d);
      const n = el('td', null, p.name);
      if (p.id === state.hostId) n.appendChild(el('span', 'tag', 'anfitrión'));
      if (p.id === state.me) n.appendChild(el('span', 'tag me', 'tú'));
      tr.appendChild(n);
      tr.appendChild(el('td', null, String(p.wins)));
      tr.appendChild(el('td', null, String(p.losses)));
      tr.appendChild(el('td', null, String(p.games)));
      const k = el('td');
      if (withKick && isHost() && p.id !== state.me) {
        const b = el('button', 'kick', '✕');
        b.title = 'Expulsar';
        b.onclick = () => { if (confirm(`¿Expulsar a ${p.name}?`)) socket.emit('kick', { id: p.id }); };
        k.appendChild(b);
      }
      tr.appendChild(k);
      tbody.appendChild(tr);
    }
  }

  function renderLobby() {
    $('lobbyCode').textContent = state.code;
    $('bigCode').textContent = state.code;
    scoreRows($('scoreBody'), true);

    const rb = $('resultBox');
    if (state.phase === 'ended' && state.lastResult) {
      rb.classList.remove('hidden');
      rb.textContent = '';
      rb.appendChild(el('h2', null, `Resultado de la partida ${state.gameNumber}`));
      const ol = el('ol');
      const rk = state.lastResult.ranking;
      rk.forEach((r, i) => {
        const li = el('li');
        const last = i === rk.length - 1;
        li.appendChild(el('span', 'pos', last ? '💸' : ['🥇', '🥈', '🥉'][i] || `${i + 1}º`));
        li.appendChild(el('span', null, r.name + (r.id === state.me ? ' (tú)' : '') + (last ? ' — pierde' : i === 0 ? ' — gana' : '')));
        ol.appendChild(li);
      });
      rb.appendChild(ol);
      const n = rk.length;
      const p = el('p', 'muted', n >= 4
        ? 'En la siguiente: 1º ↔ último intercambian 2 cartas y 2º ↔ penúltimo 1 carta. Empieza el último.'
        : 'En la siguiente: 1º y último intercambian 1 carta. Empieza el último.');
      rb.appendChild(p);
    } else rb.classList.add('hidden');

    const online = state.players.filter((p) => p.connected).length;
    const sb = $('startBtn');
    sb.classList.toggle('hidden', !isHost());
    sb.disabled = online < 2;
    sb.textContent = state.phase === 'ended' ? 'Siguiente partida' : 'Empezar partida';
    $('waitMsg').textContent = isHost()
      ? (online < 2 ? 'Esperando a que se una al menos otra persona…' : `${online} jugadores conectados`)
      : `Esperando a que ${nameOf(state.hostId)} empiece la partida…`;
  }

  function playableSet(g) {
    // Cartas con las que se puede hacer alguna jugada válida ahora mismo.
    const ok = new Set();
    const hand = g.hand || [];
    const byRank = {};
    for (const c of hand) (byRank[Rules.rankOf(c)] = byRank[Rules.rankOf(c)] || []).push(c);
    const opts = { mustInclude: g.mustInclude };
    for (const r in byRank) {
      let cards = byRank[r];
      if (g.mustInclude && r === '3') cards = [g.mustInclude, ...cards.filter((c) => c !== g.mustInclude)];
      const need = g.table ? g.table.count : 1;
      if (cards.length >= need && Rules.validatePlay(cards.slice(0, need), g.table, opts).ok) cards.forEach((c) => ok.add(c));
    }
    if (hand.includes(Rules.CLOSER) && Rules.validatePlay([Rules.CLOSER], g.table, opts).ok) ok.add(Rules.CLOSER);
    return ok;
  }

  function renderGame() {
    const g = state.game;
    $('gameCode').textContent = state.code;
    $('gameNum').textContent = state.gameNumber;
    const myTurn = g.turn === state.me;
    const inGame = !!g.hand;

    // Jugadores
    const opp = $('opponents');
    opp.textContent = '';
    for (const s of g.seats) {
      const p = state.players.find((x) => x.id === s.id);
      const d = el('div', 'opp' + (s.id === g.turn ? ' turn' : '') + (s.id === state.me ? ' me' : ''));
      d.appendChild(el('div', 'nm', s.id === state.me ? `${s.name} (tú)` : s.name));
      if (s.finishedPos && !s.abandoned) {
        d.appendChild(el('div', 'cnt', `${s.finishedPos}º`));
        d.appendChild(el('span', 'st done', s.finishedPos === 1 ? '🥇' : `${s.finishedPos}º`));
      } else if (s.abandoned) {
        d.appendChild(el('div', 'cnt', 'se fue'));
      } else {
        d.appendChild(el('div', 'cnt', `${s.cards} carta${s.cards === 1 ? '' : 's'}`));
        const backs = el('div', 'backs');
        for (let i = 0; i < Math.min(s.cards, 8); i++) backs.appendChild(el('span', 'back'));
        d.appendChild(backs);
        if (p && !p.connected) d.appendChild(el('span', 'st off', 'offline'));
        else if (s.skipped && g.table) d.appendChild(el('span', 'st skip', 'saltado'));
        else if (s.passed && g.table) d.appendChild(el('span', 'st pass', 'pasa'));
      }
      opp.appendChild(d);
    }

    // Mesa
    const tc = $('tableCards');
    tc.textContent = '';
    tc.classList.remove('faded');
    if (g.table) {
      g.table.cards.forEach((c) => tc.appendChild(cardEl(c)));
      $('tableInfo').textContent = `Tira ${nameOf(g.table.by)}`;
    } else if (g.lastCleared) {
      g.lastCleared.cards.forEach((c) => tc.appendChild(cardEl(c)));
      tc.classList.add('faded');
      $('tableInfo').textContent = g.lastCleared.closed ? 'Mesa cerrada con el 2 de oros' : 'Mesa limpia';
    } else {
      tc.appendChild(el('div', 'empty-table', 'Mesa vacía'));
      $('tableInfo').textContent = '';
    }
    $('tableHint').textContent = g.mustInclude ? 'Primera jugada: tienes que tirar el 3 de oros (y más treses si quieres)' : Rules.tableHint(g.table);
    $('logLine').textContent = g.log[g.log.length - 1] || '';

    // Intercambio de cartas al empezar
    const ex = $('exchangeBox');
    const mine = (g.exchanges || []).filter((x) => x.from === state.me || x.to === state.me);
    if (receivedFor !== state.gameNumber) {
      receivedFor = state.gameNumber;
      receivedCards = new Set();
      mine.filter((x) => x.to === state.me).forEach((x) => x.cards.forEach((c) => receivedCards.add(c)));
    }
    if (g.exchanges.length && dismissedExchangeFor !== state.gameNumber) {
      ex.classList.remove('hidden');
      ex.textContent = '';
      const x = el('button', 'x', '✕');
      x.onclick = () => { dismissedExchangeFor = state.gameNumber; renderGame(); };
      ex.appendChild(x);
      ex.appendChild(el('b', null, 'Intercambio de cartas'));
      for (const e of g.exchanges) {
        const line = el('div');
        let t;
        if (e.from === state.me) t = `Das a ${nameOf(e.to)}: ${e.cards.map(Rules.cardName).join(', ')}`;
        else if (e.to === state.me) t = `Recibes de ${nameOf(e.from)}: ${e.cards.map(Rules.cardName).join(', ')}`;
        else t = `${nameOf(e.from)} da ${e.count} carta${e.count > 1 ? 's' : ''} a ${nameOf(e.to)}`;
        line.textContent = t;
        ex.appendChild(line);
      }
    } else ex.classList.add('hidden');

    // Mi mano
    const hand = $('hand');
    hand.textContent = '';
    const banner = $('turnBanner');
    banner.classList.toggle('mine', myTurn);
    if (!inGame) {
      banner.textContent = 'Estás mirando: entrarás en la siguiente partida';
      $('playBtn').disabled = true; $('passBtn').disabled = true;
      return;
    }
    const playable = myTurn ? playableSet(g) : null;
    for (const c of g.hand) {
      const ce = cardEl(c);
      if (selected.has(c)) ce.classList.add('sel');
      if (playable && !playable.has(c)) ce.classList.add('dim');
      if (receivedCards.has(c)) ce.classList.add('got');
      ce.onclick = () => { selected.has(c) ? selected.delete(c) : selected.add(c); renderGame(); };
      hand.appendChild(ce);
    }

    const finishedPos = g.finished.indexOf(state.me) + 1;
    let validation = null;
    if (myTurn && selected.size) validation = Rules.validatePlay([...selected], g.table, { mustInclude: g.mustInclude });
    const meSeat = g.seats.find((x) => x.id === state.me);
    if (finishedPos) banner.textContent = `¡Has terminado ${finishedPos}º! Esperando al resto…`;
    else if (meSeat && meSeat.passed && g.table && !myTurn) banner.textContent = `Has pasado: vuelves a jugar en la siguiente mano · turno de ${nameOf(g.turn)}`;
    else if (myTurn) {
      banner.textContent = validation && !validation.ok ? validation.error
        : (playable.size ? 'Tu turno' : 'Tu turno · no tienes jugada, pasa');
    } else banner.textContent = g.turn ? `Turno de ${nameOf(g.turn)}` : '';

    $('playBtn').disabled = !myTurn || !validation || !validation.ok;
    $('passBtn').disabled = !myTurn || !g.table;
    $('playBtn').textContent = validation && validation.ok && validation.closer ? 'Cerrar con 2 de oros' : 'Tirar';
  }

  $('playBtn').onclick = () => {
    if (!selected.size) return;
    socket.emit('play', { cards: [...selected] });
    selected.clear();
    receivedCards.clear();
  };
  $('passBtn').onclick = () => { selected.clear(); socket.emit('pass'); };

  // ---------- Sala ----------
  $('startBtn').onclick = () => socket.emit('start');
  const leave = () => {
    if (!confirm(state && state.phase === 'playing' ? '¿Abandonar la partida y la sala?' : '¿Salir de la sala?')) return;
    socket.emit('leave');
    store.set('cap_room', null);
    state = null;
    closeSheet();
    render();
  };
  $('leaveBtn').onclick = leave;
  const shareUrl = () => `${location.origin}${location.pathname}?sala=${state.code}`;
  $('copyBtn').onclick = async () => {
    try { await navigator.clipboard.writeText(shareUrl()); toast('Enlace copiado'); }
    catch { prompt('Copia este enlace:', shareUrl()); }
  };
  if (!navigator.share) $('shareBtn').classList.add('hidden');
  $('shareBtn').onclick = () => navigator.share({ title: 'Capitalista', text: `Únete a mi sala de Capitalista: ${state.code}`, url: shareUrl() }).catch(() => {});

  // ---------- Hoja de menú en partida ----------
  let sheetMode = 'score';
  function openSheet(mode) { sheetMode = mode; $('sheet').classList.remove('hidden'); renderSheet(); }
  function closeSheet() { $('sheet').classList.add('hidden'); }
  $('scoreBtn').onclick = () => openSheet('score');
  $('menuBtn').onclick = () => openSheet('menu');
  $('sheetClose').onclick = closeSheet;
  $('sheet').onclick = (e) => { if (e.target.id === 'sheet') closeSheet(); };

  function renderSheet() {
    if (!state) return closeSheet();
    const body = $('sheetBody'), acts = $('sheetActions');
    body.textContent = ''; acts.textContent = '';
    if (sheetMode === 'score') {
      $('sheetTitle').textContent = 'Marcador';
      const t = el('table', 'score');
      t.innerHTML = '<thead><tr><th></th><th>Jugador</th><th>🏆</th><th>💸</th><th>PJ</th><th></th></tr></thead>';
      const tb = el('tbody'); t.appendChild(tb); scoreRows(tb, false);
      body.appendChild(t);
    } else {
      $('sheetTitle').textContent = `Sala ${state.code}`;
      if (state.game) {
        body.appendChild(el('h3', 'muted', 'Últimas jugadas'));
        const ul = el('ul', 'log-list');
        state.game.log.slice().reverse().forEach((l) => ul.appendChild(el('li', null, l)));
        body.appendChild(ul);
      }
      const copy = el('button', 'btn', 'Copiar enlace de la sala');
      copy.onclick = () => $('copyBtn').onclick();
      acts.appendChild(copy);
      if (isHost() && state.phase === 'playing') {
        const ab = el('button', 'btn', 'Cancelar partida (volver a la sala)');
        ab.onclick = () => { if (confirm('¿Cancelar la partida? No contará en el marcador.')) { socket.emit('abort'); closeSheet(); } };
        acts.appendChild(ab);
      }
      const lv = el('button', 'btn danger', 'Abandonar sala');
      lv.onclick = leave;
      acts.appendChild(lv);
    }
  }

  render();
})();
