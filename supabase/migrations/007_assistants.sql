-- Assistentes de IA (MCP). O token de um assistente vale como o da pessoa no Supabase, então a regra aqui é inversa:
-- tudo fica fechado para ele, e só as leituras liberadas no fim deste arquivo funcionam. Tabela nova já nasce fechada.
create table public.assistants (
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  client_id text not null check (length(client_id) between 1 and 100),
  health boolean not null default false, -- área Saúde; terapia nunca
  created_at timestamptz not null default now(),
  primary key (user_id, client_id)
);

-- O token emitido para um assistente traz client_id; o do app, não
create function public.is_assistant() returns boolean language sql stable set search_path = '' as $$
  select coalesce(auth.jwt()->>'client_id', '') <> ''
$$;
-- Igual à da 001, mas falsa para assistentes: fecha leitura, escrita, arquivos e funções de uma vez
create or replace function public.is_member() returns boolean language sql stable security definer set search_path = '' as $$
  select not public.is_assistant() and exists (select 1 from public.profiles p where p.id = auth.uid()) and public.mfa_ok()
$$;
-- A linha em assistants só nasce numa sessão do app (com segundo fator, se houver). Apagá-la corta o acesso na hora,
-- mesmo com o token ainda válido
create function public.assistant_reads(p_area text) returns boolean language sql stable security definer set search_path = '' as $$
  select public.is_assistant() and exists (select 1 from public.assistants a
    where a.user_id = auth.uid() and a.client_id = auth.jwt()->>'client_id' and (a.health or p_area is distinct from 'saude'))
$$;

alter table public.assistants enable row level security;
create policy meu on public.assistants for all to authenticated using (public.is_member() and user_id = auth.uid()) with check (public.is_member() and user_id = auth.uid());
revoke all on public.assistants from anon, authenticated;
grant select, insert, update, delete on public.assistants to authenticated;
grant all on public.assistants to service_role;

revoke execute on function public.is_assistant(), public.assistant_reads(text) from public, anon, authenticated;
grant execute on function public.is_assistant(), public.assistant_reads(text) to authenticated;

-- ---------- O que um assistente lê: só o que a pessoa já vê, e nada de terapia ----------
do $$
declare r record;
begin
  for r in select * from (values
    ('exams', 'saude'), ('appointments', 'saude'), ('workouts', 'saude'),
    ('goals', 'profissional'), ('tasks', 'profissional'), ('pdi_actions', 'profissional'),
    ('books', 'leituras'), ('reading_notes', 'leituras'),
    ('people', 'social'), ('important_dates', 'social'), ('meetups', 'social'),
    ('devotionals', 'espiritual'), ('prayers', 'espiritual'),
    ('chores', 'casa'), ('shopping_items', 'casa')) v(tbl, area)
  loop
    execute format($f$create policy assistente on public.%I for select to authenticated
      using ((select public.assistant_reads(%L)) and (owner_id = auth.uid() or visibility in ('shared','couple')))$f$, r.tbl, r.area);
  end loop;
  for r in select unnest(array['bills','transactions','accounts','finance_checkups','finance_categories']) as tbl loop
    execute format($f$create policy assistente on public.%I for select to authenticated using ((select public.assistant_reads('financas')))$f$, r.tbl);
  end loop;
end $$;
create policy assistente on public.profiles for select to authenticated using ((select public.assistant_reads(null)));
create policy assistente on public.areas for select to authenticated
  using (public.assistant_reads(id) and (owner_id = auth.uid() or visibility = 'couple'));
create policy assistente on public.topics for select to authenticated
  using (public.assistant_reads(area) and (owner_id = auth.uid() or visibility = 'couple'));
-- O tópico precisa estar visível para o assistente (é o que barra os de Saúde)
create policy assistente on public.topic_items for select to authenticated
  using ((select public.assistant_reads(null)) and (owner_id = auth.uid() or visibility in ('shared','couple'))
    and exists (select 1 from public.topics t where t.id = topic_id));
