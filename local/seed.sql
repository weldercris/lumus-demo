-- Dados de exemplo do ambiente local (roda uma vez, junto com a migração 001)
\set a '00000000-0000-4000-8000-00000000000a'
\set b '00000000-0000-4000-8000-00000000000b'
insert into public.profiles (id, name) values (:'a', 'Leo'), (:'b', 'Ana');

insert into public.chores (owner_id, visibility, title, due_date, recurrence) values
  (:'a', 'couple', 'Lavar a louça', current_date, 'daily'), (:'b', 'couple', 'Trocar roupa de cama', current_date + 3, 'weekly');
insert into public.shopping_items (owner_id, visibility, title, quantity) values (:'a', 'couple', 'Café', null), (:'b', 'couple', 'Ovos', '1 dúzia');
insert into public.goals (owner_id, visibility, title, area, progress) values (:'a', 'couple', 'Reserva de emergência', 'casal', 40);
insert into public.tasks (owner_id, visibility, title, due_date) values
  (:'a', 'private', 'Revisar meta do PDI (só o Leo vê)', current_date), (:'b', 'shared', 'Tarefa que a Ana liberou para ver', current_date + 1);
insert into public.important_dates (owner_id, visibility, title, date, yearly) values (:'a', 'couple', 'Jantar do casal', current_date + 7, false);
insert into public.books (owner_id, visibility, title, status, current_page, total_pages) values (:'a', 'couple', 'Livro de exemplo', 'lendo', 40, 200);
insert into public.bills (title, amount, due_date, recurrence, linked_to) values ('Internet', 100, current_date + 1, 'monthly', array[:'a', :'b']::uuid[]);
insert into public.transactions (title, amount, kind, linked_to) values
  ('Entrada de exemplo', 1000, 'income', array[:'a', :'b']::uuid[]), ('Mercado', 250, 'expense', array[:'a']::uuid[]);
