\set ON_ERROR_STOP on
-- Búsqueda de negocios (JARVIS «negocios sin web»): estados de web, filtros, permisos.

insert into public.establishments (id, city_id, name, sector, location, source_id, original_id, retrieved_at, raw_attributes) values
  ('cccccccc-0000-4000-8000-000000000001', 'nerja', 'ZZWeb Bar Con Web', 'food_drink', st_setsrid(st_makepoint(-3.8770, 36.7460), 4326),
   'osm.geofabrik', 'node/9001', now(), '{"name":"ZZWeb Bar Con Web","amenity":"bar","website":"https://ejemplo.test","addr:street":"Calle Pintada","addr:postcode":"29780"}'),
  ('cccccccc-0000-4000-8000-000000000002', 'nerja', 'ZZWeb Peluquería Sin Web', 'personal_services', st_setsrid(st_makepoint(-3.8775, 36.7462), 4326),
   'osm.geofabrik', 'node/9002', now(), '{"name":"ZZWeb Peluquería Sin Web","shop":"hairdresser","addr:street":"Calle Pintada","opening_hours":"Mo-Fr 09:00-14:00"}'),
  ('cccccccc-0000-4000-8000-000000000003', 'nerja', 'ZZWeb Cadena Sin Web', 'retail_food', st_setsrid(st_makepoint(-3.8900, 36.7500), 4326),
   'osm.geofabrik', 'node/9003', now(), '{"name":"ZZWeb Cadena Sin Web","shop":"supermarket","brand":"Cadena"}'),
  ('cccccccc-0000-4000-8000-000000000004', 'nerja', 'ZZWeb Apartamentos', 'accommodation', st_setsrid(st_makepoint(-3.8600, 36.7550), 4326),
   'junta.rta', 'rta/9004', now(), '{"name":"ZZWeb Apartamentos","category":"apartamento"}'),
  ('cccccccc-0000-4000-8000-000000000005', 'nerja', 'ZZWeb Web Rara', 'retail_other', st_setsrid(st_makepoint(-3.8601, 36.7551), 4326),
   'osm.geofabrik', 'node/9005', now(), '{"name":"ZZWeb Web Rara","shop":"gift","contact:website":"javascript:alert(1)"}');

