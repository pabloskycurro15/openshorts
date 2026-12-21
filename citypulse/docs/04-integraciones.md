# 4. Integraciones

## 4.1 Fuentes de datos

Estado a 2026-12-21: las fuentes con conector están **activas** (condiciones revisadas por el asistente, **pendientes de confirmación del administrador**: ver `terms_notes` en el Data Center). El resto sigue catalogado y desactivado.

| Fuente | Qué aporta | Publicación real | Acceso previsto | Notas / verificación pendiente |
|---|---|---|---|---|
| OpenStreetMap (Overpass) | Negocios y servicios geolocalizados | Continua | Overpass API (consulta por relación de límite) | ODbL: atribución obligatoria. Cobertura incompleta. Desde el entorno de desarrollo actual Overpass no respondió (bloqueo de red del entorno); a comprobar desde Edge Functions. |
| OSM (límites) | Geometría municipal | Continua | Relaciones 345092 (Nerja) y 347400 (Torrox), verificadas | — |
| INE — Padrón continuo | Población oficial | Anual | API JSON `servicios.ine.es/wstempus` (respondió 200 desde este entorno) | Códigos INE 29075 / 29091 verificados. |
| INE — Atlas de renta (ADRH) | Renta neta media por hogar (municipio) | Anual, ~2 años de desfase (renta 2024 publicada en oct. 2026) | Tempus3: municipio por código INE vía Padrón → `SERIE_METADATAOPERACION/ADRH?g1=19:<id>` → `DATOS_SERIE` | ✅ Conector `ine.adrh`. CC BY 4.0. |
| INE — EOH puntos turísticos | Pernoctaciones hoteleras mensuales | Mensual (~día 23 del mes siguiente; últimos meses provisionales) | Tempus3, tabla 2078 «Viajeros y pernoctaciones por puntos turísticos» | ✅ Conector `ine.eoh`. **Nerja sí es punto turístico; Torrox no**: sin dato municipal, no se estima. Total = residentes en España + extranjero (suma exacta del mismo mes). |
| IECA — SIMA | Indicadores municipales de Andalucía | Mayoritariamente anual | API/descarga del IECA | Confirmar endpoint actual y licencia. |
| IECA — Directorio de establecimientos | Establecimientos por sector (10 grandes sectores) y total, a 1 de enero | Anual | API REST de BADEA, consulta 289 (`/intranet/admin/rest/v1.0/consulta/289?D_TERRITORIO_0=<id>`) | ✅ Conector `ieca.establecimientos`. CC BY 4.0. Serie comparable desde 2021. API lenta (8–40 s por consulta): presupuesto de tiempo y reintento. |
| Junta — Registro de Turismo (RTA) | Alojamientos registrados y plazas | Irregular | Portal de datos abiertos | Excluir datos de personas físicas. |
| SEPE — Paro registrado | Paro registrado total por municipio | Mensual (primeros días hábiles) | CSV anual `Paro_por_municipios_<año>_csv.csv` (windows-1252) | ✅ Conector `sepe.paro`. No se localizó aviso legal específico: condiciones generales de la Ley 37/2007. `<5` = secreto, no se guarda. |
| Seguridad Social — Afiliación | Afiliados por municipio (cuenta de cotización) | Mensual | XLSX mensual con enlaces de nombre irregular (`/descarga/es/Muni112026`, `Muni1026`, `Muni0226R`…) | ⛔ **Sin conector, a propósito**: el total municipal de Nerja y Torrox se publica sólo como cota (`>=7.694`, `>=5.156` en nov. 2026) porque un régimen tiene <5 afiliados. No es un dato exacto. Ver informe 4c. |
| Portales municipales Nerja/Torrox | Licencias, eventos, equipamientos | Desconocida | Por verificar | No hay garantía de datos abiertos reutilizables. |

**Excluidas:** Google Places / Maps, directorios comerciales y redes sociales cuyas condiciones prohíben almacenar o reutilizar datos. Cualquier web pública sólo se usará si su `robots.txt` y sus condiciones lo permiten, y se documentará en `terms_notes`.

## 4.2 Claude (Anthropic)

- Llamadas sólo desde Edge Functions con el SDK oficial `@anthropic-ai/sdk` (vía `npm:` en Deno). Clave en `supabase secrets` (`ANTHROPIC_API_KEY`).
- Modelo por defecto `claude-opus-5-5`, configurable con `CITYPULSE_AI_MODEL`. Interfaz `AIProvider` para añadir otros proveedores.
- Patrón: tool use con herramientas de sólo lectura sobre la BD, `strict: true`, salidas estructuradas para `AgentResult`, *streaming* hacia el asistente, `effort` por tipo de tarea, comprobación de `stop_reason`.

## 4.3 Mapas

- MapLibre GL JS con teselas vectoriales basadas en OpenStreetMap. **Pendiente de decidir en Fase 4** el proveedor de teselas: los servidores de teselas de openstreetmap.org no permiten uso intensivo por aplicaciones; opciones: proveedor con plan gratuito (p. ej. MapTiler, Stadia) o teselas propias PMTiles en Supabase Storage (sin dependencia externa; recomendado si el volumen es bajo).

## 4.4 API interna para JARVIS (implementada en la Fase 10; ver `fase-10-informe.md`)

`supabase/functions/api-v1`, REST/JSON, versión en la ruta.

| Método | Ruta | Scope |
|---|---|---|
| GET | `/v1/stats?city=` | `stats:read` |
| GET | `/v1/opportunities?city=&sector=&category=` | `opportunities:read` |
| GET | `/v1/opportunities/{id}` | `opportunities:read` |
| POST | `/v1/analysis` (asíncrono, devuelve `run_id`) | `analysis:request` |
| GET | `/v1/analysis/{run_id}` | `analysis:request` |
| GET | `/v1/compare?a=nerja&b=torrox&topics=` | `compare:read` |
| GET | `/v1/data-status` | `data_status:read` |
| GET | `/v1/reports/{id}` (URL firmada de corta duración) | `reports:read` |

Autenticación: `Authorization: Bearer cp_<prefijo>_<secreto>`; se busca por prefijo y se compara el hash SHA-256 en tiempo constante. Respuestas siempre con `nature` y procedencia. Sin acceso directo a la BD ni exposición de claves de Supabase. OpenAPI 3.1 en `GET /v1/openapi.json` (`supabase/functions/api-v1/openapi.ts`). `POST /v1/analysis` responde 501 hasta conocer el protocolo de JARVIS.
