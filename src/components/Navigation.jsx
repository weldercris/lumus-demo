import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Marker } from 'maplibre-gl';
import { ArrowUp, CornerUpLeft, CornerUpRight, Flag, LocateFixed, Navigation as Arrow, RotateCw, Share2, Undo2, X } from 'lucide-react';
import { VEHICLES, fmtMeters, fmtSpan, gps, locate, meters, useLocationShare } from '../lib/location.js';
import { ahead, findRoute, follow, instruction } from '../lib/route.js';
import { EMPTY, circleOf, createMap, lineOf } from '../lib/mapStyle.js';
import { useSession } from '../session.js';

const LAST = 'lumus-veiculo';
const OFF_ROUTE = 50; // metros fora do caminho para procurar outro
const RETRY = 15000;
const DOOR = 40; // só aqui a rota termina, mesmo que o lugar conte a chegada de mais longe
const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function turnIcon({ type, modifier = '' }) {
  if (type === 'arrive') return Flag;
  if (type === 'roundabout' || type === 'rotary') return RotateCw;
  if (modifier === 'uturn') return Undo2;
  return modifier.includes('left') ? CornerUpLeft : modifier.includes('right') ? CornerUpRight : ArrowUp;
}

// Tela cheia com o caminho até o destino. dest: { name, lat, lng, radius }. A posição não sai do aparelho,
// a não ser o começo do caminho (serviço de rotas) e quando a pessoa compartilha o trajeto
export default function Navigation({ dest, onClose }) {
  const { partner } = useSession();
  const { mine, sharing, problem, start } = useLocationShare();
  const [vehicle, setVehicle] = useState(() => mine?.vehicle || localStorage.getItem(LAST) || 'carro');
  const [pos, setPos] = useState(null);
  const [route, setRoute] = useState(null);
  const [state, setState] = useState(null); // onde está no caminho
  const [arrived, setArrived] = useState(false);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [shared, setShared] = useState(Boolean(mine)); // depois do fim, não oferece de novo nesta rota
  const [free, setFree] = useState(false);
  const [holders, setHolders] = useState(null);
  const dialog = useRef(null);
  const box = useRef(null);
  const gl = useRef(null); // { map, puck, shown }
  const latest = useRef(null);
  latest.current = pos;
  const track = useRef({ along: null, off: 0, asked: 0, turn: 0 });
  const following = useRef(true);

  useEffect(() => { dialog.current.showModal(); }, []);

  useEffect(() => {
    let map;
    try { map = createMap(box.current, { lines: { rota: { color: '#2B44B8', width: 13 } }, center: [dest.lng, dest.lat], zoom: 15 }); } catch { setError('Este aparelho não conseguiu abrir o mapa.'); return undefined; }
    const flag = document.createElement('div'); flag.className = 'map-pin';
    const me = document.createElement('div'); me.className = 'map-pin';
    new Marker({ element: flag }).setLngLat([dest.lng, dest.lat]).addTo(map);
    gl.current = { map, puck: new Marker({ element: me, rotationAlignment: 'map', pitchAlignment: 'map' }), shown: null, frame: 0 };
    map.draw('area', circleOf(dest));
    map.on('movestart', (e) => { if (e.originalEvent) { following.current = false; setFree(true); } });
    setHolders({ flag, me });
    return () => { cancelAnimationFrame(gl.current.frame); map.remove(); gl.current = null; };
  }, [dest]);

  // GPS e tela acesa enquanto a rota está aberta
  useEffect(() => {
    let on = true, watch = null, lock = null;
    const read = ({ coords: c }) => { if (!on) return; if (!latest.current) setNote(''); setPos({ lat: c.latitude, lng: c.longitude, accuracy: c.accuracy, heading: c.speed > 1 ? c.heading : null }); };
    const begin = async () => {
      if (document.hidden) return;
      if (watch !== null) gps.clear(watch);
      watch = gps.watch(read, () => {}, { enableHighAccuracy: true, maximumAge: 1000 });
      try { const l = await navigator.wakeLock?.request('screen'); if (on) { lock?.release().catch(() => {}); lock = l; } else l?.release(); } catch { /* sem suporte ou bateria fraca */ }
    };
    locate(10000).then(read).catch((e) => { if (on) setNote(e.message); });
    begin();
    document.addEventListener('visibilitychange', begin);
    return () => { on = false; document.removeEventListener('visibilitychange', begin); if (watch !== null) gps.clear(watch); gps.drive?.(null); lock?.release().catch(() => {}); };
  }, []);

  const ask = useCallback(async (from, by) => {
    const t = track.current; const turn = ++t.turn;
    t.asked = Date.now(); t.off = 0;
    try {
      const r = await findRoute(from, dest, by);
      if (turn !== track.current.turn || !gl.current) return;
      t.along = null; setRoute(r); setError(''); gps.drive?.(r.line);
    } catch { if (turn === track.current.turn && gl.current) setError('Não consegui traçar o caminho agora. Tento de novo em instantes.'); }
  }, [dest]);

  // Leva a seta e a câmera até a posição nova, sem pulos
  const glide = useCallback((to) => {
    const g = gl.current; if (!g) return;
    cancelAnimationFrame(g.frame);
    const from = g.shown || to; const began = performance.now(); const span = g.shown && !calm() ? 900 : 0;
    const spin = ((to.bearing - from.bearing + 540) % 360) - 180;
    if (!g.shown) { g.puck.setLngLat([to.lng, to.lat]).addTo(g.map); }
    const draw = (now) => {
      const k = span ? Math.min(1, Math.max(0, (now - began) / span)) : 1;
      g.shown = { lng: from.lng + (to.lng - from.lng) * k, lat: from.lat + (to.lat - from.lat) * k, bearing: from.bearing + spin * k };
      g.puck.setLngLat([g.shown.lng, g.shown.lat]).setRotation(g.shown.bearing);
      // A seta fica na parte de baixo, para sobrar rua à frente
      if (following.current) g.map.jumpTo({ center: [g.shown.lng, g.shown.lat], bearing: g.shown.bearing, pitch: 55, zoom: 17, padding: { top: box.current.clientHeight * 0.4, bottom: 0, left: 0, right: 0 } });
      if (k < 1) g.frame = requestAnimationFrame(draw);
    };
    draw(began);
  }, []);

  useEffect(() => {
    if (!pos || arrived) return;
    const t = track.current;
    const stop = () => { setArrived(true); track.current.turn++; gl.current?.map.draw('rota', EMPTY); glide({ lat: pos.lat, lng: pos.lng, bearing: gl.current.shown?.bearing ?? 0 }); };
    if (pos.accuracy <= 100 && meters(pos, dest) <= DOOR) { stop(); return; }
    const waited = Date.now() - t.asked > RETRY;
    if (!route) { if (!t.asked || waited) ask(pos, vehicle); glide({ ...pos, bearing: pos.heading ?? 0 }); return; }
    const f = follow(route, pos, t.along);
    if (pos.accuracy <= 100 && f.off <= DOOR && route.total - f.along <= 20) { stop(); return; } // a rua acaba antes do ponto
    const wrongWay = vehicle !== 'ape' && pos.heading !== null && Math.abs(((pos.heading - f.bearing + 540) % 360) - 180) > 120;
    const out = wrongWay || f.off > Math.max(OFF_ROUTE, Math.min(pos.accuracy, 150));
    t.off = out ? t.off + 1 : 0;
    if (t.off >= 2 && waited) ask(pos, vehicle);
    if (!out) {
      t.along = f.along;
      gl.current?.map.draw('rota', lineOf([[f.lng, f.lat], ...route.line.slice(f.index)]));
    }
    setState({ ...ahead(route, f.along), out });
    glide(out ? { lat: pos.lat, lng: pos.lng, bearing: pos.heading ?? gl.current?.shown?.bearing ?? 0 } : f);
  }, [pos, route, arrived, vehicle, dest, ask, glide]);

  // Sem leitura nova do GPS (parado), a tentativa também precisa acontecer
  useEffect(() => {
    if (!error || arrived) return undefined;
    const timer = setInterval(() => { if (latest.current && Date.now() - track.current.asked > RETRY) ask(latest.current, vehicle); }, 3000);
    return () => clearInterval(timer);
  }, [error, arrived, vehicle, ask]);

  const change = (v) => { setVehicle(v); localStorage.setItem(LAST, v); setRoute(null); setState(null); track.current.along = null; if (pos) ask(pos, v); };
  const share = async () => { setBusy(true); setNote(''); try { await start(dest, vehicle, pos); setShared(true); } catch (e) { setNote(e.message); } setBusy(false); };
  const center = () => { following.current = true; setFree(false); if (gl.current?.shown) glide(gl.current.shown); };
  const name = partner?.name || 'a outra pessoa';
  const Turn = state && turnIcon(state.next);
  return (
    <dialog ref={dialog} className="nav" onClose={onClose} aria-label={`Rota até ${dest.name}`}>
      <div ref={box} className="nav-map" role="application" aria-label={`Mapa da rota até ${dest.name}`} />
      <div className="nav-top">
        {arrived ? <><Flag aria-hidden size={34} /><p role="status"><strong>Você chegou</strong><span>{dest.name}</span></p></>
          : state && !state.out ? <><Turn aria-hidden size={38} /><p><strong>{fmtMeters(state.distance)}</strong><span>{instruction(state.next)}</span></p></>
            : <><Arrow aria-hidden size={30} /><p role="status"><strong>{state?.out ? 'Fora do caminho' : pos ? 'Traçando o caminho…' : 'Procurando você…'}</strong><span>{state?.out ? 'Procurando outro caminho' : dest.name}</span></p></>}
      </div>
      {free && !arrived && <button type="button" className="btn nav-center" onClick={center}><LocateFixed aria-hidden size={20} /> Centralizar</button>}
      <div className="nav-foot">
        <div className="nav-info">
          <p>{state && !arrived ? <><strong>{fmtSpan(state.seconds * 1000)}</strong><span>{fmtMeters(state.left)} · chega às {new Date(Date.now() + state.seconds * 1000).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</span></>
            : <><strong>{dest.name}</strong><span>{pos && !arrived ? `${fmtMeters(meters(pos, dest))} em linha reta` : ''}</span></>}</p>
          {!arrived && <select aria-label="Como você vai" value={vehicle} disabled={Boolean(mine) || busy} onChange={(e) => change(e.target.value)}>{VEHICLES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>}
        </div>
        {vehicle === 'onibus' && !arrived && <small>Caminho e tempo calculados como se fosse de carro.</small>}
        {(error || note || (sharing && problem)) && !arrived && <p role="alert" className="error">{error || note || problem}</p>}
        {shared && !mine && !busy && !arrived && <p role="status" className="muted">O compartilhamento terminou.</p>}
        {sharing && !arrived && <p role="status" className="nav-live"><Share2 aria-hidden size={18} /> Compartilhando com {name}</p>}
        <div className="nav-actions">
          {!mine && !shared && !arrived && <button type="button" className="btn lime" disabled={busy || !pos} onClick={share}><Share2 aria-hidden size={18} /> {busy ? 'Compartilhando…' : `Compartilhar com ${name}`}</button>}
          <button type="button" className="btn ghost" onClick={() => dialog.current.close()}><X aria-hidden size={18} /> {arrived ? 'Fechar' : 'Sair da rota'}</button>
        </div>
      </div>
      {holders && createPortal(<span className="pin" style={{ background: '#1B1840' }}><Flag aria-hidden size={22} /></span>, holders.flag)}
      {holders && createPortal(<span className="puck"><Arrow aria-hidden size={34} fill="currentColor" /></span>, holders.me)}
    </dialog>
  );
}
