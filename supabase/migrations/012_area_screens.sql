-- Em que tela cada área aparece, por pessoa: {"social":"desktop"} = só na barra lateral do computador; "mobile" = só nos ícones do celular.
-- Área ausente aparece nas duas. Oculta nas duas continua em hidden_areas. É só organização de tela, não permissão.
alter table public.preferences add column area_screens jsonb not null default '{}' check (jsonb_typeof(area_screens) = 'object');

-- Área apagada sai das preferências (as listas da 006 são limpas por delete_area)
create function public.forget_area_screen() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.preferences set area_screens = area_screens - old.id where area_screens ? old.id;
  return old;
end $$;
create trigger screens after delete on public.areas for each row execute function public.forget_area_screen();
revoke execute on function public.forget_area_screen() from public, anon, authenticated;
