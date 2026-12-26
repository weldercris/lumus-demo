import { useEffect, useRef, useState } from 'react';
import { ChevronDown, Plus, Trash2 } from 'lucide-react';
import { STATUS, needsYou, sortTasks } from '../lib/office.js';
import './assistants.css';

const RECENT = 5; // entregues à vista antes de "Ver mais"
const day = (d) => d.toLocaleDateString('pt-BR');
function when(iso) {
  const d = new Date(iso);
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  const time = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  return `${day(d) === day(new Date()) ? 'hoje' : day(d) === day(yesterday) ? 'ontem' : d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: '2-digit' })}, ${time}`;
}

function Task({ task, who, from, offline, target, busy, onApprove, onAnswer, onRemove }) {
  const waiting = needsYou(task);
  const [open, setOpen] = useState(waiting || target);
  const [returning, setReturning] = useState(false);
  const [text, setText] = useState('');
  const ref = useRef(null);
  // Quem veio de um aviso cai na tarefa certa
  useEffect(() => { if (target) ref.current.scrollIntoView({ block: 'center' }); }, [target]);
  // Em dúvida ou entregue, a última palavra é do assistente; antes disso, é a resposta da pessoa
  const spoke = task.status === 'duvida' || task.status === 'entregue';
  const answer = task.answer && <p className="ai-text">Você respondeu: {task.answer}</p>;
  const facts = [who, task.urgent && 'urgente', when(task.updated_at)].filter(Boolean).join(' · ');
  return (
    <li ref={ref} className={waiting ? 'ai-task waiting' : 'ai-task'}>
      <button type="button" className="ai-task-head" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span><strong>{task.title}</strong><small>{facts}</small></span>
        <em className={`ai-status ${task.status}`}>{STATUS[task.status]}</em>
        <ChevronDown aria-hidden size={20} />
      </button>
      {open && (
        <div className="ai-task-body">
          {task.by_agent && <p className="muted">Pedida por {from || 'um assistente que você apagou'}.</p>}
          {task.details && <p className="ai-text">{task.details}</p>}
          {spoke && answer}
          {task.note && <div className="ai-note"><small>{{ duvida: 'Dúvida', entregue: 'Resultado' }[task.status] || 'Última mensagem'}</small><p className="ai-text">{task.note}</p></div>}
          {!spoke && answer}
          {offline && task.status !== 'entregue' && <p className="muted">{who} está sem assistente conectado. Escolha um em Editar para a tarefa andar.</p>}
          {(task.status === 'duvida' || returning) && (
            <form className="ai-answer" onSubmit={(e) => { e.preventDefault(); if (text.trim()) onAnswer(text.trim()); }}>
              <textarea rows="2" aria-label={`Resposta para ${task.title}`} placeholder={returning ? 'O que falta ajustar' : 'Sua resposta'} required maxLength={4000} value={text} onChange={(e) => setText(e.target.value)} />
              <button className="btn" disabled={busy}>{returning ? 'Devolver' : 'Responder'}</button>
            </form>
          )}
          {task.status === 'aprovar' ? (
            <div className="actions">
              <button type="button" className="btn ghost" disabled={busy} onClick={onRemove}>Recusar</button>
              <button type="button" className="btn" disabled={busy} onClick={onApprove}>Aprovar</button>
            </div>
          ) : (
            <div className="actions">
              {task.status === 'entregue' && !returning && <button type="button" className="link" onClick={() => setReturning(true)}>Pedir ajuste</button>}
              <button type="button" className="link danger" disabled={busy} onClick={onRemove}><Trash2 aria-hidden size={18} /> Apagar</button>
            </div>
          )}
        </div>
      )}
    </li>
  );
}

