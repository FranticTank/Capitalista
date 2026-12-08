// Reglas del Capitalista: compartidas entre servidor (Node) y navegador.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Rules = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  // De menor a mayor: el 3 es la más baja y el 2 la más alta.
  const RANKS = ['3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A', '2'];
  const SUITS = ['o', 'c', 'e', 'b'];
  const SUIT_NAMES = { o: 'oros', c: 'copas', e: 'espadas', b: 'bastos' };
  const CLOSER = '2o'; // 2 de oros
  const FIRST = '3o';  // 3 de oros

  const rankOf = (id) => id.slice(0, -1);
  const suitOf = (id) => id.slice(-1);
  const power = (r) => RANKS.indexOf(r);

  // Valor para ordenar: el 2 de oros es la carta más alta de todas.
  function value(id) {
    if (id === CLOSER) return 1000;
    return power(rankOf(id)) * 10 + SUITS.indexOf(suitOf(id));
  }
  const sortHand = (h) => h.slice().sort((a, b) => value(a) - value(b));

  function makeDeck() {
    const d = [];
    for (const r of RANKS) for (const s of SUITS) d.push(r + s);
    return d;
  }
  function shuffle(a) {
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }
  const cardName = (id) => `${rankOf(id)} de ${SUIT_NAMES[suitOf(id)]}`;

  /**
   * Comprueba si un grupo de cartas se puede tirar sobre la mesa.
   * table: null (mesa vacía) o { rank, count }
   * opts.mustInclude: carta obligatoria (3 de oros en la primera jugada)
   */
  function validatePlay(cards, table, opts = {}) {
    const err = (error) => ({ ok: false, error });
    if (!cards || !cards.length) return err('Selecciona al menos una carta');
    if (new Set(cards).size !== cards.length) return err('Cartas repetidas');
    if (opts.mustInclude && !cards.includes(opts.mustInclude))
      return err('La primera jugada debe incluir el 3 de oros');

    // El 2 de oros, tirado solo, cierra cualquier jugada.
    if (cards.length === 1 && cards[0] === CLOSER)
      return { ok: true, closer: true, rank: '2', count: 1 };

    const rank = rankOf(cards[0]);
    if (!cards.every((c) => rankOf(c) === rank))
      return err('Todas las cartas tienen que ser del mismo número');
    if (cards.length > 4) return err('Máximo 4 cartas');

    if (!table) return { ok: true, closer: false, rank, count: cards.length, same: false };

    if (cards.length !== table.count)
      return err(table.count === 1 ? 'Hay que tirar 1 carta'
        : `Hay que tirar ${table.count} cartas iguales`);

    const p = power(rank), t = power(table.rank);
    if (table.rank === '10') {
      if (p > t) return err('Sobre un 10 solo vale un 10 o menor (o el 2 de oros)');
    } else if (table.rank === '7') {
      if (rank !== '7' && rank !== '8') return err('Sobre un 7 solo vale otro 7, un 8 o el 2 de oros');
    } else if (p < t) {
      return err('Tienes que tirar un número igual o más alto');
    }
    return { ok: true, closer: false, rank, count: cards.length, same: rank === table.rank };
  }

  function tableHint(table) {
    if (!table) return 'Mesa libre: tira lo que quieras';
    const n = table.count === 1 ? '1 carta' : `${table.count} cartas iguales`;
    if (table.rank === '10') return `${n}: 10 o menor · o el 2 de oros`;
    if (table.rank === '7') return `${n}: 7 u 8 · o el 2 de oros`;
    return `${n}: ${table.rank} o más alto · o el 2 de oros`;
  }

  return {
    RANKS, SUITS, SUIT_NAMES, CLOSER, FIRST,
    rankOf, suitOf, power, value, sortHand, makeDeck, shuffle, cardName,
    validatePlay, tableHint,
  };
});
