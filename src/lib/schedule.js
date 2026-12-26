import { today } from './scope.js';

export const DAYS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
export const EVERY_DAY = [0, 1, 2, 3, 4, 5, 6];
export const hourOf = (iso) => new Date(iso).toTimeString().slice(0, 5);
export const dayOf = (iso) => new Date(iso).toLocaleDateString('sv');
export const toIso = (day, time) => new Date(`${day}T${time}:00`).toISOString();

export const daysText = (days) => (days.length === 7 ? 'Todo dia' : days.join() === '1,2,3,4,5' ? 'Dias úteis' : days.map((d) => DAYS[d]).join(', '));

// Próximo envio de uma repetição. O banco faz a mesma conta (set_send_at, 030)
export function nextAt(days, time, now = new Date()) {
  for (let i = 0; i <= 7; i++) {
    const d = new Date(now); d.setDate(d.getDate() + i);
    const at = new Date(`${d.toLocaleDateString('sv')}T${time}:00`);
    if (days.includes(at.getDay()) && at > now) return at.toISOString();
  }
  return null;
}

export function whenText({ send_at, days }) {
  if (days) return `${daysText(days)}, às ${hourOf(send_at)}`;
  const day = dayOf(send_at);
  const year = day.slice(0, 4) === today().slice(0, 4) ? undefined : 'numeric';
  const name = day === today() ? 'Hoje' : day === today(1) ? 'Amanhã' : new Date(`${day}T12:00`).toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year });
  return `${name}, às ${hourOf(send_at)}`;
}

// Atalhos do formulário: só os que ainda não passaram
export function shortcuts(now = new Date()) {
  const soon = new Date(now.getTime() + 3600000);
  return [['Em 1 hora', soon.toLocaleDateString('sv'), soon.toTimeString().slice(0, 5)], ['Hoje, 20:00', today(), '20:00'], ['Amanhã, 08:00', today(1), '08:00']]
    .filter(([, d, t]) => new Date(`${d}T${t}:00`) > now);
}
