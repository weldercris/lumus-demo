// Dados inventados. Nunca colocar aqui nomes ou valores da planilha real
import test from 'node:test';
import assert from 'node:assert/strict';
import { addMonths, APART, filterItems, itemsTotal, LATE, overdue, SERASA, series, shiftDate } from '../src/lib/finance.js';

const d = (more = {}) => ({ title: 'x', amount: '10.00', due: '2027-01', due_date: null, period: null, status: 'Em aberto', kind: null, installment: null, installments: null, ...more });
const i = (more = {}) => ({ title: 'y', amount: '50.00', month: '2027-01', period: null, kind: 'Dinheiro', ...more });

test('andar meses e datas', () => {
  assert.equal(addMonths('2026-12', 1), '2027-01');
  assert.equal(addMonths('2027-01', -1), '2026-12');
  assert.equal(addMonths('2027-01', 25), '2029-02');
  assert.equal(shiftDate('2027-01-31', 1), '2027-02-28');
  assert.equal(shiftDate('2027-01-31', 2), '2027-03-31');
  assert.equal(shiftDate(null, 2), null);
});

test('parcela avança até o total, e as cópias nascem em aberto', () => {
  const list = series(d({ installment: 10, installments: 12, due_date: '2027-01-31', status: 'Pago' }), 50);
  assert.deepEqual(list.map((x) => [x.due, x.due_date, x.installment, x.status]), [['2027-01', '2027-01-31', 10, 'Pago'], ['2027-02', '2027-02-28', 11, 'Em aberto'], ['2027-03', '2027-03-31', 12, 'Em aberto']]);
});

test('conta fixa e receita repetem; sem mês não repete', () => {
  assert.deepEqual(series(d(), 2).map((x) => [x.due, x.installment]), [['2027-01', null], ['2027-02', null], ['2027-03', null]]);
  assert.deepEqual(series(i(), 1), [i(), i({ month: '2027-02' })]);
  assert.equal(series(d({ due: SERASA }), 3).length, 1);
  assert.equal(series(d({ due: null }), 3).length, 1);
});

test('vencida: pela data, pelo mês que passou ou marcada como atrasada', () => {
  const today = '2027-01-10';
  assert.ok(overdue(d({ due_date: '2027-01-09' }), today));
  assert.ok(!overdue(d({ due_date: '2027-01-10' }), today));
  assert.ok(!overdue(d({ due_date: '2027-01-09', status: 'Pago' }), today));
  assert.ok(overdue(d({ due: '2026-12' }), today));
  assert.ok(!overdue(d(), today));
  assert.ok(overdue(d({ due: LATE }), today));
  assert.ok(!overdue(d({ due: null }), today));
});

test('filtros da lista', () => {
  const data = { debts: [d({ due: '2027-02' }), d({ title: 'b', status: 'Pago', kind: 'Parcela', due_date: '2027-01-12' }), d({ title: 'a', status: 'Negociando', due_date: '2027-01-12' }), d({ due: SERASA })], incomes: [i()] };
  const run = (f) => filterItems(data, f, '2027-01-10');
  assert.deepEqual(run({}).map((x) => x.row.due || x.row.month), [SERASA, '2027-01', '2027-01', '2027-01', '2027-02']);
  assert.equal(run({})[1].table, 'incomes');
  assert.equal(run({ ver: 'dividas' }).length, 4);
  assert.equal(run({ ver: 'receitas' }).length, 1);
  assert.equal(run({ mes: APART }).length, 1);
  assert.equal(run({ mes: '2027-01' }).length, 3);
  assert.deepEqual(run({ situacao: 'aberto', mes: '2027-01' }).map((x) => x.row.title), ['a']);
  assert.equal(run({ situacao: 'Pago' }).length, 1);
  assert.equal(run({ tipo: 'nenhum' }).length, 3);
  assert.equal(run({ venc: 'semana' }).length, 1);
  assert.equal(run({ venc: 'sem' }).length, 2);
  assert.deepEqual(itemsTotal(run({})), { debts: 4000, open: 3000, incomes: 5000 });
});
