import { useState } from 'react';
import { ICON_GROUPS, findIcons } from './areaIcons.js';

const LIMIT = 24; // cabe no modal sem rolagem

// Um grupo de cada vez, ou o que a busca achar
export default function IconPicker({ value, color, onChange, placeholder }) {
  const [group, setGroup] = useState(() => Math.max(0, ICON_GROUPS.findIndex(([, list]) => list.some(([key]) => key === value))));
  const [search, setSearch] = useState('');
  const found = search.trim() ? findIcons(search).flatMap(([, list]) => list) : ICON_GROUPS[group][1];
  return (
    <>
      <div className="times">
        <select aria-label="Grupo de ícones" value={group} onChange={(e) => { setGroup(Number(e.target.value)); setSearch(''); }}>{ICON_GROUPS.map(([name], i) => <option key={name} value={i}>{name}</option>)}</select>
        <input type="search" aria-label="Buscar ícone" placeholder={placeholder} value={search} onChange={(e) => setSearch(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && e.preventDefault()} />
      </div>
      <div className="picks icon-list">
        {found.slice(0, LIMIT).map(([key, label, Icon]) => <button key={key} type="button" className="pick" style={color && value === key ? { background: color, color: '#fff' } : undefined} aria-label={label} title={label} aria-pressed={value === key} onClick={() => onChange(key)}><Icon aria-hidden size={22} /></button>)}
      </div>
      {!found.length && <p className="muted">Nenhum ícone com esse nome.</p>}
      {found.length > LIMIT && <small>Mostrando {LIMIT} de {found.length}. Escreva mais para achar.</small>}
    </>
  );
}
