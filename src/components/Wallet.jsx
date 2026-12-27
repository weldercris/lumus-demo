import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowDownLeft, ArrowLeft, ArrowLeftRight, ArrowUpRight, Banknote, ChevronRight, Landmark, Pencil, PiggyBank, Plus, Scale, Trash2, TrendingUp, Utensils } from 'lucide-react';
import { api } from '../lib/api.js';
import { BANKS, bankColor, inkOn } from '../lib/banks.js';
import { byDate, cents, FOOD, itemsTotal, monthLabel, moveEffect, real, signed, WALLET_KINDS, walletsTotal } from '../lib/finance.js';
import { fmtDate, today } from '../lib/scope.js';
import Attachments, { useRecordFiles } from './Attachments.jsx';
import { useConfirm } from './Confirm.jsx';
import { financeError, readAmount } from './FinanceForm.jsx';

const BASE = '/area/financas/carteira';
const PAGE = 50;
const LAST = 'lumus-conta'; // última conta usada, para já vir escolhida
const ICON = { 'Conta corrente': Landmark, 'Poupança': PiggyBank, Dinheiro: Banknote, Vale: Utensils, Investimento: TrendingUp };
const lastUsed = () => { try { return localStorage.getItem(LAST); } catch { return null; } };
const keepLast = (id) => { try { localStorage.setItem(LAST, id); } catch { /* sem espaço: a primeira conta vem escolhida */ } };
const pickWallet = (wallets, like) => (like && wallets.find((w) => w.kind === like)?.id) || wallets.find((w) => w.id === lastUsed())?.id || wallets[0]?.id;

const Mark = ({ w }) => { const Icon = ICON[w.kind] || Landmark; const color = bankColor(w); return <span className="wallet-mark" style={{ background: color, color: inkOn(color) }}><Icon aria-hidden size={20} /></span>; };
const Money = ({ value }) => <span className={value < 0 ? 'minus' : undefined}>{real(value)}</span>;
const WalletSelect = ({ label, wallets, ...props }) => (
  <label><span>{label}</span><select {...props}>{wallets.map((w) => <option key={w.id} value={w.id}>{w.title} ({real(signed(w.balance))})</option>)}</select></label>
);

// Janela com formulário: abre, mostra o erro e trava enquanto grava. submit devolve o texto do aviso
function Sheet({ title, action = 'Salvar', onClose, onDone, submit, small, files, left, children }) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const ref = useRef(null);
  useEffect(() => { ref.current.showModal(); }, []);
  const run = async (work) => {
    setBusy(true); setError('');
    try { onDone(await work()); } catch (e) { setError(financeError(e)); setBusy(false); }
  };
  return (
    <dialog ref={ref} className={small ? 'confirm' : undefined} onClose={onClose} aria-label={title}>
      <form onSubmit={(e) => { e.preventDefault(); run(submit); }} onPaste={files?.onPaste} onChange={() => setError('')}>
        <h2>{title}</h2>
        <fieldset disabled={busy} className={small ? 'one' : undefined}>{children}</fieldset>
        {files && <Attachments files={files} />}
        {error && <p role="alert" className="error">{error}</p>}
        <div className="actions">
          {left?.(run, busy)}
          <button type="button" className="btn ghost" onClick={() => ref.current.close()}>Fechar</button>
          <button className="btn" disabled={busy || files?.reading}>{action}</button>
        </div>
      </form>
    </dialog>
  );
}

