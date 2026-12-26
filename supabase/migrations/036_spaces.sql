-- Várias duplas no mesmo Lumus. Cada registro pertence a um espaço (space_id) de no máximo duas pessoas, e a regra
-- "espaco" (restritiva) vale além de todas as outras: errar uma regra comum não abre nada para outra dupla.
-- Função com security definer não passa pelas regras das tabelas: toda ela precisa conferir public.my_space().
create table public.spaces (id uuid primary key default gen_random_uuid(), created_at timestamptz not null default now());
create table public.admins (user_id uuid primary key references public.profiles(id) on delete cascade);
create table public.licenses (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  active boolean not null default true,
  until date, -- vazio: sem prazo
  can_invite boolean not null default false, -- a dupla tem um lugar só
  tries int not null default 0, tries_on date, -- convites pedidos no dia
  created_at timestamptz not null default now()
);
-- Quem ainda não tem conta. A conta só nasce no primeiro acesso, com o código
create table public.invites (
  id uuid primary key default gen_random_uuid(),
  phone text not null unique check (phone ~ '^\+55[1-9][0-9]{9,10}$'),
  name text not null check (length(trim(name)) between 1 and 40),
  code_hash text not null, failures int not null default 0, expires_at timestamptz not null,
  created_by uuid not null references public.profiles(id) on delete cascade,
  host_id uuid references public.profiles(id) on delete cascade, -- entra na dupla desta pessoa
  until date, can_invite boolean not null default false,
  created_at timestamptz not null default now()
);
create table public.access_requests (
  id uuid primary key default gen_random_uuid(),
  phone text not null unique check (phone ~ '^\+55[1-9][0-9]{9,10}$'),
  name text not null check (length(trim(name)) between 1 and 40),
  origin text, refused boolean not null default false, created_at timestamptz not null default now()
);
-- Ligação proposta pelo admin entre duas contas que já existem: só vale quando as duas aceitam
create table public.pair_offers (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  host_id uuid not null unique references public.profiles(id) on delete cascade check (host_id <> user_id),
  user_ok boolean not null default false, host_ok boolean not null default false, created_at timestamptz not null default now()
);
-- Ninguém lê nem grava direto: só pelas funções daqui
do $$ declare t text; begin
  foreach t in array array['spaces','admins','licenses','invites','access_requests','pair_offers'] loop
    execute format('alter table public.%1$I enable row level security; revoke all on public.%1$I from public, anon, authenticated, service_role', t);
  end loop;
end $$;

-- ---------- Pessoas ----------
alter table public.profiles add column space_id uuid references public.spaces(id), add column home_id uuid references public.spaces(id);
do $$ declare s uuid; p record; h uuid; begin
  insert into public.spaces default values returning id into s; -- tudo o que já existe é de uma dupla só
  update public.profiles set space_id = s;
  for p in select id, guest_of from public.profiles order by (select count(*) from public.profiles g where g.guest_of = profiles.id) desc, id loop
    if h is null or p.guest_of is not null then h := coalesce(h, s); update public.profiles set home_id = s where id = p.id;
    else insert into public.spaces default values returning id into h; update public.profiles set home_id = h where id = p.id; end if;
  end loop;
  insert into public.licenses (user_id, can_invite) select id, home_id = s from public.profiles where guest_of is null;
  perform set_config('lumus.first', s::text, false);
end $$;
alter table public.profiles alter column space_id set not null, alter column home_id set not null;
create index on public.profiles (space_id);

create function public.my_space() returns uuid language sql stable security definer set search_path = '' as $$
  select space_id from public.profiles where id = auth.uid()
$$;
create function public.with_me(p_user uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = p_user and space_id = public.my_space())
$$;
create function public.moving() returns boolean language sql stable set search_path = '' as $$
  select coalesce(current_setting('lumus.move', true), '') = '1'
$$;

create function public.place_person() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if new.guest_of is not null then select space_id, space_id into new.space_id, new.home_id from public.profiles where id = new.guest_of;
    else
      insert into public.spaces default values returning id into new.home_id;
      new.space_id := new.home_id;
    end if;
  end if;
  if new.guest_of is null then
    perform 1 from public.spaces where id = new.space_id for update; -- duas entradas juntas esperam a vez
    if (select count(*) from public.profiles where space_id = new.space_id and guest_of is null and id <> new.id) >= 2 then raise exception 'Este espaço já tem duas pessoas.'; end if;
  end if;
  return new;
end $$;
create trigger espaco before insert or update of space_id on public.profiles for each row execute function public.place_person();
create function public.after_person() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' and new.guest_of is null then perform public.seed_areas(new.home_id); end if;
  if tg_op = 'UPDATE' then update public.profiles set space_id = new.space_id where guest_of = new.id; end if;
  return null;
end $$;
create trigger espaco_depois after insert or update of space_id on public.profiles for each row execute function public.after_person();

-- ---------- Licença ----------
create function public.is_admin() returns boolean language sql stable security definer set search_path = '' as $$
  select public.is_member() and exists (select 1 from public.admins where user_id = auth.uid())
$$;
create function public.licensed(p_user uuid default auth.uid()) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles p where p.id = p_user and (exists (select 1 from public.admins a where a.user_id = coalesce(p.guest_of, p.id))
    or exists (select 1 from public.licenses l where l.user_id = coalesce(p.guest_of, p.id) and l.active and (l.until is null or l.until >= (now() at time zone 'America/Sao_Paulo')::date))))
