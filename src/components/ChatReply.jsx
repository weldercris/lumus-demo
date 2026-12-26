import { useRef } from 'react';
import { Reply, X } from 'lucide-react';

const PULL = 56; // quanto deslizar para responder

// Uma mensagem com o botão de responder ao lado. No celular, deslizar para a direita faz o mesmo
export function ReplyRow({ id, mine, lit, label, onReply, children }) {
  const from = useRef(null);
  const slide = (row, x) => { row.style.transition = x ? 'none' : ''; row.style.transform = x ? `translateX(${x}px)` : ''; };
  const swipe = onReply && {
    onTouchStart: (e) => { const p = e.touches[0]; from.current = e.touches.length === 1 && !e.target.closest('input') ? { x: p.clientX, y: p.clientY, dx: 0 } : null; },
    onTouchMove: (e) => {
      const s = from.current;
      if (!s) return;
      const dx = e.touches[0].clientX - s.x;
      // Subir ou descer a conversa não é responder
      if (!s.dx && Math.abs(e.touches[0].clientY - s.y) > Math.max(10, Math.abs(dx))) { from.current = null; return; }
      s.dx = dx > 10 ? Math.min(dx, PULL + 16) : 0;
      slide(e.currentTarget, s.dx);
    },
    onTouchEnd: (e) => { const s = from.current; from.current = null; slide(e.currentTarget, 0); if (s?.dx >= PULL) onReply(); },
    onTouchCancel: (e) => { from.current = null; slide(e.currentTarget, 0); },
  };
  return (
    <div id={`m-${id}`} tabIndex={-1} className={`chat-row${mine ? ' mine' : ''}${lit ? ' lit' : ''}`} {...swipe}>
      {children}
      {onReply && <button type="button" className="chat-reply" aria-label={`Responder: ${label}`} title="Responder" onClick={onReply}><Reply aria-hidden size={20} /></button>}
    </div>
  );
}

// O trecho da mensagem respondida. Sem onOpen (na seleção), é só texto
export function Quote({ name, text, onOpen }) {
  const Tag = onOpen ? 'button' : 'span';
  return <Tag {...(onOpen && { type: 'button', onClick: onOpen, title: 'Ver a mensagem' })} className="chat-quote"><strong>{name}</strong><span>{text}</span></Tag>;
}

export function ReplyBar({ name, text, onCancel }) {
  return (
    <div className="chat-replying" role="status">
      <Reply aria-hidden size={20} />
      <div className="chat-quote"><strong>Respondendo a {name}</strong><span>{text}</span></div>
      <button type="button" className="btn ghost" aria-label="Cancelar resposta" title="Cancelar resposta" onClick={onCancel}><X aria-hidden size={20} /></button>
    </div>
  );
}
