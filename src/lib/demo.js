// Lumus Demo: faz o papel do banco no navegador de quem visita. As regras imitam as das migrações
import { DEMO_USERS, SPOTS, demoPeople, seed } from './demoData.js';
import ROUTE from './demoRoute.json';
import { AREAS } from './entities.js';
import { decimal, itemTotal } from './finance.js';
import { endOf } from './reportMath.js';
import { findRoute } from './route.js';
import { EVERY_DAY, hourOf, nextAt } from './schedule.js';
import { today } from './scope.js';

const KEY = 'lumus-demo';
const WHO = 'lumus-demo-pessoa';
const VERSION = 7; // suba ao mudar os exemplos: quem não mexeu em nada recebe os novos
const copy = (x) => JSON.parse(JSON.stringify(x));
const now = () => new Date().toISOString();
const fail = (message, code) => { throw Object.assign(new Error(message), { code }); };

const read = (key) => { try { return localStorage.getItem(key); } catch { return null; } };
const write = (key, value) => { try { localStorage.setItem(key, value); } catch { /* sem espaço ou navegação privada: vale até fechar */ } };

let state; // { version, day, touched, db }
function open() {
  try { state = JSON.parse(read(KEY)); } catch { state = null; }
  // As datas dos exemplos partem de hoje. Quem já mudou algo fica com o que tem
  if (!state?.db || (!state.touched && (state.day !== today() || state.version !== VERSION))) state = { version: VERSION, day: today(), touched: false, db: seed() };
  state.db.messages = t('messages').filter((m) => !m.audio_path && !m.file_path); // o arquivo só vale até recarregar
  unquote();
  state.db.attachments = t('attachments').filter((a) => a.path.startsWith('exemplo/'));
  leoLeaves();
  store();
}
const store = () => write(KEY, JSON.stringify(state));
const save = () => { state.touched = true; store(); };
const t = (name) => (state.db[name] ||= []);

export const demoUser = () => (DEMO_USERS.some((u) => u.id === read(WHO)) ? read(WHO) : 'u1');
export const demoSwitch = (id) => { write(WHO, id); location.assign('/'); };
export const demoReset = () => { try { [KEY, WHO, 'lumus-trajeto', 'lumus-automacoes'].forEach((k) => localStorage.removeItem(k)); } catch { /* nada guardado */ } location.assign('/'); };
const other = (id) => DEMO_USERS.find((u) => u.id !== id).id;
const nameOf = (id) => t('profiles').find((p) => p.id === id)?.name;

// Quem vê o quê (com banco, isto é regra dele)
const BY_USER = ['preferences', 'telegram_links', 'push_subscriptions', 'notifications', 'assistants', 'assistant_access', 'assistant_log', 'active_tabs'];
const CLOCK = ['alarms', 'timers'];
const BY_OWNER = ['office_agents', 'office_tasks', 'place_rules', 'scheduled_messages', 'signal_stops'];
const visible = (table, r, me) => (CLOCK.includes(table) ? r.owner_id === me || r.other_id === me : BY_USER.includes(table) ? r.user_id === me : BY_OWNER.includes(table) ? r.owner_id === me : r.owner_id === me || r.visibility !== 'private');

const plus = (date, step) => { const d = new Date(`${date}T12:00:00`); const day = d.getDate(); if (step === 'daily') d.setDate(day + 1); else if (step === 'weekly') d.setDate(day + 7); else { d.setMonth(d.getMonth() + (step === 'yearly' ? 12 : 1)); if (d.getDate() !== day) d.setDate(0); } return d.toLocaleDateString('sv'); };
const notify = (user_id, title, body, url) => { t('notifications').unshift({ id: crypto.randomUUID(), user_id, title, body, url, read_at: null, created_at: now() }); window.dispatchEvent(new Event('lumus-avisos')); };

// ---- Finanças ----
const FINANCE = ['debts', 'incomes'];
const stamp = (r) => Object.assign(r, { updated_at: now(), updated_by: demoUser() });
const dec = (v, places = 2) => (v === null || v === undefined || v === '' ? null : Number(v).toFixed(places));
const money = (r) => { if ('amount' in r) r.amount = dec(r.amount); return r; };
const item = (r) => { r.quantity = dec(r.quantity ?? 1, 3); r.price = dec(r.price); return r; };
function sumList(id) {
  const list = t('debts').find((d) => d.id === id);
  if (!list?.shopping) return;
  const prices = t('debt_items').filter((i) => i.debt_id === id).map(itemTotal).filter((c) => c !== null);
  list.amount = prices.length ? decimal(prices.reduce((a, b) => a + b, 0)) : null;
  stamp(list);
}
const version = () => FINANCE.map((n) => `${t(n).length}:${t(n).reduce((m, r) => (r.updated_at > m ? r.updated_at : m), '')}`).join('|');

