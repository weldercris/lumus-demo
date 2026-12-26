-- Agenda do casal: eventos com lembretes. O Google Agenda não é integrado: o evento fica pendente,
-- e o assistente da pessoa (que tem a agenda dela conectada) registra lá e confirma aqui.
-- Horários sem fuso: valem sempre no horário de Brasília.
create table public.events (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  visibility text not null default 'couple' check (visibility in ('private','shared','couple')),
  title text not null check (length(trim(title)) between 1 and 200),
  icon text not null default 'calendario' check (length(icon) between 1 and 40),
  all_day boolean not null default false,
  starts_at timestamp not null,
  ends_at timestamp not null, -- em dia inteiro, o último dia (inclusive)
  location text check (length(location) <= 200),
  notes text check (length(notes) <= 4000),
  recurrence text not null default 'none' check (recurrence in ('none','daily','weekly','monthly','yearly')),
  until date, -- último dia da repetição
  -- Minutos antes do começo. Negativo é depois: em dia inteiro, -480 é às 8h do próprio dia
  reminders int[] not null default '{1440,30}' check (cardinality(reminders) <= 6 and array_position(reminders, null) is null
    and -1440 <= all (reminders) and 43200 >= all (reminders)),
  google text not null default 'pendente' check (google in ('nao','pendente','enviado')),
  google_id text check (length(google_id) between 1 and 1024),
  google_by uuid references public.profiles(id) on delete set null, -- em qual agenda está: só o assistente dessa pessoa atualiza
  rev int not null default 1, -- muda com o conteúdo, para uma confirmação atrasada não valer
  cancelled_at timestamptz, -- apagado aqui, falta apagar no Google
  created_at timestamptz not null default now(),
  check (ends_at >= starts_at and ends_at <= starts_at + interval '366 days'),
  check (not all_day or (starts_at = date_trunc('day', starts_at) and ends_at = date_trunc('day', ends_at))),
  check (until is null or until >= starts_at::date)
);
create index on public.events (owner_id);

create function public.guard_event() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.visibility is distinct from old.visibility and auth.uid() is distinct from old.owner_id then raise exception 'Só quem criou muda a privacidade'; end if;
  if (new.title, new.all_day, new.starts_at, new.ends_at, new.location, new.notes, new.recurrence, new.until)
    is distinct from (old.title, old.all_day, old.starts_at, old.ends_at, old.location, old.notes, old.recurrence, old.until) then
    new.rev := old.rev + 1;
    if old.google = 'enviado' and new.google = 'enviado' then new.google := 'pendente'; end if;
  end if;
  if new.google = 'enviado' and old.google <> 'enviado' then new.google_by := coalesce(new.google_by, auth.uid()); end if;
  return new;
end $$;
create trigger guard before update on public.events for each row execute function public.guard_event();

alter table public.events enable row level security;
create policy ver on public.events for select to authenticated using (public.is_member() and (owner_id = auth.uid() or visibility in ('shared','couple')));
create policy criar on public.events for insert to authenticated with check (public.is_member() and owner_id = auth.uid());
create policy editar on public.events for update to authenticated
  using (public.is_member() and (owner_id = auth.uid() or visibility = 'couple')) with check (public.is_member() and (owner_id = auth.uid() or visibility = 'couple'));
revoke all on public.events from anon, authenticated;
-- Apagar passa por delete_event, que não esquece o que já está no Google
grant select, insert (title, icon, all_day, starts_at, ends_at, location, notes, recurrence, until, reminders, visibility, google),
  update (title, icon, all_day, starts_at, ends_at, location, notes, recurrence, until, reminders, visibility, google) on public.events to authenticated;
grant all on public.events to service_role;

-- Primeira vez do evento a partir de p_after. Como no Google, o mês sem o dia 31 (ou o ano sem 29/02) é pulado
create function public.event_next(p_start timestamp, p_rec text, p_until date, p_after timestamp) returns timestamp
language plpgsql immutable set search_path = '' as $$
declare r timestamp; n int; step int;
begin
  if p_start >= p_after then r := p_start;
  elsif p_rec in ('daily', 'weekly') then
    step := case p_rec when 'daily' then 1 else 7 end;
    r := p_start + make_interval(days => step * ceil(extract(epoch from p_after - p_start) / (86400 * step))::int);
  elsif p_rec in ('monthly', 'yearly') then
    step := case p_rec when 'monthly' then 1 else 12 end;
    n := greatest(0, ((extract(year from p_after) - extract(year from p_start)) * 12 + extract(month from p_after) - extract(month from p_start))::int / step - 1);
    loop
      r := p_start + make_interval(months => step * n);
      exit when r >= p_after and extract(day from r) = extract(day from p_start);
      n := n + 1;
    end loop;
  end if;
  return case when p_until is null or r::date <= p_until then r end;
