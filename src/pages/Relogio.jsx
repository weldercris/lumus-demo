import { useEffect, useRef, useState } from 'react';
import { AlarmClock, Flag, Moon, Pause, Pencil, Play, Plus, RotateCcw, Trash2, X } from 'lucide-react';
import { api, isDemo } from '../lib/api.js';
import { useClock } from '../lib/clock.js';
import { clockText, forMe, lapsOf, leftOf, untilText, watchText, watchTotal } from '../lib/clockMath.js';
import { enablePush } from '../lib/push.js';
import { daysText, hourOf } from '../lib/schedule.js';
import { useSession } from '../session.js';
import { AlarmForm, TimerForm } from '../components/ClockFields.jsx';
import { useConfirm } from '../components/Confirm.jsx';

const TABS = [['alarmes', 'Alarmes'], ['temporizador', 'Temporizador'], ['cronometro', 'Cronômetro']];
const SAVED = 'lumus-relogio-aba';
const read = (key) => { try { return localStorage.getItem(key); } catch { return null; } };
const write = (key, value) => { try { localStorage.setItem(key, value); } catch { /* navegação privada: vale até fechar */ } };

function useNow(every) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => { if (!every) return undefined; setNow(Date.now()); const t = setInterval(() => setNow(Date.now()), every); return () => clearInterval(t); }, [every]);
  return now;
}
const whoText = (r, user, partner) => (r.owner_id !== user.id ? `De ${partner?.name || 'outra pessoa'}${r.for_me ? ', para os dois' : ''}` : !r.other_id ? '' : r.for_me ? 'Para os dois' : `Para ${partner?.name || 'outra pessoa'}`);

// Relógio grande com a tela acesa: aberto, o Lumus toca sem parar
function Night({ next, onClose }) {
  const now = useNow(1000);
  const ref = useRef(null);
  const [awake, setAwake] = useState(true);
  useEffect(() => {
    ref.current.showModal();
    let lock = null, over = false;
    const hold = async () => {
      if (document.hidden) return;
      try { const got = await navigator.wakeLock.request('screen'); if (over) got.release(); else { lock = got; setAwake(true); } } catch { setAwake(false); }
    };
    hold();
    document.addEventListener('visibilitychange', hold);
    return () => { over = true; document.removeEventListener('visibilitychange', hold); lock?.release().catch(() => {}); };
  }, []);
  return (
    <dialog ref={ref} className="sheet night" aria-label="Modo cabeceira" onClose={onClose}>
      <button type="button" className="night-close" aria-label="Sair do modo cabeceira" onClick={onClose}><X aria-hidden size={26} /></button>
      <p className="night-time">{new Date(now).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</p>
      <p>{new Date(now).toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })}</p>
      <p className="night-next"><AlarmClock aria-hidden size={20} /> {next ? `${hourOf(next)}, ${untilText(next, now)}` : 'Nenhum alarme ligado'}</p>
      <small>{awake ? 'A tela fica acesa. Deixe o celular carregando, com o volume alto.' : 'Este aparelho não deixa manter a tela acesa. Aumente o tempo de tela nas configurações dele.'}</small>
    </dialog>
  );
}

function Alarms({ user, partner, onOpen, run, busy }) {
  const { alarms } = useClock();
  const now = useNow(20000);
  if (!alarms) return <p className="muted">Carregando…</p>;
  return (
    <>
      <ul className="list clock-list">{alarms.map((a) => {
        const mine = a.owner_id === user.id, on = a.active && !(!mine && a.other_off);
        const toggle = (value) => run(() => (mine ? api.update('alarms', a.id, { active: value }) : api.rpc('alarm_mute', { p_id: a.id, p_off: !value })));
        const text = [a.label, a.days ? daysText(a.days) : 'Uma vez', whoText(a, user, partner), mine && a.other_id && a.other_off && `${partner?.name} desligou`].filter(Boolean).join(' · ');
        const body = <><strong className="alarm-time">{a.at.slice(0, 5)}</strong><small>{text}</small>{on && a.next_at && <small>Toca {untilText(a.next_at, now)}</small>}</>;
        return (
          <li key={a.id} className={on ? '' : 'off'}>
            {mine ? <button type="button" className="row" onClick={() => onOpen(a)}>{body}</button> : <div className="row">{body}</div>}
            <input type="checkbox" role="switch" className="toggle" aria-label={`Alarme das ${a.at.slice(0, 5)}${a.label ? `, ${a.label}` : ''}`} checked={on} disabled={busy || (!mine && !a.active)} onChange={(e) => toggle(e.target.checked)} />
          </li>
        );
      })}</ul>
      {!alarms.length && <p className="muted">Nenhum alarme ainda.</p>}
    </>
  );
}

