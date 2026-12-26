import test from 'node:test';
import assert from 'node:assert/strict';
import { clockText, forMe, lapsOf, leftOf, untilText, watchText, watchTotal } from '../src/lib/clockMath.js';

const now = Date.parse('2026-12-26T12:00:00Z');
const at = (s) => new Date(now + s * 1000).toISOString();

test('tempo em horas, minutos e segundos', () => {
  assert.equal(clockText(309), '05:09');
  assert.equal(clockText(3661), '1:01:01');
  assert.equal(clockText(-3), '00:00');
  assert.equal(watchText(65430), '01:05,43');
});
test('quanto falta para tocar', () => {
  assert.equal(untilText(at(30), now), 'em 1 min');
  assert.equal(untilText(at(26400), now), 'em 7 h e 20 min');
  assert.equal(untilText(at(3600), now), 'em 1 h');
  assert.equal(untilText(at(90000), now), 'em 1 dia e 1 h');
});
test('temporizador andando, pausado e parado', () => {
  assert.equal(leftOf({ ends_at: at(90), seconds: 300 }, now), 90);
  assert.equal(leftOf({ ends_at: at(-5), seconds: 300 }, now), 0);
  assert.equal(leftOf({ ends_at: null, left_s: 40, seconds: 300 }, now), 40);
  assert.equal(leftOf({ ends_at: null, left_s: null, seconds: 300 }, now), 300);
});
test('cronômetro soma o que já tinha e separa as voltas', () => {
  assert.equal(watchTotal({ before: 5000, since: now - 2000 }, now), 7000);
  assert.equal(watchTotal({ before: 5000, since: null }, now), 5000);
  assert.deepEqual(lapsOf([1000, 2500]).map((l) => l.time), [1000, 1500]);
});
test('para quem toca', () => {
  const both = { owner_id: 'a', other_id: 'b', for_me: true }, other = { ...both, for_me: false };
  assert.deepEqual([forMe(both, 'a'), forMe(both, 'b'), forMe(other, 'a'), forMe(other, 'b'), forMe({ ...both, other_off: true }, 'b'), forMe(both, 'c')], [true, true, false, true, false, false]);
});
