-- Relógio: alarmes e temporizadores, para quem cria, para a outra pessoa da dupla ou para os dois.
-- O cronômetro fica só no aparelho. Convidado e assistente nunca (is_member() é falsa para eles)
create table public.alarms (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  for_me boolean not null default true,
  other_id uuid references public.profiles(id) on delete cascade, -- a outra pessoa, quando também toca para ela
  label text not null default '' check (length(label) <= 60),
  at time not null, -- horário de Brasília
  days int[] check (days <@ array[0,1,2,3,4,5,6] and cardinality(days) > 0), -- 0 = domingo; vazio = uma vez só
  sound text not null default 'sino' check (sound in ('sino','digital','suave','urgente')),
  snooze int not null default 5 check (snooze between 1 and 30),
  active boolean not null default true,
  other_off boolean not null default false, -- a outra pessoa desligou só para ela
  next_at timestamptz,
  created_at timestamptz not null default now(),
  constraint para_alguem check (for_me or other_id is not null),
  constraint outra_pessoa check (other_id <> owner_id)
);
create table public.timers (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  for_me boolean not null default true,
  other_id uuid references public.profiles(id) on delete cascade,
  label text not null default '' check (length(label) <= 60),
  seconds int not null check (seconds between 1 and 86399),
  sound text not null default 'digital' check (sound in ('sino','digital','suave','urgente')),
  ends_at timestamptz, -- andando
  left_s int,          -- parado no meio
  created_at timestamptz not null default now(),
  constraint para_alguem check (for_me or other_id is not null),
  constraint outra_pessoa check (other_id <> owner_id)
);
-- O que está tocando ou adiado, um por pessoa: parar no próprio aparelho não cala o do outro
create table public.rings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null check (kind in ('alarm','timer')),
  source_id uuid not null,
  by_id uuid references public.profiles(id) on delete set null,
  label text not null,
  sound text not null,
  snooze int not null,
  due_at timestamptz not null,  -- a hora marcada
  ring_at timestamptz not null, -- muda ao adiar
  pushed_at timestamptz,
  stopped_at timestamptz,
  unique (user_id, source_id, due_at)
);
create index on public.alarms (next_at) where active;
create index on public.timers (ends_at) where ends_at is not null;
create index on public.rings (ring_at) where stopped_at is null;
create index on public.alarms (other_id);
create index on public.timers (other_id);

alter table public.alarms enable row level security;
alter table public.timers enable row level security;
alter table public.rings enable row level security;
do $$ declare t text; begin
  foreach t in array array['alarms','timers'] loop
    execute format('create policy ver on public.%I for select to authenticated using (public.is_member() and (owner_id = auth.uid() or (other_id = auth.uid() and public.with_me(owner_id))))', t);
    execute format('create policy criar on public.%I for insert to authenticated with check (public.is_member() and owner_id = auth.uid())', t);
    execute format('create policy mudar on public.%I for update to authenticated using (public.is_member() and owner_id = auth.uid()) with check (owner_id = auth.uid())', t);
    execute format('create policy apagar on public.%I for delete to authenticated using (public.is_member() and owner_id = auth.uid())', t);
    execute format('create trigger a_licenca before insert or update or delete on public.%I for each statement execute function public.need_license()', t);
  end loop;
end $$;
create policy ver on public.rings for select to authenticated using (public.is_member() and user_id = auth.uid());
revoke all on public.alarms, public.timers, public.rings from public, anon, authenticated;
grant select, delete, insert (for_me, other_id, label, at, days, sound, snooze), update (for_me, other_id, label, at, days, sound, snooze, active) on public.alarms to authenticated;
grant select, delete, insert (for_me, other_id, label, seconds, sound), update (for_me, other_id, label, seconds, sound) on public.timers to authenticated;
grant select on public.rings to authenticated;
grant all on public.alarms, public.timers, public.rings to service_role;

-- Só alguém da mesma dupla. Definer: confere o espaço de quem é dono
create function public.check_other() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.other_id is not null and not (new.other_id = any (public.people_of((select space_id from public.profiles where id = new.owner_id)))) then
    raise exception 'Você só pode escolher quem divide o espaço com você.';
  end if;
  return new;
end $$;
create trigger outra before insert or update of other_id on public.alarms for each row execute function public.check_other();
create trigger outra before insert or update of other_id on public.timers for each row execute function public.check_other();

