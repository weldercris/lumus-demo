// Envia os avisos pendentes por Web Push e Telegram. Chamada pelo cron a cada minuto.
import { createClient } from 'npm:@supabase/supabase-js@2';
import webpush from 'npm:web-push@3';

const env = (k: string) => Deno.env.get(k) ?? '';

Deno.serve(async (req) => {
  if (!env('CRON_SECRET') || req.headers.get('x-cron-secret') !== env('CRON_SECRET')) return new Response('não autorizado', { status: 401 });

  const db = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'));
  webpush.setVapidDetails(env('VAPID_SUBJECT'), env('VAPID_PUBLIC_KEY'), env('VAPID_PRIVATE_KEY'));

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
        jobs.push(
          webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
            JSON.stringify({ title: n.title, body: n.body, url: n.url }), { urgency: 'high', TTL: 86400 })
            .catch(async (e: { statusCode?: number }) => {
              if (e.statusCode === 404 || e.statusCode === 410) await db.from('push_subscriptions').delete().eq('endpoint', s.endpoint);
              else throw e;
            }),
        );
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
