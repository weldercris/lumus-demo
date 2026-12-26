// Consultas e registros do MCP. Recebem o cliente da pessoa conectada: quem decide o que aparece e o que entra é o banco (migrações 007 a 023).
// Sem dependências, para rodar igual no Deno e nos testes em Node.
// deno-lint-ignore-file no-explicit-any
type Row = Record<string, any>;
type Db = { from: (table: string) => any; rpc: (fn: string, args: Row) => any };

type Table = { area: string; label: string; date?: string; done?: (r: Row) => boolean; fields: Record<string, string> };
const isDone = (r: Row) => r.done === true;
const isFull = (r: Row) => r.progress >= 100;
const notes = { notes: 'anotacoes' };
// Terapia não entra aqui de propósito (e o banco também bloqueia)
export const TABLES: Record<string, Table> = {
  exams: { area: 'saude', label: 'Exame', date: 'date', fields: notes },
  appointments: { area: 'saude', label: 'Consulta ou check-up', date: 'date', fields: { time: 'horario', ...notes } },
  workouts: { area: 'saude', label: 'Atividade física', date: 'date', done: isDone, fields: { minutes: 'minutos' } },
  bills: { area: 'financas', label: 'Conta a pagar', date: 'due_date', done: (r) => r.paid, fields: { amount: 'valor', recurrence: 'repete' } },
  transactions: { area: 'financas', label: 'Lançamento', date: 'date', fields: { amount: 'valor', kind: 'tipo' } },
  accounts: { area: 'financas', label: 'Conta ou carteira', fields: { opening_balance: 'saldo_inicial' } },
  finance_checkups: { area: 'financas', label: 'Check-up financeiro', date: 'date', fields: { period: 'periodo', ...notes } },
  tasks: { area: 'profissional', label: 'Tarefa', date: 'due_date', done: isDone, fields: notes },
  goals: { area: 'profissional', label: 'Meta', date: 'due_date', done: isFull, fields: { progress: 'progresso_pct', ...notes } },
  pdi_actions: { area: 'profissional', label: 'PDI', date: 'due_date', done: isFull, fields: { progress: 'progresso_pct', ...notes } },
  people: { area: 'social', label: 'Pessoa', fields: { relation: 'relacao', birthday: 'aniversario', ...notes } },
  important_dates: { area: 'social', label: 'Data importante', date: 'date', fields: { yearly: 'repete_todo_ano' } },
  meetups: { area: 'social', label: 'Encontro', date: 'date', fields: notes },
  devotionals: { area: 'espiritual', label: 'Devocional', date: 'date', fields: notes },
  prayers: { area: 'espiritual', label: 'Oração', done: (r) => r.answered, fields: notes },
  books: { area: 'leituras', label: 'Livro', done: (r) => r.status === 'concluido', fields: { author: 'autor', status: 'situacao', current_page: 'pagina_atual', total_pages: 'total_de_paginas' } },
  reading_notes: { area: 'leituras', label: 'Anotação de leitura', fields: notes },
  chores: { area: 'casa', label: 'Tarefa da casa', date: 'due_date', done: isDone, fields: { recurrence: 'repete' } },
  shopping_items: { area: 'casa', label: 'Compra', done: isDone, fields: { quantity: 'quantidade', category: 'categoria' } },
  topic_items: { area: '', label: 'Registro', date: 'date', done: isDone, fields: notes },
};
const WORDS: Record<string, string> = { none: 'não', daily: 'todo dia', weekly: 'toda semana', monthly: 'todo mês', yearly: 'todo ano', income: 'entrada', expense: 'saída', quero_ler: 'quero ler', concluido: 'concluído' };
const LIMIT = 1000;

const plain = (s: unknown) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
export const today = (now = new Date()) => now.toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
export function nextYearly(date: string, from: string) {
  const on = (year: number) => {
    const day = `${year}${date.slice(4)}`;
    // 29/02 em ano comum vira 28/02, como no banco
    return day.endsWith('-02-29') && new Date(`${day}T12:00:00Z`).getUTCMonth() !== 1 ? `${year}-02-28` : day;
  };
  const year = Number(from.slice(0, 4));
  return on(year) >= from ? on(year) : on(year + 1);
}
const cents = (rows: Row[]) => rows.reduce((a, r) => a + Math.round(Number(r.amount || 0) * 100), 0);

async function read(db: Db, table: string, filter = (q: any) => q): Promise<Row[]> {
  const { data, error } = await filter(db.from(table).select('*')).order('created_at', { ascending: false }).limit(LIMIT);
  if (error) throw new Error('Não consegui ler o Lumus agora.');
  return data;
}

