import { useEffect, useRef, useState } from 'react';
import { Trash2, Volume2 } from 'lucide-react';
import { api } from '../lib/api.js';
import { untilText } from '../lib/clockMath.js';
import { DAYS, EVERY_DAY, nextAt } from '../lib/schedule.js';
import { SOUNDS, playSound } from '../lib/sound.js';
import { useConfirm } from './Confirm.jsx';
import TimeField from './TimeField.jsx';

// Para quem toca: { for_me, other_id }. Sem dupla, não há o que escolher
export function WhoField({ value, onChange, partner }) {
  if (!partner) return null;
  const options = [['Só eu', true, null], [`Só ${partner.name}`, false, partner.id], ['Nós dois', true, partner.id]];
  return (
    <div className="group wide" role="group" aria-label="Toca para"><span>Toca para</span>
      <div className="chips">{options.map(([label, for_me, other_id]) => <button key={label} type="button" className="chip" aria-pressed={value.for_me === for_me && value.other_id === other_id} onClick={() => onChange({ for_me, other_id })}>{label}</button>)}</div></div>
  );
}

export function SoundField({ value, onChange }) {
  const stop = useRef(null);
  useEffect(() => () => stop.current?.(), []);
  const hear = (name) => { stop.current?.(); stop.current = playSound(name, { once: true }); };
  return (
    <div className="group" role="group" aria-label="Som"><span>Som</span>
      <div className="sound-field"><select aria-label="Som" value={value} onChange={(e) => { onChange(e.target.value); hear(e.target.value); }}>{SOUNDS.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select>
        <button type="button" className="icon-btn" aria-label="Ouvir o som" onClick={() => hear(value)}><Volume2 aria-hidden size={22} /></button></div></div>
  );
}

const WEEK = [1, 2, 3, 4, 5];
export function AlarmForm({ row, partner, onClose, onSaved }) {
  const [v, setV] = useState(() => ({ at: row?.at.slice(0, 5) || '07:00', days: row?.days || [], label: row?.label || '', sound: row?.sound || 'sino', snooze: row?.snooze || 5, for_me: row?.for_me ?? true, other_id: row?.other_id || null }));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirm, confirmModal] = useConfirm();
  const ref = useRef(null);
  useEffect(() => { ref.current.showModal(); }, []);
  const set = (patch) => setV((o) => ({ ...o, ...patch }));
  const run = async (fn) => { setBusy(true); setError(''); try { await fn(); await onSaved(); } catch (e) { setError(e.message); setBusy(false); } };
  const submit = (e) => {
    e.preventDefault();
    if (!v.at) { setError('Escolha o horário.'); return; }
    const data = { ...v, label: v.label.trim(), days: v.days.length ? v.days : null };
    run(() => (row ? api.update('alarms', row.id, { ...data, active: true }) : api.insert('alarms', data)));
  };
  const remove = async () => { if (await confirm({ title: 'Apagar este alarme?', text: row.other_id ? `Ele deixa de tocar também para ${partner?.name || 'a outra pessoa'}.` : '', action: 'Apagar' })) run(() => api.remove('alarms', row.id)); };
  const same = (a) => a.join() === v.days.join();
  const next = v.at && nextAt(v.days.length ? v.days : EVERY_DAY, v.at);
  return (
    <>
      <dialog ref={ref} onClose={onClose} aria-label={row ? 'Mudar alarme' : 'Novo alarme'}>
        <form onSubmit={submit}>
          <h2>{row ? 'Mudar alarme' : 'Novo alarme'}</h2>
          <fieldset disabled={busy}>
            <label className="big-time"><span>Horário</span><TimeField required value={v.at} onChange={(at) => set({ at })} /></label>
            <label><span>Nome (opcional)</span><input type="text" maxLength={60} placeholder="Remédio, acordar…" value={v.label} onChange={(e) => set({ label: e.target.value })} /></label>
            <WhoField value={v} onChange={set} partner={partner} />
            <div className="group wide" role="group" aria-label="Repetir"><span>Repetir</span>
              <div className="chips">{[['Uma vez', []], ['Todo dia', EVERY_DAY], ['Dias úteis', WEEK]].map(([label, days]) => <button key={label} type="button" className="chip" aria-pressed={same(days)} onClick={() => set({ days })}>{label}</button>)}</div>
              <div className="chips days">{DAYS.map((d, i) => <button key={d} type="button" className="chip" aria-pressed={v.days.includes(i)} onClick={() => set({ days: v.days.includes(i) ? v.days.filter((x) => x !== i) : [...v.days, i].sort() })}>{d}</button>)}</div></div>
            <SoundField value={v.sound} onChange={(sound) => set({ sound })} />
            <label><span>Adiar por</span><select value={v.snooze} onChange={(e) => set({ snooze: Number(e.target.value) })}>{[...new Set([5, 10, 15, 20, 30, v.snooze])].sort((a, b) => a - b).map((n) => <option key={n} value={n}>{n} minutos</option>)}</select></label>
          </fieldset>
          {next && <p className="muted" role="status">Toca {untilText(next)}.</p>}
          {error && <p role="alert" className="error">{error}</p>}
          <div className="actions">
            {row && <button type="button" className="link danger" disabled={busy} onClick={remove}><Trash2 aria-hidden size={18} /> Apagar</button>}
            <button type="button" className="btn ghost" onClick={onClose}>Fechar</button><button className="btn" disabled={busy}>Salvar</button>
          </div>
        </form>
      </dialog>
      {confirmModal}
    </>
  );
}

