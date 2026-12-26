-- Foto de perfil, já reduzida no aparelho (quadrada, JPEG). Fica fora de profiles porque assistentes e a conta convidada
-- leem aquela tabela; a foto é só dos dois
create table public.avatars (
  user_id uuid primary key default auth.uid() references public.profiles(id) on delete cascade,
  image text not null check (length(image) <= 150000 and image ~ '^data:image/jpeg;base64,[A-Za-z0-9+/]+=*$')
);
alter table public.avatars enable row level security;
create policy ver on public.avatars for select to authenticated using ((select public.is_member()));
create policy criar on public.avatars for insert to authenticated with check ((select public.is_member()) and user_id = auth.uid());
create policy editar on public.avatars for update to authenticated using ((select public.is_member()) and user_id = auth.uid()) with check (user_id = auth.uid());
create policy apagar on public.avatars for delete to authenticated using ((select public.is_member()) and user_id = auth.uid());
revoke all on public.avatars from anon, authenticated;
grant select, insert, update, delete on public.avatars to authenticated;
grant all on public.avatars to service_role;
