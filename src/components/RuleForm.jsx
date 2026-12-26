import { useEffect, useRef, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { api } from '../lib/api.js';
import { useConfirm } from './Confirm.jsx';

export const DAYS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const suggest = (event, place, name) => `${name} ${event === 'arrive' ? 'chegou em' : 'saiu de'} ${place?.name || ''}`;

export default function RuleForm({ rule, places, user, partner, onClose, onSaved }) {
  const [v, setV] = useState(() => (rule ? { ...rule, from_time: rule.from_time?.slice(0, 5) || '', to_time: rule.to_time?.slice(0, 5) || '' }
    : { place_id: places[0].id, event: 'arrive', message: suggest('arrive', places[0], user.name), days: [0, 1, 2, 3, 4, 5, 6], from_time: '', to_time: '' }));
  const [timed, setTimed] = useState(Boolean(rule?.from_time));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirm, confirmModal] = useConfirm();
  const ref = useRef(null);
  useEffect(() => { ref.current.showModal(); }, []);
  // A sugestão acompanha a escolha até a pessoa escrever a própria mensagem
  const set = (patch) => setV((o) => {
    const n = { ...o, ...patch };
    const at = (x) => suggest(x.event, places.find((p) => p.id === x.place_id), user.name);
    return 'message' in patch || o.message !== at(o) ? n : { ...n, message: at(n) };
  });
  const run = async (fn) => { setBusy(true); setError(''); try { await fn(); await onSaved(); } catch (e) { setError(e.message); setBusy(false); } };
  const submit = (e) => {
    e.preventDefault();
    if (!v.message.trim()) return setError('Escreva a mensagem.');
    if (!v.days.length) return setError('Escolha pelo menos um dia.');
    if (timed && !(v.from_time && v.to_time)) return setError('Preencha os dois horários.');
    const row = { place_id: v.place_id, event: v.event, message: v.message.trim(), days: v.days, from_time: timed ? v.from_time : null, to_time: timed ? v.to_time : null };
    return run(() => (rule ? api.update('place_rules', rule.id, row) : api.insert('place_rules', row)));
  };
  const remove = async () => { if (await confirm({ title: 'Apagar esta automação?', text: 'Não dá para desfazer.', action: 'Apagar' })) run(() => api.remove('place_rules', rule.id)); };
  return (
    <>
      <dialog ref={ref} onClose={onClose} aria-label="Automação">
        <form onSubmit={submit}>
          <h2>{rule ? 'Editar automação' : 'Nova automação'}</h2>
          <fieldset disabled={busy}>
            <label><span>Quando eu</span><select value={v.event} onChange={(e) => set({ event: e.target.value })}><option value="arrive">Chegar em</option><option value="leave">Sair de</option></select></label>
            <label><span>Lugar</span><select value={v.place_id} onChange={(e) => set({ place_id: e.target.value })}>{places.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
            <label className="wide"><span>Enviar para {partner?.name || 'a outra pessoa'}, em Mensagens</span><textarea rows="2" maxLength={300} value={v.message} onChange={(e) => set({ message: e.target.value })} /></label>
            <div className="group wide" role="group" aria-label="Dias"><span>Dias</span>
              <div className="chips days">{DAYS.map((d, i) => <button key={d} type="button" className="chip" aria-pressed={v.days.includes(i)} onClick={() => set({ days: v.days.includes(i) ? v.days.filter((x) => x !== i) : [...v.days, i].sort() })}>{d}</button>)}</div></div>
            <label className="inline"><input type="checkbox" checked={timed} onChange={(e) => setTimed(e.target.checked)} /><span>Só em um horário</span></label>
            {timed && <div className="times"><label><span>Das</span><input type="time" value={v.from_time} onChange={(e) => set({ from_time: e.target.value })} /></label><label><span>Até</span><input type="time" value={v.to_time} onChange={(e) => set({ to_time: e.target.value })} /></label></div>}
          </fieldset>
          {error && <p role="alert" className="error">{error}</p>}
          <div className="actions">
            {rule && <button type="button" className="link danger" disabled={busy} onClick={remove}><Trash2 aria-hidden size={18} /> Apagar</button>}
            <button type="button" className="btn ghost" onClick={onClose}>Fechar</button><button className="btn" disabled={busy}>Salvar</button>
          </div>
        </form>
      </dialog>
      {confirmModal}
    </>
  );
}
