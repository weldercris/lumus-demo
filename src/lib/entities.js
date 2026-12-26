// Uma entrada por tabela: as telas de lista e formulário são geradas daqui.
// kanban = entra no quadro da área (a tabela precisa das colunas done e doing)
const title = (label = 'Título') => ({ name: 'title', label, type: 'text', required: true });
const notes = { name: 'notes', label: 'Anotações', type: 'textarea' };
const date = (name = 'date', label = 'Data', extra) => ({ name, label, type: 'date', ...extra });
const done = { name: 'done', label: 'Concluído', type: 'check' };
const progress = { name: 'progress', label: 'Progresso (%)', type: 'number', min: 0, max: 100, default: 0 };
const select = (name, label, options) => ({ name, label, type: 'select', options, default: options[0][0] });

const category = { name: 'category_id', label: 'Categoria', type: 'category' };

export const ENTITIES = {
  exams: { label: 'Exames', fields: [title('Exame'), date(), { name: 'file_path', label: 'Arquivo (PDF ou foto)', type: 'file' }, notes] },
  appointments: { label: 'Consultas e check-ups', fields: [title(), date(), { name: 'time', label: 'Horário', type: 'time' }, notes] },
  workouts: { label: 'Atividade física', check: 'done', fields: [title('Atividade'), date('date', 'Data', { today: true }), { name: 'minutes', label: 'Minutos', type: 'number', min: 0 }, done] },
  therapy_notes: { label: 'Terapia', alwaysPrivate: true, fields: [title(), date('date', 'Data', { today: true }), notes] },
  goals: { label: 'Metas e objetivos', fields: [title('Meta'), date('due_date', 'Prazo'), progress, notes] },
  tasks: { label: 'Tarefas', check: 'done', kanban: true, fields: [title('Tarefa'), date('due_date', 'Prazo'), done, notes] },
  pdi_actions: { label: 'PDI', fields: [title('Ação de desenvolvimento'), date('due_date', 'Prazo'), progress, notes] },
  books: { label: 'Livros', fields: [title('Livro'), { name: 'author', label: 'Autor', type: 'text' }, select('status', 'Situação', [['quero_ler', 'Quero ler'], ['lendo', 'Lendo'], ['concluido', 'Concluído']]), { name: 'current_page', label: 'Página atual', type: 'number', min: 0 }, { name: 'total_pages', label: 'Total de páginas', type: 'number', min: 1 }] },
  reading_notes: { label: 'Anotações de leitura', fields: [title('Livro e assunto'), notes] },
  people: { label: 'Pessoas', fields: [title('Nome'), { name: 'relation', label: 'Relação (família, amigo...)', type: 'text' }, date('birthday', 'Aniversário'), notes] },
  important_dates: { label: 'Datas importantes', fields: [title(), date('date', 'Data', { required: true }), { name: 'yearly', label: 'Repete todo ano', type: 'check', default: true }] },
  meetups: { label: 'Encontros', fields: [title('Com quem / o quê'), date(), notes] },
  devotionals: { label: 'Devocional', fields: [title('Leitura'), date('date', 'Data', { today: true, required: true }), notes] },
  prayers: { label: 'Orações', check: 'answered', fields: [title('Pedido'), { name: 'answered', label: 'Respondida', type: 'check' }, notes] },
  chores: { label: 'Tarefas da casa', check: 'done', kanban: true, fields: [title('Tarefa'), date('due_date', 'Quando'), select('recurrence', 'Repetir', [['none', 'Não repete'], ['daily', 'Todo dia'], ['weekly', 'Toda semana'], ['monthly', 'Todo mês']]), { name: 'assignee', label: 'Quem faz', type: 'person' }, done] },
  shopping_items: { label: 'Compras', check: 'done', quickAdd: true, fields: [title('Item'), { name: 'quantity', label: 'Quantidade', type: 'text' }, { name: 'category', label: 'Categoria', type: 'text' }, done] },
  // Finanças: sem privacidade, com vínculo opcional
  bills: { label: 'Contas a pagar', finance: true, check: 'paid', order: ['due_date', true], fields: [title('Conta'), { name: 'amount', label: 'Valor (R$)', type: 'money' }, date('due_date', 'Vencimento', { required: true }), category, select('recurrence', 'Repetir', [['none', 'Não repete'], ['monthly', 'Todo mês'], ['yearly', 'Todo ano']]), { name: 'paid', label: 'Paga', type: 'check' }] },
  transactions: { label: 'Lançamentos', finance: true, order: ['date', false], fields: [title('Descrição'), { name: 'amount', label: 'Valor (R$)', type: 'money', required: true }, select('kind', 'Tipo', [['expense', 'Saída'], ['income', 'Entrada']]), date('date', 'Data', { today: true, required: true }), category] },
  finance_categories: { label: 'Categorias', finance: true, noLink: true, order: ['title', true], fields: [title('Categoria')] },
  accounts: { label: 'Contas e carteiras', finance: true, fields: [title('Nome'), { name: 'opening_balance', label: 'Saldo inicial (R$)', type: 'money', default: 0 }] },
  finance_checkups: { label: 'Check-ups', finance: true, fields: [title('Resumo'), select('period', 'Período', [['mensal', 'Mensal'], ['anual', 'Anual']]), date('date', 'Data', { today: true, required: true }), notes] },
  // Registros livres: em um tópico criado pelo casal (topic_id) ou direto na área (area)
  topic_items: { label: 'Registro', check: 'done', kanban: true, fields: [title(), date(), done, notes] },
};

// Regras de privacidade que o registro herda do tópico (o banco também confere)
export const topicEntity = (topic) => ({
  ...ENTITIES.topic_items, label: topic.title, alwaysPrivate: topic.visibility === 'private', alwaysCouple: topic.area === 'financas',
});

// O mesmo para o registro direto na área, sem tópico
export const DIRECT = 'geral'; // a aba deles
export const areaEntity = (area) => ({
  ...ENTITIES.topic_items, label: area.name, alwaysPrivate: area.visibility === 'private', alwaysCouple: area.id === 'financas',
});

// Áreas originais: os modelos prontos (tabs) e o padrão para trazer de volta uma que foi apagada.
// Nome, cor e ícone em uso vêm da tabela areas (src/lib/areas.js)
export const AREAS = {
  saude: { name: 'Saúde', color: '#17684B', hint: 'Exames, treino, terapia', tabs: ['appointments', 'exams', 'workouts', 'therapy_notes'] },
  financas: { name: 'Finanças', color: '#2B44B8', hint: 'Contas e check-ups', tabs: ['bills', 'transactions', 'finance_categories', 'accounts', 'finance_checkups'] },
  profissional: { name: 'Profissional', color: '#5B2E91', hint: 'Metas, PDI, tarefas', tabs: ['tasks', 'goals', 'pdi_actions'] },
  social: { name: 'Social', color: '#8E1F4F', hint: 'Família e amigos', tabs: ['people', 'important_dates', 'meetups'] },
  espiritual: { name: 'Espiritual', color: '#7A5200', hint: 'Deus, igreja, comunhão', tabs: ['devotionals', 'prayers'] },
  leituras: { name: 'Leituras', color: '#3D4A5C', hint: 'Livros e anotações', tabs: ['books', 'reading_notes'] },
  casa: { name: 'Casa', color: '#0C6670', hint: 'Tarefas, compras, metas', tabs: ['chores', 'shopping_items', 'goals'] },
};