$$;
create function public.may_write() returns boolean language sql stable security definer set search_path = '' as $$ select public.licensed(auth.uid()) $$;
-- Gatilho, e não regra de tabela: vale também para o que as funções gravam. Sem auth.uid() é o próprio banco (cron)
create function public.need_license() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  -- Conta sem perfil já é barrada pelas regras das tabelas
  if public.my_space() is not null and not public.moving() and not public.licensed() then
    raise exception 'Sua licença está inativa: dá para consultar, mas não para criar nem mudar. Fale com quem administra o Lumus.' using errcode = '42501';
  end if;
  return null;
end $$;

-- ---------- O espaço de cada registro ----------
create function public.fill_space() returns trigger language plpgsql security definer set search_path = '' as $$
declare o uuid := (to_jsonb(new)->>'owner_id')::uuid;
begin
  if public.moving() and new.space_id is not null then return new; end if;
  if tg_op = 'UPDATE' then new.space_id := old.space_id; return new; end if;
  -- Nunca o que veio no pedido: o de quem é dono ou o de quem está gravando
  new.space_id := coalesce((select space_id from public.profiles where id = o), public.my_space(), case when auth.uid() is null then new.space_id end);
  return new;
end $$;
create function public.space_tables() returns text[] language sql immutable set search_path = '' as $$
  select array['exams','appointments','workouts','therapy_notes','goals','tasks','pdi_actions','books','reading_notes','people','important_dates','meetups','devotionals','prayers','chores','shopping_items',
    'areas','topics','topic_items','events','places','trips','accounts','transactions','bills','finance_checkups','finance_categories','debts','incomes','debt_items','finance_imports']
$$;
do $$ declare t text; begin
  foreach t in array public.space_tables() loop
    execute format('alter table public.%1$I add column space_id uuid references public.spaces(id)', t);
    execute format('alter table public.%1$I disable trigger user; update public.%1$I set space_id = %2$L; alter table public.%1$I enable trigger user', t, current_setting('lumus.first'));
    execute format('alter table public.%1$I alter column space_id set not null; create index on public.%1$I (space_id)', t);
    -- O nome começa com "a_" porque os gatilhos rodam em ordem alfabética, e os outros já usam o espaço
    execute format('create trigger a_espaco before insert or update on public.%1$I for each row execute function public.fill_space()', t);
    execute format('create policy espaco on public.%1$I as restrictive for all to authenticated using (space_id = (select public.my_space())) with check (space_id = (select public.my_space()))', t);
  end loop;
  foreach t in array array_remove(public.space_tables(), 'trips') || array['attachments','place_rules','scheduled_messages'] loop
    execute format('create trigger a_licenca before insert or update or delete on public.%1$I for each statement execute function public.need_license()', t);
  end loop;
end $$;
-- Trajeto começado termina mesmo se a licença acabar no caminho; marcar mensagem como lida também continua
create trigger a_licenca before insert or delete on public.trips for each statement execute function public.need_license();
create trigger a_licenca before insert on public.office_tasks for each statement execute function public.need_license();
create trigger a_licenca before insert or delete on public.messages for each statement execute function public.need_license();

-- O código das áreas originais (saude, financas...) se repete em cada espaço
alter table public.active_tabs drop constraint active_tabs_area_fkey;
alter table public.assistant_access drop constraint assistant_access_area_fkey;
alter table public.topics drop constraint topics_area_fkey;
alter table public.topic_items drop constraint topic_items_area_fkey;
alter table public.areas drop constraint areas_pkey, add primary key (space_id, id);
alter table public.topics add constraint topics_area_fkey foreign key (space_id, area) references public.areas (space_id, id) deferrable initially immediate;
alter table public.topic_items add constraint topic_items_area_fkey foreign key (space_id, area) references public.areas (space_id, id) deferrable initially immediate;
-- As sete áreas originais, para quem chega
create function public.seed_areas(p_space uuid) returns void language plpgsql security definer set search_path = '' as $$
declare was text := coalesce(current_setting('lumus.move', true), '');
begin
  perform set_config('lumus.move', '1', true); -- o espaço é o pedido aqui, não o de quem está logado
  insert into public.areas (id, name, hint, color, icon, created_at, visibility, owner_id, space_id) select v.*, 'couple', null, p_space from (values
    ('saude', 'Saúde', 'Exames, treino, terapia', '#17684B', 'saude', timestamptz '2026-01-01 00:00:01Z'),
    ('financas', 'Finanças', 'Contas e check-ups', '#2B44B8', 'financas', '2026-01-01 00:00:02Z'),
    ('profissional', 'Profissional', 'Metas, PDI, tarefas', '#5B2E91', 'profissional', '2026-01-01 00:00:03Z'),
    ('social', 'Social', 'Família e amigos', '#8E1F4F', 'social', '2026-01-01 00:00:04Z'),
    ('espiritual', 'Espiritual', 'Deus, igreja, comunhão', '#7A5200', 'espiritual', '2026-01-01 00:00:05Z'),
    ('leituras', 'Leituras', 'Livros e anotações', '#3D4A5C', 'leituras', '2026-01-01 00:00:06Z'),
    ('casa', 'Casa', 'Tarefas, compras, metas', '#0C6670', 'casa', '2026-01-01 00:00:07Z')
  ) v where not exists (select 1 from public.areas where space_id = p_space) on conflict do nothing;
  perform set_config('lumus.move', was, true);
end $$;

drop index public.categoria_unica;
create unique index categoria_unica on public.finance_categories (space_id, lower(trim(title)));

