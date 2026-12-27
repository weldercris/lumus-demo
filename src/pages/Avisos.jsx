import { useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCheck, Trash2 } from 'lucide-react';
import { api } from '../lib/api.js';
import { clearNotices, markAllRead, noticesChanged } from '../lib/notices.js';
import { useRows } from '../components/EntityList.jsx';
import { useConfirm } from '../components/Confirm.jsx';

export default function Avisos() {
  const { rows: all, error, reload } = useRows('notifications');
  const rows = all?.filter((n) => !n.url?.startsWith('/mensagens')); // estas têm contador próprio
  const read = (n) => !n.read_at && api.update('notifications', n.id, { read_at: new Date().toISOString() }).then(() => { noticesChanged(); return reload(); }).catch(() => {});
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState('');
  const [confirm, confirmModal] = useConfirm();
  const run = async (work, fail) => {
    setBusy(true); setFailed('');
    try { await work(); await reload(); } catch { setFailed(fail); } finally { setBusy(false); }
  };
  const old = rows?.filter((n) => n.read_at).length;
  const clear = async () => {
    if (await confirm({ title: old === 1 ? 'Apagar o aviso lido?' : `Apagar os ${old} avisos lidos?`, text: 'Só os avisos somem. Eventos, contas e tarefas continuam no lugar.', action: 'Apagar' })) run(() => clearNotices(), 'Não consegui apagar os avisos. Tente de novo.');
  };
  return (
    <>
      <h1>Avisos</h1>
      {error && <p role="alert" className="error">{error}</p>}
      {failed && <p role="alert" className="error">{failed}</p>}
      {rows?.length > 0 && <div className="tabs" data-guide="avisos-acoes">
        {old < rows.length && <button type="button" className="new" disabled={busy} onClick={() => run(markAllRead, 'Não consegui marcar os avisos. Tente de novo.')}><CheckCheck aria-hidden size={18} /> Marcar todos como lidos</button>}
        {old > 0 && <button type="button" className="new" disabled={busy} onClick={clear}><Trash2 aria-hidden size={18} /> Apagar lidos ({old})</button>}
      </div>}
      {rows && !rows.length && <p className="muted">Nenhum aviso ainda.</p>}
      <ul className="list wide">
        {(rows || []).map((n) => (
          <li key={n.id} className={n.read_at ? 'read' : 'unread'}>
            <Link className="row" to={n.url || '/avisos'} onClick={() => read(n)}>
              <strong>{n.title}</strong>
              <small>{n.body} · {new Date(n.created_at).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}</small>
            </Link>
            <span className="tools"><button type="button" className="danger" disabled={busy} aria-label={`Apagar o aviso ${n.title}`} title="Apagar" onClick={() => run(() => clearNotices(n.id), 'Não consegui apagar o aviso. Tente de novo.')}><Trash2 aria-hidden size={18} /></button></span>
          </li>
        ))}
      </ul>
      {confirmModal}
    </>
  );
}
