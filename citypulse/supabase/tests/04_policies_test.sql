\set ON_ERROR_STOP on
-- Zona oficial creada por la ingesta (rol con bypass de RLS)
insert into public.zones (city_id, name, kind, geom, source_id)
values ('nerja', 'Zona oficial test', 'district',
        extensions.st_multi(extensions.st_makeenvelope(-3.90, 36.74, -3.89, 36.75, 4326)), 'ine.padron');

set role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', false) \g /dev/null
do $$
declare n int;
begin
  -- El admin crea, edita y borra zonas custom
  insert into public.zones (city_id, name, kind, geom)
  values ('nerja', 'Mi zona', 'custom', extensions.st_multi(extensions.st_makeenvelope(-3.88, 36.74, -3.87, 36.75, 4326)));
  update public.zones set name = 'Mi zona 2' where name = 'Mi zona';
  if not exists (select 1 from public.zones where name = 'Mi zona 2') then raise exception 'FALLO: no edita zona custom'; end if;
  -- Pero no puede tocar zonas oficiales: RLS las filtra (0 filas afectadas)
  update public.zones set name = 'Hackeada' where name = 'Zona oficial test';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FALLO: el admin edita zonas oficiales'; end if;
  delete from public.zones where name = 'Zona oficial test';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FALLO: el admin borra zonas oficiales'; end if;
  begin
    insert into public.zones (city_id, name, kind, geom)
    values ('nerja', 'Falsa oficial', 'district', extensions.st_multi(extensions.st_makeenvelope(-3.86, 36.74, -3.85, 36.75, 4326)));
    raise exception 'FALLO: el admin crea zonas no custom';
  exception when insufficient_privilege then null;
  end;
  delete from public.zones where name = 'Mi zona 2';
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'FALLO: no borra zona custom'; end if;
  -- Ajustes: insertar/actualizar sí, borrar no
  insert into public.app_settings (key, value) values ('test.key', '1'::jsonb);
  update public.app_settings set value = '2'::jsonb where key = 'test.key';
  begin
    delete from public.app_settings where key = 'test.key';
    raise exception 'FALLO: el admin borra ajustes';
  exception when insufficient_privilege then null;
  end;
  if (public.system_status()->>'schemaVersion') <> '20261224000000' then raise exception 'FALLO: versión de esquema'; end if;
  raise notice 'OK 10: políticas por acción (zonas oficiales protegidas, ajustes sin borrado)';
end $$;
reset role;
\echo 'OK: pruebas de políticas superadas'