set role anon;
do $$
declare r jsonb; i jsonb;
begin
  -- a) Estados de web y recuentos
  r := public.establishments_search('nerja', p_query => 'ZZWeb');
  if (r->>'total')::int <> 5 then raise exception 'FALLO 20a: total %', r->'total'; end if;
  if (r->'webCounts'->>'listed')::int <> 2 or (r->'webCounts'->>'not_listed')::int <> 2 or (r->'webCounts'->>'not_tracked')::int <> 1 then
    raise exception 'FALLO 20a: recuentos %', r->'webCounts';
  end if;
  select x into i from jsonb_array_elements(r->'items') x where x->>'name' = 'ZZWeb Bar Con Web';
  if i->'web'->>'status' <> 'listed' or i->'web'->>'nature' <> 'fact' or i->'web'->>'url' <> 'https://ejemplo.test' then raise exception 'FALLO 20a: web listada %', i; end if;
  select x into i from jsonb_array_elements(r->'items') x where x->>'name' = 'ZZWeb Web Rara';
  if i->'web' ? 'url' then raise exception 'FALLO 20a: URL no http(s) expuesta %', i; end if;
  select x into i from jsonb_array_elements(r->'items') x where x->>'name' = 'ZZWeb Apartamentos';
  if i->'web'->>'status' <> 'not_tracked' or i->'web'->>'nature' <> 'unknown' then raise exception 'FALLO 20a: RTA %', i; end if;
  if r::text ~* '(phone|email|telefono|teléfono)"' then raise exception 'FALLO 20a: datos de contacto en la respuesta'; end if;
  raise notice 'OK 20a: listed/not_listed/not_tracked, URL sólo http(s), sin contacto';

  -- b) «Sin web registrada» excluyendo cadenas
  r := public.establishments_search('nerja', p_query => 'ZZWeb', p_web => 'not_listed', p_chains => 'exclude');
  if (r->>'total')::int <> 1 or r->'items'->0->>'name' <> 'ZZWeb Peluquería Sin Web' then raise exception 'FALLO 20b: %', r; end if;
  if (r->'items'->0->>'hasOpeningHours')::boolean is not true or r->'items'->0->'address'->>'street' <> 'Calle Pintada' then raise exception 'FALLO 20b: ficha %', r->'items'->0; end if;
  raise notice 'OK 20b: filtro web=not_listed y chains=exclude';

  -- c) Calle, código postal, sector, radio y paginación
  if (public.establishments_search('nerja', p_query => 'ZZWeb', p_street => 'pintada')->>'total')::int <> 2 then raise exception 'FALLO 20c: calle'; end if;
  if (public.establishments_search('nerja', p_query => 'ZZWeb', p_postcode => '29780')->>'total')::int <> 1 then raise exception 'FALLO 20c: cp'; end if;
  if (public.establishments_search('nerja', p_query => 'ZZWeb', p_sector => 'accommodation')->>'total')::int <> 1 then raise exception 'FALLO 20c: sector'; end if;
  if (public.establishments_search('nerja', p_query => 'ZZWeb', p_lat => 36.7461, p_lon => -3.8772, p_radius_m => 100)->>'total')::int <> 2 then raise exception 'FALLO 20c: radio'; end if;
  r := public.establishments_search('nerja', p_query => 'ZZWeb', p_limit => 2, p_offset => 2);
  if jsonb_array_length(r->'items') <> 2 or (r->>'total')::int <> 5 then raise exception 'FALLO 20c: paginación %', r; end if;
  if (public.establishments_search('nerja', p_query => '%')->>'total')::int <> 0 then raise exception 'FALLO 20c: comodín sin escapar'; end if;
  raise notice 'OK 20c: calle, código postal, sector, radio, paginación y escapado';

  -- d) Validación de parámetros
  begin perform public.establishments_search('nerja; drop', p_query => 'x'); raise exception 'FALLO 20d: city';
  exception when invalid_parameter_value then null; end;
  begin perform public.establishments_search('nerja', p_web => 'none'); raise exception 'FALLO 20d: web';
  exception when invalid_parameter_value then null; end;
  begin perform public.establishments_search('nerja', p_lat => 36.7); raise exception 'FALLO 20d: lat sin lon';
  exception when invalid_parameter_value then null; end;
  begin perform public.establishments_search('nerja', p_lat => 36.7, p_lon => -3.8, p_radius_m => 100000); raise exception 'FALLO 20d: radio';
  exception when invalid_parameter_value then null; end;
  if (public.establishments_search('nerja', p_limit => 100000)->>'limit')::int <> 500 then raise exception 'FALLO 20d: límite'; end if;
  raise notice 'OK 20d: parámetros validados, límite máximo 500';

  -- e) Zonas: lista vacía sin zonas cargadas
  if jsonb_typeof(public.zones_list('nerja')) <> 'array' then raise exception 'FALLO 20e: zonas'; end if;
  raise notice 'OK 20e: lista de zonas';
end $$;
reset role;

-- f) El nuevo permiso de API places:read se acepta; uno inventado no
set role service_role;
do $$
declare c jsonb;
begin
  c := public.api_client_create('JARVIS lugares', array['places:read']);
  if (select scopes from public.integration_clients where id = (c->>'id')::uuid) <> array['places:read'] then raise exception 'FALLO 20f'; end if;
  begin
    perform public.api_client_create('x', array['places:write']);
    raise exception 'FALLO 20f: scope inexistente aceptado';
  exception when check_violation then null;
  end;
  raise notice 'OK 20f: permiso places:read';
end $$;
reset role;

-- g) Prospectos digitales (digital-v1)
insert into public.establishments (id, city_id, name, sector, location, source_id, original_id, retrieved_at, raw_attributes) values
  ('dddddddd-0000-4000-8000-000000000001', 'torrox', 'ZZPro Peluquería A', 'personal_services', st_setsrid(st_makepoint(-3.95, 36.75), 4326),
   'osm.geofabrik', 'node/9101', now(), '{"name":"ZZPro Peluquería A","shop":"hairdresser","opening_hours":"Mo-Sa 10:00-20:00","check_date":"2025-05-01","addr:street":"Calle Real"}'),
  ('dddddddd-0000-4000-8000-000000000002', 'torrox', 'ZZPro Peluquería B', 'personal_services', st_setsrid(st_makepoint(-3.95, 36.75), 4326),
   'osm.geofabrik', 'node/9102', now(), '{"name":"ZZPro Peluquería B","shop":"hairdresser"}'),
  ('dddddddd-0000-4000-8000-000000000003', 'torrox', 'ZZPro Restaurante Con Web', 'food_drink', st_setsrid(st_makepoint(-3.95, 36.75), 4326),
   'osm.geofabrik', 'node/9103', now(), '{"name":"ZZPro Restaurante Con Web","amenity":"restaurant","website":"https://r.test"}'),
  ('dddddddd-0000-4000-8000-000000000004', 'torrox', 'ZZPro Cadena', 'food_drink', st_setsrid(st_makepoint(-3.95, 36.75), 4326),
   'osm.geofabrik', 'node/9104', now(), '{"name":"ZZPro Cadena","amenity":"fast_food","brand":"X"}'),
  ('dddddddd-0000-4000-8000-000000000005', 'torrox', 'ZZPro Policía', 'public_services', st_setsrid(st_makepoint(-3.95, 36.75), 4326),
   'osm.geofabrik', 'node/9105', now(), '{"name":"ZZPro Policía","amenity":"police"}');

