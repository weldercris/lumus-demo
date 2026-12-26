// Leitura da planilha e conferência com o que já está no Lumus. Puro: não lê arquivo nem grava nada
import { cents, decimal, DEBT_KINDS, INCOME_KINDS, LATE, monthLabel, PERIODS, SERASA, STATUSES } from './finance.js';

export const MAX_BYTES = 5 * 1024 * 1024;
export const MAX_ROWS = 5000;
const SHORT = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const FIELDS = {
  debts: ['title', 'amount', 'due', 'due_date', 'period', 'status', 'kind', 'installment', 'installments', 'notes'],
  incomes: ['title', 'amount', 'month', 'period', 'kind', 'notes'],
};
export const LABELS = { title: 'Nome', amount: 'Valor', due: 'Quando pagar', month: 'Mês', due_date: 'Vencimento', period: 'Período', status: 'Situação', kind: 'Tipo', installment: 'Parcela', installments: 'Total de parcelas', notes: 'Observação' };

const text = (v) => (v === null || v === undefined ? '' : String(v).trim());
const norm = (v) => text(v).normalize('NFC').replace(/\s+/g, ' ').toLowerCase();
const fail = (msg) => { throw new Error(msg); };

export function readMoney(v) {
  if (text(v) === '') return null;
  let n = v;
  if (typeof v !== 'number') {
    const s = text(v).replace(/^R\$\s*/, '');
    if (!/^(\d+|\d{1,3}(\.\d{3})+)(,\d{1,2})?$/.test(s)) fail('valor não é um número');
    n = Number(s.replaceAll('.', '').replace(',', '.'));
  }
  if (!Number.isFinite(n) || n < 0) fail('valor precisa ser zero ou mais');
  if (n >= 1e10) fail('valor alto demais');
  return decimal(Math.round(n * 100));
}
function isoDate(y, m, d) {
  const x = new Date(Date.UTC(y, m - 1, d));
  if (y < 1900 || y > 2199 || x.getUTCMonth() !== m - 1 || x.getUTCDate() !== d) fail('data não existe');
  return x.toISOString().slice(0, 10);
}
function readDate(v) {
  if (text(v) === '') return null;
  if (v instanceof Date) return isoDate(v.getUTCFullYear(), v.getUTCMonth() + 1, v.getUTCDate());
  const br = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(text(v));
  if (br) return isoDate(Number(br[3]), Number(br[2]), Number(br[1]));
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text(v));
  return iso ? isoDate(Number(iso[1]), Number(iso[2]), Number(iso[3])) : fail('vencimento não é uma data (use dd/mm/aaaa)');
}
// 'Jan/27', 'Jan 27', '2027-01' ou uma data; null se não for mês
export function readMonth(v) {
  if (v instanceof Date) return v.toISOString().slice(0, 7);
  const s = text(v).replace(/^'/, '');
  if (/^\d{4}-(0[1-9]|1[0-2])$/.test(s)) return s;
  const m = /^([a-z]{3})[/ ](\d{2}|\d{4})$/i.exec(s);
  const i = m ? SHORT.indexOf(m[1].toLowerCase()) : -1;
  return i < 0 ? null : `${m[2].length === 2 ? `20${m[2]}` : m[2]}-${String(i + 1).padStart(2, '0')}`;
}
function pick(v, options, label) {
  if (text(v) === '') return null;
  return options.find((o) => norm(o) === norm(v)) || fail(`${label} “${text(v).slice(0, 40)}” não existe no Lumus`);
}
function readParcel(v) {
  if (text(v) === '') return [null, null];
  if (v instanceof Date) fail('a parcela virou data no Excel. Escreva como texto, por exemplo \'2/15');
  const m = /^'?\s*(\d{1,3})\s*(?:\/|de)\s*(\d{1,3})$/.exec(text(v));
  if (!m) fail('parcela precisa ser como 2/15');
  const [n, total] = [Number(m[1]), Number(m[2])];
  if (n < 1 || n > total) fail('a parcela atual é maior que o total');
  return [n, total];
}
function readName(v, label) {
  const s = text(v);
  if (!s) fail(`falta ${label}`);
  return s.length > 200 ? fail(`${label} passa de 200 letras`) : s;
}
const readNotes = (v) => (text(v).length > 2000 ? fail('observação passa de 2.000 letras') : text(v) || null);
const readId = (v) => (text(v) === '' ? null : /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(text(v)) ? text(v).toLowerCase() : fail('id inválido'));

function debt(cell, due) {
  const [installment, installments] = readParcel(cell('parcela'));
  return {
    id: readId(cell('id')), title: readName(cell('conta'), 'o nome da conta'), amount: readMoney(cell('valor (r$)')), due,
    due_date: readDate(cell('vencimento')), period: pick(cell('período'), PERIODS, 'período'), status: pick(cell('situação'), STATUSES, 'situação') || 'Em aberto',
    kind: pick(cell('tipo'), DEBT_KINDS, 'tipo'), installment, installments, notes: readNotes(cell('observação')),
  };
}
function readDue(v) {
  if (text(v) === '') return null;
  return readMonth(v) || [LATE, SERASA].find((o) => norm(o) === norm(v)) || fail(`“${text(v).slice(0, 40)}” não é um mês, Atrasada nem Negativado Serasa`);
}
const income = (cell) => ({
  id: readId(cell('id')), title: readName(cell('receita'), 'o nome da receita'), amount: readMoney(cell('valor (r$)')),
  month: readMonth(cell('quando cai')) || fail('“Quando cai” precisa ser um mês, como Jan/27'), period: pick(cell('período'), PERIODS, 'período'),
  kind: pick(cell('tipo'), INCOME_KINDS, 'tipo') || 'Dinheiro', notes: readNotes(cell('observação')),
});

// sheets: [{ sheet, data: linhas }], como o leitor de .xlsx devolve
export function parseSheets(sheets) {
  const out = { debts: [], incomes: [], errors: [], ignored: [] };
  let found = 0;
  for (const { sheet, data } of sheets) {
    const name = norm(sheet);
    const isIncome = name === 'receitas';
    const isDebt = name === 'dívidas';
    if (!isIncome && !isDebt && !/^[a-z]{3} \d{2}$/.test(name)) { out.ignored.push(sheet); continue; }
    if (!isIncome && !isDebt && !readMonth(sheet)) { out.ignored.push(sheet); continue; }
    const error = (line, reason) => out.errors.push({ sheet, line, reason });
    const first = isIncome ? 'receita' : 'conta';
    const head = data.findIndex((r) => norm(r[0]) === first);
    if (head < 0) { error(1, `não achei a tabela que começa com “${isIncome ? 'Receita' : 'Conta'}”`); continue; }
    const month = isIncome || isDebt ? null : readMonth(data[0]?.[0]);
    if (!isIncome && !isDebt && !month) { error(1, 'a célula A1 precisa ter o mês, como Jan/27'); continue; }
    if (month && month !== readMonth(sheet)) { error(1, `a célula A1 diz ${monthLabel(month)}, diferente do nome da aba`); continue; }
    const columns = data[head].map(norm);
    const wanted = [...(isIncome ? ['receita', 'quando cai'] : ['conta', 'vencimento', 'situação', 'parcela', ...(isDebt ? ['quando pagar'] : [])]), 'valor (r$)', 'período', 'tipo', 'observação'];
    const lacking = wanted.filter((c) => !columns.includes(c));
    if (lacking.length) { error(head + 1, `falta a coluna ${lacking.join(', ')}`); continue; }
    found++;
    data.slice(head + 1).forEach((row, i) => {
      const cell = (c) => row[columns.indexOf(c)] ?? null;
      if (columns.every((c) => !c || text(cell(c)) === '')) return;
      try {
        if (isIncome) out.incomes.push({ ...income(cell), sheet, line: head + 2 + i });
        else out.debts.push({ ...debt(cell, month || readDue(cell('quando pagar'))), sheet, line: head + 2 + i });
      } catch (e) { error(head + 2 + i, e.message); }
    });
  }
  if (!found && !out.errors.length) out.errors.push({ sheet: '', line: 0, reason: 'Não achei as abas Receitas, Dívidas nem as dos meses neste arquivo.' });
  if (out.debts.length + out.incomes.length > MAX_ROWS) out.errors.push({ sheet: '', line: 0, reason: 'O arquivo passa de 5.000 linhas.' });
  return out;
}

const keyOf = (table, r) => (table === 'debts' ? [norm(r.title), r.due || '', r.installment || '', r.installments || ''] : [norm(r.title), r.month]).join('|');
const value = (r, f) => (f === 'amount' ? cents(r.amount) : r[f] ?? null);
const diff = (table, before, row) => FIELDS[table].filter((f) => value(before, f) !== value(row, f));

// app: { debts, incomes }. choices: { 'aba:linha': id escolhido ou 'novo' }, para quando há mais de um candidato
export function compare(app, file, choices = {}) {
  const out = { added: [], changed: [], same: [], asks: [], missing: [], errors: [...file.errors] };
  for (const table of ['debts', 'incomes']) {
    const free = new Map(app[table].map((r) => [r.id, r]));
    const settle = (row, before) => {
      if (!before) { out.added.push({ table, row }); return; }
      free.delete(before.id);
      const fields = diff(table, before, row);
      out[fields.length ? 'changed' : 'same'].push({ table, row, before, fields });
    };
    // Com id: é aquele item. Um id que o Lumus não tem mais volta como novo, com o mesmo id
    const seen = new Set();
    const loose = [];
    for (const row of file[table]) {
      if (!row.id) { loose.push(row); continue; }
      if (seen.has(row.id)) { out.errors.push({ sheet: row.sheet, line: row.line, reason: 'id repetido no arquivo' }); continue; }
      seen.add(row.id);
      settle(row, free.get(row.id));
    }
    // Sem id: procura pela chave. Linhas idênticas se casam antes, para reimportar não perguntar nada
    const groups = new Map();
    loose.forEach((r) => groups.set(keyOf(table, r), [...(groups.get(keyOf(table, r)) || []), r]));
    for (const [key, group] of groups) {
      let rest = [];
      for (const row of group) {
        const twin = [...free.values()].find((r) => keyOf(table, r) === key && !diff(table, r, row).length);
        if (twin) settle(row, twin); else rest.push(row);
      }
      const candidates = [...free.values()].filter((r) => keyOf(table, r) === key);
      if (!candidates.length) { rest.forEach((r) => settle(r)); continue; }
      if (rest.length === 1 && candidates.length === 1) { settle(rest[0], candidates[0]); continue; }
      for (const row of rest) {
        const choice = choices[`${row.sheet}:${row.line}`];
        const taken = choice && choice !== 'novo' && !free.has(choice);
        if (choice === 'novo') settle(row);
        else if (choice && !taken) settle(row, free.get(choice));
        out.asks.push({ table, row, candidates, choice: taken ? '' : choice || '' });
      }
    }
    const asked = new Set(out.asks.filter((a) => a.table === table && !a.choice).flatMap((a) => a.candidates.map((c) => c.id)));
    out.missing.push(...[...free.values()].filter((r) => !asked.has(r.id)).map((row) => ({ table, row })));
  }
  return out;
}

// O que vai para o banco: só novos e alterados
export function payload(result, newId = () => crypto.randomUUID()) {
  const of = (table) => [...result.added, ...result.changed].filter((x) => x.table === table)
    .map(({ row, before }) => ({ id: before?.id || row.id || newId(), ...Object.fromEntries(FIELDS[table].map((f) => [f, row[f]])) }));
  return { p_debts: of('debts'), p_incomes: of('incomes') };
}
