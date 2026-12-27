import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { GUIDE, guideFor } from '../src/lib/guide.js';
import { STEPS } from '../src/lib/tour.js';

const user = { id: 'a', name: 'Ana' }, partner = { id: 'b', name: 'Leo' };
const pin = { licensed: true, admin: false, can_invite: false };
const areas = { financas: { id: 'financas' }, casa: { id: 'casa' } };
const keys = (session, only) => guideFor({ areas, pin, user, ...session }, only).map((s) => s.key);

test('toda parte do tour tem paradas, e só elas', () => assert.deepEqual(Object.keys(GUIDE).sort(), STEPS.map((s) => s.id).sort()));
test('todo destaque existe em alguma tela', () => {
  const root = new URL('../src/', import.meta.url);
  const code = ['pages/', 'components/'].flatMap((d) => readdirSync(new URL(d, root)).filter((f) => f.endsWith('.jsx') && f !== 'Guide.jsx').map((f) => readFileSync(new URL(d + f, root), 'utf8'))).join('\n');
  const made = { ajustes: (id) => code.includes(`fold('${id}')`), aba: (id) => code.includes(`['${id}',`), fin: (id) => code.includes(`/${id}\`, '`) }; // nomes montados na tela
  const exists = (name) => { const [, kind, id] = name.match(/^([^-]+)-(.+)$/) || []; return code.includes(`data-guide="${name}"`) || Boolean(made[kind]?.(id)); };
  const names = Object.values(GUIDE).flat().flatMap((s) => [s.at, s.press]).filter(Boolean);
  assert.deepEqual(names.filter((n) => !exists(n)), []);
  assert.deepEqual(Object.values(GUIDE).flat().filter((s) => s.open && !code.includes(`fold('${s.open}')`)), []);
});
test('cada tela começa pelo caminho até ela, uma vez só', () => {
  const list = keys({ partner });
  assert.deepEqual([list[0], list[1], list.at(-1)], ['inicio', 'hoje:ir', 'fim']);
  assert.equal(new Set(list).size, list.length);
  assert.deepEqual(['ia:ir', 'dupla:ir', 'ajustes:ir'].filter((k) => list.includes(k)), ['ia:ir']); // as três moram em Ajustes
  assert.ok(!list.some((k) => k.startsWith('usuarios')));
  assert.ok(keys({ partner, pin: { ...pin, admin: true } }).includes('usuarios:convidar-pessoa'));
});
test('sozinho: sem o que depende da dupla, com o motivo no fim', () => {
  const list = guideFor({ user, pin, areas });
  assert.ok(!list.some((s) => ['mensagens', 'automacoes'].includes(s.part?.id) || s.at === 'trajeto' || s.at === 'dupla-convidar'));
  assert.deepEqual(list.at(-1).locked, ['Mensagens', 'Automações']);
  assert.ok(keys({ pin: { ...pin, can_invite: true } }).includes('dupla:dupla-convidar'));
});
test('convidado passa só pela conversa e pelos ajustes', () => {
  const list = guideFor({ user: { id: 'g', name: 'Teste', guest_of: 'b' }, partner, pin, areas: {} });
  assert.deepEqual([...new Set(list.filter((s) => s.part).map((s) => s.part.id))], ['mensagens', 'ajustes']);
  assert.ok(!list.some((s) => ['chat-apagar', 'ajustes-voce'].includes(s.at)));
  assert.match(list.at(-1).why.join(), /convidada/);
});
test('sem áreas, não tenta abrir uma', () => {
  const list = keys({ areas: {} });
  assert.ok(list.includes('areas:nova-area') && !list.includes('areas:novo-registro') && !list.some((k) => k.startsWith('financas')));
});
test('uma parte só tem o caminho, as paradas e o fim', () => {
  assert.deepEqual(keys({ partner }, 'agenda'), ['agenda:ir', 'agenda:mes', 'agenda:novo-evento', 'fim']);
  assert.equal(keys({ partner }, 'ajustes')[0], 'ajustes:ir');
});
