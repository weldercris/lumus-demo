// Contas da agenda. Os horários vêm do banco sem fuso ("2026-12-26T10:00:00") e valem como estão
export const REPEATS = [['none', 'Não repete'], ['daily', 'Todo dia'], ['weekly', 'Toda semana'], ['monthly', 'Todo mês'], ['yearly', 'Todo ano']];
// Minutos antes do começo. Em dia inteiro, o começo é a meia-noite: negativo é no próprio dia
export const REMINDERS = [[0, 'Na hora'], [10, '10 min antes'], [30, '30 min antes'], [60, '1 hora antes'], [120, '2 horas antes'], [1440, '1 dia antes'], [10080, '1 semana antes']];
export const DAY_REMINDERS = [[-480, 'No dia, às 8h'], [360, 'Na véspera, às 18h'], [2400, '2 dias antes, às 8h'], [9600, '1 semana antes, às 8h']];
export const EVENT_ICONS = ['calendario', 'coracao', 'encontro', 'casal', 'comida', 'cinema', 'bolo', 'festa', 'medico', 'profissional', 'igreja', 'treino', 'viagem', 'casa'];

const pad = (n) => String(n).padStart(2, '0');
export const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const fromDay = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
export const addDays = (s, n) => { const d = fromDay(s); d.setDate(d.getDate() + n); return iso(d); };
const span = (a, b) => Math.round((Date.UTC(...ymd(b)) - Date.UTC(...ymd(a))) / 86400000);
const ymd = (s) => { const [y, m, d] = s.split('-').map(Number); return [y, m - 1, d]; };

// Vezes em que o evento aparece entre dois dias. Mês sem o dia 31 é pulado, como no banco e no Google
export function occurrences(event, from, to) {
  const start = event.starts_at.slice(0, 10);
  const length = span(start, event.ends_at.slice(0, 10));
  const last = event.until && event.until < to ? event.until : to;
  const out = [];
  const add = (day) => { if (day <= last && addDays(day, length) >= from) out.push({ event, day, end: addDays(day, length) }); };
  if (event.recurrence === 'none') { if (start <= to) add(start); return out; }
  if (['daily', 'weekly'].includes(event.recurrence)) {
    const step = event.recurrence === 'daily' ? 1 : 7;
    const skip = Math.max(0, Math.floor((span(start, from) - length) / step));
    for (let day = addDays(start, skip * step); day <= last; day = addDays(day, step)) add(day);
    return out;
  }
  const [y, m, d] = ymd(start);
  const step = event.recurrence === 'monthly' ? 1 : 12;
  for (let n = 0; ; n += step) {
    const date = new Date(y, m + n, d);
    if (iso(new Date(y, m + n, 1)) > last) return out;
    if (date.getDate() === d) add(iso(date));
  }
}

// Por dia: { '2026-12-26': [vezes] }, com os de dia inteiro primeiro
export function byDay(events, from, to) {
  const days = {};
  for (const o of events.flatMap((e) => occurrences(e, from, to))) {
    for (let day = o.day < from ? from : o.day; day <= o.end && day <= to; day = addDays(day, 1)) (days[day] ||= []).push(o);
  }
  const key = ({ event }) => (event.all_day ? '' : event.starts_at.slice(11));
  for (const list of Object.values(days)) list.sort((a, b) => key(a).localeCompare(key(b)) || a.event.title.localeCompare(b.event.title));
  return days;
}

const short = (s) => s.split('-').reverse().slice(0, 2).join('/');
export function timeText({ event: e, day, end }) {
  const [a, b] = [e.starts_at.slice(11, 16), e.ends_at.slice(11, 16)];
  if (e.all_day) return day === end ? 'Dia inteiro' : `De ${short(day)} a ${short(end)}`;
  if (day !== end) return `De ${short(day)}, ${a}, a ${short(end)}, ${b}`;
  return a === b ? a : `${a} às ${b}`;
}

// Abre o Google Agenda com tudo preenchido, sem API: a pessoa só toca em Salvar
export function googleLink(e) {
  const flat = (s) => s.slice(0, 19).replace(/[-:]/g, '');
  const dates = e.all_day ? `${flat(e.starts_at).slice(0, 8)}/${addDays(e.ends_at.slice(0, 10), 1).replace(/-/g, '')}` : `${flat(e.starts_at)}/${flat(e.ends_at)}`;
  const q = new URLSearchParams({ action: 'TEMPLATE', text: e.title, dates, ctz: 'America/Sao_Paulo' });
  if (e.notes) q.set('details', e.notes);
  if (e.location) q.set('location', e.location);
  if (e.recurrence !== 'none') q.set('recur', rrule(e));
  return `https://calendar.google.com/calendar/render?${q}`;
}
// Com horário, o fim da repetição precisa estar em UTC: fim do dia em Brasília são 02:59:59 do dia seguinte
const rrule = (e) => `RRULE:FREQ=${e.recurrence.toUpperCase()}${e.until ? `;UNTIL=${e.all_day ? e.until.replace(/-/g, '') : `${addDays(e.until, 1).replace(/-/g, '')}T025959Z`}` : ''}`;
