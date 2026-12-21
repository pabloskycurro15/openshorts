-- Datos semilla: SOLO catálogo y metadatos verificables. Ninguna cifra estadística.
insert into public.cities (id, name, ine_code, province, osm_relation_id, bbox) values
  ('nerja',  'Nerja',  '29075', 'Málaga', 345092, array[-3.9135136, 36.73756,   -3.7659671, 36.8418374]),
  ('torrox', 'Torrox', '29091', 'Málaga', 347400, array[-4.0032205, 36.7260295, -3.9104841, 36.8149398])
on conflict (id) do nothing;

-- Catálogo de fuentes. terms_reviewed = false y enabled = false hasta que el
-- administrador revise las condiciones de uso de cada una (Fase 4).
-- update_frequency = frecuencia de PUBLICACIÓN de la fuente, no de nuestra ingesta.
insert into public.sources (id, name, publisher, kind, homepage, license, attribution, update_frequency, terms_notes) values
  ('osm.overpass', 'OpenStreetMap (Overpass API)', 'OpenStreetMap contributors', 'open_geodata',
   'https://www.openstreetmap.org', 'ODbL 1.0', '© OpenStreetMap contributors', 'continuous',
   'Respetar política de uso de Overpass (cuotas, User-Agent identificable). Cobertura incompleta: ausencia de POI ≠ ausencia de negocio. 2026-12-20: overpass-api.de declara su endpoint público sólo para herramientas operadas por personas; la ingesta automática requiere instancia propia o extracto (Geofabrik).'),
  ('osm.geofabrik', 'OpenStreetMap (extracto de Geofabrik)', 'OpenStreetMap contributors', 'open_geodata',
   'https://download.geofabrik.de/europe/spain/andalucia.html', 'ODbL 1.0', '© OpenStreetMap contributors', 'weekly',
   'Extracto regional de Geofabrik (actualizado a diario) recortado por municipio con osmium en GitHub Actions, una vez por semana. Sin etiquetas de contacto. Cobertura incompleta: ausencia de POI ≠ ausencia de negocio.'),
  ('ine.padron', 'Padrón continuo — cifras oficiales de población', 'INE', 'official_statistics',
   'https://www.ine.es', 'CC BY 4.0', 'Fuente: INE (www.ine.es)', 'annual',
   'Citar "Fuente: INE" y la fecha de última actualización; no desvirtuar ni sugerir respaldo del INE.'),
  ('ine.adrh', 'Atlas de Distribución de Renta de los Hogares', 'INE', 'official_statistics',
   'https://www.ine.es', 'CC BY 4.0', 'Fuente: INE (www.ine.es)', 'annual',
   'Publicación anual (otoño) con unos dos años de desfase: la renta de 2024 se publicó en octubre de 2026.'),
  ('ine.eoh', 'Encuesta de Ocupación Hotelera (puntos turísticos)', 'INE', 'official_statistics',
   'https://www.ine.es', 'CC BY 4.0', 'Fuente: INE (www.ine.es)', 'monthly',
   'Nerja es punto turístico de la EOH; Torrox NO (no hay dato municipal: no se estima). Los últimos meses son provisionales.'),
  ('ieca.sima', 'SIMA — Sistema de Información Multiterritorial de Andalucía', 'IECA (Junta de Andalucía)', 'official_statistics',
   'https://www.juntadeandalucia.es/institutodeestadisticaycartografia', 'Reutilización con cita (verificar)', 'Fuente: IECA', 'annual', null),
  ('ieca.establecimientos', 'Directorio de establecimientos con actividad económica en Andalucía (agregados municipales)', 'IECA (Junta de Andalucía)', 'official_statistics',
   'https://www.juntadeandalucia.es/institutodeestadisticaycartografia', 'CC BY 4.0', 'Fuente: Instituto de Estadística y Cartografía de Andalucía (IECA)', 'annual',
   'API REST de BADEA, consulta 289 (establecimientos por sector y municipio, a 1 de enero). Serie comparable desde 2021.'),
  ('junta.rta', 'Registro de Turismo de Andalucía (OpenRTA)', 'Junta de Andalucía', 'public_registry',
   'https://www.juntadeandalucia.es/datosabiertos/portal/dataset/openrta', 'CC BY 4.0', 'Fuente: Junta de Andalucía', 'irregular',
   'Contiene datos de titulares (personas físicas): NO se almacenan. Viviendas turísticas/rurales sólo agregadas; guías de turismo excluidos.'),
  ('sepe.paro', 'Paro registrado por municipio', 'SEPE', 'official_statistics',
   'https://www.sepe.es', 'Reutilización de información del sector público (Ley 37/2007)', 'Fuente: Servicio Público de Empleo Estatal (SEPE)', 'monthly',
   'CSV anual de datos abiertos ampliado cada mes. Valores <5 ocultos por secreto estadístico.'),
  ('ss.afiliacion', 'Afiliación a la Seguridad Social por municipio', 'Seguridad Social', 'official_statistics',
   'https://www.seg-social.es', 'Reutilización con cita (verificar)', 'Fuente: Seguridad Social', 'monthly', null)
on conflict (id) do nothing;

