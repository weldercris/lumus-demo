import { appTheme, mapTheme, setAppTheme, setMapTheme, useTheme } from '../lib/theme.js';

export const THEMES = { claro: 'Claro', escuro: 'Escuro', aparelho: 'Igual ao aparelho' };
const MAPS = { app: 'Igual ao Lumus', claro: 'Claro', escuro: 'Escuro' };
const options = (list) => Object.entries(list).map(([k, l]) => <option key={k} value={k}>{l}</option>);

export default function Appearance() {
  const app = useTheme(appTheme);
  const map = useTheme(mapTheme);
  return (
    <>
      <label><span>Tema do Lumus</span><select value={app} onChange={(e) => setAppTheme(e.target.value)}>{options(THEMES)}</select></label>
      <label><span>Tema do mapa</span><select value={map} onChange={(e) => setMapTheme(e.target.value)}>{options(MAPS)}</select></label>
      <p className="muted">Vale só neste aparelho.</p>
    </>
  );
}
