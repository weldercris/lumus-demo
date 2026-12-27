-- Carteira: contas com saldo e movimentos. E categorias nas dívidas e receitas.
-- Como o resto de Finanças, é uma só: os dois veem e editam. Assistente e convidado não veem (is_member() é falsa para eles).

-- ---------- Categorias: a lista da 003, agora com cor e ligada às dívidas e receitas ----------
alter table public.finance_categories add column color text check (color ~ '^#[0-9a-fA-F]{6}$');
alter table public.debts add column category_id uuid references public.finance_categories(id) on delete set null;
alter table public.incomes add column category_id uuid references public.finance_categories(id) on delete set null;
create index on public.debts (category_id);
create index on public.incomes (category_id);
create function public.check_category() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.category_id is not null and not exists (select 1 from public.finance_categories c where c.id = new.category_id and c.space_id = new.space_id) then
    -- Desfazer uma importação traz o item de volta mesmo que a categoria dele já tenha sido apagada
    if coalesce(current_setting('lumus.restore', true), '') <> '1' then raise exception 'Esta categoria não existe mais.'; end if;
    new.category_id := null;
  end if;
  return new;
end $$;
create trigger categoria before insert or update of category_id on public.debts for each row execute function public.check_category();
create trigger categoria before insert or update of category_id on public.incomes for each row execute function public.check_category();

-- ---------- Contas e movimentos ----------
create table public.wallets (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(btrim(title)) between 1 and 60),
  kind text not null default 'Conta corrente' check (kind in ('Conta corrente', 'Poupança', 'Dinheiro', 'Vale', 'Investimento')),
  bank text check (length(btrim(bank)) between 1 and 60),
  opening numeric(12,2) not null default 0, -- saldo no dia do cadastro; pode ser negativo e depois só muda por movimento
  in_total boolean not null default true,
  notes text check (length(notes) <= 2000),
  created_at timestamptz not null default now()
);
-- Só from_id é saída, só to_id é entrada, os dois são transferência: uma linha só, para as duas contas nunca discordarem.
-- debt_id e income_id não têm chave estrangeira de propósito: desfazer uma importação apaga e recria o mesmo item (veja unlink_money)
create table public.wallet_moves (
  id uuid primary key default gen_random_uuid(),
  from_id uuid references public.wallets(id) on delete set null,
  to_id uuid references public.wallets(id) on delete set null,
  title text not null check (length(btrim(title)) between 1 and 200),
  amount numeric(12,2) not null check (amount > 0),
  date date not null default (now() at time zone 'America/Sao_Paulo')::date,
  debt_id uuid unique, income_id uuid unique,
  notes text check (length(notes) <= 2000),
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid() references public.profiles(id) on delete set null,
  check (num_nonnulls(from_id, to_id) > 0 and from_id is distinct from to_id),
  check (num_nonnulls(debt_id, income_id) <= 1)
);
create index on public.wallet_moves (from_id);
create index on public.wallet_moves (to_id);

do $$ declare t text; begin
  foreach t in array array['wallets', 'wallet_moves'] loop
    execute format($f$
      alter table public.%1$I add column space_id uuid not null references public.spaces(id);
      create index on public.%1$I (space_id);
      create trigger a_espaco before insert or update on public.%1$I for each row execute function public.fill_space();
      create trigger a_licenca before insert or update or delete on public.%1$I for each statement execute function public.need_license();
      create constraint trigger anexos after delete on public.%1$I deferrable initially deferred for each row execute function public.forget_attachments();
      alter table public.%1$I enable row level security;
      create policy casal on public.%1$I for all to authenticated using ((select public.is_member())) with check ((select public.is_member()));
      create policy espaco on public.%1$I as restrictive for all to authenticated using (space_id = (select public.my_space())) with check (space_id = (select public.my_space()));
      revoke all on public.%1$I from anon, authenticated;
      grant all on public.%1$I to service_role;
    $f$, t);
  end loop;
end $$;
grant select, delete, insert (id, title, kind, bank, opening, in_total, notes), update (title, kind, bank, in_total, notes) on public.wallets to authenticated;
grant select, delete, insert (id, from_id, to_id, title, amount, date, debt_id, income_id, notes), update (from_id, to_id, title, amount, date, notes) on public.wallet_moves to authenticated;

create or replace function public.space_tables() returns text[] language sql immutable set search_path = '' as $$
  select array['exams','appointments','workouts','therapy_notes','goals','tasks','pdi_actions','books','reading_notes','people','important_dates','meetups','devotionals','prayers','chores','shopping_items',
    'areas','topics','topic_items','events','places','trips','accounts','transactions','bills','finance_checkups','finance_categories','debts','incomes','debt_items','finance_imports','wallets','wallet_moves']
