-- Finanças, fase 1: dívidas e receitas por mês, e importação que grava tudo ou nada e pode ser desfeita.
-- As tabelas da 001 (contas, lançamentos, check-ups) não mudam. Assistente e convidado não veem nada daqui: is_member() é falsa para eles.
create table public.debts (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(btrim(title)) between 1 and 200),
  amount numeric(12,2) check (amount >= 0), -- vazio = ainda não definido, diferente de zero
  due text check (due ~ '^\d{4}-(0[1-9]|1[0-2])$' or due in ('Atrasada', 'Negativado Serasa')), -- quando pagar; vazio = sem mês
  due_date date,
  period text check (period in ('Até o 5º dia útil', 'Início do mês', 'Fim do mês')),
  status text not null default 'Em aberto' check (status in ('Em aberto', 'Negociando', 'Pago')),
  kind text check (kind in ('Conta fixa', 'Parcela', 'Cartão, crédito e outros', 'Alimentação em dinheiro', 'Impostos')),
  installment int, installments int,
  notes text check (length(notes) <= 2000),
  check (num_nonnulls(installment, installments) in (0, 2)),
  check (installment between 1 and installments and installments <= 999)
);
create table public.incomes (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(btrim(title)) between 1 and 200),
  amount numeric(12,2) check (amount >= 0),
  month text not null check (month ~ '^\d{4}-(0[1-9]|1[0-2])$'), -- o mês a que pertence, mesmo que caia antes
  period text check (period in ('Até o 5º dia útil', 'Início do mês', 'Fim do mês')),
  kind text not null default 'Dinheiro' check (kind in ('Dinheiro', 'Alimentação')),
  notes text check (length(notes) <= 2000)
);
create index on public.debts (due);
create index on public.incomes (month);

-- Quem mexeu e quando, sempre pelo banco. Ao desfazer uma importação, voltam os valores guardados na cópia
create function public.stamp_finance() returns trigger language plpgsql set search_path = '' as $$
begin
  if coalesce(current_setting('lumus.restore', true), '') = '1' then return new; end if;
  new.created_at := case when tg_op = 'UPDATE' then old.created_at else now() end;
  new.updated_at := now();
  new.updated_by := auth.uid();
  return new;
end $$;

do $$
declare t text;
begin
  foreach t in array array['debts', 'incomes'] loop
    execute format($f$
      alter table public.%1$I
        add column created_at timestamptz not null default now(),
        add column updated_at timestamptz not null default now(),
        add column updated_by uuid references public.profiles(id) on delete set null;
      create trigger stamp before insert or update on public.%1$I for each row execute function public.stamp_finance();
      alter table public.%1$I enable row level security;
      create policy casal on public.%1$I for all to authenticated using ((select public.is_member())) with check ((select public.is_member()));
      revoke all on public.%1$I from anon, authenticated;
      grant select, insert, update, delete on public.%1$I to authenticated, service_role;
    $f$, t);
  end loop;
end $$;

-- before: cópia inteira de antes, para desfazer. Só as funções abaixo gravam aqui
create table public.finance_imports (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles(id) on delete set null,
  file_name text not null check (length(file_name) <= 200),
  added int not null, changed int not null, removed int not null,
  touched uuid[] not null, gone uuid[] not null,
  before jsonb not null,
  undone_at timestamptz
);
alter table public.finance_imports enable row level security;
create policy ver on public.finance_imports for select to authenticated using ((select public.is_member()));
revoke all on public.finance_imports from anon, authenticated;
grant select on public.finance_imports to authenticated;
grant all on public.finance_imports to service_role;

-- Muda a cada gravação: garante que a conferência na tela ainda vale na hora de confirmar
create function public.finance_version() returns text language sql stable set search_path = '' as $$
  select md5(concat_ws('|', (select count(*) from public.debts), (select max(updated_at) from public.debts),
    (select count(*) from public.incomes), (select max(updated_at) from public.incomes)))
$$;

-- Tudo de uma vez, na mesma leitura e sem o limite de 500 linhas das listas. Valor vai como texto, sem ponto flutuante
create function public.finance_data() returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('version', public.finance_version(),
    'debts', (select coalesce(jsonb_agg(to_jsonb(d) || jsonb_build_object('amount', d.amount::text) order by d.due, d.due_date, d.title, d.id), '[]') from public.debts d),
    'incomes', (select coalesce(jsonb_agg(to_jsonb(i) || jsonb_build_object('amount', i.amount::text) order by i.month, i.title, i.id), '[]') from public.incomes i),
    'imports', (select coalesce(jsonb_agg(to_jsonb(m) - 'before' - 'touched' - 'gone' order by m.created_at desc), '[]') from public.finance_imports m))
$$;

