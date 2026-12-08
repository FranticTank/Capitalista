// Motor de una partida de Capitalista (lado servidor).
const R = require('./public/rules.js');

class Game {
  /**
   * seats: ids de jugadores en orden de turno
   * opts.isFirst: primera partida de la sala (empieza el 3 de oros)
   * opts.prevRanking: orden de la partida anterior (1º ... último)
   * opts.names: { id: nombre } para el registro
   */
  constructor(seats, opts = {}) {
    this.seats = seats.slice();
    this.names = opts.names || {};
    this.hands = {};
    seats.forEach((id) => (this.hands[id] = []));

    const deck = R.shuffle(R.makeDeck());
    const offset = Math.floor(Math.random() * seats.length);
    deck.forEach((c, i) => this.hands[seats[(i + offset) % seats.length]].push(c));

    this.exchanges = [];
    if (!opts.isFirst && opts.prevRanking) {
      this.doExchanges(opts.prevRanking.filter((id) => seats.includes(id)));
    }
    for (const id of seats) this.hands[id] = R.sortHand(this.hands[id]);

    this.table = null;
    this.passed = new Set();
    this.skipped = new Set();
    this.lastPlayer = null;
    this.finished = [];
    this.log = [];
    this.over = false;
    this.mustInclude = null;

    let starter = null;
    const prevLoser = opts.prevRanking && opts.prevRanking[opts.prevRanking.length - 1];
    if (!opts.isFirst && prevLoser && seats.includes(prevLoser)) {
      starter = prevLoser;
      this.addLog(`Empieza ${this.n(starter)} (último en la partida anterior)`);
    } else {
      starter = this.holder(R.FIRST);
      if (opts.isFirst) this.mustInclude = R.FIRST;
      this.addLog(`Empieza ${this.n(starter)}, que tiene el 3 de oros`);
    }
    this.turn = starter;
  }

  n(id) { return this.names[id] || '?'; }
  addLog(t) { this.log.push(t); if (this.log.length > 30) this.log.shift(); }
  holder(card) { return this.seats.find((id) => this.hands[id].includes(card)); }
  activeIds() { return this.seats.filter((id) => this.hands[id].length > 0); }

  nextActive(id) {
    const n = this.seats.length, i = this.seats.indexOf(id);
    for (let k = 1; k <= n; k++) {
      const s = this.seats[(i + k) % n];
      if (this.hands[s].length > 0) return s;
    }
    return null;
  }

  // Intercambio de cartas al empezar (desde la 2ª partida).
  doExchanges(rank) {
    const n = rank.length;
    if (n < 2) return;
    const lowest = (id, k) => R.sortHand(this.hands[id]).slice(0, k);
    const highest = (id, k) => R.sortHand(this.hands[id]).reverse().slice(0, k);
    const t = [];
    const first = rank[0], last = rank[n - 1];
    if (n >= 4) {
      const second = rank[1], penult = rank[n - 2];
      t.push({ from: first, to: last, cards: lowest(first, 2), why: '1º → último: sus 2 cartas más bajas' });
      t.push({ from: second, to: penult, cards: lowest(second, 1), why: '2º → penúltimo: su carta más baja' });
      t.push({ from: penult, to: second, cards: highest(penult, 1), why: 'Penúltimo → 2º: su carta más alta' });
      t.push({ from: last, to: first, cards: highest(last, 2), why: 'Último → 1º: sus 2 cartas más altas' });
    } else {
      t.push({ from: first, to: last, cards: lowest(first, 1), why: '1º → último: su carta más baja' });
      t.push({ from: last, to: first, cards: highest(last, 1), why: 'Último → 1º: su carta más alta' });
    }
    // Se calculan todas a la vez y luego se aplican.
    for (const x of t) this.hands[x.from] = this.hands[x.from].filter((c) => !x.cards.includes(c));
    for (const x of t) this.hands[x.to].push(...x.cards);
    this.exchanges = t;
  }

