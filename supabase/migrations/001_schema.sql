-- Lumus: esquema, permissões e regras de aviso
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  name text not null
);

-- Segundo fator: quem ativou precisa de sessão aal2
create function public.mfa_ok() returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(auth.jwt()->>'aal', 'aal1') = 'aal2'
      or not exists (select 1 from auth.mfa_factors f where f.user_id = auth.uid() and f.status = 'verified')
$$;
-- Só as pessoas cadastradas em profiles acessam qualquer coisa
create function public.is_member() returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles p where p.id = auth.uid()) and public.mfa_ok()
$$;

-- ---------- Conteúdo com privacidade (private | shared | couple) ----------
create table public.exams          (title text not null, date date, notes text, file_path text);
create table public.appointments   (title text not null, date date, time time, notes text);
create table public.workouts       (title text not null, date date default current_date, minutes int, done boolean not null default false);
create table public.therapy_notes  (title text not null, date date default current_date, notes text);
create table public.goals          (title text not null, area text not null default 'profissional', due_date date, progress int not null default 0 check (progress between 0 and 100), notes text);
create table public.tasks          (title text not null, due_date date, done boolean not null default false, notes text);
create table public.pdi_actions    (title text not null, due_date date, progress int not null default 0 check (progress between 0 and 100), notes text);
create table public.books          (title text not null, author text, status text not null default 'quero_ler', current_page int, total_pages int);
create table public.reading_notes  (title text not null, notes text);
create table public.people         (title text not null, relation text, birthday date, notes text);
create table public.important_dates(title text not null, date date not null, yearly boolean not null default true);
create table public.meetups        (title text not null, date date, notes text);
create table public.devotionals    (title text not null, date date not null default current_date, notes text);
create table public.prayers        (title text not null, answered boolean not null default false, notes text);
create table public.chores         (title text not null, due_date date, recurrence text not null default 'none' check (recurrence in ('none','daily','weekly','monthly')), assignee uuid references public.profiles(id), done boolean not null default false);
create table public.shopping_items (title text not null, quantity text, category text, done boolean not null default false);

create function public.guard_content() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.owner_id <> old.owner_id then raise exception 'O dono não pode ser alterado'; end if;
  if new.visibility <> old.visibility and auth.uid() is not null and auth.uid() <> old.owner_id then
    raise exception 'Só quem criou muda a privacidade';
  end if;
  new.updated_at := now();
  return new;
end $$;

do $$
declare t text;
begin
  foreach t in array array['exams','appointments','workouts','therapy_notes','goals','tasks','pdi_actions','books','reading_notes',
    'people','important_dates','meetups','devotionals','prayers','chores','shopping_items'] loop
    execute format($f$
      alter table public.%1$I
        add column id uuid primary key default gen_random_uuid(),
        add column owner_id uuid not null default auth.uid() references public.profiles(id),
        add column visibility text not null default 'private' check (visibility in ('private','shared','couple')),
        add column created_at timestamptz not null default now(),
        add column updated_at timestamptz not null default now();
      create trigger guard before update on public.%1$I for each row execute function public.guard_content();
      alter table public.%1$I enable row level security;
      create policy ver on public.%1$I for select to authenticated
        using (public.is_member() and (owner_id = auth.uid() or visibility in ('shared','couple')));
      create policy criar on public.%1$I for insert to authenticated
        with check (public.is_member() and owner_id = auth.uid());
      create policy editar on public.%1$I for update to authenticated
        using (public.is_member() and (owner_id = auth.uid() or visibility = 'couple'))
        with check (public.is_member() and (owner_id = auth.uid() or visibility = 'couple'));
      create policy apagar on public.%1$I for delete to authenticated
        using (public.is_member() and (owner_id = auth.uid() or visibility = 'couple'));
      revoke all on public.%1$I from anon;
      grant select, insert, update, delete on public.%1$I to authenticated, service_role;
    $f$, t);
  end loop;
end $$;

-- Terapia é sempre privada
alter table public.therapy_notes add constraint terapia_privada check (visibility = 'private');
-- O arquivo de um exame precisa estar na pasta do próprio dono
alter table public.exams add constraint pasta_do_dono check (file_path is null or file_path like owner_id::text || '/%');