// ---- Carteira (040) ----
const balance = (w) => t('wallet_moves').reduce((s, m) => s + (m.to_id === w.id ? 1 : m.from_id === w.id ? -1 : 0) * Math.round(m.amount * 100), Math.round(w.opening * 100));
const move = (m) => t('wallet_moves').unshift({ id: crypto.randomUUID(), from_id: null, to_id: null, debt_id: null, income_id: null, notes: null, created_at: now(), created_by: demoUser(), ...m, amount: dec(m.amount) });
const statement = (id) => t('wallet_moves').filter((m) => !id || m.from_id === id || m.to_id === id).sort((a, b) => b.date.localeCompare(a.date) || b.created_at.localeCompare(a.created_at));

// ---- Relógio (037) ----
const nextRing = (r) => { r.next_at = r.active ? nextAt(r.days || EVERY_DAY, r.at.slice(0, 5)) : null; };
function ringDue() {
  const ring = (r, kind, due) => [r.for_me && r.owner_id, !r.other_off && r.other_id].filter(Boolean).forEach((user_id) => t('rings').push({ id: crypto.randomUUID(), user_id, kind, source_id: r.id, by_id: r.owner_id === user_id ? null : r.owner_id, label: r.label, sound: r.sound, snooze: kind === 'alarm' ? r.snooze : 1, due_at: due, ring_at: due }));
  const late = (iso) => new Date(iso) < Date.now() - 600000;
  t('alarms').filter((a) => a.active && a.next_at <= now()).forEach((a) => { if (!late(a.next_at)) ring(a, 'alarm', a.next_at); a.active = Boolean(a.days); nextRing(a); });
  t('timers').filter((m) => m.ends_at && m.ends_at <= now()).forEach((m) => { if (!late(m.ends_at)) ring(m, 'timer', m.ends_at); m.ends_at = null; m.left_s = null; });
  state.db.rings = t('rings').filter((r) => !late(r.ring_at));
}

