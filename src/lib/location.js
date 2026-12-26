import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { api, isDemo } from './api.js';
import { demoGps } from './demo.js';

export const LocationContext = createContext(null);
export const useLocationShare = () => useContext(LocationContext);

// Escolhas deste aparelho: o notebook em casa não pode responder pela posição do celular na rua
const TRIP = 'lumus-trajeto';
const AUTO = 'lumus-automacoes';
const SEND_EVERY = 5000;
const STILL_EVERY = 20000; // parado: confirma que o sinal continua
const AUTO_EVERY = 60000;
export const LOST_AFTER = 90000; // sem notícia por mais que isso = sem sinal

export const VEHICLES = [['carro', 'Carro'], ['moto', 'Moto'], ['onibus', 'Ônibus'], ['ape', 'A pé']];

const failure = (e) => new Error(e?.code === 1 ? 'O Lumus não tem permissão para usar a sua localização. Libere nas permissões do site, no navegador ou no celular, e tente de novo.'
  : 'Não consegui encontrar a sua localização. Confira se o GPS está ligado.');
// Na demonstração a posição é de mentira: não pede o GPS de ninguém
export const gps = isDemo ? demoGps : {
  watch: (ok, fail, options) => navigator.geolocation?.watchPosition(ok, fail, options) ?? null,
  clear: (id) => navigator.geolocation.clearWatch(id),
};
export const locate = isDemo ? async () => demoGps.read() : (maximumAge = 0) => new Promise((resolve, reject) => {
  if (!navigator.geolocation) return reject(new Error('Este aparelho não informa a localização.'));
  return navigator.geolocation.getCurrentPosition(resolve, (e) => reject(failure(e)), { enableHighAccuracy: true, timeout: 20000, maximumAge });
});

export function meters(a, b) {
  const r = Math.PI / 180;
  const h = Math.sin(((b.lat - a.lat) * r) / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lng - a.lng) * r) / 2) ** 2;
  return 12742000 * Math.asin(Math.min(1, Math.sqrt(h)));
}
export const fmtMeters = (m) => (m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} km`);
export const fmtSpan = (ms) => {
  const min = Math.round(ms / 60000);
  if (min < 1) return 'menos de 1 min';
  return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h${min % 60 ? ` ${min % 60} min` : ''}`;
};

