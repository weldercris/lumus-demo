// Radares fixos do caminho: lista própria em public/radares.json, tirada do OpenStreetMap por scripts/semaforos.mjs
import { cellOf, hitsOn } from './signals.js';

const REACH = 20; // metros: muitos estão marcados no poste, ao lado da rua
const SAME = 60; // um por faixa conta como um só
const SOUND = 'lumus-rota-som';

let list = null; // [[id, lng, lat, limite ou 0, sentido ou -1]], enquanto o app está aberto
// true quando a lista acabou de chegar; se falhar, fica para a próxima chamada
export async function loadRadars() {
  if (list) return false;
  try {
    const r = await fetch('/radares.json', { signal: AbortSignal.timeout(25000) });
    if (!r.ok) return false;
    list = (await r.json()).radares.map(([id, lng, lat, ...rest]) => [id, lng / 1e5, lat / 1e5, ...rest]);
    return true;
  } catch { return false; }
}
export const radarsIn = (cells) => (list || []).filter((r) => cells.includes(cellOf([r[1], r[2]])));

// Em ordem: [{ id, at (metros), lng, lat, limit }]. O sentido no mapa pode ser o da câmera ou o dos carros:
// serve só para tirar o radar da rua que cruza. O da pista contrária, muito perto, ainda pode entrar
export function radarsOn(route, radars) {
  const info = new Map(radars.map(([id, , , limit, way]) => [id, { limit, way }]));
  const across = (h) => { const { way } = info.get(h.id); if (way < 0) return false; const d = Math.abs(way - h.bearing) % 180; return Math.min(d, 180 - d) > 50; };
  const out = []; let last = -Infinity;
  for (const { bearing, ...h } of hitsOn(route, radars, REACH)) {
    const { id, at, off } = h;
    if (across({ id, bearing })) continue;
    const { limit } = info.get(id); const before = out.at(-1);
    if (at - last <= SAME) { const best = off < before.off ? h : before; out[out.length - 1] = { ...best, limit: (best === h ? limit : before.limit) || before.limit || limit }; } else out.push({ ...h, limit });
    last = at;
  }
  return out;
}

// A que distância avisar: em velocidade de estrada, mais cedo
export const warnFrom = (speed) => (speed > 22 ? 800 : 500);

// Som ligado ou desligado, neste aparelho. Vem ligado
export const soundOn = () => { try { return localStorage.getItem(SOUND) !== '0'; } catch { return true; } };
export const setSoundOn = (on) => { try { localStorage.setItem(SOUND, on ? '1' : '0'); } catch { /* vale até fechar */ } };
