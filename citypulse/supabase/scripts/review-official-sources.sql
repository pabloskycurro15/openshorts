-- Revisión de condiciones y activación de las fuentes oficiales de la Fase 4c (2026-12-21).
-- Ejecutado en el proyecto remoto. Idempotente. La revisión la hizo el ASISTENTE:
-- queda pendiente de confirmación por el administrador (ver docs/04-integraciones.md).
update public.sources set
  license = 'CC BY 4.0', attribution = 'Fuente: INE (www.ine.es)', terms_reviewed = true, enabled = true,
  terms_notes = 'Revisado 2026-12-21 (asistente; pendiente de confirmación del administrador). Aviso legal del INE: CC BY 4.0, citar "Fuente: INE" y la fecha de actualización. API pública Tempus3, operación ADRH (353): serie municipal «Dato base · Renta neta media por hogar». Publicación anual con ~2 años de desfase.'
where id = 'ine.adrh';
update public.sources set
  license = 'CC BY 4.0', attribution = 'Fuente: INE (www.ine.es)', terms_reviewed = true, enabled = true,
  terms_notes = 'Revisado 2026-12-21 (asistente; pendiente de confirmación del administrador). Aviso legal del INE: CC BY 4.0. Tabla «Viajeros y pernoctaciones por puntos turísticos» (2078). Nerja es punto turístico; Torrox NO: no hay dato municipal y no se estima. Total = residentes en España + extranjero (suma exacta del mismo mes). Últimos meses provisionales.'
where id = 'ine.eoh';
update public.sources set
  license = 'Reutilización de información del sector público (Ley 37/2007)', attribution = 'Fuente: Servicio Público de Empleo Estatal (SEPE)',
  terms_reviewed = true, enabled = true,
  terms_notes = 'Revisado 2026-12-21 (asistente; pendiente de confirmación del administrador). Ficheros publicados por el SEPE en su sección de datos abiertos (sede.sepe.gob.es, Paro_por_municipios_<año>_csv.csv). No se localizó un aviso legal específico del SEPE para estos ficheros: se aplican las condiciones generales de la Ley 37/2007 y el RD 1495/2011 (citar la fuente, no desnaturalizar, indicar la fecha). Valores <5 ocultos por secreto estadístico.'
where id = 'sepe.paro';
update public.sources set
  license = 'CC BY 4.0', attribution = 'Fuente: Instituto de Estadística y Cartografía de Andalucía (IECA)', terms_reviewed = true, enabled = true,
  terms_notes = 'Revisado 2026-12-21 (asistente; pendiente de confirmación del administrador). Portal de Datos Abiertos de la Junta: «Directorio de empresas y establecimientos con actividad económica en Andalucía», licencia CC BY 4.0. Acceso por la API REST pública de BADEA (consulta 289, CNAE-2009). Datos a 1 de enero; serie comparable desde 2021 (incorpora las secciones A y O).'
where id = 'ieca.establecimientos';

insert into public.ingestion_schedules (source_id, city_id, cron, enabled, description, runner) values
  ('ine.adrh',  'nerja',  '13 5 4 * *',  true, 'Mensual (día 4, 05:13 UTC). La fuente publica UNA vez al año (otoño); la comprobación mensual sólo detecta antes la publicación.', 'pg_cron'),
  ('ine.adrh',  'torrox', '43 5 4 * *',  true, 'Mensual (día 4, 05:43 UTC).', 'pg_cron'),
  ('ine.eoh',   'nerja',  '19 6 26 * *', true, 'Mensual (día 26, 06:19 UTC): el INE publica la EOH hacia el día 23 del mes siguiente al de referencia.', 'pg_cron'),
  ('ine.eoh',   'torrox', '49 6 26 * *', true, 'Mensual (día 26). Torrox no es punto turístico: sólo comprueba si el INE lo incorpora.', 'pg_cron'),
  ('sepe.paro', 'nerja',  '29 6 7 * *',  true, 'Mensual (día 7, 06:29 UTC): el SEPE publica el paro del mes anterior en los primeros días hábiles.', 'pg_cron'),
  ('sepe.paro', 'torrox', '59 6 7 * *',  true, 'Mensual (día 7, 06:59 UTC).', 'pg_cron'),
  ('ieca.establecimientos', 'nerja',  '17 5 5 * *', true, 'Mensual (día 5, 05:17 UTC). El IECA publica UNA vez al año (datos a 1 de enero); la comprobación mensual sólo detecta antes la publicación.', 'pg_cron'),
  ('ieca.establecimientos', 'torrox', '47 5 5 * *', true, 'Mensual (día 5, 05:47 UTC).', 'pg_cron')
on conflict (source_id, city_id) do update set cron = excluded.cron, description = excluded.description, runner = excluded.runner;
-- Después: volver a ejecutar supabase/scripts/schedule-ingestion.sql para crear los trabajos de pg_cron.
