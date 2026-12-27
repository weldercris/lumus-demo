-- Carteira e categorias (040). Roda depois de signals_test.sql. Ana (c) e Leo (d) voltam a ser uma dupla; Bia (e) está sozinha
\set c '00000000-0000-0000-0000-0000000000ac'
\set d '00000000-0000-0000-0000-0000000000ad'
\set e '00000000-0000-0000-0000-0000000000ae'
\set w1 '00000000-0000-0000-0000-00000000c001'
\set w2 '00000000-0000-0000-0000-00000000c002'
\set k '00000000-0000-0000-0000-00000000c0ca'
\set v1 '00000000-0000-0000-0000-00000000c0d1'
\set v2 '00000000-0000-0000-0000-00000000c0d2'
\set v3 '00000000-0000-0000-0000-00000000c0d3'
reset role; reset test.client; reset test.aal; delete from wallets; update profiles set space_id = (select space_id from profiles where id = :'c') where id = :'d'; set role authenticated; set test.uid = :'c';
insert into wallets (id, title, bank, opening) values (:'w1', 'Conta A', 'Banco', 100), (:'w2', 'Conta B', null, -20.50);
select ok(wallet_balance(:'w1') = 100 and wallet_balance(:'w2') = -20.50, 'a conta começa com o saldo informado, também negativo');
insert into wallet_moves (to_id, title, amount) values (:'w1', 'entrada', 50.10);
insert into wallet_moves (from_id, title, amount) values (:'w1', 'saída', 30);
insert into wallet_moves (from_id, to_id, title, amount) values (:'w1', :'w2', 'Transferência', 20.50);
select ok(wallet_balance(:'w1') = 99.60 and wallet_balance(:'w2') = 0, 'entrada, saída e transferência mexem no saldo');
set test.uid = :'d'; select ok((select count(*) from wallets) = 2 and wallet_balance(:'w1') = 99.60, 'a outra pessoa da dupla vê o mesmo saldo');
select wallet_adjust(:'w1', 80, current_date); select wallet_adjust(:'w1', 80, current_date);
select ok(wallet_balance(:'w1') = 80 and (select count(*) from wallet_moves where title = 'Ajuste de saldo' and amount = 19.60 and from_id = :'w1') = 1, 'acertar o saldo lança só a diferença, uma vez');
select wallet_adjust(:'w1', -5, current_date); select ok(wallet_balance(:'w1') = -5, 'e aceita saldo negativo'); select wallet_adjust(:'w1', 80, current_date);
select ok(jsonb_array_length(wallet_statement(:'w2', 10)) = 1 and jsonb_array_length(wallet_statement(null, 2)) = 2 and wallet_statement(:'w2', 1)->0->>'amount' = '20.50', 'extrato de uma conta e de todas, com limite');
select pg_temp.recusa(format('update wallets set opening = 999 where id = %L', :'w1'), 'o saldo inicial não se troca depois', 'permission denied');
select pg_temp.recusa(format('insert into wallet_moves (from_id, to_id, title, amount) values (%L, %L, %L, 1)', :'w1', :'w1', 'x'), 'não transfere para a mesma conta', 'check');
select pg_temp.recusa($$insert into wallet_moves (title, amount) values ('x', 1)$$, 'movimento precisa de conta', 'check');
select pg_temp.recusa(format('insert into wallet_moves (to_id, title, amount) values (%L, %L, -1)', :'w1', 'x'), 'nem valor negativo', 'check');

