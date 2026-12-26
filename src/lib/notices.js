import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { api, isDemo, supabase } from './api.js';

const CHANGED = 'lumus-avisos';
export const noticesChanged = () => window.dispatchEvent(new Event(CHANGED));

// Mensagens têm contador próprio
const NOT_CHAT = 'url.is.null,url.not.like./mensagens*';
const unreadHere = (n) => !n.read_at && !n.url?.startsWith('/mensagens');

async function countUnread() {
  if (isDemo) return (await api.list('notifications')).filter(unreadHere).length;
  const { count, error } = await supabase.from('notifications').select('id', { count: 'exact', head: true }).is('read_at', null).or(NOT_CHAT);
  if (error) throw error;
  return count;
}

export async function markAllRead() {
  const read_at = new Date().toISOString();
  if (isDemo) await Promise.all((await api.list('notifications')).filter(unreadHere).map((n) => api.update('notifications', n.id, { read_at })));
  else {
    const { error } = await supabase.from('notifications').update({ read_at }).is('read_at', null).or(NOT_CHAT);
    if (error) throw error;
  }
  noticesChanged();
}

// Sem id, apaga todos os já lidos
export async function clearNotices(id) {
  if (isDemo) await Promise.all((await api.list('notifications')).filter((n) => (id ? n.id === id : n.read_at && !n.url?.startsWith('/mensagens'))).map((n) => api.remove('notifications', n.id)));
  else await api.rpc('clear_notices', id ? { p_id: id } : {});
  noticesChanged();
}

// Avisos não lidos para o menu: confere ao trocar de tela, ao voltar ao app e a cada minuto
export function useUnreadNotices(enabled) {
  const { pathname } = useLocation();
  const [count, setCount] = useState(0);
  useEffect(() => {
    if (!enabled) return undefined;
    let last = 0;
    const load = () => {
      if (document.hidden) return;
      const turn = ++last;
      countUnread().then((n) => { if (turn === last) setCount(n); }).catch(() => {}); // sem internet: fica o último número
    };
    load();
    const timer = setInterval(load, 60000);
    window.addEventListener(CHANGED, load);
    document.addEventListener('visibilitychange', load);
    return () => { last = -1; clearInterval(timer); window.removeEventListener(CHANGED, load); document.removeEventListener('visibilitychange', load); };
  }, [enabled, pathname]);
  return count;
}
