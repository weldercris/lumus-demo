import { useEffect, useRef, useState } from 'react';
import { Ellipsis, Trash2 } from 'lucide-react';
import { api } from '../lib/api.js';
import { DAY_REMINDERS, EVENT_ICONS, REMINDERS, REPEATS, addDays } from '../lib/calendar.js';
import { canEdit } from '../lib/scope.js';
import { useSession } from '../session.js';
import { AREA_ICONS, findIcons } from './areaIcons.js';
import IconPicker from './IconPicker.jsx';
import Attachments, { useRecordFiles } from './Attachments.jsx';
import { useConfirm } from './Confirm.jsx';
import TimeField from './TimeField.jsx';

const nextHour = () => String(Math.min(22, new Date().getHours() + 1)).padStart(2, '0');
const minutes = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const clock = (n) => `${String(Math.floor(n / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`;

function initial(event, day) {
  if (!event) return { title: '', icon: 'calendario', all_day: false, d1: day, t1: `${nextHour()}:00`, d2: day, t2: `${clock(Number(nextHour()) * 60 + 60)}`, location: '', notes: '', recurrence: 'none', until: '', reminders: [1440, 30], visibility: 'couple', google: true };
  return { ...event, d1: event.starts_at.slice(0, 10), d2: event.ends_at.slice(0, 10), t1: event.all_day ? '09:00' : event.starts_at.slice(11, 16), t2: event.all_day ? '10:00' : event.ends_at.slice(11, 16),
    location: event.location || '', notes: event.notes || '', until: event.until || '', google: event.google !== 'nao' };
}

