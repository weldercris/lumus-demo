import { useEffect, useRef, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { api } from '../lib/api.js';
import { today, canEdit } from '../lib/scope.js';
import Attachments, { useRecordFiles } from './Attachments.jsx';
import { useConfirm } from './Confirm.jsx';
import TimeField from './TimeField.jsx';
import { useSession } from '../session.js';
import { useCategories } from './EntityList.jsx';

function initial(entity, row, defaults) {
  if (row) return { ...row };
  const v = { ...defaults };
  for (const f of entity.fields) if (v[f.name] === undefined) v[f.name] = f.default ?? (f.today ? today() : f.type === 'check' ? false : '');
  return v;
}

// Pergunta antes de apagar, igual no formulário e no ícone da lista
export const removeQuestion = (table, row) => ({
  title: `Apagar "${row.title}"?`, action: 'Apagar',
  text: `${table === 'finance_categories' ? 'O que usa esta categoria fica sem categoria. ' : ''}Não dá para desfazer.`,
});

export default function ItemForm({ table, entity, row, defaults, onClose, onSaved }) {
  const { user, partner, people } = useSession();
  const categories = useCategories(entity);
  const [values, setValues] = useState(() => initial(entity, row, defaults));
  const [confirm, confirmModal] = useConfirm();
  const files = useRecordFiles(table, row);
  const made = useRef(null); // já gravado, se um anexo falhou depois
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const ref = useRef(null);
  useEffect(() => { ref.current.showModal(); }, []);
  const set = (name, value) => setValues((v) => ({ ...v, [name]: value }));
  const readOnly = row && !canEdit(row, user.id);

  async function submit(e) {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      const payload = {};
      for (const f of entity.fields) payload[f.name] = values[f.name] === '' ? (f.default ?? null) : values[f.name];
      if (entity.finance) { if (!entity.noLink) payload.linked_to = values.linked_to; }
      else if (!row || row.owner_id === user.id) payload.visibility = values.visibility;
      if (values.area) payload.area = values.area;
      if (values.topic_id) payload.topic_id = values.topic_id;
      const id = row?.id || made.current?.id;
      if (id) made.current = await api.update(table, id, payload); else made.current = await api.insert(table, payload);
      await files.commit(made.current.id);
      onSaved(payload);
    } catch (err) { setError(err.code === '23505' ? 'Já existe um registro com esse nome.' : err.message); setBusy(false); }
  }

  async function remove() {
    if (!await confirm(removeQuestion(table, row))) return;
    try { await api.remove(table, row.id); onSaved(); } catch (err) { setError(err.message); }
  }

  return (
    <>
    <dialog ref={ref} onClose={() => (made.current ? onSaved() : onClose())} aria-label={entity.label}>
      <form onSubmit={submit} onPaste={readOnly ? undefined : files.onPaste}>
        <h2>{row ? (readOnly ? 'Ver' : 'Editar') : 'Novo'} · {entity.label}</h2>
        <fieldset disabled={readOnly || busy}>
          {entity.fields.map((f) => (
            <label key={f.name} className={f.type === 'check' ? 'inline' : f.type === 'textarea' ? 'wide' : ''}>
              {f.type !== 'check' && <span>{f.label}</span>}
              {f.type === 'textarea' ? <textarea rows="3" value={values[f.name] ?? ''} onChange={(e) => set(f.name, e.target.value)} />
                : f.type === 'check' ? <><input type="checkbox" checked={!!values[f.name]} onChange={(e) => set(f.name, e.target.checked)} /><span>{f.label}</span></>
                : f.type === 'select' ? <select value={values[f.name] ?? ''} onChange={(e) => set(f.name, e.target.value)}>{f.options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
                : f.type === 'person' ? <select value={values[f.name] ?? ''} onChange={(e) => set(f.name, e.target.value)}><option value="">Qualquer um</option>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
                : f.type === 'category' ? <select value={values[f.name] ?? ''} onChange={(e) => set(f.name, e.target.value)}><option value="">Sem categoria</option>{categories.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}</select>
                : f.type === 'time' ? <TimeField required={f.required} value={values[f.name]} onChange={(time) => set(f.name, time)} />
                : <input type={f.type === 'money' ? 'number' : f.type} step={f.type === 'money' ? '0.01' : undefined} min={f.type === 'money' ? 0 : f.min} max={f.max} required={f.required} value={values[f.name] ?? ''} onChange={(e) => set(f.name, e.target.value)} />}
            </label>
          ))}
          {entity.finance ? !entity.noLink && (
            <div className="group" role="group" aria-label="Vinculada a">
              <span>Vinculada a (nenhum marcado = ninguém)</span>
              {people.map((p) => (
                <label key={p.id} className="inline">
                  <input type="checkbox" checked={values.linked_to?.includes(p.id) ?? false}
                    onChange={(e) => set('linked_to', e.target.checked ? [...(values.linked_to || []), p.id] : values.linked_to.filter((i) => i !== p.id))} />
                  <span>{p.name}</span>
                </label>
              ))}
            </div>
          ) : !entity.alwaysPrivate && !entity.alwaysCouple && (!row || row.owner_id === user.id) && (
            <label>
              <span>Quem vê</span>
              <select value={values.visibility} onChange={(e) => set('visibility', e.target.value)}>
                <option value="couple">Os dois veem e editam</option>
                <option value="private">Só eu</option>
                <option value="shared">{partner?.name || 'O outro'} pode ver</option>
              </select>
            </label>
          )}
        </fieldset>
        <Attachments files={files} readOnly={readOnly} />
        {values.file_path && <button type="button" className="link" onClick={async () => window.open(await api.fileUrl(values.file_path), '_blank', 'noopener')}>Abrir arquivo anexado</button>}
        {error && <p role="alert" className="error">{error}</p>}
        <div className="actions">
          {row && !readOnly && <button type="button" className="link danger" onClick={remove}><Trash2 aria-hidden size={18} /> Apagar</button>}
          <button type="button" className="btn ghost" onClick={() => ref.current.close()}>Fechar</button>
          {!readOnly && <button className="btn" disabled={busy || files.reading}>Salvar</button>}
        </div>
      </form>
    </dialog>
    {confirmModal}
    </>
  );
}