function Timers({ user, partner, onOpen, run, busy }) {
  const { timers } = useClock();
  const [confirm, confirmModal] = useConfirm();
  const now = useNow(timers?.some((t) => t.ends_at) ? 250 : 0);
  if (!timers) return <p className="muted">Carregando…</p>;
  const act = (t, p_do) => run(() => api.rpc('timer_do', { p_id: t.id, p_do }));
  const remove = async (t) => { if (await confirm({ title: 'Apagar este temporizador?', text: t.label, action: 'Apagar' })) run(() => api.remove('timers', t.id)); };
  return (
    <>
      <ul className="timer-grid">{timers.map((t) => {
        const left = t.ends_at ? leftOf(t, now) : leftOf(t), started = t.ends_at || t.left_s != null, mine = t.owner_id === user.id;
        const name = t.label || clockText(t.seconds);
        return (
          <li key={t.id} className="panel timer">
            <div className="timer-head"><strong>{t.label || 'Temporizador'}</strong><small>{[clockText(t.seconds), whoText(t, user, partner)].filter(Boolean).join(' · ')}</small></div>
            <p className="timer-left" role="timer">{clockText(Math.ceil(left))}</p>
            <div className="timer-bar" aria-hidden><i style={{ width: `${Math.min(100, (left / Math.max(t.seconds, left)) * 100)}%` }} /></div>
            <div className="chips">
              {t.ends_at ? <button type="button" className="btn" disabled={busy} onClick={() => act(t, 'pause')}><Pause aria-hidden size={18} /> Pausar</button>
                : <button type="button" className="btn" disabled={busy} onClick={() => act(t, 'start')}><Play aria-hidden size={18} /> {started ? 'Continuar' : 'Começar'}</button>}
              {started && <button type="button" className="btn ghost" disabled={busy} onClick={() => act(t, 'more')}>+1 min</button>}
              {started && <button type="button" className="icon-btn" aria-label={`Voltar ${name} ao começo`} disabled={busy} onClick={() => act(t, 'reset')}><RotateCcw aria-hidden size={20} /></button>}
              {mine && !started && <button type="button" className="icon-btn" aria-label={`Mudar ${name}`} disabled={busy} onClick={() => onOpen(t)}><Pencil aria-hidden size={20} /></button>}
              {mine && <button type="button" className="icon-btn danger" aria-label={`Apagar ${name}`} disabled={busy} onClick={() => remove(t)}><Trash2 aria-hidden size={20} /></button>}
            </div>
          </li>
        );
      })}</ul>
      {!timers.length && <p className="muted">Nenhum temporizador ainda. Os que você criar ficam aqui para usar de novo.</p>}
      {confirmModal}
    </>
  );
}

function Stopwatch({ userId }) {
  const key = `lumus-cronometro-${userId}`;
  const [w, setW] = useState(() => { try { return { before: 0, since: null, laps: [], ...JSON.parse(read(key)) }; } catch { return { before: 0, since: null, laps: [] }; } });
  const now = useNow(w.since ? 47 : 0);
  const save = (next) => { setW(next); write(key, JSON.stringify(next)); };
  const total = w.since ? Math.max(w.before, watchTotal(w, now)) : w.before;
  const laps = lapsOf(w.laps);
  const times = laps.map((l) => l.time), best = Math.min(...times), worst = Math.max(...times);
  return (
    <div className="panel stopwatch">
      <p className="watch" role="timer">{watchText(total)}</p>
      <div className="chips">
        {w.since ? <button type="button" className="btn" onClick={() => save({ ...w, before: watchTotal(w), since: null })}><Pause aria-hidden size={18} /> Parar</button>
          : <button type="button" className="btn" onClick={() => save({ ...w, since: Date.now() })}><Play aria-hidden size={18} /> {w.before ? 'Continuar' : 'Começar'}</button>}
        {w.since && <button type="button" className="btn ghost" onClick={() => save({ ...w, laps: [...w.laps, watchTotal(w)] })}><Flag aria-hidden size={18} /> Volta</button>}
        {!w.since && w.before > 0 && <button type="button" className="btn ghost" onClick={() => save({ before: 0, since: null, laps: [] })}><RotateCcw aria-hidden size={18} /> Zerar</button>}
      </div>
      {laps.length > 0 && <table className="laps"><thead><tr><th>Volta</th><th>Tempo</th><th>Total</th></tr></thead>
        <tbody>{[...laps].reverse().map((l) => <tr key={l.n}><td>{l.n}</td><td>{watchText(l.time)}{laps.length > 1 && l.time === best ? ' · melhor' : laps.length > 1 && l.time === worst ? ' · pior' : ''}</td><td>{watchText(l.at)}</td></tr>)}</tbody></table>}
      <small>Fica só neste aparelho e continua contando com o Lumus fechado.</small>
    </div>
  );
}

