-- Mensagens entre os dois. Assistente de IA não lê nem escreve aqui (is_member() é falsa para ele)
create table public.messages (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  body text not null check (length(trim(body)) between 1 and 4000),
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index on public.messages (created_at desc);
create index on public.messages (sender_id) where read_at is null;
alter table public.messages enable row level security;
create policy ver on public.messages for select to authenticated using (public.is_member());
create policy enviar on public.messages for insert to authenticated with check (public.is_member() and sender_id = auth.uid());
revoke all on public.messages from anon, authenticated;
-- Remetente e horário vêm do banco; "lida" só por chat_read
grant select, insert (body) on public.messages to authenticated;
grant all on public.messages to service_role;

-- O aviso sai na hora, sem esperar o cron de um minuto. Se a chamada falhar, o cron envia
create function public.on_message() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform public.notify(array_remove(public.everyone(), new.sender_id), (select name from public.profiles where id = new.sender_id),
    case when length(new.body) > 140 then left(new.body, 140) || '…' else new.body end, '/mensagens');
  begin
    if to_regnamespace('net') is not null then
      execute $q$ select net.http_post(
        url := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url') || '/functions/v1/dispatch',
        headers := jsonb_build_object('Content-Type', 'application/json',
          'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret'))) $q$;
    end if;
  exception when others then null; -- a mensagem nunca deixa de ser gravada por causa do aviso
  end;
  return null;
end $$;
create trigger avisar after insert on public.messages for each row execute function public.on_message();

-- Abrir a conversa marca como lidas e tira os avisos dela, que já não servem
create function public.chat_read() returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_member() then raise exception 'Sem acesso'; end if;
  update public.messages set read_at = now() where sender_id <> auth.uid() and read_at is null;
  delete from public.notifications where user_id = auth.uid() and url = '/mensagens';
end $$;
revoke execute on function public.on_message(), public.chat_read() from public, anon, authenticated;
grant execute on function public.chat_read() to authenticated;

-- Tempo real, onde existe (no ambiente local a tela só consulta de tempos em tempos)
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then alter publication supabase_realtime add table public.messages; end if;
end $$;