async function base(db: Db) {
  const [areas, topics, profiles] = await Promise.all([read(db, 'areas'), read(db, 'topics'), db.from('profiles').select('id, name')]);
  if (profiles.error) throw new Error('Não consegui ler o Lumus agora.');
  // Autorizado, sempre enxerga os dois nomes; sem nenhum, foi desconectado
  if (!profiles.data.length) throw new Error('Este assistente não está autorizado no Lumus. Peça para a pessoa conectar de novo.');
  const areaName = new Map<string, string>(areas.map((a) => [a.id, a.name]));
  const topicById = new Map<string, Row>(topics.map((t) => [t.id, t]));
  const person = new Map<string, string>(profiles.data.map((p: Row) => [p.id, p.name]));
  return { areas: areas.reverse(), topics: topics.reverse(), areaName, topicById, person };
}
type Base = Awaited<ReturnType<typeof base>>;

// Registro livre: o tópico diz a área ou, sem tópico, ele está direto nela
const areaOf = (table: string, r: Row, b: Base) => table === 'topic_items' ? r.area ?? b.topicById.get(r.topic_id)?.area
  : table === 'goals' && r.area === 'casal' ? 'casa' : TABLES[table].area;

function show(table: string, r: Row, b: Base, userId: string) {
  const t = TABLES[table];
  const out: Row = { tipo: b.topicById.get(r.topic_id)?.title ?? t.label, area: b.areaName.get(areaOf(table, r, b)), titulo: r.title };
  if (t.date && r[t.date]) out.data = r[t.date];
  if (t.done) out.concluido = Boolean(t.done(r));
  for (const [field, name] of Object.entries(t.fields)) {
    const v = r[field];
    if (v !== null && v !== undefined && v !== '') out[name] = ['amount', 'opening_balance'].includes(field) ? Number(v) : WORDS[v] ?? v;
  }
  if (r.assignee) out.responsavel = b.person.get(r.assignee);
  if (r.linked_to?.length) out.de = r.linked_to.map((id: string) => b.person.get(id)).join(' e ');
  if (r.owner_id && r.owner_id !== userId) out.criado_por = b.person.get(r.owner_id);
  if (r.file_path) out.tem_anexo = true;
  // Só o que dá para concluir ou editar leva id
  if (EDITABLE.has(table) && (!r.owner_id || r.owner_id === userId || r.visibility === 'couple')) out.id = `${table}:${r.id}`;
  return out;
}

export async function listAreas(db: Db) {
  const [b, ...lists] = await Promise.all([base(db), ...Object.keys(TABLES).map((t) => read(db, t))]);
  const names = Object.keys(TABLES);
  return {
    areas: b.areas.map((a) => {
      const types: Record<string, number> = {};
      names.forEach((table, i) => {
        if (table === 'topic_items') return;
        const n = lists[i].filter((r) => areaOf(table, r, b) === a.id).length;
        if (n) types[TABLES[table].label] = n;
      });
      const items = lists[names.indexOf('topic_items')];
      const direct = items.filter((r) => r.area === a.id).length;
      return {
        nome: a.name, ...(a.visibility === 'private' && { so_sua: true }), registros_por_tipo: types, ...(direct && { registros_direto_na_area: direct }),
        topicos: b.topics.filter((t) => t.area === a.id).map((t) => ({ nome: t.title, registros: items.filter((r) => r.topic_id === t.id).length })),
      };
    }),
  };
}

const byName = (name: string, b: Base) => b.areas.find((a) => plain(a.name) === plain(name));
// Para gravar. Saúde fechada não aparece na lista: o banco recusa e explica como liberar
function areaToWrite(name: string, b: Base): string {
  const id = byName(name, b)?.id ?? (plain(name) === 'saude' ? 'saude' : undefined);
  if (!id) throw new Error(`Não encontrei a área "${name}". Áreas disponíveis: ${b.areas.map((a) => a.name).join(', ')}. Áreas novas são criadas no app.`);
  return id;
}

// Por nome, sem diferença de acento ou maiúsculas
function findTopic(name: string, area: string | undefined, b: Base) {
  const same = b.topics.filter((t) => plain(t.title) === plain(name) && (!area || plain(b.areaName.get(t.area)) === plain(area)));
  if (same.length === 1) return same[0];
  // Quem fala da área pelo nome não precisa de um tópico igual a ela
  if (!same.length && byName(name, b)) throw new Error(`"${name}" é uma área, não um tópico. Use area = "${byName(name, b)!.name}", sem topico.`);
  const list = (same.length ? same : b.topics).map((t) => `${t.title} (${b.areaName.get(t.area)})`).join(', ');
  throw new Error(same.length ? `Há mais de um tópico assim: ${list}. Informe também a área.` : `Não encontrei o tópico "${name}". Tópicos: ${list || 'nenhum'}. Tópico é opcional: dá para registrar direto na área, sem topico. Se a pessoa quiser um novo, use criar_topico.`);
}

