// Dados inventados. Nunca colocar aqui nomes ou valores da planilha real
import test from 'node:test';
import assert from 'node:assert/strict';
import { compare, parseSheets, payload, readMonth } from '../src/lib/financeImport.js';

const INC = ['Receita', 'Valor (R$)', 'Quando cai', 'Período', 'Tipo', 'Observação'];
const DEB = ['Conta', 'Valor (R$)', 'Quando pagar', 'Vencimento', 'Período', 'Situação', 'Tipo', 'Parcela', 'Observação'];
const MON = DEB.filter((c) => c !== 'Quando pagar');
const book = (debts = [], month = [], incomes = []) => [
  { sheet: 'Resumo geral', data: [['Painel']] },
  { sheet: 'Receitas', data: [INC, ...incomes] },
  { sheet: 'Dívidas', data: [DEB, ...debts] },
  { sheet: 'Jan 27', data: [['Jan/27'], [], ['Receitas do mês'], ['Receita', 'Valor (R$)'], ['cópia', 1], [], MON, ...month] },
];
const sample = () => parseSheets(book(
  [['Loja', null, 'Negativado Serasa', null, null, null, null, null, null], ['Banco', 10.1, 'Dez/26', new Date('2026-12-20'), 'Fim do mês', 'Pago', 'Parcela', "'2/15", ' nota ']],
  [['Luz', 0, null, null, null, 'Conta fixa', '3/4', null]],
  [['Bico', '1.234,56', 'Jan/27', 'Início do mês', 'Dinheiro', 'Previsão']],
));
let n = 0;
const uuid = () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
const store = (file) => { const p = payload(compare({ debts: [], incomes: [] }, file), uuid); return { debts: p.p_debts, incomes: p.p_incomes }; };
const count = (c) => [c.added.length, c.changed.length, c.same.length, c.asks.length, c.missing.length, c.errors.length];

test('lê as três origens e ignora o resto', () => {
  const f = sample();
  assert.deepEqual(f.errors, []);
  assert.deepEqual(f.ignored, ['Resumo geral']);
  assert.equal(f.debts.length, 3);
  const [shop, bank, light] = f.debts;
  assert.deepEqual([shop.amount, shop.due, shop.status], [null, 'Negativado Serasa', 'Em aberto']);
  assert.deepEqual([bank.amount, bank.due, bank.due_date, bank.installment, bank.installments, bank.notes], ['10.10', '2026-12', '2026-12-20', 2, 15, 'nota']);
  assert.deepEqual([light.amount, light.due, light.line], ['0.00', '2027-01', 8]);
  assert.equal(f.incomes[0].amount, '1234.56');
});

test('meses em português', () => {
  assert.equal(readMonth('Fev/27'), '2027-02');
  assert.equal(readMonth('dez 27'), '2027-12');
  assert.equal(readMonth('Xyz/27'), null);
});

test('erro diz aba, linha e motivo', () => {
  const f = parseSheets(book([], [['Gás', 'abc', null, null, null, null, null, null], [null, 5, null, null, null, null, null, null], ['Tv', 5, null, null, null, 'Outro', null, null], ['Curso', 5, null, null, null, null, new Date('2027-02-15'), null], ['Água', -1, null, null, null, null, null, null], ['Net', 1, '31/02/2027', null, null, null, null, null]]));
  assert.deepEqual(f.errors.map((e) => [e.sheet, e.line]), [8, 9, 10, 11, 12, 13].map((l) => ['Jan 27', l]));
  assert.match(f.errors[3].reason, /virou data/);
  assert.match(f.errors[5].reason, /não existe/);
  assert.equal(parseSheets([{ sheet: 'Outra', data: [] }]).errors.length, 1);
  assert.match(parseSheets([{ sheet: 'Fev 27', data: [['Jan/27'], MON] }]).errors[0].reason, /diferente do nome/);
});

test('importar de novo não traz nada novo nem alterado, mesmo com linhas gêmeas', () => {
  const twice = parseSheets(book([], [['Pix', 5, null, null, null, null, null, null], ['Pix', 5, null, null, null, null, null, null], ['Pix', 7, null, null, null, null, null, null]]));
  for (const f of [sample(), twice]) {
    const c = compare(store(f), f);
    assert.deepEqual(count(c), [0, 0, f.debts.length + f.incomes.length, 0, 0, 0]);
  }
});

test('mostra o que mudou e mantém o id; o que falta no arquivo só é listado', () => {
  const app = store(sample());
  const f = sample();
  f.debts[1].amount = '12.00';
  f.debts.shift();
  const c = compare(app, f);
  assert.deepEqual(count(c), [0, 1, 2, 0, 1, 0]);
  assert.deepEqual([c.changed[0].before.amount, c.changed[0].row.amount, c.changed[0].fields], ['10.10', '12.00', ['amount']]);
  assert.equal(payload(c).p_debts[0].id, app.debts[1].id);
});

test('com mais de um candidato, pergunta', () => {
  const app = store(parseSheets(book([], [['Pix', 5], ['Pix', 7]])));
  const f = parseSheets(book([], [['Pix', 9]]));
  const c = compare(app, f);
  assert.deepEqual(count(c), [0, 0, 0, 1, 0, 0]);
  const key = 'Jan 27:8';
  assert.deepEqual(count(compare(app, f, { [key]: 'novo' })), [1, 0, 0, 1, 2, 0]);
  const chosen = compare(app, f, { [key]: app.debts[1].id });
  assert.equal(chosen.changed[0].before.id, app.debts[1].id);
  assert.deepEqual(count(chosen), [0, 1, 0, 1, 1, 0]);
});

test('duas linhas não ficam com o mesmo item', () => {
  const app = store(parseSheets(book([], [['Pix', 5], ['Pix', 7]])));
  const f = parseSheets(book([], [['Pix', 8], ['Pix', 9]]));
  const c = compare(app, f, { 'Jan 27:8': app.debts[0].id, 'Jan 27:9': app.debts[0].id });
  assert.deepEqual(c.asks.map((a) => a.choice), [app.debts[0].id, '']);
});

test('com id, acha o item mesmo se o nome mudou; id repetido é erro', () => {
  const app = store(sample());
  const f = sample();
  f.debts[1] = { ...f.debts[1], id: app.debts[1].id, title: 'Banco novo' };
  assert.deepEqual(compare(app, f).changed[0].fields, ['title']);
  f.debts[2] = { ...f.debts[2], id: app.debts[1].id };
  assert.equal(compare(app, f).errors.length, 1);
});
