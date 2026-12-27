// Mapa desenhado pelo Lumus: as formas vêm do OpenStreetMap (OpenFreeMap, sem chave) e as cores são nossas
import { Map as GlMap, setWorkerUrl } from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import 'maplibre-gl/dist/maplibre-gl.css';
import '../components/navigation.css';
import { isMapDark, onTheme } from './theme.js';

setWorkerUrl(workerUrl);
const TILES = 'https://tiles.openfreemap.org/planet';
// ruas: miolo e borda. Com o mapa escuro, a rota e os círculos ficam em verde-limão
const LIGHT = { terra: '#ECEAF6', verde: '#D3EBB8', parque: '#C9E8A9', hospital: '#FADCE4', escola: '#FBEFCB', campo: '#CDEAB0', agua: '#9CCBF5', trilha: '#B9B2D8', predio: '#DDD9EF', parede: '#C9C3E3', trilho: '#9A94BC', divisa: '#A8A1CC', nomeRua: '#4A4570', nomeLugar: '#6A5AA8', nomeBairro: '#6E6893', nomeCidade: '#1B1840', contorno: '#FFFFFF',
  ruas: { viela: ['#FFFFFF', '#DAD6EB'], rua: ['#FFFFFF', '#D3CEE8'], avenida: ['#FFFFFF', '#BDB6DD'], principal: ['#FFE9A3', '#E0BE55'], rodovia: ['#FFD36B', '#D9A62E'] } };
const DARK = { terra: '#17152F', verde: '#1C3130', parque: '#1E3833', hospital: '#3D2440', escola: '#37302F', campo: '#1E3833', agua: '#1D3C66', trilha: '#57518A', predio: '#232044', parede: '#322E5C', trilho: '#6A649A', divisa: '#6A649A', nomeRua: '#E4E1F7', nomeLugar: '#BDB0F2', nomeBairro: '#ABA6D0', nomeCidade: '#FFFFFF', contorno: '#17152F', linha: '#D6F25C',
  ruas: { viela: ['#35315F', '#17152F'], rua: ['#3E3970', '#17152F'], avenida: ['#514B8A', '#17152F'], principal: ['#7A6A3C', '#17152F'], rodovia: ['#94783A', '#17152F'] } };
const palette = () => (isMapDark() ? DARK : LIGHT);

const by = (...stops) => ['interpolate', ['exponential', 1.5], ['zoom'], ...stops];
const is = (...c) => ['match', ['get', 'class'], c, true, false];
const NOT_TUNNEL = ['!=', ['get', 'brunnel'], 'tunnel'];

// Pontos que ajudam a se achar. Paradas de ônibus e escritórios só enchem o mapa
const PLACES = ['hospital', 'pharmacy', 'police', 'school', 'college', 'library', 'place_of_worship', 'park', 'stadium', 'museum', 'town_hall', 'fuel', 'grocery', 'lodging', 'railway'];
const ROADS = [
  ['viela', ['service', 'track'], by(14, 0.5, 16, 5, 19, 18), 14],
  ['rua', ['minor'], by(12, 0.5, 15, 7, 19, 40), 12],
  ['avenida', ['secondary', 'tertiary'], by(9, 0.8, 14, 7, 19, 52), 9],
  ['principal', ['primary', 'trunk'], by(7, 0.8, 14, 9, 19, 58), 7],
  ['rodovia', ['motorway'], by(5, 1, 14, 10, 19, 62), 5],
];
const layer = (id, type, source, paint, more = {}) => ({ id, type, source: 'mapa', 'source-layer': source, paint, ...more });
const road = (c, [id, classes, width, minzoom]) => [
  layer(`${id}-borda`, 'line', 'transportation', { 'line-color': c.ruas[id][1], 'line-gap-width': width, 'line-width': by(12, 0.5, 18, 2) }, { minzoom, filter: is(...classes), layout: { 'line-join': 'round' } }),
  layer(id, 'line', 'transportation', { 'line-color': c.ruas[id][0], 'line-width': width, 'line-opacity': ['case', NOT_TUNNEL, 1, 0.5] }, { minzoom, filter: is(...classes), layout: { 'line-join': 'round', 'line-cap': 'round' } }),
];
const text = (size, more) => ({ 'text-field': ['coalesce', ['get', 'name:pt'], ['get', 'name']], 'text-font': ['Noto Sans Bold'], 'text-size': size, ...more });
const halo = (c, color) => ({ 'text-color': color, 'text-halo-color': c.contorno, 'text-halo-width': 2 });