export async function daySummary(db: Db, userId: string, { dias = 7 }: { dias?: number }, now = today()) {
  const end = addDays(now, dias);
  // Pendências contam também as atrasadas; compromissos, só daqui para a frente
  const pending = ['chores', 'tasks', 'bills', 'goals', 'pdi_actions', 'topic_items'];
  const events = ['appointments', 'exams', 'meetups'];
  const [b, dates, people, shopping, ...lists] = await Promise.all([
    base(db), read(db, 'important_dates'), read(db, 'people', (q) => q.not('birthday', 'is', null)), read(db, 'shopping_items', (q) => q.eq('done', false)),
    ...pending.map((t) => read(db, t, (q) => q.lte(TABLES[t].date!, end))),
    ...events.map((t) => read(db, t, (q) => q.gte('date', now).lte('date', end))),
  ]);
  const open = [...pending, ...events].flatMap((t, i) => lists[i].filter((r) => events.includes(t) || !TABLES[t].done?.(r)).map((r) => show(t, r, b, userId)));
  const yearly = [
    ...dates.map((r) => ({ ...show('important_dates', r, b, userId), data: r.yearly ? nextYearly(r.date, now) : r.date })),
    ...people.map((r) => ({ tipo: 'Aniversário', area: b.areaName.get('social'), titulo: r.title, data: nextYearly(r.birthday, now) })),
  ].filter((r) => r.data >= now && r.data <= end);
  const all: Row[] = [...open, ...yearly].sort((x: Row, y: Row) => x.data.localeCompare(y.data));
  return {
    hoje: now, ate: end, areas_consultadas: b.areas.map((a) => a.name),
    atrasados: all.filter((r) => r.data < now), para_hoje: all.filter((r) => r.data === now), proximos: all.filter((r) => r.data > now),
    lista_de_compras: shopping.map((r) => { const { titulo, quantidade, id } = show('shopping_items', r, b, userId); return { titulo, quantidade, id }; }),
  };
}

export type Search = { texto?: string; area?: string; topico?: string; desde?: string; ate?: string; so_pendentes?: boolean; limite?: number };
export async function search(db: Db, userId: string, { texto, area, topico, desde, ate, so_pendentes, limite = 30 }: Search) {
  const b = await base(db);
  let areaId: string | undefined;
  if (area) {
    areaId = byName(area, b)?.id;
    if (!areaId) throw new Error(`Não encontrei a área "${area}". Áreas disponíveis: ${b.areas.map((a) => a.name).join(', ')}.`);
  }
  const topic = topico ? findTopic(topico, area, b) : undefined;
  const period = Boolean(desde || ate);
  const tables = Object.keys(TABLES).filter((t) => (!topic || t === 'topic_items') && (!period || TABLES[t].date) && (!areaId || !TABLES[t].area || TABLES[t].area === areaId || (t === 'goals' && areaId === 'casa')));
  let partial = false;
  const words = plain(texto).split(/\s+/).filter(Boolean);
  const found = (await Promise.all(tables.map(async (t) => {
    const date = TABLES[t].date!;
    const rows = await read(db, t, (q) => {
      if (topic) q = q.eq('topic_id', topic.id);
      if (desde) q = q.gte(date, desde);
      if (ate) q = q.lte(date, ate);
      return q;
    });
    if (rows.length === LIMIT) partial = true;
    return rows.filter((r) => !areaId || areaOf(t, r, b) === areaId)
      .filter((r) => !so_pendentes || (TABLES[t].done && !TABLES[t].done!(r)))
      .map((r) => ({ when: r[date] || r.created_at.slice(0, 10), item: show(t, r, b, userId) }))
      .filter(({ item }) => { const { id: _, ...shown } = item; const text = plain(Object.values(shown).join(' ')); return words.every((w) => text.includes(w)); });
  }))).flat().sort((x, y) => y.when.localeCompare(x.when));
  return {
    encontrados: found.length, mostrados: Math.min(found.length, limite), registros: found.slice(0, limite).map((f) => f.item),
    ...(partial && { observacao: 'Há muitos registros; só os mil mais recentes de cada tipo foram consultados.' }),
  };
}

