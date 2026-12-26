import { useEffect, useRef, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { api } from '../lib/api.js';
import { useConfirm } from './Confirm.jsx';

// Cria um tópico novo ou, com "topic", renomeia e apaga
export default function TopicForm({ area, onlyMe, topic, models = [], count, onModel, onClose, onSaved }) {
  const [title, setTitle] = useState(topic?.title || '');
  const [visibility, setVisibility] = useState(onlyMe ? 'private' : 'couple');
  const [error, setError] = useState('');
  const [confirm, confirmModal] = useConfirm();
  const [busy, setBusy] = useState(false);
  const ref = useRef(null);
  useEffect(() => { ref.current.showModal(); }, []);
  // Modelos que já têm registros guardados mostram quantos são
  const [counts, setCounts] = useState({});
  useEffect(() => {
    if (!topic) for (const [tab] of models) api.list(tab).then((r) => setCounts((c) => ({ ...c, [tab]: count(tab, r) }))).catch(() => {});
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const addModel = async (tab) => {
    setBusy(true); setError('');
    try { await api.insert('active_tabs', { area, tab }); await onModel(tab); } catch (e) { setError(e.message); setBusy(false); }
  };

  const run = async (fn) => {
    setBusy(true); setError('');
    try { onSaved(await fn()); } catch (e) {
      setError(e.code === '23503' ? 'Este tópico ainda tem registros (seus ou da outra pessoa). Apague os registros antes.' : e.message);
      setBusy(false);
    }
  };
  const submit = (e) => {
    e.preventDefault();
    const name = title.trim();
    if (!name) return setError('Dê um nome ao tópico.');
    run(() => (topic ? api.update('topics', topic.id, { title: name }) : api.insert('topics', { area, title: name, visibility })));
  };
  const remove = async () => {
    if (!await confirm({ title: `Apagar o tópico "${topic.title}"?`, text: 'Não dá para desfazer.', action: 'Apagar' })) return;
    run(async () => { await api.remove('topics', topic.id); return null; });
  };

  return (
    <>
    <dialog ref={ref} onClose={onClose} aria-label="Tópico">
      <form onSubmit={submit}>
        <h2>{topic ? 'Editar tópico' : 'Novo tópico'}</h2>
        {!topic && <p className="muted">Use para separar assuntos dentro da área. O que não é de nenhum tópico fica direto na área.</p>}
        <fieldset disabled={busy}>
          <label><span>Nome</span><input type="text" required maxLength={40} value={title} onChange={(e) => setTitle(e.target.value)} /></label>
          {!topic && area !== 'financas' && !onlyMe && (
            <label>
              <span>Quem vê</span>
              <select value={visibility} onChange={(e) => setVisibility(e.target.value)}>
                <option value="couple">Os dois veem e usam</option>
                <option value="private">Só eu</option>
              </select>
            </label>
          )}
          {!topic && models.length > 0 && (
            <div className="group wide" role="group" aria-label="Modelos prontos">
              <span>Ou use um modelo pronto, com campos próprios</span>
              <div className="chips">{models.map(([tab, label]) => <button key={tab} type="button" className="chip" onClick={() => addModel(tab)}>{label}{counts[tab] > 0 && ` (${counts[tab]})`}</button>)}</div>
            </div>
          )}
        </fieldset>
        {error && <p role="alert" className="error">{error}</p>}
        <div className="actions">
          {topic && <button type="button" className="link danger" disabled={busy} onClick={remove}><Trash2 aria-hidden size={18} /> Apagar tópico</button>}
          <button type="button" className="btn ghost" onClick={onClose}>Fechar</button>
          <button className="btn" disabled={busy}>Salvar</button>
        </div>
      </form>
    </dialog>
    {confirmModal}
    </>
  );
}