create function public.people_of(p_space uuid) returns uuid[] language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(id), '{}') from public.profiles where space_id = p_space and guest_of is null
$$;
-- Apagar a área limpa as telas só de quem é do espaço
create or replace function public.forget_area_screen() returns trigger language plpgsql security definer set search_path = '' as $$
declare who uuid[] := public.people_of(old.space_id);
begin
  delete from public.active_tabs where area = old.id and user_id = any (who);
  delete from public.assistant_access where area = old.id and user_id = any (who);
  update public.preferences set area_screens = area_screens - old.id where area_screens ? old.id and user_id = any (who);
  return old;
end $$;
create or replace function public.forget_kanban_area() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.preferences set kanban_areas = array_remove(kanban_areas, old.id) where old.id = any (kanban_areas) and user_id = any (public.people_of(old.space_id));
  return old;
end $$;

-- ---------- Quem vê quem ----------
alter policy ver on public.profiles using ((public.is_member() and ((guest_of is null and space_id = (select public.my_space())) or guest_of = auth.uid()))
  or (public.is_guest() and (id = auth.uid() or id = public.my_host())));
alter policy assistente on public.profiles using (guest_of is null and space_id = (select public.my_space()) and (select public.assistant_reads(null)));
alter policy ver on public.trip_points using ((select public.is_member()) and exists (select 1 from public.trips t where t.id = trip_id)); -- a regra de trips decide
alter policy ver on public.avatars using ((select public.is_member()) and public.with_me(user_id));
create policy licenca on storage.objects as restrictive for insert to authenticated with check (public.may_write());

create or replace function public.chat_partner() returns uuid language sql stable security definer set search_path = '' as $$
  select coalesce(public.my_host(), (select id from public.profiles where id <> auth.uid() and guest_of is null and space_id = public.my_space() limit 1))