  play(pid, cards) {
    if (this.over) return { ok: false, error: 'La partida ha terminado' };
    if (this.turn !== pid) return { ok: false, error: 'No es tu turno' };
    if (!Array.isArray(cards) || !cards.every((c) => typeof c === 'string' && this.hands[pid].includes(c)))
      return { ok: false, error: 'No tienes esas cartas' };
    const v = R.validatePlay(cards, this.table, { mustInclude: this.mustInclude });
    if (!v.ok) return v;

    this.hands[pid] = this.hands[pid].filter((c) => !cards.includes(c));
    this.mustInclude = null;
    const label = R.sortHand(cards).map((c) => R.rankOf(c)).join(' ');

    let msg = `${this.n(pid)} tira ${v.closer ? 'el 2 de oros' : label}`;
    if (this.hands[pid].length === 0) {
      this.finished.push(pid);
      msg += ` y se queda sin cartas (${this.finished.length}º)`;
    }

    if (this.activeIds().length <= 1) {
      this.addLog(msg);
      this.endGame();
      return { ok: true };
    }

    if (v.closer) {
      this.addLog(msg + ' y cierra la mesa');
      this.lastPlayer = pid;
      this.table = { rank: '2', count: 1, cards, by: pid, closed: true };
      this.newTrick();
      return { ok: true };
    }

    this.table = { rank: v.rank, count: v.count, cards, by: pid };
    this.lastPlayer = pid;
    // Quien ha pasado se ha rendido en esta mano: no vuelve a tirar hasta que
    // se limpie la mesa (el conjunto "passed" se mantiene hasta newTrick).
    this.skipped = new Set();
    if (this.trickOver()) {
      // Todos los demás ya han pasado: nadie puede responder, gana la mano.
      this.addLog(msg);
      this.newTrick();
      return { ok: true };
    }
    let next = this.nextInTrick(pid);
    // Mismo número que la mesa: se salta al siguiente que sigue en la mano.
    // La mesa no se limpia: si vuelve a tocarle a quien ha tirado (p. ej. con
    // 2 jugadores) puede seguir tirando el mismo número, subir o pasar.
    // El saltado no se ha rendido: si los demás pasan, aún puede responder.
    if (v.same && next && next !== pid) {
      msg += ` · mismo número: salta el turno de ${this.n(next)}`;
      this.skipped.add(next);
      next = this.nextInTrick(next);
    }
    this.addLog(msg);
    this.turn = next;
    return { ok: true };
  }

  pass(pid) {
    if (this.over) return { ok: false, error: 'La partida ha terminado' };
    if (this.turn !== pid) return { ok: false, error: 'No es tu turno' };
    if (!this.table) return { ok: false, error: 'La mesa está libre: tienes que tirar' };
    this.passed.add(pid);
    this.skipped.delete(pid);
    this.addLog(`${this.n(pid)} pasa`);
    if (this.trickOver()) this.newTrick();
    else this.turn = this.nextInTrick(pid);
    return { ok: true };
  }

  // Siguiente jugador con cartas que no se ha rendido en esta mano.
  nextInTrick(id) {
    const n = this.seats.length, i = this.seats.indexOf(id);
    for (let k = 1; k <= n; k++) {
      const s = this.seats[(i + k) % n];
      if (this.hands[s].length > 0 && !this.passed.has(s)) return s;
    }
    return null;
  }

  trickOver() {
    return this.activeIds().filter((id) => id !== this.lastPlayer).every((id) => this.passed.has(id));
  }

  newTrick() {
    const lp = this.lastPlayer;
    const leader = this.hands[lp].length > 0 ? lp : this.nextActive(lp);
    this.lastCleared = this.table; // para mostrar la última jugada brevemente
    this.table = null;
    this.passed = new Set();
    this.skipped = new Set();
    this.lastPlayer = null;
    this.turn = leader;
    this.addLog(`Mesa limpia · empieza ${this.n(leader)}`);
  }

  endGame() {
    for (const id of this.activeIds()) this.finished.push(id);
    this.moveAbandonedLast();
    this.over = true;
    this.turn = null;
    const loser = this.finished[this.finished.length - 1];
    this.addLog(`Fin: gana ${this.n(this.finished[0])}, pierde ${this.n(loser)}`);
  }

  // Quita a un jugador que abandona: sus cartas se descartan y queda último.
  removePlayer(pid) {
    if (this.over || !this.seats.includes(pid)) return;
    const wasTurn = this.turn === pid;
    const nextIfTurn = wasTurn ? this.nextInTrick(pid) : null;
    this.hands[pid] = [];
    this.abandoned = (this.abandoned || []).concat(pid);
    this.addLog(`${this.n(pid)} ha abandonado`);
    if (this.activeIds().length <= 1) { this.endGame(); return; }
    if (this.lastPlayer === pid || this.trickOver()) {
      if (!this.lastPlayer) this.lastPlayer = pid;
      this.newTrick();
    } else if (wasTurn) {
      this.turn = nextIfTurn;
    }
  }
  moveAbandonedLast() {
    if (!this.abandoned) return;
    this.finished = this.finished.filter((id) => !this.abandoned.includes(id)).concat(this.abandoned);
    this.finished = [...new Set(this.finished)];
  }
}

module.exports = { Game };
