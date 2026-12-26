-- Mensagens agendadas: uma vez, ou repetindo em dias da semana. Só quem escreveu vê, até a hora de sair.
-- Convidado e assistente não agendam (is_member() é falsa para eles)
create table public.scheduled_messages (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  body text not null check (length(trim(body)) between 1 and 4000),
  send_at timestamptz not null, -- com days, é o próximo envio
  days int[] check (days <@ array[0,1,2,3,4,5,6] and cardinality(days) > 0), -- 0 = domingo; vazio = uma vez só
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create index on public.scheduled_messages (send_at) where active;
alter table public.scheduled_messages enable row level security;
create policy ver on public.scheduled_messages for select to authenticated using (public.is_member() and sender_id = auth.uid());
create policy agendar on public.scheduled_messages for insert to authenticated with check (public.is_member() and sender_id = auth.uid() and public.can_chat(recipient_id));
create policy mudar on public.scheduled_messages for update to authenticated using (public.is_member() and sender_id = auth.uid()) with check (sender_id = auth.uid());
create policy apagar on public.scheduled_messages for delete to authenticated using (public.is_member() and sender_id = auth.uid());
revoke all on public.scheduled_messages from anon, authenticated;
grant select, delete, insert (recipient_id, body, send_at, days), update (body, send_at, days, active) on public.scheduled_messages to authenticated;
grant all on public.scheduled_messages to service_role;

create trigger destinatario before insert on public.scheduled_messages for each row execute function public.fill_recipient();

-- Repetição: guarda o próximo dia escolhido, no mesmo horário de Brasília. Uma vez: não aceita horário que já passou
create function public.set_send_at() returns trigger language plpgsql set search_path = '' as $$
declare
  tz constant text := 'America/Sao_Paulo';
  hour time := (new.send_at at time zone tz)::time;
begin
  if new.days is not null and cardinality(new.days) > 0 then
    select coalesce(min((d + hour) at time zone tz), new.send_at) into new.send_at
    from (select (now() at time zone tz)::date + i as d from generate_series(0, 7) i) s
    where extract(dow from d)::int = any (new.days) and (d + hour) at time zone tz > now();
  elsif new.send_at < now() - interval '1 minute' then
    raise exception 'Escolha um horário que ainda não passou.';
  end if;
  return new;
end $$;
create trigger proximo_envio before insert or update of send_at, days, active on public.scheduled_messages for each row execute function public.set_send_at();

-- A cada minuto. O gatilho de messages avisa quem recebe
create function public.send_scheduled() returns void language plpgsql security definer set search_path = '' as $$
declare r public.scheduled_messages;
begin
  for r in select * from public.scheduled_messages where active and send_at <= now() order by send_at for update skip locked loop
    begin
      -- clock_timestamp: duas no mesmo minuto continuam em ordem
      insert into public.messages (sender_id, recipient_id, body, created_at) values (r.sender_id, r.recipient_id, trim(r.body), clock_timestamp());
      if r.days is null then delete from public.scheduled_messages where id = r.id;
      else update public.scheduled_messages set send_at = r.send_at where id = r.id; -- o gatilho põe o próximo dia
      end if;
    exception when others then raise warning 'mensagem agendada %: %', r.id, sqlerrm; -- uma com problema não segura as outras
    end;
  end loop;
end $$;
revoke execute on function public.set_send_at(), public.send_scheduled() from public, anon, authenticated;

do $$ begin
  if to_regnamespace('cron') is not null then perform cron.schedule('lumus-agendadas', '* * * * *', 'select public.send_scheduled()'); end if;
end $$;