const rpc = {
  clock_tick: () => { ringDue(); return t('rings').filter((r) => r.user_id === demoUser()).map(copy); },
  ring_answer: ({ p_id, p_snooze }) => { const r = t('rings').find((x) => x.id === p_id); if (!r) return; if (p_snooze) r.ring_at = new Date(Date.now() + r.snooze * 60000).toISOString(); else state.db.rings = t('rings').filter((x) => x !== r); },
  alarm_mute: ({ p_id, p_off }) => { t('alarms').find((a) => a.id === p_id).other_off = p_off; },
  timer_do: ({ p_id, p_do }) => {
    const m = t('timers').find((x) => x.id === p_id) || fail('Este temporizador não existe mais.');
    const left = () => (m.ends_at ? Math.max(1, Math.ceil((new Date(m.ends_at) - Date.now()) / 1000)) : m.left_s ?? m.seconds);
    const run = (s) => { m.ends_at = new Date(Date.now() + s * 1000).toISOString(); m.left_s = null; };
    if (p_do === 'start') run(left());
    if (p_do === 'pause') { m.left_s = left(); m.ends_at = null; }
    if (p_do === 'reset') { m.ends_at = null; m.left_s = null; }
    if (p_do === 'more') { if (m.ends_at) run(left() + 60); else m.left_s = left() + 60; }
    return copy(m);
  },
  finance_data: () => ({ version: version(), debts: copy(t('debts')).sort((a, b) => (a.due || '~').localeCompare(b.due || '~') || (a.due_date || '~').localeCompare(b.due_date || '~') || a.title.localeCompare(b.title)),
    incomes: copy(t('incomes')).sort((a, b) => a.month.localeCompare(b.month) || a.title.localeCompare(b.title)), items: copy(t('debt_items')).sort((a, b) => a.created_at.localeCompare(b.created_at)),
    imports: t('finance_imports').map(({ before: _, touched: _t, gone: _g, ...m }) => ({ ...m })),
    categories: copy(t('finance_categories')).sort((a, b) => a.title.localeCompare(b.title)),
    wallets: copy(t('wallets')).sort((a, b) => a.created_at.localeCompare(b.created_at)).map((w) => ({ ...w, balance: (balance(w) / 100).toFixed(2) })),
    links: t('wallet_moves').filter((m) => m.debt_id || m.income_id).map((m) => ({ id: m.id, item: m.debt_id || m.income_id, wallet: m.from_id || m.to_id })) }),
  wallet_statement: ({ p_wallet, p_limit }) => copy(statement(p_wallet).slice(0, p_limit)),
  wallet_adjust: ({ p_wallet, p_balance, p_date }) => {
    const w = t('wallets').find((x) => x.id === p_wallet) || fail('Esta conta não existe mais.');
    const diff = Math.round(p_balance * 100) - balance(w);
    if (diff) move({ [diff > 0 ? 'to_id' : 'from_id']: w.id, title: 'Ajuste de saldo', amount: Math.abs(diff) / 100, date: p_date });
    return null;
  },
  wallet_settle: ({ p_table, p_id, p_wallet, p_amount, p_date }) => {
    const row = t(p_table).find((x) => x.id === p_id) || fail('Este item não existe mais.');
    const debt = p_table === 'debts';
    if (t('wallet_moves').some((m) => m.debt_id === p_id || m.income_id === p_id)) fail('Isto já foi lançado em uma conta.');
    change(p_table, row, { ...(debt && { status: 'Pago' }), amount: row.amount ?? p_amount });
    move({ [debt ? 'from_id' : 'to_id']: p_wallet, title: row.title, amount: p_amount, date: p_date, [debt ? 'debt_id' : 'income_id']: p_id });
    return null;
  },
  finance_import: ({ p_version, p_file, p_debts, p_incomes, p_remove = [] }) => {
    if (p_version !== version()) fail('As finanças mudaram depois da conferência. Escolha o arquivo de novo.');
    const touched = [...p_debts, ...p_incomes].map((r) => r.id);
    if (!touched.length && !p_remove.length) fail('Nada para importar');
    const before = { debts: copy(t('debts')), incomes: copy(t('incomes')) };
    if (before.debts.some((d) => d.shopping && (touched.includes(d.id) || p_remove.includes(d.id)))) fail('O arquivo mexe em uma lista de compras. Mude a lista pelo Lumus.');
    let changed = 0;
    FINANCE.forEach((name, i) => {
      state.db[name] = t(name).filter((r) => !p_remove.includes(r.id));
      for (const r of [p_debts, p_incomes][i]) {
        const old = t(name).find((x) => x.id === r.id);
        const next = stamp(money({ ...r }));
        if (old) { changed++; Object.assign(old, next); } else t(name).push({ status: 'Em aberto', shopping: null, created_at: now(), ...next });
      }
    });
    const id = crypto.randomUUID();
    t('finance_imports').unshift({ id, created_at: now(), created_by: demoUser(), file_name: p_file, added: touched.length - changed, changed, removed: p_remove.length, touched, gone: p_remove, before, undone_at: null, done_version: version() });
    state.db.finance_imports = t('finance_imports').slice(0, 10);
    return id;
  },
  finance_undo_import: ({ p_id }) => {
    const m = t('finance_imports').find((x) => x.id === p_id);
    if (!m) fail('Importação não encontrada');
    if (m.undone_at) fail('Esta importação já foi desfeita');
    const alive = FINANCE.flatMap((n) => t(n)).filter((r) => m.touched.includes(r.id));
    if (alive.length !== m.touched.length || alive.some((r) => r.updated_at > m.created_at)) fail('Itens desta importação foram alterados depois dela, então não dá para desfazer sem perder essas mudanças.');
    const ids = [...m.touched, ...m.gone];
    for (const n of FINANCE) state.db[n] = [...t(n).filter((r) => !m.touched.includes(r.id)), ...m.before[n].filter((r) => ids.includes(r.id))];
    m.undone_at = now();
    return null;
  },
  shopping_copy: ({ p_id, p_month }) => {
    const list = t('debts').find((d) => d.id === p_id && d.shopping);
    if (!list) fail('Esta lista não existe mais.');
    const id = crypto.randomUUID();
    t('debts').push(stamp({ ...list, id, due: p_month, due_date: null, status: 'Em aberto', created_at: now() }));
    t('debt_items').push(...t('debt_items').filter((i) => i.debt_id === p_id).map((i) => ({ ...i, id: crypto.randomUUID(), debt_id: id, done: false })));
    sumList(id);
    return id;
  },

  // ---- Áreas e agenda ----
  orphan_files: () => [],
  delete_event: ({ p_id }) => { state.db.events = t('events').filter((e) => e.id !== p_id); return null; },
  export_area: ({ p_area }) => {
    const { topics, tables } = areaRows(p_area);
    const mine = (list) => list.filter((r) => visible('', r, demoUser()));
    const seen = Object.fromEntries(Object.entries(tables).map(([k, list]) => [k, mine(list)]));
    return copy({ area: t('areas').find((a) => a.id === p_area), topics: mine(topics), tables: seen, records: Object.values(seen).flat().length });
  },
  delete_area: ({ p_area }) => {
    const { topics, tables } = areaRows(p_area);
    if ([...topics, ...Object.values(tables).flat()].some((r) => !visible('', r, demoUser()))) fail('A outra pessoa tem registros só dela nesta área. Ela precisa apagar ou mudar esses registros antes.');
    for (const [k, list] of Object.entries(tables)) state.db[k] = t(k).filter((r) => !list.includes(r));
    state.db.topics = t('topics').filter((x) => x.area !== p_area);
    state.db.areas = t('areas').filter((a) => a.id !== p_area);
    state.db.active_tabs = t('active_tabs').filter((a) => a.area !== p_area);
    return null;
  },

  // ---- Pessoas e licenças ---- (a Ana é a admin; nada disto dá acesso ao conteúdo de ninguém)
  pin_status: () => { const me = demoUser(); return { user_id: me, phone: '+5511900000000', partner_ready: true, guests_ready: [], admin: me === 'u1', licensed: true, until: null, can_invite: me === 'u1', joined: me !== 'u1', invite: null, offer: null }; },
  admin_overview: () => {
    if (demoUser() !== 'u1') fail('Sem acesso');
    const people = state.db.demo_people ||= demoPeople();
    return copy({ ...people, users: people.users.map((u) => ({ ...u, licensed: u.admin || (u.active && (!u.until || u.until >= today())) })) });
  },
  admin_invite: ({ p_phone, p_name, p_until, p_can_invite }) => {
    const people = state.db.demo_people;
    if (people.users.some((u) => u.phone === p_phone)) fail('Este telefone já tem conta no Lumus.');
    people.requests = people.requests.filter((r) => r.phone !== p_phone);
    people.invites = [...people.invites.filter((i) => i.phone !== p_phone), { id: crypto.randomUUID(), name: p_name.trim(), phone: p_phone, expires_at: new Date(Date.now() + 7 * 864e5).toISOString(), host: null, until: p_until, can_invite: p_can_invite }];
    return crypto.randomUUID().replaceAll('-', '').slice(0, 12).toUpperCase();
  },
  admin_cancel_invite: ({ p_id }) => { const p = state.db.demo_people; p.invites = p.invites.filter((i) => i.id !== p_id); return null; },
  admin_refuse: ({ p_id, p_delete }) => { const p = state.db.demo_people; if (p_delete) p.requests = p.requests.filter((r) => r.id !== p_id); else p.requests.find((r) => r.id === p_id).refused = true; return null; },
  admin_license: ({ p_user, p_active, p_until, p_can_invite }) => { Object.assign(state.db.demo_people.users.find((u) => u.id === p_user), { active: p_active, until: p_until, can_invite: p_can_invite }); return null; },
  admin_pair: ({ p_user, p_host }) => { state.db.demo_people.users.forEach((u) => { if (u.id === p_user || u.id === p_host) u.offer = { user_id: p_user, host_id: p_host, user_ok: false, host_ok: false }; }); return null; },
  admin_unpair: ({ p_user }) => {
    if (DEMO_USERS.some((u) => u.id === p_user)) fail('Na demonstração, Ana e Leo continuam juntos.');
    const all = state.db.demo_people.users; const u = all.find((x) => x.id === p_user); const pair = u.partner ? [u.id, u.partner] : [u.offer.user_id, u.offer.host_id];
    all.filter((x) => pair.includes(x.id)).forEach((x) => { x.partner = null; x.offer = null; });
    return null;
  },
  invite_partner: () => fail('Indisponível no modo demonstração.'),
  cancel_invite: () => null,
  answer_pair: () => false,
  leave_pair: () => fail('Na demonstração, Ana e Leo continuam juntos.'),

  // ---- Assistentes e avisos ----
  set_assistant_access: (a) => {
    const me = demoUser();
    const row = t('assistants').find((x) => x.user_id === me && x.client_id === a.p_client) || fail('Assistente não encontrado.');
    Object.assign(row, { label: a.p_label, all_areas: a.p_all, health: a.p_health, can_write: a.p_write, calendar: a.p_calendar, calendar_delete: a.p_calendar_delete, can_edit: a.p_edit });
    state.db.assistant_access = [...t('assistant_access').filter((x) => x.user_id !== me || x.client_id !== a.p_client), ...a.p_access.map((x) => ({ id: crypto.randomUUID(), user_id: me, client_id: a.p_client, area: null, topic_id: null, ...x, created_at: now() }))];
    return null;
  },
  telegram_code: () => { const me = demoUser(); if (!t('telegram_links').some((l) => l.user_id === me)) t('telegram_links').push({ user_id: me, chat_id: 1 }); return crypto.randomUUID().slice(0, 8).toUpperCase(); },
  test_notification: () => { notify(demoUser(), 'Aviso de teste', 'Os avisos estão funcionando.', '/avisos'); return null; },
  signal_summary: () => { const mine = t('signal_stops').filter((r) => r.owner_id === demoUser()); return { stops: mine.length, signals: new Set(mine.map((r) => r.signal_id)).size }; },
  signal_forget: () => { state.db.signal_stops = t('signal_stops').filter((r) => r.owner_id !== demoUser()); return null; },
  chat_read: ({ p_with }) => { t('messages').forEach((m) => { if (m.sender_id === p_with) m.read_at ||= now(); }); return null; },

  // ---- Trajetos ----
  start_trip: async (a) => {
    const me = demoUser();
    advance();
    if (t('trips').some((x) => x.owner_id === me && x.status === 'active')) fail('Você já tem um trajeto em andamento.');
    const from = { lat: a.p_from_lat, lng: a.p_from_lng }, to = { lat: a.p_lat, lng: a.p_lng };
    if (gap([from.lng, from.lat], [to.lng, to.lat]) <= a.p_radius) fail(`Você já está em ${a.p_name}.`);
    const path = await findRoute(from, to, a.p_vehicle).then((r) => r.line).catch(() => [[from.lng, from.lat], [to.lng, to.lat]]);
    const trip = newTrip(me, a.p_name, { ...to, radius: a.p_radius }, a.p_vehicle, path, 0);
    notify(other(me), `${nameOf(me)} está a caminho`, `Destino: ${a.p_name}. Toque para acompanhar.`, `/localizacao?trajeto=${trip.id}`);
    return trip.id;
  },
  end_trip: ({ p_id }) => { const trip = t('trips').find((x) => x.id === p_id && x.status === 'active') || fail('Este trajeto já terminou.'); close(trip, 'ended', now()); return null; },
  send_position: ({ p_trip }) => { advance(); return t('trips').find((x) => x.id === p_trip)?.status || 'none'; },
};
const QUIET = ['finance_data', 'wallet_statement', 'export_area', 'send_position', 'chat_read', 'clock_tick']; // só leem ou andam sozinhas

