import test from 'node:test';
import assert from 'node:assert/strict';
import { generalSummary, itemTotal, listSummary, monthLines, monthSummary, quantityText, readQuantity, running, slices } from '../src/lib/finance.js';

const debt = (o) => ({ title: 'x', amount: '10.00', due: '2027-01', status: 'Em aberto', ...o });
const data = { debts: [debt({ kind: 'Parcela' }), debt({ amount: '30.00', due: '2027-03', status: 'Pago' }), debt({ period: 'Fim do mês', amount: '5.50' }), debt({ due: 'Atrasada', amount: '4.50' })],
  incomes: [{ title: 'r', amount: '20.00', month: '2027-01', period: 'Até o 5º dia útil', kind: 'Dinheiro' }, { title: 'vale', amount: '99.00', month: '2027-01', kind: 'Alimentação' }] };

test('linhas por mês: não pula mês vazio e o vale fica fora', () => {
  assert.deepEqual(monthLines(generalSummary(data, '2027-01')), [{ label: 'Jan/27', income: 2000, debts: 1550 }, { label: 'Fev/27', income: 0, debts: 0 }, { label: 'Mar/27', income: 0, debts: 3000 }]);
  assert.deepEqual(monthLines({ months: [] }), []);
});
test('linhas do mês somam a cada momento e terminam no total', () => {
  const s = monthSummary(data, '2027-01');
  assert.deepEqual(running(s.need).map((r) => [r.income, r.debts]), [[2000, 0], [2000, 1000], [2000, 1550]]);
  assert.equal(running(s.need).at(-1).debts, s.debts);
});
test('pizza: só o que falta pagar, e as partes fecham 100%', () => {
  const list = slices(generalSummary(data, '2027-01').kinds, 'open');
  assert.deepEqual(list.map((x) => [x.label, x.value]), [['Parcela', 1000], ['Sem tipo', 1000]]);
  assert.equal(list.reduce((t, x) => t + x.part, 0), 1);
  assert.deepEqual(slices([{ kind: 'a', open: 0 }], 'open'), []);
});
test('lista de compras: soma como o banco', () => {
  const items = [{ quantity: '2.000', price: '10.05', done: true }, { quantity: '0.333', price: '59.90', done: false }, { quantity: '1.000', price: null, done: false }];
  assert.deepEqual(items.map(itemTotal), [2010, 1995, null]);
  assert.deepEqual(listSummary(items), { count: 3, done: 1, total: 4005, got: 2010, blank: 1 });
  assert.equal(itemTotal({ quantity: '0.5', price: '0.01' }), 1); // meio centavo sobe
  assert.equal(quantityText('0.500'), '0,5');
  assert.deepEqual(['', '2', '0,5'].map(readQuantity), ['1', '2', '0.5']);
  for (const bad of ['0', '-1', 'dois', '1,2345']) assert.throws(() => readQuantity(bad));
});
