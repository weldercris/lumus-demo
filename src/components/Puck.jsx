import { memo } from 'react';
import { Navigation as Arrow } from 'lucide-react';
import './puck.css';

const INK = '#1B1840';
const eyes = (y, dx, r = 3) => <><circle cx={32 - dx} cy={y} r={r} fill={INK} /><circle cx={32 + dx} cy={y} r={r} fill={INK} /><circle cx={33 - dx} cy={y - 1} r={r / 3} fill="#fff" /><circle cx={33 + dx} cy={y - 1} r={r / 3} fill="#fff" /></>;
const line = (d, color, width = 2) => <path d={d} fill="none" stroke={color} strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" />;

// Desenhos de 64 × 64. Carro, moto, foguete e avião são vistos de cima e apontam para o alto, que é a frente
const ART = {
  carro: <>
    <rect x="14" y="22" width="36" height="6" rx="3" fill="#A81E22" />
    <rect x="18" y="6" width="28" height="52" rx="10" fill="#E5322D" />
    <path d="M22 24q10-6 20 0l-2 8H24z" fill="#23304F" />
    <path d="M24 46h16l2 5q-10 4-20 0z" fill="#23304F" />
    <rect x="24" y="33" width="16" height="12" rx="3" fill="#F4574F" />
    <path d="M21 13q1-4 6-4v4zM43 13q-1-4-6-4v4z" fill="#FFE27A" />
  </>,
  moto: <>
    <rect x="27" y="5" width="10" height="18" rx="5" fill="#23213A" />
    <rect x="26" y="42" width="12" height="17" rx="6" fill="#23213A" />
    {line('M10 22q22-9 44 0', '#23213A', 5)}
    <path d="M32 11c8 0 10 7 10 13l-3 28q-7 5-14 0l-3-28c0-6 2-13 10-13z" fill="#FF8A1F" />
    <ellipse cx="32" cy="16.5" rx="5" ry="3" fill="#FFF3B0" />
    {line('M18 40l-5-15M46 40l5-15', '#2B44B8', 8)}
    <ellipse cx="32" cy="41" rx="18" ry="9" fill="#2B44B8" />
    <circle cx="32" cy="35" r="12" fill="#D6F25C" />
    <path d="M21.5 30q10.5-10 21 0l-2 5q-8.5-6-17 0z" fill={INK} />
  </>,
  foguete: <>
    <path d="M26 46h12q0 8-6 13-6-5-6-13z" fill="#FF9F1C" />
    <path d="M29 46h6q0 5-3 8-3-3-3-8z" fill="#FFE27A" />
    <path d="M22 30L11 42v9l12-5zM42 30l11 12v9l-12-5z" fill="#D92D3A" />
    <path d="M32 5c10 8 13 23 9 42H23C19 28 22 13 32 5z" fill="#DCE1F5" />
    <path d="M32 5c4 3.2 7 7.5 9 13H23c2-5.5 5-9.8 9-13z" fill="#D92D3A" />
    <circle cx="32" cy="28" r="6" fill="#2B44B8" /><circle cx="32" cy="28" r="3.5" fill="#8FD3FF" />
    <path d="M22.5 41h19l-.5 6H23z" fill="#A9B1D6" />
  </>,
  aviao: <>
    <path d="M32 6L9 56l23-9z" fill="#D6F25C" />
    <path d="M32 6l23 50-23-9z" fill="#A9C92E" />
    <path d="M32 6l-7 44 7-3zM32 6l7 44-7-3z" fill="#5F7A12" />
  </>,
  noel: <>
    <path d="M12 34c0 16 8 24 20 24s20-8 20-24z" fill="#E4E1F2" />
    <path d="M17 28h30v9c0 8-7 12-15 12s-15-4-15-12z" fill="#F6C7A4" />
    <path d="M13 27C14 13 24 6 35 7c9 1 14 7 17 17l-5 4z" fill="#D92D3A" />
    <path d="M38 12c6 3 9 8 10 15h4c-1-9-6-14-14-15z" fill="#A81E22" />
    <circle cx="53" cy="27" r="5.5" fill="#F7F5FF" />
    <rect x="10" y="23" width="38" height="8" rx="4" fill="#F7F5FF" />
    {eyes(36, 6.5, 2.5)}
    <circle cx="22" cy="41" r="2.5" fill="#F09A8A" /><circle cx="42" cy="41" r="2.5" fill="#F09A8A" />
    <path d="M32 43c-4-3-11-1-13 4 5 3 10 2 13-1 3 3 8 4 13 1-2-5-9-7-13-4z" fill="#fff" />
    <circle cx="32" cy="41" r="3.2" fill="#E8705F" />
    {line('M29 50q3 2.5 6 0', '#A81E22')}
  </>,
  raio: <>
    <path d="M39 5L12 36h16l-5 23 29-33H36z" fill="#FFC21A" />
    <path d="M39 5L12 36h6L35 14z" fill="#FFE88A" />
    <path d="M23 59l29-33h-6L27 47z" fill="#F08C00" />
  </>,
  disco: <>
    <path d="M18 31C18 17 24 9 32 9s14 8 14 22z" fill="#A6E4FF" />
    <ellipse cx="32" cy="25" rx="8" ry="9" fill="#5CC24A" />
    <ellipse cx="28.5" cy="24" rx="2" ry="3" fill={INK} /><ellipse cx="35.5" cy="24" rx="2" ry="3" fill={INK} />
    <path d="M22 48l-4 8M42 48l4 8" fill="none" stroke="#6A4CE2" strokeWidth="4" strokeLinecap="round" />
    <ellipse cx="32" cy="39" rx="27" ry="11" fill="#6A4CE2" />
    <ellipse cx="32" cy="34" rx="20" ry="5.5" fill="#9A84F2" />
    <circle cx="13" cy="40" r="2.8" fill="#FFE27A" /><circle cx="25" cy="44.5" r="2.8" fill="#FFE27A" /><circle cx="39" cy="44.5" r="2.8" fill="#FFE27A" /><circle cx="51" cy="40" r="2.8" fill="#FFE27A" />
  </>,
  gato: <>
    <path d="M10 8l16 9-14 16zM54 8l-16 9 14 16z" fill="#F28C28" />
    <path d="M14 14l8 5-7 8zM50 14l-8 5 7 8z" fill="#FFB9B0" />
    <ellipse cx="32" cy="36" rx="23" ry="21" fill="#F28C28" />
    {line('M32 17v8M24 18l2 6M40 18l-2 6', '#B85A0C', 3)}
    <ellipse cx="26.5" cy="44" rx="7.5" ry="6" fill="#FFE9D2" /><ellipse cx="37.5" cy="44" rx="7.5" ry="6" fill="#FFE9D2" />
    {eyes(34, 10, 4)}
    <path d="M28.5 39h7L32 43z" fill="#D9485F" />
    {line('M32 43v2q-3 3-6 1M32 45q3 3 6 1', INK, 1.6)}
    {line('M17 43l-7-1M17 47l-6 2M47 43l7-1M47 47l6 2', '#7A3A05', 1.5)}
  </>,
  cachorro: <>
    <ellipse cx="32" cy="33" rx="20" ry="24" fill="#C98A4B" />
    <path d="M32 9c-3 0-6 1-8 2 3 8 3 17 8 24 5-7 5-16 8-24-2-1-5-2-8-2z" fill="#FBEBD6" />
    <path d="M18 12C8 11 5 22 6 33c1 9 9 9 11 1 1-7 2-13 6-19zM46 12c10-1 13 10 12 21-1 9-9 9-11 1-1-7-2-13-6-19z" fill="#6E4120" />
    <ellipse cx="32" cy="44" rx="13" ry="11" fill="#FBEBD6" />
    <path d="M27.5 48h9v5.500a4.5 4.5 0 0 1-9 0z" fill="#F0627A" />
    {eyes(30, 9, 3.6)}
    <path d="M26 38q6-4 12 0-1 5-6 6-5-1-6-6z" fill={INK} />
    {line('M32 43v4q-4 4-8 1M32 47q4 4 8 1', INK, 1.8)}
  </>,
  unicornio: <>
    <path d="M32 3l6 19H26z" fill="#FFC21A" />
    {line('M29.5 14l5-2M28 19l8-3', '#D98A00', 1.8)}
    <path d="M14 13l12 6-8 11zM50 13l-12 6 8 11z" fill="#D9CDF7" />
    <path d="M32 18c-13 0-18 8-17 18 1 5 3 7 4 11 1 8 7 12 13 12s12-4 13-12c1-4 3-6 4-11 1-10-4-18-17-18z" fill="#EFE8FF" />
    <path d="M32 17c-14-3-24 7-22 20 1 6-2 8-3 11 7 1 11-3 11-9 0-9 5-14 14-22z" fill="#F0529C" />
    <path d="M32 17c14-3 24 7 22 20-1 6 2 8 3 11-7 1-11-3-11-9 0-9-5-14-14-22z" fill="#7A5CF0" />
    <path d="M32 16c-5 3-7 8-6 13 5-1 8-6 6-13z" fill="#3DBFE8" />
    <ellipse cx="32" cy="50" rx="11" ry="8" fill="#FFC9DD" />
    {eyes(37, 9.5, 3.6)}
    <circle cx="28" cy="49" r="1.5" fill="#B0507A" /><circle cx="36" cy="49" r="1.5" fill="#B0507A" />
    {line('M28 53.500q4 3 8 0', '#B0507A', 1.8)}
  </>,
  dinossauro: <>
    <path d="M27 8l-7 1 2 7-7 2 3 7-7 3 4 6-6 5 8 5 14-20z" fill="#FF9F1C" />
    <path d="M30 7h16c8 0 12 5 12 11v5c0 4-3 6-7 6H41v5c5 4 6 9 5 15v9H36v-5h-6v5H20v-9C11 49 6 45 5 37c5 4 9 4 12 0 5-6 5-12 5-20 0-6 3-10 8-10z" fill="#35A853" />
    <path d="M41 34c5 4 6 9 5 15h-9c-3-5-3-11 0-15z" fill="#BFE8A8" />
    <circle cx="38" cy="16" r="4.5" fill="#fff" /><circle cx="39" cy="16" r="2.6" fill={INK} />
    <circle cx="53" cy="15" r="1.4" fill="#17652F" />
    {line('M43 23h14', '#17652F', 2.2)}
    {line('M37 36l7 1 1 3', '#17652F', 3)}
  </>,
  coracao: <>
    <path d="M32 57C14 44 6 35 6 23 6 14 12 8 20 8c5 0 9 2 12 7 3-5 7-7 12-7 8 0 14 6 14 15 0 12-8 21-26 34z" fill="#E8264F" />
    <path d="M32 57c18-13 26-22 26-34 0-5-2-9-5-12 1 18-8 31-26 42z" fill="#B8143C" />
    <ellipse cx="18" cy="19" rx="6" ry="4" transform="rotate(-40 18 19)" fill="#FF9DB4" />
  </>,
  estrela: <>
    <path d="M32 5l8 17.5 19 2.3-14 13 3.7 18.700L32 47.2 15.3 56.5 19 37.800l-14-13 19-2.300z" fill="#FFC21A" />
    <path d="M32 5v42.200L15.3 56.5 19 37.800l-14-13 19-2.300z" fill="#FFDB66" />
    {eyes(31, 6, 2.8)}
    {line('M28 37q4 4 8 0', INK, 2)}
  </>,
  coroa: <>
    <path d="M8 18l12 11L32 10l12 19 12-11-5 34H13z" fill="#FFC21A" />
    <path d="M32 10l12 19 12-11-5 34H32z" fill="#F2A30A" />
    <circle cx="8" cy="17" r="4" fill="#E8264F" /><circle cx="32" cy="10" r="4.5" fill="#E8264F" /><circle cx="56" cy="17" r="4" fill="#E8264F" />
    <path d="M12 45h40l-1 9H13z" fill="#C97A00" />
    <path d="M32 31l5 6-5 6-5-6z" fill="#2B44B8" /><circle cx="20" cy="38" r="2.8" fill="#1E9E6A" /><circle cx="44" cy="38" r="2.8" fill="#1E9E6A" />
  </>,
  abobora: <>
    <path d="M29 18q0-7-5-10l6-3q6 4 6 13z" fill="#3E8E41" />
    <ellipse cx="17" cy="37" rx="12" ry="18" fill="#E8700F" /><ellipse cx="47" cy="37" rx="12" ry="18" fill="#E8700F" />
    <ellipse cx="32" cy="37" rx="15" ry="21" fill="#FF8F26" />
    <path d="M15 34l6-8 6 8zM37 34l6-8 6 8zM29.5 40l2.5-4 2.5 4z" fill={INK} />
    <path d="M13 42l6 2 2 3 4-2 3 4 4-3 4 3 3-4 4 2 2-3 6-2q-5 14-19 14T13 42z" fill={INK} />
  </>,
};

function Figure({ id = 'seta', size = 64 }) {
  const art = ART[id];
  return (
    <svg className="puck-fig" width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" focusable="false">
      {art ? <><g className="puck-edge">{art}</g>{art}</>
        : <><circle cx="32" cy="32" r="30" fill="#2B44B8" stroke="#fff" strokeWidth="4" />
          <g transform="rotate(-45 32 32)"><Arrow x="15" y="15" size={34} color="#fff" fill="#fff" /></g></>}
    </svg>
  );
}
export default memo(Figure);