function areaRows(id) {
  const topics = t('topics').filter((x) => x.area === id);
  const has = (table, r) => (table === 'topic_items' ? r.area === id || topics.some((x) => x.id === r.topic_id) : table !== 'goals' || (r.area === 'casal') === (id === 'casa'));
  return { topics, tables: Object.fromEntries([...(AREAS[id]?.tabs || []), 'topic_items'].map((x) => [x, t(x).filter((r) => has(x, r))])) };
}

// ---- Movimento simulado, pelas ruas ----
const PACE = { carro: 12, moto: 14, onibus: 8, ape: 3 }; // metros por segundo
const gap = (a, b) => Math.hypot((b[0] - a[0]) * Math.cos((a[1] * Math.PI) / 180), b[1] - a[1]) * 111320;
const length = (path) => path.slice(1).reduce((m, p, i) => m + gap(path[i], p), 0);
// Onde se está depois de andar "meters" no caminho
function along(path, meters) {
  let left = meters;
  for (let i = 1; i < path.length; i++) {
    const [a, b] = [path[i - 1], path[i]]; const d = gap(a, b);
    if (left <= d && d > 0) return { at: [a[0] + ((b[0] - a[0]) * left) / d, a[1] + ((b[1] - a[1]) * left) / d], done: path.slice(0, i), heading: (Math.atan2((b[0] - a[0]) * Math.cos((a[1] * Math.PI) / 180), b[1] - a[1]) * 180 / Math.PI + 360) % 360 };
    left -= d;
  }
  return { at: path.at(-1), done: path, heading: 0, end: true };
}
const walked = (trip) => ((Date.now() - new Date(trip.started_at)) / 1000) * (trip.pace || PACE[trip.vehicle]);
function newTrip(owner_id, dest_name, dest, vehicle, path, seconds, pace) {
  const trip = { id: crypto.randomUUID(), owner_id, vehicle, dest_name, dest_lat: dest.lat, dest_lng: dest.lng, dest_radius: dest.radius, status: 'active', started_at: new Date(Date.now() - seconds * 1000).toISOString(), ended_at: null, accuracy: 8, gap_since: null, path, pace };
  t('trips').unshift(trip);
  place(trip);
  return trip;
}
function place(trip) { const [lng, lat] = along(trip.path, walked(trip)).at; Object.assign(trip, { lat, lng, last_at: now() }); }
function close(trip, status, ended_at) { Object.assign(trip, { status, ended_at, lat: null, lng: null, accuracy: null }); delete trip.path; }
function advance() {
  let moved = false;
  for (const trip of t('trips').filter((x) => x.status === 'active')) {
    moved = true;
    const goal = Math.max(1, length(trip.path) - trip.dest_radius);
    if (walked(trip) < goal) { place(trip); continue; }
    const pace = trip.pace || PACE[trip.vehicle];
    close(trip, 'arrived', new Date(new Date(trip.started_at).getTime() + (goal / pace) * 1000).toISOString());
    notify(other(trip.owner_id), `${nameOf(trip.owner_id)} chegou`, `Chegou em ${trip.dest_name}.`, `/localizacao?trajeto=${trip.id}`);
    // Como no banco (035): chegando de rota, a automação do lugar não manda mensagem
  }
  if (moved) store();
}
// Quem abre o site sempre encontra o Leo a caminho
function leoLeaves() {
  advance();
  if (!t('trips').some((x) => x.owner_id === 'u2' && x.status === 'active')) newTrip('u2', 'Parque', { ...SPOTS.parque, radius: 300 }, 'carro', ROUTE, 7 * 60, 6);
  const ended = t('trips').filter((x) => x.status !== 'active').slice(8);
  state.db.trips = t('trips').filter((x) => !ended.includes(x));
}

