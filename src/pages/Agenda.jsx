import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ChevronLeft, ChevronRight, CircleCheck, Clock, Plus } from 'lucide-react';
import { api } from '../lib/api.js';
import { addDays, byDay, fromDay, googleLink, iso, timeText } from '../lib/calendar.js';
import { canEdit, today } from '../lib/scope.js';
import { useSession } from '../session.js';
import { ICONS } from '../components/icons.js';
import { useRows } from '../components/EntityList.jsx';
import EventForm from '../components/EventForm.jsx';

const WEEK = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const EventIcon = ({ event, size }) => { const Icon = ICONS[event.icon] || ICONS.agenda; return <Icon aria-hidden size={size} className={['coracao', 'encontro', 'casal'].includes(event.icon) ? 'love' : ''} />; };
const longDay = (s) => fromDay(s).toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });

export default function Agenda() {
  const { user, people } = useSession();
  const { rows, error, reload } = useRows('events');
  const [params, setParams] = useSearchParams();
  const now = today();
  const asked = params.get('dia');
  const day = /^\d{4}-\d{2}-\d{2}$/.test(asked || '') && iso(fromDay(asked)) === asked ? asked : now;
  const [month, setMonth] = useState(day.slice(0, 7));
  const [editing, setEditing] = useState(null);
  const [fail, setFail] = useState('');
  useEffect(() => setMonth(day.slice(0, 7)), [day]);
  // O assistente ou a outra pessoa pode ter mudado algo enquanto a tela estava parada
  useEffect(() => { const back = () => document.visibilityState === 'visible' && reload(); document.addEventListener('visibilitychange', back); return () => document.removeEventListener('visibilitychange', back); }, [reload]);

  const first = fromDay(`${month}-01`);
  const from = addDays(`${month}-01`, -first.getDay());
  const count = Math.ceil((first.getDay() + new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate()) / 7) * 7;
  const to = addDays(from, count - 1);
  const live = useMemo(() => (rows || []).filter((e) => !e.cancelled_at), [rows]);
  const days = useMemo(() => byDay(live, from, to), [live, from, to]);
  const list = byDay(live, day, day)[day] || [];
  // Só o que é meu para enviar: o meu e o dos dois, salvo se já está na agenda da outra pessoa
  const waiting = (rows || []).filter((e) => e.google === 'pendente' && canEdit(e, user.id) && (!e.google_by || e.google_by === user.id)).sort((a, b) => a.starts_at.localeCompare(b.starts_at));

  const pick = (d) => setParams({ dia: d }, { replace: true });
  const move = (n) => setMonth(iso(new Date(first.getFullYear(), first.getMonth() + n, 1)).slice(0, 7));
  const run = async (fn) => { setFail(''); try { await fn(); } catch (e) { setFail(e.message); } await reload(); };
  const owner = (e) => (e.visibility === 'couple' ? 'dos dois' : e.owner_id === user.id ? (e.visibility === 'private' ? 'só meu' : '') : `de ${people.find((p) => p.id === e.owner_id)?.name || 'outra pessoa'}`);

  return (
    <>
      <header className="banner" style={{ background: 'var(--ink)' }}>
        <div><h1>Agenda</h1><p>Os eventos de vocês, com lembretes no app</p></div>
        <ICONS.agenda aria-hidden size={36} />
      </header>
      {(error || fail) && <p role="alert" className="error">{error || fail}</p>}
      {!rows && !error && <p className="muted">Carregando…</p>}
      <div className="agenda">
        <section className="panel month" data-guide="mes" aria-label="Mês">
          <div className="month-head">
            <h2 aria-live="polite">{first.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })}</h2>
            <button type="button" className="chip" onClick={() => { pick(now); setMonth(now.slice(0, 7)); }}>Hoje</button>
            <button type="button" className="pick" aria-label="Mês anterior" onClick={() => move(-1)}><ChevronLeft aria-hidden /></button>
            <button type="button" className="pick" aria-label="Próximo mês" onClick={() => move(1)}><ChevronRight aria-hidden /></button>
          </div>
          <div className="month-grid">
            {WEEK.map((w) => <small key={w} aria-hidden>{w}</small>)}
            {Array.from({ length: count }, (_, i) => addDays(from, i)).map((d) => {
              const events = days[d] || [];
              return (
                <button key={d} type="button" className={`day ${d.startsWith(month) ? '' : 'other'} ${d === now ? 'now' : ''}`} aria-pressed={d === day} aria-label={`${longDay(d)}${events.length ? `, ${events.length} evento${events.length > 1 ? 's' : ''}` : ''}`} onClick={() => pick(d)}>
                  <b>{Number(d.slice(8))}</b>
                  {events.slice(0, 3).map((o) => <span key={o.event.id + o.day}><EventIcon event={o.event} size={14} /><i>{o.event.title}</i></span>)}
                  {events.length > 3 && <em>+{events.length - 3}</em>}
                </button>
              );
            })}
          </div>
        </section>
        <section aria-label="Eventos do dia">
          <h2 className="day-title">{day === now ? 'Hoje, ' : ''}{longDay(day)}</h2>
          {rows && !list.length && <p className="muted">Nenhum evento neste dia.</p>}
          <ul className="list">
            {list.map((o) => (
              <li key={o.event.id + o.day}>
                <EventIcon event={o.event} size={24} />
                <button type="button" className="row" onClick={() => setEditing({ event: o.event })}>
                  <strong>{o.event.title}</strong>
                  <small>{[timeText(o), o.event.location, owner(o.event)].filter(Boolean).join(' · ')}</small>
                  {o.event.google !== 'nao' && <small className="sync">{o.event.google === 'enviado' ? <><CircleCheck aria-hidden size={14} /> No Google Agenda</> : <><Clock aria-hidden size={14} /> {o.event.google_by ? 'Falta atualizar no Google' : 'Falta enviar ao Google'}</>}</small>}
                </button>
              </li>
            ))}
          </ul>
          <button type="button" className="add" data-guide="novo-evento" onClick={() => setEditing({})}><Plus aria-hidden size={20} /> Novo evento</button>
          {waiting.length > 0 && (
            <details className="fold waiting">
              <summary><Clock aria-hidden size={20} /><span><strong>Falta no Google Agenda: {waiting.length}</strong></span></summary>
              <div className="fold-body">
                <p className="muted">O assistente com a permissão “Cuidar da agenda” (em Ajustes) cuida disso. Se preferir, faça você: abra no Google, salve lá e marque aqui.</p>
                <ul className="list">
                  {waiting.map((e) => (
                    <li key={e.id}>
                      <div className="row"><strong>{e.title}</strong><small>{e.cancelled_at ? 'Apagar do Google' : e.google_by ? 'Atualizar no Google' : 'Criar no Google'} · {e.starts_at.slice(0, 10).split('-').reverse().join('/')}</small>
                        <div className="chips">
                          {/* O link só cria: o que já está lá a pessoa muda no próprio Google */}
                          <a className="btn ghost" target="_blank" rel="noopener noreferrer" href={e.google_by ? `https://calendar.google.com/calendar/r/day/${e.starts_at.slice(0, 10).split('-').map(Number).join('/')}` : googleLink(e)}>Abrir no Google</a>
                          <button type="button" className="btn" onClick={() => run(() => (e.cancelled_at ? api.rpc('delete_event', { p_id: e.id }) : api.update('events', e.id, { google: 'enviado' })))}>{e.cancelled_at ? 'Já apaguei' : 'Já está lá'}</button>
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            </details>
          )}
        </section>
      </div>
      {editing && <EventForm event={editing.event} day={day} onClose={() => setEditing(null)} onSaved={async () => { await reload(); setEditing(null); }} />}
    </>
  );
}
