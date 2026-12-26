-- Relógio (037). Roda depois de spaces_test.sql: Ana (c) e Leo (d) são uma dupla; Bia (e) está sozinha
\set c '00000000-0000-0000-0000-0000000000ac'
\set d '00000000-0000-0000-0000-0000000000ad'
\set e '00000000-0000-0000-0000-0000000000ae'
reset role; reset test.client; reset test.aal; delete from notifications;
set role authenticated; set test.uid = :'c';
insert into alarms (label, at) values ('so meu', '07:00');
insert into alarms (label, at, days, for_me, other_id) values ('so dele', '08:00', '{0,1,2,3,4,5,6}', false, :'d');
insert into alarms (label, at, days, other_id) values ('dos dois', '09:00', '{1}', :'d');
select ok((select bool_and(next_at > now() and (next_at at time zone 'America/Sao_Paulo')::time = at) and max(next_at) filter (where label <> 'dos dois') <= now() + interval '1 day' from alarms), 'alarme guarda o próximo toque, no horário de Brasília');
select ok((select extract(dow from next_at at time zone 'America/Sao_Paulo') = 1 from alarms where label = 'dos dois'), 'e só no dia escolhido');
select pg_temp.recusa(format('insert into alarms (label, at, other_id) values (%L, %L, %L)', 'x', '07:00', :'e'), 'ninguém cria alarme para quem é de outro espaço', 'divide o espaço');
select pg_temp.recusa(format('insert into timers (seconds, other_id) values (60, %L)', :'e'), 'nem temporizador', 'divide o espaço');
select pg_temp.recusa($$insert into alarms (at, for_me) values ('07:00', false)$$, 'alarme precisa tocar para alguém', 'para_alguem');
select pg_temp.recusa(format('insert into alarms (at, owner_id) values (%L, %L)', '07:00', :'d'), 'ninguém cria em nome do outro', 'permission denied');
select pg_temp.recusa($$insert into alarms (at, days) values ('07:00', '{7}')$$, 'dia inválido não entra', 'check');
select pg_temp.recusa($$insert into rings (user_id) values (auth.uid())$$, 'toque é só do sistema', 'permission denied');
select pg_temp.recusa($$select ring_clock()$$, 'o relógio do sistema é só dele', 'permission denied');
select pg_temp.recusa($$select ring_due(null)$$, 'e fazer tocar o de todos também', 'permission denied');
select pg_temp.recusa($$select * from claim_rings()$$, 'nem ver o que toca para todos', 'permission denied');
set test.uid = :'d';
select ok((select string_agg(label, ',' order by label) from alarms) = 'dos dois,so dele', 'a outra pessoa vê só o que toca para ela');
select ok((select count(*) from notifications where title = 'Alarme novo') = 2, 'e é avisada de cada um');
update alarms set label = 'hack'; delete from alarms;
set test.uid = :'e'; select ok((select count(*) from alarms) = 0, 'quem é de outro espaço não vê alarme');
select pg_temp.recusa(format('select alarm_mute(%L, true)', gen_random_uuid()), 'nem desliga o que não é dela', 'não existe');
reset role; select ok((select count(*) from alarms where label <> 'hack') = 3, 'ninguém muda nem apaga o de quem criou');

-- Chegou a hora
update alarms set next_at = now() - interval '5 seconds';
set role authenticated; set test.uid = :'e'; select ok((select count(*) from clock_tick()) = 0, 'o toque dos outros não chega a quem é de fora');
reset role; select ok((select count(*) from rings) = 0, 'nem ela faz tocar o dos outros');
set role authenticated; set test.uid = :'c'; select ok((select string_agg(label, ',' order by label) from clock_tick()) = 'dos dois,so meu', 'toca para quem criou só o que é dele');
select ok((select not active and next_at is null from alarms where label = 'so meu') and (select active and next_at > now() from alarms where label = 'dos dois'), 'uma vez desliga; repetido marca o próximo');
set test.uid = :'d'; select ok((select string_agg(label, ',' order by label) from clock_tick()) = 'dos dois,so dele' and (select bool_and(by_id = :'c') from rings), 'e para a outra pessoa, o que é dela, com quem criou');
select ring_answer(id, false) from rings where label = 'so dele'; select ring_answer(id, true) from rings where label = 'dos dois';
select ok((select stopped_at is not null from rings where label = 'so dele') and (select stopped_at is null and ring_at between now() + interval '4 minutes' and now() + interval '6 minutes' from rings where label = 'dos dois'), 'parar encerra e adiar espera os minutos');
create temp table alvo as select id from rings where label = 'dos dois'; grant select on alvo to authenticated;
set test.uid = :'c'; select ring_answer(id, false) from alvo; select ok((select stopped_at is null from rings where label = 'dos dois'), 'parar o meu não para o do outro');
reset role; select ok((select stopped_at is null from rings where id = (select id from alvo)), 'nem dá para parar o toque da outra pessoa');
set role service_role; select ok((select count(*) from claim_rings()) = 2, 'o envio pega o que está tocando, não o adiado'); select ok((select count(*) from claim_rings()) = 0, 'e espera antes de repetir'); reset role;
update rings set pushed_at = now() - interval '20 seconds'; select ok((select count(*) from claim_rings()) = 2, 'repete enquanto ninguém atende');
update rings set ring_at = now() - interval '11 minutes' where stopped_at is null; select ring_clock(); select ok((select count(*) from rings where stopped_at is null) = 0, 'sem resposta, para sozinho');
update alarms set next_at = now() - interval '1 hour' where label = 'so dele'; delete from rings; select ring_clock(); select ok((select count(*) from rings) = 0 and (select next_at > now() from alarms where label = 'so dele'), 'muito atrasado não toca, só remarca');