end $$;

create function public.event_when(p_at timestamp, p_all_day boolean, p_today date) returns text language sql immutable set search_path = '' as $$
  select case p_at::date - p_today when 0 then 'Hoje' when 1 then 'Amanhã' else to_char(p_at, 'DD/MM') end || case when p_all_day then '' else ' às ' || to_char(p_at, 'HH24:MI') end
$$;

-- Roda a cada minuto. Olha 15 minutos para trás, caso o cron atrase; dedupe_key garante um aviso só
create function public.event_reminders(p_now timestamptz default now()) returns int language plpgsql security definer set search_path = '' as $$
declare e public.events; m int; at timestamp; t timestamp := p_now at time zone 'America/Sao_Paulo'; total int := 0; n int;
begin
  for e in select * from public.events where cancelled_at is null and cardinality(reminders) > 0
    and (recurrence <> 'none' or starts_at between t - interval '2 days' and t + interval '31 days') loop
    foreach m in array e.reminders loop
      at := public.event_next(e.starts_at, e.recurrence, e.until, t + make_interval(mins => m - 15));
      -- Lembrete que já tinha passado quando o evento foi criado não sai
      if at is null or at - make_interval(mins => m) > t or at - make_interval(mins => m) < (e.created_at at time zone 'America/Sao_Paulo') - interval '1 minute' then continue; end if;
      insert into public.notifications (user_id, title, body, url, dedupe_key)
        select u, e.title, public.event_when(at, e.all_day, t::date) || coalesce(' · ' || nullif(e.location, ''), ''), '/agenda?dia=' || to_char(at, 'YYYY-MM-DD'),
          'evento:' || e.id || ':' || to_char(at, 'YYYYMMDDHH24MI') || ':' || m
        from unnest(public.audience(e.owner_id, e.visibility)) u
        on conflict (user_id, dedupe_key) do nothing;
      get diagnostics n = row_count; total := total + n;
    end loop;
  end loop;
  if total > 0 then perform public.dispatch_now(); end if;
  return total;
end $$;

-- A outra pessoa sabe na hora que há um evento novo para ela ver
create function public.on_event() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.visibility <> 'private' then
    perform public.notify(array_remove(public.everyone(), new.owner_id), (select name from public.profiles where id = new.owner_id) || ' marcou um evento',
      new.title || ' · ' || public.event_when(new.starts_at, new.all_day, (now() at time zone 'America/Sao_Paulo')::date), '/agenda?dia=' || to_char(new.starts_at, 'YYYY-MM-DD'));
    perform public.dispatch_now();
  end if;
  return null;
end $$;
create trigger novo after insert on public.events for each row execute function public.on_event();

-- Apaga de vez, ou deixa a remoção pendente se já está no Google. Chamar de novo esquece a pendência
create function public.delete_event(p_id uuid) returns text language plpgsql security definer set search_path = '' as $$
declare e public.events;
begin
  select * into e from public.events where public.is_member() and id = p_id and (owner_id = auth.uid() or visibility = 'couple') for update;
  if e.id is null then raise exception 'Evento não encontrado, ou só quem criou pode apagar.'; end if;
  if e.cancelled_at is null and e.google <> 'nao' and (e.google = 'enviado' or e.google_by is not null) then
    update public.events set cancelled_at = now(), google = 'pendente', rev = rev + 1 where id = p_id;
    return 'pendente';
  end if;
  delete from public.events where id = p_id;
  return 'apagado';
end $$;

-- ---------- Assistente: só a fila do Google, e só se a pessoa ligar ----------
alter table public.assistants add column calendar boolean not null default false;
alter table public.assistant_log drop constraint assistant_log_action_check;
alter table public.assistant_log add constraint assistant_log_action_check check (action in ('criou','concluiu','agendou'));

-- Agenda não é uma área: tem a própria chave, que "tudo" não abre. O resto é igual à 010
create or replace function public.assistant_level(p_area text, p_topic uuid default null) returns int
language sql stable security definer set search_path = '' as $$
  select coalesce(max(case
    when p_area = 'agenda' then case when a.calendar then 2 else 0 end
    when a.all_areas then case when p_area = 'saude' and not a.health then 0 when a.can_write then 2 else 1 end
    else coalesce((select max(case when x.can_write then 2 else 1 end) from public.assistant_access x
      where x.user_id = a.user_id and x.client_id = a.client_id and (x.area = p_area or x.topic_id = p_topic)), 0) end), 0)
  from public.assistants a where public.is_assistant() and a.user_id = auth.uid() and a.client_id = auth.jwt()->>'client_id'
