-- El número de paciente sigue el orden de registro: AV-0001, AV-0002… A petición de la clínica sustituye
-- al número aleatorio. Deja ver cuántas altas ha habido, y sigue sin servir como credencial.
create table privado.contador_pacientes (unico boolean primary key default true check (unico), ultimo integer not null check (ultimo >= 0));
alter table privado.contador_pacientes enable row level security;
revoke all on privado.contador_pacientes from public, anon, authenticated;

alter table public.pacientes drop constraint pacientes_numero_check;
alter table public.pacientes disable trigger proteger_paciente;
with orden as (select id, row_number() over (order by creado_en, numero) n from public.pacientes)
update public.pacientes p set numero = 'AV-' || lpad(o.n::text, greatest(4, length(o.n::text)), '0') from orden o where o.id = p.id;
alter table public.pacientes enable trigger proteger_paciente;
alter table public.pacientes add constraint pacientes_numero_check check (numero ~ '^AV-[0-9]{4,9}$');
insert into privado.contador_pacientes (ultimo) select count(*) from public.pacientes;

-- El contador avanza en la misma transacción que el alta: dos altas a la vez no repiten número
-- y un alta fallida no deja hueco. El número de una ficha borrada no se reutiliza.
create or replace function privado.nuevo_numero() returns text language plpgsql volatile set search_path = '' as $$
declare n text;
begin
  update privado.contador_pacientes set ultimo = ultimo + 1 returning ultimo::text into strict n;
  return 'AV-' || lpad(n, greatest(4, length(n)), '0');
end $$;
