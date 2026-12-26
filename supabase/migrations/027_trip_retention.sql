-- O resumo de cada trajeto passa a durar 15 dias (eram 30). O resto da função é igual ao da 018, e as permissões continuam
create or replace function public.tidy_trips() returns void language plpgsql security definer set search_path = '' as $$
declare t public.trips;
begin
  for t in select * from public.trips where status = 'active' and last_at < now() - interval '6 hours' for update loop
    perform public.close_trip(t.id, 'lost');
  end loop;
  for t in update public.trips set nudged_at = now() where status = 'active' and last_at < now() - interval '4 minutes'
    and (nudged_at is null or (nudged_at < last_at and nudged_at < now() - interval '15 minutes')) returning * loop
    perform public.notify(array[t.owner_id], 'Seu trajeto está sem sinal', 'Quando estiver parado, toque para continuar ou confirmar a chegada em ' || t.dest_name || '.', '/localizacao?trajeto=' || t.id);
  end loop;
  delete from public.trips where status <> 'active' and ended_at < now() - interval '15 days';
end $$;
