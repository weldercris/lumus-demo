// Mapa desenhado pelo Lumus: as formas vêm do OpenStreetMap (OpenFreeMap, sem chave) e as cores são nossas
import { Map as GlMap, setWorkerUrl } from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import 'maplibre-gl/dist/maplibre-gl.css';
import '../components/navigation.css';

setWorkerUrl(workerUrl);
const TILES = 'https://tiles.openfreemap.org/planet';
const INK = '#1B1840';
const by = (...stops) => ['interpolate', ['exponential', 1.5], ['zoom'], ...stops];
const is = (...c) => ['match', ['get', 'class'], c, true, false];
const NOT_TUNNEL = ['!=', ['get', 'brunnel'], 'tunnel'];

// Pontos que ajudam a se achar. Paradas de ônibus e escritórios só enchem o mapa
const PLACES = ['hospital', 'pharmacy', 'police', 'school', 'college', 'library', 'place_of_worship', 'park', 'stadium', 'museum', 'town_hall', 'fuel', 'grocery', 'lodging', 'railway'];
const ROADS = [
  ['viela', ['service', 'track'], '#FFFFFF', '#DAD6EB', by(14, 0.5, 16, 5, 19, 18), 14],
  ['rua', ['minor'], '#FFFFFF', '#D3CEE8', by(12, 0.5, 15, 7, 19, 40), 12],
  ['avenida', ['secondary', 'tertiary'], '#FFFFFF', '#BDB6DD', by(9, 0.8, 14, 7, 19, 52), 9],
  ['principal', ['primary', 'trunk'], '#FFE9A3', '#E0BE55', by(7, 0.8, 14, 9, 19, 58), 7],
  ['rodovia', ['motorway'], '#FFD36B', '#D9A62E', by(5, 1, 14, 10, 19, 62), 5],
];
const layer = (id, type, source, paint, more = {}) => ({ id, type, source: 'mapa', 'source-layer': source, paint, ...more });
const road = ([id, classes, fill, edge, width, minzoom]) => [
  layer(`${id}-borda`, 'line', 'transportation', { 'line-color': edge, 'line-gap-width': width, 'line-width': by(12, 0.5, 18, 2) }, { minzoom, filter: is(...classes), layout: { 'line-join': 'round' } }),
  layer(id, 'line', 'transportation', { 'line-color': fill, 'line-width': width, 'line-opacity': ['case', NOT_TUNNEL, 1, 0.5] }, { minzoom, filter: is(...classes), layout: { 'line-join': 'round', 'line-cap': 'round' } }),
];
const text = (size, more) => ({ 'text-field': ['coalesce', ['get', 'name:pt'], ['get', 'name']], 'text-font': ['Noto Sans Bold'], 'text-size': size, ...more });
const halo = (color) => ({ 'text-color': color, 'text-halo-color': '#FFFFFF', 'text-halo-width': 2 });
const roads = ROADS.map(road);