export async function financeSummary(db: Db, userId: string, { mes }: { mes?: string }, now = today()) {
  // Sem acesso, as listas viriam vazias e pareceriam um mês sem gastos
  if (!await call(db, 'assistant_reads', { p_area: 'financas' })) throw new Error('Este assistente não tem acesso à área Finanças. A pessoa pode permitir em Ajustes > Assistentes de IA.');
  const month = mes ?? now.slice(0, 7);
  const first = `${month}-01`;
  const [y, m] = month.split('-').map(Number);
  const last = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
  const [b, moves, bills, categories] = await Promise.all([
    base(db), read(db, 'transactions', (q) => q.gte('date', first).lte('date', last)),
    read(db, 'bills', (q) => q.lte('due_date', last)), read(db, 'finance_categories'),
  ]);
  const income = cents(moves.filter((r) => r.kind === 'income'));
  const spent = moves.filter((r) => r.kind === 'expense');
  const inMonth = bills.filter((r) => r.due_date >= first);
  const open = inMonth.filter((r) => !r.paid);
  const late = bills.filter((r) => !r.paid && r.due_date < first);
  const list = (rows: Row[]) => rows.sort((p, q) => p.due_date.localeCompare(q.due_date)).map((r) => show('bills', r, b, userId));
  return {
    mes: month, moeda: 'BRL', entradas: income / 100, saidas: cents(spent) / 100, saldo_dos_lancamentos: (income - cents(spent)) / 100,
    saidas_por_categoria: [...categories, { id: null, title: 'Sem categoria' }]
      .map((c) => ({ categoria: c.title, total: cents(spent.filter((r) => (r.category_id ?? null) === c.id)) / 100 }))
      .filter((c) => c.total > 0).sort((p, q) => q.total - p.total),
    contas_do_mes: { pagas: cents(inMonth.filter((r) => r.paid)) / 100, a_pagar: cents(open) / 100, em_aberto: list(open) },
    contas_atrasadas_de_meses_anteriores: list(late),
    ...((moves.length === LIMIT || bills.length === LIMIT) && { observacao: 'Há mais registros do que o limite da consulta; os totais podem estar incompletos.' }),
    ...(open.concat(late).some((r) => r.amount === null) && { contas_sem_valor: 'Há contas em aberto sem valor informado; elas não entram na soma.' }),
  };
}

// ---------- Registrar (só passa se a pessoa permitiu; ver migração 008) ----------
const REPEAT: Record<string, string> = { nao: 'none', todo_dia: 'daily', toda_semana: 'weekly', todo_mes: 'monthly', todo_ano: 'yearly' };
const SEES: Record<string, string> = { so_eu: 'private', outra_pessoa_ve: 'shared', os_dois_editam: 'couple' };
// tipo → tabela e, para cada campo aceito, a coluna. Título e quem_ve valem para todos
const KINDS: Record<string, { table: string; fields: Record<string, string>; fixed?: Row; today?: boolean; required?: string[] }> = {
  compra: { table: 'shopping_items', fields: { quantidade: 'quantity' } },
  tarefa_da_casa: { table: 'chores', fields: { data: 'due_date', repete: 'recurrence', responsavel: 'assignee' } },
  tarefa: { table: 'tasks', fields: { data: 'due_date', anotacoes: 'notes' } },
  meta: { table: 'goals', fields: { data: 'due_date', anotacoes: 'notes' }, fixed: { area: 'profissional' } },
  meta_do_casal: { table: 'goals', fields: { data: 'due_date', anotacoes: 'notes' }, fixed: { area: 'casal' } },
  pdi: { table: 'pdi_actions', fields: { data: 'due_date', anotacoes: 'notes' } },
  conta_a_pagar: { table: 'bills', fields: { data: 'due_date', valor: 'amount', repete: 'recurrence', categoria: 'category_id', de: 'linked_to' }, required: ['data'] },
  consulta: { table: 'appointments', fields: { data: 'date', horario: 'time', anotacoes: 'notes' } },
  exame: { table: 'exams', fields: { data: 'date', anotacoes: 'notes' } },
  atividade_fisica: { table: 'workouts', fields: { data: 'date', minutos: 'minutes' }, today: true },
  pessoa: { table: 'people', fields: { data: 'birthday', relacao: 'relation', anotacoes: 'notes' } },
  data_importante: { table: 'important_dates', fields: { data: 'date', repete: 'yearly' }, required: ['data'] },
  encontro: { table: 'meetups', fields: { data: 'date', anotacoes: 'notes' } },
  devocional: { table: 'devotionals', fields: { data: 'date', anotacoes: 'notes' }, today: true },
  oracao: { table: 'prayers', fields: { anotacoes: 'notes' } },
  livro: { table: 'books', fields: { autor: 'author' } },
  anotacao_de_leitura: { table: 'reading_notes', fields: { anotacoes: 'notes' } },
  registro_de_topico: { table: 'topic_items', fields: { topico: 'topic_id', data: 'date', anotacoes: 'notes' } },
};
export const KIND_NAMES = Object.keys(KINDS);
const EDITABLE = new Set([...Object.values(KINDS).map((k) => k.table), 'transactions']);

async function call(db: Db, fn: string, args: Row) {
  const { data, error } = await db.rpc(fn, args);
  // P0001 = recusa escrita por nós no banco, já em português
  if (error) throw new Error(error.code === 'P0001' ? error.message : 'O Lumus não aceitou estes dados. Nada foi gravado.');
  return data;
}