const styleOf = (c) => ({
  version: 8,
  glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
  sources: { mapa: { type: 'vector', url: TILES, attribution: '<a href="https://openfreemap.org" target="_blank" rel="noopener">OpenFreeMap</a> © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>' } },
  layers: [
    { id: 'terra', type: 'background', paint: { 'background-color': c.terra } },
    layer('verde', 'fill', 'landcover', { 'fill-color': c.verde, 'fill-opacity': 0.8 }, { filter: is('wood', 'grass', 'wetland') }),
    layer('parque', 'fill', 'park', { 'fill-color': c.parque, 'fill-opacity': 0.7 }),
    // Uma camada por cor: cor escolhida pelo dado não troca nas ruas já carregadas
    ...[['campo', ['pitch', 'cemetery']], ['hospital', ['hospital']], ['escola', ['school']]].map(([id, classes]) => layer(id, 'fill', 'landuse', { 'fill-color': c[id] }, { filter: is(...classes) })),
    layer('agua', 'fill', 'water', { 'fill-color': c.agua }),
    layer('rio', 'line', 'waterway', { 'line-color': c.agua, 'line-width': by(10, 1, 18, 8) }, { filter: NOT_TUNNEL }),
    layer('pedestre', 'line', 'transportation', { 'line-color': c.trilha, 'line-width': by(14, 1, 19, 5), 'line-dasharray': [2, 1.5] }, { minzoom: 14, filter: is('path', 'pedestrian') }),
    layer('predios', 'fill', 'building', { 'fill-color': c.predio, 'fill-outline-color': c.parede, 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 14.5, 0, 15.5, 1] }, { minzoom: 14.5 }),
    ...ROADS.map((r) => road(c, r)[0]), ...ROADS.map((r) => road(c, r)[1]),
    layer('trilho', 'line', 'transportation', { 'line-color': c.trilho, 'line-width': by(11, 1, 18, 4), 'line-dasharray': [3, 2] }, { filter: is('rail', 'transit') }),
    layer('divisa', 'line', 'boundary', { 'line-color': c.divisa, 'line-width': 1.5, 'line-dasharray': [3, 2] }, { filter: ['<=', ['get', 'admin_level'], 4] }),
    layer('nome-rua', 'symbol', 'transportation_name', halo(c, c.nomeRua), { minzoom: 13, layout: text(by(13, 11, 18, 16), { 'symbol-placement': 'line', 'text-pitch-alignment': 'viewport' }) }),
    layer('nome-lugar', 'symbol', 'poi', halo(c, c.nomeLugar), { minzoom: 16, filter: is(...PLACES), layout: text(12, { 'text-max-width': 8 }) }),
    layer('nome-bairro', 'symbol', 'place', halo(c, c.nomeBairro), { minzoom: 11, maxzoom: 16, filter: is('suburb', 'neighbourhood', 'quarter', 'village', 'hamlet'), layout: text(13, { 'text-max-width': 7 }) }),
    layer('nome-cidade', 'symbol', 'place', halo(c, c.nomeCidade), { maxzoom: 14, filter: is('city', 'town', 'state', 'country'), layout: text(by(4, 12, 12, 20), { 'text-max-width': 8 }) }),
  ],
});

// Desenho do semáforo, igual nos dois temas. Dobro do tamanho, para telas de celular
function signalImage() {
  const c = document.createElement('canvas'); c.width = 44; c.height = 80;
  const x = c.getContext('2d');
  x.beginPath(); x.roundRect(3, 3, 38, 74, 14); x.fillStyle = '#1B1840'; x.fill(); x.lineWidth = 5; x.strokeStyle = '#FFFFFF'; x.stroke();
  ['#FF5A4F', '#FFC53D', '#3DD68C'].forEach((color, i) => { x.beginPath(); x.arc(22, 19 + i * 21, 8, 0, 2 * Math.PI); x.fillStyle = color; x.fill(); });
  return x.getImageData(0, 0, 44, 80);
}

