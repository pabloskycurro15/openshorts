# PF FINANCE

Departamento de **control financiero interno** de PF Digital, preparado para integrarse en JARVIS.
Registra y analiza ingresos, gastos y costes operativos (proyectos, clientes, modelos de IA y herramientas).

> **Es una herramienta de registro y análisis, no mueve dinero.**
> No hace pagos, compras ni inversiones. No se conecta a bancos y no presenta declaraciones fiscales.
> No contrata servicios. No es contabilidad oficial ni asesoramiento fiscal: el IVA se guarda solo como dato informativo.
> Los informes quedan *pendientes de revisión* hasta que una persona los revisa con su clave.

- Servicio independiente: Node 22, SQLite integrado (`node:sqlite`) y **ninguna dependencia externa**.
- Puerto por defecto: **8797**. Identificador estable: `pf-finance`.
- **No usa modelos de IA.** Todos los importes se calculan de forma determinista, con enteros.

## Funcionalidades

| Qué | Cómo |
|---|---|
| Registrar ingresos y gastos | A mano (panel o API) o importando un CSV. Cada movimiento puede llevar IVA informativo (0, 4, 10 o 21 %), número de factura, vencimiento, contraparte y categoría. |
| Asociar a proyectos y clientes | `projectId`; el cliente se hereda del proyecto. |
| Estados de ingreso | `previsto` → `facturado` → `cobrado` |
| Estados de gasto | `previsto` → `pagado` |
| Margen y resultado por proyecto | Hechos (caja), devengado y previsión, por separado. |
| Costes de IA y herramientas | Categorías `ia`, `herramientas` y `hosting`, más los registros de consumo de modelos de cada agente (USD). |
| Presupuesto frente a real | Por proyecto (coste y venta) y por categoría y mes. |
| Evolución mensual | Por meses; un mes sin movimientos sale como «sin datos», no como 0. |
| Duplicados y desviaciones | Posibles duplicados, sobrecostes, cobros vencidos, importes inusuales y presupuestos superados. |
| Exportar | CSV (`;` + BOM, abre bien en Excel en español) y JSON. |
| Informes para revisión humana | Con trazabilidad, huella SHA-256 y revisión con clave. |
| Historial de cambios | Cada alta, cambio, anulación y cierre se guarda con el antes y el después. |

## Reglas de cálculo (verificables)

- **Dinero en céntimos enteros.** Nunca se usan decimales de coma flotante para sumar.
  - Los consumos de IA se guardan en **micro-USD**.
  - El redondeo es *half-up* y solo se aplica en divisiones (IVA, conversión, porcentajes).
- **Formato de entrada en español** (`src/money.js` › `parseAmount`):
  - `1.234,56` = 1234,56 €
  - `1.234` = 1234 €
  - `12,5` = 12,50 €
  - Se rechazan los importes negativos, el cero, más de 2 decimales y más de 100 M€.
- **USD → EUR solo con el tipo que fijes tú** (`USD_EUR_RATE`, hasta 4 decimales). Sin él, los costes de IA estimados se muestran en USD y **no se suman en euros**. El agente no consulta tipos de cambio por internet.

### Tres capas que nunca se mezclan

| Capa | Fórmula | Qué es |
|---|---|---|
| **Hechos** (caja) | `resultado = cobrado − pagado` | Lo que ha entrado y salido. Margen = resultado / cobrado. |
| **Devengado** | `(facturado + cobrado) − pagado` | Incluye facturas emitidas aún no cobradas. |
| **Previsión** (estimación) | `todos los ingresos − todos los gastos` | Incluye previstos, estimados e IA estimada no sustituida. |

- **Si una capa no tiene movimientos, vale `null`** y se muestra como «sin datos», nunca como 0 €.
- **Mes contable:**
  - Lo cobrado o pagado cuenta en el mes del cobro o pago.
  - Lo previsto, en el mes de su vencimiento (o de su fecha si no tiene vencimiento).
  - Lo facturado, en el mes de la factura.

### Estimaciones marcadas y sin doble conteo

- Un movimiento solo puede ser **estimado** si está `previsto`, y exige `estimateBasis` (en qué se basa la estimación). Se muestra con la etiqueta «estimado».
- **IA:** los registros de consumo (tokens × precio de cada agente) son **estimaciones**.
  - Cuando registras la factura real del proveedor (gasto `ia` cuya contraparte es Anthropic, OpenAI, Google…) para un mes, las estimaciones de ese proveedor y mes quedan **sustituidas** y dejan de sumarse.
  - El mes se toma de `coversMonth`, de la fecha de pago o de la fecha.
- **Lectura de consumo por diferencias:** de cada agente se guarda la última foto del contador.
  - La primera lectura es la línea base.
  - Después solo se registra lo que ha aumentado.
  - Si el contador baja (reinicio), se anota en el registro y no se resta ni se duplica.
- **Envíos de consumo** (`POST /v1/ai-usage`): llevan una `ref` única; un envío repetido no cuenta dos veces.
- **Los costes de PF PROJECT MANAGER no se suman.** Se guardan solo como referencia (`pmRef`); lo que cuenta son los movimientos.

