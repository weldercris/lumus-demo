-- Avisos do caminho: buraco, obra, alagamento... marcados na rota, para avisar quando passar por ali de novo.
-- Da dupla do espaço: os dois veem, anotam, resolvem e apagam. Convidado e assistente nunca (is_member() é falsa para eles).
-- Só o ponto e a hora são guardados, nunca o percurso
create table public.road_reports (
  id uuid primary key default gen_random_uuid(), -- vem do aparelho: reenviar o que ficou sem internet não repete
  owner_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  kind text not null check (kind in ('buraco', 'lombada', 'obra', 'alagamento', 'perigo', 'acidente', 'radar', 'outro')),
  note text check (length(note) between 1 and 200),
  lat double precision not null check (lat between -90 and 90),
  lng double precision not null check (lng between -180 and 180),
  seen_at timestamptz not null default now(), -- quando a pessoa marcou; pode chegar aqui depois
  expires_at timestamptz, -- vazio: fica até alguém resolver
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  space_id uuid not null references public.spaces(id)
);
create index on public.road_reports (space_id);
create index on public.road_reports (owner_id);

-- O prazo e a hora de resolver são do banco, e não do pedido. Os prazos se repetem em src/lib/reportMath.js
create function public.fill_report() returns trigger language plpgsql set search_path = '' as $$
begin
  new.note := nullif(btrim(new.note), '');
  if tg_op = 'INSERT' then
    -- Relógio do aparelho errado não impede de marcar
    new.seen_at := greatest(least(new.seen_at, now()), now() - interval '30 days');
    new.expires_at := new.seen_at + case new.kind when 'acidente' then interval '3 hours' when 'radar' then interval '4 hours' when 'alagamento' then interval '1 day' end;
  elsif new.resolved_at is not null then new.resolved_at := coalesce(old.resolved_at, now());
  end if;
  return new;
end $$;
create trigger a_espaco before insert or update on public.road_reports for each row execute function public.fill_space();
create trigger a_licenca before insert or update or delete on public.road_reports for each statement execute function public.need_license();
create trigger prazo before insert or update on public.road_reports for each row execute function public.fill_report();

alter table public.road_reports enable row level security;
create policy casal on public.road_reports for all to authenticated using ((select public.is_member())) with check ((select public.is_member()));
create policy espaco on public.road_reports as restrictive for all to authenticated using (space_id = (select public.my_space())) with check (space_id = (select public.my_space()));
revoke all on public.road_reports from anon, authenticated;
grant select, delete, insert (id, kind, note, lat, lng, seen_at), update (note, resolved_at) on public.road_reports to authenticated;
grant all on public.road_reports to service_role;

-- A lista da 040, com a tabela nova
create or replace function public.space_tables() returns text[] language sql immutable set search_path = '' as $$
  select array['exams','appointments','workouts','therapy_notes','goals','tasks','pdi_actions','books','reading_notes','people','important_dates','meetups','devotionals','prayers','chores','shopping_items',
    'areas','topics','topic_items','events','places','trips','accounts','transactions','bills','finance_checkups','finance_categories','debts','incomes','debt_items','finance_imports','wallets','wallet_moves','road_reports']
$$;

-- Ao separar, cada um leva o que marcou. Ao entrar numa dupla, o que a pessoa já tinha não pode virar dos dois:
-- fica guardado no espaço dela, como as finanças
do $$
declare d text := pg_get_functiondef('public.move_person(uuid,uuid,boolean)'::regprocedure);
  mark constant text := 'update public.trips set space_id = p_to where space_id = v_from and owner_id = p_user;';
begin
  if position(mark in d) = 0 then raise exception 'Trecho não encontrado em move_person'; end if;
  execute replace(d, mark, mark || '
  if not p_private then update public.road_reports set space_id = p_to where space_id = v_from and owner_id = p_user; end if;');
end $$;

create function public.tidy_reports() returns void language sql set search_path = '' as $$
  delete from public.road_reports where expires_at < now() or resolved_at < now() - interval '30 days'
$$;
revoke execute on function public.fill_report(), public.tidy_reports() from public, anon, authenticated, service_role;
do $$ begin
  if to_regnamespace('cron') is not null then perform cron.schedule('lumus-avisos-caminho', '40 * * * *', 'select public.tidy_reports()'); end if;
end $$;
