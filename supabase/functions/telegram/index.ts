// Webhook do bot: "/start CODIGO" vincula o chat à pessoa que gerou o código no app.
import { createClient } from 'npm:@supabase/supabase-js@2';

const env = (k: string) => Deno.env.get(k) ?? '';

Deno.serve(async (req) => {
  const secret = env('TELEGRAM_WEBHOOK_SECRET');
  if (!secret || req.headers.get('x-telegram-bot-api-secret-token') !== secret) return new Response('não autorizado', { status: 401 });

  const { message } = await req.json();
  if (!message?.text || message.chat.type !== 'private') return new Response('ok');
  const code = message.text.match(/^\/start\s+([A-F0-9]{10})$/i)?.[1]?.toUpperCase();
  if (!code) return new Response('ok'); // não responde a estranhos

  const db = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'));
  const { data } = await db.from('telegram_links')
    .update({ chat_id: message.chat.id, code: null, code_expires_at: null })
    .eq('code', code).gt('code_expires_at', new Date().toISOString())
    .select('user_id').maybeSingle();

  if (data) {
    await fetch(`https://api.telegram.org/bot${env('TELEGRAM_BOT_TOKEN')}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: message.chat.id, text: 'Pronto! Seus avisos do Lumus vão chegar aqui.' }),
    });
  }
  return new Response('ok');
});
