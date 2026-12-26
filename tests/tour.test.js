import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { STEPS, tourFor } from '../src/lib/tour.js';

const user = { id: 'a', name: 'Ana' }, partner = { id: 'b', name: 'Leo' };
const pin = { licensed: true, admin: false, can_invite: false };
const get = (session) => Object.fromEntries(tourFor(session).map((s) => [s.id, s]));

test('admin vê tudo, com Usuários', () => {
  const all = get({ user, partner, pin: { ...pin, admin: true } });
  assert.equal(Object.keys(all).length, STEPS.length);
  assert.ok(Object.values(all).every((s) => s.status === 'ok'));
});
test('quem não é admin não vê a tela de administração', () => {
  const all = get({ user, partner, pin });
  assert.equal(all.usuarios, undefined);
  assert.ok(Object.values(all).every((s) => s.status === 'ok'));
});
test('sozinho: o que depende da dupla vem com o motivo', () => {
  const all = get({ user, pin });
  assert.deepEqual([all.mensagens.status, all.automacoes.status, all.agenda.status, all.dupla.status, all.hoje.status], ['off', 'off', 'part', 'part', 'ok']);
  assert.match(all.dupla.points[0].why, /vaga/);
  assert.equal(get({ user, pin: { ...pin, can_invite: true } }).dupla.status, 'ok');
  assert.equal(get({ user, guests: [{ id: 'g' }], pin }).mensagens.status, 'ok');
});
test('convidado vê tudo, e só conversa e ajustes estão liberados', () => {
  const all = get({ user: { id: 'g', guest_of: 'b' }, partner, pin });
  assert.deepEqual(Object.values(all).filter((s) => s.status !== 'off').map((s) => [s.id, s.status]), [['mensagens', 'part'], ['ajustes', 'part']]);
  assert.equal(tourFor({ user: { id: 'g', guest_of: 'b' }, partner, pin })[0].id, 'mensagens');
  assert.match(all.agenda.why, /convidada e só conversa com Leo/);
  assert.equal(all.usuarios, undefined);
});
test('licença inativa vira só consulta', () => {
  const all = get({ user, partner, pin: { ...pin, licensed: false } });
  assert.deepEqual([all.agenda.status, all.avisos.status], ['read', 'ok']);
});
test('toda tela do app está no tour', () => {
  const app = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
  const skip = ['/tour', '/resumo', '/area/:id', '/area/financas/*', '/oauth/consent']; // dentro de outras partes
  const routes = [...app.matchAll(/<Route path="([^"]+)" element=\{(?!<Navigate|<To)/g)].map((m) => m[1]).filter((p) => !skip.includes(p) && p !== '/casa');
  const known = STEPS.map((s) => s.to.split('#')[0]);
  assert.deepEqual(routes.filter((r) => !known.includes(r)), []);
});
