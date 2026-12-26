-- Conta convidada (para teste): conversa só com quem a criou (guest_of) e não vê mais nada.
-- is_member() fica falsa para ela, então toda tabela e função do casal continua fechada.
alter table public.profiles add column guest_of uuid references public.profiles(id) on delete cascade check (guest_of <> id);
revoke update on public.profiles from authenticated;
grant update (name) on public.profiles to authenticated;

create or replace function public.is_member() returns boolean language sql stable security definer set search_path = '' as $$
  select not public.is_assistant() and exists (select 1 from public.profiles p where p.id = auth.uid() and p.guest_of is null) and public.mfa_ok()
$$;
create function public.is_guest() returns boolean language sql stable security definer set search_path = '' as $$
  select not public.is_assistant() and exists (select 1 from public.profiles p where p.id = auth.uid() and p.guest_of is not null) and public.mfa_ok()
$$;
-- "Todos" são os dois; convidado não recebe aviso do casal
create or replace function public.everyone() returns uuid[] language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(id), '{}') from public.profiles where guest_of is null
$$;
create function public.my_host() returns uuid language sql stable security definer set search_path = '' as $$
  select guest_of from public.profiles where id = auth.uid()
$$;

-- Cada um vê o casal e os próprios convidados; o convidado vê a si e a quem o criou
alter policy ver on public.profiles using ((public.is_member() and (guest_of is null or guest_of = auth.uid()))
  or (public.is_guest() and (id = auth.uid() or id = public.my_host())));
alter policy assistente on public.profiles using (guest_of is null and (select public.assistant_reads(null)));
create policy convidado on public.push_subscriptions for all to authenticated
  using (public.is_guest() and user_id = auth.uid()) with check (public.is_guest() and user_id = auth.uid());

-- Mensagens passam a ter destinatário
alter table public.messages add column recipient_id uuid references public.profiles(id) on delete cascade;
update public.messages m set recipient_id = (select id from public.profiles p where p.id <> m.sender_id and p.guest_of is null order by id limit 1);
alter table public.messages alter column recipient_id set not null;
create index on public.messages (recipient_id) where read_at is null;
grant insert (recipient_id) on public.messages to authenticated;

-- Sem destinatário: a outra pessoa do casal ou, para o convidado, quem o criou
create function public.chat_partner() returns uuid language sql stable security definer set search_path = '' as $$
  select coalesce(public.my_host(), (select id from public.profiles where id <> auth.uid() and guest_of is null order by id limit 1))
$$;
create function public.can_chat(p_with uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select (public.is_member() or public.is_guest()) and exists (
    select 1 from public.profiles me, public.profiles o where me.id = auth.uid() and o.id = p_with and o.id <> me.id
      and ((me.guest_of is null and o.guest_of is null) or me.guest_of = o.id or o.guest_of = me.id))
$$;
create function public.fill_recipient() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.recipient_id := coalesce(new.recipient_id, public.chat_partner());
  return new;
end $$;
create trigger destinatario before insert on public.messages for each row execute function public.fill_recipient();

alter policy ver on public.messages using ((public.is_member() or public.is_guest()) and auth.uid() in (sender_id, recipient_id));
alter policy enviar on public.messages with check (sender_id = auth.uid() and public.can_chat(recipient_id));

create or replace function public.on_message() returns trigger language plpgsql security definer set search_path = '' as $$
declare s public.profiles;
begin
  select * into s from public.profiles where id = new.sender_id;
  perform public.notify(array[new.recipient_id], s.name, case when length(new.body) > 140 then left(new.body, 140) || '…' else new.body end,
    '/mensagens' || case when s.guest_of is null then '' else '?com=' || s.id end);
  begin
    if to_regnamespace('net') is not null then
      execute $q$ select net.http_post(
        url := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url') || '/functions/v1/dispatch',
        headers := jsonb_build_object('Content-Type', 'application/json',
          'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret'))) $q$;
    end if;
  exception when others then null; -- a mensagem nunca deixa de ser gravada por causa do aviso
  end;
  return null;
end $$;

drop function public.chat_read();
create function public.chat_read(p_with uuid default null) returns void language plpgsql security definer set search_path = '' as $$
declare w uuid := coalesce(p_with, public.chat_partner());
begin
  if not (public.is_member() or public.is_guest()) then raise exception 'Sem acesso'; end if;
  update public.messages set read_at = now() where sender_id = w and recipient_id = auth.uid() and read_at is null;
  delete from public.notifications where user_id = auth.uid()
    and url = '/mensagens' || case when exists (select 1 from public.profiles where id = w and guest_of is not null) then '?com=' || w else '' end;
end $$;

create or replace function public.pin_status() returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not (public.is_member() or public.is_guest()) then raise exception 'sem acesso'; end if;
  return jsonb_build_object('user_id', auth.uid(),
    'phone', (select phone from public.pin_logins where user_id = auth.uid()),
    'partner_ready', exists (select 1 from public.pin_logins where user_id = public.chat_partner()),
    'guests_ready', (select coalesce(jsonb_agg(l.user_id), '[]') from public.pin_logins l join public.profiles p on p.id = l.user_id where p.guest_of = auth.uid()));
end $$;

-- Código de primeiro acesso para a outra pessoa ou, com p_user, para um convidado meu
drop function public.pin_invite(text);
create function public.pin_invite(p_phone text, p_user uuid default null) returns text language plpgsql security definer set search_path = '' as $$
declare
  other uuid;
  c text := upper(encode(extensions.gen_random_bytes(6), 'hex'));
begin
  if not public.is_member() then raise exception 'sem acesso'; end if;
  if not exists (select 1 from public.pin_logins where user_id = auth.uid()) then raise exception 'Cadastre antes o seu telefone e PIN.'; end if;
  select id into other from public.profiles where id <> auth.uid()
    and case when p_user is null then guest_of is null else id = p_user and (guest_of is null or guest_of = auth.uid()) end
    order by id limit 1 for update;
  if other is null then raise exception 'Ainda não há uma segunda pessoa.'; end if;
  if exists (select 1 from public.pin_logins where user_id = other) then raise exception 'A outra pessoa já tem PIN. Só ela pode trocar.'; end if;
  if p_phone is null or p_phone !~ '^\+55[1-9][0-9]{9,10}$' then raise exception 'Confira o telefone, com DDD.'; end if;
  if exists (select 1 from public.pin_logins where phone = p_phone and user_id = auth.uid()) then raise exception 'Este telefone já é o seu.'; end if;
  if exists (select 1 from public.pin_logins where phone = p_phone) then raise exception 'Este telefone já está em uso.'; end if;
  -- Um telefone serve a um convite só: vale o último
  delete from public.pin_invites where phone = p_phone and user_id <> other;
  insert into public.pin_invites (user_id, phone, code_hash, expires_at)
  values (other, p_phone, extensions.crypt(c, extensions.gen_salt('bf', 10)), now() + interval '24 hours')
  on conflict (user_id) do update set phone = excluded.phone, code_hash = excluded.code_hash, failures = 0, expires_at = excluded.expires_at;
  return c;
end $$;

revoke execute on function public.is_guest(), public.my_host(), public.chat_partner(), public.can_chat(uuid), public.fill_recipient(),
  public.chat_read(uuid), public.pin_invite(text, uuid) from public, anon, authenticated;
grant execute on function public.is_guest(), public.my_host(), public.can_chat(uuid), public.chat_read(uuid), public.pin_invite(text, uuid) to authenticated;