function WalletForm({ row, onClose, onDone }) {
  const [v, setV] = useState({ title: row?.title ?? '', bank: row?.bank ?? '', kind: row?.kind ?? WALLET_KINDS[0], in_total: row?.in_total ?? true, notes: row?.notes ?? '', opening: '', minus: false });
  const files = useRecordFiles('wallets', row);
  const made = useRef(row);
  const [confirm, confirmModal] = useConfirm();
  const field = (name) => ({ value: v[name], onChange: (e) => setV({ ...v, [name]: e.target.value }) });
  const save = async () => {
    const next = { title: v.title.trim(), bank: v.bank.trim() || null, kind: v.kind, in_total: v.in_total, notes: v.notes.trim() || null };
    if (!next.title) throw new Error('Dê um nome.');
    if (made.current) await api.update('wallets', made.current.id, next);
    else { const opening = readAmount(v.opening) ?? '0.00'; made.current = await api.insert('wallets', { ...next, opening: v.minus && cents(opening) ? `-${opening}` : opening }); }
    await files.commit(made.current.id);
    return { text: row ? 'Alterado.' : 'Conta criada.' };
  };
  const remove = async (run) => {
    if (await confirm({ title: `Apagar "${row.title}"?`, text: 'O extrato dela vai junto e não dá para desfazer. As outras contas e as dívidas pagas não mudam.', action: 'Apagar' })) run(async () => { await api.remove('wallets', row.id); return { text: 'Conta apagada.', gone: true }; });
  };
  return (
    <>
      <Sheet title={row ? 'Editar conta' : 'Nova conta'} onClose={onClose} onDone={onDone} submit={save} files={files}
        left={row && ((run, busy) => <button type="button" className="link danger" disabled={busy} onClick={() => remove(run)}><Trash2 aria-hidden size={18} /> Apagar</button>)}>
        <label><span>Nome</span><input type="text" required maxLength={60} autoComplete="off" placeholder="Conta do dia a dia" {...field('title')} /></label>
        <label><span>Banco</span><input type="text" maxLength={60} autoComplete="off" list="bancos" placeholder="Nubank, Itaú, Caixa…" {...field('bank')} /><datalist id="bancos">{Object.keys(BANKS).map((b) => <option key={b} value={b} />)}</datalist></label>
        <label><span>Tipo</span><select value={v.kind} onChange={(e) => setV({ ...v, kind: e.target.value, ...(!row && { in_total: e.target.value !== 'Vale' }) })}>{WALLET_KINDS.map((k) => <option key={k}>{k}</option>)}</select></label>
        {!row && <label><span>Saldo hoje (R$)</span><input type="text" inputMode="decimal" maxLength={16} autoComplete="off" placeholder="0,00" {...field('opening')} /></label>}
        <label className="inline"><input type="checkbox" checked={v.in_total} onChange={(e) => setV({ ...v, in_total: e.target.checked })} /> Somar no saldo total</label>
        {!row && <label className="inline"><input type="checkbox" checked={v.minus} onChange={(e) => setV({ ...v, minus: e.target.checked })} /> A conta está no negativo</label>}
        <label className="wide"><span>Observação</span><textarea rows="2" maxLength={2000} {...field('notes')} /></label>
      </Sheet>
      {confirmModal}
    </>
  );
}

