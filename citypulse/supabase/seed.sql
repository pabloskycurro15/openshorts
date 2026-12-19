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
   'Respetar política de uso de Overpass (cuotas, User-Agent identificable). Cobertura incompleta: ausencia de POI ≠ ausencia de negocio.'),
  ('ine.padron', 'Padrón continuo — cifras oficiales de población', 'INE', 'official_statistics',
   'https://www.ine.es', 'Aviso legal INE (reutilización con cita)', 'Fuente: INE', 'annual', null),
  ('ine.adrh', 'Atlas de Distribución de Renta de los Hogares', 'INE', 'official_statistics',
   'https://www.ine.es', 'Aviso legal INE (reutilización con cita)', 'Fuente: INE', 'annual',
   'Publicación con varios años de desfase respecto al periodo de referencia.'),
  ('ine.eoh', 'Encuesta de Ocupación Hotelera (puntos turísticos)', 'INE', 'official_statistics',
   'https://www.ine.es', 'Aviso legal INE (reutilización con cita)', 'Fuente: INE', 'monthly',
   'VERIFICAR en Fase 4 si Nerja/Torrox figuran como punto turístico; si no, sólo hay dato provincial/zona.'),
  ('ieca.sima', 'SIMA — Sistema de Información Multiterritorial de Andalucía', 'IECA (Junta de Andalucía)', 'official_statistics',
   'https://www.juntadeandalucia.es/institutodeestadisticaycartografia', 'Reutilización con cita (verificar)', 'Fuente: IECA', 'annual', null),
  ('ieca.establecimientos', 'Directorio de establecimientos con actividad económica en Andalucía (agregados municipales)', 'IECA (Junta de Andalucía)', 'official_statistics',
   'https://www.juntadeandalucia.es/institutodeestadisticaycartografia', 'Reutilización con cita (verificar)', 'Fuente: IECA', 'annual', null),
  ('junta.rta', 'Registro de Turismo de Andalucía (establecimientos turísticos)', 'Junta de Andalucía', 'public_registry',
   'https://www.juntadeandalucia.es/datosabiertos/portal.html', 'Verificar licencia del conjunto de datos', 'Fuente: Junta de Andalucía', 'irregular',
   'Puede contener datos de personas físicas titulares: almacenar sólo lo necesario.'),
  ('sepe.paro', 'Paro registrado por municipio', 'SEPE', 'official_statistics',
   'https://www.sepe.es', 'Reutilización con cita (verificar)', 'Fuente: SEPE', 'monthly', null),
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
  ('accommodation.registered_places', 'Plazas en establecimientos turísticos registrados', 'accommodation', 'plazas', 'Registro de Turismo de Andalucía.')
on conflict (code) do nothing;