$$;
create or replace function public.can_chat(p_with uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select (public.is_member() or public.is_guest()) and exists (
    select 1 from public.profiles me, public.profiles o where me.id = auth.uid() and o.id = p_with and o.id <> me.id and o.space_id = me.space_id
      and ((me.guest_of is null and o.guest_of is null) or me.guest_of = o.id or o.guest_of = me.id))
$$;

-- ---------- Funções que passam por cima das regras ----------
drop function public.audience(uuid, text);
create function public.audience(p_owner uuid, p_visibility text, p_space uuid) returns uuid[] language sql stable security definer set search_path = '' as $$
  select case when p_visibility = 'couple' then public.people_of(p_space) else array[p_owner] end
$$;

-- Troca trechos de funções já existentes; se um trecho não for achado, a migração inteira falha
create function public.patch_fn(p_fn regprocedure, p_old text, p_new text) returns void language plpgsql as $$
declare d text := pg_get_functiondef(p_fn);
begin
  if position(p_old in d) = 0 then raise exception 'Trecho não encontrado em %: %', p_fn, p_old; end if;
  execute replace(d, p_old, p_new);
end $$;
do $$
declare
  mine constant text := 'x.owner_id = me or x.visibility = ''couple''';
  fn text;
begin
  -- Assistentes
  fn := 'public.assistant_complete(text,uuid)';
  perform public.patch_fn(fn::regprocedure, 'if r is null or (', 'if r is null or r->>''space_id'' is distinct from public.my_space()::text or (');
  fn := 'public.assistant_edit(text,uuid,jsonb)';
  perform public.patch_fn(fn::regprocedure, 'if r is null or (', 'if r is null or r->>''space_id'' is distinct from public.my_space()::text or (');
  perform public.patch_fn(fn::regprocedure, 'where guest_of is null)', 'where guest_of is null and space_id = public.my_space())');
  fn := 'public.assistant_create(text,jsonb,boolean)';
  perform public.patch_fn(fn::regprocedure, '(' || mine || ')', '(' || mine || ') and x.space_id = public.my_space()');
  perform public.patch_fn(fn::regprocedure, 'from public.areas where id = v_area', 'from public.areas where id = v_area and space_id = public.my_space()');
  perform public.patch_fn(fn::regprocedure, 'select id::text from public.profiles)', 'select id::text from public.profiles where guest_of is null and space_id = public.my_space())');
  fn := 'public.assistant_create_topic(text,text,text)';
  perform public.patch_fn(fn::regprocedure, '(' || mine || ')', '(' || mine || ') and x.space_id = public.my_space()');
  perform public.patch_fn('public.assistant_sees_area(text)'::regprocedure, 'where t.area = p_area', 'where t.area = p_area and t.space_id = public.my_space()');
  -- Agenda
  perform public.patch_fn('public.calendar_confirm(uuid,int,text)'::regprocedure, 'where id = p_id and (', 'where id = p_id and space_id = public.my_space() and (');
  perform public.patch_fn('public.calendar_create(text,timestamp,timestamp,boolean,text,text,text,text,date,int[],text,boolean)'::regprocedure, 'where cancelled_at is null and (', 'where cancelled_at is null and space_id = public.my_space() and (');
  perform public.patch_fn('public.calendar_delete(uuid,int)'::regprocedure, 'where id = p_id and cancelled_at is null and (', 'where id = p_id and space_id = public.my_space() and cancelled_at is null and (');
  perform public.patch_fn('public.calendar_list(date,date)'::regprocedure, 'where e.cancelled_at is null and (', 'where e.cancelled_at is null and e.space_id = public.my_space() and (');
  perform public.patch_fn('public.calendar_queue()'::regprocedure, 'where google = ''pendente'' and (', 'where google = ''pendente'' and space_id = public.my_space() and (');
  perform public.patch_fn('public.delete_event(uuid)'::regprocedure, 'and id = p_id and (', 'and id = p_id and space_id = public.my_space() and (');
  perform public.patch_fn('public.on_event()'::regprocedure, 'public.everyone()', 'public.people_of(new.space_id)');
  perform public.patch_fn('public.event_reminders(timestamptz)'::regprocedure, 'public.audience(e.owner_id, e.visibility)', 'public.audience(e.owner_id, e.visibility, e.space_id)');
  perform public.patch_fn('public.on_chore_done()'::regprocedure, 'public.audience(new.owner_id, new.visibility)', 'public.audience(new.owner_id, new.visibility, new.space_id)');
  -- Áreas e tópicos
  perform public.patch_fn('public.check_topic_area()'::regprocedure, 'where id = new.area', 'where id = new.area and space_id = new.space_id');
  perform public.patch_fn('public.check_topic_item()'::regprocedure, 'where id = new.area', 'where id = new.area and space_id = new.space_id');
  perform public.patch_fn('public.check_topic_item()'::regprocedure, 'where id = new.topic_id', 'where id = new.topic_id and space_id = new.space_id');
  fn := 'public.delete_area(text,int)';
  perform public.patch_fn(fn::regprocedure, 'where id = p_area for update', 'where id = p_area and space_id = public.my_space() for update');
  perform public.patch_fn(fn::regprocedure, 'p_area = ''casa'') else ''true'' end;', 'p_area = ''casa'') else ''true'' end || format('' and space_id = %L'', a.space_id);');
  perform public.patch_fn(fn::regprocedure, 'p_area = ''casa'') else ''true'' end);', 'p_area = ''casa'') else ''true'' end || format('' and space_id = %L'', a.space_id));');
  perform public.patch_fn(fn::regprocedure, 'from public.topics where area = p_area', 'from public.topics where space_id = a.space_id and area = p_area');
  perform public.patch_fn(fn::regprocedure, 'where coalesce(i.area, x.area) = p_area', 'where i.space_id = a.space_id and coalesce(i.area, x.area) = p_area');
  perform public.patch_fn(fn::regprocedure, 'where area = p_area or topic_id in', 'where space_id = a.space_id and area = p_area or topic_id in');
  perform public.patch_fn(fn::regprocedure, 'where p_area = any (joined_areas', 'where user_id = any (public.people_of(a.space_id)) and p_area = any (joined_areas');
  perform public.patch_fn(fn::regprocedure, 'delete from public.areas where id = p_area', 'delete from public.areas where space_id = a.space_id and id = p_area');
  -- Localização
  perform public.patch_fn('public.start_trip(text,float8,float8,int,text,float8,float8,real)'::regprocedure, 'public.everyone()', 'public.people_of(public.my_space())');
  perform public.patch_fn('public.end_trip(uuid)'::regprocedure, 'public.everyone()', 'public.people_of(t.space_id)');
  fn := 'public.send_position(float8,float8,real,uuid)';
  perform public.patch_fn(fn::regprocedure, 'public.everyone()', 'public.people_of(t.space_id)');
  perform public.patch_fn(fn::regprocedure, 'where (p.owner_id = me or p.visibility = ''couple'')', 'where p.space_id = public.my_space() and public.licensed() and (p.owner_id = me or p.visibility = ''couple'')');
  perform public.patch_fn('public.send_scheduled()'::regprocedure, 'where active and send_at <= now()', 'where active and send_at <= now() and public.licensed(sender_id)');
  -- Finanças
  perform public.patch_fn('public.finance_version()'::regprocedure, 'public.debts', 'public.debts where space_id = public.my_space()');
  perform public.patch_fn('public.finance_version()'::regprocedure, 'public.incomes', 'public.incomes where space_id = public.my_space()');
  fn := 'public.finance_import(text,text,jsonb,jsonb,uuid[])';
  perform public.patch_fn(fn::regprocedure, '  copy := ', '  if exists (select 1 from (select id, space_id from public.debts union all select id, space_id from public.incomes) e where e.id = any (ids || p_remove) and e.space_id <> public.my_space()) then raise exception ''Importação inválida''; end if;' || E'\n  copy := ');
  perform public.patch_fn(fn::regprocedure, 'from public.debts d)', 'from public.debts d where d.space_id = public.my_space())');
  perform public.patch_fn(fn::regprocedure, 'from public.incomes i)', 'from public.incomes i where i.space_id = public.my_space())');
  perform public.patch_fn(fn::regprocedure, 'delete from public.finance_imports where id not in (select id from public.finance_imports order', 'delete from public.finance_imports where space_id = public.my_space() and id not in (select id from public.finance_imports where space_id = public.my_space() order');
  perform public.patch_fn('public.finance_undo_import(uuid)'::regprocedure, 'where id = p_id for update', 'where id = p_id and space_id = public.my_space() for update');
  -- Acesso
  fn := 'public.pin_invite(text,uuid)';
  perform public.patch_fn(fn::regprocedure, 'where id <> auth.uid()', 'where id <> auth.uid() and space_id = public.my_space()');
  -- Trocar de espaço muda a privacidade em nome da pessoa
  perform public.patch_fn('public.guard_content()'::regprocedure, 'if new.visibility <> old.visibility and', 'if not public.moving() and new.visibility <> old.visibility and');
  perform public.patch_fn('public.guard_event()'::regprocedure, 'if new.visibility is distinct from old.visibility and', 'if not public.moving() and new.visibility is distinct from old.visibility and');
end $$;
drop function public.patch_fn(regprocedure, text, text);

create or replace function public.enqueue_reminders(p_now timestamptz default now()) returns void language plpgsql security definer set search_path = '' as $$
declare
  local timestamp := p_now at time zone 'America/Sao_Paulo';
  today date := local::date;
  r record; who uuid[];
begin
  if extract(hour from local) < 8 then return; end if;

  for r in select * from public.bills where not paid and due_date between today and today + 1 loop
    who := public.people_of(r.space_id);
    perform public.notify(case when cardinality(r.linked_to) = 0 then who else array(select unnest(r.linked_to) intersect select unnest(who)) end,
      'Conta vencendo', r.title || case when r.due_date = today then ' vence hoje' else ' vence amanhã' end, '/area/financas',
      'bill:' || r.id || ':' || today);
  end loop;
  -- Saúde: texto genérico, para não aparecer detalhe na tela de bloqueio
  for r in select * from public.appointments where date = today + 1 loop
    perform public.notify(public.audience(r.owner_id, r.visibility, r.space_id), 'Compromisso amanhã', 'Abra o app para ver.', '/area/saude', 'appt:' || r.id || ':' || r.date);
  end loop;
  for r in select * from public.chores where not done and due_date = today loop
    perform public.notify(case when r.visibility <> 'private' and r.assignee = any (public.people_of(r.space_id)) then array[r.assignee] else public.audience(r.owner_id, r.visibility, r.space_id) end,
      'Tarefa de casa para hoje', r.title, '/casa', 'chore:' || r.id || ':' || today);
  end loop;
  for r in
    select id, title, owner_id, visibility, space_id, case when yearly then public.next_yearly(date, today) else date end as day from public.important_dates
    union all
    select id, 'Aniversário de ' || title, owner_id, visibility, space_id, public.next_yearly(birthday, today) from public.people where birthday is not null
  loop
    if r.day - today in (7, 1, 0) then
      perform public.notify(public.audience(r.owner_id, r.visibility, r.space_id), 'Data importante',
        r.title || case r.day - today when 0 then ' é hoje' when 1 then ' é amanhã' else ' é daqui a 7 dias' end, '/area/social',
        'date:' || r.id || ':' || r.day || ':' || (r.day - today));
    end if;
  end loop;
  for r in select space_id from public.areas where id = 'financas' loop
    if extract(day from today) = 1 then
      perform public.notify(public.people_of(r.space_id), 'Check-up do mês', 'Fechem as contas e revisem as metas.', '/area/financas', 'monthly:' || to_char(today, 'YYYY-MM'));
    end if;
    if to_char(today, 'MM-DD') = '12-26' then
      perform public.notify(public.people_of(r.space_id), 'Check-up anual', 'Hora de revisar o ano.', '/area/financas', 'yearly:' || extract(year from today));
    end if;
  end loop;
end $$;
drop function public.everyone();

-- ---------- Entrar e sair de uma dupla ----------
-- p_private: ao entrar, o que a pessoa já tinha vira só dela. As finanças ficam guardadas no espaço de origem
create function public.move_person(p_user uuid, p_to uuid, p_private boolean) returns void language plpgsql security definer set search_path = '' as $$
declare v_from uuid; other uuid; t text; r record; n uuid; used text[]; hit boolean;
begin
  select space_id into v_from from public.profiles where id = p_user and guest_of is null for update;
  if v_from is null or v_from = p_to then raise exception 'Nada para mudar.'; end if;
  select id into other from public.profiles where space_id = v_from and id <> p_user and guest_of is null;
  perform set_config('lumus.move', '1', true);
  for r in select id from public.trips where owner_id in (p_user, other) and status = 'active' loop perform public.close_trip(r.id, 'ended'); end loop;

  perform public.seed_areas(p_to); -- quem sai para um espaço nunca usado começa com as áreas originais

  -- Áreas que os registros da pessoa usam, mais as que ela criou
  select coalesce(array_agg(distinct x.area), '{}') into used from (
    select area from public.topics where space_id = v_from and owner_id = p_user
    union all select coalesce(i.area, k.area) from public.topic_items i left join public.topics k on k.id = i.topic_id where i.space_id = v_from and i.owner_id = p_user) x;
  foreach t in array array['saude','profissional','social','espiritual','leituras','casa'] loop
    for r in select unnest(public.area_tables(t)) as tbl loop
      execute format('select exists (select 1 from public.%I where space_id = $1 and owner_id = $2)', r.tbl) into hit using v_from, p_user;
      if hit then used := used || t; end if;
    end loop;
  end loop;
  insert into public.areas (id, name, hint, color, icon, visibility, owner_id, space_id, created_at)
    select a.id, a.name, a.hint, a.color, a.icon, case when p_private and length(a.id) = 36 then 'private' else a.visibility end, p_user, p_to, a.created_at
    from public.areas a where a.space_id = v_from and (a.id = any (used) or a.owner_id = p_user and length(a.id) = 36) and not (p_private and a.id = 'financas')
    on conflict do nothing;

  -- Tópico com registros dos dois se divide: cada um fica com os seus
  for r in select k.*, k.owner_id <> p_user or exists (select 1 from public.topic_items i where i.topic_id = k.id and i.owner_id <> p_user) as both_use from public.topics k
    where k.space_id = v_from and not (p_private and k.area = 'financas') and (k.owner_id = p_user or exists (select 1 from public.topic_items i where i.topic_id = k.id and i.owner_id = p_user))
  loop
    n := r.id;
    if r.both_use then
      insert into public.topics (area, title, owner_id, visibility, space_id, created_at) values (r.area, r.title, p_user, case when p_private then 'private' else r.visibility end, p_to, r.created_at) returning id into n;
      update public.assistant_access set topic_id = n where user_id = p_user and topic_id = r.id;
      if r.owner_id = p_user then update public.topics set owner_id = other where id = r.id; end if;
    else
      update public.topics set space_id = p_to, visibility = case when p_private then 'private' else visibility end where id = r.id;
    end if;
    update public.topic_items set topic_id = n, space_id = p_to, visibility = case when p_private then 'private' else visibility end where topic_id = r.id and owner_id = p_user;
  end loop;
  foreach t in array array['exams','appointments','workouts','therapy_notes','goals','tasks','pdi_actions','books','reading_notes','people','important_dates','meetups','devotionals','prayers','chores','shopping_items','events','places','topic_items'] loop
    execute format('update public.%I set space_id = $1, visibility = case when $2 then ''private'' else visibility end where space_id = $3 and owner_id = $4 %s', t,
      case when t = 'topic_items' then 'and topic_id is null and not ($2 and area = ''financas'')' else '' end) using p_to, p_private, v_from, p_user;
  end loop;
  update public.trips set space_id = p_to where space_id = v_from and owner_id = p_user;

  update public.profiles set space_id = p_to where id = p_user;
  delete from public.scheduled_messages where (sender_id, recipient_id) in ((p_user, other), (other, p_user));
  delete from public.place_rules x using public.places p, public.profiles o where p.id = x.place_id and o.id = x.owner_id and o.space_id <> p.space_id;
  delete from public.place_states x using public.places p, public.profiles o where p.id = x.place_id and o.id = x.user_id and o.space_id <> p.space_id;
  update public.chores c set assignee = null where c.space_id in (v_from, p_to) and c.assignee is not null and not c.assignee = any (public.people_of(c.space_id));
  -- Área criada por quem saiu: passa para quem ficou, se ainda for usada; senão, sai
  delete from public.areas a where a.space_id = v_from and a.owner_id = p_user and length(a.id) = 36
    and not exists (select 1 from public.topics k where k.space_id = v_from and k.area = a.id) and not exists (select 1 from public.topic_items i where i.space_id = v_from and i.area = a.id);
  if other is not null then update public.areas set owner_id = other where space_id = v_from and owner_id = p_user; end if;
  delete from public.pair_offers where user_id in (p_user, other) or host_id in (p_user, other);
  perform set_config('lumus.move', '', true);
end $$;

-- Quem entrou na dupla volta ao próprio espaço. Vale para os dois e para o admin
create function public.split_pair(p_space uuid) returns void language plpgsql security definer set search_path = '' as $$
declare p public.profiles;
begin
  select * into p from public.profiles where space_id = p_space and home_id <> p_space and guest_of is null;
  if p.id is null then raise exception 'Não há dupla para desfazer.'; end if;
  perform public.move_person(p.id, p.home_id, false);
end $$;
create function public.leave_pair() returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_member() then raise exception 'Sem acesso'; end if;
  perform public.split_pair(public.my_space());
end $$;

-- ---------- Convites e pedidos ----------
create function public.new_invite(p_phone text, p_name text, p_host uuid, p_until date, p_can_invite boolean) returns text language plpgsql security definer set search_path = '' as $$
declare c text := upper(encode(extensions.gen_random_bytes(6), 'hex'));
begin
  if p_phone is null or p_phone !~ '^\+55[1-9][0-9]{9,10}$' then raise exception 'Confira o telefone, com DDD.'; end if;
  if length(trim(coalesce(p_name, ''))) not between 1 and 40 then raise exception 'Escreva o nome, com até 40 letras.'; end if;
  delete from public.invites where phone = p_phone;
  insert into public.invites (phone, name, code_hash, expires_at, created_by, host_id, until, can_invite)
    values (p_phone, trim(p_name), extensions.crypt(c, extensions.gen_salt('bf', 10)), now() + interval '7 days', auth.uid(), p_host, p_until, p_can_invite);
  return c;
end $$;
create function public.phone_taken(p_phone text) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.pin_logins where phone = p_phone) or exists (select 1 from public.pin_invites where phone = p_phone and expires_at > now())
$$;
-- Convidar para a própria dupla. Responde em vez de dar erro, porque um erro desfaria a contagem do dia
create function public.invite_partner(p_phone text, p_name text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); l public.licenses; today date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  if not public.is_member() then raise exception 'Sem acesso'; end if;
  select * into l from public.licenses where user_id = me for update;
  if not public.licensed() or not coalesce(l.can_invite, false) then raise exception 'Sua licença não inclui convidar alguém. Fale com quem administra o Lumus.'; end if;
  if cardinality(public.people_of(public.my_space())) > 1 then raise exception 'Seu espaço já tem duas pessoas.'; end if;
  if l.tries_on = today and l.tries >= 5 then raise exception 'Foram muitos convites hoje. Tente de novo amanhã.'; end if;
  update public.licenses set tries = case when tries_on = today then tries + 1 else 1 end, tries_on = today where user_id = me;
  if public.phone_taken(p_phone) or exists (select 1 from public.invites where phone = p_phone and created_by <> me and expires_at > now()) then
    return jsonb_build_object('error', 'Não dá para convidar este telefone. Fale com quem administra o Lumus.');
  end if;
  delete from public.invites where host_id = me; -- um convite por vez
  return jsonb_build_object('code', public.new_invite(p_phone, p_name, me, l.until, false));
