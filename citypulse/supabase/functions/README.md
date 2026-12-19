# Edge Functions (Deno)

Vacío a propósito en la Fase 1: no se incluyen funciones simuladas.

| Función | Fase | Responsabilidad |
|---|---|---|
| `_shared/` | 3 | Cliente `service_role`, validación de JWT del admin, `AIProvider`, utilidades HTTP |
| `connectors/` | 4 | Un módulo por fuente con la interfaz `Connector` (ver `docs/02-arquitectura.md` §2.3) |
| `scoring/` | 5 | Métodos de puntuación deterministas (usa `runScoreMethod` del dominio) |
| `ai-orchestrator/` | 7 | Orquestador Claude + 6 agentes con herramientas de sólo lectura |
| `notify/` | 8 | Reglas de notificación sobre `citypulse.notify()` |
| `api-v1/` | 10 | API interna para JARVIS (clave hasheada + scopes) |

`deno.json` mapea `@citypulse/domain` al paquete compartido. Verificar en la Fase 3 que la CLI
de Supabase empaqueta imports fuera de `supabase/functions`; si no, copiar el dominio a `_shared/`
en un paso previo al despliegue.
