-- Áreas gerenciáveis: as sete originais viram linhas daqui e cada pessoa pode criar outras
create table public.areas (
  -- As originais têm id fixo porque os modelos prontos (exames, contas...) dependem dele
  id text primary key default gen_random_uuid()::text,
  name text not null check (length(trim(name)) between 1 and 30),
  hint text not null default '' check (length(hint) <= 60),
  color text not null default '#1B1840' check (color ~ '^#[0-9A-Fa-f]{6}$'),
  icon text not null default 'estrela' check (icon ~ '^[a-z]{1,20}$'),
  visibility text not null default 'couple' check (visibility in ('private','couple')),
  owner_id uuid default auth.uid() references public.profiles(id),
  created_at timestamptz not null default now(),
  constraint id_valido check (id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
    or (id in ('saude','financas','profissional','social','espiritual','leituras','casa') and visibility = 'couple'))
);
insert into public.areas (id, name, hint, color, icon, owner_id, created_at) values
  ('saude', 'Saúde', 'Exames, treino, terapia', '#17684B', 'saude', null, '2026-01-01 00:00:01Z'),
  ('financas', 'Finanças', 'Contas e check-ups', '#2B44B8', 'financas', null, '2026-01-01 00:00:02Z'),
  ('profissional', 'Profissional', 'Metas, PDI, tarefas', '#5B2E91', 'profissional', null, '2026-01-01 00:00:03Z'),
  ('social', 'Social', 'Família e amigos', '#8E1F4F', 'social', null, '2026-01-01 00:00:04Z'),
  ('espiritual', 'Espiritual', 'Deus, igreja, comunhão', '#7A5200', 'espiritual', null, '2026-01-01 00:00:05Z'),
  ('leituras', 'Leituras', 'Livros e anotações', '#3D4A5C', 'leituras', null, '2026-01-01 00:00:06Z'),
  ('casa', 'Casa', 'Tarefas, compras, metas', '#0C6670', 'casa', null, '2026-01-01 00:00:07Z');

alter table public.areas enable row level security;
create policy ver on public.areas for select to authenticated using (public.is_member() and (owner_id = auth.uid() or visibility = 'couple'));
create policy criar on public.areas for insert to authenticated with check (public.is_member() and owner_id = auth.uid());
create policy editar on public.areas for update to authenticated
  using (public.is_member() and (owner_id = auth.uid() or visibility = 'couple'))
  with check (public.is_member() and (owner_id = auth.uid() or visibility = 'couple'));
revoke all on public.areas from anon, authenticated;
-- Quem vê é definido ao criar; apagar só por delete_area
grant select, insert (id, name, hint, color, icon, visibility), update (name, hint, color, icon) on public.areas to authenticated;
grant all on public.areas to service_role;

-- As listas fixas de áreas dão lugar ao cadastro
alter table public.topics drop constraint topics_area_check;
alter table public.topics add constraint topics_area_fkey foreign key (area) references public.areas(id) on delete restrict;
delete from public.active_tabs where area not in (select id from public.areas);
alter table public.active_tabs add constraint active_tabs_area_fkey foreign key (area) references public.areas(id) on delete cascade;
alter table public.preferences drop constraint preferences_joined_areas_check;
alter table public.preferences
  add column hidden_areas text[] not null default '{}', -- só some da tela da própria pessoa
  add column area_order text[] not null default '{}';

-- Área privada só tem tópico privado do dono
create function public.check_topic_area() returns trigger language plpgsql security definer set search_path = '' as $$
declare a public.areas;
begin
  select * into a from public.areas where id = new.area;
  if a.id is null or (a.visibility = 'private' and a.owner_id is distinct from new.owner_id) then raise exception 'Área não encontrada'; end if;
  if a.visibility = 'private' and new.visibility <> 'private' then raise exception 'Esta área é só sua'; end if;
  return new;
end $$;
create trigger area before insert on public.topics for each row execute function public.check_topic_area();

-- Tabelas dos modelos prontos de cada área original
create function public.area_tables(p_area text) returns text[] language sql immutable set search_path = '' as $$
  select case p_area
    when 'saude' then array['exams','appointments','workouts','therapy_notes']
    when 'financas' then array['bills','transactions','accounts','finance_checkups','finance_categories']
    when 'profissional' then array['tasks','goals','pdi_actions']
    when 'social' then array['people','important_dates','meetups']
    when 'espiritual' then array['devotionals','prayers']
    when 'leituras' then array['books','reading_notes']
    when 'casa' then array['chores','shopping_items','goals']
    else array[]::text[] end
$$;

-- Backup: tudo que a pessoa vê na área. Sem security definer, as regras de acesso valem aqui também
create function public.export_area(p_area text) returns jsonb language plpgsql stable set search_path = '' as $$
declare
  t text; part jsonb; tables jsonb := '{}'; n int := 0; a jsonb; tp jsonb;
begin
  select to_jsonb(x) into a from public.areas x where x.id = p_area;
  if a is null then raise exception 'Área não encontrada'; end if;
  foreach t in array public.area_tables(p_area) loop
    execute format('select coalesce(jsonb_agg(to_jsonb(r) order by r.created_at), ''[]'') from public.%I r where %s', t,
      case when t = 'goals' then format('(r.area = ''casal'') = %L::boolean', p_area = 'casa') else 'true' end) into part;
    tables := tables || jsonb_build_object(t, part);
    n := n + jsonb_array_length(part);
  end loop;
  select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at), '[]') into tp from public.topics x where x.area = p_area;
  select coalesce(jsonb_agg(to_jsonb(i) order by i.created_at), '[]') into part
    from public.topic_items i join public.topics x on x.id = i.topic_id where x.area = p_area;
  n := n + jsonb_array_length(part);
  tables := tables || jsonb_build_object('topic_items', part);
  if p_area = 'casa' then
    select coalesce(jsonb_agg(to_jsonb(l) order by l.done_at), '[]') into part from public.chore_logs l;
    tables := tables || jsonb_build_object('chore_logs', part);
  end if;
  return jsonb_build_object('area', a, 'topics', tp, 'records', n, 'tables', tables);
