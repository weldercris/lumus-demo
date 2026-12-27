import { useCallback, useEffect, useState } from 'react';
import { Check, Pencil, Plus, Trash2 } from 'lucide-react';
import { api } from '../lib/api.js';
import { ENTITIES } from '../lib/entities.js';
import { canEdit, fmtDate, money } from '../lib/scope.js';
import { useSession } from '../session.js';
import { FileCount, useFileCounts } from './Attachments.jsx';
import { useConfirm } from './Confirm.jsx';
import ItemForm, { removeQuestion } from './ItemForm.jsx';

export function useRows(table, order) {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');
  const key = order?.join();
  const reload = useCallback(() => api.list(table, order).then((r) => { setRows(r); setError(''); }).catch((e) => setError(e.message)), [table, key]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setRows(null); reload(); }, [reload]);
  return { rows, error, reload };
}

// Categorias só para as telas que têm esse campo
export function useCategories(entity) {
  const [list, setList] = useState([]);
  const used = entity.fields.some((f) => f.type === 'category');
  useEffect(() => { if (used) api.list('finance_categories', ['title', true]).then(setList).catch(() => {}); }, [used]);
  return list;
}

// De quem é o registro, dito em palavras
export function ownerTag(row, entity, user, people) {
  if (!row.visibility || entity.alwaysPrivate || entity.alwaysCouple) return '';
  if (row.visibility === 'couple') return 'dos dois';
  if (row.owner_id !== user.id) return `de ${people.find((p) => p.id === row.owner_id)?.name || 'outra pessoa'}`;
  if (row.visibility === 'private') return 'só eu';
  return 'visível';
}

export function details(row, entity, people, categories) {
  const out = [];
  for (const f of entity.fields) {
    const v = row[f.name];
    if (f.name === 'title' || v === null || v === undefined || v === '') continue;
    if (f.type === 'date') out.push(fmtDate(v));
    else if (f.type === 'money') out.push(money(v));
    else if (f.type === 'select') out.push(f.options.find((o) => o[0] === v)?.[1]);
    else if (f.type === 'person') out.push(people.find((p) => p.id === v)?.name);
    else if (f.type === 'category') out.push(categories.find((c) => c.id === v)?.title);
    else if (f.name === 'progress') out.push(`${v}%`);
    else if (f.name === 'minutes') out.push(`${v} min`);
    else if (f.name === 'current_page') out.push(`pág. ${v}${row.total_pages ? ` de ${row.total_pages}` : ''}`);
    else if (['relation', 'author', 'category', 'quantity', 'time'].includes(f.name)) out.push(String(v).slice(0, f.name === 'time' ? 5 : 80));
  }
  if (entity.finance && !entity.noLink) out.push(people.filter((p) => row.linked_to?.includes(p.id)).map((p) => p.name).join(' e ') || 'sem vínculo');
  return out.filter(Boolean).join(' · ');
}

export default function EntityList({ table, entity = ENTITIES[table], visibility: suggested = 'private', color, extra = {}, filter, onChanged }) {
  const { user, people } = useSession();
  const { rows, error, reload } = useRows(table, entity.order);
  const categories = useCategories(entity);
  const [editing, setEditing] = useState(undefined); // undefined = fechado, null = novo
  const [counts, recount] = useFileCounts(table);
  const [quick, setQuick] = useState('');
  const [fail, setFail] = useState('');
  const [confirm, confirmModal] = useConfirm();

  const visible = (rows || []).filter((r) => !filter || filter(r));
  const visibility = entity.alwaysCouple ? 'couple' : entity.alwaysPrivate ? 'private' : suggested;
  const defaults = entity.noLink ? {} : entity.finance ? { linked_to: people.map((p) => p.id), ...extra } : { visibility, ...extra };

  const run = async (fn) => { try { setFail(''); await fn(); await reload(); onChanged?.(); } catch (e) { setFail(e.message); } };
  const remove = async (row) => { if (await confirm(removeQuestion(table, row))) run(() => api.remove(table, row.id)); };
  const addQuick = (e) => {
    e.preventDefault();
    if (quick.trim()) run(async () => { await api.insert(table, { title: quick.trim(), visibility, ...extra }); setQuick(''); });
  };

  return (
    <section style={{ '--area': color }}>
      {entity.quickAdd && (
        <form className="quick" onSubmit={addQuick}>
          <input aria-label="Novo item" placeholder="Adicionar item" value={quick} onChange={(e) => setQuick(e.target.value)} />
          <button className="btn" aria-label="Adicionar"><Plus aria-hidden /></button>
        </form>
      )}
      {(error || fail) && <p role="alert" className="error">{error || fail}</p>}
      {!rows && !error && <p className="muted">Carregando…</p>}
      {rows && !visible.length && <p className="muted">Nada por aqui ainda.</p>}
      <ul className="list">
        {visible.map((r) => {
          const checked = entity.check && r[entity.check];
          return (
            <li key={r.id}>
              {entity.check && (
                <button className="box" aria-pressed={!!checked} aria-label={`Marcar ${r.title}`} disabled={!canEdit(r, user.id)}
                  onClick={() => run(() => api.update(table, r.id, { [entity.check]: !checked }))}>
                  {checked && <Check aria-hidden size={18} />}
                </button>
              )}
              <button className="row" onClick={() => setEditing(r)}>
                <strong className={checked ? 'done' : ''}>{r.title}</strong>
                <small>{details(r, entity, people, categories)}</small>
              </button>
              {table === 'transactions' && <span className="tag">{r.kind === 'income' ? '+' : '−'} {money(r.amount)}</span>}
              <FileCount n={counts[r.id]} />
              {r.doing && !checked && <span className="tag">fazendo</span>}
              {ownerTag(r, entity, user, people) && <span className="tag">{ownerTag(r, entity, user, people)}</span>}
              {canEdit(r, user.id) && (
                <span className="tools">
                  <button className="only-desktop" aria-label={`Editar ${r.title}`} title="Editar" onClick={() => setEditing(r)}><Pencil aria-hidden size={18} /></button>
                  <button className="danger" aria-label={`Apagar ${r.title}`} title="Apagar" onClick={() => remove(r)}><Trash2 aria-hidden size={18} /></button>
                </span>
              )}
            </li>
          );
        })}
      </ul>
      <button className="add" data-guide="novo-registro" onClick={() => setEditing(null)}><Plus aria-hidden size={18} /> Novo registro</button>
      {editing !== undefined && (
        <ItemForm table={table} entity={entity} row={editing} defaults={defaults} onClose={() => setEditing(undefined)}
          onSaved={() => {
            setEditing(undefined);
            reload();
            recount();
            onChanged?.();
          }} />
      )}
      {confirmModal}
    </section>
  );
}
