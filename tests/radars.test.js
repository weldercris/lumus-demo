import test from 'node:test';
import assert from 'node:assert/strict';
import { prepare } from '../src/lib/route.js';
import { radarsOn, warnFrom } from '../src/lib/radars.js';

const M = 1 / 111320; // um metro em graus, na linha do equador
const route = prepare({ geometry: { coordinates: [[0, 0], [1000, 0], [1000, 800]].map(([x, y]) => [x * M, y * M]) }, distance: 0, duration: 0, legs: [{ steps: [] }] });
const radar = (id, x, y, limit = 0, way = -1) => [id, x * M, y * M, limit, way];
const seen = (list) => radarsOn(route, list).map((r) => [r.id, Math.round(r.at), r.limit]);

test('radar no poste ao lado da rua conta; longe dela, não', () => {
  assert.deepEqual(seen([radar(2, 1015, 300, 60), radar(1, 400, 12, 50), radar(3, 600, 40)]), [[1, 400, 50], [2, 1300, 60]]);
});
test('um por faixa vira um só, com o limite que o mapa souber', () => {
  assert.deepEqual(seen([radar(1, 400, 3), radar(2, 410, 9, 70)]), [[1, 400, 70]]);
});
test('radar da rua que cruza fica de fora; o sentido vale para os dois lados', () => {
  assert.deepEqual(seen([radar(1, 300, 10, 50, 0), radar(2, 500, 10, 50, 90), radar(3, 700, 10, 50, 270)]).map((r) => r[0]), [2, 3]);
});
test('na estrada avisa mais cedo; sem velocidade, vale a distância comum', () => {
  assert.deepEqual([warnFrom(30), warnFrom(12), warnFrom(null), warnFrom(undefined)], [800, 500, 500, 500]);
});
