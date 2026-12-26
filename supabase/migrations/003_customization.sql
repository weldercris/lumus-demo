-- Tópicos criados pelo casal dentro de cada área, ao lado das abas fixas
create table public.topics (
  id uuid primary key default gen_random_uuid(),
  area text not null check (area in ('saude','financas','profissional','social','espiritual','leituras','casa')),
  title text not null check (length(trim(title)) between 1 and 40),
  owner_id uuid not null default auth.uid() references public.profiles(id),
  visibility text not null default 'couple' check (visibility in ('private','couple')),
  created_at timestamptz not null default now(),
  -- Finanças são sempre dos dois
  constraint financas_do_casal check (area <> 'financas' or visibility = 'couple')
);
create table public.topic_items (
  id uuid primary key default gen_random_uuid(),
  -- restrict: apagar um tópico nunca leva junto registros que o outro guardou nele
  topic_id uuid not null references public.topics(id) on delete restrict,
  title text not null, date date, done boolean not null default false, notes text,
  owner_id uuid not null default auth.uid() references public.profiles(id),
  visibility text not null default 'private' check (visibility in ('private','shared','couple')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.topic_items (topic_id);

-- O registro respeita o tópico: tópico privado só tem item privado do dono; em finanças, só item do casal
create function public.check_topic_item() returns trigger language plpgsql security definer set search_path = '' as $$
declare t public.topics;
begin
  select * into t from public.topics where id = new.topic_id;
  if t.id is null or (t.visibility = 'private' and t.owner_id <> new.owner_id) then raise exception 'Tópico não encontrado'; end if;
  if t.visibility = 'private' and new.visibility <> 'private' then raise exception 'Este tópico é só seu'; end if;
  if t.area = 'financas' and new.visibility <> 'couple' then raise exception 'Finanças são sempre dos dois'; end if;
  return new;
end $$;
revoke execute on function public.check_topic_item() from public, anon, authenticated;
create trigger topico before insert or update on public.topic_items for each row execute function public.check_topic_item();
create trigger guard before update on public.topic_items for each row execute function public.guard_content();

alter table public.topics enable row level security;
create policy ver on public.topics for select to authenticated using (public.is_member() and (owner_id = auth.uid() or visibility = 'couple'));
create policy criar on public.topics for insert to authenticated with check (public.is_member() and owner_id = auth.uid());
create policy editar on public.topics for update to authenticated
  using (public.is_member() and (owner_id = auth.uid() or visibility = 'couple'))
  with check (public.is_member() and (owner_id = auth.uid() or visibility = 'couple'));
create policy apagar on public.topics for delete to authenticated using (public.is_member() and (owner_id = auth.uid() or visibility = 'couple'));

alter table public.topic_items enable row level security;
create policy ver on public.topic_items for select to authenticated using (public.is_member() and (owner_id = auth.uid() or visibility in ('shared','couple')));
create policy criar on public.topic_items for insert to authenticated with check (public.is_member() and owner_id = auth.uid());
create policy editar on public.topic_items for update to authenticated
  using (public.is_member() and (owner_id = auth.uid() or visibility = 'couple'))
  with check (public.is_member() and (owner_id = auth.uid() or visibility = 'couple'));
create policy apagar on public.topic_items for delete to authenticated using (public.is_member() and (owner_id = auth.uid() or visibility = 'couple'));

revoke all on public.topics, public.topic_items from anon, authenticated;
-- Num tópico só o nome muda; a privacidade é definida ao criar
grant select, insert, delete, update (title) on public.topics to authenticated;
grant select, insert, update, delete on public.topic_items to authenticated;
grant all on public.topics, public.topic_items to service_role;

-- Abas prontas que cada pessoa tirou da própria tela. Só esconde: os registros continuam guardados
create table public.hidden_tabs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  area text not null, tab text not null,
  created_at timestamptz not null default now(),
  unique (user_id, area, tab)
);
alter table public.hidden_tabs enable row level security;
create policy meu on public.hidden_tabs for all to authenticated using (public.is_member() and user_id = auth.uid()) with check (public.is_member() and user_id = auth.uid());
revoke all on public.hidden_tabs from anon, authenticated;
grant select, insert, delete on public.hidden_tabs to authenticated;
grant all on public.hidden_tabs to service_role;

-- Categorias de finanças, dos dois. Apagar uma categoria deixa as contas sem categoria, sem apagar nada
create table public.finance_categories (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(trim(title)) > 0),
  created_at timestamptz not null default now()
);
create unique index categoria_unica on public.finance_categories (lower(trim(title)));
alter table public.finance_categories enable row level security;
create policy casal on public.finance_categories for all to authenticated using (public.is_member()) with check (public.is_member());
revoke all on public.finance_categories from anon, authenticated;
grant select, insert, update, delete on public.finance_categories to authenticated, service_role;

alter table public.bills add column category_id uuid references public.finance_categories(id) on delete set null;
alter table public.transactions add column category_id uuid references public.finance_categories(id) on delete set null;
-- A categoria dos lançamentos era texto livre: vira cadastro antes de a coluna sair
insert into public.finance_categories (title)
  select min(trim(category)) from public.transactions where trim(category) <> '' group by lower(trim(category));
update public.transactions t set category_id = c.id from public.finance_categories c where lower(trim(t.category)) = lower(trim(c.title));
alter table public.transactions drop column category;

-- A próxima conta mantém a categoria
create or replace function public.on_bill_paid() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.paid and not old.paid and new.recurrence <> 'none' and not old.next_created then
    insert into public.bills (title, amount, due_date, recurrence, linked_to, category_id)
    values (new.title, new.amount, (new.due_date + case new.recurrence when 'monthly' then interval '1 month' else interval '1 year' end)::date, new.recurrence, new.linked_to, new.category_id);
    new.next_created := true;
  end if;
  return new;
end $$;
