import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check } from 'lucide-react';
import { api } from '../lib/api.js';
import { areaEntity, DIRECT, ENTITIES, topicEntity } from '../lib/entities.js';
import { ICONS } from '../components/icons.js';
import { Bar, Card, areaPath, more } from '../components/Card.jsx';
import { ownerTag, useRows } from '../components/EntityList.jsx';
import { canEdit, fmtDate, money, today } from '../lib/scope.js';
import { useSession } from '../session.js';
import { byDay, timeText } from '../lib/calendar.js';
import { areaHref, shownAreas } from '../lib/areas.js';
import { useChat } from '../lib/chat.js';
import { useGuide } from '../lib/guide.js';
import { markTour, tourSeen } from '../lib/tour.js';
import { monthCategories, monthSummary, real, walletsTotal } from '../lib/finance.js';
import { PieChart } from '../components/Charts.jsx';
import { DayCards, Tile } from '../components/DayCards.jsx';
import '../components/finance.css';

const total = (rows) => rows.reduce((a, r) => a + Math.round(Number(r.amount || 0) * 100), 0) / 100;

export default function Hoje() {
  const { user, people, areas } = useSession();
  const { unread: chat } = useChat();
  const { start } = useGuide();
  const on = (area) => Boolean(areas[area] && !areas[area].hidden); // apagada ou oculta não aparece
  const [fail, setFail] = useState('');
  const [toured, setToured] = useState(() => tourSeen(user.id));
  const sources = {
    chores: useRows('chores'), tasks: useRows('tasks'), bills: useRows('bills'),
    appointments: useRows('appointments'), important_dates: useRows('important_dates'),
    topics: useRows('topics'), topic_items: useRows('topic_items'),
    transactions: useRows('transactions', ['date', false]), finance_categories: useRows('finance_categories'),
    goals: useRows('goals'), shopping_items: useRows('shopping_items'), books: useRows('books'), notifications: useRows('notifications'), active_tabs: useRows('active_tabs'), events: useRows('events'),
  };
  // Sem as finanças o resto da tela continua valendo
  const [finance, setFinance] = useState(null);
  const withFinance = on('financas');
  useEffect(() => { if (withFinance) api.rpc('finance_data').then((d) => d && d.debts.length + d.incomes.length + d.wallets.length > 0 && setFinance({ ...monthSummary(d, today().slice(0, 7)), by: monthCategories(d, today().slice(0, 7)), balance: d.wallets.length ? walletsTotal(d.wallets) : null })).catch(() => {}); }, [withFinance]);
  const rows = (table) => sources[table].rows || [];
  const now = today();
  const soon = today(7);
  const pick = (table, area, date, keep, check, entity = ENTITIES[table]) => (on(area) ? rows(table) : [])
    .filter((r) => keep(r)).map((r) => ({ table, tab: table, area, date: r[date], check, row: r, entity }));

  const undone = (r) => !r.done && (!r.due_date || r.due_date <= soon);
  const inWeek = (r) => r.date >= now && r.date <= soon;
  const items = [
    ...pick('chores', 'casa', 'due_date', undone, 'done'),
    ...pick('tasks', 'profissional', 'due_date', undone, 'done'),
    ...pick('bills', 'financas', 'due_date', (r) => !r.paid && r.due_date <= soon, 'paid'),
    ...pick('appointments', 'saude', 'date', inWeek, undefined),
    ...pick('important_dates', 'social', 'date', inWeek, undefined),
    // Registros de vocês, direto na área ou em um tópico: só o que tem data
    ...Object.values(areas).flatMap((a) => pick('topic_items', a.id, 'date', (r) => r.area === a.id && !r.done && r.date && r.date <= soon, 'done', areaEntity(a)).map((i) => ({ ...i, tab: DIRECT }))),
    ...rows('topics').flatMap((t) => pick('topic_items', t.area, 'date', (r) => r.topic_id === t.id && !r.done && r.date && r.date <= soon, 'done', topicEntity(t)).map((i) => ({ ...i, tab: t.id }))),
  ].sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999'));
  const agenda = Object.entries(byDay(rows('events').filter((e) => !e.cancelled_at), now, soon)).sort().flatMap(([day, list]) => list.filter((o) => o.day === day || day === now).map((o) => ({ ...o, on: day })));

  const update = async (table, id, patch) => {
    try { setFail(''); await api.update(table, id, patch); await sources[table].reload(); }
    catch (e) { setFail(e.message); }
  };
  const loadError = Object.values(sources).find((s) => s.error)?.error;
  const loading = !loadError && Object.values(sources).some((s) => !s.rows);

  const month = rows('transactions').filter((r) => r.date?.startsWith(now.slice(0, 7)));
  const income = total(month.filter((r) => r.kind === 'income'));
  const spent = month.filter((r) => r.kind === 'expense');
  const expense = total(spent);
  const byCategory = rows('finance_categories').map((c) => ({ ...c, sum: total(spent.filter((r) => r.category_id === c.id)) }))
    .filter((c) => c.sum > 0).sort((a, b) => b.sum - a.sum).slice(0, 3);
  const goalArea = (g) => (g.area === 'casal' ? 'casa' : 'profissional');
  const goals = rows('goals').filter((r) => on(goalArea(r)));
  const shopping = rows('shopping_items').filter((r) => !r.done);
  const reading = rows('books').filter((r) => r.status === 'lendo');
  const unread = rows('notifications').filter((n) => !n.read_at && !n.url?.startsWith('/mensagens'));

  // Cartões dos modelos que estão na minha tela ou em que a outra pessoa tem algo
  const has = (area, tab) => on(area) && (rows('active_tabs').some((t) => t.area === area && t.tab === tab) || rows(tab).some((r) => r.owner_id !== user.id && (tab !== 'goals' || goalArea(r) === area)));
  // Um cartão para hoje (com o que atrasou) e um para cada próximo dia que tem algo
  const byDate = { [now]: [] };
  agenda.forEach((o) => (byDate[o.on] ||= []).push({ key: `${o.event.id}-${o.on}`, to: `/agenda?dia=${o.on}`, title: o.event.title, info: timeText(o), color: '#D6F25C' }));
  items.filter((i) => i.date).forEach((i) => {
    const late = i.date < now;
    (byDate[late ? now : i.date] ||= []).push({ key: `${i.table}-${i.row.id}`, to: areaPath(i.area, i.tab), title: i.row.title, info: late ? `${areas[i.area].name}, atrasado` : areas[i.area].name, color: areas[i.area].color });
  });
  const days = Object.keys(byDate).sort().map((day) => ({ day, list: byDate[day] }));

  const count = (n, one, many, none) => (n ? `${n} ${n === 1 ? one : many}` : none);
  const areaInfo = (a) => {
    const mine = items.filter((i) => i.area === a.id);
    if (a.id === 'financas' && finance) return finance.open ? `Falta pagar ${real(finance.open)} no mês` : 'Contas do mês em dia';
    if (a.id === 'financas' && has('financas', 'transactions')) return `Saldo do mês: ${money((Math.round(income * 100) - Math.round(expense * 100)) / 100)}`;
    return count(mine.length, 'pendência na semana', 'pendências na semana', 'Tudo em dia');
  };
  const events = new Set(agenda.map((o) => o.event.id)).size;
  const tiles = [
    { to: '/agenda', label: 'Agenda', icon: 'agenda', info: count(events, 'evento na semana', 'eventos na semana', 'Semana livre') },
    { to: '/mensagens', label: 'Mensagens', icon: 'mensagens', info: count(chat, 'não lida', 'não lidas', 'Nenhuma nova'), alert: chat > 0 },
    { to: '/localizacao', label: 'Localização', icon: 'localizacao', info: 'Trajetos e lugares' },
    { to: '/automacoes', label: 'Automações', icon: 'automacoes', info: 'Mensagens automáticas' },
    { to: '/avisos', label: 'Avisos', icon: 'avisos', info: count(unread.length, 'novo', 'novos', 'Nenhum novo'), alert: unread.length > 0 },
  ];
  const mine = shownAreas(areas).map((a) => ({ to: areaHref(a.id), label: a.name, icon: a.icon, color: a.color, info: areaInfo(a), className: a.mobile ? 'area' : 'area only-desktop' }));

  return (
    <div className="dash">
      <header className="dash-head">
        <div>
          <p className="muted">{new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })}</p>
          <h1>Oi, {user.name}</h1>
        </div>
      </header>
      {!toured && <div className="notice tour-hint"><button type="button" className="link" onClick={() => start()}><strong>Conheça o Lumus: faça o tour guiado</strong></button><button type="button" className="link" onClick={() => { markTour(user.id); setToured(true); }}>Agora não</button></div>}
      {(fail || loadError) && <p role="alert" className="error">{fail || loadError}</p>}
      {loading ? <p className="muted">Carregando…</p> : (
        <>
          <DayCards days={days} now={now} />
          <nav className="tiles" aria-label="Atalhos" data-guide="atalhos">{tiles.map((t) => <Tile key={t.to} {...t} />)}</nav>
          {mine.length > 0 && <section><h2>Suas áreas</h2><nav className="tiles" aria-label="Suas áreas">{mine.map((t) => <Tile key={t.to} {...t} />)}</nav></section>}
          <div className="dash-body">
            <section>
              <h2>Próximos 7 dias</h2>
              {!Object.keys(areas).length ? <Link className="add" to="/areas?gerenciar=nova">Criar minha primeira área</Link> : !items.length && <p className="muted">Tudo em dia por aqui.</p>}
              <ul className="list">
                {items.map((i) => {
                  const Icon = ICONS[areas[i.area].icon] || ICONS.areas;
                  const late = i.date && i.date < now;
                  return (
                    <li key={`${i.table}-${i.row.id}`} style={{ '--area': areas[i.area].color }}>
                      {i.check && <button className="box" data-guide="semana" aria-label={`Concluir ${i.row.title}`} disabled={!canEdit(i.row, user.id)} onClick={() => update(i.table, i.row.id, { [i.check]: true })}><Check aria-hidden size={18} opacity={0.25} /></button>}
                      <Link className="row" to={areaPath(i.area, i.tab)}>
                        <strong>{i.row.title}</strong>
                        <small>{areas[i.area].name}{i.date ? ` · ${late ? 'atrasado, ' : ''}${i.date === now ? 'hoje' : fmtDate(i.date)}` : ''}{i.row.owner_id && i.row.owner_id !== user.id && ownerTag(i.row, i.entity, user, people) ? ` · ${ownerTag(i.row, i.entity, user, people)}` : ''}</small>
                      </Link>
                      <Icon aria-hidden size={20} color={areas[i.area].color} />
                    </li>
                  );
                })}
              </ul>
            </section>
            <div className="dash-cards">
                {finance && <Card title="Finanças do mês" icon={areas.financas.icon} color={areas.financas.color} to={areaHref('financas')}>
                  {finance.balance !== null && <Link className="dash-balance" to={`${areaHref('financas')}/carteira`}><span>Saldo nas contas</span><strong className={finance.balance < 0 ? 'minus' : undefined}>{real(finance.balance)}</strong></Link>}
                  <Bar label="Receitas" value={real(finance.income)} percent={(finance.income / Math.max(finance.income, finance.debts, 1)) * 100} />
                  <Bar label="Dívidas" value={real(finance.debts)} percent={(finance.debts / Math.max(finance.income, finance.debts, 1)) * 100} />
                  <Bar label="Já pago" value={real(finance.debts - finance.open)} percent={((finance.debts - finance.open) / Math.max(finance.debts, 1)) * 100} />
                </Card>}
                {finance?.by.debts.length > 0 && <Card title="Dívidas por categoria" icon={areas.financas.icon} color={areas.financas.color} to={areaHref('financas')}><PieChart kinds={finance.by.debts} by="total" /></Card>}
                {finance?.by.incomes.length > 0 && <Card title="Receitas por categoria" icon={areas.financas.icon} color={areas.financas.color} to={areaHref('financas')}><PieChart kinds={finance.by.incomes} by="total" /></Card>}
                {!finance && has('financas', 'transactions') && <Card title="Finanças do mês" icon={areas.financas.icon} color={areas.financas.color} to={areaPath('financas', 'transactions')} empty={!month.length && 'Nenhum lançamento neste mês.'}>
                  <Bar label="Entradas" value={money(income)} percent={(income / Math.max(income, expense, 0.01)) * 100} />
                  <Bar label="Saídas" value={money(expense)} percent={(expense / Math.max(income, expense, 0.01)) * 100} />
                  {byCategory.length > 0 && <small>Maiores categorias, em parte das saídas</small>}
                  {byCategory.map((c) => <Bar key={c.id} label={c.title} value={money(c.sum)} percent={(c.sum / expense) * 100} />)}
                </Card>}
              {(has('casa', 'goals') || has('profissional', 'goals')) && <Card title="Metas" icon="metas" color="var(--ink)" to={areaPath(goals[0] ? goalArea(goals[0]) : has('casa', 'goals') ? 'casa' : 'profissional', 'goals')} empty={!goals.length && 'Nenhuma meta por aqui.'}>
                {goals.slice(0, 4).map((g) => <Bar key={g.id} label={g.title} value={`${g.progress}%`} percent={g.progress} color={areas[goalArea(g)].color} />)}
                {more(goals.length - 4)}
              </Card>}
              {has('casa', 'shopping_items') && <Card title="Compras" icon={areas.casa.icon} color={areas.casa.color} to={areaPath('casa', 'shopping_items')} empty={!shopping.length && 'Lista vazia.'}>
                {shopping.slice(0, 5).map((s) => (
                  <label key={s.id} className="inline"><input type="checkbox" checked={false} disabled={!canEdit(s, user.id)} onChange={() => update('shopping_items', s.id, { done: true })} />
                    <span>{s.title}{s.quantity && <small> · {s.quantity}</small>}</span></label>
                ))}
                {more(shopping.length - 5)}
              </Card>}
              {has('leituras', 'books') && <Card title="Lendo agora" icon={areas.leituras.icon} color={areas.leituras.color} to={areaPath('leituras', 'books')} empty={!reading.length && 'Nenhum livro em leitura.'}>
                {reading.slice(0, 3).map((b) => (b.total_pages
                  ? <Bar key={b.id} label={b.title} value={`${b.current_page || 0} de ${b.total_pages}`} percent={((b.current_page || 0) / b.total_pages) * 100} />
                  : <p key={b.id}>{b.title}</p>))}
                {more(reading.length - 3)}
              </Card>}
              {unread.length > 0 && <Card title="Avisos novos" icon="avisos" color="var(--ink)" to="/avisos">
                {unread.slice(0, 3).map((n) => <p key={n.id}><strong>{n.title}</strong><br /><small>{n.body}</small></p>)}
                {more(unread.length - 3)}
              </Card>}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
