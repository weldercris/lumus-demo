import { useEffect, useRef, useState } from 'react';
import { Plus } from 'lucide-react';
import { AIS } from '../lib/ai.js';

function Connect({ ai, onClose }) {
  const ref = useRef(null);
  const [copied, setCopied] = useState('');
  useEffect(() => { ref.current.showModal(); }, []);
  const copy = async () => { try { await navigator.clipboard.writeText(ai.copy); setCopied('Copiado.'); } catch { setCopied('Não consegui copiar. Selecione o texto e copie.'); } };
  return (
    <dialog ref={ref} className="confirm" onClose={onClose} aria-label={`Conectar o ${ai.name}`}>
      <h2>Conectar o {ai.name}</h2>
      <ol className="ai-steps">{ai.steps.map((s) => <li key={s}>{s}</li>)}</ol>
      <p className="code">{ai.copy}</p>
      <p role="status" className="muted">{copied}</p>
      {ai.note && <p className="muted">{ai.note}</p>}
      <div className="actions">
        <button type="button" className="btn ghost" onClick={onClose}>Fechar</button>
        <button type="button" className="btn ghost" onClick={copy}>{ai.copyLabel}</button>
        <a className="btn" href={ai.setup} target="_blank" rel="noreferrer">{ai.setupLabel}</a>
      </div>
    </dialog>
  );
}

// Conecta mais uma conta do Claude ou do Muse, com o passo a passo
export default function AiLinks() {
  const [connecting, setConnecting] = useState(null);
  return (
    <div className="ai-connect" data-guide="ia-conectar">
      {AIS.map((ai) => <button key={ai.id} type="button" className="btn ghost" onClick={() => setConnecting(ai)}><Plus aria-hidden size={18} /> Conectar {ai.name}</button>)}
      {connecting && <Connect ai={connecting} onClose={() => setConnecting(null)} />}
    </div>
  );
}
