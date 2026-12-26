import test from 'node:test';
import assert from 'node:assert/strict';
import { daysText, nextAt, shortcuts, toIso, whenText } from '../src/lib/schedule.js';
import { today } from '../src/lib/scope.js';

const at = (s) => new Date(s).toISOString();

test('repetição: hoje se ainda não passou, senão no próximo dia escolhido', () => {
  const now = new Date('2026-01-07T10:00:00'); // quarta
  assert.equal(nextAt([3], '10:30', now), at('2026-01-07T10:30:00'));
  assert.equal(nextAt([3], '10:00', now), at('2026-01-14T10:00:00'));
  assert.equal(nextAt([1, 5], '08:00', now), at('2026-01-09T08:00:00'));
  assert.equal(nextAt([], '08:00', now), null);
});
test('texto de quando sai', () => {
  assert.equal(whenText({ send_at: toIso(today(), '23:59') }), 'Hoje, às 23:59');
  assert.equal(whenText({ send_at: toIso(today(1), '08:00') }), 'Amanhã, às 08:00');
  assert.equal(whenText({ send_at: toIso(today(), '07:05'), days: [1, 2, 3, 4, 5] }), 'Dias úteis, às 07:05');
  assert.equal(daysText([0, 6]), 'Dom, Sáb');
});
test('atalho que já passou não aparece', () => {
  const late = new Date(`${today()}T21:00:00`);
  assert.deepEqual(shortcuts(late).map((s) => s[0]), ['Em 1 hora', 'Amanhã, 08:00']);
});