-- Desligar só para si
set role authenticated; set test.uid = :'d'; select alarm_mute(id, true) from alarms where label = 'dos dois';
reset role; update alarms set next_at = now() where label = 'dos dois'; select ring_clock(); select ok((select array_agg(user_id) from rings) = array[:'c'::uuid], 'quem desligou não ouve, e quem criou continua ouvindo'); delete from rings;

-- Temporizador
set role authenticated; set test.uid = :'c'; insert into timers (label, seconds, other_id) values ('macarrão', 480, :'d'), ('meu', 60, null);
set test.uid = :'d'; select ok((select count(*) from timers) = 1, 'temporizador só de um o outro não vê');
select ok((select ends_at between now() + interval '470 seconds' and now() + interval '490 seconds' from timer_do((select id from timers), 'start')), 'os dois podem começar o que é dos dois');
select ok((select left_s between 479 and 481 and ends_at is null from timer_do((select id from timers), 'pause')), 'pausar guarda o que falta');
select ok((select left_s between 539 and 541 from timer_do((select id from timers), 'more')), 'e dá para somar um minuto');
select ok((select left_s is null and ends_at is null from timer_do((select id from timers), 'reset')), 'ou voltar ao começo');
select timer_do((select id from timers), 'start');
set test.uid = :'e'; select ok((select count(*) from timers) = 0, 'de fora ninguém vê temporizador');
reset role; select set_config('test.t', (select id::text from timers where label = 'macarrão'), false); set role authenticated;
select pg_temp.recusa(format('select timer_do(%L, %L)', current_setting('test.t'), 'pause'), 'nem mexe nele', 'não existe');
reset role; update timers set ends_at = now() where label = 'macarrão'; select ring_clock(); select ok((select count(*) from rings where kind = 'timer') = 2 and (select ends_at is null from timers where label = 'macarrão'), 'ao acabar, toca para os dois e volta ao começo');

-- Licença, convidado e assistente
update licenses set active = false where user_id = :'d'; set role authenticated; set test.uid = :'d';
select pg_temp.recusa($$insert into alarms (at) values ('07:00')$$, 'sem licença não cria alarme', 'licença');
select ok((select count(*) from clock_tick()) = 1, 'mas ouve o que criaram para ela'); select ring_answer(id, false) from rings; select ok((select bool_and(stopped_at is not null) from rings), 'e consegue parar');
reset role; update licenses set active = true where user_id = :'d'; set role authenticated;
set test.uid = :'c'; set test.client = 'conv'; select ok((select count(*) from alarms) + (select count(*) from timers) + (select count(*) from rings) = 0, 'assistente não vê o relógio');
select pg_temp.recusa($$select * from clock_tick()$$, 'nem faz tocar', 'Sem acesso'); reset test.client;
reset role; select set_config('test.uid', (select id::text from profiles where guest_of is not null limit 1), false); set role authenticated;
select ok((select count(*) from alarms) + (select count(*) from timers) = 0, 'convidado também não'); select pg_temp.recusa($$insert into alarms (at) values ('07:00')$$, 'nem cria', 'row-level security');

-- Separar
set test.uid = :'c'; select leave_pair();
select ok((select string_agg(label, ',' order by label) from alarms) = 'dos dois,so meu' and (select count(*) from alarms where other_id is not null) = 0, 'ao separar, o alarme dos dois fica só de quem criou');
set test.uid = :'d'; select ok((select count(*) from alarms) + (select count(*) from timers) = 0, 'e a outra pessoa não ouve mais nada'); reset role;
