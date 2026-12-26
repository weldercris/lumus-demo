-- Os dois podem apagar mensagens das próprias conversas; some do banco, para quem enviou e para quem recebeu.
-- Convidado e assistente não apagam (is_member() é falsa para eles)
create policy apagar on public.messages for delete to authenticated using (public.is_member() and auth.uid() in (sender_id, recipient_id));
grant delete on public.messages to authenticated;

-- O aviso guarda o começo do texto: some junto com a mensagem
create function public.on_message_deleted() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from public.notifications where id = (
    select id from public.notifications where user_id = old.recipient_id and url in ('/mensagens', '/mensagens?com=' || old.sender_id)
      and body = case when length(old.body) > 140 then left(old.body, 140) || '…' else old.body end
    order by abs(extract(epoch from created_at - old.created_at)) limit 1);
  return null;
end $$;
create trigger apagar_aviso after delete on public.messages for each row execute function public.on_message_deleted();
revoke execute on function public.on_message_deleted() from public, anon, authenticated;
