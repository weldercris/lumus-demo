-- O assistente que cuida da agenda (assistants.calendar) também cria eventos. Continua sem editar nem apagar.
create function public.calendar_create(p_title text, p_starts timestamp, p_ends timestamp, p_all_day boolean default false, p_icon text default 'calendario', p_location text default null,
  p_notes text default null, p_recurrence text default 'none', p_until date default null, p_reminders int[] default null, p_visibility text default 'couple', p_google boolean default true) returns uuid
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); new_id uuid;
begin
  perform public.calendar_gate();
  -- Uma chamada por vez: a repetida espera e encontra o evento da primeira
  perform 1 from public.assistants where user_id = me and client_id = auth.jwt()->>'client_id' for update;
  if (select count(*) from public.assistant_log where user_id = me and client_id = auth.jwt()->>'client_id' and created_at > now() - interval '1 day') >= 100 then
    raise exception 'O limite de 100 registros por dia feitos por este assistente foi atingido. Registre direto no Lumus.';
  end if;
  if p_ends < p_starts then raise exception 'O fim precisa ser depois do começo.'; end if;
  if p_until < p_starts::date then raise exception 'A repetição não pode terminar antes do começo.'; end if;
  if exists (select 1 from public.events where cancelled_at is null and (owner_id = me or visibility = 'couple') and lower(trim(title)) = lower(trim(p_title)) and starts_at = p_starts and all_day = p_all_day) then
    raise exception 'Este evento já está na agenda do Lumus, então nada foi criado agora.';
  end if;
  insert into public.events (owner_id, title, starts_at, ends_at, all_day, icon, location, notes, recurrence, until, reminders, visibility, google)
    values (me, trim(p_title), p_starts, p_ends, p_all_day, p_icon, nullif(trim(p_location), ''), nullif(trim(p_notes), ''), p_recurrence, p_until,
      coalesce(p_reminders, case when p_all_day then '{360}'::int[] else '{1440,30}'::int[] end), p_visibility, case when p_google then 'pendente' else 'nao' end)
    returning id into new_id;
  insert into public.assistant_log (user_id, client_id, action, table_name, record_id, title) values (me, auth.jwt()->>'client_id', 'criou', 'events', new_id, trim(p_title));
  return new_id;
end $$;
revoke execute on function public.calendar_create(text, timestamp, timestamp, boolean, text, text, text, text, date, int[], text, boolean) from public, anon, authenticated;
grant execute on function public.calendar_create(text, timestamp, timestamp, boolean, text, text, text, text, date, int[], text, boolean) to authenticated;
