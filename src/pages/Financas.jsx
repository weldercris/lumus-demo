import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, Navigate, NavLink, Route, Routes, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Check, ChevronLeft, ChevronRight, Plus, ShoppingCart } from 'lucide-react';
import { api } from '../lib/api.js';
import { addMonths, APART, byCategory, byWhen, DEBT_KINDS, filterItems, FOOD, generalSummary, hasCategory, INCOME_KINDS, isMonth, itemsTotal, cents, monthCategories, monthLabel, monthLines, MONTHS, monthSummary, nextMonth, overdue, PERIODS, real, running, STATUSES } from '../lib/finance.js';
import { fmtDate, today } from '../lib/scope.js';
import { useSession } from '../session.js';
import { ICONS } from '../components/icons.js';
import FinanceForm, { financeError } from '../components/FinanceForm.jsx';
import Table from '../components/FinanceTable.jsx';
import { Lines, Pie } from '../components/Charts.jsx';
import { Shopping, ShoppingList } from '../components/Shopping.jsx';
import { Categories } from '../components/Categories.jsx';
import { SettleForm, Wallet, WalletPage } from '../components/Wallet.jsx';
import Area from './Area.jsx';
import ImportarFinancas from './ImportarFinancas.jsx';
import '../components/finance.css';

const BASE = '/area/financas';
const monthHref = (m) => `${BASE}?mes=${m}`;
const TABS = [[BASE, 'Mês'], [`${BASE}/carteira`, 'Carteira'], [`${BASE}/resumo`, 'Resumo'], [`${BASE}/lista`, 'Lista'], [`${BASE}/compras`, 'Compras'], [`${BASE}/planilha`, 'Planilha']];
const items = (table, rows) => rows.map((row) => ({ table, row })).sort(byWhen);

// Finanças é um módulo próprio: tudo sai de uma leitura só, que vale para todas as abas
function useFinance() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const turn = useRef(0);
  const saving = useRef(0);
  const load = useCallback(async () => {
    const mine = ++turn.current;
    const fresh = await api.rpc('finance_data');
    if (!fresh) throw new Error('Esta tela não funciona na demonstração.');
    // Uma leitura mais nova, ou um toque ainda sendo gravado, vale mais que esta
    if (mine === turn.current && !saving.current) { setData(fresh); setError(''); }
  }, []);
  const reload = useCallback(() => load().catch((e) => setError(financeError(e))), [load]);
  useEffect(() => {
    reload();
    // A outra pessoa pode ter mexido enquanto o app estava fora da tela
    const back = () => { if (!document.hidden) reload(); };
    document.addEventListener('visibilitychange', back);
    return () => document.removeEventListener('visibilitychange', back);
  }, [reload]);
  // Muda na tela na hora e grava em seguida; se falhar, a leitura nova traz o valor certo de volta
  const pay = async (row) => {
    const status = row.status === 'Pago' ? 'Em aberto' : 'Pago';
    setData((d) => ({ ...d, debts: d.debts.map((x) => (x.id === row.id ? { ...x, status } : x)) }));
    saving.current++;
    let failed = '';
    try { await api.update('debts', row.id, { status }); } catch (e) { failed = financeError(e); }
    saving.current--;
    await reload();
    if (failed) setError(failed);
  };
  // Tirar a receita da conta: some o movimento e o saldo volta
  const unreceive = async (link) => { try { await api.remove('wallet_moves', link.id); } catch (e) { setError(financeError(e)); } await reload(); };
  return { data, error, setError, load, reload, pay, unreceive };
}

