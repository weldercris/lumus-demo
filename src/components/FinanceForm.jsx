import { useEffect, useRef, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { api } from '../lib/api.js';
import { addMonths, DEBT_KINDS, freeColor, INCOME_KINDS, isMonth, LATE, monthLabel, PERIODS, SERASA, series, STATUSES } from '../lib/finance.js';
import { CategoryField, categoryError, NEW_CATEGORY } from './Categories.jsx';
import { readMoney } from '../lib/financeImport.js';
import { today } from '../lib/scope.js';
import Attachments, { useRecordFiles } from './Attachments.jsx';
import { useConfirm } from './Confirm.jsx';

export const financeError = (e) => (e?.code === 'PGRST116' ? 'Este item não existe mais. A outra pessoa pode ter apagado.' : e?.message || 'Não deu certo. Tente de novo.');
// Há teclado de celular que só tem ponto. Vazio volta null
export const readAmount = (text) => { try { return readMoney((text || '').trim().replace(/^(\d+)\.(\d{1,2})$/, '$1,$2')); } catch { throw new Error('Escreva o valor como 1.234,56.'); } };
const NEW = {
  debts: { title: '', amount: '', due: '', due_date: '', period: '', status: 'Em aberto', kind: '', category_id: '', installment: '', installments: '', notes: '' },
  incomes: { title: '', amount: '', month: '', period: '', kind: 'Dinheiro', category_id: '', notes: '' },
};
const typed = (row, base) => Object.fromEntries(Object.keys(base).map((k) => [k, k === 'amount' ? (row.amount ?? '').replace('.', ',') : row[k] ?? '']));

function read(table, v) {
  const row = Object.fromEntries(Object.entries(v).map(([k, x]) => [k, String(x).trim() || null]));
  if (!row.title) throw new Error('Dê um nome.');
  row.amount = readAmount(row.amount);
  if (table === 'debts') {
    row.installment = row.installment && Number(row.installment);
    row.installments = row.installments && Number(row.installments);
    if (!row.installment !== !row.installments) throw new Error('Informe a parcela atual e o total, ou deixe as duas vazias.');
    if (row.installment > row.installments) throw new Error('A parcela atual é maior que o total.');
  }
  return row;
}

// table: debts ou incomes. row: o que está sendo editado. month: mês já escolhido em um item novo
export default function FinanceForm({ table, row, month, shopping: fresh, data, onClose, onSaved }) {
  const debt = table === 'debts';
  const shopping = Boolean(fresh || row?.shopping); // lista de compras: o valor vem dos itens
  const when = debt ? 'due' : 'month';
  const [v, setV] = useState(() => (row ? typed(row, NEW[table]) : { ...NEW[table], [when]: month, ...(fresh && { kind: 'Alimentação em dinheiro' }) }));
  const files = useRecordFiles(table, row);
  const made = useRef(null); // já gravado, se um anexo falhou depois. Em uma série, o anexo fica no primeiro mês
  const [category, setCategory] = useState(''); // nome da categoria nova
  const [added, setAdded] = useState([]); // já criada, se o resto falhou depois
  const categories = [...data.categories, ...added.filter((a) => !data.categories.some((c) => c.id === a.id))];
  const [extra, setExtra] = useState(0);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirm, confirmModal] = useConfirm();
  const ref = useRef(null);
  useEffect(() => { ref.current.showModal(); }, []);
  const set = (patch) => { setError(''); setV((o) => ({ ...o, ...patch })); };
  const field = (name, more) => ({ value: v[name], onChange: (e) => set({ [name]: e.target.value }), ...more });

  // Do mês passado a três anos à frente, e o mês que o item já tem
  const now = today().slice(0, 7);
  const months = [...new Set([...Array.from({ length: 38 }, (_, n) => addMonths(now, n - 1)), ...(isMonth(v[when]) ? [v[when]] : [])])].sort();
  const parcels = v.installment && v.installments ? Math.max(0, v.installments - v.installment) : 0;
  const repeats = row || shopping || !isMonth(v[when]) ? 0 : !debt ? 24 : parcels || (v.kind === 'Conta fixa' ? 24 : 0);
  const more = Math.min(extra, repeats);

  const save = async (work) => {
    made.current = await work() || made.current;
    await files.commit(made.current.id);
    return made.current;
  };
  const run = async (work, text) => {
    setBusy(true); setError('');
    let saved;
    try { saved = await work(); } catch (e) { setError(financeError(e)); setBusy(false); return; }
    // Marcada como paga por aqui: quem abriu pergunta de qual conta saiu
    const paid = debt && saved && v.status === 'Pago' && row?.status !== 'Pago';
    onSaved(text, fresh && saved, paid && { id: saved.id, title: v.title.trim(), amount: shopping ? row?.amount : readAmount(v.amount) });
  };
  const submit = async (e) => {
    e.preventDefault();
    let values;
    try { values = read(table, v); } catch (err) { setError(err.message); return; }
    if (v.category_id === NEW_CATEGORY) {
      const title = category.trim();
      if (!title) { setError('Dê um nome para a categoria.'); return; }
      const old = categories.find((c) => c.title.trim().toLowerCase() === title.toLowerCase());
      setBusy(true);
      try {
        const made = old || await api.insert('finance_categories', { title, color: freeColor(categories) });
        if (!old) setAdded([...added, made]);
        values.category_id = made.id;
        set({ category_id: made.id });
      } catch (err) { setError(categoryError(err)); return; } finally { setBusy(false); }
    }
    if (row) {
      // Só o que mudou: não desfaz o que a outra pessoa alterou em outro campo
      const patch = Object.fromEntries(Object.entries(values).filter(([k, x]) => !(shopping && k === 'amount') && x !== (row[k] ?? null)));
      const changed = Object.keys(patch).length > 0;
      if (!changed && !files.dirty) { ref.current.close(); return; }
      run(() => save(async () => (changed ? api.update(table, row.id, patch) : row)), 'Alterado.');
      return;
    }
    if (made.current) { run(() => save(() => api.update(table, made.current.id, shopping ? { ...values, amount: undefined } : values)), 'Criado.'); return; }
    if (fresh) { run(() => save(() => api.insert('debts', { ...values, amount: null, shopping: true })), 'Lista criada.'); return; }
    const list = series(values, more);
    const same = list.filter((n) => data[table].some((o) => o.title.trim().toLowerCase() === n.title.toLowerCase() && o[when] === n[when] && (!debt || o.installment === n.installment)));
    if (same.length && !(await confirm({ title: 'Criar de novo?', text: `“${values.title}” já existe em ${same.slice(0, 3).map((n) => (isMonth(n[when]) ? monthLabel(n[when]) : n[when] || 'sem mês')).join(', ')}${same.length > 3 ? ` e mais ${same.length - 3}` : ''}.`, action: 'Criar mesmo assim' }))) return;
    run(() => save(async () => (await api.insertMany(table, list))[0]), list.length > 1 ? `${list.length} itens criados, até ${monthLabel(list.at(-1)[when])}.` : 'Criado.');
  };
  const remove = async () => {
    const where = isMonth(row[when]) ? ` Só o de ${monthLabel(row[when])} é apagado.` : '';
    if (await confirm({ title: `Apagar "${row.title}"?`, text: `Não dá para desfazer.${where}${shopping ? ' Os itens da lista vão junto.' : ''}`, action: 'Apagar' })) run(() => api.remove(table, row.id), 'Apagado.');
  };

  const name = shopping ? 'lista de compras' : debt ? 'dívida' : 'receita';
  return (
    <>
      <dialog ref={ref} onClose={() => (made.current ? onSaved('') : onClose())} aria-label={shopping ? 'Lista de compras' : debt ? 'Dívida' : 'Receita'}>
        <form onSubmit={submit} onPaste={files.onPaste}>
          <h2>{row ? `Editar ${name}` : `Nova ${name}`}</h2>
          <fieldset disabled={busy}>
            <label className="wide"><span>{shopping ? 'Nome da lista' : debt ? 'Conta' : 'Receita'}</span><input type="text" placeholder={shopping ? 'Mercado do mês' : undefined} required maxLength={200} autoComplete="off" {...field('title')} /></label>
            <div className="times wide">
              {!shopping && <label><span>Valor (R$)</span><input type="text" inputMode="decimal" autoComplete="off" maxLength={16} placeholder="Ainda não sei" {...field('amount')} /></label>}
              <label><span>{debt ? 'Quando pagar' : 'Mês'}</span>
                <select required={!debt} {...field(when)}>
                  {debt && <><option value="">Sem mês</option><option>{LATE}</option><option>{SERASA}</option></>}
                  {months.map((m) => <option key={m} value={m}>{monthLabel(m)}</option>)}
                </select></label>
              {debt && <label><span>Vencimento</span><input type="date" min="1900-01-01" max="2199-12-31" {...field('due_date')} /></label>}
              <label><span>Período</span><select {...field('period')}><option value="">Não definido</option>{PERIODS.map((p) => <option key={p}>{p}</option>)}</select></label>
              {debt && <label><span>Situação</span><select {...field('status')}>{STATUSES.map((s) => <option key={s}>{s}</option>)}</select></label>}
              <label><span>Tipo</span><select {...field('kind')}>{debt && <option value="">Sem tipo</option>}{(debt ? DEBT_KINDS : INCOME_KINDS).map((k) => <option key={k}>{k}</option>)}</select></label>
              <CategoryField categories={categories} value={v.category_id} name={category} onChange={(x) => set({ category_id: x })} onName={(x) => { setError(''); setCategory(x); }} />
              {debt && !shopping && (v.kind === 'Parcela' || v.installment || v.installments) && <>
                <label><span>Parcela atual</span><input type="number" inputMode="numeric" min="1" max="999" step="1" placeholder="2" {...field('installment')} /></label>
                <label><span>Total de parcelas</span><input type="number" inputMode="numeric" min="1" max="999" step="1" placeholder="12" {...field('installments')} /></label>
              </>}
            </div>
            {repeats > 0 && <label className="wide"><span>Criar também os meses seguintes</span>
              <select value={more} onChange={(e) => setExtra(Number(e.target.value))}>
                <option value={0}>Não, só este mês</option>
                {Array.from({ length: repeats }, (_, n) => <option key={n} value={n + 1}>Até {monthLabel(addMonths(v[when], n + 1))}{parcels ? `, parcela ${Number(v.installment) + n + 1}/${v.installments}` : ` (mais ${n + 1})`}</option>)}
              </select></label>}
            <label className="wide"><span>Observação</span><textarea rows="2" maxLength={2000} {...field('notes')} /></label>
          </fieldset>
          <Attachments files={files} />
          {error && <p role="alert" className="error">{error}</p>}
          <div className="actions">
            {row && <button type="button" className="link danger" disabled={busy} onClick={remove}><Trash2 aria-hidden size={18} /> Apagar</button>}
            <button type="button" className="btn ghost" onClick={() => ref.current.close()}>Fechar</button>
            <button className="btn" disabled={busy || files.reading}>{more ? `Criar ${more + 1}` : 'Salvar'}</button>
          </div>
        </form>
      </dialog>
      {confirmModal}
    </>
  );
}
