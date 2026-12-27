// Semáforos do caminho: onde estão (lista própria em public/sinais, tirada do OpenStreetMap por scripts/semaforos.mjs) e as paradas neles. Só contas, sem tela
const CELL = 0.5; // graus, uns 55 km: cada região é um arquivo
const AHEAD = 15000; // metros à frente
const NEAR = 0.005; // graus, uns 500 m: separa os pontos para achar depressa os de perto
const ON_ROAD = 5; // o ponto do semáforo fica na própria rua; mais longe é o da rua que cruza
const SAME = 40; // pontos do mesmo cruzamento
const R = Math.PI / 180;

export const cellOf = ([lng, lat]) => `${Math.floor(lat / CELL)}_${Math.floor(lng / CELL)}`;
export function cellsAhead(route, along = 0) {
  const out = new Set();
  let last = null;
  route.line.forEach((p, i) => {
    if (route.cum[i] < along - 1000 || route.cum[i] > along + AHEAD) { last = null; return; }
    // Trecho reto e comprido pode atravessar uma região sem ter ponto dentro dela
    const steps = last ? Math.ceil(Math.max(Math.abs(p[0] - last[0]), Math.abs(p[1] - last[1])) / (CELL / 5)) : 1;
    for (let k = 1; k <= steps; k++) out.add(cellOf(last ? [last[0] + ((p[0] - last[0]) * k) / steps, last[1] + ((p[1] - last[1]) * k) / steps] : p));
    last = p;
  });
  return [...out];
}

const loaded = {}; // { região: [[id, lng, lat]] }, enquanto o app está aberto
const asking = {};
let index = null; // regiões que têm semáforo
const read = async (name) => { const r = await fetch(`/sinais/${name}.json`, { signal: AbortSignal.timeout(25000) }); if (!r.ok) throw new Error(String(r.status)); return r.json(); };

// Busca as regiões que faltam. true quando chegou alguma nova; o que falhar fica para a próxima chamada
export async function loadCells(cells) {
  const missing = cells.filter((c) => !loaded[c] && !asking[c]);
  if (!missing.length) return false;
  missing.forEach((c) => { asking[c] = true; });
  try {
    index ||= new Set((await read('indice')).regioes);
    const got = await Promise.allSettled(missing.map(async (c) => {
      const list = index.has(c) ? await read(c) : [];
      loaded[c] = Array.from({ length: list.length / 3 }, (_, i) => [list[i * 3], list[i * 3 + 1] / 1e5, list[i * 3 + 2] / 1e5]);
    }));
    return got.some((r) => r.status === 'fulfilled');
  } catch { return false; } finally { missing.forEach((c) => { delete asking[c]; }); }
}
export const nodesOf = (cells) => cells.flatMap((c) => loaded[c] || []);

// Os pontos a até reach metros do caminho, em ordem: [{ id, lng, lat, at (metros), off (distância da rua), bearing }]. O mesmo pode vir mais de uma vez
export function hitsOn(route, nodes, reach) {
  const hits = []; const near = new Map(); const spot = (n) => Math.floor(n / NEAR);
  for (const n of nodes) { const k = `${spot(n[1])}|${spot(n[2])}`; if (near.has(k)) near.get(k).push(n); else near.set(k, [n]); }
  const pad = reach / 50000; // folga em graus
  const around = (a, b) => {
    const out = []; const [x0, x1, y0, y1] = [Math.min(a[0], b[0]) - pad, Math.max(a[0], b[0]) + pad, Math.min(a[1], b[1]) - pad, Math.max(a[1], b[1]) + pad].map(spot);
    if ((x1 - x0 + 1) * (y1 - y0 + 1) > near.size) return nodes;
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) out.push(...(near.get(`${x}|${y}`) || []));
    return out;
  };
  for (let i = 1; i < route.line.length; i++) {
    const [a, b] = [route.line[i - 1], route.line[i]];
    const kx = Math.cos(a[1] * R) * 111320; const ky = 111320;
    const dx = (b[0] - a[0]) * kx; const dy = (b[1] - a[1]) * ky; const len = dx * dx + dy * dy;
    if (!len) continue;
    for (const [id, lng, lat] of around(a, b)) {
      const px = (lng - a[0]) * kx; const py = (lat - a[1]) * ky;
      if (px < Math.min(0, dx) - reach || px > Math.max(0, dx) + reach || py < Math.min(0, dy) - reach || py > Math.max(0, dy) + reach) continue;
      const t = Math.max(0, Math.min(1, (px * dx + py * dy) / len));
      const off = Math.hypot(px - t * dx, py - t * dy);
      if (off <= reach) hits.push({ id, lng, lat, at: route.cum[i - 1] + t * (route.cum[i] - route.cum[i - 1]), off, bearing: (Math.atan2(dx, dy) / R + 360) % 360 });
    }
  }
  return hits.sort((x, y) => x.at - y.at);
}
// Os semáforos em cima do caminho: um por cruzamento, o primeiro que a pessoa encontra
export function onRoute(route, nodes) {
  const out = []; let before = -Infinity;
  for (const h of hitsOn(route, nodes, ON_ROAD)) { if (h.at - before > SAME) out.push(h); before = h.at; }
  return out;
}

// Repara nas paradas. feed devolve a parada pronta depois que a pessoa passa pelo semáforo, ou null
export function stopWatcher() {
  let s = null; let last = null; // s: { id, heading, gap, from, to }
  return {
    reset() { s = null; last = null; },
    feed({ along, speed, heading, time }, signals) {
      const v = speed ?? (last && time > last.time ? Math.max(0, along - last.along) / ((time - last.time) / 1000) : null);
      last = { along, time };
      if (v === null) return null;
      let done = null;
      if (s) {
        const mine = signals.find((x) => x.id === s.id);
        if (!mine) s = null; // o caminho mudou
        else if (along > mine.at + 15) {
          const wait = (s.to ?? time) - s.from;
          if (wait >= 5000 && wait <= 900000) done = { signal_id: s.id, heading: s.heading, gap: s.gap, stopped_at: new Date(s.from).toISOString(), left_at: new Date(s.to ?? time).toISOString() };
          s = null;
        }
      }
      const next = signals.find((x) => x.at >= along - 12);
      if (v <= 1 && next && next.at - along <= 120) {
        if (s?.id !== next.id) s = { id: next.id, from: time };
        // Andou um pouco na fila e parou de novo: é a mesma espera
        s.to = null; s.gap = Math.round(next.at - along); s.heading = Math.round(heading) % 360;
      } else if (v > 2 && s && !s.to) s.to = time;
      return done;
    },
  };
}

// Anotar as paradas é escolha de cada pessoa, neste aparelho
const learnKey = (userId) => `lumus-semaforos-${userId}`;
export const learning = (userId) => { try { return localStorage.getItem(learnKey(userId)) === '1'; } catch { return false; } };
export const setLearning = (userId, on) => localStorage.setItem(learnKey(userId), on ? '1' : '0');
