import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { prepare } from '../src/lib/route.js';
import { KINDS, endOf, isOpen, kindOf, reportsOn } from '../src/lib/reportMath.js';

const M = 1 / 111320; // um metro em graus, na linha do equador
const routeOf = (points) => prepare({ geometry: { coordinates: points.map(([x, y]) => [x * M, y * M]) }, distance: 0, duration: 0, legs: [{ steps: [] }] });
const route = routeOf([[0, 0], [500, 0], [1000, 0], [1000, 800]]);
const report = (id, x, y, more) => ({ id, kind: 'buraco', note: null, lng: x * M, lat: y * M, resolved_at: null, expires_at: null, ...more });
const seen = (r, list) => reportsOn(r, list).map((x) => [x.id, Math.round(x.at)]);

test('marca perto do caminho avisa, em ordem; longe, não', () => {
  assert.deepEqual(seen(route, [report('b', 1020, 300), report('a', 400, 24), report('c', 600, 30)]), [['a', 400], ['b', 1300]]);
});
test('no encontro de dois trechos, avisa uma vez só', () => {
  assert.deepEqual(seen(route, [report('a', 505, 5), report('b', 995, 5)]), [['a', 505], ['b', 1005]]);
});
test('caminho que passa duas vezes avisa nas duas', () => {
  assert.deepEqual(seen(routeOf([[0, 0], [500, 0], [500, 10], [0, 10]]), [report('a', 100, 5)]), [['a', 100], ['a', 910]]);
});
test('resolvido ou vencido não avisa; duas marcas juntas são dois avisos', () => {
  const past = new Date(Date.now() - 1000).toISOString();
  assert.deepEqual(seen(route, [report('a', 100, 0, { resolved_at: past }), report('b', 200, 0, { expires_at: past }), report('c', 300, 0), report('d', 301, 0)]), [['c', 300], ['d', 301]]);
  assert.deepEqual(reportsOn(route, []), []);
});
test('leva o tipo e a observação', () => {
  const [{ kind, note }] = reportsOn(route, [report('a', 100, 0, { kind: 'obra', note: 'meia pista' })]);
  assert.deepEqual([kind, note], ['obra', 'meia pista']);
});
test('acidente, radar e alagamento somem sozinhos; os demais, não', () => {
  const seen_at = '2031-01-01T10:00:00.000Z';
  assert.deepEqual(Object.fromEntries(KINDS.map((k) => [k.id, endOf({ kind: k.id, seen_at })]).filter(([, end]) => end)), { alagamento: '2031-01-02T10:00:00.000Z', acidente: '2031-01-01T13:00:00.000Z', radar: '2031-01-01T14:00:00.000Z' });
  assert.equal(isOpen({ expires_at: '2031-01-01T13:00:00Z' }, Date.parse(seen_at)), true);
  assert.equal(kindOf('novo').id, 'outro');
});
test('os tipos e os prazos da tela são os do banco', () => {
  const sql = readFileSync(new URL('../supabase/migrations/041_road_reports.sql', import.meta.url), 'utf8');
  assert.deepEqual(sql.match(/kind in \((.*?)\)/)[1].match(/\w+/g), KINDS.map((k) => k.id));
  for (const k of KINDS) assert.equal(sql.includes(`when '${k.id}' then interval '${k.hours === 24 ? '1 day' : `${k.hours} hours`}'`), Boolean(k.hours), k.id);
});
