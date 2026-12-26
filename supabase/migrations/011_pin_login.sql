-- Entrada por telefone e PIN. São só 10 mil PINs, então a proteção é o limite de tentativas daqui.
-- p_secret e p_current nunca são o PIN puro: a Edge Function login manda HMAC(PIN, segredo dela), e aqui fica o bcrypt disso.
create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

create table public.pin_logins (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  phone text not null unique check (phone ~ '^\+55[1-9][0-9]{9,10}$'),
  pin_hash text not null,
  failures int not null default 0, -- só um acerto zera
  locked_until timestamptz,
  updated_at timestamptz not null default now()
);
-- Código de primeiro acesso, criado por uma pessoa para a outra
create table public.pin_invites (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  phone text not null check (phone ~ '^\+55[1-9][0-9]{9,10}$'),
  code_hash text not null,
  failures int not null default 0,
  expires_at timestamptz not null
);
-- Ninguém lê nem grava direto, nem a service_role: só pelas funções abaixo
alter table public.pin_logins enable row level security;
alter table public.pin_invites enable row level security;
revoke all on public.pin_logins, public.pin_invites from public, anon, authenticated, service_role;

-- Gasta o mesmo tempo de uma conferência, para a demora não revelar se o telefone existe
create function public.pin_decoy(p_secret text) returns void language sql security definer set search_path = '' as $$
  select extensions.crypt(coalesce(p_secret, ''), '$2a$10$7EqJtq98hPqEX7fNZaFWoO')
$$;

-- Confere e conta. A linha fica travada até o fim: tentativas em paralelo entram em fila e não furam o limite.
-- Responde em vez de dar erro, porque um erro desfaria a contagem
create function public.pin_verify(p_user uuid, p_secret text) returns text language plpgsql security definer set search_path = '' as $$
declare l public.pin_logins;
begin
  select * into l from public.pin_logins where user_id = p_user for update;
  if l.user_id is null or l.locked_until > clock_timestamp() then
    perform public.pin_decoy(p_secret);
    return case when l.user_id is null then 'errado' else 'bloqueado' end;
  end if;
  if l.pin_hash = extensions.crypt(coalesce(p_secret, ''), l.pin_hash) then
    update public.pin_logins set failures = 0, locked_until = null where user_id = p_user;
    return 'ok';
  end if;
  -- A cada 5 erros: 15 minutos, depois 1 hora, depois 24 horas
  update public.pin_logins set failures = l.failures + 1,
    locked_until = case when (l.failures + 1) % 5 = 0 then clock_timestamp()
      + case (l.failures + 1) / 5 when 1 then interval '15 minutes' when 2 then interval '1 hour' else interval '24 hours' end end
  where user_id = p_user;
  return 'errado';
end $$;

-- Entrar: devolve a pessoa, ou nada (telefone desconhecido, PIN errado e bloqueio são iguais para quem está de fora)
create function public.pin_login(p_phone text, p_secret text) returns uuid language plpgsql security definer set search_path = '' as $$
declare u uuid;
begin
  select user_id into u from public.pin_logins where phone = p_phone;
  return case when public.pin_verify(u, p_secret) = 'ok' then u end;
end $$;

-- Definir ou trocar. A função login confere antes, com pin_status, quem está pedindo. p_secret vazio troca só o telefone
create function public.pin_set(p_user uuid, p_phone text, p_secret text, p_current text) returns text language plpgsql security definer set search_path = '' as $$
declare st text;
begin
  perform 1 from public.profiles where id = p_user for update;
  if exists (select 1 from public.pin_logins where user_id = p_user) then
    if p_current is null then return 'ja_existe'; end if;
    st := public.pin_verify(p_user, p_current);
    if st <> 'ok' then return st; end if;
    update public.pin_logins set phone = p_phone, updated_at = now(),
      pin_hash = case when p_secret is null then pin_hash else extensions.crypt(p_secret, extensions.gen_salt('bf', 10)) end
    where user_id = p_user;
  else
    if p_secret is null then return 'errado'; end if;
    insert into public.pin_logins (user_id, phone, pin_hash) values (p_user, p_phone, extensions.crypt(p_secret, extensions.gen_salt('bf', 10)));
    delete from public.pin_invites where user_id = p_user;
  end if;
  return 'ok';