### Duplicados

- **Cuándo se considera posible duplicado:**
  - Mismo tipo e importe.
  - Misma contraparte normalizada (sin S.L., S.A., mayúsculas ni signos), o el mismo concepto si no hay contraparte.
  - Fechas a 3 días o menos.
  - O bien: el mismo número de factura y contraparte.
- **Solo se avisa; nunca se borra nada.** Una persona decide si anula uno de los dos o lo marca como «no es duplicado» (con motivo).
- **Importar un CSV** omite las filas idénticas a un movimiento existente y avisa de los posibles duplicados.

### Avisos

| Aviso | Cuándo salta |
|---|---|
| Sobrecoste | El coste pagado de un proyecto supera su presupuesto. |
| Riesgo de sobrecoste | Lo superaría contando lo previsto y lo estimado. |
| Presupuesto al 90 % | El coste pagado llega al 90 % del presupuesto. |
| Margen negativo | En proyectos cerrados. |
| Sin facturar | Proyecto cerrado con importe por facturar. |
| Cobro vencido | Un ingreso facturado ha pasado su vencimiento. |
| Pago previsto vencido | Un gasto previsto ha pasado su fecha. |
| Sin número de factura | Un ingreso facturado o cobrado no lleva número. |
| Presupuesto de categoría superado | Real o con previsiones. |
| Importe inusual | Más de 3 veces la mediana de su categoría (con al menos 4 movimientos). |

### Integridad

- **Editar:** cada cambio sube la versión y guarda el antes y el después en `changes`.
  - Cambiar el importe o el tipo exige un motivo.
  - Si envías `version` y no coincide, se rechaza (otro cambio llegó antes).
- **Anular** en vez de borrar: el movimiento deja de contar, pero sigue visible con su motivo.
- **Cerrar mes** (solo meses terminados) con la clave de la persona responsable.
  - Después, nada de ese mes se puede crear, cambiar ni anular.
  - Reabrirlo exige la clave y un motivo.
- **Clave de la persona responsable:**
  - Se crea solo por consola: `npm run autorizador`.
  - Se guarda con scrypt.
  - Cinco intentos fallidos la bloquean 15 minutos.
  - El token de la API **no** sirve para cerrar meses ni revisar informes.

## Informes

`POST /v1/reports` (general, de un periodo `YYYY-MM` o de un proyecto) genera un informe con estas partes:

- **Hechos, previsiones y estimaciones**, en secciones separadas.
- Presupuesto frente a real, proyectos, avisos y posibles duplicados.
- **Datos que faltan** (p. ej. «no hay tipo de cambio», «proyecto sin presupuesto», «factura sin número»).
- **Trazabilidad:** los id de los movimientos que suman cada cifra.
- **Huella SHA-256** del contenido; `intact` indica si sigue íntegro.
- Estado `pendiente_revision`. Una persona lo marca como `revisado` o `rechazado` con su clave; rechazar exige una nota.

Se puede descargar en texto (`/v1/reports/{id}.txt`).

## Integraciones (adaptadores, todas opcionales y de solo lectura)

| Con | Variable | Qué hace |
|---|---|---|
| PF PROJECT MANAGER | `PM_URL`, `PM_TOKEN` | `GET /v1/projects` → crea o actualiza proyectos (`budgetEur` → presupuesto de coste). |
| PF COMMERCE | `COMMERCE_URL`, `COMMERCE_TOKEN` | `GET /v1/opportunities?status=ganado` → clientes. |
| Registros de consumo de modelos | `MODEL_USAGE_SOURCES=id=url,…`, `USAGE_SOURCES_TOKEN` | `GET /v1/models` de cada agente (PF MARKETING, PF QUALITY…). Se registran solo las diferencias. `USAGE_SYNC_MINUTES` activa una lectura periódica. |
| Cualquier agente o JARVIS | — | Puede enviar consumos a `POST /v1/ai-usage` y registrar movimientos por la API. |
| JARVIS | `JARVIS_URL`, `JARVIS_TOKEN` | Avisa de informes listos con `POST /v1/agent-results`. **Es una suposición:** todavía no se conoce la API de JARVIS y no se ha modificado. |

PF FINANCE nunca escribe en los otros agentes. No expone la base de datos: JARVIS habla con él solo por la API HTTP con token.

## Eventos para JARVIS HQ

Se publican en `GET /v1/status/events?since=N` y en tiempo real en `GET /v1/status/stream` (SSE). Cada evento lleva estos campos:

```json
{ "agent_id": "pf-finance", "task_id": "mov_… | job_… | rep_… | cierre:2026-11",
  "status": "registrando", "current_activity": "Gasto pagado: Hosting · 19,00 €",
  "progress": 100, "started_at": "…", "updated_at": "…" }
```

Estados posibles: `disponible`, `registrando`, `importando`, `analizando`, `esperando_revision`, `completado` y `error`.

## API

