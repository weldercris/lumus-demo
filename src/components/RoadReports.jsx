import { useEffect, useRef, useState } from 'react';
import { Check, Pencil, RotateCcw, Trash2 } from 'lucide-react';
import { kindOf, noteReport, removeReport, resolveReport, useReports } from '../lib/reports.js';
import { useSession } from '../session.js';
import { useConfirm } from './Confirm.jsx';
import Map from './Map.jsx';
import './reports.css';

const FEW = 8;
const hour = (d) => d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
function when(iso) {
  const d = new Date(iso); const day = new Date(); const same = (x) => x.toDateString() === d.toDateString();
  if (same(day)) return `hoje, ${hour(d)}`;
  day.setDate(day.getDate() + (d > day ? 1 : -1));
  if (same(day)) return `${d > new Date() ? 'amanhã' : 'ontem'}, ${hour(d)}`;
  return `${d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })}, ${hour(d)}`;
}

// O ponto no mapa e a observação
function ReportForm({ report, onClose }) {
  const { user } = useSession();
  const ref = useRef(null);
  const [note, setNote] = useState(report.note || '');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { ref.current.showModal(); }, []);
  const { name, color } = kindOf(report.kind);
  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setError('');
    try { await noteReport(user.id, report.id, note); onClose(); } catch (x) { setError(x.code === 'PGRST116' ? 'Este aviso já foi apagado.' : x.message); setBusy(false); }
  };
  return (
    <dialog ref={ref} className="report-form" onClose={onClose} aria-label={name}>
      <form onSubmit={submit}>
        <h2>{name}</h2>
        <Map label={`Onde fica: ${name}`} color={color} markers={[{ id: report.id, lat: report.lat, lng: report.lng, label: name }]} />
        <label><span>Observação</span><textarea rows="2" maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ex.: na faixa da direita" /></label>
        {error && <p role="alert" className="error">{error}</p>}
        <div className="actions"><button type="button" className="btn ghost" onClick={onClose}>Fechar</button><button className="btn" disabled={busy}>Salvar</button></div>
      </form>
    </dialog>
  );
}

// Em Localização: o que a dupla marcou nas rotas
export default function RoadReports() {
  const { user, people, partner } = useSession();
  const { reports, loaded, error } = useReports(user.id);
  const [all, setAll] = useState(false);
  const [open, setOpen] = useState(null);
  const [fail, setFail] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirm, confirmModal] = useConfirm();
  const live = reports.filter((r) => !r.resolved_at); const fixed = reports.filter((r) => r.resolved_at);
  const who = (r) => (r.owner_id === user.id ? 'Você' : people.find((p) => p.id === r.owner_id)?.name || 'Outra pessoa');
  const run = async (fn) => { setBusy(true); setFail(''); try { await fn(); } catch (e) { setFail(e.code === 'PGRST116' ? 'Este aviso já foi apagado.' : e.message); } setBusy(false); };
  const remove = async (r) => { if (await confirm({ title: 'Apagar este aviso?', text: partner ? 'Ele some para os dois.' : 'Não dá para desfazer.', action: 'Apagar' })) run(() => removeReport(user.id, r.id)); };
  const line = (r) => {
    const { name, icon: Icon, color } = kindOf(r.kind); const label = r.note ? `${name}, ${r.note}` : name;
    const state = r.pending ? 'ainda não enviado' : r.resolved_at ? `resolvido ${when(r.resolved_at)}` : r.expires_at ? `some ${when(r.expires_at)}` : '';
    return (
      <li key={r.id}><span className="report-dot small" style={{ background: color }}><Icon aria-hidden size={20} /></span>
        <button type="button" className="row" aria-label={`Ver no mapa: ${label}`} onClick={() => setOpen(r)}><strong>{name}</strong>{r.note && <span>{r.note}</span>}<small>{who(r)}, {when(r.seen_at)}{state && ` · ${state}`}</small></button>
        <span className="tools">
          {!r.pending && <button type="button" disabled={busy} title={r.resolved_at ? 'Voltou' : 'Resolvido'} aria-label={r.resolved_at ? `Voltou a acontecer: ${label}` : `Marcar como resolvido: ${label}`} onClick={() => run(() => resolveReport(user.id, r.id, !r.resolved_at))}>{r.resolved_at ? <RotateCcw aria-hidden size={18} /> : <Check aria-hidden size={20} />}</button>}
          {!r.resolved_at && <button type="button" title="Editar a observação" aria-label={`Editar a observação: ${label}`} onClick={() => setOpen(r)}><Pencil aria-hidden size={18} /></button>}
          <button type="button" className="danger" disabled={busy} title="Apagar" aria-label={`Apagar: ${label}`} onClick={() => remove(r)}><Trash2 aria-hidden size={18} /></button>
        </span></li>
    );
  };
  return (
    <section data-guide="avisos-caminho">
      <h2>Avisos do caminho</h2>
      <p className="muted">Na rota, toque no botão de aviso para marcar buraco, obra ou perigo onde você está. {partner ? `Você e ${partner.name} são avisados` : 'O Lumus avisa'} ao passar por ali. Só o ponto e a hora ficam guardados.</p>
      {(fail || error) && <p role="alert" className="error">{fail || error}</p>}
      {!loaded && !reports.length && <p className="muted">Carregando…</p>}
      {loaded && !error && !live.length && <p>Nenhum aviso marcado.</p>}
      {live.length > 0 && <ul className="list">{(all ? live : live.slice(0, FEW)).map(line)}</ul>}
      {live.length > FEW && <button type="button" className="link" onClick={() => setAll(!all)}>{all ? 'Mostrar menos' : `Mostrar todos (${live.length})`}</button>}
      {fixed.length > 0 && <details className="report-fixed"><summary>Resolvidos ({fixed.length})</summary><ul className="list">{fixed.map(line)}</ul><small>Somem 30 dias depois de resolvidos.</small></details>}
      {open && <ReportForm report={open} onClose={() => setOpen(null)} />}
      {confirmModal}
    </section>
  );
}
