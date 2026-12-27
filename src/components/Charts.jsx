import { useCallback, useRef, useState } from 'react';
import { DEBT_KINDS, real, slices } from '../lib/finance.js';

const INCOME = '#257de0', DEBTS = '#f47230';
// A cor é do tipo, não da posição: um tipo que some não muda a cor dos outros
const KIND = Object.fromEntries([...DEBT_KINDS, 'Sem tipo'].map((k, i) => [k, ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', 'var(--kind-6)'][i]]));
const SERIES = [['income', 'Receitas', INCOME], ['debts', 'Dívidas', DEBTS]];
const percent = (p) => p.toLocaleString('pt-BR', { style: 'percent', minimumFractionDigits: 1, maximumFractionDigits: 1 });

// Fim do eixo em número redondo, com 4 divisões. Valores em centavos
export function scale(max) {
  const raw = Math.max(max, 100) / 100 / 4;
  const ten = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].find((n) => n * ten >= raw) * ten;
  return [0, 1, 2, 3, 4].map((n) => n * step * 100);
}
const short = (c, top) => (top >= 1000000 ? `${(c / 100000).toLocaleString('pt-BR', { maximumFractionDigits: 2 })} mil` : (c / 100).toLocaleString('pt-BR', { maximumFractionDigits: 2 }));

// ref de função: o gráfico só entra na tela quando há o que mostrar
function useWidth() {
  const ref = useRef(null);
  const [width, setWidth] = useState(0);
  const attach = useCallback((el) => { ref.current = el; const ro = new ResizeObserver(([e]) => setWidth(e.contentRect.width)); ro.observe(el); return () => { ro.disconnect(); ref.current = null; }; }, []);
  return [ref, width, attach];
}

// points: [{ label, title, income, debts }]
export function Lines({ title, note, points }) {
  const [ref, width, attach] = useWidth();
  const [at, setAt] = useState(null);
  if (!points.some((p) => p.income || p.debts)) return null;
  const H = 220, L = 56, R = 16, T = 12, B = 28;
  const ticks = scale(Math.max(...points.flatMap((p) => [p.income, p.debts])));
  const inner = Math.max(0, width - L - R);
  const x = (i) => L + (points.length === 1 ? inner / 2 : (inner * i) / (points.length - 1));
  const y = (v) => T + (H - T - B) * (1 - v / ticks[4]);
  // Só os nomes que cabem lado a lado
  const every = Math.max(1, Math.ceil(points.length / Math.max(1, Math.floor(inner / 56))));
  const pick = (e) => {
    const px = e.clientX - ref.current.getBoundingClientRect().left - L;
    setAt(Math.min(points.length - 1, Math.max(0, Math.round((px / inner) * (points.length - 1)) || 0)));
  };
  const keys = (e) => {
    if (!['ArrowLeft', 'ArrowRight', 'Escape'].includes(e.key)) return;
    e.preventDefault();
    setAt((i) => (e.key === 'Escape' ? null : i === null ? 0 : Math.min(points.length - 1, Math.max(0, i + (e.key === 'ArrowRight' ? 1 : -1)))));
  };
  const p = at === null ? null : points[at];
  return (
    <section className="panel"><h2>{title}</h2>
      {note && <small>{note}</small>}
      <ul className="chart-key">{SERIES.map(([k, name, color]) => <li key={k}><i style={{ background: color }} />{name}</li>)}</ul>
      <div className="chart" ref={attach} tabIndex={0} role="group" aria-label={`${title}. Use as setas para ver os valores.`} onPointerMove={pick} onPointerDown={pick} onPointerLeave={() => setAt(null)} onKeyDown={keys} onBlur={() => setAt(null)}>
        <svg height={H} aria-hidden>
          {width > 0 && <>
            {ticks.map((t) => <g key={t}><line x1={L} x2={width - R} y1={y(t)} y2={y(t)} stroke="var(--line)" /><text x={L - 8} y={y(t) + 4} textAnchor="end">{short(t, ticks[4])}</text></g>)}
            {points.map((o, i) => (i % every === 0 ? <text key={i} x={x(i)} y={H - 6} textAnchor={points.length > 1 && i === points.length - 1 ? 'end' : 'middle'} dx={points.length > 1 && i === points.length - 1 ? R : 0}>{o.label}</text> : null))}
            {p && <line x1={x(at)} x2={x(at)} y1={T} y2={H - B} stroke="var(--muted)" />}
            {SERIES.map(([k, , color]) => <g key={k}>
              <polyline points={points.map((o, i) => `${x(i)},${y(o[k])}`).join(' ')} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
              {points.map((o, i) => ((points.length <= 13 || i === at) && <circle key={i} cx={x(i)} cy={y(o[k])} r={i === at ? 6 : 4} fill={color} stroke="var(--card)" strokeWidth="2" />))}
            </g>)}
          </>}
        </svg>
        {p && <div className="chart-tip" role="status" style={x(at) > width / 2 ? { right: width - x(at) + 12 } : { left: x(at) + 12 }}>
          <strong>{p.title || p.label}</strong>
          {SERIES.map(([k, name, color]) => <span key={k}><i style={{ background: color }} />{name}: {real(p[k])}</span>)}
          <span>{p.income >= p.debts ? 'Sobra' : 'Falta'}: {real(Math.abs(p.income - p.debts))}</span>
        </div>}
      </div>
    </section>
  );
}

const point = (a, r) => `${(80 + r * Math.sin(a)).toFixed(3)} ${(80 - r * Math.cos(a)).toFixed(3)}`;
// by: 'open' (falta pagar) ou 'total'. A cor vem do grupo (categoria) ou do nome do tipo
export const Pie = ({ title, kinds, by }) => slices(kinds, by).length > 0 && <section className="panel"><h2>{title}</h2><PieChart kinds={kinds} by={by} /></section>;
export function PieChart({ kinds, by }) {
  const [on, setOn] = useState('');
  const list = slices(kinds, by).map((s) => ({ ...s, color: s.color || KIND[s.label] }));
  let from = 0;
  const parts = list.map((s) => { const a = from * 2 * Math.PI; from += s.part; return { ...s, a, b: from * 2 * Math.PI }; });
  const over = (label) => ({ onPointerEnter: () => setOn(label), onPointerLeave: () => setOn('') });
  return (
      <div className="pie">
        <svg viewBox="0 0 160 160" aria-hidden>
          {parts.map((s) => (s.part > 0.9999
            ? <circle key={s.label} cx="80" cy="80" r="78" fill={s.color} />
            : <path key={s.label} className={on && on !== s.label ? 'dim' : undefined} fill={s.color} d={`M80 80L${point(s.a, 78)}A78 78 0 ${s.b - s.a > Math.PI ? 1 : 0} 1 ${point(s.b, 78)}Z`} {...over(s.label)} />))}
        </svg>
        <ul className="chart-key">{parts.map((s) => <li key={s.label} className={on === s.label ? 'on' : undefined} {...over(s.label)}><i style={{ background: s.color }} /><span>{s.label}</span><strong>{real(s.value)}<small>{percent(s.part)}</small></strong></li>)}</ul>
      </div>
  );
}
