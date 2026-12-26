-- O assistente que cuida da agenda também vê os eventos e, com uma permissão à parte, apaga. Continua sem editar.
alter table public.assistants add column calendar_delete boolean not null default false;
-- Pedido do dono: os assistentes que já cuidam da agenda passam a poder apagar
update public.assistants set calendar_delete = true where calendar;
alter table public.assistant_log drop constraint assistant_log_action_check;
alter table public.assistant_log add constraint assistant_log_action_check check (action in ('criou','concluiu','agendou','apagou'));

-- Só o que a pessoa vê. "at" é a primeira vez do evento no período, ou a que ainda está acontecendo
create function public.calendar_list(p_from date, p_to date) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.calendar_gate();
  return coalesce((select jsonb_agg(to_jsonb(q) order by q.at, q.title) from (
    select e.id, e.rev, e.title, e.all_day, n.at, n.at + (e.ends_at - e.starts_at) as ends, e.location, e.notes, e.recurrence, e.until, e.visibility,
      e.owner_id = auth.uid() as mine, e.owner_id = auth.uid() or e.visibility = 'couple' as can_delete
    from public.events e cross join lateral (select public.event_next(e.starts_at, e.recurrence, e.until, p_from - (e.ends_at - e.starts_at)) as at) n
    where e.cancelled_at is null and (e.owner_id = auth.uid() or e.visibility in ('shared','couple')) and n.at < p_to + 1
    order by n.at, e.title limit 300) q), '[]');
end $$;

-- Mesma regra de delete_event: só o que a pessoa criou ou é dos dois. A versão garante que é o evento que o assistente leu
create function public.calendar_delete(p_id uuid, p_rev int) returns jsonb language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); client text := auth.jwt()->>'client_id'; e public.events; res text := 'apagado';
begin
  perform public.calendar_gate();
  perform 1 from public.assistants where user_id = me and client_id = client and calendar_delete for update;
  if not found then raise exception 'Este assistente não pode apagar eventos. A pessoa pode permitir no Lumus, em Ajustes > Assistentes de IA > Permissões.'; end if;
  if (select count(*) from public.assistant_log where user_id = me and client_id = client and action = 'apagou' and created_at > now() - interval '1 day') >= 30 then
    raise exception 'O limite de 30 eventos apagados por dia por este assistente foi atingido. Apague direto no Lumus.';
  end if;
  select * into e from public.events where id = p_id and cancelled_at is null and (owner_id = me or visibility = 'couple') for update;
  if e.id is null then raise exception 'Evento não encontrado, ou só quem criou pode apagar. Nada foi apagado.'; end if;
  if e.rev is distinct from p_rev then raise exception 'O evento mudou depois da leitura. Veja a agenda de novo e confirme com a pessoa. Nada foi apagado.'; end if;
  if e.google <> 'nao' and (e.google = 'enviado' or e.google_by is not null) then
    update public.events set cancelled_at = now(), google = 'pendente', rev = rev + 1 where id = p_id;
    res := 'pendente';
  else
    delete from public.events where id = p_id;
  end if;
  insert into public.assistant_log (user_id, client_id, action, table_name, record_id, title) values (me, client, 'apagou', 'events', p_id, e.title);
  return jsonb_build_object('result', res, 'title', e.title, 'repeats', e.recurrence <> 'none', 'mine_google', e.google_by is null or e.google_by = me);
end $$;

-- Igual à 019, com a permissão de apagar, que só vale junto com a agenda. Sem informar (tela antiga aberta), fica como estava
drop function public.set_assistant_access(text, text, boolean, boolean, boolean, jsonb, boolean);
create function public.set_assistant_access(p_client text, p_label text, p_all boolean, p_health boolean, p_write boolean, p_access jsonb default '[]', p_calendar boolean default null, p_calendar_delete boolean default null)
returns void language plpgsql set search_path = '' as $$
begin
  insert into public.assistants as a (client_id, label, all_areas, health, can_write, calendar, calendar_delete)
    values (p_client, nullif(trim(p_label), ''), p_all, p_all and p_health, p_all and p_write, coalesce(p_calendar, false), coalesce(p_calendar and p_calendar_delete, false))
    on conflict (user_id, client_id) do update set label = excluded.label, all_areas = excluded.all_areas, health = excluded.health, can_write = excluded.can_write,
      calendar = coalesce(p_calendar, a.calendar), calendar_delete = coalesce(p_calendar, a.calendar) and coalesce(p_calendar_delete, a.calendar_delete);
  delete from public.assistant_access where user_id = auth.uid() and client_id = p_client;
  if not p_all then
    insert into public.assistant_access (client_id, area, topic_id, can_write)
      select p_client, x.area, x.topic_id, coalesce(x.can_write, false) from jsonb_to_recordset(p_access) x(area text, topic_id uuid, can_write boolean);
  end if;
end $$;

revoke execute on function public.calendar_list(date, date), public.calendar_delete(uuid, int),
  public.set_assistant_access(text, text, boolean, boolean, boolean, jsonb, boolean, boolean) from public, anon, authenticated;
grant execute on function public.calendar_list(date, date), public.calendar_delete(uuid, int),
  public.set_assistant_access(text, text, boolean, boolean, boolean, jsonb, boolean, boolean) to authenticated;
