import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Check, Copy, Pencil, Plus, ShoppingCart, Trash2 } from 'lucide-react';
import { api } from '../lib/api.js';
import { addMonths, cents, isMonth, itemTotal, listSummary, monthLabel, quantityText, readQuantity, real } from '../lib/finance.js';
import { readMoney } from '../lib/financeImport.js';
import { useConfirm } from './Confirm.jsx';
import { financeError } from './FinanceForm.jsx';

const BASE = '/area/financas/compras';
const where = (d) => (isMonth(d.due) ? monthLabel(d.due) : d.due || 'Sem mês');
const value = (s) => (s.count > s.blank ? real(s.total) : 'Sem valor');
const money = (text) => { try { return readMoney(text.trim().replace(/^(\d+)\.(\d{1,2})$/, '$1,$2')); } catch { throw new Error('Escreva o preço como 12,90, ou deixe vazio se ainda não souber.'); } };

// Cada lista é uma dívida (debts.shopping), então já está em todas as contas de Finanças
export function Shopping({ data, now, onEdit }) {
  const lists = data.debts.filter((d) => d.shopping).sort((a, b) => (b.due || '').localeCompare(a.due || '') || b.created_at.localeCompare(a.created_at));
  const show = (title, rows) => rows.length > 0 && (
    <section><h2>{title}</h2>
      <ul className="list wide">{rows.map((d) => {
        const s = listSummary(data.items.filter((i) => i.debt_id === d.id));
        return (
          <li key={d.id} className={d.status === 'Pago' ? 'fin-paid' : undefined}>
            <ShoppingCart aria-hidden size={22} />
            <Link className="row" to={`${BASE}/${d.id}`}><strong>{d.title}</strong><small>{where(d)} · {s.count ? `${s.done} de ${s.count} no carrinho` : 'sem itens'}</small></Link>
            <span className="fin-value">{value(s)}</span>
          </li>
        );
      })}</ul>
    </section>
  );
  return (
    <>
      <p className="muted">A soma de cada lista entra sozinha nas dívidas do mês. Não precisa lançar de novo.</p>
      <div className="fin-add"><button type="button" className="btn" onClick={() => onEdit({ table: 'debts', month: now.slice(0, 7), shopping: true })}><Plus aria-hidden size={20} /> Nova lista</button></div>
      {!lists.length && <p className="muted">Nenhuma lista ainda. Uma lista por mês costuma bastar: dá para copiar para o mês seguinte.</p>}
      {show('Para comprar', lists.filter((d) => d.status !== 'Pago'))}
      {show('Pagas', lists.filter((d) => d.status === 'Pago'))}
    </>
  );
}

function EditItem({ item, onClose, run }) {
  const [v, setV] = useState({ title: item.title, quantity: quantityText(item.quantity), price: (item.price ?? '').replace('.', ',') });
  const [error, setError] = useState('');
  const ref = useRef(null);
  useEffect(() => { ref.current.showModal(); }, []);
  const field = (name) => ({ value: v[name], onChange: (e) => { setError(''); setV({ ...v, [name]: e.target.value }); } });
  const submit = async (e) => {
    e.preventDefault();
    let next;
    try { next = { title: v.title.trim(), quantity: readQuantity(v.quantity), price: money(v.price) }; if (!next.title) throw new Error('Dê um nome.'); } catch (err) { setError(err.message); return; }
    if (await run(() => api.update('debt_items', item.id, next))) onClose();
  };
  return (
    <dialog ref={ref} onClose={onClose} aria-label="Item da lista">
      <form onSubmit={submit}>
        <h2>Editar item</h2>
        <label><span>Item</span><input type="text" required maxLength={200} autoComplete="off" {...field('title')} /></label>
        <div className="times">
          <label><span>Quantidade</span><input type="text" inputMode="decimal" autoComplete="off" maxLength={10} {...field('quantity')} /></label>
          <label><span>Preço de cada (R$)</span><input type="text" inputMode="decimal" autoComplete="off" maxLength={16} placeholder="Ainda não sei" {...field('price')} /></label>
        </div>
        {error && <p role="alert" className="error">{error}</p>}
        <div className="actions"><button type="button" className="btn ghost" onClick={onClose}>Fechar</button><button className="btn">Salvar</button></div>
      </form>
    </dialog>
  );
}

