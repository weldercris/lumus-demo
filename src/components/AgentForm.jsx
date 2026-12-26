import { useEffect, useRef, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { api } from '../lib/api.js';
import { useConfirm } from './Confirm.jsx';

// Nome, jeito e regras de um assistente (tabela office_agents). Sem id, start é só o preenchimento inicial
export default function AgentForm({ agent: start, agents, connected, onClose, onSaved }) {
  const agent = start.id ? start : null;
  const [v, setV] = useState({ job: '', persona: '', can_delegate: false, needs_approval: false, ...start, client_id: start.client_id || '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirm, confirmModal] = useConfirm();
  const ref = useRef(null);
  useEffect(() => { ref.current.showModal(); }, []);
  const set = (patch) => setV((x) => ({ ...x, ...patch }));
  const run = async (fn) => { setBusy(true); setError(''); try { await fn(); await onSaved(); } catch (e) { setError(e.message); setBusy(false); } };
  const submit = (e) => {
    e.preventDefault();
    const { name, job, persona, can_delegate, needs_approval } = v;
    if (agents.some((a) => a.id !== agent?.id && a.name.trim().toLowerCase() === name.trim().toLowerCase())) { setError('Já existe um assistente com esse nome.'); return; }
    const row = { name: name.trim(), job: job.trim(), persona: persona.trim(), can_delegate, needs_approval, client_id: v.client_id || null };
    run(() => (agent ? api.update('office_agents', agent.id, row) : api.insert('office_agents', row)));
  };
  const remove = async () => {
    const text = `O nome, o jeito e as tarefas dele serão apagados.${agent.client_id ? ' A conexão e as permissões continuam.' : ''} Não dá para desfazer.`;
    if (await confirm({ title: `Apagar ${agent.name}?`, text, action: 'Apagar' })) run(() => api.remove('office_agents', agent.id));
  };
  const taken = (id) => agents.find((a) => a.client_id === id && a.id !== agent?.id);
  const link = (
    <label>
      <span>Assistente conectado</span>
      <select value={v.client_id} onChange={(e) => set({ client_id: e.target.value })}>
        <option value="">Nenhum por enquanto</option>
        {start.client_id && !connected.some((c) => c.id === start.client_id) && <option value={start.client_id}>O atual</option>}
        {connected.map((c) => <option key={c.id} value={c.id} disabled={!!taken(c.id)}>{c.name}{taken(c.id) ? ` (já é ${taken(c.id).name})` : ''}</option>)}
      </select>
    </label>
  );

  return (
    <>
      <dialog ref={ref} onClose={onClose} aria-label={`Editar ${start.name}`}>
        <form onSubmit={submit}>
          <h2>Editar {start.name}</h2>
          <fieldset disabled={busy}>
            {!start.client_id && link}
            <label><span>Nome</span><input value={v.name} maxLength={30} required onChange={(e) => set({ name: e.target.value })} /></label>
            <label><span>Jeito dele (opcional)</span><textarea rows="3" value={v.persona} maxLength={1000} placeholder="Como fala e do que cuida" onChange={(e) => set({ persona: e.target.value })} /></label>
            <label className="inline"><input type="checkbox" checked={v.needs_approval} onChange={(e) => set({ needs_approval: e.target.checked })} /><span>Só recebe tarefa de outro assistente com a minha aprovação</span></label>
            <label className="inline"><input type="checkbox" checked={v.can_delegate} onChange={(e) => set({ can_delegate: e.target.checked })} /><span>Pode passar tarefas para outros assistentes</span></label>
            <details>
              <summary className="ai-more">Mais opções</summary>
              <label><span>Função</span><input value={v.job} maxLength={60} placeholder="Ex.: Claude pessoal" onChange={(e) => set({ job: e.target.value })} /></label>
              {start.client_id && link}
            </details>
          </fieldset>
          {error && <p role="alert" className="error">{error}</p>}
          <div className="actions">
            {agent && <button type="button" className="link danger" disabled={busy} onClick={remove}><Trash2 aria-hidden size={18} /> Apagar</button>}
            <button type="button" className="btn ghost" onClick={onClose}>Fechar</button>
            <button className="btn" disabled={busy}>Salvar</button>
          </div>
        </form>
      </dialog>
      {confirmModal}
    </>
  );
}