end $$;
create function public.cancel_invite() returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_member() then raise exception 'Sem acesso'; end if;
  delete from public.invites where host_id = auth.uid();
end $$;

-- As quatro abaixo são da função login (service_role)
-- Pedir acesso. A resposta é sempre a mesma, para não revelar quem já tem conta
create function public.request_access(p_phone text, p_name text, p_origin text) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtext('pedido de acesso'));
  if p_phone !~ '^\+55[1-9][0-9]{9,10}$' or length(trim(coalesce(p_name, ''))) not between 1 and 40 then return; end if;
  if public.phone_taken(p_phone) or exists (select 1 from public.access_requests where phone = p_phone) then return; end if;
  if (select count(*) from public.access_requests where origin = p_origin and created_at > now() - interval '1 day') >= 3
    or (select count(*) from public.access_requests where not refused) >= 200 then return; end if;
  insert into public.access_requests (phone, name, origin) values (p_phone, trim(p_name), p_origin);
  -- Sem o nome na tela de bloqueio: quem escreveu é um desconhecido
  perform public.notify(array(select user_id from public.admins), 'Pedido de acesso', 'Alguém pediu para entrar no Lumus.', '/usuarios');
  perform public.dispatch_now();
end $$;
create function public.invite_check(p_phone text, p_code text) returns boolean language plpgsql security definer set search_path = '' as $$
declare i public.invites;
begin
  select * into i from public.invites where phone = p_phone for update;
  if i.id is null or i.expires_at <= clock_timestamp() or i.failures >= 5 then perform public.pin_decoy(p_code); return false; end if;
  if i.code_hash = extensions.crypt(coalesce(p_code, ''), i.code_hash) then return true; end if;
  update public.invites set failures = failures + 1 where id = i.id;
  return false;
