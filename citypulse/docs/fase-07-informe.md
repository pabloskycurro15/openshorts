# Fase 7 — IA central y agentes: informe

Fecha: 2026-12-21. Estado: **completada en lo técnico; falta la prueba con la API real**. El orquestador, los 6 agentes, la verificación de citas, el registro con uso y la página `/asistente` están desplegados y probados con un proveedor simulado. Para hacer llamadas reales falta que el administrador añada el secreto `ANTHROPIC_API_KEY`.

## 1. Hecho

| Pieza | Detalle |
|---|---|
| `packages/domain/src/assistant.ts` | Código puro, sin SDK ni E/S. Contiene las **referencias citables** (`obs:`, `est:`, `opp:`, `run:` y `src:`, con patrón estricto) y **7 herramientas de sólo lectura** con esquema estricto y validación zod de los argumentos. Cada agente tiene su conjunto de herramientas (`AGENT_TOOLS`) y sus instrucciones (hechos, estimaciones e hipótesis; ausencia de datos ≠ ausencia de negocios; no recalcular puntuaciones). El **bucle de orquestación** se inyecta con `AIProvider`, `ToolExecutor` y `RefResolver`: plan → agentes en paralelo (máx. 4 por pregunta, 6 pasos por agente; en el último paso no se ofrecen herramientas) → comprobación en BD de todas las referencias → síntesis en *streaming* → saneado final del texto. |
| Regla de citas | Una referencia sólo sobrevive si **(a)** la devolvió una herramienta en esa ejecución y **(b)** existe en la BD (`ai_resolve_refs`). Las demás se sustituyen por «cita no verificada». Un `fact` sin referencias válidas se descarta y queda anotado como laguna: no se rebaja a estimación. |
| Migración `20261227000000_assistant` | RPC de lectura `ai_*` (municipios, últimos indicadores, series, recuento por sector, búsqueda de establecimientos con comodines escapados y límite de 50, oportunidades con puntuaciones, estado de fuentes). `ai_resolve_refs` sólo devuelve las referencias existentes, con etiqueta legible. Registro: `ai_begin`, `ai_record_result` y `ai_finish`, con plan, resultados por agente, llamadas a herramientas (hash de argumentos), **uso de tokens por llamada** y errores. Todas las funciones son sólo para `service_role`. El administrador lee el historial por RLS. |
| Edge Function `assistant` | Usa el SDK oficial `@anthropic-ai/sdk` 1.23.0. Modelo `claude-opus-5-5`, configurable con `CITYPULSE_AI_MODEL`. Pensamiento adaptativo, `effort` bajo para el plan y los agentes y medio para la síntesis. Herramientas `strict` y salida estructurada (`output_config.format`) para el plan y los hallazgos. Prefijo cacheable y `stop_reason` comprobado (rechazo, `max_tokens`). Si el modelo declina por política, el servidor reintenta automáticamente con el modelo de respaldo (`fallbacks: "default"`). La respuesta se emite por SSE con pings. Sólo acepta el JWT de un usuario de `app_admins`; la clave nunca pasa por el navegador. Está desplegada fijando el commit (versión 1). |
| Web `/asistente` | Historial de conversaciones, progreso de cada agente (consultas y hallazgos), borrador en *streaming*, respuesta con citas numeradas que enlazan a la lista de fuentes (con vínculo al radar, al comparador o al Data Center), aviso de citas eliminadas, uso de tokens y botón Detener. Sin la clave muestra exactamente qué falta y no deja preguntar. El Markdown se pinta como React, sin `innerHTML`. |

## 2. Comprobado

| Prueba | Resultado |
|---|---|
| Prueba de referencias (dominio) | Un proveedor simulado devuelve una referencia inventada, otra con formato válido que no existe en la BD y otra que no salió de ninguna herramienta. La respuesta final y los hallazgos guardados **sólo contienen referencias que existen**; las demás aparecen en `removedRefs` y el estado queda como `partial`. 13 pruebas: herramientas fuera de ámbito, argumentos no válidos, rechazo del modelo, plan inválido, todos los agentes fallidos y límite de pasos. |
| Proveedor Anthropic | Prueba con `fetch` simulado. Comprueba la forma de la petición (cabecera beta de *fallback*, `fallbacks`, `thinking` adaptativo, `output_config`, herramientas `strict`, `cache_control` y que no se envía `temperature`), que el contenido con el bloque de razonamiento se reenvía intacto, el *streaming* por SSE, el uso y los errores tipados. |
| BD local (`db:test` 14a–14f) | Toda referencia que devuelven las herramientas se resuelve. Las inventadas o mal formadas se descartan, también un intento de inyección. Comodines escapados. Registro idempotente con cierre único. Historial del segundo turno. El cliente (aunque sea admin) no ejecuta herramientas; un usuario no admin no ve nada. |
| BD real | Con los datos reales, las herramientas devuelven **99 referencias distintas y las 99 se resuelven** en la BD. |
| Despliegue | La función arranca en Supabase. Responde 401 sin sesión o con un token no válido y 405 con GET. Asesores de seguridad: sólo los 2 avisos informativos esperados. |
| `npm run check` | En verde: dominio 43, conectores 47, funciones 3, web 69, más tipos, lint y build. |

## 3. Pendiente y decisiones

1. **Clave de Anthropic.** El administrador debe añadir `ANTHROPIC_API_KEY` en Supabase → Edge Functions → Secrets (nunca en el código ni en el chat). Hasta entonces no hay ninguna llamada real comprobada: calidad de las respuestas, latencia, coste y comportamiento del modelo con estos datos están **sin verificar**.
2. **Límite de tiempo de las Edge Functions** (unos 150 s en el plan gratuito y 400 s en el de pago). Una pregunta que active 4 agentes puede acercarse a ese límite. Si se corta, la ejecución queda como abandonada a los 10 minutos y la UI lo explica. Si ocurre a menudo, habrá que reducir agentes, bajar el esfuerzo o pasar a ejecución asíncrona.
3. **Detener** cierra la conexión, pero la ejecución del servidor termina igualmente y se registra (también consume tokens).
4. **Coste en euros** no se calcula: se guardan los tokens por llamada y el modelo; el precio depende de la tarifa vigente.
5. **Enlaces de establecimiento** llevan al mapa general (el mapa aún no abre una ficha por parámetro).
6. Sin verificación con sesión real del administrador (pasos manuales de la Fase 3).
