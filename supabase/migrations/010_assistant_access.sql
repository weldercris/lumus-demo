-- Permissão detalhada por assistente: tudo (como antes) ou só as áreas e os tópicos escolhidos, cada um para ler ou para ler e registrar
alter table public.assistants
  add column label text check (length(trim(label)) between 1 and 40), -- apelido dado pela pessoa
  add column all_areas boolean not null default false; -- health e can_write só valem quando é true
-- Quem já estava conectado continua como estava
update public.assistants set all_areas = true;

-- Uma linha por área inteira ou por tópico avulso. Ter a linha já permite ler; sem linha, fechado (inclusive área nova)
create table public.assistant_access (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid(),
  client_id text not null,
  area text references public.areas(id) on delete cascade,
  topic_id uuid references public.topics(id) on delete cascade,
  can_write boolean not null default false,
  created_at timestamptz not null default now(),
  foreign key (user_id, client_id) references public.assistants (user_id, client_id) on delete cascade,
  check (num_nonnulls(area, topic_id) = 1),
  unique (user_id, client_id, area), unique (user_id, client_id, topic_id)
);
create index on public.assistant_access (area);
create index on public.assistant_access (topic_id);
alter table public.assistant_access enable row level security;
create policy meu on public.assistant_access for all to authenticated using (public.is_member() and user_id = auth.uid())
  with check (public.is_member() and user_id = auth.uid()
    and (area is null or exists (select 1 from public.areas a where a.id = area))
    and (topic_id is null or exists (select 1 from public.topics t where t.id = topic_id)));
revoke all on public.assistant_access from anon, authenticated;
grant select, insert, delete on public.assistant_access to authenticated;
grant all on public.assistant_access to service_role;

-- 0 = não acessa, 1 = lê, 2 = lê e registra. O tópico só soma ao que a área já permite
create function public.assistant_level(p_area text, p_topic uuid default null) returns int
language sql stable security definer set search_path = '' as $$
  select coalesce(max(case
    when a.all_areas then case when p_area = 'saude' and not a.health then 0 when a.can_write then 2 else 1 end
    else coalesce((select max(case when x.can_write then 2 else 1 end) from public.assistant_access x
      where x.user_id = a.user_id and x.client_id = a.client_id and (x.area = p_area or x.topic_id = p_topic)), 0) end), 0)
  from public.assistants a where public.is_assistant() and a.user_id = auth.uid() and a.client_id = auth.jwt()->>'client_id'
$$;
-- Sem área: só diz se está conectado
create or replace function public.assistant_reads(p_area text) returns boolean language sql stable security definer set search_path = '' as $$
  select case when p_area is not null then public.assistant_level(p_area) > 0
    else public.is_assistant() and exists (select 1 from public.assistants a where a.user_id = auth.uid() and a.client_id = auth.jwt()->>'client_id') end
$$;
-- Com um tópico liberado, o nome da área dele também aparece
create function public.assistant_sees_area(p_area text) returns boolean language sql stable security definer set search_path = '' as $$
  select public.assistant_level(p_area) > 0 or exists (select 1 from public.topics t where t.area = p_area and public.assistant_level(p_area, t.id) > 0)
$$;
revoke execute on function public.assistant_level(text, uuid), public.assistant_sees_area(text) from public, anon, authenticated;
grant execute on function public.assistant_level(text, uuid), public.assistant_sees_area(text) to authenticated;

alter policy assistente on public.areas using ((owner_id = auth.uid() or visibility = 'couple') and public.assistant_sees_area(id));
alter policy assistente on public.topics using ((owner_id = auth.uid() or visibility = 'couple') and public.assistant_level(area, id) > 0);
-- Meta do casal pertence a Casa, não a Profissional
alter policy assistente on public.goals using ((owner_id = auth.uid() or visibility in ('shared','couple'))
  and case when area = 'casal' then (select public.assistant_reads('casa')) else (select public.assistant_reads('profissional')) end);