async function categoryId(db: Db, name: string) {
  const all = await read(db, 'finance_categories');
  const found = all.find((c) => plain(c.title) === plain(name));
  if (!found) throw new Error(`Não existe a categoria "${name}". ${all.length ? `Categorias: ${all.map((c) => c.title).join(', ')}.` : 'Nenhuma foi criada ainda.'} Escolha uma delas ou registre sem categoria; categorias novas são criadas no app.`);
  return found.id;
}

function people(who: string, b: Base, userId: string) {
  const other = [...b.person.keys()].filter((id) => id !== userId);
  if (who !== 'eu' && !other.length) throw new Error('A segunda pessoa ainda não está no Lumus.');
  return who === 'eu' ? [userId] : who === 'outra_pessoa' ? other : [userId, ...other];
}

async function save(db: Db, userId: string, table: string, row: Row, repetir: boolean, b: Base) {
  const id = await call(db, 'assistant_create', { p_table: table, p_data: row, p_repeat: repetir });
  const [saved] = await read(db, table, (q) => q.eq('id', id));
  const sees: Record<string, string> = { private: 'só a pessoa', shared: 'a outra pessoa também vê', couple: 'os dois veem e editam' };
  return { criado: saved ? show(table, saved, b, userId) : row.title, quem_ve: sees[saved?.visibility] ?? 'os dois veem e editam' };
}

const EVENTS = ['encontro', 'consulta', 'data_importante'];
export type Create = { tipo: string; titulo: string; quem_ve?: string; repetir?: boolean } & Row;
// Compromisso vai para a agenda quando tem horário (encontro) ou quando a área dele não existe mais.
// Fica nesta ferramenta porque o assistente pode estar com uma lista antiga, sem agenda_criar
export async function createItem(db: Db, userId: string, args: Create, now = today()) {
  const { tipo, titulo, data, horario, anotacoes, repete, quem_ve } = args;
  const event = async () => {
    if (!data || (!horario && tipo !== 'data_importante')) throw new Error(`Este compromisso vai para a agenda do Lumus. Chame criar_registro de novo com tipo "${tipo}", data e horario (HH:MM). Se for o dia inteiro, use horario "00:00". Nada foi gravado ainda.`);
    return { onde: 'na Agenda do Lumus', ...await calendarCreate(db, { titulo, data, horario: horario === '00:00' ? undefined : horario, anotacoes, repete,
      icone: { consulta: 'medico', encontro: 'encontro' }[tipo], quem_ve: quem_ve ?? (tipo === 'consulta' ? 'so_eu' : undefined) }) };
  };
  if (tipo === 'encontro' && horario) return event();
  try { return await createRecord(db, userId, args, now); } catch (e) {
    if (!(e as Error).message.includes('foi apagada do Lumus')) throw e;
    if (EVENTS.includes(tipo)) return event();
    throw new Error(`${(e as Error).message} Dá para guardar com tipo "registro_de_topico" em uma área que existe (veja listar_areas); na dúvida, pergunte à pessoa em qual.`);
  }
}
// O valor que a pessoa disse, no formato da coluna. Serve para criar e para editar
async function toColumn(db: Db, tipo: string, k: string, v: any, b: Base, userId: string) {
  if (k === 'categoria') return categoryId(db, v);
  if (k === 'de') return people(v, b, userId);
  if (k === 'responsavel') return people(v, b, userId)[0];
  if (k !== 'repete') return v;
  const allowed = tipo === 'data_importante' ? ['nao', 'todo_ano'] : tipo === 'conta_a_pagar' ? ['nao', 'todo_mes', 'todo_ano'] : ['nao', 'todo_dia', 'toda_semana', 'todo_mes'];
  if (!allowed.includes(v)) throw new Error(`Em "${tipo}", repete pode ser: ${allowed.join(', ')}.`);
  return tipo === 'data_importante' ? v === 'todo_ano' : REPEAT[v];
}
async function createRecord(db: Db, userId: string, { tipo, titulo, quem_ve, repetir = false, area, ...rest }: Create, now: string) {
  const kind = KINDS[tipo];
  const given = Object.entries(rest).filter(([, v]) => v !== undefined && v !== null && v !== '');
  const accepted = Object.keys(kind.fields);
  const extra = given.map(([k]) => k).filter((k) => !kind.fields[k]);
  if (extra.length) throw new Error(`"${tipo}" não tem: ${extra.join(', ')}. Aceita: titulo${accepted.map((f) => `, ${f}`).join('')}. Nada foi gravado.`);
  if (quem_ve && kind.table === 'bills') throw new Error('Finanças são sempre dos dois; envie sem quem_ve.');
  const missing = (kind.required || []).filter((f) => !given.some(([k]) => k === f));
  if (missing.length) throw new Error(`Falta informar: ${missing.join(', ')}.`);
  const b = await base(db);
  const free = kind.table === 'topic_items';
  if (free && !rest.topico && !area) throw new Error(`Falta informar a área (para registrar direto nela) ou o tópico. Áreas: ${b.areas.map((a) => a.name).join(', ')}.`);
  const home = areaOf(kind.table, kind.fixed ?? {}, b);
  // Os outros tipos têm área fixa: sem isto, a tarefa pedida em uma área iria parar em outra
  if (!free && area && !EVENTS.includes(tipo) && byName(area, b) && byName(area, b)!.id !== home) {
    throw new Error(`"${tipo}" não fica na área ${byName(area, b)!.name}. Para registrar nela, use tipo "registro_de_topico" com area. Nada foi gravado.`);
  }
  const row: Row = { title: titulo.trim(), ...kind.fixed, ...(quem_ve && { visibility: SEES[quem_ve] }) };
  if (free && !rest.topico) row.area = areaToWrite(area, b);
  if (kind.today) row.date = now;
  for (const [k, v] of given) {
    const col = kind.fields[k];
    row[col] = k === 'topico' ? findTopic(v, area, b).id : await toColumn(db, tipo, k, v, b, userId);
  }
  return save(db, userId, kind.table, row, repetir, b);
}

