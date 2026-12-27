import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ICONS } from './icons.js';

const at = (day) => new Date(`${day}T12:00:00`);
const date = (day, more) => at(day).toLocaleDateString('pt-BR', { ...more, day: 'numeric', month: 'short' }).replaceAll('.', '');

// Um cartão por dia, que desliza para o lado. days: [{ day, list: [{ key, to, title, info, color }] }]
export function DayCards({ days, now }) {
  const [current, setCurrent] = useState(0);
  const box = useRef(null);
  const onScroll = () => {
    const el = box.current;
    const end = el.scrollLeft + el.clientWidth >= el.scrollWidth - 4;
    setCurrent(end ? days.length - 1 : Math.round(el.scrollLeft / (el.firstChild.offsetWidth + 12)));
  };
  return (
    <div className="days" data-guide="dias">
      <div className="days-row" ref={box} onScroll={onScroll} tabIndex={0} role="group" aria-label="Seus próximos dias">
        {days.map(({ day, list }) => (
          <article key={day} className="day-card">
            <div className="day-info">
              <h2><Link to={`/agenda?dia=${day}`}>{day === now ? `Hoje, ${date(day)}` : date(day, { weekday: 'short' })}</Link></h2>
              {!list.length && <p>Nada marcado. Aproveite o dia!</p>}
              <ul>{list.slice(0, 3).map((i) => <li key={i.key} style={{ '--area': i.color }}><Link to={i.to}><strong>{i.title}</strong><span>{i.info}</span></Link></li>)}</ul>
              {list.length > 3 && <p>e mais {list.length - 3}</p>}
            </div>
            <div className="day-sheet" aria-hidden><i>{at(day).toLocaleDateString('pt-BR', { month: 'short' }).replace('.', '')}</i><b>{Number(day.slice(8))}</b></div>
          </article>
        ))}
      </div>
      {days.length > 1 && <div className="days-dots" aria-hidden>{days.map((d, i) => <i key={d.day} className={i === current ? 'on' : ''} />)}</div>}
    </div>
  );
}

export function Tile({ to, label, info, icon, color, alert, className = '' }) {
  const Icon = ICONS[icon] || ICONS.areas;
  return (
    <Link to={to} className={`tile ${className}`} style={{ '--area': color }}>
      <strong>{label}</strong><small className={alert ? 'alert' : undefined}>{info}</small>
      <span className="tile-icon"><Icon aria-hidden size={24} /></span>
    </Link>
  );
}
