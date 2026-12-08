// Pruebas: reglas + partidas completas con bots conectados por socket.
process.env.PORT = 3999;
const assert = require('assert');
const R = require('../public/rules.js');
const { Game } = require('../game.js');

// ---- Reglas ----
const v = (c, t, o) => R.validatePlay(c, t, o);
assert(v(['5c'], { rank: '4', count: 1 }).ok);
assert(!v(['3c'], { rank: '4', count: 1 }).ok);
assert(v(['4c'], { rank: '4', count: 1 }).same);
assert(v(['9c'], { rank: '10', count: 1 }).ok, '9 sobre 10');
assert(v(['10c'], { rank: '10', count: 1 }).ok);
assert(!v(['Jc'], { rank: '10', count: 1 }).ok, 'J sobre 10 no');
assert(!v(['2c'], { rank: '10', count: 1 }).ok, '2 normal sobre 10 no');
assert(v(['2o'], { rank: '10', count: 1 }).closer);
assert(v(['8b'], { rank: '7', count: 1 }).ok);
assert(!v(['9b'], { rank: '7', count: 1 }).ok, '9 sobre 7 no');
assert(!v(['6b'], { rank: '7', count: 1 }).ok, '6 sobre 7 no');
assert(v(['2o'], { rank: '7', count: 2 }).closer, '2 de oros cierra dobles');
assert(!v(['5c', '5e'], { rank: '4', count: 1 }).ok, 'no se cambia el patrón');
assert(v(['5c', '5e'], { rank: '4', count: 2 }).ok);
assert(!v(['5c', '6e'], null).ok);
assert(!v(['4c'], null, { mustInclude: '3o' }).ok);
assert(v(['3o', '3c'], null, { mustInclude: '3o' }).ok);
assert(R.sortHand(['2o', '2c', '3b', 'Ac'])[3] === '2o' && R.sortHand(['2o', '3b'])[0] === '3b');