set role anon;
do $$
declare r jsonb; a jsonb; b jsonb;
begin
  r := public.digital_prospects(array['torrox'], 100, 100);
  select x into a from jsonb_array_elements(r->'items') x where x->>'name' = 'ZZPro Peluquería A';
  select x into b from jsonb_array_elements(r->'items') x where x->>'name' = 'ZZPro Peluquería B';
  if (a->>'score')::int <> 95 or (b->>'score')::int <> 70 then raise exception 'FALLO 20g: puntuaciones % %', a->'score', b->'score'; end if;
  if jsonb_array_length(a->'scoreBreakdown') <> 5 or jsonb_array_length(b->'scoreBreakdown') <> 2 then raise exception 'FALLO 20g: desglose %', b->'scoreBreakdown'; end if;
  if a->'need'->>'nature' <> 'hypothesis' or a->'need'->>'code' <> 'citas' then raise exception 'FALLO 20g: necesidad %', a->'need'; end if;
  if exists (select 1 from jsonb_array_elements(r->'items') x where x->>'name' in ('ZZPro Cadena', 'ZZPro Policía')) then
    raise exception 'FALLO 20g: cadenas o servicios públicos incluidos';
  end if;
  select x into a from jsonb_array_elements(r->'items') x where x->>'name' = 'ZZPro Restaurante Con Web';
  if (a->>'score')::int <> 30 or a->'need'->>'label' !~ 'ya tiene web' then raise exception 'FALLO 20g: con web %', a; end if;
  -- Variedad: con bloques de 1 por necesidad, los dos primeros de Torrox son de necesidades distintas
  r := public.digital_prospects(array['torrox'], 2, 1);
  if r->'items'->0->'need'->>'code' = r->'items'->1->'need'->>'code' then raise exception 'FALLO 20g: variedad %', r->'items'; end if;
  -- Reparto entre municipios: se alternan
  r := public.digital_prospects(null, 2, 3);
  if r->'items'->0->>'city' = r->'items'->1->>'city' then raise exception 'FALLO 20g: reparto %', r->'items'; end if;
  begin perform public.digital_prospects(array['Nerja!']); raise exception 'FALLO 20g: municipio';
  exception when invalid_parameter_value then null; end;
  raise notice 'OK 20g: prospectos deterministas, explicados, sin cadenas ni servicios públicos, con variedad y reparto';
end $$;
reset role;

