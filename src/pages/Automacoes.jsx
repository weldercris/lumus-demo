import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus, Zap } from 'lucide-react';
import { api } from '../lib/api.js';
import { useLocationShare } from '../lib/location.js';
import { daysText } from '../lib/schedule.js';
import { useSession } from '../session.js';
import { useRows } from '../components/EntityList.jsx';
import RuleForm from '../components/RuleForm.jsx';
import ScheduleForm from '../components/ScheduleForm.jsx';
import ScheduledList, { useScheduled } from '../components/ScheduledList.jsx';

const when = (r) => [daysText(r.days).toLowerCase(), r.from_time && `das ${r.from_time.slice(0, 5)} às ${r.to_time.slice(0, 5)}`].filter(Boolean).join(', ');

// O que o Lumus faz sozinho: mensagens por horário e por lugar. Os lugares são os de Localização
export default function Automacoes() {
  const { user, partner, people, guests } = useSession();
  const { auto, toggleAuto, checkPlaces } = useLocationShare();
  const later = useScheduled();
  const places = useRows('places', ['name', true]);
  const rules = useRows('place_rules', ['created_at', true]);
  const [form, setForm] = useState(null); // { kind: 'time' | 'place', row }
  const [fail, setFail] = useState('');
  const [busy, setBusy] = useState(false);
  const list = places.rows || [];
  const person = (id) => [...people, ...guests].find((p) => p.id === id);
  const error = fail || later.error || places.error || rules.error;
  const run = async (fn) => { setBusy(true); setFail(''); try { await fn(); } catch (e) { setFail(e.message); } setBusy(false); };
  const saved = async () => {
    const { kind } = form;
    setForm(null);
    if (kind === 'time') return later.reload();
    await rules.reload();
    if (auto) checkPlaces().catch(() => {}); // já registra se a pessoa está dentro ou fora
    return undefined;
  };

  return (
    <>
      <div className="banner" style={{ background: '#5B3FA8' }}><div><h1>Automações</h1><p>Mensagens que o Lumus envia por você</p></div><Zap aria-hidden size={40} /></div>
      {error && <p role="alert" className="error">{error}</p>}
      <section>
        <h2>Por horário</h2>
        <p className="muted">Uma vez ou repetindo nos dias que você escolher. Sai mesmo com o Lumus fechado.</p>
        {!later.rows && !later.error && <p className="muted">Carregando…</p>}
        {later.rows && <ScheduledList rows={later.rows} reload={later.reload} nameOf={(id) => person(id)?.name || 'outra pessoa'} onOpen={(row) => setForm({ kind: 'time', row })} onError={setFail} />}
        {partner && <button className="add" data-guide="automacao-horario" onClick={() => setForm({ kind: 'time' })}><Plus aria-hidden size={18} /> Nova por horário</button>}
      </section>

      <section>
        <h2>Por lugar</h2>
        <p className="muted">Quando você chega ou sai de um lugar, o Lumus manda a sua mensagem para {partner?.name || 'a outra pessoa'}. Ele confere enquanto está aberto na tela e assim que você abre.</p>
        <label className="switch" data-guide="automacao-lugar"><span>Usar a localização deste aparelho</span><input type="checkbox" checked={auto} disabled={busy} onChange={(e) => { const on = e.target.checked; run(() => toggleAuto(on)); }} /></label>
        <small>Ligue só no celular que anda com você.</small>
        <ul className="list">{(rules.rows || []).map((r) => {
          const p = list.find((x) => x.id === r.place_id);
          return (
            <li key={r.id}><input type="checkbox" aria-label={`Automação ligada: ${r.message}`} checked={r.active} disabled={busy} onChange={(e) => { const on = e.target.checked; run(async () => { await api.update('place_rules', r.id, { active: on }); await rules.reload(); }); }} />
              <button className="row" onClick={() => setForm({ kind: 'place', row: r })}><strong>{r.event === 'arrive' ? 'Ao chegar em' : 'Ao sair de'} {p?.name || 'lugar'}</strong><small>“{r.message}” · {when(r)}</small></button></li>
          );
        })}</ul>
        {list.length > 0 && <button className="add" onClick={() => setForm({ kind: 'place' })}><Plus aria-hidden size={18} /> Nova por lugar</button>}
        {places.rows && !list.length && <p className="muted">Salve um lugar primeiro, em <Link to="/localizacao">Localização</Link>.</p>}
        {!auto && rules.rows?.some((r) => r.active) && <p className="notice">As automações por lugar estão paradas neste aparelho. Ligue a localização acima.</p>}
      </section>
      {form?.kind === 'time' && <ScheduleForm row={form.row} peer={form.row ? person(form.row.recipient_id) : partner} repeat={!form.row} onClose={() => setForm(null)} onSaved={saved} />}
      {form?.kind === 'place' && <RuleForm rule={form.row} places={list} user={user} partner={partner} onClose={() => setForm(null)} onSaved={saved} />}
    </>
  );
}
