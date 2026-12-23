# PF MARKETING

Departamento de marketing de **PF Digital**. Es un agente independiente que se integrará en JARVIS. Prepara estrategias y campañas para PF Digital y sus clientes: cada recomendación lleva su porqué y cada resultado se puede medir.

> **Prepara; no publica.** PF MARKETING no publica anuncios ni contenidos, no envía comunicaciones y no gasta dinero. Todo eso necesita la **clave de la persona responsable**. Aprobar tampoco publica: deja el contenido listo para que lo haga una persona, o JARVIS con su permiso.
>
> **No inventa.** Las métricas, los testimonios, los resultados, los datos de clientes y los volúmenes de búsqueda nunca se rellenan. Lo que falta queda como pregunta para el cliente o como `[MARCADOR]`, y un marcador sin completar impide pedir la aprobación.

## Cómo funciona

```
JARVIS / PF COMMERCE ── cliente + briefing ──▶ PF MARKETING
                                               │ análisis del briefing (reglas) + preguntas por lo que falta
                                               │ estrategia · SEO local y de contenido · KPI · calendario editorial
                                               │ borradores (plantillas; modelo solo si se activa y hay presupuesto)
                                               │ comprobaciones: límites, afirmaciones, testimonios, cifras sin fuente, LSSI
PF DESIGN / Investigación ◀─ encargos (GET /v1/handoffs, los reparte JARVIS)
PF QUALITY ◀──────────── revisión de cada borrador (llamada directa)
persona ── clave ──▶ autoriza publicación, envío o gasto (nunca lo ejecuta el agente)
persona / JARVIS ── publica y lo registra ──▶ POST /v1/drafts/{id}/published
métricas reales (manual o CSV) ──▶ comparación con objetivos ──▶ informe (hechos · estimaciones · hipótesis)
PF PROJECT MANAGER ◀──── proyecto de producción de la campaña (opcional, llamada directa)
```

## Funcionalidades

| Requisito | Cómo lo hace |
|---|---|
| Analizar briefing, público y objetivos | Reglas deterministas. Detectan el objetivo (reservas, contactos, ventas, tráfico, marca, comunidad, fidelización), el sector, la zona, los canales, el presupuesto, las fechas («del 01/03/2027 al 31/03/2027», «durante 6 semanas», «en marzo»), los objetivos numéricos («40 reservas») y los servicios. Cada dato se guarda con su fuente («deducido del briefing», «indicado al crear la campaña»). Lo que falta se convierte en **preguntas para el cliente**. |
| Investigar competidores con fuentes autorizadas | (1) Datos que aporta el usuario o el **agente de Investigación**: cada uno es hecho, estimación o hipótesis, y un hecho necesita fuente. (2) La **página pública** que se indique: una sola URL, solo si su `robots.txt` lo permite, con agente identificado, tamaño limitado y sin datos personales. No rastrea webs enteras ni usa buscadores sin API. «No se ha visto» no significa «no existe». |
| Estrategias de contenido | Pilares por sector, canales según el objetivo y la frecuencia, embudo, tono, riesgos y supuestos. Cada punto lleva su porqué y su tipo (recomendación, estimación o hipótesis). Sin presupuesto no se proponen anuncios de pago, y se dice por qué. |
| Calendario editorial | Reparte las publicaciones por semana y canal entre las fechas de la campaña, rotando los pilares. Cada publicación puede generar su borrador. |
| Textos para redes y anuncios | Plantillas para Instagram, Facebook, TikTok, LinkedIn, X, Perfil de Empresa de Google, Google Ads (títulos de 30 y descripciones de 90 caracteres), Meta Ads, email y blog. Comprobaciones automáticas: límites del canal, superlativos y promesas («el mejor», «garantizado», «100 %»), testimonios, **cifras sin fuente**, marcadores sin completar, baja y remitente en emails (LSSI arts. 20–22), aviso de publicidad sanitaria. |
| Posicionamiento local y SEO de contenido | Lista de tareas del Perfil de Empresa de Google, NAP coherente, reseñas sin incentivos, páginas por servicio y zona, ideas de palabras clave como **hipótesis sin volumen** (hay que verificarlas en Search Console o en el Planificador) y artículos propuestos. |
| Indicadores de rendimiento | Por objetivo (reservas, coste por resultado, CTR, ROAS, alcance, interacción, apertura…). El objetivo numérico solo existe si lo da el cliente o lo fija una persona. Sin presupuesto no se miden costes de anuncios. |
| Analizar métricas aportadas | Solo las que aporta el usuario, a mano o por CSV (`fecha;canal;metrica;valor;fuente`), siempre con su fuente. Calcula CTR, CPC, CPL, CPA, conversión, interacción, ROAS y apertura solo si existen los dos datos. |
| Comparar con objetivos | Cumplido, en camino, por debajo, sin objetivo o sin datos. «En camino» significa que, al ritmo actual, la proyección lineal llega al objetivo; esa proyección se marca como **estimación**. |
| Informes de campaña | JSON (`/report`) y texto (`/report.txt`) con secciones separadas: **hechos** (con fuente), **estimaciones** (cálculos y proyecciones), **hipótesis**, indicadores, recomendaciones, fuentes y preguntas pendientes. |
| Fuentes y hechos frente a estimaciones | Tabla `sources` (briefing, métricas, webs, competidores) con fecha de consulta. Cada recomendación y cada dato lleva su tipo. |