const TYPES = [['out', 'Saída'], ['in', 'Entrada'], ['both', 'Transferência']];
const typeOf = (m) => (m.from_id && m.to_id ? 'both' : m.to_id ? 'in' : 'out');
// type: out, in ou both em um movimento novo. row: o que está sendo editado
function MoveForm({ row, type: first, wallet, wallets, onClose, onDone }) {
  const type = row ? typeOf(row) : first;
  const start = wallet || pickWallet(wallets);
  const [v, setV] = useState({ title: row?.title ?? '', amount: (row?.amount ?? '').replace('.', ','), date: row?.date ?? today(), notes: row?.notes ?? '',
    from: row?.from_id ?? start, to: row?.to_id ?? (type === 'both' ? wallets.find((w) => w.id !== start)?.id : start) });
  const files = useRecordFiles('wallet_moves', row);
  const made = useRef(row);
  const [confirm, confirmModal] = useConfirm();
  const linked = row && (row.debt_id || row.income_id);
  const field = (name) => ({ value: v[name], onChange: (e) => setV({ ...v, [name]: e.target.value }) });
  const save = async () => {
    const amount = readAmount(v.amount);
    if (!cents(amount)) throw new Error('Escreva o valor.');
    if (type === 'both' && v.from === v.to) throw new Error('Escolha duas contas diferentes.');
    const title = v.title.trim() || (type === 'both' ? 'Transferência' : '');
    if (!title) throw new Error('Diga o que foi.');
    const next = { title, amount, date: v.date, notes: v.notes.trim() || null, from_id: type === 'in' ? null : v.from, to_id: type === 'out' ? null : v.to };
    made.current = made.current ? await api.update('wallet_moves', made.current.id, next) : await api.insert('wallet_moves', next);
    keepLast(next.from_id || next.to_id);
    await files.commit(made.current.id);
    return { text: row ? 'Alterado.' : 'Lançado.' };
  };
  const remove = async (run) => {
    const text = `O saldo volta ao que era.${row.debt_id ? ' A dívida continua marcada como paga.' : row.income_id ? ' A receita deixa de aparecer como recebida.' : ''}`;
    if (await confirm({ title: `Apagar "${row.title}"?`, text, action: 'Apagar' })) run(async () => { await api.remove('wallet_moves', row.id); return { text: 'Apagado.' }; });
  };
  const name = Object.fromEntries(TYPES)[type].toLowerCase();
  return (
    <>
      <Sheet title={`${row ? 'Editar' : 'Nova'} ${name}`} onClose={onClose} onDone={onDone} submit={save} files={files}
        left={row && ((run, busy) => <button type="button" className="link danger" disabled={busy} onClick={() => remove(run)}><Trash2 aria-hidden size={18} /> Apagar</button>)}>
        <label><span>Valor (R$)</span><input type="text" inputMode="decimal" required maxLength={16} autoComplete="off" autoFocus={!row} placeholder="0,00" {...field('amount')} /></label>
        <label><span>{type === 'both' ? 'Descrição (opcional)' : 'O que foi'}</span><input type="text" required={type !== 'both'} maxLength={200} autoComplete="off" placeholder={type === 'both' ? 'Transferência' : type === 'in' ? 'Pix recebido' : 'Padaria'} {...field('title')} /></label>
        {type !== 'in' && <WalletSelect label={type === 'both' ? 'Sai de' : 'Conta'} wallets={wallets} {...field('from')} />}
        {type !== 'out' && <WalletSelect label={type === 'both' ? 'Vai para' : 'Conta'} wallets={wallets} {...field('to')} />}
        <label><span>Data</span><input type="date" required min="1900-01-01" max={today()} {...field('date')} /></label>
        <label className="wide"><span>Observação</span><textarea rows="2" maxLength={2000} {...field('notes')} /></label>
        {linked && <small className="wide">Lançado ao marcar {row.debt_id ? 'a dívida como paga' : 'a receita como recebida'}. Mudar o valor aqui não muda o valor em Finanças.</small>}
      </Sheet>
      {confirmModal}
    </>
  );
}

function AdjustForm({ wallet, onClose, onDone }) {
  const now = signed(wallet.balance);
  const [value, setValue] = useState('');
  const [minus, setMinus] = useState(now < 0);
  const save = async () => {
    const amount = readAmount(value);
    if (amount === null) throw new Error('Escreva o saldo que aparece no banco.');
    await api.rpc('wallet_adjust', { p_wallet: wallet.id, p_balance: `${minus && cents(amount) ? '-' : ''}${amount}`, p_date: today() });
    return { text: 'Saldo acertado.' };
  };
  return (
    <Sheet title="Acertar saldo" action="Acertar" small onClose={onClose} onDone={onDone} submit={save}>
      <p className="muted">No Lumus, {wallet.title} está com {real(now)}. Se o banco mostra outro valor, a diferença entra no extrato como ajuste.</p>
      <label><span>Saldo no banco (R$)</span><input type="text" inputMode="decimal" required autoFocus maxLength={16} autoComplete="off" placeholder="0,00" value={value} onChange={(e) => setValue(e.target.value)} /></label>
      <label className="inline"><input type="checkbox" checked={minus} onChange={(e) => setMinus(e.target.checked)} /> Está no negativo</label>
    </Sheet>
  );
}

