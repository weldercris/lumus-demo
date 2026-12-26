import { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Pencil, Plus, Trash2 } from 'lucide-react';
import { api } from '../lib/api.js';
import { useSession } from '../session.js';
import AreaForm from './AreaForm.jsx';
import DeleteArea from './DeleteArea.jsx';
import { ICONS } from './icons.js';

// Ordem e onde aparece valem só para a própria tela; nome, cor e ícone valem para quem vê a área
export default function ManageAreas({ onClose }) {
  const { user, areas, prefs, reload } = useSession();
  const [editing, setEditing] = useState(undefined); // undefined = fechado, null = nova
  const [deleting, setDeleting] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const ref = useRef(null);
  useEffect(() => { ref.current.showModal(); }, []);
  const list = Object.values(areas);

  const save = async (patch) => { await api.upsert('preferences', { user_id: user.id, ...patch }); await reload(); };
  const run = async (fn) => { setBusy(true); setError(''); try { await fn(); } catch (e) { setError(e.message); } setBusy(false); };
  const show = (area, desktop, mobile) => {
    const { [area.id]: _, ...screens } = prefs.screens;
    if (desktop !== mobile) screens[area.id] = desktop ? 'desktop' : 'mobile';
    return save({ area_screens: screens, hidden_areas: list.filter((a) => (a.id === area.id ? !desktop && !mobile : a.hidden)).map((a) => a.id) });
  };
  const board = (area, on) => save({ kanban_areas: on ? [...prefs.kanban, area.id] : prefs.kanban.filter((k) => k !== area.id) });
  const move = (i, step) => {
    const ids = list.map((a) => a.id);
    [ids[i], ids[i + step]] = [ids[i + step], ids[i]];
    return save({ area_order: ids });
  };

  return (
    <>
      <dialog ref={ref} onClose={onClose} aria-label="Gerenciar áreas">
        <div className="manage">
          <h2>Gerenciar áreas</h2>
          <p className="muted">Escolha as áreas que ficam na barra do topo do computador e no menu Mais do celular. As outras continuam em Áreas; sem nenhum dos dois, saem também de Hoje. Kanban mostra as ações em um quadro. Vale só para você.</p>
          {list.map((a, i) => {
            const Icon = ICONS[a.icon] || ICONS.areas;
            return (
              <div key={a.id} className={a.hidden ? 'area-row off' : 'area-row'}>
                <span className="dot" style={{ background: a.color }}><Icon aria-hidden size={18} /></span>
                <strong>{a.name}{(a.hidden || a.visibility === 'private') && <small> {[a.hidden && 'só em Áreas', a.visibility === 'private' && 'só eu'].filter(Boolean).join(', ')}</small>}</strong>
                <span className="tools">
                  <button aria-label={`Subir ${a.name}`} disabled={busy || i === 0} onClick={() => run(() => move(i, -1))}><ArrowUp aria-hidden size={18} /></button>
                  <button aria-label={`Descer ${a.name}`} disabled={busy || i === list.length - 1} onClick={() => run(() => move(i, 1))}><ArrowDown aria-hidden size={18} /></button>
                  <button aria-label={`Editar ${a.name}`} disabled={busy} onClick={() => setEditing(a)}><Pencil aria-hidden size={18} /></button>
                  <button aria-label={`Apagar ${a.name}`} disabled={busy} onClick={() => setDeleting(a)}><Trash2 aria-hidden size={18} /></button>
                </span>
                <span className="screens">
                  <label className="inline"><input type="checkbox" aria-label={`${a.name} na barra do topo do computador`} checked={a.desktop} disabled={busy} onChange={(e) => run(() => show(a, e.target.checked, a.mobile))} />Barra do topo</label>
                  <label className="inline"><input type="checkbox" aria-label={`${a.name} no menu Mais do celular`} checked={a.mobile} disabled={busy} onChange={(e) => run(() => show(a, a.desktop, e.target.checked))} />Menu do celular</label>
                  <label className="inline"><input type="checkbox" aria-label={`Mostrar ${a.name} em kanban`} checked={a.kanban} disabled={busy} onChange={(e) => run(() => board(a, e.target.checked))} />Kanban</label>
                </span>
              </div>
            );
          })}
          {error && <p role="alert" className="error">{error}</p>}
          <button className="add" onClick={() => setEditing(null)}><Plus aria-hidden size={18} /> Nova área</button>
          <div className="actions"><button className="btn" onClick={onClose}>Pronto</button></div>
        </div>
      </dialog>
      {editing !== undefined && <AreaForm area={editing} onClose={() => setEditing(undefined)} onSaved={async () => { await reload(); setEditing(undefined); }}
        onDelete={() => { setDeleting(editing); setEditing(undefined); }} />}
      {deleting && <DeleteArea area={deleting} onClose={() => setDeleting(null)} onHide={async () => { await show(deleting, false, false); setDeleting(null); }}
        onDeleted={async () => { await reload(); setDeleting(null); }} />}
    </>
  );
}
