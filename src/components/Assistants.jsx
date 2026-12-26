import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api, isDemo, supabase } from '../lib/api.js';
import { ENTITIES } from '../lib/entities.js';
import { describe, fromRows } from '../lib/access.js';
import { AIS, aiOf } from '../lib/ai.js';
import { freeName, mergeAgents, needsYou } from '../lib/office.js';
import { useSession } from '../session.js';
import AgentForm from './AgentForm.jsx';
import AiLinks from './AiLinks.jsx';
import AssistantForm from './AssistantForm.jsx';
import AssistantTasks from './AssistantTasks.jsx';
import { useConfirm } from './Confirm.jsx';
import './assistants.css';

const listGrants = async (rows) => (isDemo ? { data: rows.map((r) => ({ client: { id: r.client_id, name: r.demo_name } })) } : supabase.auth.oauth.listGrants());

// O que o assistente trocou, como estava. Pessoa e categoria são só códigos: ficam de fora
const OLD = { title: 'Título', notes: 'Anotações', date: 'Data', due_date: 'Data', birthday: 'Aniversário', time: 'Horário', amount: 'Valor', quantity: 'Quantidade', minutes: 'Minutos', relation: 'Relação', author: 'Autor' };
const before = (l) => Object.entries(l.before || {}).filter(([k]) => OLD[k]).map(([k, v]) => `${OLD[k]}: ${v ?? 'vazio'}`).join('\n');

