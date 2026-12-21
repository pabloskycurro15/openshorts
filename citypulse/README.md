# CITYPULSE

Plataforma privada de inteligencia territorial para estudiar Nerja y Torrox (Málaga) y formular
hipótesis de oportunidad respaldadas por datos verificables.

> Estado: Fases 1–2 completadas; **Fase 3: infraestructura completada** (faltan 3 pasos manuales del administrador); **Fase 4: parcial** (ingesta real programada de INE —padrón, renta ADRH, ocupación hotelera EOH—, IECA —directorio de establecimientos—, SEPE —paro—, Registro de Turismo y OpenStreetMap —semanal desde el extracto de Geofabrik vía GitHub Actions—; Seguridad Social sin conector porque sólo publica cotas; City Map y Data Center); **Fase 5: completada** (Opportunity Radar con métodos de puntuación v1 deterministas, función `scoring` semanal y fichas con fuentes); **Fase 6: completada** (City Comparator: tabla, mapa, evolución y sectores con la procedencia de cada valor); **Fase 7: retirada** (el asistente IA se eliminó el 2026-12-21: el análisis con IA lo hará JARVIS a través de la API v1); **Fase 8: completada en lo técnico** (informes PDF y centro de avisos); **Fase 9: completada** (PWA instalable y navegación móvil completa); **Fase 10: completada en lo técnico** (E2E, copias con restauración probada, API v1 con claves y auditoría). [Estado final y pendientes](docs/fase-11-cierre.md). **Desde el 2026-12-21: sin inicio de sesión, sin asistente IA y con copia diaria en la rama `citypulse-backups`** ([cambios](docs/fase-12-acceso-abierto.md)). Informes: [Fase 1](docs/fase-01-informe.md) · [Fase 2](docs/fase-02-informe.md) · [Fase 3](docs/fase-03-informe.md) · [Fase 4](docs/fase-04-informe.md) · [Fase 4c](docs/fase-04c-informe.md) · [Fase 5](docs/fase-05-informe.md) · [Fase 6](docs/fase-06-informe.md) · [Fase 7](docs/fase-07-informe.md) · [Fase 8](docs/fase-08-informe.md) · [Fase 9](docs/fase-09-informe.md) · [Fase 10](docs/fase-10-informe.md) · [Métodos de puntuación](docs/07-metodos-puntuacion.md) · [Comparador](docs/08-comparador.md).

## Principios

1. Ninguna cifra sin fuente, fecha y naturaleza (hecho / estimación / hipótesis).
2. Ausencia de datos ≠ ausencia de negocios.
3. Las puntuaciones las calcula código versionado, no la IA; no son probabilidades.
4. El histórico nunca se sobrescribe.
5. Nada aparenta funcionar sin estar conectado.

## Documentación

1. [Análisis de requisitos](docs/01-analisis.md)
2. [Arquitectura y estructura](docs/02-arquitectura.md)
3. [Modelo de datos](docs/03-modelo-datos.md)
4. [Integraciones y API JARVIS](docs/04-integraciones.md)
5. [Dependencias, riesgos y limitaciones](docs/05-riesgos-limitaciones.md)
6. [Plan de entregas](docs/06-plan-entregas.md)

## Desarrollo

```bash
npm install          # desde citypulse/
npm run dev          # frontend en http://localhost:5173
npm run check        # tipos + lint + pruebas + build
npm run db:test      # esquema SQL sobre PostgreSQL 16 + PostGIS efímero (requiere binarios locales)
npm run db:restore-test  # copia → restauración en BD nueva → comparación tabla a tabla
npm run e2e          # Playwright sobre el build de producción con Supabase falso
npm run build:functions  # empaqueta las Edge Functions (main.ts → index.ts)
```

Copias de seguridad: diaria y automática en JSON (`scripts/backup-json.sh` → rama `citypulse-backups`, se restaura con `scripts/restore-json.sh`); completa y manual con `scripts/backup.sh` / `scripts/restore.sh`. Claves de la API: `supabase/scripts/api-client.sql`.

Copia `.env.example` a `web/.env.local` con la URL y la clave pública de Supabase. Los secretos
(Claude, service role) se configuran sólo en Supabase (`supabase secrets set`).

Atribución de datos geográficos: © OpenStreetMap contributors (ODbL).