Todas las rutas `/v1/*` exigen `Authorization: Bearer <AGENT_TOKEN>` si hay token. `/health`, `/agent` (manifiesto) y `/openapi.json` (OpenAPI 3.1) son públicas.

| Método | Ruta | Para qué |
|---|---|---|
| GET | `/v1/status`, `/v1/status/events`, `/v1/status/stream` | Estado y eventos |
| GET | `/v1/summary`, `/v1/monthly?from&to`, `/v1/alerts` | Panel, evolución y avisos |
| GET/POST | `/v1/movements` | Listar (filtros `q`, `kind`, `status`, `project`, `from`, `to`, `voided`) y registrar |
| POST | `/v1/movements/csv` | Importar CSV (texto) |
| GET/PATCH | `/v1/movements/{id}` | Ver con historial y cambiar (estado, importe con motivo…) |
| POST | `/v1/movements/{id}/void`, `/v1/movements/{id}/repeat` | Anular con motivo; copiar como previsto al mes siguiente |
| GET/POST | `/v1/projects`; GET/PATCH `/v1/projects/{id}` | Proyectos con margen y presupuesto |
| POST | `/v1/projects/import-pm`, `/v1/clients/import-commerce` | Adaptadores |
| GET/POST | `/v1/clients`; GET `/v1/clients/{id}` | Clientes (sin datos personales) |
| GET | `/v1/duplicates`; POST `/v1/duplicates/dismiss` | Duplicados |
| GET/POST | `/v1/ai-usage`; POST `/v1/ai-usage/sync`; GET `/v1/ai-costs` | Consumo y costes de IA |
| GET/POST | `/v1/budgets`; DELETE `/v1/budgets/{id}` | Presupuestos por categoría y mes |
| GET | `/v1/months/closed`; POST `/v1/months/close`, `/v1/months/reopen` | Cierres (con clave) |
| GET/POST | `/v1/reports`; GET `/v1/reports/{id}`, `/v1/reports/{id}.txt`; POST `/v1/reports/{id}/review` | Informes |
| GET | `/v1/changes`, `/v1/jobs`, `/v1/stats`, `/v1/logs` | Historial y registro |
| GET | `/v1/export/all.json`, `movements.json`, `movements.csv`, `projects.csv`, `monthly.csv`, `ai-usage.csv` | Exportar |
| POST | `/v1/demo/load` | Cargar los datos FICTICIOS |

### CSV de importación

El separador es `;` (también se acepta `,`) y los importes van en formato español.

- **Columnas obligatorias:** `fecha`, `tipo` (ingreso/gasto), `importe` y `concepto`.
- **Columnas opcionales:** `estado`, `iva`, `vencimiento`, `fecha_pago`, `contraparte`, `categoria`, `factura`, `proyecto` (id o nombre exacto), `estimado` (sí/no) y `base_estimacion`.
- Las filas con errores se devuelven con su número de línea; las demás se importan.

## Datos de demostración

- El botón «Cargar datos FICTICIOS [DEMO]» (o `POST /v1/demo/load`) crea 3 clientes y 3 proyectos inventados, con sus movimientos, consumos de IA y presupuestos.
- Todo lleva `[DEMO]` y la marca `example`, y sus fechas son relativas al día de hoy.
- Incluye a propósito un cobro vencido, un riesgo de sobrecoste, un duplicado, una estimación y una factura de IA que sustituye las estimaciones de su mes.
- **Sus importes son inventados**: no representan a PF Digital.

## Instalación

```bash
cd pf-finance
cp .env.example .env        # ajusta lo que necesites
npm run autorizador         # persona responsable y clave (mínimo 10 caracteres)
npm start                   # http://127.0.0.1:8797
npm run check               # sintaxis + pruebas
```

- **Docker:** `docker build -t pf-finance . && docker run -p 8797:8797 -e AGENT_TOKEN=... -v pffin:/data pf-finance`.
- Con `HOST` distinto de 127.0.0.1, **no arranca sin `AGENT_TOKEN`**.

## Pruebas

```bash
npm test
```

- `test/money.test.js` y `test/ledger.test.js`: importes, redondeos, totales, estimaciones, sustitución de IA, duplicados y avisos.
- `test/agent.test.js`: historial, versiones, anulación, cierres con clave, CSV, sincronización por diferencias, informes con huella, adaptadores falsos y demo.
- `test/server.test.js`: API con token, exportaciones, SSE, CSP, límite de peticiones, arranque seguro y consola.

## Limitaciones conocidas

- **Moneda:** solo euros, más USD para el consumo de modelos. No hay multimoneda general.
- **Sin conexión bancaria** (decisión de diseño). Para conciliar, exporta el CSV del banco y súbelo tras revisarlo.
- **IVA solo informativo:** no hay modelos tributarios ni libros oficiales.
- **Coste de IA:** depende de que cada agente configure bien sus precios por token. Por eso sigue siendo una estimación hasta que llega la factura real.
- **JARVIS:** el aviso a JARVIS es una suposición hasta conocer su arquitectura.