let drive = null; // rota aberta sem trajeto: { path, from }
export const demoGps = {
  read() {
    const me = demoUser(); advance();
    const trip = t('trips').find((x) => x.owner_id === me && x.status === 'active');
    const p = trip ? along(trip.path, walked(trip)) : drive ? along(drive.path, ((Date.now() - drive.from) / 1000) * PACE.carro) : null;
    const base = me === 'u1' ? SPOTS.republica : SPOTS.masp;
    const [longitude, latitude] = p?.at || [base.lng, base.lat];
    return { coords: { latitude, longitude, accuracy: 8, heading: p && !p.end ? p.heading : null, speed: p && !p.end ? PACE.carro : 0 } };
  },
  watch(ok) { ok(demoGps.read()); return setInterval(() => ok(demoGps.read()), 1000); },
  clear: (id) => clearInterval(id),
  drive: (path) => { drive = path && { path, from: Date.now() }; },
};

// ---- Conversa: a outra pessoa responde ----
const REPLIES = ['Combinado!', 'Boa ideia, coloca na lista?', 'Já vi aqui, ficou ótimo', 'Pode ser. Marquei na agenda', 'Chego em uns 20 minutos', 'Te amo ❤️'];
let turn = 0;
function answer(m) {
  const peer = other(m.sender_id);
  setTimeout(() => {
    const seen = t('messages').find((x) => x.id === m.id);
    if (!seen) return;
    t('messages').forEach((x) => { if (x.sender_id === m.sender_id) x.read_at ||= now(); });
    t('messages').unshift({ id: crypto.randomUUID(), sender_id: peer, recipient_id: m.sender_id, body: REPLIES[turn++ % REPLIES.length], created_at: now(), read_at: null });
    save();
  }, 2500);
}

