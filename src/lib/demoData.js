// Dados de exemplo da demonstração. Tudo inventado; as datas são contadas a partir de hoje
import { AREAS } from './entities.js';
import { COLORS, decimal, DEBT_KINDS, END, FIFTH, itemTotal, LATE, START } from './finance.js';
import { endOf } from './reportMath.js';
import { EVERY_DAY, nextAt } from './schedule.js';
import { today } from './scope.js';

export const DEMO_USERS = [{ id: 'u1', name: 'Ana' }, { id: 'u2', name: 'Leo' }];
// Tela Usuários, com pessoas inventadas
export function demoPeople() {
  const iso = (days) => new Date(Date.now() + days * 864e5).toISOString();
  const person = (id, name, phone, extra) => ({ id, name, phone: `+55119000000${phone}`, admin: false, active: true, until: null, can_invite: false, created_at: iso(-40), partner: null, offer: null, ...extra });
  return {
    users: [person('u1', 'Ana', '00', { admin: true, can_invite: true, partner: 'u2' }), person('u2', 'Leo', '01', { partner: 'u1' }), person('u3', 'Bia', '02', { until: iso(60).slice(0, 10), can_invite: true }),
      person('u4', 'Caio', '03', { partner: 'u5', can_invite: true }), person('u5', 'Duda', '04', { partner: 'u4' }), person('u6', 'Edu', '05', { until: iso(-5).slice(0, 10) }), person('u7', 'Flávia', '06', { active: false })],
    requests: [{ id: 'p1', name: 'Gabi', phone: '+5511900000007', refused: false, created_at: iso(-1) }],
    invites: [{ id: 'c1', name: 'Hugo', phone: '+5511900000008', expires_at: iso(5), host: 'Bia', until: null, can_invite: false }],
  };
}
export const SPOTS = {
  masp: { lat: -23.5614, lng: -46.6559 }, // Av. Paulista
  parque: { lat: -23.5874, lng: -46.6576 }, // Parque Ibirapuera
  republica: { lat: -23.5434, lng: -46.6423 }, // Praça da República
};

const ago = (minutes) => new Date(Date.now() - minutes * 60000).toISOString();
const HOUR = 60, DAY = 1440;
let order = 0;
// Cada um um pouco mais velho que o anterior, para a ordem da lista ser a daqui
const row = (o) => ({ id: crypto.randomUUID(), owner_id: 'u1', visibility: 'couple', created_at: ago(DAY + ++order), ...o });
const leo = (o) => row({ owner_id: 'u2', ...o });
const month = (n) => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };

