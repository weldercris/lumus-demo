// Envia os avisos pendentes por Web Push e Telegram. Chamada pelo cron a cada minuto.
import { createClient } from 'npm:@supabase/supabase-js@2';
import webpush from 'npm:web-push@3';

const env = (k: string) => Deno.env.get(k) ?? '';

type Ring = { id: string; user_id: string; kind: string; label: string; snooze: number; due_at: string };
type Sub = { endpoint: string; p256dh: string; auth: string };
// Aparelho que não existe mais sai da lista
// deno-lint-ignore no-explicit-any
const push = (db: any, s: Sub, payload: string, TTL: number) =>
  webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { urgency: 'high', TTL })
    .catch(async (e: { statusCode?: number }) => {
      if (e.statusCode === 404 || e.statusCode === 410) await db.from('push_subscriptions').delete().eq('endpoint', s.endpoint);
      else throw e;
    });

Deno.serve(async (req) => {
  if (!env('CRON_SECRET') || req.headers.get('x-cron-secret') !== env('CRON_SECRET')) return new Response('não autorizado', { status: 401 });

  const db = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'));
  webpush.setVapidDetails(env('VAPID_SUBJECT'), env('VAPID_PUBLIC_KEY'), env('VAPID_PRIVATE_KEY'));

  // Relógio primeiro: não espera o resto da fila. Repete a cada chamada enquanto ninguém responde
  const { data: rings } = await db.rpc('claim_rings');
  await Promise.allSettled((rings ?? []).map(async (r: Ring) => {
    const [{ data: pref }, { data: subs }] = await Promise.all([
      db.from('preferences').select('push').eq('user_id', r.user_id).maybeSingle(),
      db.from('push_subscriptions').select('*').eq('user_id', r.user_id),
    ]);
    if (pref?.push === false) return;
    const alarm = r.kind === 'alarm';
    const hour = new Date(r.due_at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' });
    const payload = JSON.stringify({ ring: r.id, title: alarm ? `Alarme das ${hour}` : 'Tempo esgotado', body: r.label || 'Toque para parar ou adiar.', url: `/relogio?toque=${r.id}`, snooze: alarm ? `Adiar ${r.snooze} min` : 'Mais 1 min' });
    await Promise.allSettled((subs ?? []).map((s: Sub) => push(db, s, payload, 60)));
  }));

  const { data: pending, error } = await db.rpc('claim_notifications');
  if (error) return new Response(error.message, { status: 500 });

  for (const n of pending ?? []) {
    const [{ data: pref }, { data: subs }, { data: tg }] = await Promise.all([
      db.from('preferences').select('*').eq('user_id', n.user_id).maybeSingle(),
      db.from('push_subscriptions').select('*').eq('user_id', n.user_id),
      db.from('telegram_links').select('chat_id').eq('user_id', n.user_id).maybeSingle(),
    ]);
    const jobs: Promise<unknown>[] = [];
    if (pref?.push !== false) {
      for (const s of subs ?? []) {
        jobs.push(push(db, s, JSON.stringify({ title: n.title, body: n.body, url: n.url }), 86400));
      }
    }
    if (pref?.telegram !== false && tg?.chat_id) {
      jobs.push(
        fetch(`https://api.telegram.org/bot${env('TELEGRAM_BOT_TOKEN')}/sendMessage`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ chat_id: tg.chat_id, text: `${n.title}\n${n.body ?? ''}` }),
        }).then((r) => { if (!r.ok) throw new Error(`telegram ${r.status}`); }),
      );
    }
    // Só volta para a fila se TODOS os canais falharem (evita repetir o que já chegou)
    const results = await Promise.allSettled(jobs);
    if (results.length && results.every((r) => r.status === 'rejected')) {
      await db.from('notifications').update({ processed_at: null, last_error: String((results[0] as PromiseRejectedResult).reason) }).eq('id', n.id);
    }
  }
  return Response.json({ processed: pending?.length ?? 0 });
});
