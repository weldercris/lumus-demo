-- Semáforos na rota: cada parada anotada (qual semáforo, quando parou e quando andou), para um dia estimar o tempo deles.
-- Só de quem anotou: nem a outra pessoa, nem convidado, nem assistente. O percurso não é guardado
create table public.signal_stops (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  signal_id bigint not null check (signal_id > 0),        -- o ponto no OpenStreetMap
  heading int not null check (heading between 0 and 359), -- de onde a pessoa vinha: cada lado tem o seu tempo
  gap int not null check (gap between -20 and 200),       -- metros até o semáforo: quem está atrás na fila anda depois
  stopped_at timestamptz not null,
  left_at timestamptz not null,
  created_at timestamptz not null default now(),
  constraint espera check (left_at - stopped_at between interval '5 seconds' and interval '15 minutes'),
  constraint agora check (left_at between created_at - interval '1 day' and created_at + interval '5 minutes')
);
create index on public.signal_stops (owner_id, signal_id);
create index on public.signal_stops (created_at);
alter table public.signal_stops enable row level security;
create policy ver on public.signal_stops for select to authenticated using (public.is_member() and owner_id = auth.uid());
create policy anotar on public.signal_stops for insert to authenticated with check (public.is_member() and owner_id = auth.uid());
create policy apagar on public.signal_stops for delete to authenticated using (public.is_member() and owner_id = auth.uid());
revoke all on public.signal_stops from anon, authenticated;
grant select, delete, insert (signal_id, heading, gap, stopped_at, left_at) on public.signal_stops to authenticated;
grant all on public.signal_stops to service_role;
create trigger a_licenca before insert on public.signal_stops for each statement execute function public.need_license();

-- Sem security definer: valem as regras acima, cada um só mexe no seu
create function public.signal_summary() returns json language sql stable set search_path = '' as $$
  select json_build_object('stops', count(*), 'signals', count(distinct signal_id)) from public.signal_stops where owner_id = auth.uid()
$$;
create function public.signal_forget() returns void language sql set search_path = '' as $$
  delete from public.signal_stops where owner_id = auth.uid()
$$;
revoke execute on function public.signal_summary(), public.signal_forget() from public, anon, authenticated, service_role;
grant execute on function public.signal_summary(), public.signal_forget() to authenticated;

do $$ begin
  if to_regnamespace('cron') is not null then
    perform cron.schedule('lumus-semaforos', '30 4 * * *', $q$ delete from public.signal_stops where created_at < now() - interval '180 days' $q$);
  end if;
end $$;