// Ajustes: assistentes de IA desta pessoa e as tarefas de cada um. onWaiting recebe quantas tarefas esperam a pessoa
export default function Assistants({ run, onWaiting }) {
  const { areas } = useSession();
  const [params] = useSearchParams();
  const [topics, setTopics] = useState([]);
  const [editing, setEditing] = useState(null); // permissões
  const [naming, setNaming] = useState(null); // nome, jeito e regras
  const [list, setList] = useState(null);
  const [office, setOffice] = useState(null); // { agents, tasks }
  const [log, setLog] = useState([]);
  const [failed, setFailed] = useState(false);
  const [officeFailed, setOfficeFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirm, confirmModal] = useConfirm();
  const ref = useRef(null);

  const load = useCallback(async () => {
    try {
      const [rows, done, access, tops] = await Promise.all([api.list('assistants'), api.list('assistant_log'), api.list('assistant_access'), api.list('topics', ['created_at', true])]);
      const { data: grants, error } = await listGrants(rows);
      if (error) throw error;
      const ids = [...new Set([...grants.map((g) => g.client.id), ...rows.map((r) => r.client_id)])];
      setList(ids.map((id) => ({ id, name: rows.find((r) => r.client_id === id)?.label || grants.find((g) => g.client.id === id)?.client.name || 'Assistente', original: grants.find((g) => g.client.id === id)?.client.name, value: fromRows(rows.find((r) => r.client_id === id), access), granted: grants.some((g) => g.client.id === id), row: rows.find((r) => r.client_id === id) })));
      setTopics(tops);
      setLog(done.slice(0, 10));
      setFailed(false);
    } catch { setFailed(true); }
  }, []);
  // Separado das conexões: uma falha lá não pode esconder o que espera aprovação
  const loadOffice = useCallback(async () => {
    try {
      const [agents, tasks] = await Promise.all([api.list('office_agents', ['created_at', true]), api.list('office_tasks')]);
      setOffice({ agents, tasks });
      setOfficeFailed(false);
      onWaiting(tasks.filter(needsYou).length);
    } catch { setOfficeFailed(true); }
  }, [onWaiting]);
  useEffect(() => {
    load();
    loadOffice();
    // Os assistentes mexem de fora: confere de tempos em tempos enquanto esta parte está aberta
    const timer = setInterval(() => { if (!document.hidden && ref.current?.closest('details')?.open) loadOffice(); }, 15000);
    return () => clearInterval(timer);
  }, [load, loadOffice]);

  // Devolve se deu certo; a mensagem aparece no alto de Ajustes
  const act = async (fn, ok) => {
    let done = false;
    setBusy(true);
    await run(async () => { try { await fn(); done = true; } finally { await loadOffice(); } }, ok);
    setBusy(false);
    return done;
  };

  const agents = office?.agents || [];
  const people = mergeAgents(list || [], agents);
  const starter = (client) => ({ name: freeName(client.name, agents), job: AIS.find((a) => a.id === aiOf(client))?.name || '', client_id: client.id });
  // Quem ainda não tem tarefas ganha o cadastro de agente junto com a primeira
  const create = ({ to, ...task }) => act(async () => {
    const person = people.find((p) => p.key === to);
    if (!person) throw new Error('Este assistente não está mais na lista. Escolha outro.');
    const agent = person.agent || await api.insert('office_agents', starter(person.client));
    await api.insert('office_tasks', { agent_id: agent.id, ...task });
  }, 'Tarefa criada.');
  const removeTask = async (t) => {
    const refuse = t.status === 'aprovar';
    const text = refuse ? 'O pedido sai da lista e não chega ao assistente.' : 'Não dá para desfazer.';
    if (await confirm({ title: `${refuse ? 'Recusar' : 'Apagar'} "${t.title}"?`, text, action: refuse ? 'Recusar' : 'Apagar' })) await act(() => api.remove('office_tasks', t.id), refuse ? 'Tarefa recusada.' : 'Tarefa apagada.');
  };

  const disconnect = async (a, name, agent) => {
    if (!await confirm({ title: `Desconectar ${name}?`, text: `Ele deixa de ler e registrar no Lumus na hora. O que já leu continua com a empresa dele.${agent ? ' O nome e as tarefas ficam aqui, esperando outra conexão.' : ''}`, action: 'Desconectar' })) return;
    await run(async () => {
      try {
        if (isDemo) { await api.remove('assistants', a.id, 'client_id'); return; }
        // Primeiro a permissão do banco: é ela que corta o acesso na hora
        const { error } = await supabase.from('assistants').delete().eq('client_id', a.id);
        if (error) throw error;
        if (a.granted) { const res = await supabase.auth.oauth.revokeGrant({ clientId: a.id }); if (res.error) throw res.error; }
      } finally { await Promise.all([load(), loadOffice()]); }
    }, 'Assistente desconectado.');
  };

  return (
    <div ref={ref} className="ai-block ai-gap">
      {officeFailed && <p role="alert" className="error">Não consegui carregar as tarefas.</p>}
      {office && (list || failed) && (
        <AssistantTasks tasks={office.tasks} agents={agents} people={people.filter((p) => p.agent || p.client.row)} focusAgent={params.get('agente')} busy={busy}
          onCreate={create} onRemove={removeTask}
          onApprove={(t) => act(() => api.update('office_tasks', t.id, { status: 'fila' }), 'Tarefa aprovada.')}
          onAnswer={(t, answer) => act(() => api.update('office_tasks', t.id, { status: 'fila', answer }), 'Resposta salva.')} />
      )}
      {failed && <p role="alert" className="error">Não consegui carregar os assistentes conectados.</p>}
      {!list && !failed && <p className="muted">Carregando…</p>}
      <section className="ai-block">
        <h2>Seus assistentes</h2>
        <p className="muted">Pergunte a eles sobre o que está no Lumus. Eles nunca veem terapia nem mensagens, só apagam eventos da agenda se você permitir, e você escolhe o que cada um lê e registra.</p>
        {people.map(({ key, name, client, agent }) => {
          const ai = client && AIS.find((x) => x.id === aiOf(client));
          return (
            <div key={key} className="panel ai-person">
              <div className="ai-title"><strong>{name}</strong>{ai && <a className="link ai-open" href={ai.url} target="_blank" rel="noreferrer">Abrir {ai.name}</a>}</div>
              {client?.original && client.original !== name && <small>Conectado como {client.original}</small>}
              {agent && !agent.client_id && <p>Sem assistente conectado. Conecte um abaixo e escolha em Editar; até lá, as tarefas esperam.</p>}
              {client && <p>{client.row ? describe(client.value, areas, topics) : 'Sem acesso aos dados.'}</p>}
              {agent?.needs_approval && <p>Tarefa pedida por outro assistente espera sua aprovação.</p>}
              <div className="actions">
                {client && <button type="button" className="link danger" onClick={() => disconnect(client, name, agent)}>Desconectar</button>}
                {client && <button type="button" className="link" onClick={() => setEditing({ ...client, name, named: Boolean(agent) })}>Permissões</button>}
                {office && (agent || client.row) && <button type="button" className="link" onClick={() => setNaming(agent || starter(client))}>Editar</button>}
              </div>
            </div>
          );
        })}
        <AiLinks />
      </section>
      {log.length > 0 && (
        <div className="panel">
          <strong>Últimos registros por assistentes</strong>
          <ul className="assistant-log">
            {log.map((l) => <li key={l.id}><span>{{ criou: 'Criou', agendou: 'Agenda do Google', apagou: 'Apagou', editou: 'Editou' }[l.action] || 'Concluiu'}: {l.title}</span><small className="muted">{{ topics: 'Tópico', events: 'Evento' }[l.table_name] || ENTITIES[l.table_name]?.label}, {people.find((p) => p.client?.id === l.client_id)?.name || 'assistente desconectado'}, {new Date(l.created_at).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}</small>{before(l) && <details><summary>Como era antes</summary><p className="before">{before(l)}</p></details>}</li>)}
          </ul>
          <p className="muted">Se algo entrou errado, corrija ou apague na própria área.</p>
        </div>
      )}
      {editing && <AssistantForm {...editing} areas={areas} topics={topics} onClose={() => setEditing(null)} onSaved={async () => { await run(load, 'Permissões salvas.'); setEditing(null); }} />}
      {naming && <AgentForm agent={naming} agents={agents} connected={(list || []).filter((c) => c.row)} onClose={() => setNaming(null)} onSaved={async () => { await run(loadOffice, 'Alterações salvas.'); setNaming(null); }} />}
      {confirmModal}
    </div>
  );
}