-- Próximo toque: o primeiro dia escolhido (ou qualquer dia, se for uma vez só) em que o horário ainda não passou
create function public.set_next_ring() returns trigger language plpgsql set search_path = '' as $$
declare tz constant text := 'America/Sao_Paulo';
begin
  new.at := date_trunc('minute', new.at);
  if tg_op = 'UPDATE' and new.other_id is distinct from old.other_id then new.other_off := false; end if;
  new.next_at := null;
  if new.active then
    select min((d + new.at) at time zone tz) into new.next_at
    from (select (now() at time zone tz)::date + i as d from generate_series(0, 7) i) s
    where (new.days is null or extract(dow from d)::int = any (new.days)) and (d + new.at) at time zone tz > now();
  end if;
  return new;
end $$;
create trigger proximo before insert or update of at, days, active, other_id on public.alarms for each row execute function public.set_next_ring();

-- Quem ganhou um alarme fica sabendo na hora
create function public.on_alarm_for_other() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.other_id is not null and (tg_op = 'INSERT' or new.other_id is distinct from old.other_id) then
    perform public.notify(array[new.other_id], 'Alarme novo', (select name from public.profiles where id = new.owner_id) || ' criou um alarme para você, às ' || to_char(new.at, 'HH24:MI') || '.', '/relogio');
    perform public.dispatch_now();
  end if;
  return null;
end $$;
create trigger avisa after insert or update of other_id on public.alarms for each row execute function public.on_alarm_for_other();

-- Separou a dupla: nada mais toca para quem saiu
create function public.forget_other() returns trigger language plpgsql security definer set search_path = '' as $$
declare was text := current_setting('lumus.move', true);
begin
  perform set_config('lumus.move', '1', true);
  delete from public.alarms where new.id in (owner_id, other_id) and other_id is not null and not for_me;
  delete from public.timers where new.id in (owner_id, other_id) and other_id is not null and not for_me;
  update public.alarms set other_id = null where new.id in (owner_id, other_id) and other_id is not null;
  update public.timers set other_id = null where new.id in (owner_id, other_id) and other_id is not null;
  update public.rings set stopped_at = now() where stopped_at is null and by_id is not null and new.id in (user_id, by_id);
  perform set_config('lumus.move', coalesce(was, ''), true);
  return null;
end $$;
create trigger relogio after update of space_id on public.profiles for each row when (old.space_id is distinct from new.space_id) execute function public.forget_other();

-- Faz tocar o que chegou na hora. p_user: só o que é dessa pessoa ou toca para ela
create function public.ring_due(p_user uuid default null) returns void language plpgsql security definer set search_path = '' as $$
declare a public.alarms; m public.timers; was text := current_setting('lumus.move', true);
begin
  perform set_config('lumus.move', '1', true); -- quem chama pode estar sem licença; vale a de quem criou
  for a in select * from public.alarms where active and next_at <= now() and (p_user is null or p_user in (owner_id, other_id)) and public.licensed(owner_id) for update skip locked loop
    -- Muito atrasado (sistema parado, licença que voltou): só remarca
    if a.next_at > now() - interval '10 minutes' then
      insert into public.rings (user_id, kind, source_id, by_id, label, sound, snooze, due_at, ring_at)
      select u, 'alarm', a.id, nullif(a.owner_id, u), a.label, a.sound, a.snooze, a.next_at, a.next_at
      from unnest(array[case when a.for_me then a.owner_id end, case when not a.other_off then a.other_id end]) u where u is not null
      on conflict do nothing;
    end if;
    update public.alarms set active = a.days is not null where id = a.id; -- o gatilho põe o próximo
  end loop;
  for m in select * from public.timers where ends_at <= now() and (p_user is null or p_user in (owner_id, other_id)) and public.licensed(owner_id) for update skip locked loop
    if m.ends_at > now() - interval '10 minutes' then
      insert into public.rings (user_id, kind, source_id, by_id, label, sound, snooze, due_at, ring_at)
      select u, 'timer', m.id, nullif(m.owner_id, u), m.label, m.sound, 1, m.ends_at, m.ends_at
      from unnest(array[case when m.for_me then m.owner_id end, m.other_id]) u where u is not null
      on conflict do nothing;
    end if;
    update public.timers set ends_at = null, left_s = null where id = m.id;
  end loop;
  -- Ninguém atendeu: para sozinho
  update public.rings set stopped_at = now() where stopped_at is null and (p_user is null or user_id = p_user)
    and ring_at < now() - case kind when 'alarm' then interval '10 minutes' else interval '3 minutes' end;
  perform set_config('lumus.move', coalesce(was, ''), true);