// Pagar uma dívida ou receber uma receita, escolhendo a conta. paid: já está marcada como paga, só falta a conta
export function SettleForm({ table, row, paid, wallets, onClose, onDone, onSkip }) {
  const debt = table === 'debts';
  const [v, setV] = useState({ wallet: pickWallet(wallets, !debt && row.kind === FOOD && 'Vale'), amount: (row.amount ?? '').replace('.', ','), date: today() });
  const field = (name) => ({ value: v[name], onChange: (e) => setV({ ...v, [name]: e.target.value }) });
  const save = async () => {
    const amount = readAmount(v.amount);
    if (!cents(amount)) throw new Error('Escreva o valor.');
    await api.rpc('wallet_settle', { p_table: table, p_id: row.id, p_wallet: v.wallet, p_amount: amount, p_date: v.date });
    keepLast(v.wallet);
    return { text: `${debt ? 'Saiu de' : 'Entrou em'} ${wallets.find((w) => w.id === v.wallet).title}.` };
  };
  return (
    <Sheet title={`${debt ? 'Pagar' : 'Receber'}: ${row.title}`} action={debt ? 'Pagar' : 'Receber'} small onClose={onClose} onDone={onDone} submit={save}>
      <WalletSelect label={debt ? 'Saiu de qual conta?' : 'Entrou em qual conta?'} wallets={wallets} {...field('wallet')} />
      <div className="times">
        <label><span>Valor (R$)</span><input type="text" inputMode="decimal" required maxLength={16} autoComplete="off" {...field('amount')} /></label>
        <label><span>Data</span><input type="date" required min="1900-01-01" max={today()} {...field('date')} /></label>
      </div>
      {debt && !paid && <button type="button" className="link" onClick={onSkip}>Só marcar como paga, sem mexer em conta</button>}
    </Sheet>
  );
}

function Statement({ data, wallet, onOpen }) {
  const [moves, setMoves] = useState(null);
  const [limit, setLimit] = useState(PAGE);
  const [error, setError] = useState('');
  useEffect(() => {
    let live = true; // trocar de conta não pode mostrar o extrato da anterior
    api.rpc('wallet_statement', { p_wallet: wallet || null, p_limit: limit + 1 }).then((l) => { if (live) { setMoves(l); setError(''); } }).catch((e) => { if (live) setError(financeError(e)); });
    return () => { live = false; };
  }, [wallet, limit, data]);
  const name = (id) => data.wallets.find((w) => w.id === id)?.title || 'Outra conta';
  if (error) return <p role="alert" className="error">{error}</p>;
  if (!moves) return <p className="muted">Carregando…</p>;
  if (!moves.length) return <p className="muted">Nenhum movimento ainda.</p>;
  return (
    <>
      {byDate(moves.slice(0, limit)).map((d) => (
        <div key={d.date} className="wallet-day"><h3>{d.date === today() ? 'Hoje' : fmtDate(d.date)}</h3>
          <ul className="list">{d.list.map((m) => {
            const type = typeOf(m); const effect = moveEffect(m, wallet);
            const Icon = type === 'both' ? ArrowLeftRight : type === 'in' ? ArrowDownLeft : ArrowUpRight;
            const info = [type === 'both' ? `${name(m.from_id)} → ${name(m.to_id)}` : !wallet && name(m.from_id || m.to_id), m.debt_id && 'dívida', m.income_id && 'receita', m.notes].filter(Boolean).join(' · ');
            return (
              <li key={m.id}><Icon aria-hidden size={20} className={effect > 0 ? 'plus' : undefined} />
                <button type="button" className="row" onClick={() => onOpen({ form: 'move', row: m })}><strong>{m.title}</strong>{info && <small>{info}</small>}</button>
                <span className={effect > 0 ? 'fin-value plus' : 'fin-value'}>{effect > 0 ? '+ ' : effect < 0 ? '− ' : ''}{real(cents(m.amount))}</span>
              </li>
            );
          })}</ul>
        </div>
      ))}
      {moves.length > limit && <button type="button" className="btn ghost" onClick={() => setLimit(limit + PAGE)}>Mostrar mais</button>}
    </>
  );
}

const Actions = ({ wallet, many, onOpen, children }) => (
  <div className="wallet-actions" data-guide="carteira-lancar">
    <button type="button" className="btn" onClick={() => onOpen({ form: 'move', type: 'out', wallet })}><ArrowUpRight aria-hidden size={20} /> Saída</button>
    <button type="button" className="btn" onClick={() => onOpen({ form: 'move', type: 'in', wallet })}><ArrowDownLeft aria-hidden size={20} /> Entrada</button>
    {many && <button type="button" className="btn ghost" onClick={() => onOpen({ form: 'move', type: 'both', wallet })}><ArrowLeftRight aria-hidden size={20} /> Transferir</button>}
    {children}
  </div>
);
function useForms({ data, onNote, onReload, onGone }) {
  const [open, setOpen] = useState(null);
  const shared = { onClose: () => setOpen(null), onDone: ({ text, gone }) => { setOpen(null); onNote(text); onReload(); if (gone) onGone?.(); } };
  const form = open && (open.form === 'wallet' ? <WalletForm row={open.row} {...shared} /> : open.form === 'adjust' ? <AdjustForm wallet={open.wallet} {...shared} /> : <MoveForm {...open} wallets={data.wallets} {...shared} />);
  return [setOpen, form];
}

