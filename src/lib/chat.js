import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { api, isDemo, supabase } from './api.js';
import { audioText, extOf, forgetAudio, keepAudio } from './audio.js';
import { fileText } from './files.js';

export const ChatContext = createContext(null);
export const useChat = () => useContext(ChatContext);

const PAGE = 100;
// O ambiente local não tem o serviço de tempo real; lá a tela só consulta
export const hasRealtime = !isDemo && !/\/\/localhost/.test(import.meta.env.VITE_SUPABASE_URL || '');

async function fetchPage(before) {
  if (isDemo) return before ? [] : api.list('messages');
  let q = supabase.from('messages').select('*').order('created_at', { ascending: false }).limit(PAGE);
  if (before) q = q.lt('created_at', before);
  const { data, error } = await q;
  if (error) throw error;
  return data;
}
// Sem PostgREST no modo demonstração, apaga uma a uma
async function removeRows(rows) {
  // O arquivo primeiro: se algo falhar, a mensagem continua ali para tentar de novo e nenhum arquivo fica esquecido
  for (const [bucket, key] of [['chat-audio', 'audio_path'], ['chat-files', 'file_path']]) {
    const paths = rows.map((m) => m[key]).filter(Boolean);
    if (paths.length) { await api.removeMedia(bucket, paths); forgetAudio(paths); }
  }
  const ids = rows.map((m) => m.id);
  if (isDemo) { for (const id of ids) await api.remove('messages', id); return; }
  for (let i = 0; i < ids.length; i += 100) {
    const { error } = await supabase.from('messages').delete().in('id', ids.slice(i, i + 100));
    if (error) throw error;
  }
}
const merge = (old, fresh) => [...new Map([...(old || []), ...fresh].map((m) => [m.id, m])).values()].sort((a, b) => a.created_at.localeCompare(b.created_at));

// Apagar uma mensagem tira também a citação dela nas respostas, como no banco
const without = (list, gone) => list?.filter((m) => !gone(m.id)).map((m) => (m.reply_to && gone(m.reply_to) ? { ...m, reply_to: null } : m));
const replying = (id) => (id ? { reply_to: id } : {});

