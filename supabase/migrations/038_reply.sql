-- Responder a uma mensagem específica. Apagar a original tira a citação da resposta: o texto dela some de verdade
alter table public.messages add column reply_to uuid references public.messages(id) on delete set null;
create index on public.messages (reply_to) where reply_to is not null;
grant insert (reply_to) on public.messages to authenticated;

-- Só da mesma conversa. Sem security definer: quem não vê a mensagem recebe a mesma recusa de uma que não existe.
-- O nome vem depois de "destinatario", que preenche recipient_id
create function public.check_reply() returns trigger language plpgsql set search_path = '' as $$
begin
  if not exists (select 1 from public.messages m where m.id = new.reply_to
    and (m.sender_id, m.recipient_id) in ((new.sender_id, new.recipient_id), (new.recipient_id, new.sender_id))) then
    raise exception 'A mensagem que você ia responder não existe mais.';
  end if;
  return new;
end $$;
revoke execute on function public.check_reply() from public, anon, authenticated, service_role;
create trigger resposta before insert on public.messages for each row when (new.reply_to is not null) execute function public.check_reply();
