-- Tópico passa a ser opcional: um registro fica em um tópico ou direto na área (area preenchida, topic_id vazio), nunca nos dois.
-- Os que já existem continuam nos tópicos deles; nada é movido.
alter table public.topic_items
  alter column topic_id drop not null,
  add column area text references public.areas(id) on delete restrict,
  add constraint topico_ou_area check (num_nonnulls(topic_id, area) = 1);
create index on public.topic_items (area);

-- Direto na área valem as mesmas regras do tópico: área privada só tem registro privado do dono; em finanças, só do casal
create or replace function public.check_topic_item() returns trigger language plpgsql security definer set search_path = '' as $$
declare t public.topics; a public.areas;
begin
  if new.topic_id is null then
    select * into a from public.areas where id = new.area;
    if a.id is null or (a.visibility = 'private' and a.owner_id is distinct from new.owner_id) then raise exception 'Área não encontrada'; end if;
    if a.visibility = 'private' and new.visibility <> 'private' then raise exception 'Esta área é só sua'; end if;
    if a.id = 'financas' and new.visibility <> 'couple' then raise exception 'Finanças são sempre dos dois'; end if;
    return new;
  end if;
  select * into t from public.topics where id = new.topic_id;
  if t.id is null or (t.visibility = 'private' and t.owner_id <> new.owner_id) then raise exception 'Tópico não encontrado'; end if;
  if t.visibility = 'private' and new.visibility <> 'private' then raise exception 'Este tópico é só seu'; end if;
  if t.area = 'financas' and new.visibility <> 'couple' then raise exception 'Finanças são sempre dos dois'; end if;
  return new;
end $$;

-- Assistente: registro direto exige acesso à área inteira (ter só um tópico dela não basta); no tópico, continua como na 007
alter policy assistente on public.topic_items using ((select public.assistant_reads(null)) and (owner_id = auth.uid() or visibility in ('shared','couple'))
  and case when topic_id is null then public.assistant_level(area) > 0 else exists (select 1 from public.topics t where t.id = topic_id) end);

-- Iguais às da 006, agora também com os registros diretos
create or replace function public.export_area(p_area text) returns jsonb language plpgsql stable set search_path = '' as $$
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
    from public.topic_items i left join public.topics x on x.id = i.topic_id where coalesce(i.area, x.area) = p_area;
  n := n + jsonb_array_length(part);
  tables := tables || jsonb_build_object('topic_items', part);
  if p_area = 'casa' then
    select coalesce(jsonb_agg(to_jsonb(l) order by l.done_at), '[]') into part from public.chore_logs l;
    tables := tables || jsonb_build_object('chore_logs', part);
  end if;
  return jsonb_build_object('area', a, 'topics', tp, 'records', n, 'tables', tables);
end $$;

create or replace function public.delete_area(p_area text, p_records int) returns void language plpgsql security definer set search_path = '' as $$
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
    from public.topic_items i left join public.topics x on x.id = i.topic_id where coalesce(i.area, x.area) = p_area;
  if blocked > 0 then raise exception 'A outra pessoa tem registros só dela nesta área, então ela não pode ser apagada. Você pode ocultar a área na sua tela.'; end if;
  if n <> p_records then raise exception 'Os registros desta área mudaram. Feche, abra de novo e baixe um backup atualizado.'; end if;

  delete from public.topic_items where area = p_area or topic_id in (select id from public.topics where area = p_area);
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

-- Igual à da 008, com a área em topic_items
create or replace function public.assistant_fields(p_table text) returns text[] language sql immutable set search_path = '' as $$
  select case p_table
    when 'exams' then array['title','date','notes','visibility']
    when 'appointments' then array['title','date','time','notes','visibility']
    when 'workouts' then array['title','date','minutes','done','visibility']
    when 'tasks' then array['title','due_date','notes','visibility']
    when 'goals' then array['title','area','due_date','notes','visibility']
    when 'pdi_actions' then array['title','due_date','notes','visibility']
    when 'books' then array['title','author','visibility']
    when 'reading_notes' then array['title','notes','visibility']
    when 'people' then array['title','relation','birthday','notes','visibility']
    when 'important_dates' then array['title','date','yearly','visibility']
    when 'meetups' then array['title','date','notes','visibility']
    when 'devotionals' then array['title','date','notes','visibility']
    when 'prayers' then array['title','notes','visibility']
    when 'chores' then array['title','due_date','recurrence','assignee','visibility']
    when 'shopping_items' then array['title','quantity','category','visibility']
    when 'topic_items' then array['title','topic_id','area','date','notes','visibility']
    when 'bills' then array['title','amount','due_date','recurrence','category_id','linked_to']
    when 'transactions' then array['title','amount','kind','date','category_id','linked_to']
  end
$$;

-- Iguais às da 010, aceitando o registro direto na área
create or replace function public.assistant_create(p_table text, p_data jsonb, p_repeat boolean default false) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid(); fields text[] := public.assistant_fields(p_table); d jsonb := jsonb_strip_nulls(p_data);
  t public.topics; a public.areas; v_area text; bad text; cols text; req text; new_id uuid;