end $$;
create function public.invite_accept(p_phone text, p_code text, p_secret text, p_user uuid) returns boolean language plpgsql security definer set search_path = '' as $$
declare i public.invites; room uuid;
begin
  if p_secret is null or not public.invite_check(p_phone, p_code) or public.phone_taken(p_phone) then return false; end if;
  select * into i from public.invites where phone = p_phone;
  if i.host_id is not null then
    select space_id into room from public.profiles where id = i.host_id;
    perform 1 from public.spaces where id = room for update;
    if not public.licensed(i.host_id) or cardinality(public.people_of(room)) > 1 then return false; end if;
  end if;
  insert into public.profiles (id, name) values (p_user, i.name);
  if room is not null then update public.profiles set space_id = room where id = p_user; end if;
  insert into public.licenses (user_id, until, can_invite) values (p_user, i.until, i.can_invite);
  insert into public.pin_logins (user_id, phone, pin_hash) values (p_user, p_phone, extensions.crypt(p_secret, extensions.gen_salt('bf', 10)));
  delete from public.invites where id = i.id;
  delete from public.access_requests where phone = p_phone;
  if i.host_id is not null then perform public.notify(array[i.host_id], i.name || ' entrou no Lumus', 'Vocês já dividem o mesmo espaço.', '/ajustes#dupla'); end if;
  return true;
