-- Escritório dos agentes: cada mesa é um assistente conectado, com nome, persona e fila de tarefas. Tudo é só do dono.
-- Assistente não lê nem grava as tabelas: usa office_desk, office_report e office_delegate, e só enxerga a própria mesa.
create table public.office_agents (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 30),
  job text not null default '' check (length(job) <= 60),
  persona text not null default '' check (length(persona) <= 1000),
  color text not null default '#2B44B8' check (color ~ '^#[0-9A-Fa-f]{6}$'),
  look text not null default 'oculos' check (look in ('oculos','gravata','fones','laco','capacete')),
  client_id text, -- assistente que senta nesta mesa; sem ele, a mesa espera conexão
  can_delegate boolean not null default false,
  needs_approval boolean not null default false, -- ex.: deploy. O que outro agente pedir espera o dono aprovar
  seen_at timestamptz,
  created_at timestamptz not null default now(),
  unique (id, owner_id), unique (owner_id, client_id),
  foreign key (owner_id, client_id) references public.assistants (user_id, client_id) on delete set null (client_id)
);
create table public.office_tasks (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  agent_id uuid not null,
  from_agent uuid references public.office_agents(id) on delete set null, -- vazio = o dono pediu
  by_agent boolean not null default false,
  title text not null check (length(trim(title)) between 1 and 200),
  details text check (length(details) <= 4000),
  urgent boolean not null default false,
  status text not null default 'fila' check (status in ('aprovar','fila','fazendo','duvida','entregue')),
  note text check (length(note) <= 4000),     -- última mensagem do agente
  answer text check (length(answer) <= 4000), -- última resposta do dono
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (agent_id, owner_id) references public.office_agents (id, owner_id) on delete cascade
);
create index on public.office_tasks (agent_id, status);
create index on public.office_tasks (from_agent);

create function public.office_touch() returns trigger language plpgsql set search_path = '' as $$ begin new.updated_at := now(); return new; end $$;
create trigger touch before update on public.office_tasks for each row execute function public.office_touch();

alter table public.office_agents enable row level security;
alter table public.office_tasks enable row level security;
create policy meu on public.office_agents for all to authenticated using (public.is_member() and owner_id = auth.uid()) with check (public.is_member() and owner_id = auth.uid());
create policy meu on public.office_tasks for all to authenticated using (public.is_member() and owner_id = auth.uid()) with check (public.is_member() and owner_id = auth.uid());
revoke all on public.office_agents, public.office_tasks from anon, authenticated;
grant select, delete, insert (name, job, persona, color, look, client_id, can_delegate, needs_approval), update (name, job, persona, color, look, client_id, can_delegate, needs_approval) on public.office_agents to authenticated;
grant select, delete, insert (agent_id, title, details, urgent), update (title, details, urgent, status, answer) on public.office_tasks to authenticated;
grant all on public.office_agents, public.office_tasks to service_role;

-- A mesa de quem está chamando
create function public.office_me() returns public.office_agents language plpgsql security definer set search_path = '' as $$
declare a public.office_agents;
begin
  if not public.assistant_reads(null) then raise exception 'Este assistente não está autorizado no Lumus. Peça para a pessoa conectar de novo.'; end if;
  update public.office_agents set seen_at = now() where owner_id = auth.uid() and client_id = auth.jwt()->>'client_id' returning * into a;
  if a.id is null then raise exception 'Este assistente ainda não tem mesa no escritório. A pessoa pode ligar em Lumus > Escritório > Editar agente.'; end if;
  return a;
end $$;

create function public.office_desk() returns jsonb language plpgsql security definer set search_path = '' as $$
declare a public.office_agents := public.office_me();
begin
  return jsonb_build_object('name', a.name, 'job', a.job, 'persona', a.persona,
    'colleagues', case when a.can_delegate then coalesce((select jsonb_agg(jsonb_build_object('name', c.name, 'job', c.job) order by c.created_at)
      from public.office_agents c where c.owner_id = a.owner_id and c.id <> a.id), '[]') end,
    'tasks', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'title', t.title, 'details', t.details, 'urgent', t.urgent, 'status', t.status, 'note', t.note, 'answer', t.answer,
        'by_agent', t.by_agent, 'from', (select f.name from public.office_agents f where f.id = t.from_agent), 'created_at', t.created_at)
        order by t.status <> 'fazendo', t.urgent desc, t.created_at)
      from public.office_tasks t where t.agent_id = a.id and t.status in ('fila','fazendo','duvida')), '[]'));
