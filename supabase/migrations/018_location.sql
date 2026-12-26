-- Localização: lugares, trajetos ao vivo e automações de chegada e saída.
-- Só o casal: is_member() é falsa para assistente e convidado. A posição só fica guardada durante um trajeto ativo;
-- ao terminar, percurso e última posição são apagados e resta o resumo (30 dias).
create table public.places (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 40),
  lat double precision not null check (lat between -90 and 90),
  lng double precision not null check (lng between -180 and 180),
  radius int not null default 150 check (radius between 50 and 2000), -- metros
  visibility text not null default 'couple' check (visibility in ('private','couple')),
  owner_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now()
);
create table public.place_rules (
  id uuid primary key default gen_random_uuid(),
  place_id uuid not null references public.places(id) on delete cascade,
  owner_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  event text not null default 'arrive' check (event in ('arrive','leave')),
  message text not null check (length(trim(message)) between 1 and 300),
  days int[] not null default '{0,1,2,3,4,5,6}' check (days <@ array[0,1,2,3,4,5,6] and cardinality(days) > 0), -- 0 = domingo
  from_time time, to_time time, -- sem horário = o dia todo
  active boolean not null default true,
  last_fired_at timestamptz,
  created_at timestamptz not null default now(),
  check ((from_time is null) = (to_time is null))
);
create index on public.place_rules (place_id);
-- Se a pessoa estava dentro ou fora de cada lugar na última leitura. Só as funções daqui usam
create table public.place_states (
  user_id uuid not null references public.profiles(id) on delete cascade,
  place_id uuid not null references public.places(id) on delete cascade,
  inside boolean not null,
  primary key (user_id, place_id)
);
create table public.trips (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  vehicle text not null check (vehicle in ('carro','moto','onibus','ape')),
  dest_name text not null check (length(trim(dest_name)) between 1 and 40),
  dest_lat double precision not null check (dest_lat between -90 and 90),
  dest_lng double precision not null check (dest_lng between -180 and 180),
  dest_radius int not null check (dest_radius between 50 and 2000),
  status text not null default 'active' check (status in ('active','arrived','ended','lost')),
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  lat double precision, lng double precision, accuracy real, -- última posição, só enquanto ativo
  last_at timestamptz, -- quando ela chegou
  gap_since timestamptz, -- chegada confirmada depois de um tempo sem sinal
  nudged_at timestamptz
);
create unique index um_por_vez on public.trips (owner_id) where status = 'active';
create table public.trip_points (
  id bigint generated always as identity primary key,
  trip_id uuid not null references public.trips(id) on delete cascade,
  lat double precision not null, lng double precision not null,
  at timestamptz not null default now()
);
create index on public.trip_points (trip_id, id);

alter table public.places enable row level security;
create policy ver on public.places for select to authenticated using (public.is_member() and (owner_id = auth.uid() or visibility = 'couple'));
create policy criar on public.places for insert to authenticated with check (public.is_member() and owner_id = auth.uid());
create policy editar on public.places for update to authenticated
  using (public.is_member() and (owner_id = auth.uid() or visibility = 'couple')) with check (public.is_member() and (owner_id = auth.uid() or visibility = 'couple'));
-- Apagar leva junto as automações do lugar, inclusive as da outra pessoa: só quem criou
create policy apagar on public.places for delete to authenticated using (public.is_member() and owner_id = auth.uid());
alter table public.place_rules enable row level security;
-- O lugar é conferido pelas regras de places: não dá para usar o lugar privado do outro
create policy meu on public.place_rules for all to authenticated using (public.is_member() and owner_id = auth.uid())
  with check (public.is_member() and owner_id = auth.uid() and exists (select 1 from public.places p where p.id = place_id));
alter table public.place_states enable row level security;
alter table public.trips enable row level security;
create policy ver on public.trips for select to authenticated using (public.is_member());
create policy apagar on public.trips for delete to authenticated using (public.is_member() and owner_id = auth.uid() and status <> 'active');
alter table public.trip_points enable row level security;
create policy ver on public.trip_points for select to authenticated using (public.is_member());

revoke all on public.places, public.place_rules, public.place_states, public.trips, public.trip_points from anon, authenticated;
grant select, delete, insert (name, lat, lng, radius, visibility), update (name, lat, lng, radius) on public.places to authenticated;
grant select, delete, insert (place_id, event, message, days, from_time, to_time, active), update (place_id, event, message, days, from_time, to_time, active) on public.place_rules to authenticated;
-- Trajeto só muda pelas funções abaixo
grant select, delete on public.trips to authenticated;
grant select on public.trip_points to authenticated;
grant all on public.places, public.place_rules, public.place_states, public.trips, public.trip_points to service_role;

