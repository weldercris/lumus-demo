import test from 'node:test';
import assert from 'node:assert/strict';
import { bearingOf, pointAt, prepare } from '../src/lib/route.js';

const M = 1 / 111320; // um metro em graus, na linha do equador
const route = prepare({ geometry: { coordinates: [[0, 0], [100, 0], [100, 50]].map(([x, y]) => [x * M, y * M]) }, distance: 150, duration: 15, legs: [{ steps: [] }] });
const at = (along) => { const p = pointAt(route, along); return [p.lng / M, p.lat / M, p.index, p.bearing].map(Math.round); };

test('anda por cima do caminho e vira na esquina', () => {
  assert.deepEqual(at(40), [40, 0, 1, 90]);
  assert.deepEqual(at(120), [100, 20, 2, 0]);
});

test('não passa do começo nem do fim', () => {
  assert.deepEqual(at(-5), [0, 0, 1, 90]);
  assert.deepEqual(at(0), [0, 0, 1, 90]);
  assert.deepEqual(at(150), [100, 50, 2, 0]);
  assert.deepEqual(at(900), [100, 50, 2, 0]);
});

test('direção de um ponto a outro', () => {
  const o = { lat: 0, lng: 0 };
  assert.deepEqual([[0, 1], [1, 0], [0, -1], [-1, 0]].map(([lng, lat]) => Math.round(bearingOf(o, { lat, lng }))), [0, 90, 180, 270]);
});