// No lugar do cron: sai quando a tela consulta e a hora já chegou
function sendScheduled() {
  const due = t('scheduled_messages').filter((r) => r.active && r.send_at <= now()).sort((a, b) => a.send_at.localeCompare(b.send_at));
  due.forEach((r) => {
    const m = { id: crypto.randomUUID(), sender_id: r.owner_id, recipient_id: r.recipient_id, body: r.body, created_at: now(), read_at: null };
    t('messages').unshift(m); answer(m);
    if (r.days) r.send_at = nextAt(r.days, hourOf(r.send_at)); else state.db.scheduled_messages = t('scheduled_messages').filter((x) => x !== r);
  });
  if (due.length) save();
}

const files = new Map(); // anexos valem até recarregar a página
const DEFAULTS = {
  chores: { recurrence: 'none', done: false }, topic_items: { done: false }, tasks: { done: false }, shopping_items: { done: false }, workouts: { done: false }, goals: { progress: 0 }, pdi_actions: { progress: 0 },
  bills: { recurrence: 'none', paid: false }, events: { google_id: null, cancelled_at: null }, place_rules: { active: true, last_fired_at: null }, messages: { read_at: null }, scheduled_messages: { active: true, days: null },
  office_agents: { client_id: null, can_delegate: false, needs_approval: false }, office_tasks: { status: 'fila', urgent: false, by_agent: false, from_agent: null, note: null, answer: null },
  alarms: { for_me: true, other_id: null, label: '', days: null, sound: 'sino', snooze: 5, active: true, other_off: false }, timers: { for_me: true, other_id: null, label: '', sound: 'digital', ends_at: null, left_s: null },
  debts: { status: 'Em aberto', shopping: null, category_id: null }, incomes: { category_id: null }, debt_items: { done: false },
  road_reports: { note: null, resolved_at: null },
  wallets: { opening: '0.00', in_total: true, bank: null, notes: null }, wallet_moves: { from_id: null, to_id: null, debt_id: null, income_id: null, notes: null },
};
function insert(table, data) {
  const me = demoUser();
  const r = { id: crypto.randomUUID(), ...(BY_USER.includes(table) ? { user_id: me } : FINANCE.includes(table) || table === 'debt_items' ? {} : { owner_id: me }), created_at: now(), updated_at: now(), ...DEFAULTS[table], ...copy(data) };
  if (table === 'finance_categories' && t(table).some((x) => x.title.toLowerCase() === r.title.toLowerCase())) fail('Repetido', '23505');
  if (table === 'messages') r.sender_id = me;
  if (FINANCE.includes(table)) stamp(money(r));
  if (table === 'debt_items') item(r);
  if (table === 'wallet_moves') r.amount = dec(r.amount);
  if (table === 'alarms') nextRing(r);
  if (table === 'road_reports') r.expires_at = endOf(r);
  t(table).unshift(r);
  if (table === 'debt_items') sumList(r.debt_id);
  if (table === 'messages') answer(r);
  return r;
}
function change(table, r, patch) {
  const was = { ...r };
  Object.assign(r, copy(patch), { updated_at: now() });
  if (FINANCE.includes(table)) { stamp(money(r)); if (r.shopping) sumList(r.id); }
  if (table === 'debts' && was.status === 'Pago' && r.status !== 'Pago') state.db.wallet_moves = t('wallet_moves').filter((m) => m.debt_id !== r.id);
  if (table === 'debt_items') { item(r); sumList(r.debt_id); }
  if (table === 'wallet_moves') r.amount = dec(r.amount);
  if (table === 'scheduled_messages' && r.days) r.send_at = nextAt(r.days, hourOf(r.send_at));
  if (table === 'alarms') nextRing(r);
  if (r.done && 'doing' in r) r.doing = false;
  if (table === 'chores' && r.done && !was.done) {
    if (r.visibility === 'couple') DEMO_USERS.forEach((u) => notify(u.id, 'Tarefa concluída', `${nameOf(demoUser())} concluiu: ${r.title}`, '/casa'));
    if (r.recurrence !== 'none') { r.done = false; r.due_date = plus(r.due_date > today() ? r.due_date : today(), r.recurrence); }
  }
  if (table === 'bills' && r.paid && !was.paid && r.recurrence !== 'none' && !r.next_created) { insert('bills', { title: r.title, amount: r.amount, due_date: plus(r.due_date, r.recurrence), recurrence: r.recurrence, linked_to: r.linked_to, category_id: r.category_id }); r.next_created = true; }
  return r;
}
// Resposta a uma mensagem que não existe mais fica sem a citação, como no banco
function unquote() { const ids = new Set(t('messages').map((m) => m.id)); t('messages').forEach((m) => { if (m.reply_to && !ids.has(m.reply_to)) m.reply_to = null; }); }
const CHILDREN = { debts: ['debt_items', 'debt_id'], places: ['place_rules', 'place_id'], office_agents: ['office_tasks', 'agent_id'] };