// Conversa carregada uma vez para o app todo: a tela usa a lista e o menu usa o número de não lidas
export function useChatState(userId) {
  const [messages, setMessages] = useState(null);
  const [more, setMore] = useState(false);
  const [error, setError] = useState('');
  const live = useRef(false);
  const known = useRef([]);
  known.current = messages || [];
  const [quotes, setQuotes] = useState({}); // mensagens respondidas que ainda não estão na tela, por id
  const asked = useRef(new Set());

  const refresh = useCallback(async () => {
    const before = new Set(known.current.map((m) => m.id));
    try {
      const rows = await fetchPage();
      const got = new Set(rows.map((m) => m.id));
      const since = rows.length === PAGE ? rows.at(-1).created_at : '';
      // O que já estava na tela e não veio mais foi apagado. O que chegou durante a consulta fica
      const gone = (m) => before.has(m.id) && !got.has(m.id) && m.created_at > since;
      setMessages((old) => { if (!old) setMore(rows.length === PAGE); const out = new Set(old?.filter(gone).map((m) => m.id)); return merge(without(old, (id) => out.has(id)), rows); });
      setError('');
    } catch (e) { setError(e.message); }
  }, []);

  useEffect(() => {
    refresh();
    let last = Date.now();
    // Sem tempo real, confere a cada 5 s; com ele, de minuto em minuto por garantia
    const timer = setInterval(() => {
      if (document.hidden || Date.now() - last < (live.current ? 60000 : 4500)) return;
      last = Date.now(); refresh();
    }, 5000);
    const back = () => { if (!document.hidden) refresh(); };
    document.addEventListener('visibilitychange', back);
    const channel = hasRealtime && supabase.channel('mensagens')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'messages' }, ({ eventType, new: row, old: del }) => (eventType === 'DELETE' ? setMessages((old) => without(old, (id) => id === del.id)) : setMessages((old) => merge(old, [row]))))
      .subscribe((status) => { live.current = status === 'SUBSCRIBED'; });
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', back); if (channel) supabase.removeChannel(channel); };
  }, [refresh]);

  // A resposta pode citar uma mensagem antiga, fora das carregadas
  useEffect(() => {
    if (isDemo || !messages) return;
    const here = new Set(messages.map((m) => m.id));
    const ids = [...new Set(messages.map((m) => m.reply_to))].filter((id) => id && !here.has(id) && !asked.current.has(id)).slice(0, 100);
    if (!ids.length) return;
    ids.forEach((id) => asked.current.add(id));
    supabase.from('messages').select('*').in('id', ids).then(({ data, error: e }) => {
      if (e) ids.forEach((id) => asked.current.delete(id)); // tenta de novo na próxima atualização
      else setQuotes((old) => ({ ...old, ...Object.fromEntries(data.map((m) => [m.id, m])) }));
    });
  }, [messages]);

  const send = async (body, to, reply) => { const row = await api.insert('messages', { body, recipient_id: to, ...replying(reply), ...(isDemo && { sender_id: userId }) }); setMessages((old) => merge(old, [row])); };
  const sendMedia = async (bucket, blob, ext, to, fields) => {
    const path = `${userId}/${to}/${crypto.randomUUID()}.${ext}`;
    await api.putMedia(bucket, path, blob);
    let row;
    try { row = await api.insert('messages', { recipient_id: to, ...fields(path), ...(isDemo && { sender_id: userId }) }); } catch (e) {
      if (e.code) await api.removeMedia(bucket, [path]).catch(() => {}); // recusada pelo banco. Sem resposta, a mensagem pode ter entrado: não apaga
      throw e;
    }
    keepAudio(path, blob);
    setMessages((old) => merge(old, [row]));
  };
  const sendAudio = (blob, seconds, to, reply) => sendMedia('chat-audio', blob, extOf(blob.type), to, (audio_path) => ({ body: audioText(seconds), audio_path, audio_seconds: seconds, ...replying(reply) }));
  const sendFile = (file, caption, to, reply) => sendMedia('chat-files', file.blob, file.ext, to, (file_path) => ({ body: caption || fileText(file_path, file.name), file_path, file_name: file.name, file_size: file.size, ...replying(reply) }));
  // extra: { lat, lng, accuracy } ou { trip_id }
  const sendPlace = async (body, extra, to, reply) => { const row = await api.insert('messages', { body, recipient_id: to, ...extra, ...replying(reply), ...(isDemo && { sender_id: userId }) }); setMessages((old) => merge(old, [row])); };
  const older = async () => { const rows = await fetchPage(messages[0].created_at); setMore(rows.length === PAGE); setMessages((old) => merge(old, rows)); };
  // Carrega as anteriores até chegar na mensagem
  const reach = async (id) => {
    let rows = known.current;
    let full = more;
    while (full && !rows.some((m) => m.id === id)) { const page = await fetchPage(rows[0].created_at); full = page.length === PAGE; rows = merge(rows, page); }
    setMore(full); setMessages((old) => merge(rows, old || []));
  };
  const remove = async (rows) => { await removeRows(rows); const ids = new Set(rows.map((m) => m.id)); setMessages((old) => without(old, (id) => ids.has(id))); };
  // A conversa inteira, também o que ainda não foi carregado na tela
  const clear = async (peer) => {
    const mine = (m) => m.sender_id === peer || m.recipient_id === peer;
    if (isDemo) return remove(messages.filter(mine));
    for (const bucket of ['chat-audio', 'chat-files']) for (const folder of [`${userId}/${peer}`, `${peer}/${userId}`]) await api.clearMedia(bucket, folder);
    const { error } = await supabase.from('messages').delete().or(`sender_id.eq.${peer},recipient_id.eq.${peer}`);
    if (error) throw error;
    setMessages((old) => old?.filter((m) => !mine(m)));
  };
  const count = useCallback(async (peer) => {
    if (isDemo) return (await api.list('messages')).filter((m) => m.sender_id === peer || m.recipient_id === peer).length;
    const { count: n, error } = await supabase.from('messages').select('id', { count: 'exact', head: true }).or(`sender_id.eq.${peer},recipient_id.eq.${peer}`);
    if (error) throw error;
    return n;
  }, []);
  const markRead = useCallback(async (from) => {
    await api.rpc('chat_read', { p_with: from });
    const now = new Date().toISOString();
    setMessages((old) => old?.map((m) => (m.sender_id === from && !m.read_at ? { ...m, read_at: now } : m)));
  }, [userId]);

  const unreadFrom = (id) => (messages || []).filter((m) => m.sender_id === id && !m.read_at).length;
  const unread = (messages || []).filter((m) => m.sender_id !== userId && !m.read_at).length;
  return { messages, quotes, reach, more, error, unread, unreadFrom, send, sendAudio, sendFile, sendPlace, older, markRead, remove, clear, count };
}
