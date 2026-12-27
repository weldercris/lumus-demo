import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, Plus } from 'lucide-react';
import { api } from '../lib/api.js';
import { canEdit, fmtDate, today } from '../lib/scope.js';
import { useSession } from '../session.js';
import { details, ownerTag } from './EntityList.jsx';
import ItemForm from './ItemForm.jsx';

const COLUMNS = [['todo', 'A fazer'], ['doing', 'Fazendo'], ['done', 'Concluído']];
const DONE_LIMIT = 10;
const columnOf = (r) => (r.done ? 'done' : r.doing ? 'doing' : 'todo');
const dateOf = (r) => r.due_date || r.date;

// Quadro com as ações da área: as registradas direto nela e as de todos os tópicos. sources: [{ tab, label, table, entity, filter, extra }]
export default function Board({ sources, visibility, color, onChanged }) {
  const { user, people } = useSession();
  const [data, setData] = useState(null); // { tabela: registros }
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [target, setTarget] = useState(''); // tópico do próximo registro
  const [editing, setEditing] = useState(null); // { source, row }, sem row = novo
  const [drag, setDrag] = useState(null);
  const [over, setOver] = useState('');
  const [allDone, setAllDone] = useState(false);
  const [busy, setBusy] = useState(false);

  const key = [...new Set(sources.map((s) => s.table))].join();
  const load = useCallback(async () => {
    try { setData(Object.fromEntries(await Promise.all(key.split(',').map(async (t) => [t, await api.list(t)])))); setError(''); }
    catch (e) { setError(e.message); }
  }, [key]);
  useEffect(() => { load(); }, [load]);

  const cards = sources.flatMap((source) => (data?.[source.table] || [])
    .filter((r) => !source.filter || source.filter(r)).map((row) => ({ source, row })));
  const inColumn = (col) => cards.filter((c) => columnOf(c.row) === col).sort((a, b) => (col === 'done'
    ? (b.row.updated_at || '').localeCompare(a.row.updated_at || '')
    : (dateOf(a.row) || '9999').localeCompare(dateOf(b.row) || '9999') || a.row.created_at.localeCompare(b.row.created_at)));

  const move = async ({ source, row }, col) => {
    if (busy || columnOf(row) === col) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const saved = await api.update(source.table, row.id, { done: col === 'done', doing: col === 'doing' });
      setData((d) => ({ ...d, [source.table]: d[source.table].map((r) => (r.id === row.id ? { ...saved } : r)) }));
      // Tarefa que se repete: o banco registra a conclusão e já marca a próxima
      if (col === 'done' && !saved.done) setNotice(`"${row.title}" foi concluída e voltou para A fazer, com a próxima data: ${fmtDate(saved.due_date)}.`);
    } catch (e) { await load(); setError(e.message); }
    setBusy(false);
  };

  const chosen = sources.find((s) => s.tab === target) || sources[0];
  const form = editing && {
    ...editing,
    defaults: { visibility: editing.source.entity.alwaysCouple ? 'couple' : editing.source.entity.alwaysPrivate ? 'private' : visibility, ...editing.source.extra },
  };

  return (
    <section style={{ '--area': color }}>
      <div className="board-new">
        {sources.length > 1 && (
          <select aria-label="Onde fica o novo registro" value={chosen.tab} onChange={(e) => setTarget(e.target.value)}>
            {sources.map((s) => <option key={s.tab} value={s.tab}>{s.label}</option>)}
          </select>
        )}
        <button className="add" data-guide="novo-registro" onClick={() => setEditing({ source: chosen })}><Plus aria-hidden size={18} /> Novo registro</button>
      </div>
      {error && <p role="alert" className="error">{error}</p>}
      {notice && <p role="status" className="notice">{notice}</p>}
      {!data && !error && <p className="muted">Carregando…</p>}
      {data && (
        <div className="board">
          {COLUMNS.map(([col, label], i) => {
            const list = inColumn(col);
            const shown = col === 'done' && !allDone ? list.slice(0, DONE_LIMIT) : list;
            return (
              <div key={col} role="group" aria-label={label} className={over === col ? 'board-col over' : 'board-col'}
                onDragOver={(e) => { if (drag) { e.preventDefault(); setOver(col); } }}
                onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOver(''); }}
                onDrop={(e) => { e.preventDefault(); if (drag) move(drag, col); setDrag(null); setOver(''); }}>
                <h2>{label} <small>{list.length}</small></h2>
                {!list.length && <p className="muted">Nada aqui.</p>}
                {shown.map((c) => {
                  const { source, row } = c;
                  const editable = canEdit(row, user.id);
                  const late = col !== 'done' && dateOf(row) && dateOf(row) < today();
                  const info = [late && 'atrasado', details(row, source.entity, people, [])].filter(Boolean).join(' · ');
                  const tag = source.entity.alwaysPrivate ? 'só eu' : ownerTag(row, source.entity, user, people);
                  return (
                    <article key={`${source.tab}-${row.id}`} className="board-card" draggable={editable}
                      onDragStart={(e) => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', row.title); setDrag(c); }}
                      onDragEnd={() => { setDrag(null); setOver(''); }}>
                      <button className="row" onClick={() => setEditing(c)}>
                        <strong className={row.done ? 'done' : ''}>{row.title}</strong>
                        {info && <small>{info}</small>}
                      </button>
                      <div className="board-foot">
                        <span className="tag">{[sources.length > 1 && source.label, tag].filter(Boolean).join(' · ')}</span>
                        {editable && (
                          <span className="tools">
                            {i > 0 && <button disabled={busy} aria-label={`Mover ${row.title} para ${COLUMNS[i - 1][1]}`} title={COLUMNS[i - 1][1]} onClick={() => move(c, COLUMNS[i - 1][0])}><ArrowLeft aria-hidden size={18} /></button>}
                            {i < 2 && <button disabled={busy} aria-label={`Mover ${row.title} para ${COLUMNS[i + 1][1]}`} title={COLUMNS[i + 1][1]} onClick={() => move(c, COLUMNS[i + 1][0])}><ArrowRight aria-hidden size={18} /></button>}
                          </span>
                        )}
                      </div>
                    </article>
                  );
                })}
                {shown.length < list.length && <button className="link" onClick={() => setAllDone(true)}>Mostrar mais {list.length - shown.length}</button>}
              </div>
            );
          })}
        </div>
      )}
      {form && <ItemForm table={form.source.table} entity={form.source.entity} row={form.row} defaults={form.defaults} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load(); onChanged?.(); }} />}
    </section>
  );
}
