// Endereço por CEP e caminho até o destino. Serviços abertos, sem chave: ViaCEP, Nominatim e OSRM (OpenStreetMap)
const get = async (url) => { const r = await fetch(url, { signal: AbortSignal.timeout(15000) }); if (!r.ok) throw new Error(String(r.status)); return r.json(); };

export const fmtCep = (s) => { const d = String(s || '').replace(/\D/g, '').slice(0, 8); return d.length > 5 ? `${d.slice(0, 5)}-${d.slice(5)}` : d; };
export const addressText = (a) => [[a.street, a.number].filter(Boolean).join(', '), a.city].filter(Boolean).join(' · ');

export async function findCep(cep) {
  let r;
  try { r = await get(`https://viacep.com.br/ws/${cep.replace(/\D/g, '')}/json/`); } catch { throw new Error('Não consegui consultar o CEP agora. Tente de novo ou escreva a rua.'); }
  if (r.erro) throw new Error('CEP não encontrado. Confira os números.');
  return { street: r.logradouro || '', city: `${r.localidade}/${r.uf}` };
}

// O serviço aceita uma consulta por segundo: cada uma espera a sua vez
let free = 0;
async function ask(query) {
  const wait = Math.max(0, free - Date.now());
  free = Date.now() + wait + 1100;
  if (wait) await new Promise((r) => setTimeout(r, wait));
  return get(`https://nominatim.openstreetmap.org/search?${new URLSearchParams({ format: 'jsonv2', countrycodes: 'br', addressdetails: '1', ...query })}`);
}

// A mesma cidade pode ter várias ruas com o mesmo nome: fica a de CEP mais parecido
const alike = (cep, hit) => { const other = String(hit.address?.postcode || '').replace(/\D/g, ''); let i = 0; while (cep?.[i] && cep[i] === other[i]) i++; return i; };

// Do endereço para o ponto no mapa. exact: achou o número, e não só a rua
export async function findPoint({ cep, street, number, city }) {
  const [, town, uf] = (city || '').trim().match(/^(.*?)(?:\s*[/,]\s*|\s+-\s+)([A-Za-z]{2})$/) || [null, (city || '').trim()];
  const door = String(number || '').match(/\d+/)?.[0];
  const place = { city: town, ...(uf && { state: uf }) };
  try {
    const hits = street ? await ask({ limit: '10', street: [door, street].filter(Boolean).join(' '), ...place }) : [];
    if (hits.length) {
      const hit = hits.reduce((best, h) => (alike(cep, h) > alike(cep, best) ? h : best));
      return { lat: Number(hit.lat), lng: Number(hit.lon), exact: Boolean(door && hit.address?.house_number === door) };
    }
    const [only] = await ask({ limit: '1', ...place });
    return only ? { lat: Number(only.lat), lng: Number(only.lon), cityOnly: true } : null;
  } catch { throw new Error('Não consegui procurar o endereço agora. Toque no ponto certo no mapa.'); }
}

const SILENT = ['depart', 'new name', 'notification', 'exit roundabout', 'exit rotary'];

// from.heading: para onde o carro anda, para o caminho novo não começar pedindo meia-volta
export async function findRoute(from, to, vehicle) {
  const turn = from.heading != null && vehicle !== 'ape' ? `&bearings=${Math.round(from.heading) % 360},60;` : '';
  const url = `https://routing.openstreetmap.de/routed-${vehicle === 'ape' ? 'foot' : 'car'}/route/v1/driving/${from.lng},${from.lat};${to.lng},${to.lat}?overview=full&geometries=geojson&steps=true`;
  const r = await get(url + turn).catch((e) => { if (!turn || e.message !== '400') throw e; return get(url); }); // 400: nenhuma rua nessa direção
  if (r.code !== 'Ok' || !r.routes?.length) throw new Error('sem caminho');
  return prepare(r.routes[0]);
}

const R = Math.PI / 180;
const flat = (a, b) => [(b[0] - a[0]) * Math.cos(a[1] * R) * 111320, (b[1] - a[1]) * 111320]; // metros, em distância curta

export function prepare(route) {
  const line = route.geometry.coordinates;
  const cum = [0];
  for (let i = 1; i < line.length; i++) cum.push(cum[i - 1] + Math.hypot(...flat(line[i - 1], line[i])));
  const total = cum[cum.length - 1];
  const scale = total / (route.distance || total || 1);
  const steps = []; let at = 0; let time = 0;
  for (const s of route.legs.flatMap((l) => l.steps)) {
    steps.push({ at: at * scale, time, type: s.maneuver.type, modifier: s.maneuver.modifier, exit: s.maneuver.exit, name: s.name || s.ref || '' });
    at += s.distance; time += s.duration;
  }
  return { line, cum, total, seconds: route.duration, steps };
}

