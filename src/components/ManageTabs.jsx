import { useEffect, useRef, useState } from 'react';
import { Pencil, Plus } from 'lucide-react';
import { api } from '../lib/api.js';

// Tópicos desta área: os modelos prontos que adicionei e os criados por nós
export default function ManageTabs({ tabs, active, topics, onChange, onEdit, onClose }) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const ref = useRef(null);
  useEffect(() => { ref.current.showModal(); }, []);

  const remove = async (tab) => {
    setBusy(true); setError('');
    try {
      await api.remove('active_tabs', active.find((h) => h.tab === tab).id);
      await onChange(tab);
    } catch (e) { setError(e.message); }
    setBusy(false);
  };

  return (
    <dialog ref={ref} onClose={onClose} aria-label="Gerenciar tópicos">
      <div className="manage">
        <h2>Gerenciar tópicos</h2>
        {tabs.length > 0 && <p className="muted">Tirar um modelo pronto vale só para a sua tela, e os registros ficam guardados. Se a outra pessoa tiver algo dela no modelo, ele continua aparecendo.</p>}
        {tabs.map(([tab, label]) => (
          <div key={tab} className="switch"><span>{label}</span><button className="link danger" disabled={busy} aria-label={`Tirar ${label}`} onClick={() => remove(tab)}>Tirar</button></div>
        ))}
        {topics.length > 0 && <h2>Criados por vocês</h2>}
        {topics.map((t) => (
          <button key={t.id} className="switch" onClick={() => onEdit(t)}><span>{t.title}{t.visibility === 'private' ? ' (só eu)' : ''}</span><Pencil aria-label="Editar ou apagar" size={18} /></button>
        ))}
        {error && <p role="alert" className="error">{error}</p>}
        <button className="add" onClick={() => onEdit(null)}><Plus aria-hidden size={18} /> Novo tópico</button>
        <div className="actions"><button className="btn" onClick={onClose}>Pronto</button></div>
      </div>
    </dialog>
  );
}
