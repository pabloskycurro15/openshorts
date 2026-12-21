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

## Prospectos digitales (método `digital-v1`)

«Hazme un listado de 20 locales a los que les pueda interesar una web, una app o una automatización».

- **Base de datos**: `public.digital_prospects(p_cities, p_limit, p_per_need)` y la tabla de reglas `public.digital_need_rules()`
  (migración `20261231000100`).
- **API**: `GET /v1/prospects?cities=nerja,torrox&limit=20` (permiso `places:read`).
- **App**: sección «Prospectos digitales» en Negocios, con desglose de la puntuación y CSV.

Puntuación (reglas fijas, sin IA):

| Regla | Puntos | Naturaleza |
|---|---|---|
| OSM no tiene anotada una web | +40 | Sin verificar |
| Categoría con necesidad digital habitual: citas, restauración, pedidos, alojamiento, socios / servicios, comercio | +30 / +20 | Hipótesis |
| Horario publicado | +10 | Hecho |
| Revisado en OSM desde 2024 | +10 | Hecho |
| Dirección conocida | +5 | Hecho |

Selección: el total se reparte entre municipios y se limita a 3 por tipo de necesidad en cada uno, para que haya variedad.
Se excluyen cadenas, servicios públicos, registros sin nombre y el Registro de Turismo (no publica webs y puede incluir particulares).

Límites: la necesidad es típica de la categoría, no está comprobada. La puntuación ordena a quién estudiar primero; no mide el interés del negocio.

## Seguimiento, paginación y filtros (método `digital-v2`)

- **Siguientes páginas**: `GET /v1/prospects?limit=20&offset=20` (usa `nextOffset`). El orden es estable: se alternan los
  municipios y, en cada uno, bloques de 3 por tipo de necesidad; no se descarta a nadie, solo se ordena.
- **Filtros**: `need=citas,restauracion` (citas, restauracion, pedidos, alojamiento, socios, servicios, comercio) y `sector=`.
- **Seguimiento**: `POST /v1/prospects/{ref}/status` con `{"status": "contacted" | "discarded" | "client" | "has_website" | "none"}`
  (permiso `prospects:write`). Los marcados dejan de salir; `include_marked=true` los muestra con su estado.
  - Tablas `prospect_status` (estado actual) y `prospect_status_events` (historial inmutable). Incluidas en la copia diaria.
  - Sin datos personales: estado, fecha y quién lo marcó (`app` o `api:<nombre de la clave>`, leído de la base de datos).
  - La app también permite marcar (es pública: límite de 300 cambios por hora y origen, todo queda en el historial).

## Demostración

`scripts/jarvis-demo.mjs` simula con llamadas reales a la API lo que JARVIS pediría a CITYPULSE y escribe una
transcripción (ver `docs/demo-jarvis.md`). No es JARVIS: su arquitectura todavía no está definida.
