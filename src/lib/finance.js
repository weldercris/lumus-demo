// Contas de Finanças: funções puras, em centavos inteiros. Telas, gráficos, exportação e conector usam estas
export const FIFTH = 'Até o 5º dia útil';
export const START = 'Início do mês';
export const END = 'Fim do mês';
export const PERIODS = [FIFTH, START, END];
export const STATUSES = ['Em aberto', 'Negociando', 'Pago'];
export const DEBT_KINDS = ['Conta fixa', 'Parcela', 'Cartão, crédito e outros', 'Alimentação em dinheiro', 'Impostos'];
export const FOOD = 'Alimentação';
export const INCOME_KINDS = ['Dinheiro', FOOD];
export const LATE = 'Atrasada';
export const SERASA = 'Negativado Serasa';
export const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

export const isMonth = (s) => /^\d{4}-(0[1-9]|1[0-2])$/.test(s ?? '');
export const monthLabel = (m) => `${MONTHS[m.slice(5) - 1].slice(0, 3).replace(/^./, (c) => c.toUpperCase())}/${m.slice(2, 4)}`;
export const nextMonth = (m) => (m.slice(5) === '12' ? `${Number(m.slice(0, 4)) + 1}-01` : `${m.slice(0, 5)}${String(Number(m.slice(5)) + 1).padStart(2, '0')}`);

// '100.00' ou 100 → 10000. Vazio continua vazio (null), que é diferente de zero
export function cents(v) {
  if (v === null || v === undefined || v === '') return null;
  const m = /^(\d+)(?:\.(\d{1,2}))?$/.exec(String(v));
  if (!m) throw new Error('Valor inválido');
  return Number(m[1]) * 100 + Number((m[2] || '').padEnd(2, '0'));
}
export const decimal = (c) => (c === null ? null : `${Math.floor(c / 100)}.${String(c % 100).padStart(2, '0')}`);
export const real = (c) => (c / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

// Saldo, que pode ser negativo: '-20.50' → -2050
export const signed = (v) => (String(v).startsWith('-') ? -cents(String(v).slice(1)) : cents(v));

const pad = (n) => String(n).padStart(2, '0');
// Páscoa pelo calendário gregoriano (Meeus)
function easter(y) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100;
  const h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7;
  const n = h + l - 7 * Math.floor((a + 11 * h + 22 * l) / 451) + 114;
  return new Date(Date.UTC(y, Math.floor(n / 31) - 1, (n % 31) + 1));
}
// Só os feriados nacionais por lei; Carnaval e Corpus Christi são ponto facultativo
export function holidays(year) {
  const friday = easter(year);
  friday.setUTCDate(friday.getUTCDate() - 2);
  return ['01-01', '04-21', '05-01', '09-07', '10-12', '11-02', '11-15', '11-20', '12-25', `${pad(friday.getUTCMonth() + 1)}-${pad(friday.getUTCDate())}`];
}
// Dia do mês do 5º dia útil: segunda a sábado, sem domingos nem feriados nacionais
export function fifthBusinessDay(month) {
  const [y, m] = month.split('-').map(Number);
  const off = holidays(y);
  for (let day = 1, count = 0; ; day++) {
    if (new Date(Date.UTC(y, m - 1, day)).getUTCDay() !== 0 && !off.includes(`${pad(m)}-${pad(day)}`)) count++;
    if (count === 5) return day;
  }
}

const sum = (list) => list.reduce((t, x) => t + (cents(x.amount) ?? 0), 0);
const open = (list) => list.filter((d) => d.status !== 'Pago');
const cash = (list) => list.filter((i) => i.kind !== FOOD);
const blank = (list) => list.filter((x) => cents(x.amount) === null).length;
// Período vazio conta como resto do início do mês
const at = (list, period) => list.filter((x) => (x.period || START) === period);

