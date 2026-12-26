// Contas do relógio, sem tela nem banco (tests/clock.test.js)
export const ms = (iso) => new Date(iso).getTime();
export const forMe = (r, me) => (r.owner_id === me ? r.for_me : r.other_id === me && !r.other_off);
export const pad = (n) => String(n).padStart(2, '0');
// 90061 → "25:01:01"; menos de uma hora, "05:09"
export function clockText(seconds) {
  const s = Math.max(0, Math.round(seconds)), h = Math.floor(s / 3600);
  return `${h ? `${h}:` : ''}${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}`;
}
// "em 7 h e 20 min"
export function untilText(iso, now = Date.now()) {
  const min = Math.max(1, Math.ceil((ms(iso) - now) / 60000)), d = Math.floor(min / 1440), h = Math.floor(min / 60) % 24, m = min % 60;
  return `em ${[d && `${d} ${d === 1 ? 'dia' : 'dias'}`, h && `${h} h`, !d && m && `${m} min`].filter(Boolean).join(' e ')}`;
}
export const leftOf = (t, now = Date.now()) => (t.ends_at ? Math.max(0, (ms(t.ends_at) - now) / 1000) : t.left_s ?? t.seconds);

// Cronômetro: fica só neste aparelho e continua contando com o app fechado. Tempos em milissegundos
export const watchTotal = (w, now = Date.now()) => w.before + (w.since ? now - w.since : 0);
export const watchText = (t) => { const c = Math.floor(t / 10); return `${clockText(Math.floor(c / 100))},${pad(c % 100)}`; };
export const lapsOf = (laps) => laps.map((at, i) => ({ n: i + 1, at, time: at - (laps[i - 1] || 0) }));