-- ---------- Finanças: uma só para o casal ----------
-- linked_to: {} = ninguém, um id = só um, dois ids = os dois (informativo, os dois veem tudo)
create table public.accounts        (title text not null, opening_balance numeric(12,2) not null default 0);
create table public.transactions    (title text not null, amount numeric(12,2) not null check (amount >= 0), kind text not null default 'expense' check (kind in ('income','expense')), date date not null default current_date, category text);
create table public.bills           (title text not null, amount numeric(12,2), due_date date not null, paid boolean not null default false, recurrence text not null default 'none' check (recurrence in ('none','monthly','yearly')), next_created boolean not null default false);
create table public.finance_checkups(title text not null, period text not null default 'mensal', date date not null default current_date, notes text);

do $$
declare t text;
begin
  foreach t in array array['accounts','transactions','bills','finance_checkups'] loop
    execute format($f$
      alter table public.%1$I
        add column id uuid primary key default gen_random_uuid(),
        add column linked_to uuid[] not null default '{}',
        add column created_at timestamptz not null default now();
      alter table public.%1$I enable row level security;
      create policy casal on public.%1$I for all to authenticated using (public.is_member()) with check (public.is_member());
      revoke all on public.%1$I from anon;
      grant select, insert, update, delete on public.%1$I to authenticated, service_role;
    $f$, t);
  end loop;
end $$;

-- ---------- Avisos ----------
create table public.chore_logs (
  id uuid primary key default gen_random_uuid(),
  chore_id uuid not null references public.chores(id) on delete cascade,
  done_by uuid references public.profiles(id),
  done_at timestamptz not null default now()
);
create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  title text not null, body text, url text,
  dedupe_key text, processed_at timestamptz, read_at timestamptz,
  attempts int not null default 0, last_error text,
  created_at timestamptz not null default now(),
  unique (user_id, dedupe_key)
);
create table public.push_subscriptions (
  endpoint text primary key,
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  p256dh text not null, auth text not null
);
create table public.telegram_links (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  chat_id bigint unique, code text, code_expires_at timestamptz
);
create table public.preferences (
  user_id uuid primary key default auth.uid() references public.profiles(id) on delete cascade,
  push boolean not null default true, telegram boolean not null default true
);

alter table public.profiles enable row level security;
create policy ver on public.profiles for select to authenticated using (public.is_member());
create policy editar on public.profiles for update to authenticated using (public.is_member() and id = auth.uid()) with check (id = auth.uid());
alter table public.chore_logs enable row level security;
create policy ver on public.chore_logs for select to authenticated using (public.is_member() and exists (select 1 from public.chores c where c.id = chore_id));
alter table public.notifications enable row level security;
create policy ver on public.notifications for select to authenticated using (public.is_member() and user_id = auth.uid());
create policy marcar on public.notifications for update to authenticated using (public.is_member() and user_id = auth.uid()) with check (user_id = auth.uid());
alter table public.push_subscriptions enable row level security;
create policy meu on public.push_subscriptions for all to authenticated using (public.is_member() and user_id = auth.uid()) with check (public.is_member() and user_id = auth.uid());
alter table public.telegram_links enable row level security;
create policy ver on public.telegram_links for select to authenticated using (public.is_member() and user_id = auth.uid());
create policy desfazer on public.telegram_links for delete to authenticated using (public.is_member() and user_id = auth.uid());
alter table public.preferences enable row level security;
create policy meu on public.preferences for all to authenticated using (public.is_member() and user_id = auth.uid()) with check (public.is_member() and user_id = auth.uid());

revoke all on public.profiles, public.chore_logs, public.notifications, public.push_subscriptions, public.telegram_links, public.preferences from anon, authenticated;
grant select, update on public.profiles to authenticated;
grant select on public.chore_logs to authenticated;
grant select on public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;
grant select, insert, update, delete on public.push_subscriptions, public.preferences to authenticated;
grant select, delete on public.telegram_links to authenticated;
grant all on public.profiles, public.chore_logs, public.notifications, public.push_subscriptions, public.telegram_links, public.preferences to service_role;

create function public.notify(p_users uuid[], p_title text, p_body text, p_url text, p_key text default null)
returns void language sql security definer set search_path = '' as $$
  insert into public.notifications (user_id, title, body, url, dedupe_key)
  select p.id, p_title, p_body, p_url, p_key from public.profiles p where p.id = any(p_users)
  on conflict (user_id, dedupe_key) do nothing
$$;
create function public.everyone() returns uuid[] language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(id), '{}') from public.profiles
$$;
create function public.audience(p_owner uuid, p_visibility text) returns uuid[] language sql stable security definer set search_path = '' as $$
  select case when p_visibility = 'couple' then public.everyone() else array[p_owner] end
$$;