// Quanto preciso conseguir: a sobra de um momento passa para o próximo
export function need(moments) {
  let left = 0;
  const rows = moments.map(({ label, debts, incomes }) => {
    const enters = sum(cash(incomes));
    const leaves = sum(debts);
    const needed = Math.min(sum(open(debts)), Math.max(0, leaves - enters - left));
    left = Math.max(0, left + enters - leaves);
    return { label, enters, leaves, needed, left };
  });
  const total = (key) => rows.reduce((t, r) => t + r[key], 0);
  return { rows, total: { enters: total('enters'), leaves: total('leaves'), needed: total('needed'), left } };
}

const ofMonth = ({ debts, incomes }, month) => ({ debts: debts.filter((d) => d.due === month), incomes: incomes.filter((i) => i.month === month) });

// Os três momentos de um mês
export function moments(data, month) {
  const { debts, incomes } = ofMonth(data, month);
  const name = MONTHS[month.slice(5) - 1];
  const labels = { [FIFTH]: `Até ${pad(fifthBusinessDay(month))}/${month.slice(5)} (5º dia útil)`, [START]: `Resto do início de ${name}`, [END]: `Fim de ${name}` };
  return PERIODS.map((p) => ({ label: labels[p], debts: at(debts, p), incomes: at(incomes, p) }));
}
// No resumo geral, o mês atual é um momento só e o próximo entra com os três
export function generalNeed(data, current) {
  const [y, m] = current.split('-').map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return need([{ label: `Até ${last} de ${MONTHS[m - 1]}`, ...ofMonth(data, current) }, ...moments(data, nextMonth(current))]);
}

export function byKind(debts) {
  const groups = [...DEBT_KINDS, null].map((kind) => {
    const list = debts.filter((d) => (d.kind || null) === kind);
    return { kind: kind || 'Sem tipo', count: list.length, total: sum(list), open: sum(open(list)), paid: sum(list) - sum(open(list)) };
  });
  return groups.filter((g) => g.count);
}

// Categorias: as cores vêm da lista abaixo; categoria antiga, sem cor, ganha uma pela posição. Quem não tem categoria fica por último
export const COLORS = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#8a6cf0', '#d6453d', '#2fa8bd', '#7d9b1f', '#a8693c'];
export const NO_CATEGORY = 'Sem categoria';
const GRAY = '#8b88a8';
export const colorOf = (categories, c) => c.color || COLORS[categories.indexOf(c) % COLORS.length];
export const freeColor = (categories) => COLORS.find((x) => !categories.some((c) => colorOf(categories, c) === x)) || COLORS[categories.length % COLORS.length];
// Do maior para o menor. Com muitas, as menores viram uma fatia só, para dar para ler
export function byCategory(list, categories, key = 'total', max = 8) {
  const groups = categories.map((c) => ({ kind: c.title, color: colorOf(categories, c), rows: list.filter((x) => x.category_id === c.id) }));
  const known = new Set(categories.map((c) => c.id));
  const full = (g) => ({ kind: g.kind, color: g.color, total: sum(g.rows), open: sum(open(g.rows)) });
  const used = groups.map(full).filter((g) => g[key] > 0).sort((a, b) => b[key] - a[key]);
  const none = full({ kind: NO_CATEGORY, color: GRAY, rows: list.filter((x) => !known.has(x.category_id)) });
  const rest = used.splice(used.length > max ? max - 1 : max);
  if (rest.length) used.push({ kind: `Outras ${rest.length}`, color: '#5f7285', total: rest.reduce((t, g) => t + g.total, 0), open: rest.reduce((t, g) => t + g.open, 0) });
  return none[key] > 0 ? [...used, none] : used;
}
export const hasCategory = (list) => list.some((x) => x.category_id);
// As duas pizzas do mês, iguais em Hoje e em Finanças. Vazias enquanto nada tem categoria
export function monthCategories(data, month) {
  const { debts, incomes } = ofMonth(data, month);
  return { debts: hasCategory(debts) ? byCategory(debts, data.categories) : [], incomes: hasCategory(incomes) ? byCategory(incomes, data.categories) : [] };
}