// Placa do radar: o limite, quando o mapa sabe, ou uma câmera
export const LIMITS = [20, 30, 40, 50, 60, 70, 80, 90, 100, 110, 120];
function radarImage(limit) {
  const c = document.createElement('canvas'); c.width = 68; c.height = 68;
  const x = c.getContext('2d');
  x.beginPath(); x.arc(34, 34, 32, 0, 2 * Math.PI); x.fillStyle = '#FFFFFF'; x.fill();
  x.beginPath(); x.arc(34, 34, 26, 0, 2 * Math.PI); x.lineWidth = 8; x.strokeStyle = '#D92D20'; x.stroke();
  x.fillStyle = '#1B1840';
  if (limit) { x.font = `800 ${limit > 99 ? 22 : 28}px Gabarito, sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(String(limit), 34, 36); } else {
    x.beginPath(); x.roundRect(18, 26, 32, 21, 4); x.fill(); x.fillRect(27, 21, 14, 7);
    x.beginPath(); x.arc(34, 36, 6, 0, 2 * Math.PI); x.fillStyle = '#FFFFFF'; x.fill();
  }
  return x.getImageData(0, 0, 68, 68);
}

export const EMPTY = { type: 'FeatureCollection', features: [] };
export const lineOf = (coordinates) => (coordinates.length > 1 ? { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates } } : EMPTY);
export function circleOf({ lat, lng, radius }) {
  const k = 111320; const ring = [];
  for (let i = 0; i <= 64; i++) { const a = (i / 64) * 2 * Math.PI; ring.push([lng + (radius * Math.cos(a)) / (k * Math.cos((lat * Math.PI) / 180)), lat + (radius * Math.sin(a)) / k]); }
  return { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [ring] } };
}

// signals: camadas dos semáforos e dos radares, desenhadas com draw('semaforos' ou 'radares', pontos). O radar leva icon: 'radar-60' ou 'radar-0'.
// lines: { nome: { color, width, opacity } } vira uma linha com contorno, abaixo dos nomes. draw(nome, dados) desenha
export function createMap(container, { lines = {}, area = '#2B44B8', signals = false, ...options }) {
  const layersOf = (c) => {
    const round = { 'line-join': 'round', 'line-cap': 'round' };
    const extra = [
      { id: 'area', type: 'fill', source: 'area', paint: { 'fill-color': c.linha || area, 'fill-opacity': 0.15 } },
      { id: 'area-borda', type: 'line', source: 'area', paint: { 'line-color': c.linha || area, 'line-width': 2 } },
      ...Object.entries(lines).flatMap(([id, { color, width, opacity = 1 }]) => [
        { id: `${id}-borda`, type: 'line', source: id, layout: round, paint: { 'line-color': c.contorno, 'line-width': width + 5, 'line-opacity': opacity } },
        { id, type: 'line', source: id, layout: round, paint: { 'line-color': c.linha || color, 'line-width': width, 'line-opacity': opacity } },
      ]),
    ];
    const { layers } = styleOf(c);
    const at = layers.findIndex((l) => l.id === 'nome-rua');
    return [...layers.slice(0, at), ...extra, ...layers.slice(at), ...(signals ? [{ id: 'semaforos', type: 'symbol', source: 'semaforos', minzoom: 10, layout: { 'icon-image': 'semaforo', 'icon-size': ['interpolate', ['linear'], ['zoom'], 10, 0.3, 13, 0.5, 17, 0.9], 'icon-allow-overlap': true, 'icon-ignore-placement': true }, paint: {} },
      { id: 'radares', type: 'symbol', source: 'radares', minzoom: 10, layout: { 'icon-image': ['get', 'icon'], 'icon-size': ['interpolate', ['linear'], ['zoom'], 10, 0.4, 13, 0.7, 17, 1.1], 'icon-allow-overlap': true, 'icon-ignore-placement': true }, paint: {} }] : [])];
  };
  let ready = false;
  let now = palette();
  const style = styleOf(now);
  for (const id of ['area', ...Object.keys(lines), ...(signals ? ['semaforos', 'radares'] : [])]) style.sources[id] = { type: 'geojson', data: EMPTY };
  const map = new GlMap({ container, style: { ...style, layers: layersOf(now) }, attributionControl: { compact: false }, center: [-47.9, -15.8], zoom: 3, maxZoom: 19, ...options });
  // Trocar o tema só repinta: as ruas já carregadas continuam na tela
  const paint = () => {
    const c = palette();
    container.classList.toggle('map-dark', c === DARK);
    if (!ready || c === now) return;
    now = c;
    for (const l of layersOf(c)) for (const [k, v] of Object.entries(l.paint)) if (k.includes('color')) map.setPaintProperty(l.id, k, v);
  };
  const stop = onTheme(paint);
  // Os dados podem chegar antes de o mapa abrir: guarda e desenha quando der
  const waiting = {};
  map.once('style.load', () => { ready = true; if (signals) { map.addImage('semaforo', signalImage(), { pixelRatio: 2 }); [0, ...LIMITS].forEach((n) => map.addImage(`radar-${n}`, radarImage(n), { pixelRatio: 2 })); } for (const [id, data] of Object.entries(waiting)) map.getSource(id)?.setData(data); paint(); });
  // Abriu sem internet: o mapa não busca as ruas de novo sozinho
  let retry = null; let gone = false;
  map.on('error', (e) => { if (e.sourceId === 'mapa' && !map.getSource('mapa')?.tiles && !retry && !gone) retry = setTimeout(() => { retry = null; map.getSource('mapa')?.setUrl(TILES); }, 5000); });
  paint();
  map.once('remove', () => { gone = true; stop(); clearTimeout(retry); });
  map.draw = (id, data) => { if (ready) map.getSource(id)?.setData(data); else waiting[id] = data; };
  return map;
}