function Item({ data, table, row, showMonth, now, onEdit, onPay }) {
  const debt = table === 'debts';
  const paid = debt && row.status === 'Pago';
  const late = debt && overdue(row, now);
  const month = debt ? row.due : row.month;
  const link = data.links.find((l) => l.item === row.id);
  const wallet = link && data.wallets.find((w) => w.id === link.wallet)?.title;
  const got = !debt && Boolean(link);
  const category = data.categories.find((c) => c.id === row.category_id)?.title;
  const info = [late && 'Vencida', paid && (wallet ? `Paga com ${wallet}` : 'Paga'), got && `Recebida em ${wallet}`, debt && row.status === 'Negociando' && 'Negociando', showMonth && (isMonth(month) ? monthLabel(month) : month || 'Sem mês'), row.due_date && `vence ${fmtDate(row.due_date)}`,
    row.installment && `parcela ${row.installment}/${row.installments}`, row.period, row.kind !== 'Dinheiro' && row.kind, category, row.notes].filter(Boolean).join(' · ');
  return (
    <li className={paid ? 'fin-paid' : late ? 'fin-late' : undefined}>
      {debt && <button type="button" className="box" data-guide="fin-pagar" aria-pressed={paid} aria-label={`${paid ? 'Marcar como não paga' : 'Marcar como paga'}: ${row.title}`} onClick={() => onPay(row)}><Check aria-hidden size={18} opacity={paid ? 1 : 0.25} /></button>}
      {!debt && data.wallets.length > 0 && <button type="button" className="box" aria-pressed={got} aria-label={`${got ? 'Marcar como não recebida' : 'Marcar como recebida'}: ${row.title}`} onClick={() => onPay(row, 'incomes')}><Check aria-hidden size={18} opacity={got ? 1 : 0.25} /></button>}
      <button type="button" className="row" onClick={() => onEdit({ table, row })}><strong>{row.shopping && <ShoppingCart aria-label="Lista de compras" size={16} />} {row.title}</strong>{info && <small>{info}</small>}</button>
      <span className="fin-value">{cents(row.amount) === null ? 'Sem valor' : real(cents(row.amount))}</span>
    </li>
  );
}

const Numbers = ({ need, s }) => (
  <div className="panel"><dl className="fin-numbers">
    <div><dt>Preciso conseguir</dt><dd>{real(need.total.needed)}</dd></div>
    <div><dt>{s.balance < 0 ? 'Falta' : 'Sobra'}</dt><dd className={s.balance < 0 ? 'minus' : undefined}>{real(Math.abs(s.balance))}</dd></div>
    <div><dt>Receitas</dt><dd>{real(s.income)}</dd><small>Alimentação à parte: {real(s.food)}</small></div>
    <div><dt>Dívidas</dt><dd>{real(s.debts)}</dd><small>Falta pagar: {real(s.open)}</small></div>
  </dl>
    {s.blank > 0 && <small>{s.blank === 1 ? '1 item ainda está sem valor' : `${s.blank} itens ainda estão sem valor`}, então os totais estão incompletos.</small>}
  </div>
);
const NeedTable = ({ need }) => (
  <section className="panel"><h2>Quanto preciso conseguir</h2>
    <Table head={['Quando', 'Preciso', 'Entra', 'Sai', 'Sobra']} rows={need.rows.map((r) => [r.label, r.needed, r.enters, r.leaves, r.left])} foot={['Total', need.total.needed, need.total.enters, need.total.leaves, need.total.left]} />
  </section>
);
const KindTable = ({ kinds, s }) => kinds.length > 0 && (
  <section className="panel"><h2>Dívidas por tipo</h2>
    <Table head={['Tipo', 'Falta pagar', 'Já pago', 'Total']} rows={kinds.map((k) => [k.kind, k.open, k.paid, k.total])} foot={['Total', s.open, s.debts - s.open, s.debts]} />
  </section>
);
const Add = ({ onEdit, month }) => (
  <div className="fin-add" data-guide="fin-nova">
    <button type="button" className="btn" onClick={() => onEdit({ table: 'debts', month })}><Plus aria-hidden size={20} /> Dívida</button>
    <button type="button" className="btn ghost" onClick={() => onEdit({ table: 'incomes', month })}><Plus aria-hidden size={20} /> Receita</button>
  </div>
);