## Panel

`http://127.0.0.1:8796`, con diseño oscuro y acento naranja. Pestañas:

- **Panel:** campañas, pendientes de aprobación, próximos 7 días, borradores por estado e indicadores por debajo del objetivo. Exportaciones JSON y CSV.
- **Clientes:** alta manual (solo datos del negocio) e importación desde PF COMMERCE.
- **Campañas:** nueva campaña desde un briefing y listado.
- **Campaña:** briefing, hechos, preguntas, estrategia, SEO, indicadores, borradores, competidores, fuentes, aprobaciones e historial.
- **Calendario editorial:** vista mensual; al pulsar una publicación se genera o se ve su borrador.
- **Borradores:** editar, enviar a PF QUALITY, pedir aprobación y registrar la publicación.
- **Métricas y objetivos:** alta manual, CSV, totales (hechos), cálculos (estimaciones) y desglose por canal.
- **Encargos:** solicitudes para PF DESIGN y el agente de Investigación.
- **Aprobaciones:** publicación, envío y gasto, todos con clave.
- **Costes e integraciones:** modelos, presupuesto, conexiones y registro.

## Estados

- **Campaña:** preparada → en curso → finalizada (o cancelada, con clave). Para empezar necesita estar aprobada.
- **Aprobación de campaña:** sin enviar → pendiente → aprobada o rechazada. Con presupuesto es una autorización de **gasto** por el importe.
- **Borrador:** borrador → en revisión (PF QUALITY) → revisado → pendiente de aprobación → aprobado → publicado (lo registra una persona). Si se edita, sube la versión y se anula cualquier aprobación pendiente. Si PF QUALITY está conectado, solo se aprueba **la versión que revisó**.

## Integraciones

| Agente | Cómo | Estado |
|---|---|---|
| **JARVIS** | Lee `/agent`, `/v1/status/events` (o SSE) y `/v1/handoffs`. Si `JARVIS_URL` está definido, recibe avisos en `POST /v1/agent-results` (autorización pedida, informe final). **Esa ruta es una suposición** hasta conocer la API de JARVIS. | sin cambios en JARVIS |
| **PF QUALITY** | Llamada directa: `POST /v1/reviews` (workType `diseno` o `email`) y consulta cada `SYNC_SECONDS`. Las nuevas versiones van en la misma cadena (`chainId`). | API conocida |
| **PF PROJECT MANAGER** | Llamada directa: `POST /v1/projects` crea el proyecto de producción de la campaña. | API conocida |
| **PF COMMERCE** | Llamada directa: `GET /v1/opportunities?q=` para importar un cliente (nombre, sector y municipio). | API conocida |
| **PF DESIGN** | Encargo `creatividades` en `/v1/handoffs`. | PF DESIGN y PF RESEARCH leen aquí sus encargos: basta con darles `MARKETING_URL` |
| **Agente de Investigación** | Encargo `investigacion_competidores`. Devuelve `POST /v1/handoffs/{id}/complete {result: {competitors: [{name, website, findings: [{text, type, source}]}]}}`. | igual que PF DESIGN |

Ningún otro agente se ha modificado.

## Eventos para JARVIS HQ

Cada cambio publica `{agent_id: "pf-marketing", task_id: <id de campaña>, status, current_activity, progress, started_at, updated_at}`.

- Estados: `disponible`, `preparando`, `revisando`, `esperando`, `analizando`, `completado`, `error`.
- Se leen en `GET /v1/status/events?since=` o en tiempo real con `GET /v1/status/stream` (SSE).
- El progreso es real: estrategia, calendario, borradores aprobados, aprobación de la campaña y lanzamiento.

## Modelos y costes

- **Por defecto, solo plantillas (coste 0).** Un modelo se usa si `USE_MODELS=true`, si hay una clave de API y si el presupuesto diario o mensual es mayor que 0.
- **Configurables:** Claude (Opus, Sonnet o Haiku), GPT, Gemini u Ollama local, en el orden que se elija (`MKT_MODEL_PRIMARY` y `MKT_MODEL_FALLBACK`, o `modelos.json`). No depende de un solo proveedor.
- **Límites:** presupuesto diario y mensual, presupuesto por tarea (`MODEL_BUDGET_TASK_USD`) y llamadas por tarea (`MODEL_MAX_CALLS_TASK`). Un modelo con precio desconocido no se usa, porque no se podría controlar el gasto.
- **Mismas comprobaciones:** el texto del modelo pasa las mismas validaciones que la plantilla. Si inventa una cifra, se marca como «cifra sin fuente» y no se puede aprobar.
- Una suscripción a la app de Claude, ChatGPT o Gemini **no** incluye su API.

