// Semáforos do caminho: onde estão (OpenStreetMap, pela Overpass) e as paradas neles. Só contas, sem tela
const API = 'https://overpass-api.de/api/interpreter';
const CELL = 0.05; // graus, uns 5 km: o serviço recebe a região, nunca o caminho nem o endereço
const AHEAD = 15000; // metros à frente
const KEEP = 30 * 86400000;
const KEY = 'lumus-sinais';
const MAX_CELLS = 40;
const ON_ROAD = 5; // o ponto do semáforo fica na própria rua; mais longe é o da rua que cruza
const SAME = 40; // pontos do mesmo cruzamento
const R = Math.PI / 180;

const cellOf = ([lng, lat]) => `${Math.floor(lat / CELL)}|${Math.floor(lng / CELL)}`;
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

let memory = null; // { região: { at, nodes: [[id, lng, lat]] } }
const store = () => { if (!memory) { try { memory = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { memory = {}; } } return memory; };
const fresh = (c) => c && Date.now() - c.at < KEEP;
const failed = {}; // quando deu errado, por região: espera um minuto
const asking = {};

// Busca as regiões que faltam. true quando chegou alguma nova
export async function loadCells(cells) {
  const all = store();
  const missing = cells.filter((c) => !fresh(all[c]) && !asking[c] && !(Date.now() - failed[c] < 60000)).slice(0, 12);
  if (!missing.length) return false;
  missing.forEach((c) => { asking[c] = true; });
  try {
    const box = (c) => { const [y, x] = c.split('|').map(Number); return [y * CELL, x * CELL, (y + 1) * CELL, (x + 1) * CELL].map((n) => n.toFixed(2)).join(); };
    const query = `[out:json][timeout:20];(${missing.map((c) => `node[highway=traffic_signals](${box(c)});`).join('')});out skel qt;`;
    const r = await fetch(`${API}?${new URLSearchParams({ data: query })}`, { signal: AbortSignal.timeout(25000) });
    if (!r.ok) throw new Error(String(r.status));
    const { elements, remark } = await r.json();
    if (remark) throw new Error(remark); // o serviço desistiu no meio: a lista viria pela metade
    missing.forEach((c) => { all[c] = { at: Date.now(), nodes: [] }; });
    for (const n of elements) all[cellOf([n.lon, n.lat])]?.nodes.push([n.id, n.lon, n.lat]);
    Object.keys(all).sort((a, b) => all[b].at - all[a].at).slice(MAX_CELLS).forEach((c) => { delete all[c]; });
    try { localStorage.setItem(KEY, JSON.stringify(all)); } catch { /* sem espaço: vale até fechar */ }
    return true;
  } catch { missing.forEach((c) => { failed[c] = Date.now(); }); return false; } finally { missing.forEach((c) => { delete asking[c]; }); }
}
export const nodesOf = (cells) => cells.flatMap((c) => store()[c]?.nodes || []);

// Os semáforos em cima do caminho, em ordem: [{ id, at (metros), lng, lat }]. Um por cruzamento, o primeiro que a pessoa encontra
export function onRoute(route, nodes) {
  const hits = [];
  for (let i = 1; i < route.line.length; i++) {
    const [a, b] = [route.line[i - 1], route.line[i]];
    const kx = Math.cos(a[1] * R) * 111320; const ky = 111320;
    const dx = (b[0] - a[0]) * kx; const dy = (b[1] - a[1]) * ky; const len = dx * dx + dy * dy;
    if (!len) continue;
    for (const [id, lng, lat] of nodes) {
      const px = (lng - a[0]) * kx; const py = (lat - a[1]) * ky;
      if (px < Math.min(0, dx) - ON_ROAD || px > Math.max(0, dx) + ON_ROAD || py < Math.min(0, dy) - ON_ROAD || py > Math.max(0, dy) + ON_ROAD) continue;
      const t = Math.max(0, Math.min(1, (px * dx + py * dy) / len));
      if (Math.hypot(px - t * dx, py - t * dy) <= ON_ROAD) hits.push({ id, lng, lat, at: route.cum[i - 1] + t * (route.cum[i] - route.cum[i - 1]) });
    }
  }
  hits.sort((x, y) => x.at - y.at);
  const out = []; let before = -Infinity;
  for (const h of hits) { if (h.at - before > SAME) out.push(h); before = h.at; }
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