function Month({ data, now, onEdit, onPay }) {
  const [params, setParams] = useSearchParams();
  const current = now.slice(0, 7);
  const month = isMonth(params.get('mes')) ? params.get('mes') : current;
  const go = (m) => setParams(m === current ? {} : { mes: m }, { replace: true });
  const s = useMemo(() => monthSummary(data, month), [data, month]);
  const debts = items('debts', data.debts.filter((d) => d.due === month));
  const incomes = items('incomes', data.incomes.filter((i) => i.month === month));
  const by = useMemo(() => monthCategories(data, month), [data, month]);
  const apart = itemsTotal(items('debts', data.debts.filter((d) => !isMonth(d.due))));
  const months = [...new Set([...data.debts.map((d) => d.due).filter(isMonth), ...data.incomes.map((i) => i.month), current, month])].sort();
  return (
    <>
      <div className="fin-month" data-guide="fin-mes">
        <button type="button" aria-label="Mês anterior" onClick={() => go(addMonths(month, -1))}><ChevronLeft aria-hidden /></button>
        <select aria-label="Mês" value={month} onChange={(e) => go(e.target.value)}>{months.map((m) => <option key={m} value={m}>{MONTHS[m.slice(5) - 1]} de {m.slice(0, 4)}</option>)}</select>
        <button type="button" aria-label="Próximo mês" onClick={() => go(nextMonth(month))}><ChevronRight aria-hidden /></button>
      </div>
      <Numbers need={s.need} s={s} />
      <Add onEdit={onEdit} month={month} />
      <div className="fin-cols">
        <div>
          <section><h2>Dívidas do mês</h2>
            {debts.length ? <ul className="list">{debts.map((i) => <Item key={i.row.id} {...i} data={data} now={now} onEdit={onEdit} onPay={onPay} />)}</ul> : <p className="muted">Nenhuma dívida neste mês.</p>}
          </section>
          <section><h2>Receitas do mês</h2>
            {incomes.length ? <ul className="list">{incomes.map((i) => <Item key={i.row.id} {...i} data={data} now={now} onEdit={onEdit} onPay={onPay} />)}</ul> : <p className="muted">Nenhuma receita neste mês.</p>}
          </section>
        </div>
        <div>
          <Pie title="Dívidas do mês por categoria" kinds={by.debts} by="total" />
          <Pie title="Receitas do mês por categoria" kinds={by.incomes} by="total" />
          <Link className="cat-link" to={`${BASE}/categorias`}>{data.categories.length ? 'Ver e mudar categorias' : 'Criar categorias para dívidas e receitas'}</Link>
          <Pie title="Dívidas do mês por tipo" kinds={s.kinds} by="total" />
          <Lines title="O que entra e o que sai no mês" note="Somando a cada momento do mês" points={running(s.need)} />
          <NeedTable need={s.need} />
          <KindTable kinds={s.kinds} s={s} />
          {apart.open > 0 && <Link className="panel fin-link" to={`${BASE}/lista?mes=${APART}`}><span>Serasa, atrasadas e sem mês<br /><small>Falta pagar: {real(apart.open)}</small></span><ChevronRight aria-hidden /></Link>}
        </div>
      </div>
    </>
  );
}

function Summary({ data, now }) {
  const s = useMemo(() => generalSummary(data, now.slice(0, 7)), [data, now]);
  const { total, apart } = s;
  return (
    <>
      <Numbers need={s.need} s={total} />
      <div className="fin-cols">
        <Lines title="Receitas e dívidas por mês" points={monthLines(s)} />
        <Pie title="O que falta pagar, por tipo" kinds={s.kinds} by="open" />
        {hasCategory(data.debts) && <Pie title="Dívidas por categoria, em todos os meses" kinds={byCategory(data.debts, data.categories)} by="total" />}
        {hasCategory(data.incomes) && <Pie title="Receitas por categoria, em todos os meses" kinds={byCategory(data.incomes, data.categories)} by="total" />}
      </div>
      <section className="panel"><h2>Por mês</h2>
        <Table head={['Mês', 'Receitas', 'Alimentação', 'Dívidas', 'Sobra ou falta', 'No início do mês', 'No fim do mês', 'Falta pagar', 'Sem valor']}
          rows={[...s.months.map((m) => [<Link key="m" to={monthHref(m.month)}>{monthLabel(m.month)}</Link>, m.income, m.food, m.debts, m.balance, m.start, m.end, m.open, String(m.blank)]),
            ...(apart.count ? [[<Link key="f" to={`${BASE}/lista?mes=${APART}`}>Serasa, atrasadas e sem mês</Link>, '', '', apart.debts, '', '', '', apart.open, String(apart.blank)]] : [])]}
          foot={['Total', total.income, total.food, total.debts, total.balance, '', '', total.open, String(total.blank)]} />
      </section>
      <NeedTable need={s.need} />
      <KindTable kinds={s.kinds} s={total} />
    </>
  );
}