function finance() {
  const [FIXED, PARCEL, CARD, FOOD_CASH, TAX] = DEBT_KINDS;
  const stamp = { created_at: ago(20 * DAY), updated_at: ago(20 * DAY), updated_by: 'u1' };
  const day = Number(today().slice(8));
  const debts = [], incomes = [], debt_items = [];
  const finance_categories = ['Moradia', 'Mercado', 'Saúde e academia', 'Compras parceladas', 'Trabalho', 'Transporte'].map((title, i) => ({ id: crypto.randomUUID(), title, color: COLORS[i], created_at: ago(30 * DAY) }));
  const CATEGORY = { Aluguel: 0, 'Condomínio': 0, Energia: 0, Internet: 0, 'Mercado do mês': 1, 'Vale-alimentação': 1, Academia: 2, Notebook: 3, 'Sofá': 3, 'Salário da Ana': 4, 'Salário do Leo': 4, 'Projeto extra': 4, IPVA: 5, 'Conserto da bicicleta': 5 };
  const category_id = (title) => finance_categories[CATEGORY[title]]?.id ?? null;
  const debt = (k, title, amount, due, period, kind, more) => {
    const m = month(k); const paid = k < 0 || (k === 0 && due < day);
    const d = { id: crypto.randomUUID(), title, amount: amount.toFixed(2), due: m, due_date: `${m}-${String(due).padStart(2, '0')}`, period, status: paid ? 'Pago' : 'Em aberto', kind, installment: null, installments: null, notes: null, shopping: null, category_id: category_id(title), ...stamp, ...more };
    debts.push(d); return d;
  };
  const list = (k, title, items, done) => {
    const d = debt(k, title, 0, 27, END, FOOD_CASH, { shopping: true, due_date: null });
    items.forEach(([name, quantity, price], i) => debt_items.push({ id: crypto.randomUUID(), debt_id: d.id, title: name, quantity: quantity.toFixed(3), price: price === null ? null : price.toFixed(2), done: i < done, created_at: ago(DAY - i), created_by: 'u1' }));
    d.amount = decimal(debt_items.filter((i) => i.debt_id === d.id).reduce((s, i) => s + (itemTotal(i) ?? 0), 0));
  };
  for (let k = -4; k <= 8; k++) {
    const wave = Math.abs((k * 137) % 11) * 31; // varia de um mês para outro, sempre igual
    debt(k, 'Aluguel', 1850, 5, FIFTH, FIXED);
    debt(k, 'Condomínio', 420, 10, START, FIXED);
    debt(k, 'Energia', 148.3 + wave / 4, 12, START, FIXED);
    debt(k, 'Internet', 99.9, 15, START, FIXED);
    debt(k, 'Academia', 119.8, 20, END, FIXED);
    debt(k, 'Cartão de crédito', 690.45 + wave * 2, 25, END, CARD);
    if (k <= 5) debt(k, 'Notebook', 349.9, 18, END, PARCEL, { installment: 7 + k, installments: 12 });
    if (k <= 2) debt(k, 'Sofá', 219, 22, END, PARCEL, { installment: 8 + k, installments: 10 });
    if (month(k).endsWith('-01')) debt(k, 'IPVA', 1130, 20, END, TAX, { notes: 'Cota única com desconto.' });
    const income = (title, amount, period, kind = 'Dinheiro') => incomes.push({ id: crypto.randomUUID(), title, amount: amount.toFixed(2), month: month(k), period, kind, notes: null, category_id: category_id(title), ...stamp });
    income('Salário da Ana', 3400, FIFTH); income('Salário do Leo', 2950, FIFTH);
    income('Vale-alimentação', 620, START, 'Alimentação');
    if (k % 3 !== 1) income('Projeto extra', 480 + wave, END);
  }
  debt(0, 'Conserto da bicicleta', 85, 1, null, null, { due: LATE, due_date: null, status: 'Em aberto' });
  list(-1, 'Mercado do mês', [['Arroz 5 kg', 1, 27.9], ['Feijão', 3, 8.49], ['Café', 2, 21.9], ['Azeite', 1, 34.9]], 4);
  list(0, 'Mercado do mês', [['Arroz 5 kg', 1, 28.5], ['Café', 2, 22.4], ['Leite', 12, 5.29], ['Queijo minas', 0.45, 49.9], ['Frutas da semana', 1, 45], ['Detergente', 4, 2.79], ['Chocolate', 2, null]], 3);
  list(1, 'Aniversário do Leo', [['Bolo', 1, 95], ['Balões', 2, 12.9], ['Suco', 4, 9.5]], 0);
  // Carteira: o que já entrou e saiu neste mês
  const wallet = (title, kind, bank, opening, i) => ({ id: crypto.randomUUID(), title, kind, bank, opening: opening.toFixed(2), in_total: kind !== 'Vale', notes: null, created_at: ago(20 * DAY - i) });
  const wallets = [wallet('Conta da casa', 'Conta corrente', 'Nubank', 1480.35, 0), wallet('Conta do Leo', 'Conta corrente', 'Itaú', 612.9, 1), wallet('Reserva', 'Poupança', 'Caixa', 5200, 2), wallet('Vale-alimentação', 'Vale', null, 184.6, 3)];
  const [home, his, savings, food] = wallets.map((w) => w.id);
  const wallet_moves = [];
  const move = (title, amount, date, more) => wallet_moves.push({ id: crypto.randomUUID(), from_id: null, to_id: null, title, amount: Number(amount).toFixed(2), date, debt_id: null, income_id: null, notes: null, created_at: ago(DAY - wallet_moves.length), created_by: 'u1', ...more });
  const first = `${month(0)}-01`;
  incomes.filter((i) => i.month === month(0) && i.period !== END).forEach((i) => move(i.title, i.amount, first, { income_id: i.id, to_id: i.title.includes('Leo') ? his : i.kind === 'Dinheiro' ? home : food }));
  debts.filter((d) => d.due === month(0) && d.status === 'Pago').forEach((d) => move(d.title, d.amount, d.due_date, { debt_id: d.id, from_id: home }));
  move('Guardar para a viagem', 300, first, { from_id: his, to_id: savings });
  move('Padaria', 18.9, today(), { from_id: home });
  move('Feira', 46.5, today(), { from_id: food });
  return { debts, incomes, debt_items, finance_imports: [], finance_categories, wallets, wallet_moves };
}

