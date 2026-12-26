-- Listas de compras: a lista é uma dívida com itens dentro, e o valor dela é sempre a soma dos itens. Assim entra em todas as contas uma vez só.
-- shopping vale true ou vazio, e não false, para as cópias de importação antigas (024) continuarem servindo
alter table public.debts add column shopping boolean check (shopping);
create table public.debt_items (
  id uuid primary key default gen_random_uuid(),
  debt_id uuid not null references public.debts(id) on delete cascade,
  title text not null check (length(btrim(title)) between 1 and 200),
  quantity numeric(9,3) not null default 1 check (quantity > 0),
  price numeric(12,2) check (price >= 0), -- de cada um; vazio = ainda não sei
  done boolean not null default false,
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid() references public.profiles(id) on delete set null
);
create index on public.debt_items (debt_id);
alter table public.debt_items enable row level security;
create policy casal on public.debt_items for all to authenticated using ((select public.is_member())) with check ((select public.is_member()));
revoke all on public.debt_items from anon, authenticated;
grant select, delete, insert (id, debt_id, title, quantity, price, done), update (title, quantity, price, done) on public.debt_items to authenticated;
grant all on public.debt_items to service_role;

-- O valor da lista não se digita: qualquer gravação nela refaz a soma. Ser lista não muda depois de criada
create function public.sum_shopping() returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then new.shopping := old.shopping; end if;
  if new.shopping then new.amount := (select sum(round(i.quantity * i.price, 2)) from public.debt_items i where i.debt_id = new.id); end if;
  return new;
end $$;
create trigger soma before insert or update on public.debts for each row execute function public.sum_shopping();

create function public.touch_shopping() returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' and not exists (select 1 from public.debts where id = new.debt_id and shopping) then raise exception 'Esta lista não existe mais.'; end if;
  update public.debts set updated_at = now() where id = coalesce(new.debt_id, old.debt_id);
  return null;
end $$;
create trigger soma after insert or update or delete on public.debt_items for each row execute function public.touch_shopping();

-- Importar planilha não mexe em lista: desfazer apagaria os itens dela
create function public.keep_shopping() returns trigger language plpgsql set search_path = '' as $$
begin
  if exists (select 1 from jsonb_array_elements(new.before->'debts') d where (d->>'shopping')::boolean and (d->>'id')::uuid = any (new.touched || new.gone)) then
    raise exception 'O arquivo mexe em uma lista de compras. Mude a lista pelo Lumus.';
  end if;
  return new;
end $$;
create trigger lista before insert on public.finance_imports for each row execute function public.keep_shopping();

-- Copia a lista para outro mês, com os itens por comprar
create function public.shopping_copy(p_id uuid, p_month text) returns uuid language plpgsql set search_path = '' as $$
declare new_id uuid;
begin
  insert into public.debts (title, due, due_date, period, kind, notes, shopping)
    select title, p_month, null, period, kind, notes, true from public.debts where id = p_id and shopping returning id into new_id;
  if new_id is null then raise exception 'Esta lista não existe mais.'; end if;
  insert into public.debt_items (debt_id, title, quantity, price) select new_id, title, quantity, price from public.debt_items where debt_id = p_id order by created_at, id;
  return new_id;
end $$;

-- Igual à da 024, com os itens das listas
create or replace function public.finance_data() returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('version', public.finance_version(),
    'debts', (select coalesce(jsonb_agg(to_jsonb(d) || jsonb_build_object('amount', d.amount::text) order by d.due, d.due_date, d.title, d.id), '[]') from public.debts d),
    'incomes', (select coalesce(jsonb_agg(to_jsonb(i) || jsonb_build_object('amount', i.amount::text) order by i.month, i.title, i.id), '[]') from public.incomes i),
    'items', (select coalesce(jsonb_agg(to_jsonb(x) || jsonb_build_object('quantity', x.quantity::text, 'price', x.price::text) order by x.created_at, x.id), '[]') from public.debt_items x),
    'imports', (select coalesce(jsonb_agg(to_jsonb(m) - 'before' - 'touched' - 'gone' order by m.created_at desc), '[]') from public.finance_imports m))
$$;

revoke execute on function public.sum_shopping(), public.touch_shopping(), public.keep_shopping(), public.shopping_copy(uuid, text) from public, anon, authenticated;
grant execute on function public.shopping_copy(uuid, text) to authenticated;
