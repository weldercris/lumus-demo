import { useEffect, useRef, useState } from 'react';
import { api } from '../lib/api.js';
import { toArgs } from '../lib/access.js';
import AccessFields from './AccessFields.jsx';

export default function AssistantForm({ id, name, named, value, areas, topics, onClose, onSaved }) {
  const [v, setV] = useState(value);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const ref = useRef(null);
  useEffect(() => { ref.current.showModal(); }, []);
  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setError('');
    try { await api.rpc('set_assistant_access', toArgs(id, v, topics)); await onSaved(); } catch (err) { setError(err.message); setBusy(false); }
  };
  return (
    <dialog ref={ref} onClose={onClose} aria-label="Permissões do assistente" className="three">
      <form onSubmit={submit}>
        <h2>Permissões de {name}</h2>
        <fieldset disabled={busy} className="one"><AccessFields value={v} onChange={setV} areas={areas} topics={topics} named={named} /></fieldset>
        {error && <p role="alert" className="error">{error}</p>}
        <div className="actions">
          <button type="button" className="btn ghost" onClick={onClose}>Fechar</button>
          <button className="btn" disabled={busy}>Salvar</button>
        </div>
      </form>
    </dialog>
  );
}
