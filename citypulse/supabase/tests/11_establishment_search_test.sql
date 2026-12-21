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
  -- Variedad: como mucho 1 por necesidad
  r := public.digital_prospects(array['torrox'], 100, 1);
  if (select count(*) from jsonb_array_elements(r->'items') x where x->'need'->>'code' = 'citas') <> 1 then raise exception 'FALLO 20g: tope por necesidad'; end if;
  -- Reparto entre municipios: 20 → máx. 10 por municipio
  r := public.digital_prospects(null, 20, 3);
  if exists (select 1 from jsonb_array_elements(r->'items') x group by x->>'city' having count(*) > 10) then raise exception 'FALLO 20g: reparto'; end if;
  begin perform public.digital_prospects(array['Nerja!']); raise exception 'FALLO 20g: municipio';
  exception when invalid_parameter_value then null; end;
  raise notice 'OK 20g: prospectos deterministas, explicados, sin cadenas ni servicios públicos, con variedad y reparto';
end $$;
reset role;
