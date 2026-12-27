import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { LngLatBounds, Marker, NavigationControl } from 'maplibre-gl';
import { Bike, Bus, Car, Flag, Footprints } from 'lucide-react';
import { BACK_WATCH, watchIdle } from '../lib/recenter.js';
import { EMPTY, circleOf, createMap, lineOf } from '../lib/mapStyle.js';

export const ICON = { carro: Car, moto: Bike, onibus: Bus, ape: Footprints, destino: Flag };

// marker: { id, lat, lng, icon, photo, label, off }. A foto entra no lugar do ícone. area: círculo { lat, lng, radius }. onPick: tocar no mapa escolhe um ponto.
// live: o ponto anda, então o mapa volta a ele sozinho depois de um tempo sem mexer.
// look: { lat, lng, zoom } leva o mapa até lá, mesmo que a pessoa já tenha mexido nele
export default function Map({ markers = [], area, trail, look, live = false, color = '#1B1840', onPick, label = 'Mapa' }) {
  const box = useRef(null);
  const map = useRef(null);
  const pins = useRef({});
  const pick = useRef(onPick);
  pick.current = onPick;
  const idle = useRef(null);
  const moved = useRef(false); // a pessoa mexeu no mapa: para de centralizar sozinho
  const [free, setFree] = useState(false);
  const [holders, setHolders] = useState({});
  const [failed, setFailed] = useState(false);

  const fit = (animate = true) => {
    const bounds = new LngLatBounds();
    markers.forEach((m) => bounds.extend([m.lng, m.lat]));
    if (area) circleOf({ ...area, radius: area.radius * 1.2 }).geometry.coordinates[0].forEach((c) => bounds.extend(c));
    if (!bounds.isEmpty()) map.current?.fitBounds(bounds, { padding: 44, maxZoom: 16, animate });
  };
  const latest = useRef(fit);
  latest.current = fit;
  const center = useRef(null);
  center.current = () => { idle.current?.reset(); moved.current = false; setFree(false); fit(); };

  useEffect(() => {
    let m;
    try { m = createMap(box.current, { area: color, lines: { percurso: { color, width: 5, opacity: 0.8 } }, dragRotate: false, pitchWithRotate: false, touchPitch: false }); } catch { setFailed(true); return undefined; }
    map.current = m;
    m.touchZoomRotate.disableRotation();
    m.addControl(new NavigationControl({ showCompass: false }), 'top-left');
    m.on('click', (e) => pick.current?.({ lat: e.lngLat.lat, lng: e.lngLat.wrap().lng }));
    idle.current = watchIdle({ map: m, el: box.current, ms: live && !onPick ? BACK_WATCH : 0, onAway: () => { moved.current = true; setFree(true); }, onBack: () => center.current(), onTap: () => { if (live) center.current(); } });
    // Dentro de uma janela, o tamanho só existe depois que ela abre
    m.on('resize', () => { if (!moved.current) latest.current(false); });
    return () => { idle.current.stop(); m.remove(); map.current = null; pins.current = {}; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const key = JSON.stringify([markers.map((m) => [m.id, m.lat, m.lng]), area, trail?.length]);
  useEffect(() => {
    if (!map.current) return;
    const p = pins.current;
    const seen = new Set(markers.map((m) => m.id));
    for (const id of Object.keys(p)) if (!seen.has(id)) { p[id].marker.remove(); delete p[id]; }
    for (const m of markers) {
      if (p[m.id]) { p[m.id].marker.setLngLat([m.lng, m.lat]); continue; }
      // O desenho vem do React (portal), então nomes nunca viram HTML
      const el = document.createElement('div');
      el.className = 'map-pin';
      p[m.id] = { el, marker: new Marker({ element: el }).setLngLat([m.lng, m.lat]).addTo(map.current) };
    }
    setHolders(Object.fromEntries(Object.entries(p).map(([id, x]) => [id, x.el])));
    map.current.draw('area', area ? circleOf(area) : EMPTY);
    map.current.draw('percurso', trail ? lineOf(trail.map((x) => [x.lng, x.lat])) : EMPTY);
    if (!moved.current && !(live && idle.current.busy())) fit();
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { if (look) map.current?.jumpTo({ center: [look.lng, look.lat], zoom: look.zoom }); }, [look]);

  if (failed) return <p role="alert" className="error">Este aparelho não conseguiu abrir o mapa.</p>;
  return (
    <div className="map-wrap">
      <div ref={box} className={onPick ? 'map picking' : 'map'} role="application" aria-label={label} />
      {free && !onPick && <button type="button" className="btn map-center" onClick={() => center.current()}>Centralizar</button>}
      {markers.map((m) => {
        const Icon = ICON[m.icon] || Flag;
        return holders[m.id] && createPortal(<span className={m.off ? 'pin off' : 'pin'} style={{ background: m.icon === 'destino' ? '#1B1840' : color }}>{m.photo ? <img className="avatar" src={m.photo} alt="" /> : <Icon aria-hidden size={22} />}{m.label && <em>{m.label}</em>}</span>, holders[m.id], m.id);
      })}
    </div>
  );
}