-- Lugar que mudou de posição começa de novo, para não disparar uma chegada que não houve
create function public.forget_place_state() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (new.lat, new.lng, new.radius) is distinct from (old.lat, old.lng, old.radius) then delete from public.place_states where place_id = new.id; end if;
  return null;
end $$;
create trigger posicao after update on public.places for each row execute function public.forget_place_state();

-- Distância em metros
create function public.meters(lat1 double precision, lng1 double precision, lat2 double precision, lng2 double precision)
returns double precision language sql immutable set search_path = '' as $$
  select 12742000 * asin(least(1, sqrt(power(sin(radians(lat2 - lat1) / 2), 2) + cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians(lng2 - lng1) / 2), 2))))
$$;

-- Envia os avisos na hora, como on_message (014). Se falhar, o cron de um minuto envia
create function public.dispatch_now() returns void language plpgsql security definer set search_path = '' as $$
begin
  if to_regnamespace('net') is not null then
    execute $q$ select net.http_post(
      url := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url') || '/functions/v1/dispatch',
      headers := jsonb_build_object('Content-Type', 'application/json',
        'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret'))) $q$;
  end if;
exception when others then null;
end $$;

create function public.close_trip(p_id uuid, p_status text, p_gap timestamptz default null) returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.trips set status = p_status, ended_at = now(), gap_since = p_gap, lat = null, lng = null, accuracy = null where id = p_id;
  delete from public.trip_points where trip_id = p_id;
end $$;

create function public.start_trip(p_name text, p_lat double precision, p_lng double precision, p_radius int, p_vehicle text,
  p_from_lat double precision, p_from_lng double precision, p_accuracy real) returns uuid language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); t uuid;
begin
  if not public.is_member() then raise exception 'Sem acesso'; end if;
  perform pg_advisory_xact_lock(hashtext('local:' || me));
  if exists (select 1 from public.trips where owner_id = me and status = 'active') then raise exception 'Você já tem um trajeto em andamento.'; end if;
  if p_accuracy <= 150 and public.meters(p_from_lat, p_from_lng, p_lat, p_lng) <= p_radius then raise exception 'Você já está em %.', trim(p_name); end if;
  insert into public.trips (owner_id, vehicle, dest_name, dest_lat, dest_lng, dest_radius, lat, lng, accuracy, last_at)
    values (me, p_vehicle, trim(p_name), p_lat, p_lng, p_radius, p_from_lat, p_from_lng, p_accuracy, now()) returning id into t;
  insert into public.trip_points (trip_id, lat, lng) values (t, p_from_lat, p_from_lng);
  perform public.notify(array_remove(public.everyone(), me), (select name from public.profiles where id = me) || ' está a caminho',
    'Destino: ' || trim(p_name) || '. Toque para acompanhar.', '/localizacao?trajeto=' || t);
  perform public.dispatch_now();
  return t;
end $$;

