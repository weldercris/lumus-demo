// Tarefas dos assistentes: o status vem do que cada um registra pelo MCP
export const STATUS = { aprovar: 'Espera sua aprovação', duvida: 'Tem uma dúvida', fazendo: 'Fazendo', fila: 'Ainda não começou', entregue: 'Entregue' };

// O que só anda depois que a pessoa responder ou aprovar
export const needsYou = (task) => task.status === 'aprovar' || task.status === 'duvida';

const RANK = Object.keys(STATUS);
export const sortTasks = (tasks) => [...tasks].sort((a, b) => RANK.indexOf(a.status) - RANK.indexOf(b.status) || Number(b.urgent) - Number(a.urgent)
  || (a.status === 'entregue' ? b.updated_at.localeCompare(a.updated_at) : a.created_at.localeCompare(b.created_at)));

// Junta o assistente conectado e o agente dele (nome, jeito e tarefas) em uma coisa só.
// Agente sem assistente continua na lista: as tarefas dele esperam a conexão
export function mergeAgents(clients, agents) {
  const ids = new Set(clients.map((c) => c.id));
  return [
    ...clients.map((client) => { const agent = agents.find((a) => a.client_id === client.id); return { key: client.id, name: agent?.name || client.name, client, agent }; }),
    ...agents.filter((a) => !ids.has(a.client_id)).map((agent) => ({ key: agent.id, name: agent.name, agent })),
  ];
}

// O nome identifica o agente quando outro passa uma tarefa, então não pode repetir
export function freeName(name, agents) {
  const used = new Set(agents.map((a) => a.name.trim().toLowerCase()));
  const base = name.trim().slice(0, 26) || 'Assistente';
  let out = base;
  for (let n = 2; used.has(out.toLowerCase()); n++) out = `${base} ${n}`;
  return out;
}