const EMPTY = { title: '', quantity: '', price: '' };
export function ShoppingList({ data, now, onEdit, onPay, onNote, onReload }) {
  const { id } = useParams();
  const navigate = useNavigate();
  const [v, setV] = useState(EMPTY);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(null);
  const [confirm, confirmModal] = useConfirm();
  const first = useRef(null);
  const row = data.debts.find((d) => d.id === id && d.shopping);
  const back = <Link to={BASE} className="back"><ArrowLeft aria-hidden size={18} /> Compras</Link>;
  // Logo depois de criar, a leitura nova ainda está chegando
  if (!row) return <>{back}<p className="muted">Lista não encontrada. Se ela acabou de ser criada, espere um instante.</p></>;
  const items = data.items.filter((i) => i.debt_id === id);
  const s = listSummary(items);
  const paid = row.status === 'Pago';
  const next = addMonths(isMonth(row.due) ? row.due : now.slice(0, 7), 1);

  const run = async (work) => {
    setBusy(true); setError('');
    let ok = true;
    try { await work(); } catch (e) { ok = false; setError(financeError(e)); }
    await onReload();
    setBusy(false);
    return ok;
  };
  const add = async (e) => {
    e.preventDefault();
    if (!v.title.trim()) return;
    let item;
    try { item = { debt_id: id, title: v.title.trim(), quantity: readQuantity(v.quantity), price: money(v.price) }; } catch (err) { setError(err.message); return; }
    if (await run(() => api.insert('debt_items', item))) { setV(EMPTY); first.current?.focus(); }
  };
  const field = (name) => ({ value: v[name], onChange: (e) => setV({ ...v, [name]: e.target.value }) });
  const copy = async () => {
    if (data.debts.some((d) => d.shopping && d.due === next && d.title === row.title) && !(await confirm({ title: 'Copiar de novo?', text: `“${row.title}” já existe em ${monthLabel(next)}.`, action: 'Copiar mesmo assim' }))) return;
    let made;
    if (await run(async () => { made = await api.rpc('shopping_copy', { p_id: id, p_month: next }); })) { onNote(`Copiada para ${monthLabel(next)}.`); navigate(`${BASE}/${made}`); }
  };
  const remove = async (i) => { if (await confirm({ title: `Apagar "${i.title}"?`, text: 'Ele sai da lista e da soma.', action: 'Apagar' })) run(() => api.remove('debt_items', i.id)); };

  return (
    <>
      {back}
      <div className="panel">
        <h2>{row.title}</h2>
        <dl className="fin-numbers">
          <div><dt>Total da lista</dt><dd>{value(s)}</dd><small>{paid ? 'Paga' : 'Falta pagar'} · {where(row)}</small></div>
          <div><dt>No carrinho</dt><dd>{real(s.got)}</dd><small>{s.done} de {s.count} {s.count === 1 ? 'item' : 'itens'}</small></div>
        </dl>
        {s.count > 0 && <div className="shop-bar" aria-hidden><i style={{ width: `${(s.done / s.count) * 100}%` }} /></div>}
        {s.blank > 0 && <small>{s.blank === 1 ? '1 item ainda está sem preço' : `${s.blank} itens ainda estão sem preço`}, então o total está incompleto.</small>}
        <div className="shop-actions">
          <button type="button" className="btn" disabled={busy} onClick={() => onPay(row)}><Check aria-hidden size={20} /> {paid ? 'Marcar como não paga' : 'Marcar como paga'}</button>
          <button type="button" className="btn ghost" disabled={busy} onClick={() => onEdit({ table: 'debts', row, form: true })}><Pencil aria-hidden size={18} /> Editar</button>
          <button type="button" className="btn ghost" disabled={busy || !s.count} onClick={copy}><Copy aria-hidden size={18} /> Copiar para {monthLabel(next)}</button>
        </div>
      </div>
      <form className="shop-new" onSubmit={add}>
        <input ref={first} type="text" aria-label="Item" placeholder="Adicionar item" maxLength={200} autoComplete="off" {...field('title')} />
        <input type="text" inputMode="decimal" aria-label="Quantidade" placeholder="Qtd." maxLength={10} autoComplete="off" {...field('quantity')} />
        <input type="text" inputMode="decimal" aria-label="Preço de cada, em reais" placeholder="Preço" maxLength={16} autoComplete="off" {...field('price')} />
        <button className="btn" aria-label="Adicionar" disabled={busy}><Plus aria-hidden /></button>
      </form>
      {error && <p role="alert" className="error">{error}</p>}
      {!items.length && <p className="muted">Lista vazia. Preço é opcional: preencha quando souber.</p>}
      <ul className="list wide">
        {[...items].sort((a, b) => a.done - b.done).map((i) => (
          <li key={i.id} className={i.done ? 'fin-paid' : undefined}>
            <button type="button" className="box" aria-pressed={i.done} aria-label={`${i.done ? 'Tirar do carrinho' : 'Pôr no carrinho'}: ${i.title}`} disabled={busy} onClick={() => run(() => api.update('debt_items', i.id, { done: !i.done }))}><Check aria-hidden size={18} opacity={i.done ? 1 : 0.25} /></button>
            <button type="button" className="row" onClick={() => setEditing(i)}><strong>{i.title}</strong><small>{quantityText(i.quantity)}{cents(i.price) === null ? '' : ` × ${real(cents(i.price))}`}</small></button>
            <span className="fin-value">{itemTotal(i) === null ? 'Sem preço' : real(itemTotal(i))}</span>
            <span className="tools"><button type="button" className="danger" aria-label={`Apagar ${i.title}`} title="Apagar" disabled={busy} onClick={() => remove(i)}><Trash2 aria-hidden size={18} /></button></span>
          </li>
        ))}
      </ul>
      {editing && <EditItem item={editing} run={run} onClose={() => setEditing(null)} />}
      {confirmModal}
    </>
  );
}