// Direção de um ponto a outro, em graus a partir do norte
export const bearingOf = (a, b) => { const [dx, dy] = flat([a.lng, a.lat], [b.lng, b.lat]); return (Math.atan2(dx, dy) / R + 360) % 360; };

// O ponto do caminho a tantos metros do começo
export function pointAt(route, along) {
  let i = route.cum.findIndex((c) => c > along);
  if (i < 1) i = i ? route.line.length - 1 : 1;
  const [a, b] = [route.line[i - 1], route.line[i]]; const len = route.cum[i] - route.cum[i - 1];
  const t = len ? Math.max(0, Math.min(1, (along - route.cum[i - 1]) / len)) : 0; const [dx, dy] = flat(a, b);
  return { lng: a[0] + t * (b[0] - a[0]), lat: a[1] + t * (b[1] - a[1]), index: i, bearing: (Math.atan2(dx, dy) / R + 360) % 360 };
}

// Onde a posição cai no caminho. Prefere a continuação de onde estava, porque o caminho pode passar duas vezes pelo mesmo lugar
export function follow(route, pos, last = null) {
  const p = [pos.lng, pos.lat]; let best = null; let near = null;
  for (let i = 1; i < route.line.length; i++) {
    const [a, b] = [route.line[i - 1], route.line[i]];
    const [dx, dy] = flat(a, b); const [px, py] = flat(a, p); const len = dx * dx + dy * dy;
    if (!len) continue;
    const t = Math.max(0, Math.min(1, (px * dx + py * dy) / len));
    const hit = { off: Math.hypot(px - t * dx, py - t * dy), along: route.cum[i - 1] + t * (route.cum[i] - route.cum[i - 1]), index: i, lng: a[0] + t * (b[0] - a[0]), lat: a[1] + t * (b[1] - a[1]), bearing: (Math.atan2(dx, dy) / R + 360) % 360 };
    if (!best || hit.off < best.off) best = hit;
    if (last !== null && hit.along >= last - 60 && hit.along <= last + 1500 && (!near || hit.off < near.off)) near = hit;
  }
  return near && near.off < 50 ? near : best;
}

export function ahead(route, along) {
  const i = Math.max(0, route.steps.findLastIndex((s) => s.at <= along));
  const from = route.steps[i]; const to = route.steps[i + 1];
  const endAt = to ? to.at : route.total; const endTime = to ? to.time : route.seconds;
  const done = endAt > from.at ? Math.min(1, (along - from.at) / (endAt - from.at)) : 1;
  const next = route.steps.slice(i + 1).find((s) => !SILENT.includes(s.type) && !(s.type === 'continue' && s.modifier === 'straight')) || route.steps[route.steps.length - 1];
  return { left: Math.max(0, route.total - along), seconds: Math.max(0, route.seconds - from.time - done * (endTime - from.time)), next, distance: Math.max(0, next.at - along) };
}

const TURN = { left: 'Vire à esquerda', right: 'Vire à direita', 'slight left': 'Siga levemente à esquerda', 'slight right': 'Siga levemente à direita', 'sharp left': 'Vire forte à esquerda', 'sharp right': 'Vire forte à direita', uturn: 'Faça o retorno', straight: 'Siga em frente' };
export function instruction({ type, modifier, exit, name }) {
  if (type === 'arrive') return 'Chegada ao destino';
  if (type === 'roundabout' || type === 'rotary') return exit ? `Na rotatória, pegue a ${exit}ª saída` : 'Entre na rotatória';
  if (type === 'merge') return `Entre na pista${name ? `: ${name}` : ''}`;
  if (type === 'on ramp') return `Pegue o acesso${modifier?.includes('left') ? ' à esquerda' : modifier?.includes('right') ? ' à direita' : ''}`;
  if (type === 'off ramp') return `Pegue a saída${modifier?.includes('left') ? ' à esquerda' : modifier?.includes('right') ? ' à direita' : ''}`;
  if (type === 'fork' && modifier !== 'straight') return `Mantenha-se à ${modifier?.includes('left') ? 'esquerda' : 'direita'}`;
  return `${TURN[modifier] || 'Siga'}${name ? `: ${name}` : ''}`;
}
