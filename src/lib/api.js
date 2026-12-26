import { createClient } from '@supabase/supabase-js';
import { demoApi } from './demo.js';

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY;
// Lumus Demo: site à parte, com dados inventados e sem banco. Quem liga é o vite.config.js (--mode demo);
// no build normal isto é falso já na montagem, e o código da demonstração nem entra
export const isDemo = import.meta.env.VITE_DEMO === '1';
export const configured = isDemo || Boolean(url && key);
export const supabase = !isDemo && url && key ? createClient(url, key) : null;

const check = ({ data, error }) => { if (error) throw error; return data; };

const realApi = {
  list: async (table, [col, asc] = ['created_at', false]) => check(await supabase.from(table).select('*').order(col, { ascending: asc }).limit(500)),
  insert: async (table, row) => check(await supabase.from(table).insert(row).select().single()),
  // .single() faz falhar quando a regra de acesso bloqueia (0 linhas)
  // Um comando só: entram todas ou nenhuma
  insertMany: async (table, rows) => check(await supabase.from(table).insert(rows).select('id')),
  update: async (table, id, patch, idCol = 'id') => check(await supabase.from(table).update(patch).eq(idCol, id).select().single()),
  upsert: async (table, row) => check(await supabase.from(table).upsert(row).select().single()),
  remove: async (table, id, idCol = 'id') => check(await supabase.from(table).delete().eq(idCol, id).select().single()),
  // Percurso ao vivo. Os mais novos: o limite por consulta não pode cortar o fim dele
  trail: async (id) => check(await supabase.from('trip_points').select('lat,lng').eq('trip_id', id).order('id', { ascending: false }).limit(1000)).reverse(),
  rpc: async (fn, args) => check(await supabase.rpc(fn, args)),
  upload: async (userId, file) => {
    const path = `${userId}/${crypto.randomUUID()}-${file.name.replace(/[^\w.-]+/g, '_')}`;
    check(await supabase.storage.from('exams').upload(path, file));
    return path;
  },
  download: async (path) => check(await supabase.storage.from('exams').download(path)),
  removeFiles: async (paths) => check(await supabase.storage.from('exams').remove(paths)),
  // Áudio das mensagens: espaço próprio, só dos dois da conversa
  putAudio: async (path, blob) => check(await supabase.storage.from('chat-audio').upload(path, blob, { contentType: blob.type })),
  getAudio: async (path) => check(await supabase.storage.from('chat-audio').download(path)),
  removeAudio: async (paths) => check(await supabase.storage.from('chat-audio').remove(paths)),
  // Tudo o que há em uma pasta; também o que sobrou de um envio que falhou
  clearAudio: async (folder) => {
    for (;;) {
      const found = check(await supabase.storage.from('chat-audio').list(folder, { limit: 1000 }));
      if (!found.length) return;
      const gone = check(await supabase.storage.from('chat-audio').remove(found.map((f) => `${folder}/${f.name}`)));
      if (!gone.length) throw new Error('Os áudios não foram apagados.');
    }
  },
  fileUrl: async (path) => check(await supabase.storage.from('exams').createSignedUrl(path, 60)).signedUrl,
};

export const api = isDemo ? demoApi : realApi;
