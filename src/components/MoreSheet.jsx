import { useEffect, useRef } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { SlidersHorizontal, X } from 'lucide-react';
import Badge from './Badge.jsx';
import { ICONS } from './icons.js';
import './moresheet.css';

const Card = ({ item: { to, label, icon, photo, color, count }, onPick }) => {
  const Icon = ICONS[icon] || ICONS.areas;
  return <NavLink to={to} className="sheet-card" onClick={onPick}>{color ? <i className="area-dot" style={{ background: color }}><Icon aria-hidden size={22} /></i> : photo ? <img className="avatar" src={photo} alt="" width="36" height="36" /> : <Icon aria-hidden size={26} />}<span>{label}</span><Badge count={count} label="não lidos" /></NavLink>;
};

// Folha do botão Mais, no celular. groups: [{ title, items, wide, manage }]
export default function MoreSheet({ open, onClose, groups }) {
  const dialog = useRef(null);
  const body = useRef(null);
  const { key } = useLocation();

  // Fecha de verdade (close): o app só se atualiza sozinho sem dialog aberto
  useEffect(() => {
    const el = dialog.current;
    if (open && !el.open) { el.showModal(); body.current.scrollTop = 0; }
    if (!open && el.open) el.close();
  }, [open]);
  useEffect(() => { onClose(); }, [key, onClose]);
  // Tela virou para a largura do computador, onde o botão Mais não existe
  useEffect(() => {
    const wide = window.matchMedia('(min-width: 900px)');
    wide.addEventListener('change', onClose);
    return () => wide.removeEventListener('change', onClose);
  }, [onClose]);

  // Arrastar para baixo: pelo topo da folha, ou pelo conteúdo quando ele já está no começo.
  // Fora do React porque o preventDefault exige passive: false
  useEffect(() => {
    const el = dialog.current;
    let from = null, dragging = false, dy = 0;
    const start = (e) => {
      dragging = false; dy = 0;
      const free = !body.current.contains(e.target) || body.current.scrollTop <= 0;
      from = free && e.touches.length === 1 && e.target !== el ? { x: e.touches[0].clientX, y: e.touches[0].clientY, at: e.timeStamp } : null;
    };
    const move = (e) => {
      if (!from) return;
      dy = e.touches[0].clientY - from.y;
      if (!dragging) {
        if (dy <= 0 || Math.abs(e.touches[0].clientX - from.x) > dy || !e.cancelable) { from = null; return; }
        dragging = true;
        el.classList.add('dragging');
      }
      e.preventDefault();
      el.style.transform = `translateY(${Math.max(0, dy)}px)`;
    };
    const end = (e) => {
      if (!dragging) return;
      dragging = false;
      el.classList.remove('dragging');
      el.style.transform = '';
      if (e.type === 'touchend' && (dy > 110 || (dy > 30 && dy / (e.timeStamp - from.at) > 0.6))) onClose();
    };
    el.addEventListener('touchstart', start, { passive: true });
    el.addEventListener('touchmove', move, { passive: false });
    el.addEventListener('touchend', end);
    el.addEventListener('touchcancel', end);
    return () => { el.removeEventListener('touchstart', start); el.removeEventListener('touchmove', move); el.removeEventListener('touchend', end); el.removeEventListener('touchcancel', end); };
  }, [onClose]);

  return (
    <dialog ref={dialog} id="mais" className="sheet" aria-labelledby="mais-titulo" aria-describedby="mais-texto" onClose={onClose} onClick={(e) => e.target === e.currentTarget && onClose()}>
      <header className="sheet-head">
        <i className="sheet-handle" aria-hidden />
        <h2 id="mais-titulo">Menu</h2>
        <button type="button" aria-label="Fechar" onClick={onClose}><X aria-hidden size={24} /></button>
        <p id="mais-texto" className="muted">Tudo o que você tem no Lumus.</p>
      </header>
      <nav className="sheet-body" aria-label="Mais opções" ref={body}>
        {groups.map(({ title, items, wide, manage }) => (
          <section key={title || 'principal'} aria-label={title}>
            {title && <h3>{title}</h3>}
            <div className={wide ? 'sheet-grid wide' : 'sheet-grid'}>
              {items.map((i) => <Card key={i.to} item={i} onPick={onClose} />)}
              {manage && <Link to="/areas?gerenciar=1" className="sheet-card dashed" onClick={onClose}><SlidersHorizontal aria-hidden size={26} /><span>Gerenciar</span></Link>}
            </div>
          </section>
        ))}
      </nav>
    </dialog>
  );
}