// ---- Salto de turno y fin de baza ----
{
  const g = new Game(['a', 'b', 'c'], { isFirst: false, names: { a: 'A', b: 'B', c: 'C' } });
  g.hands = { a: ['5o', '9c'], b: ['5c', 'Kc'], c: ['6c', 'Qc'] };
  g.turn = 'a'; g.mustInclude = null;
  assert(g.play('a', ['5o']).ok);
  assert.equal(g.turn, 'b');
  assert(g.play('b', ['5c']).ok); // mismo número → salta a C
  assert.equal(g.turn, 'a', 'C saltado');
  assert(g.pass('a').ok);        // A pasa (se rinde) → la mesa sigue
  assert(g.table, 'no se limpia: C aún no ha pasado');
  assert.equal(g.turn, 'b');
  assert(g.pass('b').ok);        // B pasa → le toca a C, el saltado
  assert.equal(g.turn, 'c');
  assert(g.pass('c').ok);        // ahora sí: todos han pasado → gana B (últimas cartas)
  assert.equal(g.table, null);
  assert.equal(g.turn, 'b');
}
// Pasar = rendirse en la mano: no te vuelve a tocar aunque otros tiren
{
  const g = new Game(['a', 'b', 'c'], { isFirst: false, names: {} });
  g.hands = { a: ['5o', 'Kc', '3e'], b: ['6c', '9c', '3b'], c: ['7c', 'Jc', '3c'] };
  g.turn = 'a'; g.mustInclude = null;
  g.play('a', ['5o']);
  assert(g.pass('b').ok);                 // b se rinde
  assert(g.play('c', ['Jc']).ok);
  assert.equal(g.turn, 'a', 'b no vuelve a jugar en esta mano');
  assert(g.play('a', ['Kc']).ok);
  assert.equal(g.turn, 'c', 'salta a b porque ha pasado');
  assert(g.pass('c').ok);                 // todos los demás han pasado → gana a
  assert.equal(g.table, null); assert.equal(g.turn, 'a');
}
// Si todos los demás ya han pasado y tú tiras, ganas la mano al momento
{
  const g = new Game(['a', 'b', 'c'], { isFirst: false, names: {} });
  g.hands = { a: ['5o', 'Kc', '3e'], b: ['6c', '9c', '3b'], c: ['7c', 'Jc', '3c'] };
  g.turn = 'a'; g.mustInclude = null;
  g.play('a', ['5o']); g.pass('b'); g.play('c', ['7c']); g.pass('a');
  // c tiene las últimas cartas y todos han pasado → mesa limpia, empieza c
  assert.equal(g.table, null); assert.equal(g.turn, 'c');
}
// 2 jugadores: mismo número → salta al otro, la mesa sigue y se puede volver a saltar
{
  const g = new Game(['a', 'b'], { isFirst: false, names: {} });
  g.hands = { a: ['4o', '4c', '4e', '9c', 'Jo'], b: ['3c', 'Kc', '2b'] }; g.turn = 'a'; g.mustInclude = null;
  assert(g.play('a', ['4o']).ok); assert.equal(g.turn, 'b');
  assert(g.pass('b').ok);                       // b pasa → mesa limpia, empieza a
  assert.equal(g.table, null); assert.equal(g.turn, 'a');
  g.hands.a.push('4o');
  assert(g.play('a', ['4o']).ok); assert.equal(g.turn, 'b');
  // b no puede igualar; a tiene el turno de nuevo solo si iguala
  g.turn = 'a';
  assert(g.play('a', ['4c']).ok, 'a iguala su propio 4');
  assert.equal(g.turn, 'a', 'b saltado, vuelve a tirar a');
  assert(g.table && g.table.rank === '4', 'la mesa NO se limpia');
  assert(g.play('a', ['4e']).ok); assert.equal(g.turn, 'a', 'segundo salto');
  // a ha saltado a b y decide pasar: le toca a b, que no ha podido responder
  assert(g.pass('a').ok);
  assert.equal(g.turn, 'b', 'el saltado puede responder');
  assert(g.table && g.table.rank === '4');
  assert(g.pass('b').ok);                       // b pasa → ahora sí empieza a
  assert.equal(g.table, null); assert.equal(g.turn, 'a');
  assert(g.play('a', ['9c']).ok); assert.equal(g.turn, 'b', 'le toca a b');
  assert(g.play('b', ['Kc']).ok); assert.equal(g.turn, 'a');
}
// El 2 siempre se puede tirar sobre el As, también tras un salto
{
  const g = new Game(['a', 'b', 'c'], { isFirst: false, names: {} });
  g.hands = { a: ['Ao', '5c'], b: ['Ac', '6c'], c: ['2c', '7c'] }; g.turn = 'a'; g.mustInclude = null;
  g.play('a', ['Ao']); g.play('b', ['Ac']);    // salta a c
  assert.equal(g.turn, 'a');
  assert(g.pass('a').ok); assert(g.pass('b').ok);
  assert.equal(g.turn, 'c', 'el saltado responde');
  assert(g.play('c', ['2c']).ok, '2 sobre As tras el salto');
  const h = new Game(['a', 'b', 'c'], { isFirst: false, names: {} });
  h.hands = { a: ['Ao', '5c'], b: ['Kc', '6c'], c: ['2c', '7c'] }; h.turn = 'a'; h.mustInclude = null;
  h.play('a', ['Ao']); h.pass('b');
  assert(h.play('c', ['2c']).ok, '2 sobre As');
}
// 2 de oros cierra y repite quien lo tira
{
  const g = new Game(['a', 'b', 'c'], { isFirst: false, names: {} });
  g.hands = { a: ['Ko', '9c'], b: ['2o', '4c'], c: ['6c', 'Qc'] }; g.turn = 'a'; g.mustInclude = null;
  g.play('a', ['Ko']); g.play('b', ['2o']);
  assert.equal(g.turn, 'b'); assert.equal(g.table, null);
}
// Intercambios con 4 jugadores
{
  const g = new Game(['a', 'b', 'c', 'd'], { isFirst: false, prevRanking: ['a', 'b', 'c', 'd'], names: {} });
  const tot = Object.values(g.hands).reduce((s, h) => s + h.length, 0);
  assert.equal(tot, 52);
  assert.equal(g.exchanges.length, 4);
  const lastGives = g.exchanges.find((x) => x.from === 'd');
  assert.equal(lastGives.cards.length, 2);
  assert(lastGives.cards.every((c) => g.hands.a.includes(c)));
  assert.equal(g.turn, 'd', 'empieza el último');
}
{
  const g = new Game(['a', 'b', 'c'], { isFirst: false, prevRanking: ['c', 'a', 'b'], names: {} });
  assert.equal(g.exchanges.length, 2);
  assert(g.exchanges.every((x) => x.cards.length === 1));
}
console.log('✓ reglas');

