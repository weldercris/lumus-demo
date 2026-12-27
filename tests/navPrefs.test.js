import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const store = new Map(); let blocked = false; let warned = 0;
const guard = (fn) => (...a) => { if (blocked) throw new Error('bloqueado'); return fn(...a); };
globalThis.localStorage = { getItem: guard((k) => store.get(k) ?? null), setItem: guard((k, v) => store.set(k, String(v))) };
globalThis.window = new EventTarget();
window.addEventListener('lumus-rota-mudou', () => { warned += 1; });
const { PUCKS, fixedVehicle, puckId, setFixedVehicle, setLastVehicle, setPuck, startVehicle } = await import('../src/lib/navPrefs.js');
const read = (f) => readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8');

test('sem escolha: pergunta em cada rota, começa de carro e mostra a seta', () => {
  assert.equal(fixedVehicle(), null); assert.equal(startVehicle(), 'carro'); assert.equal(puckId(), 'seta');
});
test('o fixo vale mais que o último usado, e tirar o fixo devolve o último', () => {
  setLastVehicle('ape'); assert.equal(startVehicle(), 'ape');
  setFixedVehicle('moto'); assert.equal(fixedVehicle(), 'moto'); assert.equal(startVehicle(), 'moto');
  setFixedVehicle(null); assert.equal(fixedVehicle(), null); assert.equal(startVehicle(), 'ape');
});
test('valor desconhecido guardado no aparelho não quebra a rota', () => {
  store.set('lumus-veiculo-fixo', 'patinete'); store.set('lumus-veiculo', 'x'); store.set('lumus-figura', 'x');
  assert.equal(fixedVehicle(), null); assert.equal(startVehicle(), 'carro'); assert.equal(puckId(), 'seta');
});
test('cada mudança avisa a tela', () => {
  const before = warned; setPuck('noel'); setFixedVehicle('carro');
  assert.equal(warned, before + 2); assert.equal(puckId(), 'noel');
});
test('sem poder guardar no navegador, a escolha vale até fechar', () => {
  blocked = true; setPuck('raio'); setFixedVehicle('onibus');
  assert.equal(puckId(), 'raio'); assert.equal(startVehicle(), 'onibus');
  blocked = false;
});
test('os veículos daqui são os mesmos de location.js', () => {
  const list = read('lib/location.js').match(/VEHICLES = (\[\[.*\]\]);/)[1];
  for (const k of [...list.matchAll(/\['(\w+)'/g)].map((m) => m[1])) { setFixedVehicle(k); assert.equal(fixedVehicle(), k); }
});
test('toda figura tem nome, id único e desenho', () => {
  const art = read('components/Puck.jsx');
  assert.ok(PUCKS.length >= 12); assert.equal(new Set(PUCKS.map((p) => p.id)).size, PUCKS.length); assert.equal(PUCKS[0].id, 'seta');
  for (const p of PUCKS) { assert.ok(p.name); assert.equal(typeof p.upright, 'boolean'); if (p.id !== 'seta') assert.match(art, new RegExp(`^ {2}${p.id}: <>`, 'm')); }
});
