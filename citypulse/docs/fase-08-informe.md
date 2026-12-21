# Fase 8 — Informes y notificaciones: informe

Fecha: 2026-12-21. Estado: **completada en lo técnico**. Falta generar un PDF real desde la web con la sesión del administrador. Esa sesión no existe todavía: son los pasos manuales de la Fase 3.

## 1. Hecho

| Pieza | Detalle |
|---|---|
| `packages/domain/src/report.ts` | Código puro y determinista. Construye 5 tipos de informe (territorial, comparativo, sectorial, de oportunidad y de investigación) a partir de datos validados con zod. Cada valor lleva su periodo, su naturaleza (hecho, estimación o hipótesis) y su referencia. Si falta un dato se escribe «sin datos», nunca un valor rellenado. No calcula densidades sin población. Las conclusiones de la oportunidad y de la investigación reproducen exactamente lo almacenado. |
| Edge Function `reports` | Admite sólo el JWT de un usuario de `app_admins`. `create` lee los datos con las mismas RPC de sólo lectura del asistente, más `opportunity_detail` y `report_research`. Antes de imprimir las fuentes comprueba con `ai_resolve_refs` que todas existen en la BD y omite (y cuenta) las que no. Después genera el PDF con pdf-lib (A4, acento naranja, tablas, gráficos de barras y de líneas, citas numeradas, lista de fuentes, fecha de los datos y aviso legal) y lo sube al bucket **privado** `reports`. `download` devuelve una URL firmada válida 5 minutos. La IA no redacta nada en estos informes. |
| Migración `20261228000000_reports` | Bucket privado (sólo PDF, máximo 10 MB, sin políticas de cliente). `report_record` valida la ruta del archivo. `report_research` reconstruye la pregunta, la respuesta y los hallazgos de cada agente. **Escaneo de avisos** `citypulse.scan_notifications()`, que produce dos avisos: (a) un **cambio relevante** cuando la última observación de una serie difiere en ≥10 % del periodo anterior, una vez por observación y nunca por cargas históricas; (b) una **fuente sin datos recientes** cuando una programación activa lleva más de unas dos veces su frecuencia declarada sin una ejecución con éxito, agrupado por semana (las fuentes irregulares quedan excluidas). Los avisos ya existentes (ingestas, errores y oportunidades nuevas) se mantienen. |
| pg_cron | Trabajo `citypulse-avisos` a las 06:13 UTC cada día. Es sólo SQL: no llama a funciones ni usa secretos. Añadido también a `supabase/scripts/schedule-ingestion.sql`. |
| Web `/informes` | Formulario por tipo con opciones reales (municipios, oportunidades abiertas y consultas completadas del asistente), validación antes de enviar, lista de informes generados y descarga mediante URL firmada. |
| Web `/avisos` | Filtro entre no leídos y todos, tipo, número de ocurrencias, marcar un aviso o todos como leídos. Sólo enlaza rutas internas. |

## 2. Comprobado

| Prueba | Resultado |
|---|---|
| Dominio (6) y PDF (2) | Los informes no inventan valores ni densidades y las citas se numeran. Se renderiza un PDF de 2 páginas con más de 40 filas, gráficos y caracteres no codificables; se ha revisado visualmente. |
| BD local (`db:test` 15a–15e) | Un cambio del +15 % genera un aviso, y uno solo aunque se repita el escaneo. Un +5 % no avisa, ni tampoco una carga histórica (+50 % y +100 %). Una fuente diaria con 10 días sin éxito avisa y se agrupa, y una irregular no. Se rechazan una ruta arbitraria (`../../etc/passwd`) y un tipo de informe inventado. La investigación se reconstruye desde la BD. El administrador lee y marca, pero no registra informes ni lanza escaneos; un usuario no admin no ve nada. |
| BD real | La migración está aplicada y el bucket es privado con 0 políticas. **Un primer escaneo creó 182 avisos espurios**, porque los históricos recién cargados se comparaban mes a mes. Se corrigió la regla (sólo el último periodo, y sólo si el anterior ya existía antes) y se borraron esos 182 avisos. Con la regla corregida, el escaneo real da 0 avisos de cambio y 0 de fuentes. |
| Despliegue | La función `reports` (versión 1, fijada al commit 824c766) arranca, carga pdf-lib desde npm y responde 401 sin sesión o con un token no válido y 405 con GET. Asesores de seguridad: sólo los 2 avisos informativos esperados. |
| `npm run check` | En verde: dominio 49, conectores 47, funciones 5, web 73, más tipos, lint y build. |

## 3. Pendiente y decisiones

1. **Probar un PDF real desde la web** cuando exista la sesión del administrador (Fase 3).
2. Las fuentes estándar de pdf-lib no incluyen todos los caracteres: los que no se pueden codificar se sustituyen (por ejemplo «≥» por «>=»). Para tipografía completa habría que incrustar una fuente TTF.
3. Los avisos se ven en la aplicación; no hay correo ni *push*. Las notificaciones *push* encajan en la Fase 9 (PWA), pero requieren un servidor de envío y claves VAPID.
4. El umbral del 10 % es fijo (parámetro de la función). Se podrá ajustar por indicador si genera ruido.