create function public.end_trip(p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
declare t public.trips;
begin
  if not public.is_member() then raise exception 'Sem acesso'; end if;
  perform pg_advisory_xact_lock(hashtext('local:' || auth.uid()));
  select * into t from public.trips where id = p_id and owner_id = auth.uid() and status = 'active';
  if t.id is null then raise exception 'Este trajeto já terminou.'; end if;
  perform public.close_trip(p_id, 'ended');
  perform public.notify(array_remove(public.everyone(), t.owner_id), (select name from public.profiles where id = t.owner_id) || ' encerrou o trajeto',
    'O compartilhamento até ' || t.dest_name || ' foi encerrado.', '/localizacao?trajeto=' || t.id);
  perform public.dispatch_now();
end $$;

-- Uma leitura do aparelho: atualiza o trajeto (p_trip) e confere as automações de quem enviou.
-- Só guarda posição quando há trajeto; para as automações fica apenas "dentro" ou "fora".
create function public.send_position(p_lat double precision, p_lng double precision, p_accuracy real, p_trip uuid default null)
returns text language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  who text; t public.trips; prev public.trip_points; r record; ru record; was boolean; is_in boolean; gap timestamptz;
  local timestamp := now() at time zone 'America/Sao_Paulo';
  result text := 'none';
begin
  if not public.is_member() then raise exception 'Sem acesso'; end if;
  if p_lat is null or p_lng is null or p_accuracy is null or p_lat not between -90 and 90 or p_lng not between -180 and 180 or p_accuracy < 0 then raise exception 'Posição inválida'; end if;
  perform pg_advisory_xact_lock(hashtext('local:' || me));
  select name into who from public.profiles where id = me;

  if p_trip is not null then
    select * into t from public.trips where id = p_trip and owner_id = me;
    result := coalesce(t.status, 'none');
    if t.status = 'active' then
      -- Leitura precisa e dentro do raio = chegou
      if p_accuracy <= 150 and public.meters(p_lat, p_lng, t.dest_lat, t.dest_lng) <= t.dest_radius then
        if t.last_at < now() - interval '5 minutes' then gap := t.last_at; end if;
        perform public.close_trip(t.id, 'arrived', gap);
        perform public.notify(array_remove(public.everyone(), me), who || ' chegou',
          case when gap is null then 'Chegou em ' || t.dest_name || ' às ' || to_char(local, 'HH24:MI') || '.'
            else 'Já está em ' || t.dest_name || '. Confirmado às ' || to_char(local, 'HH24:MI') || ', depois de um tempo sem sinal.' end,
          '/localizacao?trajeto=' || t.id);
        perform public.dispatch_now();
        result := 'arrived';
      else
        update public.trips set lat = p_lat, lng = p_lng, accuracy = p_accuracy, last_at = now() where id = t.id;
        select * into prev from public.trip_points where trip_id = t.id order by id desc limit 1;
        if p_accuracy <= 150 and (prev.id is null or public.meters(prev.lat, prev.lng, p_lat, p_lng) > 20) then
          insert into public.trip_points (trip_id, lat, lng) values (t.id, p_lat, p_lng);
        end if;
      end if;
    end if;
  end if;

  if p_accuracy <= 150 then
    for r in select p.*, public.meters(p_lat, p_lng, p.lat, p.lng) as dist from public.places p
      where (p.owner_id = me or p.visibility = 'couple') and exists (select 1 from public.place_rules x where x.place_id = p.id and x.owner_id = me and x.active)
    loop
      -- A folga na saída evita entrar e sair repetido na borda
      is_in := case when r.dist <= r.radius then true when r.dist > r.radius + greatest(50, p_accuracy) then false end;
      continue when is_in is null;
      select inside into was from public.place_states where user_id = me and place_id = r.id;
      insert into public.place_states (user_id, place_id, inside) values (me, r.id, is_in) on conflict (user_id, place_id) do update set inside = excluded.inside;
      -- A primeira leitura só registra onde a pessoa está
      continue when was is null or was = is_in;
      for ru in select * from public.place_rules where place_id = r.id and owner_id = me and active
        and event = case when is_in then 'arrive' else 'leave' end
        and extract(dow from local)::int = any (days)
        and (from_time is null or case when from_time <= to_time then local::time between from_time and to_time else local::time >= from_time or local::time <= to_time end)
        and (last_fired_at is null or last_fired_at < now() - interval '10 minutes')
      loop
        update public.place_rules set last_fired_at = now() where id = ru.id;
        -- Vai como mensagem da conversa, e o gatilho de messages avisa a outra pessoa
        if public.chat_partner() is not null then
          insert into public.messages (sender_id, body) values (me, trim(ru.message));
        end if;
      end loop;
    end loop;
  end if;
  return result;
end $$;

-- De tempos em tempos: lembra quem perdeu o sinal, encerra trajeto abandonado e apaga resumo antigo
create function public.tidy_trips() returns void language plpgsql security definer set search_path = '' as $$
declare t public.trips;
begin
  for t in select * from public.trips where status = 'active' and last_at < now() - interval '6 hours' for update loop
    perform public.close_trip(t.id, 'lost');
  end loop;
  for t in update public.trips set nudged_at = now() where status = 'active' and last_at < now() - interval '4 minutes'
    and (nudged_at is null or (nudged_at < last_at and nudged_at < now() - interval '15 minutes')) returning * loop
    perform public.notify(array[t.owner_id], 'Seu trajeto está sem sinal', 'Quando estiver parado, toque para continuar ou confirmar a chegada em ' || t.dest_name || '.', '/localizacao?trajeto=' || t.id);
  end loop;
  delete from public.trips where status <> 'active' and ended_at < now() - interval '30 days';
end $$;

revoke execute on function public.forget_place_state(), public.meters(double precision, double precision, double precision, double precision), public.dispatch_now(),
  public.close_trip(uuid, text, timestamptz), public.start_trip(text, double precision, double precision, int, text, double precision, double precision, real),
  public.end_trip(uuid), public.send_position(double precision, double precision, real, uuid), public.tidy_trips() from public, anon, authenticated;
grant execute on function public.start_trip(text, double precision, double precision, int, text, double precision, double precision, real),
  public.end_trip(uuid), public.send_position(double precision, double precision, real, uuid) to authenticated;
grant execute on function public.tidy_trips() to service_role;

do $$ begin
  if to_regnamespace('cron') is not null then perform cron.schedule('lumus-trajetos', '*/2 * * * *', 'select public.tidy_trips()'); end if;
end $$;
