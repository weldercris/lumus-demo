import { useEffect, useRef, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { api } from '../lib/api.js';
import { DAYS, EVERY_DAY, dayOf, hourOf, nextAt, shortcuts, toIso, whenText } from '../lib/schedule.js';
import { today } from '../lib/scope.js';
import { useConfirm } from './Confirm.jsx';
import TimeField from './TimeField.jsx';

// Agendar ou mudar uma mensagem. text é o que já estava escrito no chat; repeat abre na repetição
export default function ScheduleForm({ row, peer, text = '', repeat = false, onClose, onSaved }) {
  const [v, setV] = useState(() => {
    if (row) return { body: row.body, repeat: Boolean(row.days), days: row.days || EVERY_DAY, day: dayOf(row.send_at), time: hourOf(row.send_at) };
    const [, day, time] = shortcuts()[0];
    return { body: text, repeat, days: EVERY_DAY, day, time: repeat ? '08:00' : time };
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirm, confirmModal] = useConfirm();
  const ref = useRef(null);
  useEffect(() => { ref.current.showModal(); }, []);
  const set = (patch) => setV((o) => ({ ...o, ...patch }));
  const run = async (fn) => {
    setBusy(true); setError('');
    // Saiu enquanto a janela estava aberta: não há mais linha para mudar
    try { await fn(); await onSaved(); } catch (e) { setError(e.code === 'PGRST116' ? 'Esta mensagem já foi enviada ou apagada.' : e.message); setBusy(false); }
  };
  const sendAt = !v.time ? null : v.repeat ? nextAt(v.days, v.time) : v.day ? toIso(v.day, v.time) : null;
  const submit = (e) => {
    e.preventDefault();
    const body = v.body.trim();
    if (!body) return setError('Escreva a mensagem.');
    if (v.repeat && !v.days.length) return setError('Escolha pelo menos um dia.');
    if (!sendAt) return setError(v.repeat ? 'Escolha o horário.' : 'Escolha o dia e o horário.');
    if (new Date(sendAt) <= new Date()) return setError('Escolha um horário que ainda não passou.');
    const data = { body, send_at: sendAt, days: v.repeat ? v.days : null };
    return run(() => (row ? api.update('scheduled_messages', row.id, data) : api.insert('scheduled_messages', { ...data, recipient_id: peer.id })));
  };
  const remove = async () => { if (await confirm({ title: 'Apagar esta mensagem agendada?', text: 'Ela não será enviada.', action: 'Apagar' })) run(() => api.remove('scheduled_messages', row.id)); };
  const next = sendAt && v.repeat && whenText({ send_at: sendAt });
  return (
    <>
      <dialog ref={ref} onClose={onClose} aria-label="Agendar mensagem">
        <form onSubmit={submit}>
          <h2>{row ? 'Mensagem agendada' : 'Agendar mensagem'}</h2>
          <fieldset disabled={busy}>
            <label className="wide"><span>Mensagem para {peer?.name || 'a outra pessoa'}</span><textarea rows="3" maxLength={4000} value={v.body} onChange={(e) => set({ body: e.target.value })} /></label>
            <div className="group wide" role="group" aria-label="Quando enviar"><span>Quando enviar</span>
              <div className="chips"><button type="button" className="chip" aria-pressed={!v.repeat} onClick={() => set({ repeat: false })}>Uma vez</button><button type="button" className="chip" aria-pressed={v.repeat} onClick={() => set({ repeat: true })}>Repetir</button></div></div>
            {v.repeat ? <div className="group" role="group" aria-label="Dias"><span>Dias</span>
              <div className="chips days">{DAYS.map((d, i) => <button key={d} type="button" className="chip" aria-pressed={v.days.includes(i)} onClick={() => set({ days: v.days.includes(i) ? v.days.filter((x) => x !== i) : [...v.days, i].sort() })}>{d}</button>)}</div></div>
              : <label><span>Dia</span><input type="date" min={today()} value={v.day} onChange={(e) => set({ day: e.target.value })} /></label>}
            <label><span>Horário</span><TimeField value={v.time} onChange={(time) => set({ time })} /></label>
            {!v.repeat && <div className="chips wide">{shortcuts().map(([label, day, time]) => <button key={label} type="button" className="chip" aria-pressed={v.day === day && v.time === time} onClick={() => set({ day, time })}>{label}</button>)}</div>}
            {next && <p className="muted wide" role="status">Próximo envio: {next.toLowerCase()}.</p>}
          </fieldset>
          <small>O Lumus envia sozinho, mesmo fechado. Até lá, só você vê.</small>
          {error && <p role="alert" className="error">{error}</p>}
          <div className="actions">
            {row && <button type="button" className="link danger" disabled={busy} onClick={remove}><Trash2 aria-hidden size={18} /> Apagar</button>}
            <button type="button" className="btn ghost" onClick={onClose}>Fechar</button><button className="btn" disabled={busy}>{row ? 'Salvar' : 'Agendar'}</button>
          </div>
        </form>
      </dialog>
      {confirmModal}
    </>
  );
}
