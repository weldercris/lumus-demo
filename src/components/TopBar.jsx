import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { ChevronDown } from 'lucide-react';
import { BRAND } from '../lib/brand.js';
import Badge from './Badge.jsx';
import { ICONS } from './icons.js';
import Version from './Version.jsx';
import './topbar.css';

// Barra do topo no computador. No celular valem o cabeçalho, os ícones de baixo e a folha Mais (Layout)
const Item = ({ to, label, icon, photo, color, first, iconOnly, off, count, unit }) => {
  const Icon = ICONS[icon] || ICONS.areas;
  return <NavLink to={to} end={to === '/'} className={({ isActive }) => `${isActive ? 'active' : ''} ${off ? 'off' : ''} ${first ? 'first-area' : ''}`} aria-label={iconOnly ? `${label}${count > 0 ? `, ${count} ${unit}` : ''}` : undefined} title={iconOnly ? label : undefined}>{color ? <i className="area-dot" style={{ background: color }}><Icon aria-hidden size={16} /></i> : photo ? <img className="avatar" src={photo} alt="" width="30" height="30" /> : <Icon aria-hidden size={20} />}{!iconOnly && <span>{label}</span>}<Badge count={count} label={unit} /></NavLink>;
};
export default function TopBar({ areas, unread, notices, guest, admin, photo }) {
  const { pathname } = useLocation();
  const nav = useRef(null);
  const more = useRef(null);
  const [fit, setFit] = useState(Infinity);
  const [open, setOpen] = useState(false);
  const items = guest ? [['/mensagens', 'Mensagens', 'mensagens'], ['/tour', 'Tour', 'tour']] : [['/', 'Hoje', 'hoje'], ['/agenda', 'Agenda', 'agenda'], ['/mensagens', 'Mensagens', 'mensagens'], ['/localizacao', 'Localização', 'localizacao'], ...areas];
  const names = items.map((i) => i[1]).join('|');

  // Uma linha só: o que quebraria para baixo vai para o menu Mais
  useLayoutEffect(() => {
    const measure = () => {
      const links = [...nav.current.children];
      const cut = links.findIndex((l) => l.offsetTop > links[0].offsetTop);
      setFit(cut < 0 ? Infinity : cut);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(nav.current);
    document.fonts?.ready.then(() => nav.current && measure());
    return () => ro.disconnect();
  }, [names, pathname, unread]);

  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => {
      if (e.key === 'Escape') more.current?.querySelector('button').focus();
      else if (e.type !== 'pointerdown' || more.current?.contains(e.target)) return;
      setOpen(false);
    };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', close);
    return () => { document.removeEventListener('pointerdown', close); document.removeEventListener('keydown', close); };
  }, [open]);

  const rest = items.slice(fit);
  const countOf = (to) => (to === '/mensagens' ? unread : 0);
  const inRest = rest.some(([to]) => pathname === to || pathname.startsWith(`${to}/`));
  return (
    <header className="topbar">
      <div className="topbar-main">
        <Link to="/" className="brand"><ICONS.marca aria-hidden size={28} /> {BRAND}</Link>
        <nav className="topbar-links" aria-label="Principal" data-guide="menu" ref={nav}>{items.map(([to, label, icon, color], i) => <Item key={to} to={to} label={label} icon={icon} color={color} first={to === areas[0]?.[0]} off={i >= fit} count={countOf(to)} />)}</nav>
        {rest.length > 0 && <div className="topbar-more" ref={more}>
          <button type="button" className={inRest ? 'active' : ''} aria-expanded={open} onClick={() => setOpen(!open)}>Mais <Badge count={rest.reduce((n, [to]) => n + countOf(to), 0)} /><ChevronDown aria-hidden size={18} /></button>
          {open && <nav aria-label="Mais áreas">{rest.map(([to, label, icon, color]) => <Item key={to} to={to} label={label} icon={icon} color={color} first={to === areas[0]?.[0] && to !== rest[0][0]} count={countOf(to)} />)}</nav>}
        </div>}
        <nav className="topbar-account" aria-label="Conta">{!guest && <><Item to="/areas" label="Gerenciar áreas" icon="areas" iconOnly /><Item to="/relogio" label="Relógio" icon="relogio" iconOnly /><Item to="/automacoes" label="Automações" icon="automacoes" iconOnly /><Item to="/avisos" label="Avisos" icon="avisos" iconOnly count={notices} unit="não lidos" />{admin && <Item to="/usuarios" label="Usuários" icon="usuarios" iconOnly />}</>}<Version guest={guest} /><Item to="/ajustes" label="Ajustes e acessos" icon="ajustes" photo={photo} iconOnly /></nav>
      </div>
    </header>
  );
}
