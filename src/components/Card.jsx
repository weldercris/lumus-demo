import { Link } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import { areaHref } from '../lib/areas.js';
import { ICONS } from './icons.js';

export function Card({ title, icon, color, to, empty, children }) {
  const Icon = ICONS[icon] || ICONS.areas;
  return (
    <section className="panel dash-card" style={{ '--area': color }}>
      <Link to={to} className="dash-title"><Icon aria-hidden size={20} /><h2>{title}</h2><ChevronRight aria-hidden size={18} /></Link>
      {empty ? <p className="muted">{empty}</p> : children}
    </section>
  );
}

// Barra com nome e valor sempre escritos: a cor nunca é a única informação
export function Bar({ label, value, percent, color }) {
  return (
    <div className="bar" style={color ? { '--area': color } : undefined}>
      <span>{label}</span><strong>{value}</strong>
      <div aria-hidden><i style={{ width: `${Math.min(100, Math.max(0, percent))}%` }} /></div>
    </div>
  );
}

export const areaPath = (area, tab) => `${areaHref(area)}?aba=${tab}`;
export const more = (n) => n > 0 && <small>e mais {n}</small>;