export function seed() {
  order = 0;
  const TRIP = 'a7c0f3de-5b1e-4f0a-9d53-8f2f6f0a1c11'; // área criada pelo casal
  const topics = ['Roteiro', 'Reservas'].map((title) => row({ title, area: TRIP }));
  const garden = row({ title: 'Plantas', area: 'casa' });
  const surprise = row({ title: 'Ideias de presente', area: 'social', visibility: 'private' });
  const inTrip = (topic, title, more) => row({ title, topic_id: topic.id, done: false, ...more });
  const tabs = { saude: ['appointments', 'exams', 'workouts', 'therapy_notes'], profissional: ['tasks', 'goals', 'pdi_actions'], social: ['people', 'important_dates'], espiritual: ['devotionals', 'prayers'], leituras: ['books', 'reading_notes'], casa: ['chores', 'shopping_items', 'goals'] };
  const at = (n, time) => `${today(n)}T${time}:00`;
  const event = (title, icon, n, from, to, more) => row({ title, icon, all_day: false, starts_at: at(n, from), ends_at: at(n, to), location: null, notes: null, recurrence: 'none', until: null, reminders: [1440, 30], google: 'nao', google_id: null, google_by: null, cancelled_at: null, ...more });
  const office = { owner_id: 'u1', client_id: null, can_delegate: false, needs_approval: false };
  const [museum, park] = [row({ name: 'Museu', ...SPOTS.masp, radius: 150, cep: null, street: 'Avenida Paulista', number: '1578', city: 'São Paulo/SP' }), row({ name: 'Parque', ...SPOTS.parque, radius: 300, cep: null, street: null, number: null, city: 'São Paulo/SP' })];
  const helper = { id: crypto.randomUUID(), name: 'Lumi', job: 'Claude pessoal', persona: 'Organizada e direta.', created_at: ago(9 * DAY), ...office, client_id: 'c1', can_delegate: true };
  const deployer = { id: crypto.randomUUID(), name: 'Foguete', job: 'Publicar o site', persona: 'Cuidadoso: testa antes.', created_at: ago(8 * DAY), ...office, needs_approval: true };
  const task = (agent, o) => ({ id: crypto.randomUUID(), owner_id: 'u1', agent_id: agent.id, from_agent: null, by_agent: false, details: null, urgent: false, status: 'fila', note: null, answer: null, created_at: ago(DAY), updated_at: ago(HOUR), ...o });
  const quoteLast = (list) => { list[4].reply_to = list[3].id; return list; }; // a pipoca responde aos ingressos
  const say = (sender_id, minutes, body, read = true) => ({ id: crypto.randomUUID(), sender_id, recipient_id: sender_id === 'u1' ? 'u2' : 'u1', body, created_at: ago(minutes), read_at: read ? ago(minutes - 1) : null });
  const mark = (o, minutes, note = null, more) => { const r = { ...row({ note, resolved_at: null, seen_at: ago(minutes), created_at: ago(minutes), ...o }), ...more }; return { ...r, expires_at: endOf(r) }; };
  const past = (owner_id, dest_name, spot, vehicle, days, minutes, status = 'arrived') => ({ id: crypto.randomUUID(), owner_id, vehicle, dest_name, dest_lat: spot.lat, dest_lng: spot.lng, dest_radius: 150, status, started_at: ago(days * DAY + minutes), ended_at: ago(days * DAY), lat: null, lng: null, accuracy: null, last_at: ago(days * DAY), gap_since: null });
  const notice = (user_id, minutes, title, body, url, read) => ({ id: crypto.randomUUID(), user_id, title, body, url, created_at: ago(minutes), read_at: read ? ago(minutes - 5) : null });

  return {
    profiles: DEMO_USERS.map((u) => ({ ...u })),
    preferences: DEMO_USERS.map((u) => ({ user_id: u.id, push: true, telegram: true, area_visibility: { saude: 'private', casa: 'couple' }, hidden_areas: [], area_order: ['casa', 'financas', TRIP, 'saude', 'profissional', 'leituras', 'social', 'espiritual'], area_screens: {}, kanban_areas: ['profissional', TRIP] })),
    areas: [...Object.entries(AREAS).map(([id, a], i) => ({ id, owner_id: 'u1', name: a.name, hint: a.hint, color: a.color, icon: id, visibility: 'couple', created_at: ago(40 * DAY - i) })),
      { id: TRIP, owner_id: 'u2', name: 'Viagem', hint: 'Férias na praia', color: '#9A3412', icon: 'viagem', visibility: 'couple', created_at: ago(12 * DAY) }],
    active_tabs: DEMO_USERS.flatMap((u) => Object.entries(tabs).flatMap(([area, list]) => list.map((tab) => ({ id: crypto.randomUUID(), user_id: u.id, area, tab, created_at: ago(30 * DAY) })))),
    topics: [...topics, garden, surprise],
    topic_items: [
      inTrip(topics[0], 'Passeio de barco', { date: today(24) }), inTrip(topics[0], 'Escolher a trilha', { date: today(5), doing: true }), inTrip(topics[0], 'Ver a previsão do tempo', { date: today(18) }),
      inTrip(topics[1], 'Pagar a pousada', { date: today(3), notes: 'Metade agora, metade na chegada.' }), inTrip(topics[1], 'Comprar as passagens', { done: true, date: today(-6) }), leo({ title: 'Alugar o carro', topic_id: topics[1].id, done: false, doing: true }),
      row({ id: 'documentos-da-viagem', title: 'Separar os documentos', area: TRIP, done: false, date: today(6) }),
      row({ title: 'Trocar o vaso da samambaia', topic_id: garden.id, done: false, date: today(2) }), row({ title: 'Adubar a horta', topic_id: garden.id, done: true }),
      row({ title: 'Vinil da banda favorita', topic_id: surprise.id, done: false, visibility: 'private' }),
    ],
    attachments: [row({ table_name: 'topic_items', record_id: 'documentos-da-viagem', path: 'exemplo/lista.txt', name: 'lista-de-documentos.txt', size: 18 })],
    chores: [row({ title: 'Lavar a louça', due_date: today(), recurrence: 'daily', assignee: 'u2', done: false }), row({ title: 'Trocar a roupa de cama', due_date: today(3), recurrence: 'weekly', assignee: null, done: false }), row({ title: 'Levar o lixo reciclável', due_date: today(-1), recurrence: 'none', assignee: 'u1', done: false }), row({ title: 'Limpar a geladeira', due_date: today(-4), recurrence: 'none', assignee: 'u2', done: true })],
    shopping_items: [row({ title: 'Pilhas', quantity: '4', category: 'Casa', done: false }), row({ title: 'Lâmpada da sala', quantity: '1', category: 'Casa', done: false }), row({ title: 'Ração do gato', quantity: '3 kg', category: 'Pets', done: false }), row({ title: 'Esponja', quantity: '1 pacote', category: 'Casa', done: true })],
    goals: [row({ title: 'Reserva de emergência', area: 'casal', progress: 45, due_date: today(200) }), row({ title: 'Viagem de férias', area: 'casal', progress: 70, due_date: today(24) }), row({ title: 'Certificação em nuvem', area: 'profissional', progress: 30, due_date: today(90), visibility: 'shared' })],
    tasks: [row({ title: 'Preparar a apresentação', due_date: today(1), done: false, doing: true, visibility: 'shared' }), row({ title: 'Revisar o orçamento do projeto', due_date: today(4), done: false, visibility: 'private' }), leo({ title: 'Atualizar o portfólio', due_date: today(2), done: false, visibility: 'shared' }), row({ title: 'Enviar o relatório', due_date: today(-2), done: true, visibility: 'shared' })],
    pdi_actions: [row({ title: 'Curso de comunicação', progress: 60, due_date: today(45), visibility: 'shared' })],
    appointments: [row({ title: 'Dentista', date: today(2), time: '15:00', visibility: 'shared', notes: 'Levar a radiografia.' }), leo({ title: 'Oftalmologista', date: today(6), time: '09:30', visibility: 'shared' }), row({ title: 'Check-up anual', date: today(28), time: '08:00', visibility: 'private' })],
    exams: [row({ title: 'Hemograma', date: today(-20), file_path: 'exemplo/hemograma.pdf', visibility: 'private' })],
    workouts: [row({ title: 'Corrida', date: today(-1), minutes: 35, done: true, visibility: 'shared' }), row({ title: 'Musculação', date: today(), minutes: 50, done: false, visibility: 'shared' }), leo({ title: 'Bicicleta', date: today(-2), minutes: 60, done: true, visibility: 'shared' })],
    therapy_notes: [row({ title: 'Semana mais tranquila', date: today(-3), notes: 'Dormir melhor ajudou.', visibility: 'private' }), leo({ title: 'Organizar o tempo', date: today(-5), visibility: 'private' })],
    people: [row({ title: 'Bia', relation: 'amiga', birthday: '1994-05-18', visibility: 'shared' }), leo({ title: 'Tio Beto', relation: 'família', birthday: '1968-09-02' })],
    important_dates: [row({ title: 'Aniversário do Leo', date: today(31), yearly: true }), row({ title: 'Almoço em família', date: today(4), yearly: false })],
    meetups: [row({ title: 'Jogos com a Bia', date: today(9) })],
    devotionals: [row({ title: 'Salmo 23', date: today(), notes: 'Confiança e descanso.', visibility: 'shared' }), leo({ title: 'Provérbios 3', date: today(-1), visibility: 'shared' })],
    prayers: [row({ title: 'Saúde da família', answered: false }), row({ title: 'Trabalho novo do Leo', answered: true })],
    books: [row({ title: 'Dom Casmurro', author: 'Machado de Assis', status: 'lendo', current_page: 96, total_pages: 256, visibility: 'shared' }), leo({ title: 'Vidas Secas', author: 'Graciliano Ramos', status: 'lendo', current_page: 40, total_pages: 176, visibility: 'shared' }), row({ title: 'A Hora da Estrela', author: 'Clarice Lispector', status: 'quero_ler', visibility: 'shared' })],
    reading_notes: [row({ title: 'Dom Casmurro: o narrador', notes: 'Dá para confiar nele?', visibility: 'shared' })],
    bills: [], transactions: [], accounts: [], finance_checkups: [],
    ...finance(),
    events: [
      event('Treino', 'treino', 0, '18:30', '19:30', { recurrence: 'weekly', visibility: 'shared' }), event('Jantar a dois', 'coracao', 1, '20:00', '22:00', { location: 'Restaurante da esquina', google: 'enviado' }),
      event('Reunião do projeto', 'profissional', 1, '10:00', '11:00', { visibility: 'shared' }), leo({ ...event('Futebol com os amigos', 'encontro', 3, '19:00', '21:00'), owner_id: 'u2', visibility: 'shared' }),
      event('Cinema', 'cinema', 5, '16:00', '18:30'), event('Férias na praia', 'viagem', 24, '00:00', '00:00', { all_day: true, ends_at: at(29, '00:00'), reminders: [1440] }), event('Aniversário do Leo', 'bolo', 31, '00:00', '00:00', { all_day: true, recurrence: 'yearly', reminders: [360], google: 'pendente' }),
    ],
    places: [museum, park],
    place_rules: [row({ place_id: museum.id, event: 'arrive', message: 'Cheguei no museu!', days: [1, 2, 3, 4, 5], from_time: null, to_time: null, active: true, last_fired_at: null })],
    trips: [past('u1', 'Museu', SPOTS.masp, 'onibus', 1, 28), past('u2', 'Parque', SPOTS.parque, 'carro', 2, 19), past('u1', 'Praça da República', SPOTS.republica, 'ape', 4, 41, 'ended')],
    messages: quoteLast([say('u2', 2 * DAY, 'Vi uma pousada bem perto da praia'), say('u1', 2 * DAY - 4, 'Manda o link! Já marquei as férias na agenda'), say('u2', 2 * DAY - 6, 'Coloquei em Viagem, na parte de Reservas'), say('u1', 5 * HOUR, 'Comprei os ingressos do cinema'), say('u2', 5 * HOUR - 3, 'Boa! Eu levo a pipoca'), say('u2', 9, 'Saindo agora, dá para acompanhar no mapa', false), say('u2', 8, 'Compra café na volta?', false)]),
    alarms: [row({ at: '06:30:00', label: 'Acordar', days: [1, 2, 3, 4, 5], for_me: true, other_id: 'u2', sound: 'suave', snooze: 10, active: true, other_off: false, next_at: nextAt([1, 2, 3, 4, 5], '06:30') }),
      row({ at: '21:00:00', label: 'Vitamina', days: EVERY_DAY, for_me: true, other_id: null, sound: 'sino', snooze: 5, active: true, other_off: false, next_at: nextAt(EVERY_DAY, '21:00') }),
      leo({ at: '19:15:00', label: 'Buscar a encomenda', days: null, for_me: false, other_id: 'u1', sound: 'digital', snooze: 5, active: false, other_off: false, next_at: null })],
    timers: [row({ label: 'Macarrão', seconds: 480, for_me: true, other_id: 'u2', sound: 'digital', ends_at: null, left_s: null }), row({ label: 'Máquina de lavar', seconds: 2700, for_me: true, other_id: null, sound: 'sino', ends_at: null, left_s: null })],
    scheduled_messages: [row({ recipient_id: 'u2', body: 'Bom dia! Já tomou água hoje?', days: [1, 2, 3, 4, 5], send_at: nextAt([1, 2, 3, 4, 5], '08:00'), active: true }), row({ recipient_id: 'u2', body: 'Não esquece do jantar, reservei a mesa da janela', days: null, send_at: new Date(at(1, '12:00')).toISOString(), active: true })],
    notifications: [notice('u1', 8, 'Leo está a caminho', 'Destino: Parque. Toque para acompanhar.', '/localizacao'), notice('u1', 3 * HOUR, 'Agenda', 'Jantar a dois: amanhã, 20:00.', '/agenda'), notice('u1', DAY, 'Tarefa concluída', 'Leo concluiu: Limpar a geladeira', '/casa', true), notice('u2', 4 * HOUR, 'Agenda', 'Jantar a dois: amanhã, 20:00.', '/agenda')],
    assistants: [{ user_id: 'u1', client_id: 'c1', demo_name: 'Claude', label: '', all_areas: true, health: false, can_write: true, calendar: true, calendar_delete: false, created_at: ago(9 * DAY) }, { user_id: 'u1', client_id: 'c2', demo_name: 'Muse', label: '', all_areas: false, health: false, can_write: false, calendar: false, calendar_delete: false, created_at: ago(5 * DAY) }],
    assistant_access: [{ id: crypto.randomUUID(), user_id: 'u1', client_id: 'c2', area: 'leituras', topic_id: null, can_write: false, created_at: ago(5 * DAY) }],
    assistant_log: [{ id: crypto.randomUUID(), user_id: 'u1', client_id: 'c1', action: 'criou', table_name: 'tasks', title: 'Preparar a apresentação', created_at: ago(DAY) }],
    office_agents: [helper, deployer],
    office_tasks: [
      task(deployer, { from_agent: helper.id, by_agent: true, title: 'Publicar a versão nova', details: 'Rodar os testes antes.', status: 'aprovar' }), task(helper, { title: 'Pesquisar passeios para as férias', status: 'duvida', note: 'Preferem trilha ou barco?' }),
      task(helper, { title: 'Organizar a lista de compras', status: 'fazendo' }), task(helper, { title: 'Resumir a semana', urgent: true }), task(helper, { title: 'Comparar planos de internet', status: 'entregue', note: 'O plano atual ainda é o mais barato.' }),
    ],
    signal_stops: [[1, 34], [1, 21], [2, 48], [3, 12]].map(([signal_id, wait], i) => row({ signal_id, heading: 90, gap: 10, stopped_at: ago((i + 1) * DAY), left_at: new Date(Date.parse(ago((i + 1) * DAY)) + wait * 1000).toISOString() })),
    // Em cima dos caminhos entre os SPOTS: os dois primeiros da República ao Parque, os outros da República ao Museu
    road_reports: [mark({ kind: 'obra', lat: -23.55379, lng: -46.63723 }, 3 * DAY, 'Faixa da direita fechada'), mark({ kind: 'buraco', lat: -23.56596, lng: -46.64085, owner_id: 'u2' }, 2 * DAY),
      mark({ kind: 'buraco', lat: -23.547973, lng: -46.642699, owner_id: 'u2' }, 6 * DAY, 'Fundo, perto do meio-fio'), mark({ kind: 'lombada', lat: -23.554729, lng: -46.648853 }, 9 * DAY), mark({ kind: 'acidente', lat: -23.558123, lng: -46.653503, owner_id: 'u2' }, 50),
      mark({ kind: 'perigo', lat: -23.551735, lng: -46.645003 }, 20 * DAY, 'Semáforo apagado', { resolved_at: ago(4 * DAY) })],
    telegram_links: [], push_subscriptions: [],
  };
}
