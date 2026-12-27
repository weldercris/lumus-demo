import test from 'node:test';
import assert from 'node:assert/strict';
import { watchIdle } from '../src/lib/recenter.js';

function setup(t, ms = 8000) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const on = {}; const el = new EventTarget(); const page = new EventTarget();
  const count = { away: 0, back: 0 }; const taps = [];
  const idle = watchIdle({ map: { on: (k, f) => { on[k] = f; } }, el, page, ms, onAway: () => count.away++, onBack: () => count.back++, onTap: () => taps.push(1) });
  const send = (target, type, pointerId = 1) => target.dispatchEvent(Object.assign(new Event(type), { pointerId }));
  return { taps, count, idle, el, page, send, move: () => on.movestart({ originalEvent: {} }), own: () => { on.movestart({}); on.moveend({}); }, end: () => on.moveend({}), pass: (n) => t.mock.timers.tick(n) };
}

test('volta uma vez, depois do tempo sem mexer', (t) => {
  const s = setup(t);
  s.move(); s.end(); s.pass(7999); assert.equal(s.count.back, 0);
  s.pass(1); assert.equal(s.count.back, 1);
  s.pass(60000); assert.equal(s.count.back, 1);
});

test('mexer de novo recomeça a contagem', (t) => {
  const s = setup(t);
  s.move(); s.end(); s.pass(6000); s.move(); s.end(); s.pass(6000); assert.equal(s.count.back, 0);
  s.pass(2000); assert.equal(s.count.back, 1);
});

test('com o dedo na tela não volta; conta ao soltar o último', (t) => {
  const s = setup(t);
  s.send(s.el, 'pointerdown', 1); s.send(s.el, 'pointerdown', 2); s.move(); s.end(); s.pass(60000);
  s.send(s.page, 'pointerup', 1); s.pass(60000); assert.equal(s.count.back, 0);
  s.send(s.page, 'pointercancel', 2); s.pass(8000); assert.equal(s.count.back, 1);
});

test('a câmera espera o gesto e retoma se foi só um toque', (t) => {
  const s = setup(t);
  assert.equal(s.idle.busy(), false);
  s.send(s.el, 'pointerdown'); s.pass(5000); assert.equal(s.idle.busy(), true);
  s.send(s.page, 'pointerup'); s.pass(399); assert.equal(s.idle.busy(), true); assert.equal(s.taps.length, 0);
  s.pass(1); assert.equal(s.idle.busy(), false); assert.equal(s.taps.length, 1);
  s.send(s.el, 'wheel'); s.own(); assert.equal(s.count.away, 1); assert.equal(s.idle.busy(), true); s.pass(1000); assert.equal(s.idle.busy(), false); assert.equal(s.taps.length, 1);
});

test('movimento do próprio app não conta como gesto', (t) => {
  const s = setup(t);
  s.own(); s.pass(60000); assert.deepEqual(s.count, { away: 0, back: 0 });
});

test('Centralizar, fechar o mapa e mapa sem volta não disparam depois', (t) => {
  const s = setup(t);
  s.move(); s.idle.reset(); s.pass(60000); s.move(); s.idle.stop(); s.pass(60000); assert.equal(s.count.back, 0);
  t.mock.timers.reset();
  const still = setup(t, 0);
  still.move(); still.end(); still.pass(60000); assert.deepEqual(still.count, { away: 1, back: 0 });
});
