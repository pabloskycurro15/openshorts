# 1. Análisis de requisitos

## 1.1 Qué es CITYPULSE (y qué no)

Herramienta **privada, de un único administrador**, para estudiar Nerja y Torrox (ampliable a otros municipios) y formular **hipótesis de oportunidad** respaldadas por datos verificables.

No es: una red social, un portal público, un directorio de empresas, ni un oráculo de negocios. Toda oportunidad es una **hipótesis de estudio** (`disclaimer: hypothesis_for_study` es obligatorio en el contrato).

## 1.2 Requisitos que condicionan la arquitectura

| Requisito | Consecuencia técnica |
|---|---|
| "No inventes cifras" | Toda cifra viaja con `nature` (hecho / estimación / hipótesis) y procedencia. La BD lo impone con `CHECK`s. La UI no tiene datos de ejemplo. |
| "Distinguir hechos, estimaciones e hipótesis" | Tipo `data_nature` en BD y `Claim` en dominio: un `fact` sin referencias es inválido. |
| "Puntuaciones ≠ probabilidades; indicar si no se puede calcular" | Puntuaciones deterministas, versionadas, en código (no en el LLM). Estado `insufficient_data` con lista de entradas ausentes. |
| "Histórico sin sobrescribir" | Observaciones de sólo inserción + revisiones (`supersedes_id`); tablas `*_versions` por trigger; borrado de establecimientos prohibido. |
| "Actualización diaria sólo si la fuente lo permite" | `update_frequency` = frecuencia de publicación real; `effectiveSyncFrequency()` nunca supera la de la fuente. |
| "No scraping que incumpla condiciones" | `terms_reviewed` obligatorio para activar un conector (`CHECK` en BD). Prioridad a APIs y datos abiertos. |
| "Ausencia de datos ≠ ausencia de negocios" | OSM se trata como **muestra**, no censo. Indicador explícito de cobertura (`business.osm_pois_total` vs. agregado oficial IECA). `missing_since` en vez de "cerrado". |
| "Claves no expuestas" | La clave de Claude vive en secretos de Edge Functions. El frontend rechaza variables `VITE_*` con nombre de secreto. |
| "IA usa los datos almacenados" | El asistente sólo accede a datos mediante herramientas tipadas sobre la BD; cada afirmación debe citar registros. |
| "JARVIS desacoplado" | API interna versionada con clientes y *scopes* propios; nunca acceso directo a la BD. |

## 1.3 Revisión crítica del encargo

Puntos en los que conviene ser honestos desde el principio:

1. **La granularidad de los datos oficiales es limitada.** La mayoría de las estadísticas municipales son **anuales** y con meses o años de desfase (renta: ~2–3 años). Sólo paro registrado y afiliación son mensuales. "Actualización diaria" sólo tiene sentido para OSM y para registros administrativos que publiquen cambios.
2. **No existe un censo abierto de negocios con nombre y ubicación.** OSM es la mejor fuente abierta con geometría, pero su cobertura en municipios pequeños es desigual. El Directorio de establecimientos del IECA da recuentos agregados (sin geolocalizar por negocio). Google Places u otros directorios comerciales tienen condiciones que impiden almacenar sus datos: quedan **excluidos**.
3. **Turismo municipal**: la EOH del INE sólo desagrega por municipio en "puntos turísticos". Hay que verificar en Fase 4 si Nerja o Torrox lo son; si no, los indicadores turísticos serán provinciales/de zona o de registro (plazas en el RTA), y la UI lo dirá.
4. **Detectar "carencias" es metodológicamente delicado.** Comparar densidades (p. ej. farmacias por 1.000 habitantes) contra referencias requiere datos de referencia y cobertura fiable; con cobertura OSM baja el resultado sería ruido. Por eso `evidence_quality` condiciona la categoría.
5. **Seis agentes es una decisión de producto, no una necesidad técnica.** Se implementan como **especializaciones con herramientas y alcance acotados** dentro de un flujo orquestado por código, no como seis procesos autónomos. Esto reduce coste, duplicidad y riesgo de alucinación.
6. **PDF, notificaciones y PWA** son relativamente sencillos; el valor real y el riesgo están en conectores, calidad de datos y método de puntuación. El plan prioriza esa parte.

## 1.4 Decisiones aplazadas (requieren información)

- Arquitectura de JARVIS (protocolo, autenticación). Se deja una API con *scopes*; la conexión real se implementa cuando se conozca.
- Proyecto Supabase y dominio Vercel definitivos (Fase 3).
- Licencias concretas de cada conjunto de datos de la Junta / SEPE / Seguridad Social: se revisan una a una antes de activar cada conector.