// Carteira
export const WALLET_KINDS = ['Conta corrente', 'Poupança', 'Dinheiro', 'Vale', 'Investimento'];
export const walletsTotal = (wallets) => wallets.filter((w) => w.in_total).reduce((t, w) => t + signed(w.balance), 0);
// O que o movimento fez no saldo de uma conta. Sem conta escolhida, transferência entre as duas não muda nada
export function moveEffect(m, wallet) {
  const v = cents(m.amount);
  if (wallet) return m.to_id === wallet ? v : -v;
  return m.from_id && m.to_id ? 0 : m.to_id ? v : -v;
}
export function byDate(moves) {
  const days = [];
  for (const m of moves) { if (days.at(-1)?.date !== m.date) days.push({ date: m.date, list: [] }); days.at(-1).list.push(m); }
  return days;
}

function totals({ debts, incomes }) {
  const money = cash(incomes);
  const part = (test) => sum(money.filter(test)) - sum(debts.filter(test));
  return {
    income: sum(money), food: sum(incomes) - sum(money), debts: sum(debts), balance: sum(money) - sum(debts),
    start: part((x) => x.period !== END), end: part((x) => x.period === END),
    open: sum(open(debts)), blank: blank(debts) + blank(incomes),
  };
}
export const monthSummary = (data, month) => ({ month, ...totals(ofMonth(data, month)), need: need(moments(data, month)), kinds: byKind(ofMonth(data, month).debts) });

// Uma linha por mês que tem algo, o grupo à parte (Serasa, atrasadas e sem mês) e o total geral
export function generalSummary(data, current) {
  const months = [...new Set([...data.debts.map((d) => d.due).filter(isMonth), ...data.incomes.map((i) => i.month)])].sort();
  const apart = data.debts.filter((d) => !isMonth(d.due));
  return {
    months: months.map((month) => ({ month, ...totals(ofMonth(data, month)) })),
    apart: { count: apart.length, debts: sum(apart), open: sum(open(apart)), blank: blank(apart) },
    total: totals(data), kinds: byKind(data.debts), need: generalNeed(data, current),
  };
}

// Edição na tela
export function addMonths(month, n) {
  const at = Number(month.slice(0, 4)) * 12 + Number(month.slice(5)) - 1 + n;
  return `${Math.floor(at / 12)}-${pad((at % 12) + 1)}`;
}
// Mesmo dia, n meses depois. Dia que não existe vira o último do mês (31/01 → 28/02)
export function shiftDate(date, n) {
  if (!date) return null;
  const month = addMonths(date.slice(0, 7), n);
  const [y, m] = month.split('-').map(Number);
  return `${month}-${pad(Math.min(Number(date.slice(8)), new Date(Date.UTC(y, m, 0)).getUTCDate()))}`;
}
// O item e as cópias dos meses seguintes: avança mês, vencimento e parcela. As cópias nascem em aberto
export function series(row, extra) {
  const key = 'due' in row ? 'due' : 'month';
  if (!isMonth(row[key])) return [row];
  const left = row.installment ? row.installments - row.installment : Infinity;
  return Array.from({ length: Math.min(extra, left) + 1 }, (_, n) => (n === 0 ? row : {
    ...row, [key]: addMonths(row[key], n),
    ...(key === 'due' && { due_date: shiftDate(row.due_date, n), status: 'Em aberto', installment: row.installment ? row.installment + n : null }),
  }));
}
// Não paga e com o vencimento passado. Sem vencimento, vale o fim do mês dela
export const overdue = (d, today) => d.status !== 'Pago' && (d.due === LATE || (d.due_date ? d.due_date < today : isMonth(d.due) && d.due < today.slice(0, 7)));

