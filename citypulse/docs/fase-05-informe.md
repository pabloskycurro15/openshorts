# Fase 5 — Opportunity Radar: informe

Fecha: 2026-12-20. Estado: **completada en lo técnico, con una limitación de datos explícita**.

Los métodos v1 están documentados ([07-metodos-puntuacion.md](07-metodos-puntuacion.md)) y probados. La función `scoring` está desplegada y programada. La regla R1 genera candidatas con datos reales y fichas completas, y hay filtros.

Hoy **ninguna oportunidad puede pasar de «evidencia insuficiente»**: con dos municipios, cada uno sólo tiene una referencia (§3.1). Es el comportamiento buscado, no un fallo.

## 1. Hecho

| Pieza | Detalle |
|---|---|
| `packages/domain/src/radar.ts` | Métodos `demand-v1`, `competition-v1`, `potential-v1` y `evidence-v1`. Generador puro `generateRadar(context, now)` con la regla R1 (hueco de servicio), versión `radar-rules-v1`. Sin E/S ni IA. Cada afirmación de la ficha lleva su naturaleza (hecho, estimación o hipótesis) y sus referencias. |
| Migración `20261225000000_radar` | `opportunities.rule_key` (único), `last_detected_at`, `stale_since` y `scoring_run_id`. Tabla `scoring_runs`. RPC internas (sólo `service_role`): `radar_begin` (bloqueo y abandono a los 15 min), `radar_context`, `radar_apply` y `radar_finish`. RPC de lectura para el admin: `radar_overview` y `opportunity_detail`, con las fuentes resueltas hasta la observación o la ejecución. Además, el versionado ya no crea versiones por cambios sólo de contabilidad. |
| Edge Function `scoring` | Bundle de 28,6 kB, con zod como `npm:zod@4.6.7`. Autorización: secreto de cron o JWT de un admin. Valida cada candidata contra el contrato `Opportunity` antes de escribir. Si ya hay un cálculo en curso, responde 409. |
| Programación | `citypulse.invoke_scoring()` y el trabajo `citypulse-radar`, los martes a las 05:37 UTC: después de la ingesta del Registro de Turismo del martes y del OSM del lunes. |
| Avisos | `new_opportunity` una sola vez por `rule_key`; `update_error` con deduplicación `scoring:error`. |
| Web `/radar` | Último cálculo con «Recalcular ahora» y la lista de pares no evaluados con su motivo. Filtros por ciudad, categoría, estado y «Ya no detectadas». Tarjetas con 4 barras («sin datos» en lugar de ceros). La ficha muestra los 13 campos, el desglose de cada puntuación (entradas y entradas que faltan), las fuentes, los competidores y el cambio de estado (abierta, descartada o archivada). |

## 2. Comprobado

| Prueba | Resultado |
|---|---|
| Contexto real (`radar_context`) | Nerja: población 21.693 (2026) frente a 21.018 (2021), 26.480 plazas, cobertura OSM estimada 0,55 (65 de 118 alojamientos reglados). Torrox: 22.523 frente a 18.937, 12.649 plazas, cobertura 0,44 (7 de 16). |
| Ejecución real | 22 pares evaluados, 2 no evaluados (ocio y cultura en ambos municipios: 8 elementos, por debajo del mínimo de 10). **2 candidatas**: `R1:nerja:personal_services` (demanda 67, competencia 25, potencial 71, evidencia 19) y `R1:nerja:sport` (competencia 24, potencial 72, evidencia 19). Las dos están en «evidencia insuficiente». La vista previa local con el mismo contexto da exactamente lo mismo. |
| Idempotencia | Segunda ejecución: 2 sin cambios, 0 puntuaciones nuevas, 0 versiones, 0 avisos repetidos. |
| Autorización | Sin sesión → 401. Secreto de cron aleatorio → 401. |
| Pruebas | `npm run check` en verde: dominio 22, conectores 25 y web 57 pruebas, más tipos, lint y build. Las pruebas web del radar usan datos sintéticos: filtros, «sin datos», los 13 campos, fuentes, cambio de estado, recálculo y estado vacío. `npm run db:test` en verde, incluidas las comprobaciones 12a–12f (contexto, aplicación, idempotencia, «ya no detectada» y reaparición, lectura del admin, veto a no admins). |
| Asesores Supabase | Seguridad: sólo los avisos informativos esperados (tablas de integración que deniegan todo hasta la Fase 10). Rendimiento: índices aún sin usar. |

Las puntuaciones son **índices ordinales**: un potencial de 71 no significa un 71 % de probabilidad de éxito.

## 3. Pendiente y decisiones

1. **Evidencia insuficiente por diseño.** Comparar Nerja sólo con Torrox (y al revés) es una anécdota. `evidence-v1` multiplica por `min(referencias, 3)/3`, así que con una referencia el máximo es 33, por debajo del umbral de 40. Para obtener categorías útiles hay que añadir municipios de referencia: Frigiliana, Vélez-Málaga, Algarrobo, Almuñécar… El modelo ya es multiciudad: basta con dar de alta la ciudad y programar sus fuentes.
2. **La cobertura OSM es una hipótesis.** Se extrapola la cobertura del alojamiento a todos los sectores. La ficha lo marca como estimación y riesgo.
3. **El despliegue de `scoring` no es byte a byte el bundle del repositorio.** Se desplegó con los comentarios recortados, pero es funcionalmente equivalente. El próximo despliegue desde `supabase/functions/scoring/index.ts` lo igualará.
4. **Sin verificación con sesión real del administrador.** Depende de los pasos manuales de la Fase 3. La interfaz se ha probado con componentes y datos sintéticos, no en el navegador con la sesión real.
5. **Una sola regla.** R1 mide la oferta frente a la población. Faltan reglas con renta, empleo, alquileres o estacionalidad, porque esas fuentes aún no están conectadas (IECA, SEPE y SS pendientes).
