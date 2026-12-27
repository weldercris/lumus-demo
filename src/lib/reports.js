// Avisos do caminho no banco (road_reports). O que se marca entra primeiro numa fila deste aparelho e sai dela quando o banco confirma:
// sem internet, nada se perde. Guarda só o ponto e a hora, nunca o percurso
import { useEffect, useState } from 'react';
import { api } from './api.js';
import { endOf, isOpen } from './reportMath.js';

export * from './reportMath.js';

const TABLE = 'road_reports';
const EVENT = 'lumus-avisos-caminho';
const AGAIN = 60000; // busca de novo: a outra pessoa pode ter marcado algo
const WAIT = 15000; // com sinal ruim, o pedido fica pendurado
const GONE = 'PGRST116'; // já não existe
const OFFLINE = 'Sem internet. Tente de novo quando a conexão voltar.';

const known = {}; // { pessoa: linhas do banco }, enquanto o app está aberto
const held = {}; // a fila, quando o aparelho não deixa guardar
const queue = (user) => { try { return JSON.parse(localStorage.getItem(`${EVENT}-${user}`)) || []; } catch { return held[user] || []; } };
function keep(user, rows) {
  held[user] = rows;
  try { if (rows.length) localStorage.setItem(`${EVENT}-${user}`, JSON.stringify(rows)); else localStorage.removeItem(`${EVENT}-${user}`); } catch { /* vale até fechar */ }
  window.dispatchEvent(new Event(EVENT));
}
const setKnown = (user, rows) => { known[user] = rows; window.dispatchEvent(new Event(EVENT)); };
const within = (promise) => { let timer; return Promise.race([promise, new Promise((_, no) => { timer = setTimeout(() => no(new Error(OFFLINE)), WAIT); })]).finally(() => clearTimeout(timer)); };
const online = async (promise) => { try { return await within(promise); } catch (e) { throw !e.code && (!navigator.onLine || /fetch|network|load failed/i.test(e.message)) ? new Error(OFFLINE) : e; } };
const clean = (note) => note?.trim() || null;

// O que se sabe agora, do mais novo para o mais antigo: o do banco e o que ainda espera para ir (pending)
export function knownReports(user) {
  const mine = queue(user); const ids = new Set(mine.map((r) => r.id));
  const waiting = mine.filter((r) => !r.gone).map(({ saved: _, ...r }) => ({ ...r, owner_id: user, created_at: r.seen_at, expires_at: endOf(r), resolved_at: null, pending: true }));
  return [...waiting, ...(known[user] || []).filter((r) => !ids.has(r.id))].filter((r) => r.resolved_at || isOpen(r));
}

// Manda a fila. Um passo por vez, relendo a cada um: a pessoa pode anotar ou desfazer enquanto envia. Devolve o motivo, se o banco recusou
async function flush(user) {
  const later = new Set(); let refused = '';
  for (;;) {
    const r = queue(user).find((x) => !later.has(x.id));
    if (!r) return refused;
    const { id, kind, note, lat, lng, seen_at } = r;
    const drop = () => keep(user, queue(user).filter((x) => x.id !== id));
    const saved = (row) => keep(user, queue(user).map((x) => (x.id === id ? { ...x, saved: { ...row, note } } : x)));
    try {
      if (r.gone) { await within(api.remove(TABLE, id)).catch((e) => { if (e.code !== GONE) throw e; }); drop(); }
      else if (!r.saved && !isOpen({ expires_at: endOf(r) })) drop(); // venceu esperando
      else if (!r.saved) {
        let row;
        try { row = await within(api.insert(TABLE, { id, kind, note, lat, lng, seen_at })); } catch (e) { if (e.code !== '23505') throw e; }
        saved(row || await within(api.update(TABLE, id, { note }))); // repetido: tinha chegado antes, só faltou a resposta
      } else if (r.saved.note !== note) saved(await within(api.update(TABLE, id, { note })));
      else { known[user] = [r.saved, ...(known[user] || []).filter((x) => x.id !== id)]; drop(); }
    } catch (e) {
      if (!e.code) return refused; // sem internet: fica para a próxima
      // Recusado de vez (regra, licença ou já apagado) sai da fila; outro erro tenta mais tarde
      if (e.code === GONE || /^(22|23|42501)/.test(e.code)) { drop(); if (e.code !== GONE) refused = e.message; } else later.add(id);
    }
  }
}
const sending = {};
export const sendReports = (user) => (sending[user] ||= flush(user).finally(() => { delete sending[user]; }));

const loading = {};
export const loadReports = (user) => (loading[user] ||= (async () => {
  await sendReports(user);
  setKnown(user, await online(api.list(TABLE, ['seen_at', false])));
})().finally(() => { delete loading[user]; }));

// Marca na hora, com ou sem internet. at: { lat, lng }. Devolve a linha; quem quiser saber do envio espera sendReports
export function createReport(user, kind, { lat, lng }) {
  const row = { id: crypto.randomUUID(), kind, note: null, lat, lng, seen_at: new Date().toISOString() };
  keep(user, [...queue(user), row]);
  return row;
}
const patch = async (user, id, data) => {
  const row = await online(api.update(TABLE, id, data));
  setKnown(user, (known[user] || []).map((r) => (r.id === id ? row : r)));
};
export const waits = (user, id) => queue(user).some((r) => r.id === id);
export async function noteReport(user, id, text) {
  const note = clean(text);
  if (!waits(user, id)) return patch(user, id, { note });
  keep(user, queue(user).map((r) => (r.id === id ? { ...r, note } : r)));
  sendReports(user);
  return undefined;
}
// on false: voltou a valer
export const resolveReport = (user, id, on = true) => patch(user, id, { resolved_at: on ? new Date().toISOString() : null });
export async function removeReport(user, id) {
  if (waits(user, id)) { keep(user, queue(user).map((r) => (r.id === id ? { ...r, gone: true } : r))); sendReports(user); return; }
  await online(api.remove(TABLE, id)).catch((e) => { if (e.code !== GONE) throw e; });
  setKnown(user, (known[user] || []).filter((r) => r.id !== id));
}

// { reports, loaded, error }. Busca ao abrir, a cada minuto e quando a internet volta; muda na hora quando algo é marcado aqui
// user vazio: quem não pode ver os avisos (convidado) não busca nada
export function useReports(user) {
  const [reports, setReports] = useState(() => knownReports(user));
  const [loaded, setLoaded] = useState(Boolean(known[user]));
  const [error, setError] = useState('');
  useEffect(() => {
    if (!user) return undefined;
    let on = true;
    const show = () => { const next = knownReports(user); setReports((old) => (JSON.stringify(old) === JSON.stringify(next) ? old : next)); };
    const load = () => { if (!document.hidden) loadReports(user).then(() => on && setError(''), (e) => on && setError(e.message)).finally(() => { if (on) { setLoaded(true); show(); } }); };
    show(); load();
    const timer = setInterval(load, AGAIN);
    window.addEventListener(EVENT, show); window.addEventListener('online', load); document.addEventListener('visibilitychange', load);
    return () => { on = false; clearInterval(timer); window.removeEventListener(EVENT, show); window.removeEventListener('online', load); document.removeEventListener('visibilitychange', load); };
  }, [user]);
  return { reports, loaded, error };
}
