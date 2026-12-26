// Dados inventados. Nunca colocar aqui nomes ou valores da planilha real
import test from 'node:test';
import assert from 'node:assert/strict';
import { byKind, cents, decimal, END, fifthBusinessDay, FIFTH, generalNeed, generalSummary, holidays, monthSummary, nextMonth, SERASA, START } from '../src/lib/finance.js';

const d = (amount, due, more = {}) => ({ title: 'x', amount, due, period: null, status: 'Em aberto', kind: null, ...more });
const r = (amount, month, more = {}) => ({ title: 'y', amount, month, period: START, kind: 'Dinheiro', ...more });
const JAN = '2027-01';

test('centavos exatos, e vazio não é zero', () => {
  assert.equal(cents('0.29') + cents('0.57'), 86);
  assert.equal(cents(1.1), 110);
  assert.equal(cents('19.99'), 1999);
  assert.equal(cents(null), null);
  assert.equal(cents('0.00'), 0);
  assert.equal(decimal(5), '0.05');
  assert.throws(() => cents('1.234'));
});

test('5º dia útil', () => {
  assert.equal(fifthBusinessDay(JAN), 7);
  assert.equal(fifthBusinessDay('2027-12'), 6);
  assert.equal(fifthBusinessDay('2027-05'), 7); // 1º de maio é feriado, dia 2 é domingo
  assert.equal(fifthBusinessDay('2026-04'), 7); // Sexta-feira Santa em 3/4 e domingo em 5/4
  assert.ok(holidays(2027).includes('03-26'));
  assert.equal(nextMonth('2026-12'), JAN);
});

test('sem valor é contado, nas dívidas e nas receitas, e não muda a soma', () => {
  const s = monthSummary({ debts: [d(null, JAN), d('10.00', JAN)], incomes: [r(null, JAN)] }, JAN);
  assert.equal(s.blank, 2);
  assert.equal(s.debts, 1000);
});

test('período vazio conta no resto do início do mês', () => {
  const s = monthSummary({ debts: [d('10.00', JAN), d('5.00', JAN, { period: END })], incomes: [] }, JAN);
  assert.deepEqual(s.need.rows.map((x) => x.leaves), [0, 1000, 500]);
  assert.equal(s.start, -1000);
  assert.equal(s.end, -500);
});

test('dívida paga pesa na sobra do mês, mas não em falta pagar nem em preciso', () => {
  const s = monthSummary({ debts: [d('100.00', JAN, { status: 'Pago' }), d('30.00', JAN, { status: 'Negociando' })], incomes: [r('50.00', JAN)] }, JAN);
  assert.equal(s.balance, -8000);
  assert.equal(s.open, 3000);
  assert.equal(s.need.total.needed, 3000); // faltam 80, mas só 30 estão em aberto
});

test('vale-alimentação fica separado; comida em dinheiro é dívida comum', () => {
  const s = monthSummary({ debts: [d('40.00', JAN, { kind: 'Alimentação em dinheiro' })], incomes: [r('500.00', JAN, { kind: 'Alimentação' })] }, JAN);
  assert.deepEqual([s.income, s.food, s.balance, s.need.total.needed], [0, 50000, -4000, 4000]);
});

test('a sobra passa de um momento para o outro', () => {
  const debts = [d('30.00', JAN, { period: FIFTH }), d('50.00', JAN, { period: START }), d('40.00', JAN, { period: END })];
  const s = monthSummary({ debts, incomes: [r('100.00', JAN, { period: FIFTH })] }, JAN);
  assert.deepEqual(s.need.rows.map((x) => [x.needed, x.left]), [[0, 7000], [0, 2000], [2000, 0]]);
  assert.equal(s.need.total.needed, 2000);
});

test('resumo geral: mês atual em uma linha, próximo em três, com a sobra seguindo', () => {
  const data = { debts: [d('10.00', '2026-12', { period: END }), d('25.00', JAN, { period: FIFTH })], incomes: [r('30.00', '2026-12')] };
  const n = generalNeed(data, '2026-12');
  assert.deepEqual(n.rows.map((x) => x.label), ['Até 31 de dezembro', 'Até 07/01 (5º dia útil)', 'Resto do início de janeiro', 'Fim de janeiro']);
  assert.deepEqual(n.rows.map((x) => x.needed), [0, 500, 0, 0]);
});

test('Serasa, atrasada e sem mês ficam à parte e somam no total', () => {
  const s = generalSummary({ debts: [d('1.00', SERASA), d('2.00', 'Atrasada'), d(null, null), d('4.00', JAN)], incomes: [] }, '2026-12');
  assert.deepEqual(s.apart, { count: 3, debts: 300, open: 300, blank: 1 });
  assert.deepEqual(s.months.map((m) => [m.month, m.debts]), [[JAN, 400]]);
  assert.equal(s.total.debts, 700);
});

test('por tipo: total, pago e em aberto', () => {
  assert.deepEqual(byKind([d('5.00', JAN, { kind: 'Impostos' }), d('3.00', JAN, { kind: 'Impostos', status: 'Pago' }), d('1.00', JAN)]),
    [{ kind: 'Impostos', count: 2, total: 800, open: 500, paid: 300 }, { kind: 'Sem tipo', count: 1, total: 100, open: 100, paid: 0 }]);
});
