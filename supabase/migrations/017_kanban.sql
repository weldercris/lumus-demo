-- Quadro (kanban) das ações de cada área: A fazer, Fazendo e Concluído.
-- "Concluído" continua sendo done, então listas, avisos e assistentes não mudam; doing só separa o que já começou.
alter table public.tasks add column doing boolean not null default false;
alter table public.chores add column doing boolean not null default false;
alter table public.topic_items add column doing boolean not null default false;

-- Concluir por qualquer caminho (lista, Hoje, assistente) tira de "Fazendo".
-- O nome vem antes de chore_done na ordem alfabética, que é a ordem dos gatilhos: a tarefa que se repete volta para "A fazer"
create function public.clear_doing() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.done then new.doing := false; end if;
  return new;
end $$;
create trigger acao_feita before insert or update on public.tasks for each row execute function public.clear_doing();
create trigger acao_feita before insert or update on public.chores for each row execute function public.clear_doing();
create trigger acao_feita before insert or update on public.topic_items for each row execute function public.clear_doing();

-- Áreas que a pessoa quer ver em quadro. É só organização de tela, não permissão
alter table public.preferences add column kanban_areas text[] not null default '{}';
create function public.forget_kanban_area() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.preferences set kanban_areas = array_remove(kanban_areas, old.id) where old.id = any (kanban_areas);
  return old;
end $$;
create trigger kanban after delete on public.areas for each row execute function public.forget_kanban_area();
revoke execute on function public.clear_doing(), public.forget_kanban_area() from public, anon, authenticated;
