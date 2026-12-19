# 2. Arquitectura

## 2.1 Vista general

```
                 ┌──────────────────────────────────────────────┐
  Navegador /    │  Frontend React + TS (Vite, PWA) — Vercel    │
  PWA móvil  ───▶│  MapLibre · Recharts · generación PDF        │
                 └───────────────┬──────────────────────────────┘
                                 │ supabase-js (JWT del admin, RLS)
                                 ▼
┌────────────────────────────────────────────────────────────────────┐
│ Supabase                                                           │
│  Auth (1 admin) · PostgreSQL 15+/PostGIS · Storage privado        │
│  RLS en todas las tablas: lectura sólo admin; escritura de datos   │
│  sólo service_role                                                 │
│                                                                    │
│  Edge Functions (Deno, TypeScript, service_role):                  │
│   ├─ connectors/*     ingesta por fuente (programada con pg_cron)  │
│   ├─ ai-orchestrator  Claude + 6 agentes con herramientas sobre BD │
│   ├─ scoring          cálculo determinista de puntuaciones         │
│   ├─ notify           reglas de notificación (deduplicadas)        │
│   └─ api-v1           API interna para JARVIS (clave + scopes)     │
└──────────┬──────────────────────────────┬──────────────────────────┘
           │ HTTPS                        │ HTTPS (clave en secretos)
           ▼                              ▼
  INE · IECA · Junta · SEPE ·        Anthropic Claude API
  Seguridad Social · OSM (Overpass)  (proveedor intercambiable)
```

### Por qué así

- **Supabase como único backend** (requisito). Evita un servidor propio: la lógica privilegiada vive en Edge Functions con `service_role`; el navegador sólo lee con el JWT del administrador bajo RLS.
- **PostGIS** para consultas espaciales reales (densidades por zona, distancias a competidores, mapas de calor por rejilla) en la BD, no en el navegador.
- **Paquete de dominio compartido** (`packages/domain`, Zod, TypeScript fuente sin build): los mismos contratos validan en el frontend y en Edge Functions (Deno resuelve `zod` mediante el `import map` de `supabase/functions/deno.json`).

## 2.2 Estructura de carpetas

```
citypulse/
├── package.json               workspaces npm + scripts globales (check, test, db:test)
├── .env.example               variables públicas y lista de secretos (sin valores)
├── docs/                      análisis, arquitectura, datos, integraciones, riesgos, plan, informes de fase
├── packages/
│   └── domain/                contratos compartidos (Zod) + lógica pura testeada
│       └── src/
│           ├── provenance.ts  naturaleza del dato y procedencia obligatoria
│           ├── city.ts        ciudades semilla verificadas (sin cifras)
│           ├── source.ts      catálogo de fuentes, frecuencia efectiva
│           ├── taxonomy.ts    taxonomía sectorial + mapeo OSM
│           ├── establishment.ts, indicator.ts
│           ├── opportunity.ts ficha de 13 campos, Claim
│           ├── scoring.ts     puntuaciones 0–100, insuficiencia de datos, categoría
│           └── agents.ts      contratos orquestador ↔ agentes
├── web/                       frontend React + TS (Vite, Tailwind 4)
│   └── src/
│       ├── app/               shell, navegación (lateral escritorio / inferior móvil)
│       ├── config/env.ts      validación de variables públicas, bloqueo de secretos
│       ├── lib/supabase.ts    cliente (null si no está configurado: nada simulado)
│       ├── modules/registry.ts registro único de módulos y su estado real
│       ├── pages/             páginas
│       └── features/<módulo>/ (desde Fase 2) componentes, hooks y queries por módulo
└── supabase/
    ├── migrations/            SQL versionado (esquema, RLS, triggers de histórico)
    ├── seed.sql               catálogo verificable: ciudades, fuentes, definiciones
    ├── tests/                 pruebas del esquema sobre PostgreSQL+PostGIS efímero
    └── functions/             Edge Functions (Deno)
        ├── deno.json          import map (zod, SDK de Anthropic, supabase-js)
        ├── _shared/           cliente BD, proveedor de IA, auth de API, utilidades
        ├── connectors/        (Fase 4) un módulo por fuente con interfaz común
        ├── ai-orchestrator/   (Fase 7)
        ├── scoring/           (Fase 5)
        └── api-v1/            (Fase 10) API interna JARVIS
```

## 2.3 Sistema de conectores (Fase 4)

Interfaz común (en `_shared/connector.ts`):

```ts
interface Connector {
  sourceId: string                     // debe existir en `sources` con terms_reviewed = true
  fetch(ctx: RunContext): Promise<RawPayload[]>      // descarga; guarda bruto en Storage (hash)
  normalize(raw: RawPayload, ctx): NormalizedRecord[] // valida con Zod del dominio
}
```

Ciclo de cada ejecución: `ingestion_runs` (queued → running) → descarga con `User-Agent` identificable y respeto de cuotas → instantánea bruta en Storage con SHA-256 (si el hash coincide con la última, no se reprocesa) → normalización y validación → *upsert* idempotente por `(source_id, original_id)` (los triggers guardan versiones) → métricas de la ejecución → notificación deduplicada si falla o hay cambios relevantes.

Programación: `pg_cron` + `pg_net` invocan cada conector según `effectiveSyncFrequency()`.

