import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { prepare } from '../src/lib/route.js';
import { cellOf, cellsAhead, loadCells, nodesOf, onRoute, stopWatcher } from '../src/lib/signals.js';

const M = 1 / 111320; // um metro em graus, na linha do equador
const line = (pts) => prepare({ geometry: { coordinates: pts.map(([x, y]) => [x * M, y * M]) }, distance: 0, duration: 0, legs: [{ steps: [] }] });
const node = (id, x, y) => [id, x * M, y * M];

test('só os semáforos em cima do caminho, um por cruzamento e em ordem', () => {
  const route = line([[0, 0], [500, 0], [500, 400]]);
  const found = onRoute(route, [node(3, 500, 200), node(2, 225, 1), node(1, 200, 0), node(9, 210, 12), node(8, 0, 300)]);
  assert.deepEqual(found.map((s) => [s.id, Math.round(s.at)]), [[1, 200], [3, 700]]);
});
test('quem passa duas vezes pelo mesmo semáforo encontra os dois', () => {
  assert.deepEqual(onRoute(line([[0, 0], [300, 0], [300, 200], [100, 200], [100, -100]]), [node(1, 100, 0)]).map((s) => Math.round(s.at)), [100, 900]);
});
test('regiões do caminho, sem pular nenhuma e só até 15 km', () => {
  const far = line([[0, 100], [90000, 100]]);
  const cells = cellsAhead(prepare({ geometry: { coordinates: [[0.45, 0.01], [0.55, 0.01]] }, distance: 0, duration: 0, legs: [{ steps: [] }] }));
  assert.deepEqual(cells, ['0_0', '0_1']);
  assert.ok(cellsAhead(far).length <= 1);
});
test('lista por região: lê uma vez, tenta de novo o que falhou e não pede região sem semáforo', async () => {
  const real = globalThis.fetch; const asked = []; let down = true;
  globalThis.fetch = async (url) => {
    asked.push(url);
    if (url.endsWith('indice.json')) return Response.json({ regioes: ['0_0'] });
    return down ? new Response('', { status: 503 }) : Response.json([7, 1234567, -2345678]);
  };
  try {
    assert.equal(await loadCells(['0_0']), false);
    down = false;
    assert.equal(await loadCells(['0_0', '9_9']), true);
    assert.deepEqual(nodesOf(['0_0', '9_9']), [[7, 12.34567, -23.45678]]);
    assert.equal(await loadCells(['0_0', '9_9']), false);
    assert.deepEqual(asked, ['/sinais/indice.json', '/sinais/0_0.json', '/sinais/0_0.json']);
  } finally { globalThis.fetch = real; }
});
test('lista do Brasil: índice bate com os arquivos, e cada ponto está na região certa', () => {
  const read = (f) => JSON.parse(readFileSync(`public/sinais/${f}`, 'utf8'));
  const { regioes, total } = read('indice.json'); let sum = 0;
  assert.deepEqual(readdirSync('public/sinais').filter((f) => f !== 'indice.json').map((f) => f.slice(0, -5)).sort(), regioes);
  for (const c of regioes) {
    const list = read(`${c}.json`); assert.equal(list.length % 3, 0); sum += list.length / 3;
    const [y, x] = c.split('_').map((n) => n / 2);
    for (let i = 0; i < list.length; i += 3) assert.ok(list[i] > 0 && list[i + 1] / 1e5 >= x - 1e-5 && list[i + 1] / 1e5 <= x + 0.50001 && list[i + 2] / 1e5 >= y - 1e-5 && list[i + 2] / 1e5 <= y + 0.50001, c);
  }
  assert.equal(sum, total);
  // Capitais das cinco partes do país
  for (const p of [[-46.65, -23.55], [-38.5, -12.97], [-51.2, -30.03], [-47.9, -15.8], [-60.02, -3.1]]) assert.ok(regioes.includes(cellOf(p)), String(p));
});

const signals = [{ id: 7, at: 500 }, { id: 8, at: 700 }];
const drive = (steps, list = signals) => { const w = stopWatcher(); return steps.map(([time, along, speed]) => w.feed({ time: time * 1000, along, speed, heading: 359.7 }, list)).filter(Boolean); };
const secs = (r) => [r.signal_id, Date.parse(r.stopped_at) / 1000, Date.parse(r.left_at) / 1000, r.gap];

test('parada no semáforo: da hora em que parou à hora em que andou', () => {
  const [one, ...rest] = drive([[0, 400, 10], [10, 490, 0.3], [30, 491, 0], [35, 493, 4], [40, 520, 9]]);
  assert.deepEqual(secs(one), [7, 10, 35, 9]); assert.equal(one.heading, 0); assert.equal(rest.length, 0);
});
test('andar na fila e parar de novo é a mesma espera', () => {
  assert.deepEqual(drive([[0, 430, 0], [10, 440, 3], [14, 485, 0], [30, 490, 5], [34, 530, 9]]).map(secs), [[7, 0, 30, 15]]);
});
test('dois semáforos seguidos ficam separados', () => {
  assert.deepEqual(drive([[0, 495, 0], [20, 498, 5], [25, 600, 9], [30, 695, 0], [50, 699, 5], [55, 730, 9]]).map(secs), [[7, 0, 20, 5], [8, 30, 50, 5]]);
});
test('passar direto, parar longe, estacionar ou parada curta não contam', () => {
  assert.equal(drive([[0, 400, 10], [5, 480, 10], [10, 560, 10]]).length, 0);
  assert.equal(drive([[0, 300, 0], [40, 310, 9], [60, 560, 9]]).length, 0);
  assert.equal(drive([[0, 495, 0], [600, 495, 0]]).length, 0);
  assert.equal(drive([[0, 495, 0], [3, 499, 5], [6, 530, 9]]).length, 0);
});
test('sem velocidade no GPS, usa a distância entre as leituras; com o caminho trocado, descarta', () => {
  assert.deepEqual(drive([[0, 480, null], [1, 490, null], [2, 490.5, null], [20, 491, null], [21, 497, null], [24, 530, null]]).map(secs), [[7, 2, 21, 9]]);
  const w = stopWatcher(); w.feed({ time: 0, along: 495, speed: 0, heading: 0 }, signals);
  assert.equal(w.feed({ time: 20000, along: 60, speed: 9, heading: 0 }, [{ id: 9, at: 50 }]), null);
});