exception when unique_violation then return 'telefone_em_uso';
end $$;

-- Situação de quem está no app. Também é o que barra assistentes de IA e sessão sem o segundo fator
create function public.pin_status() returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_member() then raise exception 'sem acesso'; end if;
  return jsonb_build_object('user_id', auth.uid(),
    'phone', (select phone from public.pin_logins where user_id = auth.uid()),
    'partner_ready', exists (select 1 from public.pin_logins where user_id <> auth.uid()));
end $$;

-- Código para a outra pessoa entrar pela primeira vez. Se ela já tem PIN, recusa: senão um entraria na conta do outro
create function public.pin_invite(p_phone text) returns text language plpgsql security definer set search_path = '' as $$
declare
  other uuid;
  c text := upper(encode(extensions.gen_random_bytes(6), 'hex'));
begin
  if not public.is_member() then raise exception 'sem acesso'; end if;
  if not exists (select 1 from public.pin_logins where user_id = auth.uid()) then raise exception 'Cadastre antes o seu telefone e PIN.'; end if;
  select id into other from public.profiles where id <> auth.uid() order by id limit 1 for update;
  if other is null then raise exception 'Ainda não há uma segunda pessoa.'; end if;
  if exists (select 1 from public.pin_logins where user_id = other) then raise exception 'A outra pessoa já tem PIN. Só ela pode trocar.'; end if;
  if p_phone is null or p_phone !~ '^\+55[1-9][0-9]{9,10}$' then raise exception 'Confira o telefone, com DDD.'; end if;
  if exists (select 1 from public.pin_logins where phone = p_phone) then raise exception 'Este telefone já é o seu.'; end if;
  insert into public.pin_invites (user_id, phone, code_hash, expires_at)
  values (other, p_phone, extensions.crypt(c, extensions.gen_salt('bf', 10)), now() + interval '24 hours')
  on conflict (user_id) do update set phone = excluded.phone, code_hash = excluded.code_hash, failures = 0, expires_at = excluded.expires_at;
  return c;
end $$;

-- Primeiro acesso: telefone + código + PIN novo. Uso único, e 5 erros anulam o código
create function public.pin_first_access(p_phone text, p_code text, p_secret text) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  i public.pin_invites;
  u uuid;
begin
  select * into i from public.pin_invites where phone = p_phone for update;
  if i.user_id is null or i.expires_at <= clock_timestamp() or i.failures >= 5 then
    perform public.pin_decoy(p_code);
    return null;
  end if;
  if i.code_hash <> extensions.crypt(coalesce(p_code, ''), i.code_hash) then
    update public.pin_invites set failures = failures + 1 where user_id = i.user_id;
    return null;
  end if;
  if p_secret is null then return null; end if;
  insert into public.pin_logins (user_id, phone, pin_hash) values (i.user_id, i.phone, extensions.crypt(p_secret, extensions.gen_salt('bf', 10)))
  on conflict do nothing returning user_id into u;
  delete from public.pin_invites where user_id = i.user_id;
  return u;
end $$;

revoke execute on function public.pin_decoy(text), public.pin_verify(uuid, text), public.pin_login(text, text), public.pin_set(uuid, text, text, text),
  public.pin_status(), public.pin_invite(text), public.pin_first_access(text, text, text) from public, anon, authenticated, service_role;
grant execute on function public.pin_status(), public.pin_invite(text) to authenticated;
grant execute on function public.pin_login(text, text), public.pin_set(uuid, text, text, text), public.pin_first_access(text, text, text) to service_role;