const VER = [['', 'Dívidas e receitas'], ['dividas', 'Só dívidas'], ['receitas', 'Só receitas']];
const VENC = [['', 'Qualquer vencimento'], ['vencidas', 'Vencidas'], ['semana', 'Nos próximos 7 dias'], ['sem', 'Sem vencimento']];
const plain = (list) => list.map((x) => [x, x]);
function Everything({ data, now, onEdit, onPay }) {
  const [params, setParams] = useSearchParams();
  const f = Object.fromEntries(params);
  const months = [...new Set([...data.debts.map((d) => d.due).filter(isMonth), ...data.incomes.map((i) => i.month), ...(isMonth(f.mes) ? [f.mes] : [])])].sort();
  const found = useMemo(() => filterItems(data, Object.fromEntries(params), now), [data, params, now]);
  const total = itemsTotal(found);
  const filter = (name, label, options) => (
    <select aria-label={label} value={f[name] || ''} className={f[name] ? 'on' : undefined} onChange={(e) => { const next = { ...f, [name]: e.target.value }; setParams(Object.fromEntries(Object.entries(next).filter(([, v]) => v)), { replace: true }); }}>
      {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
    </select>
  );
  const groups = [];
  for (const i of found) {
    const m = i.table === 'debts' ? i.row.due : i.row.month;
    const key = isMonth(m) ? m : APART;
    if (groups.at(-1)?.key !== key) groups.push({ key, list: [] });
    groups.at(-1).list.push(i);
  }
  return (
    <>
      <Add onEdit={onEdit} month={isMonth(f.mes) ? f.mes : now.slice(0, 7)} />
      <div className="fin-filters" role="group" aria-label="Filtros">
        {filter('ver', 'Mostrar', VER)}
        {filter('mes', 'Mês', [['', 'Todos os meses'], [APART, 'Serasa, atrasadas e sem mês'], ...months.map((m) => [m, monthLabel(m)])])}
        {filter('situacao', 'Situação', [['', 'Qualquer situação'], ['aberto', 'Falta pagar'], ...plain(STATUSES)])}
        {filter('tipo', 'Tipo', [['', 'Todos os tipos'], ...plain(DEBT_KINDS), ...INCOME_KINDS.map((k) => [k, k === FOOD ? 'Alimentação (vale)' : `Receita em ${k.toLowerCase()}`]), ['nenhum', 'Sem tipo']])}
        {filter('categoria', 'Categoria', [['', 'Todas as categorias'], ...data.categories.map((c) => [c.id, c.title]), ['nenhuma', 'Sem categoria']])}
        {filter('periodo', 'Período', [['', 'Qualquer período'], ...plain(PERIODS), ['nenhum', 'Sem período']])}
        {filter('venc', 'Vencimento', VENC)}
      </div>
      <p className="fin-found" role="status"><strong>{found.length} {found.length === 1 ? 'item' : 'itens'}</strong> · Dívidas: {real(total.debts)} · Falta pagar: {real(total.open)} · Receitas: {real(total.incomes)}
        {Object.keys(f).length > 0 && <> · <button type="button" className="link" onClick={() => setParams({}, { replace: true })}>Limpar filtros</button></>}</p>
      {groups.map((g) => (
        <section key={g.key}><h2>{g.key === APART ? 'Serasa, atrasadas e sem mês' : <Link to={monthHref(g.key)}>{monthLabel(g.key)}</Link>}</h2>
          <ul className="list wide">{g.list.map((i) => <Item key={i.row.id} {...i} data={data} showMonth={g.key === APART} now={now} onEdit={onEdit} onPay={onPay} />)}</ul>
        </section>
      ))}
      {!found.length && <p className="muted">Nada com estes filtros.</p>}
    </>
  );
}

export default function Financas() {
  const { areas } = useSession();
  const [params] = useSearchParams();
  const finance = useFinance();
  const [editing, setEditing] = useState(null); // { table, row }, { table, month } ou { table, month, shopping }
  const [note, setNote] = useState('');
  useEffect(() => { if (!note) return undefined; const t = setTimeout(() => setNote(''), 4000); return () => clearTimeout(t); }, [note]);
  const navigate = useNavigate();
  const area = areas.financas;
  if (!area) return <Navigate to="/areas" replace />;
  const { data, error, load, reload, pay, unreceive } = finance;
  const [settling, setSettling] = useState(null); // { table, row, paid }: falta dizer a conta
  const now = today();
  const Icon = ICONS[area.icon] || ICONS.areas;
  // Tocar em uma lista de compras abre os itens dela
  const edit = (i) => (i.row?.shopping && !i.form ? navigate(`${BASE}/compras/${i.row.id}`) : setEditing(i));
  // Com contas cadastradas, pagar e receber perguntam de qual conta. Desmarcar devolve o dinheiro sozinho
  const settle = (row, table = 'debts') => {
    const link = data.links.find((l) => l.item === row.id);
    if (table === 'incomes') { if (link) unreceive(link); else setSettling({ table, row }); }
    else if (row.status !== 'Pago' && data.wallets.length) setSettling({ table, row });
    else pay(row);
  };
  const screen = (Screen) => (!data ? !error && <p className="muted">Carregando…</p> : <Screen data={data} now={now} onEdit={edit} onPay={settle} onNote={setNote} onReload={reload} />);
  const empty = data && !data.wallets.length && !data.debts.length && !data.incomes.length;
  return (
    <div className="fin" style={{ '--area': area.color }}>
      <header className="fin-head"><Icon aria-hidden size={28} /><h1>{area.name}</h1></header>
      <nav className="tabs fin-tabs" aria-label={area.name}>{TABS.map(([to, label]) => <NavLink key={to} to={to} data-guide={`fin-${to.split('/').pop()}`} end={!/compras|carteira/.test(to)}>{label}</NavLink>)}</nav>
      {error && <p role="alert" className="error">{error} <button type="button" className="link" onClick={reload}>Tentar de novo</button></p>}
      {empty && <p className="muted">Nada por aqui ainda. Crie a primeira dívida ou receita, ou <Link to={`${BASE}/planilha`}>traga da planilha</Link>.</p>}
      <Routes>
        {/* Avisos e atalhos antigos apontam para ?aba= */}
        <Route index element={params.get('aba') ? <Navigate to={`${BASE}/antigos?aba=${encodeURIComponent(params.get('aba'))}`} replace /> : screen(Month)} />
        <Route path="resumo" element={screen(Summary)} />
        <Route path="lista" element={screen(Everything)} />
        <Route path="carteira" element={screen(Wallet)} />
        <Route path="carteira/:id" element={screen(WalletPage)} />
        <Route path="categorias" element={screen(Categories)} />
        <Route path="compras" element={screen(Shopping)} />
        <Route path="compras/:id" element={screen(ShoppingList)} />
        <Route path="planilha" element={<><ImportarFinancas data={data} load={load} />
          <Link to={`${BASE}/antigos`} className="fin-old">Registros antigos</Link></>} />
        <Route path="antigos" element={<><Link to={`${BASE}/planilha`} className="back"><ArrowLeft aria-hidden size={18} /> Voltar</Link><p className="muted">Tópicos, contas e lançamentos de antes. Eles não entram nas contas das outras abas.</p><Area fixed="financas" /></>} />
        <Route path="*" element={<Navigate to={BASE} replace />} />
      </Routes>
      {settling && <SettleForm {...settling} key={settling.row.id} wallets={data.wallets} onClose={() => setSettling(null)} onSkip={() => { setSettling(null); pay(settling.row); }} onDone={({ text }) => { setSettling(null); setNote(text); reload(); }} />}
      {note && <p role="status" className="notice fin-note">{note}</p>}
      {editing && <FinanceForm {...editing} data={data} onClose={() => setEditing(null)} onSaved={(text, saved, paid) => { setEditing(null); if (paid?.id && data.wallets.length) setSettling({ table: 'debts', row: paid, paid: true }); setNote(text); reload(); if (saved?.shopping) navigate(`${BASE}/compras/${saved.id}`); if (text === 'Apagado.' && editing.row.shopping) navigate(`${BASE}/compras`, { replace: true }); }} />}
    </div>
  );
}