export async function createTopic(db: Db, userId: string, { area, nome, quem_ve }: { area: string; nome: string; quem_ve?: string }) {
  const b = await base(db);
  const areaId = areaToWrite(area, b);
  // Também reconhece o mesmo nome com ou sem acento
  const same = b.topics.find((t) => t.area === areaId && plain(t.title) === plain(nome));
  const made = await call(db, 'assistant_create_topic', { p_area: areaId, p_title: same?.title ?? nome.trim(), p_visibility: quem_ve ? SEES[quem_ve] : null });
  const [saved] = await read(db, 'topics', (q) => q.eq('id', made.id));
  const topico = { nome: saved?.title ?? nome, area: b.areaName.get(areaId), quem_ve: saved?.visibility === 'private' ? 'só a pessoa' : 'os dois veem e usam' };
  return made.ja_existia ? { nada_mudou: 'Este tópico já existia; use-o.', topico } : { criado: topico };
}

export type Expense = { descricao: string; valor: number; tipo?: string; data?: string; categoria?: string; de?: string; repetir?: boolean };
export async function addTransaction(db: Db, userId: string, { descricao, valor, tipo = 'saida', data, categoria, de, repetir = false }: Expense, now = today()) {
  const b = await base(db);
  return save(db, userId, 'transactions', {
    title: descricao.trim(), amount: valor, kind: tipo === 'entrada' ? 'income' : 'expense', date: data ?? now,
    ...(categoria && { category_id: await categoryId(db, categoria) }), ...(de && { linked_to: people(de, b, userId) }),
  }, repetir, b);
}

export async function complete(db: Db, userId: string, { id }: { id: string }) {
  const [table, uuid] = id.split(':');
  const b = await base(db);
  const { ja_estava, ...row } = await call(db, 'assistant_complete', { p_table: table, p_id: uuid });
  const item = show(table, row, b, userId);
  if (ja_estava) return { nada_mudou: 'Já estava concluído, ou acabou de ser.', registro: item };
  // Tarefa que se repete reabre com a próxima data
  if (table === 'chores' && !row.done) return { concluido: row.title, proxima_vez: row.due_date };
  return { concluido: item, ...(table === 'bills' && row.recurrence !== 'none' && { observacao: 'A conta do próximo período já está criada.' }) };
}

// Campos do registro que já existe, por tabela. Quem vê, área e tópico não mudam por aqui (migração 029)
export type Edit = { id: string; limpar?: string[] } & Row;
export async function editItem(db: Db, userId: string, { id, titulo, limpar = [], ...rest }: Edit) {
  const [table, uuid] = id.split(':');
  const tipo = KIND_NAMES.find((k) => KINDS[k].table === table);
  const fields: Record<string, string> = table === 'transactions' ? { data: 'date', valor: 'amount', categoria: 'category_id', de: 'linked_to' } : tipo ? { ...KINDS[tipo].fields } : {};
  delete fields.topico;
  if (!Object.keys(fields).length) throw new Error('Este tipo de registro não pode ser editado por aqui.');
  const given = Object.entries(rest).filter(([, v]) => v !== undefined && v !== null);
  const extra = [...given.map(([k]) => k), ...limpar].filter((k) => !fields[k]);
  if (extra.length) throw new Error(`Este registro não tem: ${extra.join(', ')}. Dá para mudar: titulo, ${Object.keys(fields).join(', ')}. Nada foi gravado.`);
  const both = limpar.filter((k) => given.some(([g]) => g === k));
  if (both.length) throw new Error(`Ou muda, ou limpa: ${both.join(', ')}. Nada foi gravado.`);
  const b = await base(db);
  const row: Row = { ...(titulo && { title: titulo.trim() }) };
  for (const [k, v] of given) row[fields[k]] = await toColumn(db, tipo ?? '', k, v, b, userId);
  for (const k of limpar) row[fields[k]] = null;
  if (!Object.keys(row).length) throw new Error('Informe o que muda. Nada foi gravado.');
  const { nada_mudou, ...saved } = await call(db, 'assistant_edit', { p_table: table, p_id: uuid, p_data: row });
  return { [nada_mudou ? 'ja_estava_assim' : 'editado']: show(table, saved, b, userId) };
}

