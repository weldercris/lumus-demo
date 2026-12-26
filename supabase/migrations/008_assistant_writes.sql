-- Assistentes de IA registram por conversa. Eles continuam sem escrita nas tabelas (is_member() segue falsa):
-- só chamam assistant_create e assistant_complete, com tipos e campos fechados. Nada aqui apaga ou edita texto.
alter table public.assistants add column can_write boolean not null default false;

-- Histórico do que cada assistente fez; também serve para o limite por dia e para não repetir um pedido reenviado
create table public.assistant_log (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  client_id text not null,
  action text not null check (action in ('criou','concluiu')),
  table_name text not null, record_id uuid not null, title text not null,
  request text, -- resumo do pedido, só para reconhecer repetição
  created_at timestamptz not null default now()
);
create index on public.assistant_log (user_id, created_at);
alter table public.assistant_log enable row level security;
create policy meu on public.assistant_log for select to authenticated using (public.is_member() and user_id = auth.uid());
revoke all on public.assistant_log from anon, authenticated;
grant select on public.assistant_log to authenticated;
grant all on public.assistant_log to service_role;

-- O que pode ser criado, e com quais campos. Fora da lista (terapia, saldos, categorias, áreas...) é recusado
create function public.assistant_fields(p_table text) returns text[] language sql immutable set search_path = '' as $$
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
    when 'topic_items' then array['title','topic_id','date','notes','visibility']
    when 'bills' then array['title','amount','due_date','recurrence','category_id','linked_to']
    when 'transactions' then array['title','amount','kind','date','category_id','linked_to']
  end
$$;

-- Confere a permissão e trava a linha do assistente: dois pedidos ao mesmo tempo entram em fila
create function public.assistant_gate(p_area text) returns void language plpgsql security definer set search_path = '' as $$
declare a public.assistants;
begin
  select * into a from public.assistants where public.is_assistant() and user_id = auth.uid() and client_id = auth.jwt()->>'client_id' for update;
  if a.user_id is null then raise exception 'Este assistente não está autorizado no Lumus. Peça para a pessoa conectar de novo.'; end if;
  if not a.can_write then raise exception 'Este assistente só pode consultar. Para registrar, a pessoa precisa permitir no Lumus, em Ajustes > Assistentes de IA.'; end if;
  if p_area = 'saude' and not a.health then raise exception 'Este assistente não tem acesso à área Saúde. A pessoa pode permitir em Ajustes > Assistentes de IA.'; end if;
  if (select count(*) from public.assistant_log l where l.user_id = a.user_id and l.client_id = a.client_id and l.created_at > now() - interval '1 day') >= 100 then
    raise exception 'O limite de 100 registros por dia feitos por este assistente foi atingido. Registre direto no Lumus.';
  end if;
end $$;

create function public.assistant_create(p_table text, p_data jsonb, p_repeat boolean default false) returns uuid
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
  perform public.assistant_gate(v_area);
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

-- Marca como feito, pago, respondido ou lido. Vale a regra do app: só o que é da pessoa ou dos dois
create function public.assistant_complete(p_table text, p_id uuid) returns jsonb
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
  perform public.assistant_gate(v_area);
  -- Tarefa que se repete volta a ficar aberta: sem isto, um pedido reenviado pularia mais um dia
  if already or exists (select 1 from public.assistant_log l where l.user_id = me and l.action = 'concluiu' and l.record_id = p_id and l.created_at > now() - interval '5 minutes') then
    return r || '{"ja_estava": true}';
  end if;

  execute format('update public.%1$I set %2$s where id = $1 returning to_jsonb(%1$I)', p_table, change) into after using p_id;
  insert into public.assistant_log (user_id, client_id, action, table_name, record_id, title)
    values (me, auth.jwt()->>'client_id', 'concluiu', p_table, p_id, r->>'title');
  return after || '{"ja_estava": false}';
end $$;

revoke execute on function public.assistant_fields(text), public.assistant_gate(text), public.assistant_create(text, jsonb, boolean), public.assistant_complete(text, uuid) from public, anon, authenticated;
grant execute on function public.assistant_create(text, jsonb, boolean), public.assistant_complete(text, uuid) to authenticated;