$$;
create or replace function public.attach_tables() returns text[] language sql immutable set search_path = '' as $$
  select array['exams','appointments','workouts','therapy_notes','goals','tasks','pdi_actions','books','reading_notes','people','important_dates','meetups','devotionals','prayers','chores','shopping_items',
    'topic_items','events','accounts','transactions','bills','finance_checkups','finance_categories','debts','incomes','wallets','wallet_moves']
$$;
-- Igual à da 033, com as tabelas novas entre as que não têm dono. Sem security definer de propósito
create or replace function public.attach_ok(p_table text, p_record uuid, p_edit boolean) returns boolean language plpgsql stable set search_path = '' as $$
declare found_it boolean;
begin
  if p_table is null or not p_table = any (public.attach_tables()) then return false; end if;
  execute format('select exists (select 1 from public.%I where id = $1 %s)', p_table,
    case when p_edit and not p_table = any (array['accounts','transactions','bills','finance_checkups','finance_categories','debts','incomes','wallets','wallet_moves'])
      then 'and (owner_id = auth.uid() or visibility = ''couple'')' else '' end) into found_it using p_record;
  return found_it;
end $$;

-- Tudo o que o movimento cita tem de ser do mesmo espaço
create function public.check_move() returns trigger language plpgsql set search_path = '' as $$
begin
  if exists (select 1 from unnest(array[new.from_id, new.to_id]) x where x is not null and not exists (select 1 from public.wallets w where w.id = x and w.space_id = new.space_id)) then
    raise exception 'Esta conta não existe mais.';
  end if;
  if tg_op = 'INSERT' and (new.debt_id is not null and not exists (select 1 from public.debts d where d.id = new.debt_id and d.space_id = new.space_id)
    or new.income_id is not null and not exists (select 1 from public.incomes i where i.id = new.income_id and i.space_id = new.space_id)) then
    raise exception 'Este item não existe mais.';
  end if;
  return new;
end $$;
create trigger confere before insert or update of from_id, to_id on public.wallet_moves for each row execute function public.check_move();

-- Apagar a conta leva o extrato dela. A transferência fica na outra conta, como entrada ou saída, para o saldo de lá não mudar
create function public.drop_wallet() returns trigger language plpgsql set search_path = '' as $$
begin
  delete from public.wallet_moves where (from_id = old.id and to_id is null) or (to_id = old.id and from_id is null);
  return old;
end $$;
create trigger extrato before delete on public.wallets for each row execute function public.drop_wallet();

-- Dívida que deixa de estar paga devolve o dinheiro à conta, por qualquer caminho
create function public.unpay_debt() returns trigger language plpgsql set search_path = '' as $$
begin
  delete from public.wallet_moves where debt_id = new.id;
  return null;
end $$;
create trigger carteira after update on public.debts for each row when (old.status = 'Pago' and new.status <> 'Pago') execute function public.unpay_debt();

-- Dívida ou receita apagada: o dinheiro andou mesmo assim, então o movimento fica, só sem a ligação.
-- Confere no fim da transação, porque desfazer uma importação apaga e recria o mesmo item
create function public.unlink_money() returns trigger language plpgsql security definer set search_path = '' as $$
declare alive boolean;
begin
  execute format('select exists (select 1 from public.%I where id = $1)', tg_table_name) into alive using old.id;
  if not alive then update public.wallet_moves set debt_id = nullif(debt_id, old.id), income_id = nullif(income_id, old.id) where old.id in (debt_id, income_id); end if;
  return null;
end $$;
create constraint trigger carteira_fim after delete on public.debts deferrable initially deferred for each row execute function public.unlink_money();
create constraint trigger carteira_fim after delete on public.incomes deferrable initially deferred for each row execute function public.unlink_money();

-- ---------- Funções da tela. Sem security definer: valem as regras das tabelas ----------
create function public.wallet_balance(p_wallet uuid) returns numeric language sql stable set search_path = '' as $$
  select w.opening + coalesce((select sum(case when m.to_id = w.id then m.amount else -m.amount end) from public.wallet_moves m where w.id in (m.from_id, m.to_id)), 0)
  from public.wallets w where w.id = p_wallet
