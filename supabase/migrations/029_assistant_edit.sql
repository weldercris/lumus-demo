-- Assistente corrige registros que já existem, só com a permissão própria (desligada por padrão) e onde ele já pode registrar.
-- Muda título, data, anotações e os outros campos do tipo. Nunca muda quem vê, a área ou o tópico, e o que havia antes fica no histórico.
alter table public.assistants add column can_edit boolean not null default false;
alter table public.assistant_log add column before jsonb; -- só os campos que mudaram, como eram
alter table public.assistant_log drop constraint assistant_log_action_check;
alter table public.assistant_log add constraint assistant_log_action_check check (action in ('criou','concluiu','agendou','apagou','editou'));

-- Em p_data, só o que muda; null limpa a data ou as anotações
create function public.assistant_edit(p_table text, p_id uuid, p_data jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid(); client text := auth.jwt()->>'client_id';
  fields text[] := array(select f from unnest(public.assistant_fields(p_table)) f where f not in ('visibility', 'topic_id', 'area', 'done'));
  r jsonb; after jsonb; prev jsonb; t public.topics; v_area text; bad text; cols text;
begin
  perform public.assistant_gate(null);
  perform 1 from public.assistants where user_id = me and client_id = client and can_edit;
  if not found then raise exception 'Este assistente não pode editar registros. A pessoa pode permitir no Lumus, em Ajustes > Assistentes de IA > Permissões.'; end if;
  if cardinality(fields) = 0 then raise exception 'Este tipo de registro não pode ser editado por assistente.'; end if;
  if jsonb_typeof(p_data) is distinct from 'object' or p_data = '{}' then raise exception 'Informe o que muda.'; end if;
  select string_agg(k, ', ') into bad from jsonb_object_keys(p_data) k where not k = any (fields);
  if bad is not null then raise exception 'Campos não aceitos: %', bad; end if;
  if p_data ? 'title' and length(trim(coalesce(p_data->>'title', ''))) not between 1 and 200 or length(p_data::text) > 6000 then
    raise exception 'O título precisa ter de 1 a 200 letras, e o texto não pode ser tão longo.';
  end if;
  if exists (select 1 from jsonb_array_elements_text(case when jsonb_typeof(p_data->'linked_to') = 'array' then p_data->'linked_to' else '[]' end) l(id) where l.id not in (select id::text from public.profiles where guest_of is null)) then
    raise exception 'Pessoa não encontrada';
  end if;

  -- Mesma regra do app e de assistant_complete: só o que é da pessoa ou dos dois
  execute format('select to_jsonb(x) from public.%I x where x.id = $1 for update', p_table) into r using p_id;
  if r is null or (p_table not in ('bills', 'transactions') and r->>'owner_id' <> me::text and r->>'visibility' <> 'couple') then
    raise exception 'Registro não encontrado, ou só quem criou pode editar.';
  end if;
  if p_table = 'topic_items' then select * into t from public.topics where id = (r->>'topic_id')::uuid; v_area := coalesce(t.area, r->>'area');
  elsif p_table = 'goals' then v_area := case r->>'area' when 'casal' then 'casa' else 'profissional' end;
  else select a.id into v_area from unnest(array['saude','financas','profissional','social','espiritual','leituras','casa']) a(id) where p_table = any (public.area_tables(a.id));
  end if;
  perform public.assistant_gate(v_area, t.id);

  select string_agg(quote_ident(k), ', ') into cols from jsonb_object_keys(p_data) k;
  execute format('update public.%1$I x set (%2$s) = (select %2$s from jsonb_populate_record(null::public.%1$I, $2)) where x.id = $1 returning to_jsonb(x)', p_table, cols)
    into after using p_id, p_data;
  select jsonb_object_agg(k, r->k) into prev from jsonb_object_keys(p_data) k where r->k is distinct from after->k;
  if prev is null then return after || '{"nada_mudou": true}'; end if;
  insert into public.assistant_log (user_id, client_id, action, table_name, record_id, title, before)
    values (me, client, 'editou', p_table, p_id, after->>'title', prev);
  return after || '{"nada_mudou": false}';
end $$;

-- Igual à 021, com a permissão de editar. Sem informar (tela antiga aberta), fica como estava
drop function public.set_assistant_access(text, text, boolean, boolean, boolean, jsonb, boolean, boolean);
create function public.set_assistant_access(p_client text, p_label text, p_all boolean, p_health boolean, p_write boolean, p_access jsonb default '[]', p_calendar boolean default null, p_calendar_delete boolean default null, p_edit boolean default null)
returns void language plpgsql set search_path = '' as $$
begin
  insert into public.assistants as a (client_id, label, all_areas, health, can_write, calendar, calendar_delete, can_edit)
    values (p_client, nullif(trim(p_label), ''), p_all, p_all and p_health, p_all and p_write, coalesce(p_calendar, false), coalesce(p_calendar and p_calendar_delete, false), coalesce(p_edit, false))
    on conflict (user_id, client_id) do update set label = excluded.label, all_areas = excluded.all_areas, health = excluded.health, can_write = excluded.can_write,
      calendar = coalesce(p_calendar, a.calendar), calendar_delete = coalesce(p_calendar, a.calendar) and coalesce(p_calendar_delete, a.calendar_delete),
      can_edit = coalesce(p_edit, a.can_edit);
  delete from public.assistant_access where user_id = auth.uid() and client_id = p_client;
  if not p_all then
    insert into public.assistant_access (client_id, area, topic_id, can_write)
      select p_client, x.area, x.topic_id, coalesce(x.can_write, false) from jsonb_to_recordset(p_access) x(area text, topic_id uuid, can_write boolean);
  end if;
end $$;

revoke execute on function public.assistant_edit(text, uuid, jsonb),
  public.set_assistant_access(text, text, boolean, boolean, boolean, jsonb, boolean, boolean, boolean) from public, anon, authenticated;
grant execute on function public.assistant_edit(text, uuid, jsonb),
  public.set_assistant_access(text, text, boolean, boolean, boolean, jsonb, boolean, boolean, boolean) to authenticated;