// ---------- Escritório (migração 013): cada assistente só alcança a própria mesa ----------
const DESK: Record<string, string> = { fila: 'na fila', fazendo: 'fazendo', duvida: 'esperando resposta da pessoa' };
export async function myDesk(db: Db) {
  const d = await call(db, 'office_desk', {});
  return {
    voce: { nome: d.name, ...(d.job && { funcao: d.job }), ...(d.persona && { persona: d.persona }) },
    ...(d.colleagues && { colegas: d.colleagues.map((c: Row) => ({ nome: c.name, ...(c.job && { funcao: c.job }) })) }),
    tarefas: d.tasks.map((t: Row) => ({
      id: t.id, titulo: t.title, ...(t.details && { detalhes: t.details }), ...(t.urgent && { urgente: true }), situacao: DESK[t.status],
      pedida_por: t.by_agent ? `agente ${t.from ?? 'removido'}` : 'a pessoa',
      ...(t.note && { sua_ultima_mensagem: t.note }), ...(t.answer && { resposta_da_pessoa: t.answer }),
    })),
  };
}
export async function reportTask(db: Db, { id, situacao, mensagem }: { id: string; situacao: string; mensagem?: string }) {
  await call(db, 'office_report', { p_task: id, p_status: situacao, p_note: mensagem ?? null });
  return { registrado: situacao, ...(situacao !== 'fazendo' && { observacao: 'A pessoa recebeu um aviso.' }) };
}
export async function delegateTask(db: Db, { para, titulo, detalhes, urgente = false }: { para: string; titulo: string; detalhes?: string; urgente?: boolean }) {
  const r = await call(db, 'office_delegate', { p_to: para, p_title: titulo, p_details: detalhes ?? null, p_urgent: urgente });
  return { na_mesa_de: r.to, situacao: r.status === 'aprovar' ? 'espera a pessoa aprovar no Lumus' : 'na fila' };
}

