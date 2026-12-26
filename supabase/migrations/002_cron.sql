-- Precisa de dois segredos no Vault (crie depois de publicar as Edge Functions):
--   select vault.create_secret('https://SEU-PROJETO.supabase.co', 'project_url');
--   select vault.create_secret('O-MESMO-VALOR-DE-CRON_SECRET', 'cron_secret');
-- Até lá o envio por minuto falha sem causar dano.
create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.schedule('morada-lembretes', '5 * * * *', $$ select public.enqueue_reminders() $$);
select cron.schedule('morada-envio', '* * * * *', $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url') || '/functions/v1/dispatch',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret'))
  )
$$);
