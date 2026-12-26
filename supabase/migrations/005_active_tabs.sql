-- As áreas começam vazias: a tabela passa a guardar os modelos prontos que a pessoa adicionou, e não os que escondeu.
-- As linhas antigas diziam o contrário, por isso saem; nenhum registro das áreas é apagado
delete from public.hidden_tabs;
alter table public.hidden_tabs rename to active_tabs;