// Fica no app todo: o trajeto continua enviando em qualquer tela, enquanto o Lumus estiver visível
// guest: conta convidada só acompanha o trajeto que recebeu; não envia posição
export function useLocationState(userId, guest = false) {
  const [trips, setTrips] = useState(null);
  const [error, setError] = useState('');
  const [problem, setProblem] = useState(''); // do envio, neste aparelho
  const [tripId, setTripId] = useState(() => localStorage.getItem(TRIP));
  const [auto, setAuto] = useState(() => !guest && localStorage.getItem(AUTO) === '1');

  const refresh = useCallback(async () => {
    try { setTrips(await api.list('trips', ['started_at', false])); setError(''); } catch (e) { setError(e.message); }
  }, []);
  const active = (trips || []).filter((t) => t.status === 'active');
  const mine = active.find((t) => t.owner_id === userId);
  const sharing = Boolean(mine && mine.id === tripId);

  const busy = useRef(false);
  busy.current = active.length > 0;
  useEffect(() => {
    refresh();
    let last = Date.now();
    const timer = setInterval(() => {
      if (document.hidden || Date.now() - last < (busy.current ? 4500 : 29000)) return;
      last = Date.now(); refresh();
    }, 5000);
    const back = () => { if (!document.hidden) refresh(); };
    document.addEventListener('visibilitychange', back);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', back); };
  }, [refresh]);

  const hold = useCallback((id) => {
    if (id) localStorage.setItem(TRIP, id); else localStorage.removeItem(TRIP);
    setTripId(id); setProblem('');
  }, []);
  // O trajeto terminou em outro lugar: este aparelho para de enviar
  const known = trips?.find((t) => t.id === tripId);
  useEffect(() => { if (known && known.status !== 'active') hold(null); }, [known, hold]);

  const send = useCallback(async ({ coords: c }, trip) => {
    const status = await api.rpc('send_position', { p_lat: c.latitude, p_lng: c.longitude, p_accuracy: c.accuracy, p_trip: trip || null });
    if (trip && status !== 'active') await refresh();
    return status;
  }, [refresh]);

  // Trajeto: acompanha o GPS e mantém a tela acesa
  useEffect(() => {
    if (!sharing) return undefined;
    let on = true, watch = null, lock = null, fix = null, sentFix = null, sentAt = 0, sending = false;
    const push = async () => {
      if (!on || sending || document.hidden) return;
      const idle = Date.now() - sentAt;
      if (idle < SEND_EVERY - 500) return;
      sending = true;
      try {
        let next = fix !== sentFix ? fix : null;
        if (!next && idle >= STILL_EVERY) next = await locate(10000);
        if (next && on) { await send(next, tripId); sentFix = next; sentAt = Date.now(); if (on) setProblem(''); }
      } catch (e) { if (on) setProblem(navigator.onLine ? e.message : 'Sem internet. A posição volta a ser enviada quando a conexão voltar.'); }
      sending = false;
    };
    const start = async () => {
      if (document.hidden) return;
      if (watch !== null) gps.clear(watch);
      watch = gps.watch((p) => { fix = p; push(); }, (e) => { if (e.code === 1) setProblem(failure(e).message); }, { enableHighAccuracy: true, maximumAge: 5000 });
      // Sem a trava, a tela apaga e o envio para
      try { const l = await navigator.wakeLock?.request('screen'); if (on) lock = l; else l?.release(); } catch { /* sem suporte ou bateria fraca */ }
    };
    const back = () => { if (!document.hidden) { sentAt = 0; start(); } };
    start();
    const timer = setInterval(push, SEND_EVERY);
    document.addEventListener('visibilitychange', back);
    return () => { on = false; clearInterval(timer); document.removeEventListener('visibilitychange', back); if (watch !== null) gps.clear(watch); lock?.release().catch(() => {}); };
  }, [sharing, tripId, send]);

  // Automações: ao abrir o app e de minuto em minuto. Durante um trajeto, o próprio envio já confere
  const checkPlaces = useCallback(async () => send(await locate(30000)), [send]);
  useEffect(() => {
    if (!auto || sharing || isDemo) return undefined;
    let last = 0;
    const check = () => { if (document.hidden || Date.now() - last < 10000) return; last = Date.now(); checkPlaces().catch(() => {}); };
    check();
    const timer = setInterval(check, AUTO_EVERY);
    document.addEventListener('visibilitychange', check);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', check); };
  }, [auto, sharing, checkPlaces]);

  // at: posição já conhecida (rota aberta). Parado, o aparelho pode demorar a dar uma leitura nova
  const start = async (dest, vehicle, at) => {
    const c = at ? { latitude: at.lat, longitude: at.lng, accuracy: at.accuracy } : (await locate()).coords;
    const id = await api.rpc('start_trip', { p_name: dest.name, p_lat: dest.lat, p_lng: dest.lng, p_radius: dest.radius, p_vehicle: vehicle, p_from_lat: c.latitude, p_from_lng: c.longitude, p_accuracy: c.accuracy });
    hold(id);
    await refresh();
    return id;
  };
  // Trazer o trajeto para este aparelho, por exemplo se foi aberto em outro
  const resume = async () => { const p = await locate(); hold(mine.id); await send(p, mine.id); await refresh(); };
  const end = async () => { await api.rpc('end_trip', { p_id: mine.id }); hold(null); await refresh(); };
  const remove = async (id) => { await api.remove('trips', id); await refresh(); };
  const toggleAuto = async (on) => {
    if (on) await checkPlaces(); // pede a permissão e registra onde a pessoa está agora
    localStorage.setItem(AUTO, on ? '1' : '0');
    setAuto(on);
  };
  return { trips, refresh, error, problem, active, mine, sharing, auto, start, resume, end, remove, toggleAuto, checkPlaces };
}