// Filtros da lista: { ver, mes, situacao, tipo, categoria, periodo, venc }. Devolve [{ table, row }] na ordem dos meses, com o grupo à parte primeiro
export const APART = 'fora';
export function filterItems({ debts, incomes }, f, today) {
  const soon = new Date(Date.parse(today) + 7 * 86400000).toISOString().slice(0, 10);
  const same = (r) => (!f.tipo || (f.tipo === 'nenhum' ? !r.kind : r.kind === f.tipo)) && (!f.categoria || (f.categoria === 'nenhuma' ? !r.category_id : r.category_id === f.categoria)) && (!f.periodo || (f.periodo === 'nenhum' ? !r.period : r.period === f.periodo));
  const inMonth = (m) => !f.mes || (f.mes === APART ? !isMonth(m) : m === f.mes);
  const late = { vencidas: (d) => overdue(d, today), semana: (d) => d.status !== 'Pago' && d.due_date >= today && d.due_date <= soon, sem: (d) => !d.due_date };
  const out = [];
  if (f.ver !== 'receitas') out.push(...debts.filter((d) => inMonth(d.due) && same(d) && (!f.situacao || (f.situacao === 'aberto' ? d.status !== 'Pago' : d.status === f.situacao)) && (!f.venc || late[f.venc]?.(d))).map((row) => ({ table: 'debts', row })));
  // Situação e vencimento só existem nas dívidas
  if (f.ver !== 'dividas' && !f.situacao && !f.venc) out.push(...incomes.filter((i) => inMonth(i.month) && same(i)).map((row) => ({ table: 'incomes', row })));
  return out.sort(byWhen);
}
const monthOf = ({ table, row }) => (table === 'debts' ? row.due : row.month);
const moment = (r) => PERIODS.indexOf(r.period || START);
export function byWhen(a, b) {
  const month = (x) => (isMonth(monthOf(x)) ? monthOf(x) : '');
  return month(a).localeCompare(month(b)) || (a.table === b.table ? 0 : a.table === 'incomes' ? -1 : 1) || (monthOf(a) || '').localeCompare(monthOf(b) || '') || moment(a.row) - moment(b.row)
    || (a.row.due_date || '9999').localeCompare(b.row.due_date || '9999') || a.row.title.localeCompare(b.row.title, 'pt-BR');
}
export const itemsTotal = (items) => {
  const debts = items.filter((i) => i.table === 'debts').map((i) => i.row);
  return { debts: sum(debts), open: sum(open(debts)), incomes: sum(items.filter((i) => i.table === 'incomes').map((i) => i.row)) };
};

// Gráficos: um ponto por mês, sem pular os meses vazios do meio
export function monthLines({ months }) {
  if (!months.length) return [];
  const by = Object.fromEntries(months.map((m) => [m.month, m]));
  const out = [];
  for (let m = months[0].month; m <= months.at(-1).month; m = nextMonth(m)) out.push({ label: monthLabel(m), income: by[m]?.income ?? 0, debts: by[m]?.debts ?? 0 });
  return out;
}
// O que entrou e saiu até o fim de cada momento do mês
export function running({ rows }) {
  let income = 0, debts = 0;
  return rows.map((r, i) => ({ label: ['5º dia útil', 'Início', 'Fim'][i], title: r.label, income: (income += r.enters), debts: (debts += r.leaves) }));
}
// Fatias com porcentagem de uma casa. As que valem zero saem
export function slices(kinds, key) {
  const total = kinds.reduce((t, k) => t + k[key], 0);
  return kinds.filter((k) => k[key] > 0).map((k) => ({ ...(k.color && { color: k.color }), label: k.kind, value: k[key], part: k[key] / total }));
}

// Listas de compras. Quantidade vai até 3 casas (0,5 kg): conta em milésimos, e arredonda como o banco
export const milli = (q) => { const [a, b = ''] = String(q).split('.'); return Number(a) * 1000 + Number(b.padEnd(3, '0').slice(0, 3)); };
export const itemTotal = (i) => (cents(i.price) === null ? null : Math.floor((milli(i.quantity) * cents(i.price) + 500) / 1000));
export const quantityText = (q) => String(milli(q) / 1000).replace('.', ',');
export function readQuantity(text) {
  const s = String(text ?? '').trim().replace(',', '.');
  if (!s) return '1';
  if (!/^\d{1,6}(\.\d{1,3})?$/.test(s) || !milli(s)) throw new Error('Escreva a quantidade como 2 ou 0,5.');
  return s;
}
export function listSummary(items) {
  const add = (list) => list.reduce((t, i) => t + (itemTotal(i) ?? 0), 0);
  const got = items.filter((i) => i.done);
  return { count: items.length, done: got.length, total: add(items), got: add(got), blank: items.filter((i) => cents(i.price) === null).length };
}