$$;
-- Paga a dívida ou recebe a receita e mexe no saldo, as duas coisas ou nenhuma
create function public.wallet_settle(p_table text, p_id uuid, p_wallet uuid, p_amount numeric, p_date date) returns void language plpgsql set search_path = '' as $$
declare v_title text;
begin
  if p_table = 'debts' then
    update public.debts set status = 'Pago', amount = coalesce(amount, p_amount) where id = p_id returning title into v_title;
  elsif p_table = 'incomes' then
    update public.incomes set amount = coalesce(amount, p_amount) where id = p_id returning title into v_title;
  end if;
  if v_title is null then raise exception 'Este item não existe mais.'; end if;
  if exists (select 1 from public.wallet_moves where p_id in (debt_id, income_id)) then raise exception 'Isto já foi lançado em uma conta.'; end if;
  insert into public.wallet_moves (from_id, to_id, title, amount, date, debt_id, income_id) values (
    case when p_table = 'debts' then p_wallet end, case when p_table = 'incomes' then p_wallet end, v_title, p_amount, p_date,
    case when p_table = 'debts' then p_id end, case when p_table = 'incomes' then p_id end);
end $$;
-- Acertar com o saldo do banco: a diferença vira um movimento, calculada aqui para valer mesmo se a outra pessoa acabou de lançar algo
create function public.wallet_adjust(p_wallet uuid, p_balance numeric, p_date date) returns void language plpgsql set search_path = '' as $$
declare diff numeric;
begin
  perform 1 from public.wallets where id = p_wallet for update;
  if not found then raise exception 'Esta conta não existe mais.'; end if;
  diff := round(p_balance, 2) - public.wallet_balance(p_wallet);
  if diff = 0 or diff is null then return; end if;
  insert into public.wallet_moves (from_id, to_id, title, amount, date)
    values (case when diff < 0 then p_wallet end, case when diff > 0 then p_wallet end, 'Ajuste de saldo', abs(diff), p_date);
end $$;
-- Extrato, do mais novo para o mais antigo. Sem conta, o de todas
create function public.wallet_statement(p_wallet uuid, p_limit int) returns jsonb language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(to_jsonb(m) || jsonb_build_object('amount', m.amount::text) order by m.date desc, m.created_at desc, m.id), '[]')
  from (select * from public.wallet_moves where p_wallet is null or p_wallet in (from_id, to_id) order by date desc, created_at desc, id limit least(greatest(p_limit, 1), 5000)) m
$$;

-- Igual à da 026, com categorias, contas com saldo e o que já foi lançado nelas
create or replace function public.finance_data() returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('version', public.finance_version(),
    'debts', (select coalesce(jsonb_agg(to_jsonb(d) || jsonb_build_object('amount', d.amount::text) order by d.due, d.due_date, d.title, d.id), '[]') from public.debts d),
    'incomes', (select coalesce(jsonb_agg(to_jsonb(i) || jsonb_build_object('amount', i.amount::text) order by i.month, i.title, i.id), '[]') from public.incomes i),
    'items', (select coalesce(jsonb_agg(to_jsonb(x) || jsonb_build_object('quantity', x.quantity::text, 'price', x.price::text) order by x.created_at, x.id), '[]') from public.debt_items x),
    'imports', (select coalesce(jsonb_agg(to_jsonb(m) - 'before' - 'touched' - 'gone' order by m.created_at desc), '[]') from public.finance_imports m),
    'categories', (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'title', c.title, 'color', c.color) order by lower(c.title)), '[]') from public.finance_categories c),
    'wallets', (select coalesce(jsonb_agg(to_jsonb(w) || jsonb_build_object('opening', w.opening::text, 'balance', public.wallet_balance(w.id)::text) order by w.created_at, w.id), '[]') from public.wallets w),
    'links', (select coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'item', coalesce(l.debt_id, l.income_id), 'wallet', coalesce(l.from_id, l.to_id))), '[]') from public.wallet_moves l where num_nonnulls(l.debt_id, l.income_id) > 0))
$$;
-- Igual à da 026, levando a categoria
create or replace function public.shopping_copy(p_id uuid, p_month text) returns uuid language plpgsql set search_path = '' as $$
declare new_id uuid;
begin
  insert into public.debts (title, due, due_date, period, kind, notes, category_id, shopping)
    select title, p_month, null, period, kind, notes, category_id, true from public.debts where id = p_id and shopping returning id into new_id;
  if new_id is null then raise exception 'Esta lista não existe mais.'; end if;
  insert into public.debt_items (debt_id, title, quantity, price) select new_id, title, quantity, price from public.debt_items where debt_id = p_id order by created_at, id;
  return new_id;
end $$;

revoke execute on function public.check_category(), public.check_move(), public.drop_wallet(), public.unpay_debt(), public.unlink_money(), public.wallet_balance(uuid),
  public.wallet_settle(text, uuid, uuid, numeric, date), public.wallet_adjust(uuid, numeric, date), public.wallet_statement(uuid, int) from public, anon, authenticated;
grant execute on function public.wallet_balance(uuid), public.wallet_settle(text, uuid, uuid, numeric, date), public.wallet_adjust(uuid, numeric, date), public.wallet_statement(uuid, int) to authenticated;
