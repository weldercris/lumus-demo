-- Endereço de cada lugar, para achar o ponto pelo CEP. Quem vê e edita segue as regras de places (018)
alter table public.places
  add column cep text check (cep ~ '^\d{8}$'),
  add column street text check (length(street) between 1 and 150),
  add column number text check (length(number) between 1 and 20),
  add column city text check (length(city) between 1 and 100); -- Cidade/UF
grant insert (cep, street, number, city), update (cep, street, number, city) on public.places to authenticated;
