// Dados inventados. Nunca colocar aqui nomes ou valores de verdade
import test from 'node:test';
import assert from 'node:assert/strict';
import { byCategory, byDate, colorOf, COLORS, filterItems, freeColor, monthCategories, moveEffect, NO_CATEGORY, signed, walletsTotal } from '../src/lib/finance.js';

const cats = [{ id: 'a', title: 'Casa', color: '#257de0' }, { id: 'b', title: 'Mercado', color: null }];
const debt = (o) => ({ title: 'x', amount: '10.00', due: '2027-01', status: 'Em aberto', category_id: null, ...o });

test('saldo pode ser negativo, e conta fora do total não soma', () => {
  assert.deepEqual(['-20.50', '0.00', '-0.05', '12.3'].map(signed), [-2050, 0, -5, 1230]);
  assert.equal(walletsTotal([{ balance: '100.10', in_total: true }, { balance: '-20.05', in_total: true }, { balance: '999.00', in_total: false }]), 8005);
});
test('transferência só muda o saldo quando se olha uma conta', () => {
  const m = { from_id: 'a', to_id: 'b', amount: '5.00' };
  assert.deepEqual([moveEffect(m, 'a'), moveEffect(m, 'b'), moveEffect(m)], [-500, 500, 0]);
  assert.deepEqual([moveEffect({ from_id: 'a', to_id: null, amount: '5.00' }), moveEffect({ from_id: null, to_id: 'a', amount: '5.00' })], [-500, 500]);
});
test('extrato separado por dia, sem mudar a ordem', () => {
  assert.deepEqual(byDate([{ id: 1, date: '2027-01-02' }, { id: 2, date: '2027-01-02' }, { id: 3, date: '2027-01-01' }]).map((d) => [d.date, d.list.map((m) => m.id)]), [['2027-01-02', [1, 2]], ['2027-01-01', [3]]]);
});
test('por categoria: maior primeiro, sem categoria no fim, e nada se perde', () => {
  const list = [debt({ category_id: 'a' }), debt({ category_id: 'b', amount: '30.00', status: 'Pago' }), debt({ amount: '50.00' }), debt({ category_id: 'apagada', amount: '1.00' }), debt({ category_id: 'a', amount: null })];
  assert.deepEqual(byCategory(list, cats).map((g) => [g.kind, g.total, g.open]), [['Mercado', 3000, 0], ['Casa', 1000, 1000], [NO_CATEGORY, 5100, 5100]]);
  assert.deepEqual(byCategory(list, cats, 'open').map((g) => g.kind), ['Casa', NO_CATEGORY]);
});
test('muitas categorias: as menores viram uma fatia só', () => {
  const many = Array.from({ length: 10 }, (_, i) => ({ id: `c${i}`, title: `C${i}`, color: COLORS[i] }));
  const groups = byCategory(many.map((c, i) => debt({ category_id: c.id, amount: `${i + 1}.00` })), many);
  assert.deepEqual([groups.length, groups.at(-1).kind, groups.at(-1).total], [8, 'Outras 3', 600]);
  assert.equal(groups.reduce((t, g) => t + g.total, 0), 5500);
});
test('cor: a escolhida, ou uma pela posição; a nova não repete', () => {
  assert.equal(colorOf(cats, cats[1]), COLORS[1]);
  assert.equal(freeColor(cats), COLORS[2]);
});
test('gráfico do mês só aparece quando algo tem categoria', () => {
  const data = { debts: [debt({ category_id: 'a' }), debt({ due: '2027-02' })], incomes: [{ amount: '5.00', month: '2027-01', category_id: null }], categories: cats };
  assert.deepEqual([monthCategories(data, '2027-01').debts.length, monthCategories(data, '2027-01').incomes.length, monthCategories(data, '2027-02').debts.length], [1, 0, 0]);
});
test('filtro por categoria', () => {
  const data = { debts: [debt({ category_id: 'a' }), debt()], incomes: [{ title: 'y', amount: '1.00', month: '2027-01', category_id: 'a' }] };
  assert.equal(filterItems(data, { categoria: 'a' }, '2027-01-01').length, 2);
  assert.equal(filterItems(data, { categoria: 'nenhuma' }, '2027-01-01').length, 1);
});