end $$;

-- Apaga a área e o que há nela. Recusa se a outra pessoa tem algo que só ela pode apagar.
-- p_records = quantos registros a tela mostrou (e pôs no backup): se mudou, nada é apagado
create function public.delete_area(p_area text, p_records int) returns void language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid(); a public.areas; t text; scope text; c int; n int := 0; blocked int := 0;
begin
  if not public.is_member() then raise exception 'Sem acesso'; end if;
  select * into a from public.areas where id = p_area for update;
  if a.id is null or (a.visibility = 'private' and a.owner_id is distinct from me) then raise exception 'Área não encontrada'; end if;

  foreach t in array public.area_tables(p_area) loop
    scope := case when t = 'goals' then format('(area = ''casal'') = %L::boolean', p_area = 'casa') else 'true' end;
    if p_area <> 'financas' then
      execute format('select count(*) from public.%I where %s and owner_id <> $1 and visibility <> ''couple''', t, scope) into c using me;
      blocked := blocked + c;
    end if;
    execute format('select count(*) from public.%I where %s', t, scope) into c;
    n := n + c;
  end loop;
  select blocked + count(*) into blocked from public.topics where area = p_area and owner_id <> me and visibility <> 'couple';
  select blocked + count(*) filter (where i.owner_id <> me and i.visibility <> 'couple'), n + count(*) into blocked, n
    from public.topic_items i join public.topics x on x.id = i.topic_id where x.area = p_area;
  if blocked > 0 then raise exception 'A outra pessoa tem registros só dela nesta área, então ela não pode ser apagada. Você pode ocultar a área na sua tela.'; end if;
  if n <> p_records then raise exception 'Os registros desta área mudaram. Feche, abra de novo e baixe um backup atualizado.'; end if;

  delete from public.topic_items where topic_id in (select id from public.topics where area = p_area);
  delete from public.topics where area = p_area;
  foreach t in array public.area_tables(p_area) loop
    execute format('delete from public.%I where %s', t,
      case when t = 'goals' then format('(area = ''casal'') = %L::boolean', p_area = 'casa') else 'true' end);
  end loop;
  update public.preferences set joined_areas = array_remove(joined_areas, p_area), hidden_areas = array_remove(hidden_areas, p_area),
    area_order = array_remove(area_order, p_area)
    where p_area = any (joined_areas || hidden_areas || area_order);
  delete from public.areas where id = p_area;
end $$;

revoke execute on function public.check_topic_area(), public.area_tables(text), public.export_area(text), public.delete_area(text, int) from public, anon, authenticated;
grant execute on function public.area_tables(text), public.export_area(text), public.delete_area(text, int) to authenticated;

-- Igual à da 001, mas sem check-up financeiro quando a área Finanças não existe
create or replace function public.enqueue_reminders(p_now timestamptz default now()) returns void
language plpgsql security definer set search_path = '' as $$
declare
  local timestamp := p_now at time zone 'America/Sao_Paulo';
  today date := local::date;
  r record;
begin
  if extract(hour from local) < 8 then return; end if;

  for r in select * from public.bills where not paid and due_date between today and today + 1 loop
    perform public.notify(case when cardinality(r.linked_to) = 0 then public.everyone() else r.linked_to end,
      'Conta vencendo', r.title || case when r.due_date = today then ' vence hoje' else ' vence amanhã' end, '/area/financas',
      'bill:' || r.id || ':' || today);
  end loop;
  -- Saúde: texto genérico, para não aparecer detalhe na tela de bloqueio
  for r in select * from public.appointments where date = today + 1 loop
    perform public.notify(public.audience(r.owner_id, r.visibility), 'Compromisso amanhã', 'Abra o app para ver.', '/area/saude', 'appt:' || r.id || ':' || r.date);
  end loop;
  for r in select * from public.chores where not done and due_date = today loop
    perform public.notify(case when r.assignee is null or r.visibility = 'private' then public.audience(r.owner_id, r.visibility) else array[r.assignee] end,
      'Tarefa de casa para hoje', r.title, '/casa', 'chore:' || r.id || ':' || today);
  end loop;
  for r in
    select id, title, owner_id, visibility, case when yearly then public.next_yearly(date, today) else date end as day from public.important_dates
    union all
    select id, 'Aniversário de ' || title, owner_id, visibility, public.next_yearly(birthday, today) from public.people where birthday is not null
  loop
    if r.day - today in (7, 1, 0) then
      perform public.notify(public.audience(r.owner_id, r.visibility), 'Data importante',
        r.title || case r.day - today when 0 then ' é hoje' when 1 then ' é amanhã' else ' é daqui a 7 dias' end, '/area/social',
        'date:' || r.id || ':' || r.day || ':' || (r.day - today));
    end if;
  end loop;
  if exists (select 1 from public.areas where id = 'financas') and extract(day from today) = 1 then
    perform public.notify(public.everyone(), 'Check-up do mês', 'Fechem as contas e revisem as metas.', '/area/financas', 'monthly:' || to_char(today, 'YYYY-MM'));
  end if;
  if exists (select 1 from public.areas where id = 'financas') and to_char(today, 'MM-DD') = '12-26' then
    perform public.notify(public.everyone(), 'Check-up anual', 'Hora de revisar o ano.', '/area/financas', 'yearly:' || extract(year from today));
  end if;
end $$;