end $$;

-- ---------- Admin: pessoas e licenças, nunca o conteúdo ----------
create function public.need_admin() returns void language plpgsql stable security definer set search_path = '' as $$
begin if not public.is_admin() then raise exception 'Sem acesso'; end if; end $$;
create function public.admin_overview() returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.need_admin();
  return jsonb_build_object(
    'users', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'phone', k.phone, 'admin', a.user_id is not null, 'active', l.active, 'until', l.until, 'can_invite', l.can_invite,
        'licensed', public.licensed(p.id), 'created_at', l.created_at, 'partner', o.id,
        'offer', (select jsonb_build_object('user_id', f.user_id, 'host_id', f.host_id, 'user_ok', f.user_ok, 'host_ok', f.host_ok) from public.pair_offers f where p.id in (f.user_id, f.host_id) limit 1)) order by p.name, p.id), '[]')
      from public.profiles p left join public.licenses l on l.user_id = p.id left join public.pin_logins k on k.user_id = p.id left join public.admins a on a.user_id = p.id
      left join public.profiles o on o.space_id = p.space_id and o.id <> p.id and o.guest_of is null where p.guest_of is null),
    'requests', (select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'name', r.name, 'phone', r.phone, 'refused', r.refused, 'created_at', r.created_at) order by r.created_at), '[]')
      from public.access_requests r where not exists (select 1 from public.invites i where i.phone = r.phone)),
    'invites', (select coalesce(jsonb_agg(jsonb_build_object('id', i.id, 'name', i.name, 'phone', i.phone, 'expires_at', i.expires_at, 'host', h.name, 'until', i.until, 'can_invite', i.can_invite) order by i.created_at), '[]')
      from public.invites i left join public.profiles h on h.id = i.host_id));
end $$;
create function public.admin_invite(p_phone text, p_name text, p_until date, p_can_invite boolean) returns text language plpgsql security definer set search_path = '' as $$
begin
  perform public.need_admin();
  if public.phone_taken(p_phone) then raise exception 'Este telefone já tem conta no Lumus.'; end if;
  return public.new_invite(p_phone, p_name, null, p_until, coalesce(p_can_invite, false));
