import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Check, Plus, Trash2 } from 'lucide-react';
import { api } from '../lib/api.js';
import { colorOf, COLORS, freeColor } from '../lib/finance.js';
import { useConfirm } from './Confirm.jsx';
import { financeError } from './FinanceForm.jsx';

export const NEW_CATEGORY = 'nova';
export const categoryError = (e) => (e?.code === '23505' ? 'Já existe uma categoria com esse nome.' : financeError(e));

// Campo dos formulários de dívida e receita. "Nova categoria" abre o nome ali mesmo
export function CategoryField({ categories, value, name, onChange, onName }) {
  return (
    <>
      <label><span>Categoria</span><select value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">Sem categoria</option>
        {categories.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
        <option value={NEW_CATEGORY}>+ Nova categoria</option>
      </select></label>
      {value === NEW_CATEGORY && <label><span>Nome da categoria</span><input type="text" required autoFocus maxLength={60} autoComplete="off" value={name} onChange={(e) => onName(e.target.value)} /></label>}
    </>
  );
}

function CategoryForm({ row, data, onClose, onDone }) {
  const [title, setTitle] = useState(row?.title ?? '');
  const [color, setColor] = useState(row ? colorOf(data.categories, row) : freeColor(data.categories));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirm, confirmModal] = useConfirm();
  const ref = useRef(null);
  useEffect(() => { ref.current.showModal(); }, []);
  const run = async (work, text) => { setBusy(true); setError(''); try { await work(); onDone(text); } catch (e) { setError(categoryError(e)); setBusy(false); } };
  const submit = (e) => {
    e.preventDefault();
    const next = { title: title.trim(), color };
    if (!next.title) { setError('Dê um nome.'); return; }
    run(() => (row ? api.update('finance_categories', row.id, next) : api.insert('finance_categories', next)), row ? 'Alterado.' : 'Categoria criada.');
  };
  const remove = async () => { if (await confirm({ title: `Apagar "${row.title}"?`, text: 'As dívidas e receitas dela continuam, sem categoria.', action: 'Apagar' })) run(() => api.remove('finance_categories', row.id), 'Apagado.'); };
  return (
    <>
      <dialog ref={ref} className="confirm" onClose={onClose} aria-label="Categoria">
        <form onSubmit={submit}>
          <h2>{row ? 'Editar categoria' : 'Nova categoria'}</h2>
          <label><span>Nome</span><input type="text" required autoFocus maxLength={60} autoComplete="off" placeholder="Moradia, mercado, salário…" value={title} onChange={(e) => { setError(''); setTitle(e.target.value); }} /></label>
          <div className="group" role="radiogroup" aria-label="Cor"><span>Cor no gráfico</span>
            <div className="cat-colors">{COLORS.map((c, i) => <button key={c} type="button" role="radio" aria-checked={c === color} aria-label={`Cor ${i + 1}`} style={{ background: c }} onClick={() => setColor(c)}>{c === color && <Check aria-hidden size={20} />}</button>)}</div>
          </div>
          {error && <p role="alert" className="error">{error}</p>}
          <div className="actions">
            {row && <button type="button" className="link danger" disabled={busy} onClick={remove}><Trash2 aria-hidden size={18} /> Apagar</button>}
            <button type="button" className="btn ghost" onClick={() => ref.current.close()}>Fechar</button>
            <button className="btn" disabled={busy}>Salvar</button>
          </div>
        </form>
      </dialog>
      {confirmModal}
    </>
  );
}

export function Categories({ data, onNote, onReload }) {
  const [editing, setEditing] = useState(null);
  const count = (c) => { const [d, i] = [data.debts, data.incomes].map((l) => l.filter((x) => x.category_id === c.id).length); return [d && `${d} ${d === 1 ? 'dívida' : 'dívidas'}`, i && `${i} ${i === 1 ? 'receita' : 'receitas'}`].filter(Boolean).join(' · ') || 'Ainda sem uso'; };
  return (
    <>
      <Link to="/area/financas" className="back"><ArrowLeft aria-hidden size={18} /> Mês</Link>
      <h2>Categorias</h2>
      <p className="muted">Servem para dívidas e receitas. Escolha a categoria ao criar ou editar cada uma, e o gráfico aparece em Hoje e em Finanças.</p>
      <button type="button" className="btn cat-new" onClick={() => setEditing({})}><Plus aria-hidden size={20} /> Nova categoria</button>
      <ul className="list wide">{data.categories.map((c) => (
        <li key={c.id}><i className="cat-dot" style={{ background: colorOf(data.categories, c) }} /><button type="button" className="row" onClick={() => setEditing({ row: c })}><strong>{c.title}</strong><small>{count(c)}</small></button>
          <Link className="link" to={`/area/financas/lista?categoria=${c.id}`}>Ver itens</Link></li>
      ))}</ul>
      {editing && <CategoryForm {...editing} data={data} onClose={() => setEditing(null)} onDone={(text) => { setEditing(null); onNote(text); onReload(); }} />}
    </>
  );
}
