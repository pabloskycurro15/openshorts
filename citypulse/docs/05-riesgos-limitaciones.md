# 5. Dependencias, riesgos y limitaciones

## 5.1 Dependencias externas

| Dependencia | Necesaria desde | Lo que hace falta del administrador |
|---|---|---|
| Proyecto Supabase | Fase 3 | Crear proyecto (o autorizar su creación), activar PostGIS, crear el usuario administrador |
| Vercel | Fase 9 | Proyecto enlazado al repositorio |
| Clave Anthropic | Fase 7 | Guardarla en `supabase secrets` (nunca en el chat ni en el código) |
| Proveedor de teselas (o PMTiles propio) | Fase 4 | Elegir opción |
| Acceso de red a Overpass/IECA desde Edge Functions | Fase 4 | — (verificar en ejecución) |

## 5.2 Riesgos principales

| Riesgo | Impacto | Mitigación |
|---|---|---|
| Cobertura OSM baja en algunos sectores | Falsas "carencias" | Indicador de cobertura por sector contra el directorio IECA; `evidence_quality` bloquea la categoría |
| Datos oficiales anuales y con desfase | Dashboard "poco vivo" | Mostrar fecha de referencia y de obtención en cada tarjeta; no simular frescura |
| EOH sin desagregación municipal | Turismo incompleto | Usar plazas registradas (RTA) y datos provinciales etiquetados como tales |
| Cambios de API/formato en fuentes | Ingesta rota | Instantáneas brutas, validación Zod, notificación `update_error`, ejecución idempotente |
| Alucinación del LLM | Afirmaciones falsas | Herramientas obligatorias, `Claim.refs`, validación de resultados, puntuaciones fuera del LLM |
| Coste de IA | Gasto | Presupuesto por ejecución, caché de prompts, `effort` por tarea, registro de uso |
| Límites de Edge Functions (tiempo de ejecución) | Ingestas grandes cortadas | Paginación por lotes y reanudación por `ingestion_run` |
| Bundling de Edge Functions importando `packages/domain` fuera de `supabase/functions` | Despliegue | Verificar en Fase 3 con la CLI; alternativa: script que copie el dominio a `_shared/` en el *build* |
| Proyecto dentro de un repositorio ajeno (openshorts) | Mezcla de historiales | Mover a repositorio propio cuando se decida |

## 5.3 Limitaciones del entorno de esta fase

- Sin proyecto Supabase conectado: el esquema se ha validado en PostgreSQL 16 + PostGIS local con un *stub* de `auth`, no en Supabase real.
- Overpass no fue accesible desde el contenedor de desarrollo (sí INE y Nominatim). No se ha descargado ningún dato todavía.