drop function public.assistant_gate(text);
create function public.assistant_gate(p_area text, p_topic uuid default null) returns void language plpgsql security definer set search_path = '' as $$
declare a public.assistants; lvl int;
begin
  select * into a from public.assistants where public.is_assistant() and user_id = auth.uid() and client_id = auth.jwt()->>'client_id' for update;
  if a.user_id is null then raise exception 'Este assistente não está autorizado no Lumus. Peça para a pessoa conectar de novo.'; end if;
  if not (case when a.all_areas then a.can_write
    else exists (select 1 from public.assistant_access x where x.user_id = a.user_id and x.client_id = a.client_id and x.can_write) end) then
    raise exception 'Este assistente só pode consultar. Para registrar, a pessoa precisa permitir no Lumus, em Ajustes > Assistentes de IA.';
  end if;
  if p_area is not null then
    lvl := public.assistant_level(p_area, p_topic);
    if lvl = 0 and p_area = 'saude' then raise exception 'Este assistente não tem acesso à área Saúde. A pessoa pode permitir em Ajustes > Assistentes de IA.'; end if;
    if lvl = 0 then raise exception 'Este assistente não tem acesso a esta área. A pessoa pode permitir em Ajustes > Assistentes de IA.'; end if;
    if lvl = 1 then raise exception 'Aqui este assistente só pode consultar. A pessoa pode permitir registrar em Ajustes > Assistentes de IA.'; end if;
  end if;
  if (select count(*) from public.assistant_log l where l.user_id = a.user_id and l.client_id = a.client_id and l.created_at > now() - interval '1 day') >= 100 then
    raise exception 'O limite de 100 registros por dia feitos por este assistente foi atingido. Registre direto no Lumus.';
  end if;
end $$;
revoke execute on function public.assistant_gate(text, uuid) from public, anon, authenticated;

-- A pessoa salva tudo de uma vez. Roda com as regras de quem chama: um assistente não passa daqui
create function public.set_assistant_access(p_client text, p_label text, p_all boolean, p_health boolean, p_write boolean, p_access jsonb default '[]')
returns void language plpgsql set search_path = '' as $$
begin
  insert into public.assistants (client_id, label, all_areas, health, can_write)
    values (p_client, nullif(trim(p_label), ''), p_all, p_all and p_health, p_all and p_write)
    on conflict (user_id, client_id) do update set label = excluded.label, all_areas = excluded.all_areas, health = excluded.health, can_write = excluded.can_write;
  delete from public.assistant_access where user_id = auth.uid() and client_id = p_client;
  if not p_all then
    insert into public.assistant_access (client_id, area, topic_id, can_write)
      select p_client, x.area, x.topic_id, coalesce(x.can_write, false) from jsonb_to_recordset(p_access) x(area text, topic_id uuid, can_write boolean);
  end if;
end $$;
revoke execute on function public.set_assistant_access(text, text, boolean, boolean, boolean, jsonb) from public, anon, authenticated;
grant execute on function public.set_assistant_access(text, text, boolean, boolean, boolean, jsonb) to authenticated;

-- Iguais às da 008; só a conferência final passou a considerar também o tópico
create or replace function public.assistant_create(p_table text, p_data jsonb, p_repeat boolean default false) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid(); fields text[] := public.assistant_fields(p_table); d jsonb := jsonb_strip_nulls(p_data);
  t public.topics; v_area text; bad text; cols text; req text; new_id uuid;
begin
  perform public.assistant_gate(null);
  if fields is null or jsonb_typeof(d) is distinct from 'object' then raise exception 'Este tipo de registro não pode ser criado por assistente.'; end if;
  select string_agg(k, ', ') into bad from jsonb_object_keys(d) k where not k = any (fields);
  if bad is not null then raise exception 'Campos não aceitos: %', bad; end if;
  if length(trim(coalesce(d->>'title', ''))) not between 1 and 200 or length(d::text) > 6000 then raise exception 'O título precisa ter de 1 a 200 letras, e o texto não pode ser tão longo.'; end if;

  if p_table = 'topic_items' then
    select * into t from public.topics x where x.id = (d->>'topic_id')::uuid and (x.owner_id = me or x.visibility = 'couple');
    if t.id is null then raise exception 'Tópico não encontrado'; end if;
    v_area := t.area;
  elsif p_table = 'goals' then
    if coalesce(d->>'area', 'profissional') not in ('profissional', 'casal') then raise exception 'Área da meta inválida'; end if;
    v_area := case d->>'area' when 'casal' then 'casa' else 'profissional' end;
  else
    select a.id into v_area from unnest(array['saude','financas','profissional','social','espiritual','leituras','casa']) a(id) where p_table = any (public.area_tables(a.id));
  end if;
  perform public.assistant_gate(v_area, t.id);
  if not exists (select 1 from public.areas where id = v_area) then raise exception 'A área deste tipo de registro foi apagada do Lumus.'; end if;
  if exists (select 1 from jsonb_array_elements_text(coalesce(d->'linked_to', '[]')) l(id) where l.id not in (select id::text from public.profiles)) then raise exception 'Pessoa não encontrada'; end if;

  -- Sem dizer quem vê, vale o que a pessoa escolheu em Ajustes para a área
  if 'visibility' = any (fields) and not d ? 'visibility' then
    d := d || jsonb_build_object('visibility', case when t.visibility = 'private' then 'private' when v_area = 'financas' then 'couple'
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
  if p_table = 'topic_items' then select * into t from public.topics where id = (r->>'topic_id')::uuid; v_area := t.area;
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