-- Recebe só o que é novo ou mudou. Uma função é uma transação: qualquer erro desfaz tudo
create function public.finance_import(p_version text, p_file text, p_debts jsonb, p_incomes jsonb, p_remove uuid[] default '{}')
returns uuid language plpgsql security definer set search_path = '' as $$
declare copy jsonb; ids uuid[]; gone_ids uuid[]; n_old int; n int; new_id uuid;
begin
  if not public.is_member() then raise exception 'Sem acesso'; end if;
  if jsonb_typeof(p_debts) is distinct from 'array' or jsonb_typeof(p_incomes) is distinct from 'array' then raise exception 'Importação inválida'; end if;
  if jsonb_array_length(p_debts) + jsonb_array_length(p_incomes) > 5000 then raise exception 'São mais de 5.000 linhas. Divida o arquivo.'; end if;
  lock table public.debts, public.incomes in share row exclusive mode;
  if p_version is distinct from public.finance_version() then raise exception 'As finanças mudaram depois da conferência. Escolha o arquivo de novo.'; end if;

  select array_agg((x->>'id')::uuid) into ids from jsonb_array_elements(p_debts || p_incomes) x;
  ids := coalesce(ids, '{}');
  if array_position(ids, null) is not null or cardinality(ids) <> (select count(distinct i) from unnest(ids) i) then raise exception 'Importação com item repetido'; end if;
  if ids && coalesce(p_remove, '{}') then raise exception 'Um item não pode ser alterado e apagado ao mesmo tempo'; end if;
  copy := jsonb_build_object('debts', (select coalesce(jsonb_agg(to_jsonb(d)), '[]') from public.debts d), 'incomes', (select coalesce(jsonb_agg(to_jsonb(i)), '[]') from public.incomes i));
  select count(*) into n_old from (select id from public.debts union all select id from public.incomes) e where e.id = any(ids);

  with d as (delete from public.debts where id = any(p_remove) returning id), i as (delete from public.incomes where id = any(p_remove) returning id)
    select coalesce(array_agg(id), '{}') into gone_ids from (select id from d union all select id from i) g;

  insert into public.debts (id, title, amount, due, due_date, period, status, kind, installment, installments, notes)
    select r.id, r.title, r.amount, r.due, r.due_date, r.period, coalesce(r.status, 'Em aberto'), r.kind, r.installment, r.installments, r.notes
    from jsonb_to_recordset(p_debts) r(id uuid, title text, amount numeric, due text, due_date date, period text, status text, kind text, installment int, installments int, notes text)
    on conflict (id) do update set title = excluded.title, amount = excluded.amount, due = excluded.due, due_date = excluded.due_date, period = excluded.period,
      status = excluded.status, kind = excluded.kind, installment = excluded.installment, installments = excluded.installments, notes = excluded.notes;
  insert into public.incomes (id, title, amount, month, period, kind, notes)
    select r.id, r.title, r.amount, r.month, r.period, coalesce(r.kind, 'Dinheiro'), r.notes
    from jsonb_to_recordset(p_incomes) r(id uuid, title text, amount numeric, month text, period text, kind text, notes text)
    on conflict (id) do update set title = excluded.title, amount = excluded.amount, month = excluded.month, period = excluded.period, kind = excluded.kind, notes = excluded.notes;

  n := cardinality(ids);
  if n + cardinality(gone_ids) = 0 then raise exception 'Nada para importar'; end if;
  insert into public.finance_imports (created_by, file_name, added, changed, removed, touched, gone, before)
    values (auth.uid(), left(coalesce(p_file, 'arquivo'), 200), n - n_old, n_old, cardinality(gone_ids), ids, gone_ids, copy) returning id into new_id;
  -- Guarda só as 10 últimas cópias, para não crescer sem fim
  delete from public.finance_imports where id not in (select id from public.finance_imports order by created_at desc limit 10);
  return new_id;
end $$;

-- Volta só o que a importação criou, mudou ou apagou. Se alguém já editou um desses itens, recusa, para não perder a edição
create function public.finance_undo_import(p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
declare m public.finance_imports; n int;
begin
  if not public.is_member() then raise exception 'Sem acesso'; end if;
  lock table public.debts, public.incomes in share row exclusive mode;
  select * into m from public.finance_imports where id = p_id for update;
  if m.id is null then raise exception 'Importação não encontrada'; end if;
  if m.undone_at is not null then raise exception 'Esta importação já foi desfeita'; end if;
  select count(*) into n from (select id, updated_at from public.debts union all select id, updated_at from public.incomes) e where e.id = any(m.touched) and e.updated_at = m.created_at;
  if n <> cardinality(m.touched) or exists (select 1 from public.debts where id = any(m.gone)) or exists (select 1 from public.incomes where id = any(m.gone)) then
    raise exception 'Itens desta importação foram alterados depois dela, então não dá para desfazer sem perder essas mudanças.';
  end if;
  perform set_config('lumus.restore', '1', true);
  delete from public.debts where id = any(m.touched);
  delete from public.incomes where id = any(m.touched);
  insert into public.debts select r.* from jsonb_populate_recordset(null::public.debts, m.before->'debts') r where r.id = any(m.touched || m.gone);
  insert into public.incomes select r.* from jsonb_populate_recordset(null::public.incomes, m.before->'incomes') r where r.id = any(m.touched || m.gone);
  perform set_config('lumus.restore', '', true);
  update public.finance_imports set undone_at = now() where id = p_id;
end $$;

revoke execute on function public.stamp_finance(), public.finance_version(), public.finance_data(), public.finance_import(text, text, jsonb, jsonb, uuid[]), public.finance_undo_import(uuid) from public, anon, authenticated;
grant execute on function public.finance_version(), public.finance_data(), public.finance_import(text, text, jsonb, jsonb, uuid[]), public.finance_undo_import(uuid) to authenticated;