$$;

create function public.calendar_gate() returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if public.assistant_level('agenda') < 2 then raise exception 'Este assistente não cuida da agenda. A pessoa pode permitir no Lumus, em Ajustes > Assistentes de IA > Permissões.'; end if;
end $$;

create function public.calendar_queue() returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.calendar_gate();
  return coalesce((select jsonb_agg(to_jsonb(q) order by q.starts_at) from (
    select id, rev, title, all_day, starts_at, ends_at, location, notes, recurrence, until, google_id, google_by is not null as sent, cancelled_at is not null as cancelled
    from public.events where google = 'pendente' and (owner_id = auth.uid() or visibility = 'couple') and (google_by is null or google_by = auth.uid())
    order by starts_at limit 50) q), '[]');
end $$;

create function public.calendar_confirm(p_id uuid, p_rev int, p_google_id text default null) returns text
language plpgsql security definer set search_path = '' as $$
declare e public.events; res text;
begin
  perform public.calendar_gate();
  select * into e from public.events where id = p_id and (owner_id = auth.uid() or visibility = 'couple') and (google_by is null or google_by = auth.uid()) for update;
  if e.id is null then raise exception 'Este evento não existe mais no Lumus. Se você acabou de criar no Google, apague de lá.'; end if;
  if e.cancelled_at is not null and p_rev = e.rev then
    delete from public.events where id = p_id; res := 'removido';
  else
    if e.cancelled_at is null and coalesce(p_google_id, e.google_id) is null then raise exception 'Informe o id do evento no Google.'; end if;
    -- Mudou enquanto o assistente registrava: guarda onde está e continua pendente
    res := case when p_rev = e.rev then 'enviado' else 'pendente' end;
    update public.events set google_id = coalesce(p_google_id, google_id), google_by = auth.uid(), google = case when google = 'nao' then 'nao' else res end where id = p_id;
  end if;
  if res <> 'pendente' then
    insert into public.assistant_log (user_id, client_id, action, table_name, record_id, title) values (auth.uid(), auth.jwt()->>'client_id', 'agendou', 'events', p_id, e.title);
  end if;
  return res;
end $$;

-- Com a chave da agenda. Sem informar (tela antiga aberta), a que já valia continua
drop function public.set_assistant_access(text, text, boolean, boolean, boolean, jsonb);
create function public.set_assistant_access(p_client text, p_label text, p_all boolean, p_health boolean, p_write boolean, p_access jsonb default '[]', p_calendar boolean default null)
returns void language plpgsql set search_path = '' as $$
begin
  insert into public.assistants as a (client_id, label, all_areas, health, can_write, calendar)
    values (p_client, nullif(trim(p_label), ''), p_all, p_all and p_health, p_all and p_write, coalesce(p_calendar, false))
    on conflict (user_id, client_id) do update set label = excluded.label, all_areas = excluded.all_areas, health = excluded.health, can_write = excluded.can_write,
      calendar = coalesce(p_calendar, a.calendar);
  delete from public.assistant_access where user_id = auth.uid() and client_id = p_client;
  if not p_all then
    insert into public.assistant_access (client_id, area, topic_id, can_write)
      select p_client, x.area, x.topic_id, coalesce(x.can_write, false) from jsonb_to_recordset(p_access) x(area text, topic_id uuid, can_write boolean);
  end if;
end $$;

revoke execute on function public.guard_event(), public.on_event(), public.event_next(timestamp, text, date, timestamp), public.event_when(timestamp, boolean, date), public.event_reminders(timestamptz),
  public.delete_event(uuid), public.calendar_gate(), public.calendar_queue(), public.calendar_confirm(uuid, int, text),
  public.set_assistant_access(text, text, boolean, boolean, boolean, jsonb, boolean) from public, anon, authenticated;
grant execute on function public.delete_event(uuid), public.calendar_queue(), public.calendar_confirm(uuid, int, text),
  public.set_assistant_access(text, text, boolean, boolean, boolean, jsonb, boolean) to authenticated;
grant execute on function public.event_reminders(timestamptz) to service_role;

do $$ begin
  if to_regnamespace('cron') is not null then perform cron.schedule('lumus-agenda', '* * * * *', 'select public.event_reminders()'); end if;
end $$;