## 2.4 CITYPULSE AI Core (Fase 7)

Decisiones:

1. **Flujo orquestado por código + Claude Messages API con tool use**, ejecutado en una Edge Function. El orquestador (Claude) planifica y asigna tareas (`AgentTask`) a agentes; cada agente es una llamada con **system prompt especializado y un subconjunto de herramientas de sólo lectura** sobre la BD. Los resultados se validan con Zod (`AgentResult`) y se guardan en `agent_results`; un resultado inválido se descarta, no se "repara".
   - *Alternativa considerada:* Claude Managed Agents (Anthropic aloja el bucle). Se descarta en esta fase porque las herramientas necesitan acceso privilegiado a la BD privada de Supabase y queremos que todo el control de datos permanezca en nuestro backend. Se puede reconsiderar si el asistente necesita sesiones largas con ejecución de código.
2. **Herramientas, no conocimiento general.** Herramientas previstas: `query_establishments`, `sector_distribution`, `indicator_series`, `compare_cities`, `nearby_competitors`, `zone_density`, `get_opportunity`, `data_status`. Todas devuelven identificadores de registro, que el modelo debe citar (`Claim.refs`).
3. **Evitar trabajo duplicado:** el plan del orquestador declara `dependsOn`; los resultados de herramientas se cachean por `(tool, argsHash)` dentro de una ejecución.
4. **Las puntuaciones no las produce la IA.** La IA propone oportunidades candidatas con evidencias; la función `scoring` calcula las puntuaciones con métodos versionados.
5. **Proveedor intercambiable:** interfaz `AIProvider { complete(req): Promise<Res> }` en `_shared/ai/`, con implementación Anthropic (SDK oficial `@anthropic-ai/sdk`). Modelo configurable por secreto `CITYPULSE_AI_MODEL` (por defecto `claude-opus-5-5`).
6. **Detalles de la API de Claude a respetar** (verificados para la versión actual del modelo): pensamiento adaptativo siempre activo en Opus 5.5 y control con `output_config.effort` (por defecto `medium`; usar `high` para el orquestador y `low`/`medium` para agentes sencillos); `tool_choice` forzado no está soportado en este modelo, así que se usa `auto` + `strict: true` en las herramientas y salidas estructuradas (`output_config.format`) para los resultados de agentes; *streaming* para respuestas largas; comprobar `stop_reason` (incluido `refusal`) antes de leer el contenido; activar el *fallback* del servidor (`fallbacks: "default"`) salvo decisión contraria; caché de prompts para system prompts y definiciones de herramientas estables.
7. **Coste y límites:** presupuesto por ejecución y registro de uso (`agent_runs.usage`).

## 2.5 Seguridad

- Supabase Auth con un único usuario; registro público deshabilitado; la membresía en `app_admins` se asigna manualmente (SQL) y es lo que habilita el acceso.
- RLS forzada en todas las tablas (`force row level security`). `anon` sin privilegios. `authenticated` no administrador no ve nada (probado).
- Escrituras de datos sólo por `service_role` en Edge Functions. El cliente sólo puede: marcar notificaciones leídas, cambiar estado de oportunidades, editar zonas `custom`, ajustes y la revisión de condiciones de fuentes.
- Secretos sólo en `supabase secrets`; nunca en el repositorio ni con prefijo `VITE_`.
- API JARVIS: claves guardadas como hash SHA-256 con prefijo identificable, *scopes* mínimos, log de auditoría inmutable, limitación de tasa.
- Copias de seguridad: las automáticas de Supabase (según plan) + exportación periódica `pg_dump` a almacenamiento externo (Fase 10). Las instantáneas brutas permiten reconstruir datos derivados.
- Datos personales: no se almacenan datos de personas físicas salvo que sean imprescindibles (p. ej. titulares en registros turísticos se descartan en la normalización).

## 2.6 Decisiones registradas (ADR resumidos)

| # | Decisión | Motivo | Coste asumido |
|---|---|---|---|
| 1 | Monorepo npm workspaces (`web`, `packages/domain`) | Contratos compartidos sin publicar paquetes | — |
| 2 | Dominio en TS fuente sin build, `.ts` en imports | Consumible por Vite y Deno sin transpilar | Requiere `allowImportingTsExtensions` |
| 3 | Tablas de sólo inserción para observaciones y puntuaciones | Histórico auditable | Más filas; vista `indicator_latest` para lo vigente |
| 4 | Puntuaciones deterministas en código | Reproducibles, explicables, no alucinables | Requiere diseñar métodos (Fase 5) |
| 5 | Flujo orquestado por código en vez de agentes autónomos | Control, coste y trazabilidad | Menos "autonomía" aparente |
| 6 | OSM como muestra con indicador de cobertura | Evita confundir ausencia de dato con ausencia de negocio | UI más compleja |
| 7 | Tailwind 4 + tokens propios | Sistema visual consistente y ligero | — |
| 8 | Generación de PDF en cliente (Fase 8), copia guardada en Storage | Sin servidor adicional | Gráficos deben renderizarse a imagen |
| 9 | Proyecto en `citypulse/` dentro de este repositorio | Repositorio disponible en esta sesión | Conviene moverlo a un repositorio propio |