insert into public.indicator_definitions (code, name, topic, unit, description) values
  ('population.total', 'Población empadronada', 'population', 'personas', 'Cifra oficial de población a 1 de enero (Padrón).'),
  ('economy.household_income_mean', 'Renta neta media por hogar', 'economy', 'EUR', 'Atlas de Distribución de Renta de los Hogares.'),
  ('employment.registered_unemployed', 'Paro registrado', 'employment', 'personas', 'Demandantes parados registrados, último día del mes.'),
  ('employment.ss_affiliates', 'Afiliados a la Seguridad Social', 'employment', 'personas', 'Afiliación por municipio de la cuenta de cotización/residencia (según fuente).'),
  ('business.establishments_total', 'Establecimientos con actividad económica', 'business', 'establecimientos', 'Agregado municipal oficial.'),
  ('business.osm_pois_total', 'POIs comerciales en OSM', 'business', 'elementos', 'Recuento de elementos OSM clasificados. Indicador de cobertura, no censo.'),
  ('tourism.hotel_overnight_stays', 'Pernoctaciones hoteleras', 'tourism', 'pernoctaciones', 'EOH, sólo si el municipio es punto turístico.'),
  ('accommodation.registered_places', 'Plazas en establecimientos turísticos registrados', 'accommodation', 'plazas', 'Registro de Turismo de Andalucía: suma de plazas declaradas de todas las inscripciones de alojamiento (incluidas viviendas turísticas). Inscripciones sin plazas declaradas no suman.'),
  ('accommodation.vut_units', 'Viviendas de uso turístico registradas', 'accommodation', 'viviendas', 'Registro de Turismo de Andalucía: inscripciones de tipo "Vivienda de uso turístico". Registro ≠ actividad efectiva.'),
  ('accommodation.vut_places', 'Plazas en viviendas de uso turístico', 'accommodation', 'plazas', 'Registro de Turismo de Andalucía: plazas declaradas en viviendas de uso turístico.'),
  ('accommodation.registered_establishments', 'Establecimientos de alojamiento reglado (no viviendas)', 'accommodation', 'establecimientos', 'Registro de Turismo de Andalucía: hoteles, hostales, pensiones, apartamentos turísticos, campings y complejos rurales.')
on conflict (code) do nothing;

-- Programación de la ingesta (hora UTC). La frecuencia de COMPROBACIÓN no es una
-- promesa de frescura: la frescura la marca la publicación de cada fuente.
insert into public.ingestion_schedules (source_id, city_id, cron, enabled, description, runner) values
  ('osm.overpass',  'nerja',  '17 3 * * 1', false, 'DESACTIVADA: la instancia pública de Overpass no admite uso automatizado (sustituida por osm.geofabrik).', 'pg_cron'),
  ('osm.overpass',  'torrox', '47 3 * * 1', false, 'DESACTIVADA (ver Nerja).', 'pg_cron'),
  ('osm.geofabrik', 'nerja',  '37 2 * * 1', true,  'Semanal (lunes 02:37 UTC) desde GitHub Actions (.github/workflows/citypulse-osm.yml). Geofabrik regenera el extracto a diario.', 'github_actions'),
  ('osm.geofabrik', 'torrox', '37 2 * * 1', true,  'Semanal (lunes 02:37 UTC), en el mismo trabajo que Nerja.', 'github_actions'),
  ('junta.rta',     'nerja',  '23 4 * * 2', true,  'Semanal (martes 04:23 UTC). El registro se actualiza de forma irregular.', 'pg_cron'),
  ('junta.rta',     'torrox', '53 4 * * 2', true,  'Semanal (martes 04:53 UTC).', 'pg_cron'),
  ('ine.padron',    'nerja',  '11 5 3 * *', true,  'Mensual (día 3, 05:11 UTC). La fuente publica UNA vez al año; la comprobación mensual sólo detecta antes la publicación.', 'pg_cron'),
  ('ine.padron',    'torrox', '41 5 3 * *', true,  'Mensual (día 3, 05:41 UTC).', 'pg_cron'),
  ('ine.adrh',      'nerja',  '13 5 4 * *', true,  'Mensual (día 4, 05:13 UTC). La fuente publica UNA vez al año (otoño); la comprobación mensual sólo detecta antes la publicación.', 'pg_cron'),
  ('ine.adrh',      'torrox', '43 5 4 * *', true,  'Mensual (día 4, 05:43 UTC).', 'pg_cron'),
  ('ine.eoh',       'nerja',  '19 6 26 * *', true, 'Mensual (día 26, 06:19 UTC): el INE publica la EOH hacia el día 23 del mes siguiente al de referencia.', 'pg_cron'),
  ('ine.eoh',       'torrox', '49 6 26 * *', true, 'Mensual (día 26). Torrox no es punto turístico: sólo comprueba si el INE lo incorpora.', 'pg_cron'),
  ('sepe.paro',     'nerja',  '29 6 7 * *', true,  'Mensual (día 7, 06:29 UTC): el SEPE publica el paro del mes anterior en los primeros días hábiles.', 'pg_cron'),
  ('sepe.paro',     'torrox', '59 6 7 * *', true,  'Mensual (día 7, 06:59 UTC).', 'pg_cron'),
  ('ieca.establecimientos', 'nerja',  '17 5 5 * *', true, 'Mensual (día 5, 05:17 UTC). El IECA publica UNA vez al año (datos a 1 de enero); la comprobación mensual sólo detecta antes la publicación.', 'pg_cron'),
  ('ieca.establecimientos', 'torrox', '47 5 5 * *', true, 'Mensual (día 5, 05:47 UTC).', 'pg_cron')
on conflict (source_id, city_id) do nothing;
