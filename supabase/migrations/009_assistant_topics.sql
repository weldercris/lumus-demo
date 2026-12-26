-- Assistentes também criam tópicos, com a mesma permissão de registrar (can_write). Renomear e apagar continuam só no app.
-- Se já existe um tópico com esse nome na área, devolve o que existe em vez de duplicar.
create function public.assistant_create_topic(p_area text, p_title text, p_visibility text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid(); a public.areas; name text := trim(coalesce(p_title, '')); vis text; topic uuid;
begin
  -- Também põe em fila os pedidos do mesmo assistente: dois iguais ao mesmo tempo não duplicam
  perform public.assistant_gate(p_area);
  select * into a from public.areas x where x.id = p_area and (x.owner_id = me or x.visibility = 'couple');
  if a.id is null then raise exception 'Área não encontrada'; end if;
  if length(name) not between 1 and 40 then raise exception 'O nome do tópico precisa ter de 1 a 40 letras.'; end if;
  if p_visibility not in ('private', 'couple') then raise exception 'Um tópico pode ser só da pessoa ou dos dois.'; end if;

  select x.id into topic from public.topics x
    where x.area = a.id and lower(trim(x.title)) = lower(name) and (x.owner_id = me or x.visibility = 'couple') order by x.created_at limit 1;
  if topic is not null then return jsonb_build_object('id', topic, 'ja_existia', true); end if;

  if a.id = 'financas' and p_visibility = 'private' then raise exception 'Finanças são sempre dos dois.'; end if;
  if a.visibility = 'private' and p_visibility = 'couple' then raise exception 'Esta área é só da pessoa, então o tópico também é.'; end if;
  -- Sem dizer quem vê: segue a área; nas dos dois, só fica privado se for essa a preferência em Ajustes
  vis := case when a.visibility = 'private' then 'private' when a.id = 'financas' then 'couple' else coalesce(p_visibility,
    case when coalesce((select p.area_visibility->>a.id from public.preferences p where p.user_id = me),
      case a.id when 'saude' then 'private' else 'couple' end) = 'private' then 'private' else 'couple' end) end;

  insert into public.topics (area, title, owner_id, visibility) values (a.id, name, me, vis) returning id into topic;
  insert into public.assistant_log (user_id, client_id, action, table_name, record_id, title)
    values (me, auth.jwt()->>'client_id', 'criou', 'topics', topic, name);
  return jsonb_build_object('id', topic, 'ja_existia', false);
end $$;
revoke execute on function public.assistant_create_topic(text, text, text) from public, anon, authenticated;
grant execute on function public.assistant_create_topic(text, text, text) to authenticated;
