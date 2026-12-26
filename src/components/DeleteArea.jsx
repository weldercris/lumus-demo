import { useEffect, useRef, useState } from 'react';
import { Download } from 'lucide-react';
import { api } from '../lib/api.js';
import { downloadBackup } from '../lib/areas.js';
import { useSession } from '../session.js';

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

// Mostra o que será apagado e oferece o backup antes
export default function DeleteArea({ area, onClose, onHide, onDeleted }) {
  const { user, partner } = useSession();
  const [data, setData] = useState(null);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    ref.current.showModal();
    api.rpc('export_area', { p_area: area.id }).then(setData).catch((e) => setError(e.message));
  }, [area.id]);

  const run = async (fn) => { setBusy(true); setError(''); try { await fn(); } catch (e) { setError(e.message); } setBusy(false); };
  const remove = () => run(async () => {
    await api.rpc('delete_area', { p_area: area.id, p_records: data.records });
    // Os anexos só saem depois dos registros; se falhar, sobra um arquivo sem uso que só o dono abre
    const mine = (data.tables.exams || []).map((r) => r.file_path).filter((p) => p?.startsWith(`${user.id}/`));
    if (mine.length) await api.removeFiles(mine).catch(() => {});
    await onDeleted();
  });
  const full = data && (data.records > 0 || data.topics.length > 0);

  return (
    <dialog ref={ref} className="confirm" onClose={onClose} aria-label={`Apagar a área ${area.name}`}>
      <h2>Apagar a área “{area.name}”?</h2>
      {!data && !error && <p className="muted">Conferindo o que há na área…</p>}
      {full && (
        <>
          <p>Ela tem <strong>{plural(data.records, 'registro', 'registros')}</strong>{data.topics.length > 0 && <> e <strong>{plural(data.topics.length, 'tópico', 'tópicos')}</strong></>}. Tudo será apagado{area.visibility === 'couple' && partner ? `, para você e para ${partner.name}` : ''}, e não dá para desfazer.</p>
          <button type="button" className="btn ghost" disabled={busy} onClick={() => run(async () => { await downloadBackup(data, user, api); setSaved(true); })}><Download aria-hidden size={20} /> Baixar backup (JSON)</button>
          {saved && <p role="status" className="notice">Backup baixado. Confira o arquivo antes de apagar.</p>}
          <p className="muted">O arquivo guarda tudo o que você vê nesta área. Quem abrir o arquivo lê o conteúdo, então guarde em lugar seguro.</p>
        </>
      )}
      {data && !full && <p>Ela está vazia{area.visibility === 'couple' && partner ? ` e sai também da tela de ${partner.name}` : ''}.</p>}
      {error && <p role="alert" className="error">{error}</p>}
      <div className="actions">
        <button type="button" className="btn ghost" autoFocus onClick={onClose}>Cancelar</button>
        {!area.hidden && <button type="button" className="btn ghost" disabled={busy} onClick={() => run(onHide)}>Só tirar do meu menu</button>}
        <button type="button" className="btn risk" disabled={busy || !data} onClick={remove}>{full && !saved ? 'Apagar sem backup' : 'Apagar'}</button>
      </div>
    </dialog>
  );
}