-- Dívidas, receitas e categorias
insert into finance_categories (id, title, color) values (:'k', 'Moradia teste', '#257de0');
insert into debts (id, title, amount, due, category_id) values (:'v1', 'aluguel', 30, '2031-01', :'k'), (:'v2', 'sem valor', null, '2031-01', null);
insert into incomes (id, title, amount, month, category_id) values (:'v3', 'salário', 500, '2031-01', :'k');
select wallet_settle('debts', :'v1', :'w1', 30, current_date);
select ok(wallet_balance(:'w1') = 50 and (select status = 'Pago' from debts where id = :'v1'), 'pagar tira da conta e marca como paga');
select pg_temp.recusa(format('select wallet_settle(%L, %L, %L, 30, current_date)', 'debts', :'v1', :'w1'), 'não paga duas vezes', 'já foi lançado');
select wallet_settle('debts', :'v2', :'w1', 12.34, current_date); select ok((select amount = 12.34 from debts where id = :'v2'), 'dívida sem valor fica com o que foi pago');
select wallet_settle('incomes', :'v3', :'w1', 500, current_date); select ok(wallet_balance(:'w1') = 537.66, 'receber entra na conta');
select ok(jsonb_array_length(finance_data()->'links') = 3 and finance_data()->'wallets' @> '[{"balance": "537.66"}]' and finance_data()->'categories' @> '[{"title": "Moradia teste", "color": "#257de0"}]', 'a leitura única traz contas, ligações e categorias');
update debts set status = 'Negociando' where id = :'v2'; select ok(wallet_balance(:'w1') = 550, 'desmarcar devolve o dinheiro');
select set_config('test.imp', finance_import(finance_version(), 'x', format('[{"id":"%s","title":"aluguel","amount":"31","due":"2031-01","status":"Pago"}]', :'v1')::jsonb, '[]')::text, false);
select ok((select category_id = :'k' from debts where id = :'v1'), 'importar não tira a categoria');
begin; select finance_undo_import(current_setting('test.imp')::uuid); commit;
select ok((select debt_id = :'v1' from wallet_moves where title = 'aluguel') and (select category_id = :'k' and amount = 30 from debts where id = :'v1'), 'desfazer a importação não solta o pagamento nem a categoria');
delete from debts where id = :'v1'; select ok(wallet_balance(:'w1') = 550 and (select debt_id is null from wallet_moves where title = 'aluguel'), 'apagar a dívida paga não muda o saldo');
delete from finance_categories where id = :'k'; select ok((select category_id is null from incomes where id = :'v3'), 'apagar a categoria deixa o item sem categoria');
delete from wallets where id = :'w1';
select ok(wallet_balance(:'w2') = 0 and (select count(*) from wallet_moves) = 1, 'apagar uma conta não muda o saldo da outra');
insert into attachments (table_name, record_id, path, name, size) select 'wallet_moves', id, :'d' || '/' || gen_random_uuid() || '.pdf', 'recibo.pdf', 10 from wallet_moves;
select ok((select count(*) from attachments where table_name = 'wallet_moves') = 1, 'movimento aceita comprovante');

-- Quem é de fora
insert into finance_categories (id, title) values (:'k', 'Da dupla');
set test.uid = :'e';
select ok((select count(*) from wallets) + (select count(*) from wallet_moves) = 0 and wallet_balance(:'w2') is null and wallet_statement(:'w2', 10) = '[]', 'outro espaço não vê contas nem extrato');
select pg_temp.recusa(format('insert into wallet_moves (to_id, title, amount) values (%L, %L, 1)', :'w2', 'x'), 'nem lança nelas', 'não existe mais');
select pg_temp.recusa(format('select wallet_adjust(%L, 1, current_date)', :'w2'), 'nem acerta o saldo', 'não existe mais');
select pg_temp.recusa(format('insert into debts (title, category_id) values (%L, %L)', 'x', :'k'), 'nem usa categoria alheia', 'não existe mais');
insert into wallets (title) values ('da Bia');
select pg_temp.recusa(format('select wallet_settle(%L, %L, (select id from wallets), 1, current_date)', 'debts', :'v2'), 'nem paga dívida alheia', 'não existe mais');
select pg_temp.recusa(format('insert into wallet_moves (from_id, title, amount, debt_id) select id, %L, 1, %L from wallets', 'x', :'v2'), 'nem se liga a ela', 'não existe mais');
set test.client = 'conv'; select ok((select count(*) from wallets) + (select count(*) from wallet_moves) = 0, 'assistente não vê a carteira'); reset test.client;
reset role; update profiles set guest_of = :'c' where id = :'e'; set role authenticated;
select ok((select count(*) from wallets) = 0, 'nem convidado'); select pg_temp.recusa($$insert into wallets (title) values ('x')$$, 'que também não cria', 'row-level security');
reset role; update profiles set guest_of = null where id = :'e'; update licenses set active = false where user_id = :'d'; set role authenticated; set test.uid = :'d';
select ok((select count(*) from wallets) = 1, 'com a licença suspensa, dá para consultar');
select pg_temp.recusa(format('insert into wallet_moves (to_id, title, amount) values (%L, %L, 1)', :'w2', 'x'), 'mas não lançar', 'licença');
reset role; update licenses set active = true where user_id = :'d'; set role anon;
select pg_temp.recusa($$select * from wallets$$, 'visitante não vê contas', 'permission denied'); reset role;