function NewTask({ people, busy, onCreate, onClose }) {
  const [v, setV] = useState({ to: people[0].key, title: '', details: '', urgent: false });
  const set = (patch) => setV((x) => ({ ...x, ...patch }));
  const submit = (e) => { e.preventDefault(); if (v.title.trim()) onCreate({ ...v, title: v.title.trim(), details: v.details.trim() || null }); };
  return (
    <form className="panel" onSubmit={submit}>
      <label><span>Para quem</span>
        <select value={v.to} onChange={(e) => set({ to: e.target.value })}>
          {people.map((p) => <option key={p.key} value={p.key}>{p.name}{p.agent && !p.agent.client_id ? ' (sem assistente conectado)' : ''}</option>)}
        </select>
      </label>
      <label><span>Tarefa</span><input value={v.title} maxLength={200} required autoFocus placeholder="O que precisa ser feito" onChange={(e) => set({ title: e.target.value })} /></label>
      <label><span>Detalhes (opcional)</span><textarea rows="3" maxLength={4000} value={v.details} onChange={(e) => set({ details: e.target.value })} /></label>
      <label className="inline"><input type="checkbox" checked={v.urgent} onChange={(e) => set({ urgent: e.target.checked })} /><span>Urgente</span></label>
      <div className="actions">
        <button type="button" className="btn ghost" onClick={onClose}>Cancelar</button>
        <button className="btn" disabled={busy}>Criar tarefa</button>
      </div>
    </form>
  );
}

// Tarefas dos assistentes, com o que espera a pessoa sempre em cima. people: quem pode receber tarefa (mergeAgents)
export default function AssistantTasks({ tasks, agents, people, focusAgent, busy, onCreate, onApprove, onAnswer, onRemove }) {
  const [creating, setCreating] = useState(false);
  const [all, setAll] = useState(false);
  // O aviso só diz de quem é: vale a tarefa dele que mudou por último
  const [target] = useState(() => tasks.filter((t) => t.agent_id === focusAgent).sort((a, b) => b.updated_at.localeCompare(a.updated_at))[0]?.id);
  const sorted = sortTasks(tasks);
  const hidden = all ? [] : sorted.filter((t) => t.status === 'entregue').slice(RECENT).filter((t) => t.id !== target);
  const shown = sorted.filter((t) => !hidden.includes(t));
  const agentOf = (id) => agents.find((a) => a.id === id);
  return (
    <section className="ai-block">
      <div className="ai-title">
        <h2>Tarefas</h2>
        {people.length > 0 && !creating && <button type="button" className="link edit" onClick={() => setCreating(true)}><Plus aria-hidden size={18} /> Nova tarefa</button>}
      </div>
      {creating && people.length > 0 && <NewTask people={people} busy={busy} onClose={() => setCreating(false)} onCreate={async (v) => { if (await onCreate(v)) setCreating(false); }} />}
      {!tasks.length && !creating && <p className="muted">{people.length ? 'Nenhuma tarefa. Crie uma e diga ao assistente: “veja suas tarefas no Lumus e trabalhe nelas”.' : 'Conecte um assistente abaixo para passar tarefas a ele.'}</p>}
      {shown.length > 0 && (
        <ul className="ai-tasks">
          {shown.map((t) => {
            const agent = agentOf(t.agent_id);
            return <Task key={`${t.id}-${t.status}`} task={t} who={agent?.name} from={agentOf(t.from_agent)?.name} offline={agent && !agent.client_id} target={t.id === target} busy={busy}
              onApprove={() => onApprove(t)} onAnswer={(answer) => onAnswer(t, answer)} onRemove={() => onRemove(t)} />;
          })}
        </ul>
      )}
      {hidden.length > 0 && <button type="button" className="link edit" onClick={() => setAll(true)}>Ver mais {hidden.length} {hidden.length === 1 ? 'entregue' : 'entregues'}</button>}
      {tasks.some((t) => t.status === 'fila') && <p className="muted">O assistente só começa quando você pede. Diga a ele: “veja suas tarefas no Lumus e trabalhe nelas”.</p>}
    </section>
  );
}