create function public.on_chore_done() returns trigger language plpgsql security definer set search_path = '' as $$
declare who text;
begin
  if new.done and not old.done then
    insert into public.chore_logs (chore_id, done_by) values (new.id, auth.uid());
    select name into who from public.profiles where id = auth.uid();
    perform public.notify(public.audience(new.owner_id, new.visibility), 'Tarefa concluída',
      coalesce(who, 'Alguém') || ' concluiu: ' || new.title, '/casa');
    if new.recurrence <> 'none' then
      new.done := false;
      new.due_date := (greatest(coalesce(new.due_date, current_date), current_date)
        + case new.recurrence when 'daily' then interval '1 day' when 'weekly' then interval '1 week' else interval '1 month' end)::date;
    end if;
  end if;
  return new;
end $$;
create trigger chore_done before update on public.chores for each row execute function public.on_chore_done();

create function public.on_bill_paid() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.paid and not old.paid and new.recurrence <> 'none' and not old.next_created then
    insert into public.bills (title, amount, due_date, recurrence, linked_to)
    values (new.title, new.amount, (new.due_date + case new.recurrence when 'monthly' then interval '1 month' else interval '1 year' end)::date, new.recurrence, new.linked_to);
    new.next_created := true;
  end if;
  return new;
end $$;
create trigger bill_paid before update on public.bills for each row execute function public.on_bill_paid();

-- Próxima ocorrência anual a partir de uma data
create function public.next_yearly(d date, today date) returns date language sql immutable set search_path = '' as $$
  select case when x >= today then x else (d + make_interval(years => (extract(year from today) - extract(year from d))::int + 1))::date end
  from (select (d + make_interval(years => (extract(year from today) - extract(year from d))::int))::date as x) s
$$;

-- Roda de hora em hora (cron). dedupe_key garante um aviso só por evento.
create function public.enqueue_reminders(p_now timestamptz default now()) returns void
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
  if extract(day from today) = 1 then
    perform public.notify(public.everyone(), 'Check-up do mês', 'Fechem as contas e revisem as metas.', '/area/financas', 'monthly:' || to_char(today, 'YYYY-MM'));
  end if;
  if to_char(today, 'MM-DD') = '12-26' then
    perform public.notify(public.everyone(), 'Check-up anual', 'Hora de revisar o ano.', '/area/financas', 'yearly:' || extract(year from today));
  end if;
end $$;

-- Vínculo com o Telegram: gera um código de uso único
create function public.telegram_code() returns text language plpgsql security definer set search_path = '' as $$
declare c text := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10));
begin
  if not public.is_member() then raise exception 'sem acesso'; end if;
  insert into public.telegram_links (user_id, code, code_expires_at) values (auth.uid(), c, now() + interval '10 minutes')
  on conflict (user_id) do update set code = excluded.code, code_expires_at = excluded.code_expires_at;
  return c;
end $$;

create function public.test_notification() returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_member() then raise exception 'sem acesso'; end if;
  perform public.notify(array[auth.uid()], 'Teste do Lumus', 'Se chegou aqui, está funcionando.', '/avisos');
end $$;

-- Usado só pela Edge Function: pega avisos pendentes sem duplicar envio
create function public.claim_notifications() returns setof public.notifications language sql security definer set search_path = '' as $$
  update public.notifications set processed_at = now(), attempts = attempts + 1
  where id in (select id from public.notifications where processed_at is null and attempts < 5 order by created_at limit 50 for update skip locked)
  returning *
$$;

revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function public.is_member(), public.mfa_ok(), public.telegram_code(), public.test_notification() to authenticated;
grant execute on function public.notify(uuid[],text,text,text,text), public.everyone(), public.audience(uuid,text), public.next_yearly(date,date),
  public.enqueue_reminders(timestamptz), public.claim_notifications() to service_role;

-- ---------- Arquivos de exames ----------
insert into storage.buckets (id, name, public) values ('exams', 'exams', false) on conflict (id) do nothing;
create policy exames_enviar on storage.objects for insert to authenticated
  with check (bucket_id = 'exams' and public.is_member() and (storage.foldername(name))[1] = auth.uid()::text);
create policy exames_ver on storage.objects for select to authenticated
  using (bucket_id = 'exams' and public.is_member() and (
    (storage.foldername(name))[1] = auth.uid()::text
    or exists (select 1 from public.exams e where e.file_path = objects.name and e.owner_id::text = (storage.foldername(objects.name))[1])));
create policy exames_apagar on storage.objects for delete to authenticated
  using (bucket_id = 'exams' and public.is_member() and (storage.foldername(name))[1] = auth.uid()::text);
