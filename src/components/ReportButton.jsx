import { useEffect, useRef, useState } from 'react';
import { MessageSquareWarning, X } from 'lucide-react';
import { KINDS, createReport, kindOf, noteReport, removeReport, sendReports, waits } from '../lib/reports.js';
import { useSession } from '../session.js';
import './reports.css';

const CLOSE = 6000; // depois de marcar, fecha sozinho: quem dirige não precisa tocar de novo

// Painel da escolha. É um dialog, então aparece por cima até com a rota em tela cheia. O React leva o close para o dialog de fora:
// sem parar ali, fechar o painel fecharia a rota. at é o ponto de quando a pessoa tocou no botão
function Panel({ at, onClose, onSaved }) {
  const { user } = useSession();
  const ref = useRef(null);
  const [row, setRow] = useState(null);
  const [sent, setSent] = useState(''); // '', 'ok', 'depois' ou o motivo da recusa
  const [note, setNote] = useState(null); // null: não está escrevendo
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; ref.current.showModal(); return () => { alive.current = false; }; }, []);
  const refused = sent && sent !== 'ok' && sent !== 'depois';
  useEffect(() => {
    if (!row || note !== null || refused || error) return undefined;
    const timer = setTimeout(() => ref.current?.close(), CLOSE);
    return () => clearTimeout(timer);
  }, [row, note, refused, error]);
  const mark = async (kind) => {
    const made = createReport(user.id, kind, at);
    setRow(made); onSaved?.();
    if (!navigator.onLine) setSent('depois');
    const why = await sendReports(user.id);
    if (alive.current) setSent(why || (waits(user.id, made.id) ? 'depois' : 'ok'));
  };
  const run = async (fn) => { setBusy(true); setError(''); try { await fn(); onSaved?.(); ref.current?.close(); } catch (e) { setError(e.message); setBusy(false); } };
  const kind = row && kindOf(row.kind); const Icon = kind?.icon;
  const weak = at.accuracy > 50 || Date.now() - (at.time || Date.now()) > 15000;
  return (
    <dialog ref={ref} className="report" onClose={(e) => { e.stopPropagation(); onClose(); }} aria-label="Avisar um problema no caminho">
      {!row ? <>
        <header><h2>O que tem aqui?</h2><button type="button" className="shut" aria-label="Fechar" onClick={() => ref.current.close()}><X aria-hidden size={24} /></button></header>
        {weak && <p>O sinal do GPS está fraco: a marca pode ficar um pouco longe do lugar.</p>}
        <div className="report-kinds">{KINDS.map(({ id, name, icon: K, color }) => <button key={id} type="button" onClick={() => mark(id)}><span className="report-dot" style={{ background: color }}><K aria-hidden size={26} /></span>{name}</button>)}</div>
      </> : note === null ? <>
        <div className="report-done" role="status"><span className="report-dot" style={{ background: kind.color }}><Icon aria-hidden size={26} /></span>
          <p><strong>{refused ? 'Não foi marcado' : `${kind.name}: marcado`}</strong><span>{refused ? sent : sent === 'depois' ? 'Sem internet: ficou guardado e vai sozinho quando a conexão voltar.' : `Você será avisado ao passar por aqui${kind.hours ? `. Some em ${kind.hours} horas` : ' de novo'}.`}</span></p></div>
        {error && <p role="alert" className="error">{error}</p>}
        <div className="report-actions">
          {!refused && <><button type="button" disabled={busy} onClick={() => run(() => removeReport(user.id, row.id))}>Desfazer</button><button type="button" disabled={busy} onClick={() => setNote('')}>Escrever observação</button></>}
          <button type="button" className="main" onClick={() => ref.current.close()}>Pronto</button>
        </div>
      </> : <form onSubmit={(e) => { e.preventDefault(); run(() => noteReport(user.id, row.id, note)); }}>
        <label><span>Observação sobre {kind.name.toLowerCase()}</span><textarea rows="3" maxLength={200} autoFocus value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ex.: na faixa da direita" /></label>
        {error && <p role="alert" className="error">{error}</p>}
        <div className="report-actions"><button type="button" onClick={() => ref.current.close()}>Deixar sem</button><button className="main" disabled={busy}>Salvar</button></div>
      </form>}
    </dialog>
  );
}

// Botão redondo, dentro de .nav-tools. pos: a última leitura do GPS, { lat, lng, accuracy, time }
export default function ReportButton({ pos, onSaved }) {
  const [at, setAt] = useState(null);
  return (
    <>
      <button type="button" data-guide="marcar-problema" aria-label="Avisar um problema aqui" title="Avisar um problema aqui" disabled={!pos} onClick={() => setAt(pos)}><MessageSquareWarning aria-hidden size={24} /></button>
      {at && <Panel at={at} onClose={() => setAt(null)} onSaved={onSaved} />}
    </>
  );
}
