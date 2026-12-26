-- Localização e trajeto em qualquer conversa, também com conta convidada. Com quem se pode conversar continua sendo can_chat() (015).
-- Trajeto: só o próprio e em andamento, e só o casal começa um
drop policy local_do_casal on public.messages;
create policy trajeto_proprio on public.messages as restrictive for insert to authenticated with check (
  trip_id is null or (public.is_member() and exists (select 1 from public.trips t where t.id = trip_id and t.owner_id = auth.uid() and t.status = 'active')));

-- O convidado vê só o trajeto que mandaram para ele, enquanto a mensagem existir. O percurso (trip_points) continua fechado
create policy convidado on public.trips for select to authenticated using (
  public.is_guest() and exists (select 1 from public.messages m where m.trip_id = trips.id and m.recipient_id = auth.uid()));

-- Igual à 032, mas start_trip só avisa o casal: o convidado precisa do aviso da mensagem
create or replace function public.on_message() returns trigger language plpgsql security definer set search_path = '' as $$
declare s public.profiles;
begin
  if exists (select 1 from public.trips where id = new.trip_id and started_at > now() - interval '1 minute')
    and exists (select 1 from public.profiles where id = new.recipient_id and guest_of is null) then return null; end if;
  select * into s from public.profiles where id = new.sender_id;
  perform public.notify(array[new.recipient_id], s.name, case when length(new.body) > 140 then left(new.body, 140) || '…' else new.body end,
    '/mensagens' || case when s.guest_of is null then '' else '?com=' || s.id end);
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
