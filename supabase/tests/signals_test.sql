-- Semáforos (039). Roda depois de clock_test.sql: Ana (c) e Leo (d) são uma dupla; Bia (e) está sozinha
\set c '00000000-0000-0000-0000-0000000000ac'
\set d '00000000-0000-0000-0000-0000000000ad'
\set e '00000000-0000-0000-0000-0000000000ae'
reset role; reset test.client; reset test.aal; set role authenticated; set test.uid = :'c';
insert into signal_stops (signal_id, heading, gap, stopped_at, left_at) values (10, 90, 15, now() - interval '40 seconds', now()), (10, 90, 5, now() - interval '20 seconds', now()), (11, 0, 0, now() - interval '9 seconds', now());
select ok((select signal_summary()::jsonb = '{"stops": 3, "signals": 2}'), 'a parada fica anotada e entra no resumo');
select pg_temp.recusa(format('insert into signal_stops (signal_id, heading, gap, stopped_at, left_at, owner_id) values (1, 0, 0, now() - interval %L, now(), %L)', '9 seconds', :'d'), 'ninguém anota em nome do outro', 'permission denied');
select pg_temp.recusa($$insert into signal_stops (signal_id, heading, gap, stopped_at, left_at) values (1, 0, 0, now(), now())$$, 'parada sem espera não entra', 'espera');
select pg_temp.recusa($$insert into signal_stops (signal_id, heading, gap, stopped_at, left_at) values (1, 0, 0, now() - interval '3 days', now() - interval '3 days' + interval '9 seconds')$$, 'nem de outro dia', 'agora');
select pg_temp.recusa($$update signal_stops set gap = 1$$, 'parada anotada não muda', 'permission denied');
set test.uid = :'d'; select ok((select count(*) from signal_stops) = 0 and signal_summary()->>'stops' = '0', 'a outra pessoa da dupla não vê');
select signal_forget(); delete from signal_stops;
set test.uid = :'e'; select ok((select count(*) from signal_stops) = 0, 'nem quem é de outro espaço'); select signal_forget();
set test.uid = :'c'; select ok((select count(*) from signal_stops) = 3, 'e ninguém apaga as do outro');
set test.client = 'conv'; select ok((select count(*) from signal_stops) = 0, 'assistente não vê');
select pg_temp.recusa($$insert into signal_stops (signal_id, heading, gap, stopped_at, left_at) values (1, 0, 0, now() - interval '9 seconds', now())$$, 'nem anota', 'row-level security'); reset test.client;
reset role; update profiles set guest_of = :'c' where id = :'e'; set role authenticated; set test.uid = :'e';
select pg_temp.recusa($$insert into signal_stops (signal_id, heading, gap, stopped_at, left_at) values (1, 0, 0, now() - interval '9 seconds', now())$$, 'convidado não anota', 'row-level security');
reset role; update profiles set guest_of = null where id = :'e'; set role authenticated; set test.uid = :'c';
select signal_forget(); select ok((select count(*) from signal_stops) = 0, 'quem anotou apaga tudo');
reset role; set role anon; select pg_temp.recusa($$select * from signal_stops$$, 'visitante não vê', 'permission denied'); select pg_temp.recusa($$select signal_summary()$$, 'nem o resumo', 'permission denied'); reset role;
