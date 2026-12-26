-- Localização e trajeto nas mensagens. A localização é um ponto fixo, que fica até a mensagem ser apagada;
-- o trajeto é só o vínculo com trips: a posição ao vivo continua lá, enquanto ele estiver ativo
alter table public.messages add column lat double precision, add column lng double precision, add column accuracy real,
  add column trip_id uuid references public.trips(id) on delete set null,
  add constraint messages_local check (num_nonnulls(lat, lng, accuracy) in (0, 3)
    and (lat is null or (lat between -90 and 90 and lng between -180 and 180 and accuracy >= 0))
    and num_nonnulls(audio_path, lat, trip_id) <= 1);
create index on public.messages (trip_id) where trip_id is not null;
grant insert (lat, lng, accuracy, trip_id) on public.messages to authenticated;

-- Soma-se à regra de envio: localização só entre o casal, e trajeto só o próprio, em andamento
create policy local_do_casal on public.messages as restrictive for insert to authenticated with check (
  (lat is null and trip_id is null) or (public.is_member()
    and exists (select 1 from public.profiles p where p.id = recipient_id and p.guest_of is null)
    and (trip_id is null or exists (select 1 from public.trips t where t.id = trip_id and t.owner_id = auth.uid() and t.status = 'active'))));

-- Igual à 015, mas sem repetir o aviso: quem recebe um trajeto que acabou de começar já foi avisado por start_trip
create or replace function public.on_message() returns trigger language plpgsql security definer set search_path = '' as $$
declare s public.profiles;
begin
  if exists (select 1 from public.trips where id = new.trip_id and started_at > now() - interval '1 minute') then return null; end if;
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
