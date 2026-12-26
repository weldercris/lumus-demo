import { useEffect, useRef, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { api } from '../lib/api.js';
import { AREAS, ENTITIES } from '../lib/entities.js';
import { COLORS } from '../lib/areas.js';
import { useSession } from '../session.js';
import IconPicker from './IconPicker.jsx';
import { ICONS } from './icons.js';

// Cria uma área ou, com "area", muda nome, cor e ícone
export default function AreaForm({ area, onClose, onSaved, onDelete }) {
  const { areas } = useSession();
  const [v, setV] = useState({ name: area?.name || '', hint: area?.hint || '', color: area?.color || COLORS[0][0], icon: area?.icon || 'estrela', visibility: 'couple' });
  const [model, setModel] = useState(''); // id de uma área original: traz os modelos prontos dela
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const ref = useRef(null);
  useEffect(() => { ref.current.showModal(); }, []);
  const set = (patch) => setV((old) => ({ ...old, ...patch }));
  const missing = area ? [] : Object.entries(AREAS).filter(([id]) => !areas[id]);

  const Chosen = ICONS[v.icon] || ICONS.areas;
  const pickModel = (id) => {
    setModel(id);
    const a = AREAS[id];
    // Só sugere: nome, cor e ícone continuam livres
    if (a) set({ visibility: 'couple', ...(v.name.trim() ? {} : { name: a.name, hint: a.hint, color: a.color, icon: id }) });
  };

  const run = async (fn) => {
    setBusy(true); setError('');
    try { await onSaved(await fn()); } catch (e) { setError(e.message); setBusy(false); }
  };
  const submit = (e) => {
    e.preventDefault();
    const { visibility, ...look } = { ...v, name: v.name.trim(), hint: v.hint.trim() };
    if (!look.name) return setError('Dê um nome à área.');
    run(() => (area ? api.update('areas', area.id, look) : api.insert('areas', { ...look, visibility, ...(model && { id: model }) })));
  };

  return (
    <dialog ref={ref} onClose={onClose} aria-label="Área">
      <form onSubmit={submit}>
        <h2>{area ? 'Editar área' : 'Nova área'}</h2>
        <fieldset disabled={busy}>
          <div className="col">
          <div className="area-look" style={{ background: v.color }}><Chosen aria-hidden size={28} /><strong>{v.name.trim() || 'Sua área'}</strong></div>
          <label><span>Nome</span><input type="text" required maxLength={30} value={v.name} onChange={(e) => set({ name: e.target.value })} /></label>
          <label><span>Descrição curta (opcional)</span><input type="text" maxLength={60} value={v.hint} onChange={(e) => set({ hint: e.target.value })} /></label>
          <div className="group" role="group" aria-label="Cor">
            <span>Cor</span>
            <div className="picks">{COLORS.map(([hex, label]) => <button key={hex} type="button" className="pick" style={{ background: hex }} aria-label={label} title={label} aria-pressed={v.color === hex} onClick={() => set({ color: hex })} />)}</div>
          </div>
          </div>
          <div className="col">
          <div className="group" role="group" aria-label="Ícone">
            <span>Ícone</span>
            <IconPicker value={v.icon} color={v.color} onChange={(icon) => set({ icon })} placeholder="Buscar: viagem…" />
          </div>
          {area ? <p className="muted">{area.visibility === 'private' ? 'Só você vê esta área.' : 'Nome, cor e ícone mudam para os dois.'}</p> : (
            <label>
              <span>Quem vê</span>
              <select value={v.visibility} disabled={Boolean(model)} onChange={(e) => set({ visibility: e.target.value })}>
                <option value="couple">Os dois veem e usam</option>
                <option value="private">Só eu</option>
              </select>
            </label>
          )}
          {!area && <p className="muted">Depois é só abrir a área e registrar. Criar tópicos é opcional, para separar assuntos.</p>}
          {missing.length > 0 && (
            <label>
              <span>Modelos prontos (opcional)</span>
              <select value={model} onChange={(e) => pickModel(e.target.value)}>
                <option value="">Nenhum, começo vazia</option>
                {missing.map(([id, a]) => <option key={id} value={id}>{a.name}: {a.tabs.map((t) => ENTITIES[t].label.toLowerCase()).join(', ')}</option>)}
              </select>
              {model && <small>Nome, cor e ícone continuam livres. Áreas com modelos prontos são dos dois.</small>}
            </label>
          )}
          </div>
        </fieldset>
        {error && <p role="alert" className="error">{error}</p>}
        <div className="actions">
          {area && <button type="button" className="link danger" disabled={busy} onClick={onDelete}><Trash2 aria-hidden size={18} /> Apagar área</button>}
          <button type="button" className="btn ghost" onClick={onClose}>Fechar</button>
          <button className="btn" disabled={busy}>Salvar</button>
        </div>
      </form>
    </dialog>
  );
}