begin
  perform public.assistant_gate(null);
  if fields is null or jsonb_typeof(d) is distinct from 'object' then raise exception 'Este tipo de registro não pode ser criado por assistente.'; end if;
  select string_agg(k, ', ') into bad from jsonb_object_keys(d) k where not k = any (fields);
  if bad is not null then raise exception 'Campos não aceitos: %', bad; end if;
  if length(trim(coalesce(d->>'title', ''))) not between 1 and 200 or length(d::text) > 6000 then raise exception 'O título precisa ter de 1 a 200 letras, e o texto não pode ser tão longo.'; end if;

  if p_table = 'topic_items' and num_nonnulls(d->>'topic_id', d->>'area') <> 1 then
    raise exception 'Informe o tópico ou, para registrar direto na área, só a área.';
  elsif p_table = 'topic_items' and d ? 'area' then
    select * into a from public.areas x where x.id = d->>'area' and (x.owner_id = me or x.visibility = 'couple');
    if a.id is null then raise exception 'Área não encontrada'; end if;
    v_area := a.id;
  elsif p_table = 'topic_items' then
    select * into t from public.topics x where x.id = (d->>'topic_id')::uuid and (x.owner_id = me or x.visibility = 'couple');
    if t.id is null then raise exception 'Tópico não encontrado'; end if;
    v_area := t.area;
  elsif p_table = 'goals' then
    if coalesce(d->>'area', 'profissional') not in ('profissional', 'casal') then raise exception 'Área da meta inválida'; end if;
    v_area := case d->>'area' when 'casal' then 'casa' else 'profissional' end;
  else
    select o.id into v_area from unnest(array['saude','financas','profissional','social','espiritual','leituras','casa']) o(id) where p_table = any (public.area_tables(o.id));
  end if;
  perform public.assistant_gate(v_area, t.id);
  if not exists (select 1 from public.areas where id = v_area) then raise exception 'A área deste tipo de registro foi apagada do Lumus.'; end if;
  if exists (select 1 from jsonb_array_elements_text(coalesce(d->'linked_to', '[]')) l(id) where l.id not in (select id::text from public.profiles)) then raise exception 'Pessoa não encontrada'; end if;

  -- Sem dizer quem vê, vale o que a pessoa escolheu em Ajustes para a área
  if 'visibility' = any (fields) and not d ? 'visibility' then
    d := d || jsonb_build_object('visibility', case when 'private' in (t.visibility, a.visibility) then 'private' when v_area = 'financas' then 'couple'
      else coalesce((select coalesce(p.area_visibility->>v_area, 'shared') from public.preferences p where p.user_id = me),
        case v_area when 'saude' then 'private' when 'casa' then 'couple' else 'shared' end) end);
  end if;

  req := md5(p_table || d::text);
  if not p_repeat and exists (select 1 from public.assistant_log l where l.user_id = me and l.request = req and l.created_at > now() - interval '5 minutes') then
    raise exception 'Um registro igual foi criado há poucos minutos, então nada foi criado agora. Se a pessoa quer mesmo outro, envie de novo com repetir = true.';
  end if;

  select string_agg(quote_ident(k), ', ') into cols from jsonb_object_keys(d) k;
  execute format('insert into public.%1$I (%2$s) select %2$s from jsonb_populate_record(null::public.%1$I, $1) returning id', p_table, cols) into new_id using d;
  -- As áreas começam vazias: sem o modelo na tela, o registro ficaria escondido
  if p_table <> 'topic_items' then
    insert into public.active_tabs (user_id, area, tab) values (me, v_area, p_table) on conflict do nothing;
  end if;
  delete from public.assistant_log where user_id = me and created_at < now() - interval '90 days';
  insert into public.assistant_log (user_id, client_id, action, table_name, record_id, title, request)
    values (me, auth.jwt()->>'client_id', 'criou', p_table, new_id, d->>'title', req);
  return new_id;
end $$;

create or replace function public.assistant_complete(p_table text, p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid(); r jsonb; after jsonb; t public.topics; v_area text; done_if text; change text; already boolean;
begin
  perform public.assistant_gate(null);
  select c.done_if, c.change into done_if, change from (values
    ('tasks', 'done', 'done = true'), ('chores', 'done', 'done = true'), ('workouts', 'done', 'done = true'),
    ('shopping_items', 'done', 'done = true'), ('topic_items', 'done', 'done = true'),
    ('goals', 'progress >= 100', 'progress = 100'), ('pdi_actions', 'progress >= 100', 'progress = 100'),
    ('bills', 'paid', 'paid = true'), ('prayers', 'answered', 'answered = true'),
    ('books', 'status = ''concluido''', 'status = ''concluido''')) c(tbl, done_if, change) where c.tbl = p_table;
  if change is null then raise exception 'Este tipo de registro não tem como ser concluído.'; end if;

  execute format('select to_jsonb(x), %s from public.%I x where x.id = $1 for update', done_if, p_table) into r, already using p_id;
  if r is null or (p_table <> 'bills' and r->>'owner_id' <> me::text and r->>'visibility' <> 'couple') then
    raise exception 'Registro não encontrado, ou só quem criou pode concluir.';
  end if;
  if p_table = 'topic_items' then select * into t from public.topics where id = (r->>'topic_id')::uuid; v_area := coalesce(t.area, r->>'area');
  elsif p_table = 'goals' then v_area := case r->>'area' when 'casal' then 'casa' else 'profissional' end;
  else select a.id into v_area from unnest(array['saude','financas','profissional','social','espiritual','leituras','casa']) a(id) where p_table = any (public.area_tables(a.id));
  end if;
  perform public.assistant_gate(v_area, t.id);
  -- Tarefa que se repete volta a ficar aberta: sem isto, um pedido reenviado pularia mais um dia
  if already or exists (select 1 from public.assistant_log l where l.user_id = me and l.action = 'concluiu' and l.record_id = p_id and l.created_at > now() - interval '5 minutes') then
    return r || '{"ja_estava": true}';
  end if;

  execute format('update public.%1$I set %2$s where id = $1 returning to_jsonb(%1$I)', p_table, change) into after using p_id;
  insert into public.assistant_log (user_id, client_id, action, table_name, record_id, title)
    values (me, auth.jwt()->>'client_id', 'concluiu', p_table, p_id, r->>'title');
  return after || '{"ja_estava": false}';
end $$;