## Puesta en marcha

```bash
cd pf-marketing
cp .env.example .env          # ajusta lo que necesites; no subas .env
npm install                   # sin dependencias obligatorias; el SDK de Claude es opcional
npm run autorizador           # persona que autoriza publicaciones, envíos y gastos (solo por consola)
npm start                     # http://127.0.0.1:8796
npm run check                 # sintaxis + 37 pruebas
```

- Con Docker: `docker build -t pf-marketing . && docker run -p 8796:8796 -e AGENT_TOKEN=… -v pfmk:/data pf-marketing`.
- Con `HOST` distinto de 127.0.0.1, el servidor **no arranca** sin `AGENT_TOKEN`.
- El botón **«Cargar ejemplos FICTICIOS [DEMO]»** crea 3 clientes inventados (peluquería, clínica dental y floristería), cada uno con su campaña:
  - Las métricas de la peluquería son inventadas y llevan la fuente «[DEMO] datos ficticios de demostración».
  - La aprobación y el lanzamiento de esa campaña son simulados.

## API (resumen)

`/openapi.json` tiene la especificación completa. Todo lo que está bajo `/v1/` exige `Authorization: Bearer <AGENT_TOKEN>` si está configurado.

| Método | Ruta | Para qué |
|---|---|---|
| GET | `/agent`, `/health`, `/openapi.json` | Manifiesto, estado y especificación |
| POST | `/v1/clients` · `/v1/clients/import-commerce` | Alta de cliente · importar desde PF COMMERCE |
| POST | `/v1/campaigns` | Campaña desde un briefing (`clientId`, `briefing`, `startDate?`, `endDate?`, `budgetEur?`, `drafts?`, `jarvisTaskId?`) |
| GET | `/v1/campaigns/{id}` · `/report` · `/report.txt` · `/results` | Ficha, informe y resultados |
| POST | `/v1/campaigns/{id}/metrics` · `/metrics/csv` · `/kpis` | Métricas aportadas y objetivos |
| POST | `/v1/campaigns/{id}/competitors` · `/competitors/web` | Competidores con fuentes · página pública |
| POST | `/v1/campaigns/{id}/request-approval` · `/status` · `/pm-project` · `/ads` | Aprobación, estado, proyecto en PF PROJECT MANAGER, anuncio |
| GET/POST | `/v1/calendar` · `/v1/calendar/{id}/draft` | Calendario editorial · generar borrador |
| GET/PATCH/POST | `/v1/drafts/{id}` · `/review` · `/review-result` · `/request-approval` · `/published` | Borradores |
| GET/POST | `/v1/handoffs` · `/v1/handoffs/{id}/complete` | Encargos para otros agentes |
| GET/POST | `/v1/authorizations` · `/{id}/approve` · `/{id}/reject` | Aprobaciones (clave) |
| GET | `/v1/export/campaigns.json` · `campaigns.csv` · `drafts.csv` · `calendar.csv` · `metrics.csv` | Exportaciones (CSV con «;» y BOM para Excel) |
| GET | `/v1/status/events` · `/v1/status/stream` | Eventos para JARVIS HQ |

## Seguridad y datos

- **Clave de la persona responsable:** se guarda con scrypt y solo se configura por consola (`npm run autorizador`). Así ni JARVIS ni otro agente con el token pueden aprobar en su lugar. Tras 5 intentos fallidos se bloquea 15 minutos.
- **Clientes:** solo se guardan datos del negocio. Las notas con emails, teléfonos o DNI se rechazan. A los competidores tampoco se les guardan datos personales.
- **Email marketing:** solo a personas que hayan dado su consentimiento, identificando al remitente y con enlace de baja (LSSI arts. 20, 21 y 22). PF MARKETING no envía correos.
- **Sin claves en el código ni en el panel:** van como variables de entorno (`.env` está en `.gitignore`). El panel usa CSP estricta (`script-src 'self'`).
- **Web pública:** solo la URL indicada, sin direcciones locales o privadas, respetando `robots.txt`. Se puede desactivar con `ALLOW_WEB_FETCH=false`.

## Limitaciones de esta versión (v0.1)

- El análisis del briefing usa reglas en español. Un briefing muy libre deja más preguntas que datos, a propósito.
- Las plantillas de textos son un punto de partida: hay que completar los marcadores con información real del negocio y aportar las fotos o vídeos.
- No se conecta a las APIs de Meta, Google Ads, Search Console ni Analytics, ni lee métricas por sí mismo. Esas integraciones de lectura llegarán cuando se decidan, con autorización y sin gasto.
- La ruta de avisos a JARVIS es una suposición porque su API aún no se conoce.
