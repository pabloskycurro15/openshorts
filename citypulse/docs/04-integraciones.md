# 4. Integraciones

## 4.1 Fuentes de datos

Estado: **catalogadas** en `seed.sql` con `terms_reviewed = false` y `enabled = false`. Cada una se activa en Fase 4 tras revisar sus condiciones y probar el conector contra la API real.

| Fuente | Qué aporta | Publicación real | Acceso previsto | Notas / verificación pendiente |
|---|---|---|---|---|
| OpenStreetMap (Overpass) | Negocios y servicios geolocalizados | Continua | Overpass API (consulta por relación de límite) | ODbL: atribución obligatoria. Cobertura incompleta. Desde el entorno de desarrollo actual Overpass no respondió (bloqueo de red del entorno); a comprobar desde Edge Functions. |
| OSM (límites) | Geometría municipal | Continua | Relaciones 345092 (Nerja) y 347400 (Torrox), verificadas | — |
| INE — Padrón continuo | Población oficial | Anual | API JSON `servicios.ine.es/wstempus` (respondió 200 desde este entorno) | Códigos INE 29075 / 29091 verificados. |
| INE — Atlas de renta (ADRH) | Renta por municipio y sección censal | Anual, con desfase | API INE | — |
| INE — EOH puntos turísticos | Viajeros y pernoctaciones | Mensual | API INE | Verificar si Nerja/Torrox son punto turístico. |
| IECA — SIMA | Indicadores municipales de Andalucía | Mayoritariamente anual | API/descarga del IECA | Confirmar endpoint actual y licencia. |
| IECA — Directorio de establecimientos | Recuento oficial por actividad | Anual | Descarga/API IECA | Base para medir la cobertura de OSM por sector. |
| Junta — Registro de Turismo (RTA) | Alojamientos registrados y plazas | Irregular | Portal de datos abiertos | Excluir datos de personas físicas. |
| SEPE — Paro registrado | Paro por municipio | Mensual | Datos abiertos | Proxy de estacionalidad. |
| Seguridad Social — Afiliación | Afiliados por municipio | Mensual | Datos abiertos | Proxy de actividad. |
| Portales municipales Nerja/Torrox | Licencias, eventos, equipamientos | Desconocida | Por verificar | No hay garantía de datos abiertos reutilizables. |

**Excluidas:** Google Places / Maps, directorios comerciales y redes sociales cuyas condiciones prohíben almacenar o reutilizar datos. Cualquier web pública sólo se usará si su `robots.txt` y sus condiciones lo permiten, y se documentará en `terms_notes`.

## 4.2 Claude (Anthropic)

- Llamadas sólo desde Edge Functions con el SDK oficial `@anthropic-ai/sdk` (vía `npm:` en Deno). Clave en `supabase secrets` (`ANTHROPIC_API_KEY`).
- Modelo por defecto `claude-opus-5-5`, configurable con `CITYPULSE_AI_MODEL`. Interfaz `AIProvider` para añadir otros proveedores.
- Patrón: tool use con herramientas de sólo lectura sobre la BD, `strict: true`, salidas estructuradas para `AgentResult`, *streaming* hacia el asistente, `effort` por tipo de tarea, comprobación de `stop_reason`.

## 4.3 Mapas

- MapLibre GL JS con teselas vectoriales basadas en OpenStreetMap. **Pendiente de decidir en Fase 4** el proveedor de teselas: los servidores de teselas de openstreetmap.org no permiten uso intensivo por aplicaciones; opciones: proveedor con plan gratuito (p. ej. MapTiler, Stadia) o teselas propias PMTiles en Supabase Storage (sin dependencia externa; recomendado si el volumen es bajo).

## 4.4 API interna para JARVIS (diseño; implementación en Fase 10)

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

Autenticación: `Authorization: Bearer cp_<prefijo>_<secreto>`; se busca por prefijo y se compara el hash SHA-256 en tiempo constante. Respuestas siempre con `nature` y procedencia. Sin acceso directo a la BD ni exposición de claves de Supabase. Se publicará un documento OpenAPI cuando se implemente.