end $$;

-- Com o app aberto, toca no segundo certo, sem esperar o cron
create function public.clock_tick() returns setof public.rings language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_member() then raise exception 'Sem acesso'; end if;
  perform public.ring_due(auth.uid());
  return query select * from public.rings where user_id = auth.uid() and stopped_at is null order by ring_at;
end $$;
create function public.ring_answer(p_id uuid, p_snooze boolean) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_member() then raise exception 'Sem acesso'; end if;
  if p_snooze then update public.rings set ring_at = now() + make_interval(mins => snooze), pushed_at = null where id = p_id and user_id = auth.uid() and stopped_at is null;
  else update public.rings set stopped_at = now() where id = p_id and user_id = auth.uid() and stopped_at is null; end if;
end $$;
-- Quem recebe um alarme pode desligar para si, sem mexer no de quem criou
create function public.alarm_mute(p_id uuid, p_off boolean) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_member() then raise exception 'Sem acesso'; end if;
  update public.alarms set other_off = p_off where id = p_id and other_id = auth.uid() and public.with_me(owner_id);
  if not found then raise exception 'Este alarme não existe mais.'; end if;
end $$;
-- Os dois controlam um temporizador que toca para os dois
create function public.timer_do(p_id uuid, p_do text) returns public.timers language plpgsql security definer set search_path = '' as $$
declare m public.timers;
begin
  if not public.is_member() then raise exception 'Sem acesso'; end if;
  select * into m from public.timers where id = p_id and (owner_id = auth.uid() or (other_id = auth.uid() and public.with_me(owner_id))) for update;
  if m.id is null then raise exception 'Este temporizador não existe mais.'; end if;
  if p_do = 'start' then
    if m.ends_at is null then m.ends_at := now() + make_interval(secs => coalesce(m.left_s, m.seconds)); m.left_s := null; end if;
  elsif p_do = 'pause' then
    if m.ends_at > now() then m.left_s := greatest(1, ceil(extract(epoch from m.ends_at - now())))::int; m.ends_at := null; end if;
  elsif p_do = 'reset' then m.ends_at := null; m.left_s := null;
  elsif p_do = 'more' then
    if m.ends_at is not null then m.ends_at := least(m.ends_at + interval '1 minute', now() + interval '1 day'); else m.left_s := least(coalesce(m.left_s, m.seconds) + 60, 86400); end if;
  else raise exception 'Ação inválida'; end if;
  update public.timers set ends_at = m.ends_at, left_s = m.left_s where id = m.id;
  return m;
end $$;

-- A cada 10 segundos. Enquanto toca, o aviso se repete até a pessoa parar ou adiar
create function public.ring_clock() returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.ring_due();
  if exists (select 1 from public.rings where stopped_at is null and ring_at <= now() and (pushed_at is null or pushed_at < now() - interval '15 seconds')) then perform public.dispatch_now(); end if;
end $$;
create function public.claim_rings() returns setof public.rings language sql security definer set search_path = '' as $$
  update public.rings set pushed_at = now()
  where id in (select id from public.rings where stopped_at is null and ring_at <= now() and (pushed_at is null or pushed_at < now() - interval '15 seconds') order by ring_at limit 50 for update skip locked)
  returning *
$$;
revoke execute on function public.check_other(), public.set_next_ring(), public.on_alarm_for_other(), public.forget_other(), public.ring_due(uuid), public.clock_tick(), public.ring_answer(uuid, boolean),
  public.alarm_mute(uuid, boolean), public.timer_do(uuid, text), public.ring_clock(), public.claim_rings() from public, anon, authenticated, service_role;
grant execute on function public.clock_tick(), public.ring_answer(uuid, boolean), public.alarm_mute(uuid, boolean), public.timer_do(uuid, text) to authenticated;
grant execute on function public.claim_rings() to service_role;

do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then alter publication supabase_realtime add table public.alarms, public.timers, public.rings; end if;
  if to_regnamespace('cron') is not null then
    perform cron.schedule('lumus-relogio', '10 seconds', 'select public.ring_clock()');
    -- O histórico do cron cresceria sem parar
    perform cron.schedule('lumus-limpeza', '20 4 * * *', $q$ delete from cron.job_run_details where end_time < now() - interval '2 days'; delete from public.rings where stopped_at < now() - interval '2 days' $q$);
  end if;
end $$;