export default function EventForm({ event, day, onClose, onSaved }) {
  const { user, partner } = useSession();
  const [v, setV] = useState(() => initial(event, day));
  const files = useRecordFiles('events', event);
  const made = useRef(null); // já gravado, se um anexo falhou depois
  const [allIcons, setAllIcons] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirm, confirmModal] = useConfirm();
  const ref = useRef(null);
  useEffect(() => { ref.current.showModal(); }, []);
  const set = (patch) => setV((o) => ({ ...o, ...patch }));
  const readOnly = event && !canEdit(event, user.id);
  const mine = !event || event.owner_id === user.id;

  // O fim acompanha o começo, com a mesma duração
  const setStart = (patch) => setV((o) => {
    const n = { ...o, ...patch };
    if (!n.d1 || !n.t1) return n;
    if (patch.d1 && o.d1) n.d2 = addDays(patch.d1, Math.max(0, Math.round((Date.parse(o.d2) - Date.parse(o.d1)) / 86400000)));
    if (patch.t1 && o.t1 && o.t2 && o.d1 === o.d2) n.t2 = clock(Math.min(1439, minutes(patch.t1) + Math.max(0, minutes(o.t2) - minutes(o.t1))));
    return n;
  });
  const setAllDay = (all_day) => set({ all_day, reminders: all_day ? [360] : [1440, 30] });
  const run = async (fn) => { setBusy(true); setError(''); try { await fn(); await onSaved(); } catch (e) { setError(e.message); setBusy(false); } };

  const submit = (e) => {
    e.preventDefault();
    const at = (d, t) => `${d}T${v.all_day ? '00:00' : t}:00`;
    const row = { title: v.title.trim(), icon: v.icon, all_day: v.all_day, starts_at: at(v.d1, v.t1), ends_at: at(v.d2, v.t2), location: v.location.trim() || null, notes: v.notes.trim() || null,
      recurrence: v.recurrence, until: v.recurrence !== 'none' && v.until ? v.until : null, reminders: v.reminders };
    if (!row.title) return setError('Dê um nome ao evento.');
    if (row.ends_at < row.starts_at) return setError('O fim precisa ser depois do começo.');
    if (row.until && row.until < v.d1) return setError('A repetição não pode terminar antes do começo.');
    if (mine) row.visibility = v.visibility;
    if (!event || v.google !== (event.google !== 'nao')) row.google = v.google ? 'pendente' : 'nao';
    return run(async () => {
      const id = event?.id || made.current?.id;
      made.current = await (id ? api.update('events', id, row) : api.insert('events', row));
      await files.commit(made.current.id);
    });
  };
  const remove = async () => {
    const sent = event.google === 'enviado' || event.google_by;
    const text = `${event.recurrence === 'none' ? '' : 'Todas as repetições somem. '}${sent ? 'Fica pendente apagar também do Google. ' : ''}Não dá para desfazer.`;
    if (await confirm({ title: `Apagar "${event.title}"?`, text, action: 'Apagar' })) run(() => api.rpc('delete_event', { p_id: event.id }));
  };

  const Pick = ({ id, label }) => { const Icon = AREA_ICONS[id]; return <button type="button" className="pick" aria-label={label} title={label} aria-pressed={v.icon === id} onClick={() => set({ icon: id })}><Icon aria-hidden size={22} /></button>; };
  const names = Object.fromEntries(findIcons('').flatMap(([, list]) => list));
  const common = EVENT_ICONS.includes(v.icon) ? EVENT_ICONS : [v.icon, ...EVENT_ICONS];
  const options = v.all_day ? DAY_REMINDERS : REMINDERS;

  return (
    <>
      <dialog ref={ref} onClose={() => (made.current ? onSaved() : onClose())} aria-label="Evento" className="three">
        <form onSubmit={submit} onPaste={readOnly ? undefined : files.onPaste}>
          <h2>{event ? (readOnly ? 'Ver evento' : 'Editar evento') : 'Novo evento'}</h2>
          <fieldset disabled={readOnly || busy}>
            <div className="col">
            <label><span>Nome</span><input type="text" required maxLength={200} value={v.title} onChange={(e) => set({ title: e.target.value })} /></label>
            <div className="group" role="group" aria-label="Ícone">
              <span>Ícone</span>
              {!allIcons ? (
                <div className="picks">
                  {common.map((id) => <Pick key={id} id={id} label={names[id] || id} />)}
                  <button type="button" className="pick" aria-label="Mais ícones" title="Mais ícones" onClick={() => setAllIcons(true)}><Ellipsis aria-hidden size={22} /></button>
                </div>
              ) : (
                <IconPicker value={v.icon} onChange={(icon) => set({ icon })} placeholder="Buscar: praia…" />
              )}
            </div>
            <label><span>Local (opcional)</span><input type="text" maxLength={200} value={v.location} onChange={(e) => set({ location: e.target.value })} /></label>
            </div>
            <div className="col">
            <label className="inline"><input type="checkbox" checked={v.all_day} onChange={(e) => setAllDay(e.target.checked)} /><span>Dia inteiro</span></label>
            <div className="times"><label><span>Começa</span><input type="date" required value={v.d1} onChange={(e) => setStart({ d1: e.target.value })} /></label>{!v.all_day && <label><span>Às</span><TimeField required value={v.t1} onChange={(t1) => setStart({ t1 })} /></label>}</div>
            <div className="times"><label><span>Termina</span><input type="date" required min={v.d1} value={v.d2} onChange={(e) => set({ d2: e.target.value })} /></label>{!v.all_day && <label><span>Às</span><TimeField required value={v.t2} onChange={(t2) => set({ t2 })} /></label>}</div>
            <label><span>Repetir</span><select value={v.recurrence} onChange={(e) => set({ recurrence: e.target.value })}>{REPEATS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
            {v.recurrence !== 'none' && <label><span>Repetir até (opcional)</span><input type="date" min={v.d1} value={v.until} onChange={(e) => set({ until: e.target.value })} /></label>}
            {!readOnly && <Attachments files={files} />}
            </div>
            <div className="col">
            <div className="group" role="group" aria-label="Lembretes"><span>Lembretes</span>
              <div className="chips">{options.map(([n, l]) => <button key={n} type="button" className="chip" aria-pressed={v.reminders.includes(n)} disabled={v.reminders.length >= 6 && !v.reminders.includes(n)} onClick={() => set({ reminders: v.reminders.includes(n) ? v.reminders.filter((x) => x !== n) : [...v.reminders, n] })}>{l}</button>)}</div></div>
            {mine && <label><span>De quem é</span><select value={v.visibility} onChange={(e) => set({ visibility: e.target.value })}>
              <option value="couple">Dos dois: os dois editam e recebem os lembretes</option>
              <option value="shared">Meu, e {partner?.name || 'a outra pessoa'} pode ver</option>
              <option value="private">Só meu</option>
            </select></label>}
            <label className="inline"><input type="checkbox" checked={v.google} onChange={(e) => set({ google: e.target.checked })} /><span>Enviar para o Google Agenda</span></label>
            <label><span>Anotações</span><textarea rows="3" maxLength={4000} value={v.notes} onChange={(e) => set({ notes: e.target.value })} /></label>
            </div>
          </fieldset>
          {/* Fora do fieldset, que desliga os botões: quem só vê também abre os arquivos */}
          {readOnly && <Attachments files={files} readOnly />}
          {error && <p role="alert" className="error">{error}</p>}
          <div className="actions">
            {event && !readOnly && <button type="button" className="link danger" disabled={busy} onClick={remove}><Trash2 aria-hidden size={18} /> Apagar</button>}
            <button type="button" className="btn ghost" onClick={() => ref.current.close()}>Fechar</button>{!readOnly && <button className="btn" disabled={busy || files.reading}>Salvar</button>}
          </div>
        </form>
      </dialog>
      {confirmModal}
    </>
  );
}
