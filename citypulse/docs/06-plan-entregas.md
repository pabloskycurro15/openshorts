# 6. Plan de entregas verificables

Cada fase termina con: `npm run check` y `npm run db:test` en verde, informe en `docs/fase-XX-informe.md` (hecho / comprobado / pendiente) y actualización del estado en `web/src/modules/registry.ts`. Un módulo no pasa a `done` sólo con interfaz.

| Fase | Entrega | Criterio de aceptación (verificable) |
|---|---|---|
| **1** Arquitectura y estructura | Documentación, monorepo, contratos de dominio, esquema SQL con RLS e histórico, shell web | Tipos, lint, pruebas (dominio, web, esquema) y build en verde ✅ |
| **2** Sistema visual y dashboard | Tokens, componentes (tarjeta de indicador con procedencia, estado vacío, insignia hecho/estimación/hipótesis, gráficos Recharts), layout del dashboard | Pruebas de componentes; ningún componente acepta un valor sin `nature` + fuente; el dashboard muestra "sin datos" hasta Fase 4 ✅ |
| **3** Supabase, auth y BD | Proyecto Supabase, migraciones aplicadas, login del admin, página de estado con comprobaciones reales | Login funciona; usuario no admin no ve datos (prueba contra Supabase real); `get_advisors` sin alertas de seguridad |
| **4** Mapas y conectores | Conectores OSM, INE padrón, IECA, (SEPE, SS, RTA según licencias); programación pg_cron; Data Center; City Map con capas y filtros | Ejecuciones reales registradas en `ingestion_runs`; datos visibles en el mapa con ficha y procedencia; reejecución idempotente; cobertura OSM por sector calculada — 🟡 parcial: INE (padrón, renta ADRH, EOH), IECA, SEPE, OpenRTA y OSM reales e idempotentes ([informe](fase-04-informe.md), [4c](fase-04c-informe.md)); Seguridad Social sin conector a propósito (sólo publica cotas); falta la verificación con sesión real |
| **5** Opportunity Radar | Métodos de puntuación v1 documentados, función `scoring`, generación de candidatos por reglas, fichas completas, filtros | Pruebas unitarias de cada método; casos `insufficient_data`; ficha con los 13 campos — ✅ técnico: función `scoring` programada y probada con datos reales; con 2 municipios toda candidata queda en «evidencia insuficiente» hasta añadir referencias ([informe](fase-05-informe.md), [métodos](07-metodos-puntuacion.md)) |
| **6** City Comparator | Comparativas con gráficos, tablas y mapas | Cada valor enlaza a su observación y fuente — ✅ técnico: tabla, mapa, evolución y sectores con ficha de procedencia en cada valor ([informe](fase-06-informe.md), [método](08-comparador.md)) |
| **7** IA central y agentes | Orquestador + 6 agentes con herramientas, asistente con *streaming*, historial | Respuestas citan registros existentes (prueba automática de que cada `ref` existe); ejecución registrada con uso |
| **8** Informes y notificaciones | PDF de oportunidad, comparación, sector, territorio, investigación; centro de avisos | PDF con gráficos, fuentes y fechas guardado en Storage; avisos sin duplicados |
| **9** PWA y móvil | Manifest, service worker, instalación, ajustes responsive | Lighthouse PWA instalable; navegación inferior en móvil |
| **10** Pruebas y JARVIS | E2E Playwright, copias de seguridad, API `v1` con scopes y auditoría, OpenAPI | E2E en verde; pruebas de autorización de la API; restauración de copia probada |