export const demoApi = {
  list: async (table, [col, asc] = ['created_at', false]) => {
    if (table === 'trips') advance();
    if (table === 'messages' || table === 'scheduled_messages') sendScheduled();
    const me = demoUser();
    const order = (a, b) => { const [x, y] = [a[col], b[col]]; if (x == null || y == null) return (x == null) - (y == null); return x < y ? -1 : x > y ? 1 : 0; };
    return t(table).filter((r) => visible(table, r, me)).map(({ path: _, ...r }) => copy(r)).sort((a, b) => (asc ? order(a, b) : order(b, a)));
  },
  insert: async (table, data) => { const r = insert(table, data); save(); return copy(r); },
  insertMany: async (table, rows) => { const list = rows.map((r) => insert(table, r)); save(); return list.map(({ id }) => ({ id })); },
  update: async (table, id, patch, idCol = 'id') => { const r = change(table, t(table).find((x) => x[idCol] === id) || fail('Este registro não existe mais.'), patch); save(); return copy(r); },
  upsert: async (table, data) => { const r = t(table).find((x) => x.user_id === data.user_id); if (r) Object.assign(r, copy(data)); else insert(table, data); save(); return copy(data); },
  remove: async (table, id, idCol = 'id') => {
    if (table === 'topics' && t('topic_items').some((r) => r.topic_id === id)) fail('Este tópico tem registros.', '23503');
    const gone = t(table).find((r) => r[idCol] === id);
    state.db[table] = t(table).filter((r) => r !== gone);
    if (CHILDREN[table]) { const [child, key] = CHILDREN[table]; state.db[child] = t(child).filter((r) => r[key] !== id); }
    if (table === 'debt_items' && gone) sumList(gone.debt_id);
    if (table === 'messages') unquote();
    // Como no banco: a transferência fica na outra conta, e o movimento de um item apagado perde só a ligação
    if (table === 'wallets') state.db.wallet_moves = t('wallet_moves').map((m) => ({ ...m, from_id: m.from_id === id ? null : m.from_id, to_id: m.to_id === id ? null : m.to_id })).filter((m) => m.from_id || m.to_id);
    if (FINANCE.includes(table)) t('wallet_moves').forEach((m) => { if (m.debt_id === id) m.debt_id = null; if (m.income_id === id) m.income_id = null; });
    if (table === 'finance_categories') [...t('bills'), ...t('transactions'), ...t('debts'), ...t('incomes')].forEach((r) => { if (r.category_id === id) r.category_id = null; });
    save();
    return gone;
  },
  rpc: async (fn, args = {}) => {
    if (!rpc[fn]) fail('Indisponível no modo demonstração.');
    const out = await rpc[fn](args);
    if (!QUIET.includes(fn)) save(); else if (fn === 'chat_read' || fn === 'clock_tick') store();
    return out;
  },
  trail: async (id) => { const trip = t('trips').find((x) => x.id === id); if (!trip?.path) return []; const p = along(trip.path, walked(trip)); return [...p.done, p.at].map(([lng, lat]) => ({ lng, lat })); },
  download: async (path) => files.get(path) || new Blob(['Arquivo de exemplo'], { type: 'text/plain;charset=utf-8' }),
  removeFiles: async (paths) => { paths.forEach((p) => files.delete(p)); },
  putMedia: async (_bucket, path, blob) => { files.set(path, blob); },
  getMedia: async (_bucket, path) => files.get(path) || fail('Este arquivo não está mais aqui.'),
  removeMedia: async (_bucket, paths) => { paths.forEach((p) => files.delete(p)); },
  mediaUrl: async (_bucket, path) => URL.createObjectURL(await demoApi.download(path)),
  clearMedia: async () => {},
  newPath: async (ext) => `${demoUser()}/${crypto.randomUUID()}.${ext}`,
  // Como no banco: quem vê o registro vê o anexo
  attachments: async (table, id) => { const seen = new Set((await demoApi.list(table)).map((r) => r.id)); return t('attachments').filter((a) => a.table_name === table && (!id || a.record_id === id) && seen.has(a.record_id)).map(copy).reverse(); },
  fileUrl: async (path) => URL.createObjectURL(await demoApi.download(path)),
};

if (import.meta.env.VITE_DEMO === '1') {
  open();
  // Outra aba mudou algo: esta acompanha
  window.addEventListener('storage', (e) => { if (e.key === KEY && e.newValue) state = JSON.parse(e.newValue); });
}