// ---- Partidas completas con bots por socket ----
const { server } = require('../server.js');
const { io } = require('socket.io-client');

function bot(name) {
  const s = io('http://localhost:3999', { transports: ['websocket'] });
  const b = { name, s, state: null, errors: [] };
  s.on('state', (st) => {
    b.state = st;
    const g = st.game;
    if (st.phase !== 'playing' || !g || g.turn !== st.me) return;
    setTimeout(() => {
      // Juega la jugada válida más baja posible (o pasa, a veces, aunque pueda).
      const hand = g.hand; const by = {};
      for (const c of hand) (by[R.rankOf(c)] = by[R.rankOf(c)] || []).push(c);
      const need = g.table ? g.table.count : 1 + Math.floor(Math.random() * 2);
      let move = null;
      for (const r of R.RANKS) {
        let cs = by[r]; if (!cs) continue;
        if (g.mustInclude && r === '3') cs = [g.mustInclude, ...cs.filter((c) => c !== g.mustInclude)];
        const n = g.table ? need : Math.min(cs.length, need);
        if (cs.length >= n && R.validatePlay(cs.slice(0, n), g.table, { mustInclude: g.mustInclude }).ok) { move = cs.slice(0, n); break; }
      }
      if (!move && hand.includes('2o') && R.validatePlay(['2o'], g.table, {}).ok && Math.random() < 0.7) move = ['2o'];
      if (move && g.table && Math.random() < 0.1) move = null;
      if (!move && !g.table) move = [hand[0]];
      if (move) s.emit('play', { cards: move }); else s.emit('pass');
    }, 1);
  });
  s.on('errorMsg', (m) => b.errors.push(m));
  return b;
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, ms = 20000) {
  const t0 = Date.now();
  while (!fn()) { if (Date.now() - t0 > ms) throw new Error('timeout'); await wait(10); }
}

(async () => {
  for (const n of [2, 3, 4, 6]) {
    const bots = Array.from({ length: n }, (_, i) => bot('P' + i));
    bots[0].s.emit('create', { name: 'P0', token: 'token-host-' + n });
    await until(() => bots[0].state);
    const code = bots[0].state.code;
    for (let i = 1; i < n; i++) bots[i].s.emit('join', { code, name: 'P' + i, token: `token-${n}-${i}` });
    await until(() => bots[0].state.players.length === n);
    for (let game = 1; game <= 5; game++) {
      bots[0].s.emit('start');
      await until(() => bots[0].state.phase === 'playing' && bots[0].state.gameNumber === game);
      const g0 = bots[0].state.game;
      if (game === 1) assert(g0.exchanges.length === 0);
      else assert.equal(g0.exchanges.length, n >= 4 ? 4 : 2);
      await until(() => bots[0].state.phase === 'ended' && bots[0].state.gameNumber === game);
      const rk = bots[0].state.lastResult.ranking;
      assert.equal(rk.length, n);
    }
    const st = bots[0].state;
    const wins = st.players.reduce((s, p) => s + p.wins, 0);
    const losses = st.players.reduce((s, p) => s + p.losses, 0);
    assert.equal(wins, 5); assert.equal(losses, 5);
    const errs = bots.flatMap((b) => b.errors);
    assert.equal(errs.length, 0, 'errores: ' + errs.join(' | '));
    console.log(`✓ ${n} jugadores: 5 partidas, marcador`, st.players.map((p) => `${p.name} ${p.wins}/${p.losses}`).join(', '));
    bots.forEach((b) => b.s.close());
  }
  // Join con código malo y reconexión
  const a = bot('X'); a.s.emit('join', { code: 'ZZZZ', name: 'X', token: 'token-xx-1' });
  await until(() => a.errors.length);
  console.log('✓ código erróneo:', a.errors[0]);
  a.s.close();
  server.close();
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