export default function Relogio() {
  const { user, partner } = useSession();
  const { alarms, rings, error, refresh, answer } = useClock();
  const [tab, setTab] = useState(() => (TABS.some(([id]) => id === read(SAVED)) ? read(SAVED) : 'alarmes'));
  const [form, setForm] = useState(null); // { kind, row }
  const [night, setNight] = useState(false);
  const [busy, setBusy] = useState(false);
  const [fail, setFail] = useState('');
  const [push, setPush] = useState(() => isDemo || (window.Notification?.permission === 'granted'));
  const run = async (fn) => { setBusy(true); setFail(''); try { await fn(); } catch (e) { setFail(e.message); } await refresh(); setBusy(false); };
  const saved = async () => { await refresh(); setForm(null); };
  const pick = (id) => { setTab(id); write(SAVED, id); };
  const later = rings.filter((r) => new Date(r.ring_at) > new Date());
  const next = [...(alarms || []).filter((a) => a.active && a.next_at && forMe(a, user.id)).map((a) => a.next_at), ...later.map((r) => r.ring_at)].sort((a, b) => new Date(a) - new Date(b))[0];
  const shared = { user, partner, run, busy };
  return (
    <>
      <div className="banner" style={{ background: '#1B1840' }}><div><h1>Relógio</h1><p>{next ? `Próximo alarme às ${hourOf(next)}` : 'Alarmes, temporizador e cronômetro'}</p></div>
        <button type="button" className="banner-btn" data-guide="cabeceira" onClick={() => setNight(true)}><Moon aria-hidden size={18} /> Cabeceira</button></div>
      {(fail || error) && <p role="alert" className="error">{fail || error}</p>}
      <div className="tabs clock-tabs" data-guide="relogio-abas" role="tablist" aria-label="Relógio">{TABS.map(([id, name]) => <button key={id} type="button" role="tab" data-guide={`aba-${id}`} aria-selected={tab === id} onClick={() => pick(id)}>{name}</button>)}</div>
      {later.map((r) => <p key={r.id} className="notice snoozed"><span>{r.label || (r.kind === 'alarm' ? 'Alarme' : 'Temporizador')} adiado até {hourOf(r.ring_at)}</span><button type="button" className="link" onClick={() => answer(r, false)}>Cancelar</button></p>)}
      {tab === 'alarmes' && <Alarms {...shared} onOpen={(row) => setForm({ kind: 'alarm', row })} />}
      {tab === 'temporizador' && <Timers {...shared} onOpen={(row) => setForm({ kind: 'timer', row })} />}
      {tab === 'cronometro' && <Stopwatch userId={user.id} />}
      {tab === 'alarmes' && <button type="button" className="add" data-guide="novo-alarme" onClick={() => setForm({ kind: 'alarm' })}><Plus aria-hidden size={18} /> Novo alarme</button>}
      {tab === 'temporizador' && <button type="button" className="add" onClick={() => setForm({ kind: 'timer' })}><Plus aria-hidden size={18} /> Novo temporizador</button>}
      {tab !== 'cronometro' && !push && <div className="notice snoozed"><span>Sem os avisos ligados, só toca com o Lumus aberto neste aparelho.</span><button type="button" className="btn" onClick={() => run(async () => { await enablePush(); setPush(true); })}>Ligar avisos</button></div>}
      {tab !== 'cronometro' && <p className="muted clock-help">Com o Lumus aberto, toca sem parar até você responder. Fechado, chega um aviso com o som de notificação do aparelho, que se repete; no silencioso ou em Não perturbe, ele pode não soar. Para acordar, use o modo Cabeceira ou mantenha também o despertador do celular.</p>}
      {form?.kind === 'alarm' && <AlarmForm row={form.row} partner={partner} onClose={() => setForm(null)} onSaved={saved} />}
      {form?.kind === 'timer' && <TimerForm row={form.row} partner={partner} onClose={() => setForm(null)} onSaved={saved} />}
      {night && <Night next={next} onClose={() => setNight(false)} />}
    </>
  );
}