end $$;

-- O agente conta como está: começou, tem dúvida ou entregou. Dúvida e entrega avisam o dono
create function public.office_report(p_task uuid, p_status text, p_note text default null) returns void language plpgsql security definer set search_path = '' as $$
declare a public.office_agents := public.office_me(); t public.office_tasks;
begin
  if p_status is null or p_status not in ('fazendo','duvida','entregue') then raise exception 'Situação inválida.'; end if;
  if p_status <> 'fazendo' and length(trim(coalesce(p_note, ''))) = 0 then raise exception 'Escreva a dúvida ou o resultado na mensagem.'; end if;
  if length(p_note) > 4000 then raise exception 'A mensagem pode ter até 4000 letras.'; end if;
  select * into t from public.office_tasks where id = p_task and agent_id = a.id for update;
  if t.id is null then raise exception 'Tarefa não encontrada na sua mesa.'; end if;
  if t.status = 'aprovar' then raise exception 'Esta tarefa ainda espera a aprovação da pessoa.'; end if;
  if t.status = 'entregue' then raise exception 'Esta tarefa já foi entregue. Só a pessoa pode devolver.'; end if;
  update public.office_tasks set status = p_status, note = coalesce(nullif(trim(p_note), ''), note) where id = t.id;
  if p_status <> t.status and p_status <> 'fazendo' then
    perform public.notify(array[a.owner_id], case p_status when 'duvida' then a.name || ' tem uma dúvida' else a.name || ' entregou uma tarefa' end, t.title, '/escritorio?agente=' || a.id);
  end if;
end $$;

-- Passar tarefa para um colega (ou para si). Só com permissão; em mesa protegida, espera o dono aprovar
create function public.office_delegate(p_to text, p_title text, p_details text default null, p_urgent boolean default false) returns jsonb language plpgsql security definer set search_path = '' as $$
declare a public.office_agents := public.office_me(); c public.office_agents; st text;
begin
  if not a.can_delegate then raise exception 'Este agente não pode criar tarefas no escritório. A pessoa pode permitir em Lumus > Escritório > Editar agente.'; end if;
  if length(trim(coalesce(p_title, ''))) not between 1 and 200 or length(p_details) > 4000 then raise exception 'O título precisa ter de 1 a 200 letras, e os detalhes até 4000.'; end if;
  perform 1 from public.profiles where id = a.owner_id for update; -- pedidos juntos entram em fila
  select * into c from public.office_agents where owner_id = a.owner_id and lower(trim(name)) = lower(trim(p_to)) order by created_at limit 1;
  if c.id is null then raise exception 'Não há agente com esse nome. Agentes: %', (select string_agg(name, ', ' order by created_at) from public.office_agents where owner_id = a.owner_id); end if;
  if exists (select 1 from public.office_tasks where agent_id = c.id and by_agent and lower(title) = lower(trim(p_title)) and created_at > now() - interval '5 minutes') then raise exception 'Uma tarefa igual foi criada há poucos minutos. Nada foi criado agora.'; end if;
  if (select count(*) from public.office_tasks where owner_id = a.owner_id and by_agent and created_at > now() - interval '1 day') >= 50 then raise exception 'O limite de 50 tarefas por dia criadas por agentes foi atingido.'; end if;
  st := case when c.needs_approval then 'aprovar' else 'fila' end;
  insert into public.office_tasks (owner_id, agent_id, from_agent, by_agent, title, details, urgent, status)
    values (a.owner_id, c.id, a.id, true, trim(p_title), nullif(trim(p_details), ''), coalesce(p_urgent, false), st);
  if st = 'aprovar' then perform public.notify(array[a.owner_id], a.name || ' pediu algo para ' || c.name, 'Espera a sua aprovação: ' || trim(p_title), '/escritorio?agente=' || c.id); end if;
  return jsonb_build_object('to', c.name, 'status', st);
end $$;

revoke execute on function public.office_touch(), public.office_me(), public.office_desk(), public.office_report(uuid, text, text), public.office_delegate(text, text, text, boolean) from public, anon, authenticated;
grant execute on function public.office_desk(), public.office_report(uuid, text, text), public.office_delegate(text, text, text, boolean) to authenticated;