export function Wallet({ data, now, onNote, onReload }) {
  const [onOpen, form] = useForms({ data, onNote, onReload });
  const { wallets } = data;
  const total = walletsTotal(wallets);
  const month = now.slice(0, 7);
  const { open } = itemsTotal(data.debts.filter((d) => d.due === month).map((row) => ({ table: 'debts', row })));
  const out = wallets.filter((w) => !w.in_total);
  const add = <button type="button" className={wallets.length ? 'wallet-card add' : 'btn'} data-guide="carteira-nova" onClick={() => onOpen({ form: 'wallet' })}><Plus aria-hidden size={20} /> Nova conta</button>;
  return (
    <>
      {!wallets.length ? <div className="panel wallet-empty"><h2>Suas contas em um lugar só</h2><p>Cadastre cada banco, a poupança ou o dinheiro da carteira com o saldo de hoje. Depois, ao marcar uma dívida como paga, escolha de qual conta saiu e o saldo se ajusta sozinho.</p>{add}</div> : <>
        <div className="panel wallet-hero">
          <span>Saldo total</span><strong>{real(total)}</strong>
          <p>{open ? <>Falta pagar em {monthLabel(month)}: {real(open)}. {total >= open ? `Pagando tudo, sobram ${real(total - open)}.` : `Para pagar tudo, faltam ${real(open - total)}.`}</> : `Nada a pagar em ${monthLabel(month)}.`}</p>
          {out.length > 0 && <small>Fora do total: {out.map((w) => w.title).join(', ')}</small>}
        </div>
        <Actions many={wallets.length > 1} onOpen={onOpen} />
        <section><h2>Contas</h2>
          <div className="wallet-cards">{wallets.map((w) => (
            <Link key={w.id} className="wallet-card" to={`${BASE}/${w.id}`}><Mark w={w} /><span><strong>{w.title}</strong><small>{[w.bank, w.kind].filter(Boolean).join(' · ')}</small></span><b><Money value={signed(w.balance)} /></b><ChevronRight aria-hidden size={18} /></Link>
          ))}{add}</div>
        </section>
        <section><h2>Últimos movimentos</h2><Statement data={data} onOpen={onOpen} /></section>
      </>}
      {form}
    </>
  );
}

export function WalletPage({ data, onNote, onReload }) {
  const { id } = useParams();
  const navigate = useNavigate();
  const [onOpen, form] = useForms({ data, onNote, onReload, onGone: () => navigate(BASE, { replace: true }) });
  const w = data.wallets.find((x) => x.id === id);
  const back = <Link to={BASE} className="back"><ArrowLeft aria-hidden size={18} /> Carteira</Link>;
  if (!w) return <>{back}<p className="muted">Conta não encontrada.</p>{form}</>;
  return (
    <>
      {back}
      <div className="panel wallet-top"><Mark w={w} /><div><h2>{w.title}</h2><small>{[w.bank, w.kind, !w.in_total && 'fora do saldo total'].filter(Boolean).join(' · ')}</small></div><strong><Money value={signed(w.balance)} /></strong>{w.notes && <p>{w.notes}</p>}</div>
      <Actions wallet={id} many={data.wallets.length > 1} onOpen={onOpen}>
        <button type="button" className="btn ghost" onClick={() => onOpen({ form: 'adjust', wallet: w })}><Scale aria-hidden size={18} /> Acertar saldo</button>
        <button type="button" className="btn ghost" onClick={() => onOpen({ form: 'wallet', row: w })}><Pencil aria-hidden size={18} /> Editar</button>
      </Actions>
      <section><h2>Extrato</h2><Statement key={id} data={data} wallet={id} onOpen={onOpen} />
        {signed(w.opening) !== 0 && <small>Saldo no cadastro da conta: {real(signed(w.opening))}</small>}</section>
      {form}
    </>
  );
}