end $$;
create function public.admin_cancel_invite(p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.need_admin();
  delete from public.invites where id = p_id;
end $$;
-- Recusado fica guardado: o mesmo telefone não pede de novo. Apagar o pedido libera
create function public.admin_refuse(p_id uuid, p_delete boolean default false) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.need_admin();
  if p_delete then delete from public.access_requests where id = p_id; else update public.access_requests set refused = true where id = p_id; end if;
end $$;
create function public.admin_license(p_user uuid, p_active boolean, p_until date, p_can_invite boolean) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.need_admin();
  if not exists (select 1 from public.profiles where id = p_user and guest_of is null) then raise exception 'Pessoa não encontrada'; end if;
  if exists (select 1 from public.admins where user_id = p_user) and (not p_active or p_until is not null) then raise exception 'A licença do admin não vence nem é suspensa.'; end if;
  insert into public.licenses (user_id, active, until, can_invite) values (p_user, p_active, p_until, p_can_invite)
    on conflict (user_id) do update set active = excluded.active, until = excluded.until, can_invite = excluded.can_invite;
end $$;
create function public.alone(p_user uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = p_user and guest_of is null and space_id = home_id and cardinality(public.people_of(space_id)) = 1)
$$;
create function public.admin_pair(p_user uuid, p_host uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.need_admin();
  if p_user = p_host or not public.alone(p_user) or not public.alone(p_host) then raise exception 'Só dá para ligar duas pessoas que ainda não têm dupla.'; end if;
  delete from public.pair_offers where user_id in (p_user, p_host) or host_id in (p_user, p_host);
  insert into public.pair_offers (user_id, host_id) values (p_user, p_host);
  perform public.notify(array[p_user, p_host], 'Convite para dividir o Lumus', 'Abra Ajustes para aceitar ou recusar.', '/ajustes#dupla');
  perform public.dispatch_now();
end $$;
create function public.admin_unpair(p_user uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.need_admin();
  if exists (select 1 from public.pair_offers where p_user in (user_id, host_id)) then delete from public.pair_offers where p_user in (user_id, host_id);
  else perform public.split_pair((select space_id from public.profiles where id = p_user)); end if;
end $$;
create function public.answer_pair(p_ok boolean) returns boolean language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); f public.pair_offers;
begin
  if not public.is_member() then raise exception 'Sem acesso'; end if;
  select * into f from public.pair_offers where me in (user_id, host_id) for update;
  if f.user_id is null then raise exception 'Este convite não existe mais.'; end if;
  if not coalesce(p_ok, false) then delete from public.pair_offers where user_id = f.user_id; return false; end if;
  update public.pair_offers set user_ok = user_ok or user_id = me, host_ok = host_ok or host_id = me where user_id = f.user_id returning * into f;
  if not (f.user_ok and f.host_ok) then return false; end if;
  if not public.alone(f.user_id) or not public.alone(f.host_id) then raise exception 'Uma das pessoas já tem dupla.'; end if;
  perform public.move_person(f.user_id, (select space_id from public.profiles where id = f.host_id), true);
  return true;
end $$;

create or replace function public.pin_status() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if not (public.is_member() or public.is_guest()) then raise exception 'sem acesso'; end if;
  return jsonb_build_object('user_id', me,
    'phone', (select phone from public.pin_logins where user_id = me),
    'partner_ready', exists (select 1 from public.pin_logins where user_id = public.chat_partner()),
    'guests_ready', (select coalesce(jsonb_agg(l.user_id), '[]') from public.pin_logins l join public.profiles p on p.id = l.user_id where p.guest_of = me),
    'admin', public.is_admin(), 'licensed', public.licensed(),
    'until', (select until from public.licenses where user_id = me), 'can_invite', coalesce((select can_invite from public.licenses where user_id = me), false),
    'joined', exists (select 1 from public.profiles where id = me and space_id <> home_id),
    'invite', (select jsonb_build_object('name', name, 'phone', phone, 'expires_at', expires_at) from public.invites where host_id = me limit 1),
    'offer', (select jsonb_build_object('name', o.name, 'joining', f.user_id = me, 'mine_ok', case when f.user_id = me then f.user_ok else f.host_ok end)
      from public.pair_offers f join public.profiles o on o.id = case when f.user_id = me then f.host_id else f.user_id end where me in (f.user_id, f.host_id) limit 1));
end $$;

-- ---------- Quem pode chamar o quê ----------
do $$ declare f record; begin
  for f in select p.oid::regprocedure as fn, p.proname from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in (
    'my_space','with_me','moving','seed_areas','place_person','after_person','is_admin','licensed','may_write','need_license','fill_space','space_tables','people_of','audience','move_person','split_pair','leave_pair',
    'new_invite','phone_taken','invite_partner','cancel_invite','request_access','invite_check','invite_accept','need_admin','admin_overview','admin_invite','admin_cancel_invite','admin_refuse',
    'admin_license','alone','admin_pair','admin_unpair','answer_pair') loop
    execute format('revoke execute on function %s from public, anon, authenticated, service_role', f.fn);
    if f.proname in ('my_space','with_me','moving','may_write','is_admin','leave_pair','invite_partner','cancel_invite','admin_overview','admin_invite','admin_cancel_invite','admin_refuse','admin_license','admin_pair','admin_unpair','answer_pair') then
      execute format('grant execute on function %s to authenticated', f.fn);
    elsif f.proname in ('request_access','invite_check','invite_accept') then
      execute format('grant execute on function %s to service_role', f.fn);
    end if;
  end loop;
end $$;
