import { useEffect, useRef, useState } from 'react';

function ConfirmDialog({ title, text, action, onAnswer }) {
  const ref = useRef(null);
  useEffect(() => { ref.current.showModal(); }, []);
  // Esc também fecha: conta como cancelar
  return (
    <dialog ref={ref} className="confirm" onClose={() => onAnswer(false)} aria-label={title}>
      <h2>{title}</h2>
      {text && <p>{text}</p>}
      <div className="actions">
        <button type="button" className="btn ghost" autoFocus onClick={() => onAnswer(false)}>Cancelar</button>
        <button type="button" className="btn risk" onClick={() => onAnswer(true)}>{action}</button>
      </div>
    </dialog>
  );
}

// const [confirm, confirmModal] = useConfirm(); if (await confirm({ title, text, action })) ...
export function useConfirm() {
  const [ask, setAsk] = useState(null);
  const confirm = (options) => new Promise((resolve) => { setAsk({ ...options, onAnswer: (yes) => { setAsk(null); resolve(yes); } }); });
  return [confirm, ask && <ConfirmDialog {...ask} />];
}
