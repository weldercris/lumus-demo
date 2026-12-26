-- Apagar avisos. Os lembretes usam dedupe_key para não avisar duas vezes, então esses ficam guardados, vazios e fora da tela;
-- os outros são apagados de verdade
alter table public.notifications add column cleared_at timestamptz;
alter policy ver on public.notifications using (public.is_member() and user_id = auth.uid() and cleared_at is null);

-- Sem p_id, apaga todos os já lidos. Os de mensagens seguem a conversa e não entram aqui
create function public.clear_notices(p_id uuid default null) returns int language plpgsql security definer set search_path = '' as $$
declare n int; m int;
begin
  if not public.is_member() then raise exception 'Sem acesso'; end if;
  delete from public.notifications where user_id = auth.uid() and dedupe_key is null and coalesce(url, '') not like '/mensagens%'
    and case when p_id is null then read_at is not null else id = p_id end;
  get diagnostics n = row_count;
  update public.notifications set cleared_at = now(), read_at = coalesce(read_at, now()), processed_at = coalesce(processed_at, now()), title = '', body = null, url = null
    where user_id = auth.uid() and dedupe_key is not null and cleared_at is null and coalesce(url, '') not like '/mensagens%'
    and case when p_id is null then read_at is not null else id = p_id end;
  get diagnostics m = row_count;
  return n + m;
end $$;
revoke execute on function public.clear_notices(uuid) from public, anon, authenticated;
grant execute on function public.clear_notices(uuid) to authenticated;
