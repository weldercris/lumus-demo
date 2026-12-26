import { useEffect, useState } from 'react';
import { Clock } from 'lucide-react';
import { api } from '../lib/api.js';
import { whenText } from '../lib/schedule.js';
import { useRows } from './EntityList.jsx';

// As minhas agendadas. Confere de tempos em tempos, porque o banco tira da lista a que já saiu
export function useScheduled() {
  const list = useRows('scheduled_messages', ['send_at', true]);
  const { reload } = list;
  useEffect(() => { const t = setInterval(() => { if (!document.hidden) reload(); }, 20000); return () => clearInterval(t); }, [reload]);
  return list;
}

export default function ScheduledList({ rows, reload, nameOf, onOpen, onError }) {
  const [busy, setBusy] = useState(false);
  const toggle = async (r, active) => {
    setBusy(true); onError('');
    try { await api.update('scheduled_messages', r.id, { active }); await reload(); } catch (e) { onError(e.message); }
    setBusy(false);
  };
  return (
    <ul className="list">{rows.map((r) => (
      <li key={r.id}>{r.days ? <input type="checkbox" aria-label={`Ligada: ${r.body.slice(0, 60)}`} checked={r.active} disabled={busy} onChange={(e) => toggle(r, e.target.checked)} /> : <Clock aria-hidden size={20} />}
        <button type="button" className="row" onClick={() => onOpen(r)}><strong>{whenText(r)}{!r.active && ' · pausada'}</strong><small>{nameOf && `Para ${nameOf(r.recipient_id)}: `}“{r.body.length > 90 ? `${r.body.slice(0, 90)}…` : r.body}”</small></button></li>))}</ul>
  );
}