const PRESETS = [1, 3, 5, 10, 15, 30, 60];
export function TimerForm({ row, partner, onClose, onSaved }) {
  const [v, setV] = useState(() => { const s = row?.seconds ?? 300; return { h: Math.floor(s / 3600), m: Math.floor(s / 60) % 60, s: s % 60, label: row?.label || '', sound: row?.sound || 'digital', for_me: row?.for_me ?? true, other_id: row?.other_id || null }; });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const ref = useRef(null);
  useEffect(() => { ref.current.showModal(); }, []);
  const set = (patch) => setV((o) => ({ ...o, ...patch }));
  const total = Number(v.h) * 3600 + Number(v.m) * 60 + Number(v.s);
  const submit = async (e) => {
    e.preventDefault();
    if (total < 1) { setError('Escolha quanto tempo.'); return; }
    setBusy(true); setError('');
    const data = { label: v.label.trim(), seconds: total, sound: v.sound, for_me: v.for_me, other_id: v.other_id };
    try {
      if (row) await api.update('timers', row.id, data);
      else { const made = await api.insert('timers', data); await api.rpc('timer_do', { p_id: made.id, p_do: 'start' }); }
      await onSaved();
    } catch (err) { setError(err.message); setBusy(false); }
  };
  const part = (key, name, max) => <label key={key}><span>{name}</span><select value={v[key]} onChange={(e) => set({ [key]: Number(e.target.value) })}>{Array.from({ length: max }, (_, i) => <option key={i} value={i}>{i}</option>)}</select></label>;
  return (
    <dialog ref={ref} onClose={onClose} aria-label={row ? 'Mudar temporizador' : 'Novo temporizador'}>
      <form onSubmit={submit}>
        <h2>{row ? 'Mudar temporizador' : 'Novo temporizador'}</h2>
        <fieldset disabled={busy}>
          <div className="time-parts wide">{part('h', 'Horas', 24)}{part('m', 'Minutos', 60)}{part('s', 'Segundos', 60)}</div>
          <div className="chips wide">{PRESETS.map((m) => <button key={m} type="button" className="chip" aria-pressed={total === m * 60} onClick={() => set({ h: Math.floor(m / 60), m: m % 60, s: 0 })}>{m === 60 ? '1 h' : `${m} min`}</button>)}</div>
          <WhoField value={v} onChange={set} partner={partner} />
          <label><span>Nome (opcional)</span><input type="text" maxLength={60} placeholder="Macarrão, máquina de lavar…" value={v.label} onChange={(e) => set({ label: e.target.value })} /></label>
          <SoundField value={v.sound} onChange={(sound) => set({ sound })} />
        </fieldset>
        {error && <p role="alert" className="error">{error}</p>}
        <div className="actions"><button type="button" className="btn ghost" onClick={onClose}>Fechar</button><button className="btn" disabled={busy}>{row ? 'Salvar' : 'Começar'}</button></div>
      </form>
    </dialog>
  );
}