-- h) Paginación, filtros y seguimiento (digital-v2)
set role anon;
do $$
declare r jsonb; p1 jsonb; p2 jsonb; tot int; v_id uuid := 'dddddddd-0000-4000-8000-000000000002';
begin
  tot := (public.digital_prospects(array['torrox'], 100)->>'candidates')::int;
  p1 := public.digital_prospects(array['torrox'], 2, 3, 0);
  p2 := public.digital_prospects(array['torrox'], 2, 3, 2);
  if (p1->>'nextOffset')::int <> 2 or exists (select 1 from jsonb_array_elements(p1->'items') a, jsonb_array_elements(p2->'items') b where a->>'ref' = b->>'ref') then
    raise exception 'FALLO 20h: páginas solapadas % %', p1, p2;
  end if;
  if (p2->'items'->0->>'position')::int <> 3 then raise exception 'FALLO 20h: posición'; end if;
  r := public.digital_prospects(array['torrox'], 100, 3, 0, array['citas']);
  if exists (select 1 from jsonb_array_elements(r->'items') x where x->'need'->>'code' <> 'citas') or jsonb_array_length(r->'items') < 2 then raise exception 'FALLO 20h: filtro necesidad'; end if;
  r := public.digital_prospects(array['torrox'], 100, 3, 0, null, 'food_drink');
  if exists (select 1 from jsonb_array_elements(r->'items') x where x->>'sector' <> 'food_drink') then raise exception 'FALLO 20h: filtro sector'; end if;
  begin perform public.digital_prospects(array['torrox'], 10, 3, 0, array['inventada']); raise exception 'FALLO 20h: necesidad inventada';
  exception when invalid_parameter_value then null; end;

  -- Marcar desde la app: sale de la lista, queda historial, se puede ver con include_marked y deshacer
  r := public.prospect_set_status(v_id, 'contacted');
  if r->>'status' <> 'contacted' or r->>'setBy' <> 'app' then raise exception 'FALLO 20h: marca %', r; end if;
  if (public.digital_prospects(array['torrox'], 100)->>'candidates')::int <> tot - 1 then raise exception 'FALLO 20h: no se excluye'; end if;
  r := public.digital_prospects(array['torrox'], 100, 3, 0, null, null, true);
  if (select x->'tracking'->>'status' from jsonb_array_elements(r->'items') x where x->>'ref' = 'est:' || v_id) <> 'contacted' then raise exception 'FALLO 20h: include_marked'; end if;
  perform public.prospect_set_status(v_id, 'client');
  perform public.prospect_set_status(v_id, 'none');
  if (public.digital_prospects(array['torrox'], 100)->>'candidates')::int <> tot then raise exception 'FALLO 20h: deshacer'; end if;
  if (select array_agg(status order by e.id) from public.prospect_status_events e where establishment_id = v_id) <> array['contacted', 'client', 'none'] then
    raise exception 'FALLO 20h: historial';
  end if;
  begin perform public.prospect_set_status(v_id, 'vendido'); raise exception 'FALLO 20h: estado inventado';
  exception when invalid_parameter_value then null; end;

  -- El visitante no firma como API, no escribe directamente ni borra historial
  begin perform public.prospect_set_status_api(v_id, 'contacted', gen_random_uuid()); raise exception 'FALLO 20h: visitante como API';
  exception when insufficient_privilege then null; end;
  begin perform citypulse.prospect_set(v_id, 'contacted', 'api:JARVIS'); raise exception 'FALLO 20h: llamada interna';
  exception when insufficient_privilege then null; end;
  begin insert into public.prospect_status values (v_id, 'client', 'app', now()); raise exception 'FALLO 20h: insert directo';
  exception when insufficient_privilege then null; end;
  begin delete from public.prospect_status_events; raise exception 'FALLO 20h: borrado de historial';
  exception when insufficient_privilege then null; end;
  raise notice 'OK 20h: paginación estable, filtros, marcar/deshacer con historial; el visitante no firma como API';
end $$;
reset role;

set role service_role;
do $$
declare r jsonb; c jsonb;
begin
  c := public.api_client_create('JARVIS escritura', array['places:read', 'prospects:write']);
  r := public.prospect_set_status_api('dddddddd-0000-4000-8000-000000000001', 'discarded', (c->>'id')::uuid);
  if r->>'setBy' <> 'api:JARVIS escritura' then raise exception 'FALLO 20i: %', r; end if;
  perform public.prospect_set_status_api('dddddddd-0000-4000-8000-000000000001', 'none', (c->>'id')::uuid);
  if (select count(*) from public.prospect_status_events where set_by = 'api:JARVIS escritura') <> 2 then raise exception 'FALLO 20i: historial API'; end if;
  perform public.api_client_revoke((c->>'id')::uuid);
  begin perform public.prospect_set_status_api('dddddddd-0000-4000-8000-000000000001', 'client', (c->>'id')::uuid); raise exception 'FALLO 20i: clave revocada';
  exception when insufficient_privilege then null; end;
  raise notice 'OK 20i: la API marca con el nombre de la clave; permiso prospects:write';
end $$;
reset role;

do $$ begin
  begin
    update public.prospect_status_events set status = 'none';
    raise exception 'FALLO 20j: historial modificable';
  exception when sqlstate 'P0001' then null;
  end;
  if not ('prospect_status_events' = any (citypulse.backup_tables())) then raise exception 'FALLO 20j: copia'; end if;
  raise notice 'OK 20j: historial inmutable e incluido en la copia';
end $$;