// ---------- Agenda (migração 019): o que falta registrar no Google, feito pelo conector de agenda do próprio assistente ----------
const nextDay = (d: string) => addDays(d.slice(0, 10), 1);
export function googleEvent(e: Row) {
  const acao = e.cancelled ? 'apagar' : e.sent ? 'atualizar' : 'criar';
  const out: Row = { id: e.id, versao: e.rev, acao, titulo: e.title };
  if (e.google_id) out.id_google = e.google_id;
  // No formato do Google: em dia inteiro, o fim é o dia seguinte ao último
  if (e.all_day) Object.assign(out, { dia_inteiro: true, inicio: e.starts_at.slice(0, 10), fim: nextDay(e.ends_at) });
  else Object.assign(out, { inicio: e.starts_at.slice(0, 19), fim: e.ends_at.slice(0, 19) });
  if (e.location) out.local = e.location;
  if (e.notes) out.anotacoes = e.notes;
  if (e.recurrence !== 'none') {
    const until = e.until && (e.all_day ? e.until.replace(/-/g, '') : `${nextDay(e.until).replace(/-/g, '')}T025959Z`);
    out.repeticao = `RRULE:FREQ=${e.recurrence.toUpperCase()}${until ? `;UNTIL=${until}` : ''}`;
  }
  return out;
}
export const EVENT_ICONS = ['calendario', 'coracao', 'encontro', 'casal', 'comida', 'cinema', 'bolo', 'festa', 'medico', 'profissional', 'igreja', 'treino', 'viagem', 'casa'];
type NewEvent = { titulo: string; data: string; horario?: string; data_fim?: string; horario_fim?: string; icone?: string; local?: string; anotacoes?: string; repete?: string; repete_ate?: string; lembretes?: number[]; quem_ve?: string; enviar_google?: boolean };
export function eventRow(a: NewEvent) {
  const allDay = !a.horario;
  if (allDay && a.horario_fim) throw new Error('Informe também o horário de começo.');
  const start = `${a.data}T${a.horario ?? '00:00'}:00`;
  let end = `${a.data_fim ?? a.data}T${allDay ? '00:00' : a.horario_fim ?? a.horario}:00`;
  // Sem dizer o fim, dura uma hora. Terminando mais cedo que o começo, é na madrugada seguinte
  if (!allDay && !a.horario_fim && !a.data_fim) end = new Date(Date.parse(`${start}Z`) + 3600000).toISOString().slice(0, 19);
  else if (!allDay && !a.data_fim && end < start) end = `${addDays(a.data, 1)}T${a.horario_fim}:00`;
  return {
    p_title: a.titulo, p_starts: start, p_ends: end, p_all_day: allDay, p_icon: a.icone ?? 'calendario', p_location: a.local ?? null, p_notes: a.anotacoes ?? null,
    p_recurrence: { todo_dia: 'daily', toda_semana: 'weekly', todo_mes: 'monthly', todo_ano: 'yearly' }[a.repete ?? ''] ?? 'none', p_until: a.repete_ate ?? null,
    p_reminders: allDay || !a.lembretes ? null : [...new Set(a.lembretes)], p_visibility: { so_eu: 'private', outra_pessoa_ve: 'shared' }[a.quem_ve ?? ''] ?? 'couple', p_google: a.enviar_google ?? true,
  };
}
export async function calendarCreate(db: Db, args: NewEvent) {
  const row = eventRow(args);
  await call(db, 'calendar_create', row);
  return { criado: row.p_title, inicio: row.p_all_day ? args.data : row.p_starts, fim: row.p_all_day ? row.p_ends.slice(0, 10) : row.p_ends, dia_inteiro: row.p_all_day,
    google: row.p_google ? 'pendente: se você tiver acesso ao Google Agenda, chame agenda_pendente e registre lá agora' : 'não vai para o Google' };
}
export async function calendarList(db: Db, { desde = today(), ate = addDays(desde, 60), texto }: { desde?: string; ate?: string; texto?: string }) {
  if (ate < desde) throw new Error('A data final precisa ser depois da inicial.');
  const words = plain(texto ?? '').split(/\s+/).filter(Boolean);
  const rows: Row[] = await call(db, 'calendar_list', { p_from: desde, p_to: ate });
  const eventos = rows.filter((e) => { const t = plain([e.title, e.location, e.notes].filter(Boolean).join(' ')); return words.every((w) => t.includes(w)); }).map((e) => {
    const out: Row = { id: e.id, versao: e.rev, titulo: e.title, inicio: e.at.slice(0, e.all_day ? 10 : 16), fim: e.ends.slice(0, e.all_day ? 10 : 16) };
    if (e.all_day) out.dia_inteiro = true;
    if (e.location) out.local = e.location;
    if (e.notes) out.anotacoes = e.notes;
    if (e.recurrence !== 'none') Object.assign(out, { repete: { daily: 'todo_dia', weekly: 'toda_semana', monthly: 'todo_mes', yearly: 'todo_ano' }[e.recurrence as string], ...(e.until && { repete_ate: e.until }) });
    if (!e.mine) out.criado_por = 'outra pessoa do casal';
    if (!e.can_delete) out.so_quem_criou_apaga = true;
    return out;
  });
  return { desde, ate, eventos, ...(rows.length === 300 && { observacao: 'Há mais eventos no período. Use um período menor.' }) };
}
export async function calendarDelete(db: Db, { id, versao }: { id: string; versao: number }) {
  const r = await call(db, 'calendar_delete', { p_id: id, p_rev: versao });
  return { apagado: r.title, ...(r.repeats && { observacao: 'Era um evento que se repete: todas as datas saíram.' }),
    google: r.result !== 'pendente' ? 'não havia nada para apagar lá' : r.mine_google ? 'falta apagar no Google: se você tiver acesso ao Google Agenda, chame agenda_pendente e apague lá agora' : 'falta apagar no Google da outra pessoa do casal; o assistente dela cuida disso' };
}
export async function calendarQueue(db: Db) {
  const list = (await call(db, 'calendar_queue', {})).map(googleEvent);
  return { fuso: 'America/Sao_Paulo', eventos: list, ...(!list.length && { observacao: 'Nada pendente: a agenda do Google está em dia.' }) };
}
export async function calendarConfirm(db: Db, { id, versao, id_google }: { id: string; versao: number; id_google?: string }) {
  const r = await call(db, 'calendar_confirm', { p_id: id, p_rev: versao, p_google_id: id_google ?? null });
  return r === 'pendente' ? { situacao: 'ainda pendente', observacao: 'O evento mudou no Lumus depois da leitura. Chame agenda_pendente de novo e faça a nova ação.' } : { situacao: r };
}
