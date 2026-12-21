# Cierre del desarrollo por fases («Fase 11»)

> **Actualización del mismo día:** se retiró el asistente IA y la app pasó a usarse sin inicio de sesión. Los pasos 1, 2, 4 y 5 de la lista de pendientes ya no aplican: la rama se fusionó en `main` y OSM usa OIDC en lugar del secreto. Ver [fase-12-acceso-abierto.md](fase-12-acceso-abierto.md).

Fecha: 2026-12-21. El plan (`06-plan-entregas.md`) define las fases 1–10; **no existe una Fase 11**. Este documento la sustituye como cierre: estado real de cada módulo y lista única de lo pendiente.

## Estado por módulo

Ningún módulo figura como `done` en `web/src/modules/registry.ts`: el criterio es «conectado a datos reales **y probado con una sesión real**», y esa sesión todavía no existe (paso manual 1 de la lista de abajo). Técnicamente todos están implementados, probados y desplegados.

| Módulo | Estado técnico | Lo que falta para «hecho» |
|---|---|---|
| Centro de control | Datos reales | Verificación con la sesión del administrador |
| City Map | Capas reales de OSM, IECA, RTA | Mapas de calor; límite municipal del CNIG |
| Opportunity Radar | Reglas v1 y función semanal | Más municipios de referencia (con 2, todas las candidatas quedan en «evidencia insuficiente») |
| City Comparator | Procedencia de cada valor | Verificación con sesión |
| Asistente IA | Orquestador, 6 agentes y citas verificadas | `ANTHROPIC_API_KEY` y primera prueba real |
| Data Center | Conectores y ejecuciones reales | Verificación con sesión |
| Informes | 5 tipos de PDF, bucket privado | Primer PDF real con sesión |
| Notificaciones | Escaneo diario programado | Verificación con sesión |
| Configuración | Estado real, claves de API | — |
| API v1 (JARVIS) | Probada en producción | Clave de JARVIS y protocolo de análisis |

## Verificación final (2026-12-21)

- `npm run check`: tipos, lint, 188 pruebas unitarias y *build* en verde.
- `npm run db:test`: 52 bloques de pruebas SQL en verde.
- `npm run db:restore-test`: restauración idéntica.
- `npm run e2e`: 15 E2E en verde.
- GitHub Actions (`CityPulse · CI`): check, BD + restauración y E2E en verde en GitHub.
- Supabase: migraciones aplicadas hasta `20261229000200`. Edge Functions `scoring` (redesplegada hoy), `assistant`, `reports` y `api-v1` fijadas a *commits*. Asesores de seguridad: 0 avisos.

## Pendiente (por prioridad)

Ver la lista completa en el mensaje de cierre y en los informes de cada fase. Resumen:

1. **Pasos manuales de la Fase 3** (sólo puede hacerlos el titular): desactivar el registro público en Supabase Auth, crear el usuario administrador, ejecutar `supabase/scripts/grant-admin.sql` y entrar en la web para verificar con una sesión real.
2. **`ANTHROPIC_API_KEY`** como secreto de Edge Functions; después, primera pregunta real al asistente (calidad, latencia y coste sin verificar).
3. **Publicar la web** (HTTPS, *fallback* SPA, `sw.js` sin caché en el CDN) con `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY`.
4. **Copias reales:** programar `scripts/backup.sh` fuera de GitHub, cifrado con `age` (o pasar al plan Pro para tener PITR).
5. **Secreto `CITYPULSE_PUSH_SECRET`** en GitHub (OSM semanal) y fusionar la rama en `main` (los workflows programados sólo se ejecutan desde la rama por defecto).
6. Datos: confirmar las condiciones de uso (sobre todo SEPE), decidir sobre la Seguridad Social, el mapeo sectorial de IECA, más histórico de SEPE, más municipios de referencia, el límite del CNIG, mapas de calor de VUT y colores para nuevas ciudades.
7. JARVIS: crear su clave y definir el protocolo de `POST /v1/analysis`.
