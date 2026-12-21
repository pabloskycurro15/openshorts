# Fase 13 — Búsqueda de negocios para JARVIS

CITYPULSE es un agente de JARVIS: busca información sobre municipios, zonas y locales.
Primer caso de uso: «elabórame una lista de negocios de Nerja que necesiten web».

## Qué hay

- **Base de datos**: `public.establishments_search(...)` (migración `20261231000000`) y `public.zones_list(city)`.
  Lectura con `security invoker` (RLS); validación de parámetros; máximo 500 filas por página.
- **API v1** (permiso nuevo `places:read`):
  - `GET /v1/places?city=nerja&web=not_listed&chains=exclude` — filtros: `sector`, `web`, `chains`, `q`, `street`,
    `postcode`, `zone`, `lat`+`lon`+`radius`, `limit`, `offset`.
  - `GET /v1/zones?city=nerja` — zonas cargadas para filtrar (hoy no hay ninguna: falta un conector de barrios).
- **App**: módulo «Negocios» (`/negocios`) con los mismos filtros, enlaces «Verificar» (búsqueda manual) y «Ficha OSM», y exportación CSV.

## Estado de web (lo importante)

| Valor | Significa | Naturaleza |
|---|---|---|
| `listed` | La fuente registra una web | Hecho |
| `not_listed` | OpenStreetMap no tiene anotada una web | Desconocido: **no prueba que no tenga web** |
| `not_tracked` | La fuente (Registro de Turismo) no publica webs | Desconocido |

Cada respuesta incluye estas notas para que JARVIS no presente «sin web registrada» como «sin web».

## Límites conocidos

- No hay datos de contacto (decisión de minimización). La LSSI prohíbe emails comerciales no consentidos.
- Sin verificación automática de webs. Opción legal: API de Google Places (de pago, con clave y condiciones de uso).
- Sin barrios cargados: el filtro por zona existe, pero `zones` está vacía. Se puede filtrar por calle, código postal o radio.

## Clave para JARVIS

En el editor SQL de Supabase (ver `supabase/scripts/api-client.sql`):

```sql
select public.api_client_create('JARVIS', array['stats:read','opportunities:read','compare:read','data_status:read','reports:read','places:read']);
```
