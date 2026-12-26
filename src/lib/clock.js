import { createContext, createElement, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { api, supabase } from './api.js';
import { hasRealtime } from './chat.js';
import { forMe, ms } from './clockMath.js';

const Clock = createContext(null);
export const useClock = () => useContext(Clock);

// Alarmes, temporizadores e o que está tocando, para o app todo: toca em qualquer tela
export function ClockProvider({ userId, children }) {
  const [data, setData] = useState({ alarms: null, timers: null, rings: [] });
  const [error, setError] = useState('');
  const [ringing, setRinging] = useState([]);
  const last = useRef(0);
  const answered = useRef(new Set()); // respondidos sem internet: o banco ainda vai saber

  const answer = useCallback(async (ring, snooze) => {
    const key = `${ring.source_id}|${ms(ring.due_at)}`;
    const later = new Date(Date.now() + ring.snooze * 60000).toISOString();
    setData((d) => ({ ...d, rings: snooze ? d.rings.map((r) => (r.id === ring.id ? { ...r, ring_at: later } : r)) : d.rings.filter((r) => r.id !== ring.id) }));
    navigator.serviceWorker?.getRegistration().then((reg) => reg?.getNotifications({ tag: `toque-${ring.id}` })).then((all) => all?.forEach((n) => n.close())).catch(() => {});
    if (ring.local) { answered.current.add(key); return; }
    try { await api.rpc('ring_answer', { p_id: ring.id, p_snooze: snooze }); } catch { if (!snooze) answered.current.add(key); }
  }, []);

  const refresh = useCallback(async () => {
    last.current = Date.now();
    try {
      const rings = await api.rpc('clock_tick');
      const [alarms, timers] = await Promise.all([api.list('alarms', ['at', true]), api.list('timers', ['created_at', true])]);
      const done = rings.filter((r) => answered.current.has(`${r.source_id}|${ms(r.due_at)}`));
      done.forEach((r) => api.rpc('ring_answer', { p_id: r.id, p_snooze: false }).catch(() => {}));
      setData({ alarms, timers, rings: rings.filter((r) => !done.includes(r)) });
      setError('');
    } catch (e) {
      // Sem internet: toca com o que a tela já sabe
      setData((d) => {
        const known = new Set([...answered.current, ...d.rings.map((r) => `${r.source_id}|${ms(r.due_at)}`)]);
        const due = [...(d.alarms || []).filter((a) => a.active && a.next_at).map((a) => [a, 'alarm', a.next_at]), ...(d.timers || []).filter((t) => t.ends_at).map((t) => [t, 'timer', t.ends_at])]
          .filter(([r, , at]) => forMe(r, userId) && ms(at) <= Date.now() && ms(at) > Date.now() - 600000 && !known.has(`${r.id}|${ms(at)}`))
          .map(([r, kind, at]) => ({ id: crypto.randomUUID(), local: true, kind, source_id: r.id, label: r.label, sound: r.sound, snooze: r.snooze || 1, due_at: at, ring_at: at }));
        return due.length ? { ...d, rings: [...d.rings, ...due] } : d;
      });
      setError(e.message);
    }
  }, [userId]);

  useEffect(() => {
    refresh();
    const back = () => { if (!document.hidden) refresh(); };
    document.addEventListener('visibilitychange', back);
    window.addEventListener('online', back);
    const poll = setInterval(() => { if (!document.hidden && Date.now() - last.current > (hasRealtime ? 120000 : 15000)) refresh(); }, 5000);
    let wait = null;
    const soon = () => { clearTimeout(wait); wait = setTimeout(refresh, 300); };
    const channel = hasRealtime && ['alarms', 'timers', 'rings'].reduce((c, table) => c.on('postgres_changes', { event: '*', schema: 'public', table }, soon), supabase.channel('relogio')).subscribe();
    return () => { clearInterval(poll); clearTimeout(wait); document.removeEventListener('visibilitychange', back); window.removeEventListener('online', back); if (channel) supabase.removeChannel(channel); };
  }, [refresh]);

  // Acorda na hora do próximo toque e separa o que toca agora do que foi adiado
  useEffect(() => {
    const now = Date.now();
    setRinging(data.rings.filter((r) => ms(r.ring_at) <= now + 50));
    const due = [...(data.alarms || []).filter((a) => a.active && a.next_at && forMe(a, userId)).map((a) => ms(a.next_at)), ...(data.timers || []).filter((t) => t.ends_at).map((t) => ms(t.ends_at))];
    const next = Math.min(...due, Infinity), back = Math.min(...data.rings.map((r) => ms(r.ring_at)).filter((x) => x > now + 50), Infinity);
    const timers = [];
    // Já passou e continua ali: relógio do aparelho adiantado ou sem internet. Espera um pouco antes de insistir
    if (next < Infinity) timers.push(setTimeout(refresh, Math.min(Math.max(next - now, last.current + 2000 - now, 0) + 30, 2 ** 31 - 1)));
    if (back < Infinity) timers.push(setTimeout(() => setData((d) => ({ ...d })), Math.min(back - now + 30, 2 ** 31 - 1)));
    return () => timers.forEach(clearTimeout);
  }, [data, refresh, userId]);

  const value = useMemo(() => ({ ...data, ringing, error, refresh, answer }), [data, ringing, error, refresh, answer]);
  return createElement(Clock.Provider, { value }, children);
}