const STYLE = {
  version: 8,
  glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
  sources: { mapa: { type: 'vector', url: TILES, attribution: '<a href="https://openfreemap.org" target="_blank" rel="noopener">OpenFreeMap</a> © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>' } },
  layers: [
    { id: 'terra', type: 'background', paint: { 'background-color': '#ECEAF6' } },
    layer('verde', 'fill', 'landcover', { 'fill-color': '#D3EBB8', 'fill-opacity': 0.8 }, { filter: is('wood', 'grass', 'wetland') }),
    layer('parque', 'fill', 'park', { 'fill-color': '#C9E8A9', 'fill-opacity': 0.7 }),
    layer('campo', 'fill', 'landuse', { 'fill-color': ['match', ['get', 'class'], 'hospital', '#FADCE4', 'school', '#FBEFCB', '#CDEAB0'] }, { filter: is('pitch', 'cemetery', 'hospital', 'school') }),
    layer('agua', 'fill', 'water', { 'fill-color': '#9CCBF5' }),
    layer('rio', 'line', 'waterway', { 'line-color': '#9CCBF5', 'line-width': by(10, 1, 18, 8) }, { filter: NOT_TUNNEL }),
    layer('pedestre', 'line', 'transportation', { 'line-color': '#B9B2D8', 'line-width': by(14, 1, 19, 5), 'line-dasharray': [2, 1.5] }, { minzoom: 14, filter: is('path', 'pedestrian') }),
    layer('predios', 'fill', 'building', { 'fill-color': '#DDD9EF', 'fill-outline-color': '#C9C3E3', 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 14.5, 0, 15.5, 1] }, { minzoom: 14.5 }),
    ...roads.map((r) => r[0]), ...roads.map((r) => r[1]),
    layer('trilho', 'line', 'transportation', { 'line-color': '#9A94BC', 'line-width': by(11, 1, 18, 4), 'line-dasharray': [3, 2] }, { filter: is('rail', 'transit') }),
    layer('divisa', 'line', 'boundary', { 'line-color': '#A8A1CC', 'line-width': 1.5, 'line-dasharray': [3, 2] }, { filter: ['<=', ['get', 'admin_level'], 4] }),
    layer('nome-rua', 'symbol', 'transportation_name', halo('#4A4570'), { minzoom: 13, layout: text(by(13, 11, 18, 16), { 'symbol-placement': 'line', 'text-pitch-alignment': 'viewport' }) }),
    layer('nome-lugar', 'symbol', 'poi', halo('#6A5AA8'), { minzoom: 16, filter: is(...PLACES), layout: text(12, { 'text-max-width': 8 }) }),
    layer('nome-bairro', 'symbol', 'place', halo('#6E6893'), { minzoom: 11, maxzoom: 16, filter: is('suburb', 'neighbourhood', 'quarter', 'village', 'hamlet'), layout: text(13, { 'text-max-width': 7 }) }),
    layer('nome-cidade', 'symbol', 'place', halo(INK), { maxzoom: 14, filter: is('city', 'town', 'state', 'country'), layout: text(by(4, 12, 12, 20), { 'text-max-width': 8 }) }),
  ],
};

export const EMPTY = { type: 'FeatureCollection', features: [] };
export const lineOf = (coordinates) => (coordinates.length > 1 ? { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates } } : EMPTY);
export function circleOf({ lat, lng, radius }) {
  const k = 111320; const ring = [];
  for (let i = 0; i <= 64; i++) { const a = (i / 64) * 2 * Math.PI; ring.push([lng + (radius * Math.cos(a)) / (k * Math.cos((lat * Math.PI) / 180)), lat + (radius * Math.sin(a)) / k]); }
  return { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [ring] } };
}

// lines: { nome: { color, width, opacity } } vira uma linha com contorno branco, abaixo dos nomes. draw(nome, dados) desenha
export function createMap(container, { lines = {}, area = '#2B44B8', ...options }) {
  const sources = { ...STYLE.sources, area: { type: 'geojson', data: EMPTY } };
  const extra = [
    { id: 'area', type: 'fill', source: 'area', paint: { 'fill-color': area, 'fill-opacity': 0.15 } },
    { id: 'area-borda', type: 'line', source: 'area', paint: { 'line-color': area, 'line-width': 2 } },
  ];
  for (const [id, { color, width, opacity = 1 }] of Object.entries(lines)) {
    sources[id] = { type: 'geojson', data: EMPTY };
    const layout = { 'line-join': 'round', 'line-cap': 'round' };
    extra.push({ id: `${id}-borda`, type: 'line', source: id, layout, paint: { 'line-color': '#FFFFFF', 'line-width': width + 5, 'line-opacity': opacity } }, { id, type: 'line', source: id, layout, paint: { 'line-color': color, 'line-width': width, 'line-opacity': opacity } });
  }
  const at = STYLE.layers.findIndex((l) => l.id === 'nome-rua');
  const map = new GlMap({ container, style: { ...STYLE, sources, layers: [...STYLE.layers.slice(0, at), ...extra, ...STYLE.layers.slice(at)] }, attributionControl: { compact: false }, center: [-47.9, -15.8], zoom: 3, maxZoom: 19, ...options });
  // Os dados podem chegar antes de o mapa abrir: guarda e desenha quando der
  const waiting = {}; let ready = false;
  map.once('style.load', () => { ready = true; for (const [id, data] of Object.entries(waiting)) map.getSource(id)?.setData(data); });
  // Abriu sem internet: o mapa não busca as ruas de novo sozinho
  let retry = null; let gone = false;
  map.on('error', (e) => { if (e.sourceId === 'mapa' && !map.getSource('mapa')?.tiles && !retry && !gone) retry = setTimeout(() => { retry = null; map.getSource('mapa')?.setUrl(TILES); }, 5000); });
  map.once('remove', () => { gone = true; clearTimeout(retry); });
  map.draw = (id, data) => { if (ready) map.getSource(id)?.setData(data); else waiting[id] = data; };
  return map;
}
