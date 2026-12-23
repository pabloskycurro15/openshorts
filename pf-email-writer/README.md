# PF EMAIL WRITER

Agente de PF Digital (id `pf-email-writer`). Recibe las fichas de PF CONTACT RESEARCHER y el servicio que queremos ofrecer, y redacta un borrador de correo (asunto y cuerpo). Una persona lo revisa, lo edita si quiere y lo aprueba. Después se exporta en JSON.

**Nunca envía correos.** También da forma de correo a las respuestas de PF CLIENT SUPPORT (modo soporte, ver abajo). Tampoco hace llamadas, no busca contactos privados, no toca CITYPULSE y no contrata servicios de pago. El envío será trabajo de PF EMAIL SENDER.

Usa Node 22 y no tiene dependencias externas. Los datos se guardan en un archivo SQLite dentro de `DATA_DIR`.

## Qué hace

1. **Recibe negocios.** Pueden venir del Contact Researcher (por su API o pegando su JSON), escritos a mano, o de los ejemplos ficticios.
2. **Redacta un borrador por negocio y servicio.** Se puede hacer de uno en uno o por lotes, en segundo plano. Hay tres formas de redactar:
   - **Plantilla fija** (español e inglés). No es IA: une datos verificados con los textos de `agencia.json`.
   - **Modelo de IA**, de cualquier proveedor, conectado por HTTP (ver más abajo).
   - **A mano**: deja un esqueleto con saludo, firma y baja, y huecos para completar.
3. **Revisión.** Cada cambio crea una versión nueva. Para aprobar hay que indicar la versión revisada. La aprobación queda ligada a esa versión y a su hash. Si después cambia el texto o el destinatario, la aprobación se anula y el borrador vuelve a revisión.
4. **Guarda y exporta** los borradores en JSON.

### Lo que el correo nunca hace

- **No inventa datos.** El destinatario sale solo de los correos que la ficha marca como **confirmados**. Si no hay ninguno, el borrador queda sin destinatario y no se puede aprobar.
- **Solo menciona oportunidades verificadas.** Únicamente las evidencias marcadas como verificadas, y cada una con su fuente. La necesidad que propone CITYPULSE es una hipótesis y no aparece como hecho en el correo.
- **No pone precios si no están configurados.** Si `price` es `null` y el texto menciona una cantidad con moneda, el borrador queda bloqueado.
- **Siempre lleva una forma de darse de baja.** La firma y el texto de baja los añade el agente, aunque el texto lo haya escrito un modelo.
- **Lleva la etiqueta comercial «Publi:» al principio del asunto.** Se puede cambiar en `agencia.json`. El motivo es el art. 20 de la LSSI (ver «Aviso legal»).

### Comprobaciones de cada versión

| Nivel | Qué significa | Ejemplos |
|---|---|---|
| **Bloquea** | No se puede aprobar | Sin destinatario. Quedan `[huecos]` sin rellenar. Falta la baja. Menciona un precio no configurado. |
| **Confirmar** | Solo se aprueba si se marca «Confirmo el destinatario» | El destinatario no es un correo verificado de la ficha. |
| **Aviso** | Se muestra y queda registrado al aprobar | Posible promesa de resultados («garantizamos», «duplicar»…). Da a entender trato previo («como hablamos»…). Enlace, correo o teléfono que no está ni en la ficha ni en los datos de la agencia. Correo largo. Negocio ficticio. |

Las comprobaciones son filtros de texto: ayudan, pero no sustituyen leer el correo antes de aprobarlo.

## Cómo iniciarlo

```bash
cd pf-email-writer
cp .env.example .env               # ajusta lo que necesites
cp agencia.example.json agencia.json   # y rellena los datos de PF Digital (ver abajo)
npm start                          # http://127.0.0.1:8791
```

Si no hay `agencia.json`, se puede probar igualmente: «Cargar ejemplos ficticios» usa una agencia inventada (`fixtures/agencia-ficticia.json`). Los negocios reales necesitan `agencia.json`.

## Cómo configurarlo

### `agencia.json`: datos de PF Digital y servicios

- `name`, `senderName`, `senderRole`, `email`, `phone`, `website`: aparecen en la firma.
- `services`: el catálogo. Cada servicio tiene:
  - `id`: el que usan JARVIS y la interfaz;
  - `name` y `description`, por idioma;
  - `price`: texto o `null`;
  - `nextStep`: opcional, el siguiente paso que se propone.
- `optOut`: el texto de baja de cada idioma.
- `commercialLabel`: dónde va la etiqueta comercial (`asunto`, `cuerpo` o `ninguno`) y su texto.

Mientras quede algún texto `[entre corchetes]`, los borradores saldrán con ese hueco y no se podrán aprobar. El archivo se relee en cada uso: no hace falta reiniciar después de editarlo. No se sube a GitHub (`.gitignore`).

### `.env`

| Variable | Para qué |
|---|---|
| `PORT`, `HOST` | Dónde escucha. Con un `HOST` distinto de local, `AGENT_TOKEN` es obligatorio. |
| `AGENT_TOKEN` | Token de acceso a la API y a la interfaz. |
| `AGENCY_FILE` | Ruta de `agencia.json`. |
| `CONTACT_RESEARCHER_URL`, `CONTACT_RESEARCHER_TOKEN` | Para importar las fichas directamente del Contact Researcher. |
| `MODEL_ENDPOINT`, `MODEL_TOKEN` | Modelo de IA principal (opcional). |
| `API_RATE_LIMIT` | Peticiones por minuto y cliente en `/v1` (240 por defecto). |

## Modelo de IA (cualquier proveedor)

El agente no depende de ningún proveedor. Llama a un endpoint HTTP genérico:

```
POST <endpoint>
Authorization: Bearer <token>        (si se configuró)
{ "task": "write_email", "agent": "pf-email-writer",
  "input": { "language": "es",
             "business": { "name", "sector", "city", "web", "socials", "verifiedEvidence": [], "hypotheses": [] },
             "service": { "name", "description", "price", "nextStep" },
             "agency": { "name", "senderName" },
             "rules": [ … ] } }
→ 200 { "subject": "…", "body": "…" }
```

- **Qué ve el modelo.** No recibe el correo del destinatario. Las hipótesis le llegan separadas de las evidencias verificadas.
- **Qué devuelve el modelo.** Devuelve solo el texto principal. La firma y la baja las añade el agente, y después se pasan las mismas comprobaciones que a cualquier otra versión.
- **Si el modelo falla.** No se inventa nada: ese negocio queda en error y se puede repetir con la plantilla o redactarlo a mano.
- **Cómo se asignan modelos (pensado para JARVIS).** Con `PUT /v1/models/{id}` y `{ "endpoint", "label", "tokenEnv" }`. `tokenEnv` es el **nombre** de una variable de entorno que contiene el token. El token nunca pasa por la API ni se guarda en la base de datos. El modelo por defecto se elige con `PUT /v1/models/default`.
- **Delante de un proveedor concreto** (Claude, OpenAI, Gemini, un modelo local…) hace falta un adaptador pequeño que traduzca a este contrato. Ese adaptador no está incluido.

## Cómo probarlo

- **Pruebas automáticas:** `npm run check` (23 pruebas). No necesitan red ni claves; el modelo de IA de las pruebas es falso.
- **A mano:**
  1. «Cargar ejemplos ficticios».
  2. Selecciona los negocios, elige servicio y pulsa «Redactar seleccionados».
  3. En **Borradores**, edita uno, guárdalo y apruébalo.
  4. Exporta el JSON.
  5. En **Historial** está el registro de todo lo que ha pasado.
- **Con el Contact Researcher:**
  1. Arranca los dos agentes.
  2. Pon `CONTACT_RESEARCHER_URL=http://127.0.0.1:8790` y su token en el `.env` del Writer.
  3. Pulsa «Importar de PF CONTACT RESEARCHER». Puedes indicar una tarea concreta o dejarlo vacío para traer todas las fichas.

## API

Autenticación: `Authorization: Bearer <AGENT_TOKEN>`. Especificación completa: `GET /openapi.json`. Manifiesto para JARVIS: `GET /agent`.

| Método | Ruta | Qué hace |
|---|---|---|
| POST | `/v1/businesses/import` | `{source: 'contact-researcher', taskId?}` · `{source: 'fichas' \| 'manual', items}` · `{source: 'ejemplos'}` |
| GET · DELETE | `/v1/businesses` · `/v1/businesses/{id}` | Listar negocios · borrar un negocio con sus borradores |
| PUT | `/v1/businesses/{id}/evidences` | Evidencias de la oportunidad. Las verificadas necesitan fuente. |
| POST | `/v1/tasks` | `{serviceId, businessIds \| businesses, language?, generator?: auto\|plantilla\|modelo\|manual, modelId?, force?, requestedBy?}` → `202` con `task_<uuid>` |
| GET | `/v1/tasks/{id}` · `/v1/tasks/{id}/results` | Progreso · borradores de la tarea en JSON |
| GET · PATCH | `/v1/drafts/{id}` | Ver · editar `{recipient?, subject?, body?, baseVersion}`. Cada edición es una versión nueva. |
| POST | `/v1/drafts/{id}/submit` · `approve` · `discard` · `reopen` | `approve` exige `{version}`. Con destinatario no verificado, también `confirmUnverifiedRecipient: true`. |
| GET | `/v1/drafts?status=` · `/v1/drafts/export?status=&ids=` | Listar · exportar en JSON |
| GET | `/v1/drafts/{id}/versions/{n}` | Una versión antigua |
| GET | `/v1/history` | Registro de acciones |
| GET · PUT · DELETE | `/v1/models` · `/v1/models/{id}` · `/v1/models/default` | Modelos de IA |
| POST · GET | `/v1/support/emails` · `/v1/support/emails?ref=` · `/v1/support/emails/{id}` | Modo soporte (ver abajo) |

Estados de un borrador:
- `borrador`: redactado a mano o reabierto.
- `pendiente_revision`: generado o modificado.
- `aprobado`.
- `descartado`.

## Modo soporte (para PF CLIENT SUPPORT)

Añadido el 22/12/2026 con autorización del usuario. Está separado del circuito comercial.

- **Qué hace.** PF CLIENT SUPPORT le pasa:
  - el texto de su borrador de respuesta;
  - el asunto de la consulta;
  - el nombre del cliente;
  - las fuentes: documentación autorizada y lo confirmado por el responsable.

  El Writer devuelve un correo con asunto `Re: …` y la firma de `agencia.json`. Puede usar dos formas:
  - **Plantilla** (por defecto): mantiene el texto y cambia la despedida genérica por la firma de la agencia.
  - **Modelo** (`generator: 'modelo'`): reescribe el texto con el contrato HTTP de siempre, pero con `task: 'write_support_email'`.
- **Sin compromisos inventados.** Bloquea el correo si incluye plazos, promesas, precios o afirmaciones de solución que no estén en las fuentes. También si menciona a otro cliente, pide una contraseña, deja huecos o suena a oferta comercial. Si el texto del modelo tiene un bloqueo, se descarta y se usa la plantilla.
- **No es publicidad.** Una respuesta a la consulta de un cliente no lleva «Publi:» ni texto de baja. Por eso tampoco puede ofrecer servicios: eso sería una comunicación comercial (art. 21 LSSI).
- **Ni destinatario ni aprobación aquí.**
  - No se acepta un campo `recipient`.
  - La aprobación la hace una persona con su clave en PF CLIENT SUPPORT. Allí se vuelve a comprobar el texto.
  - El envío lo hace una persona desde su correo.
- **PF EMAIL SENDER no los ve.** Se guardan en una tabla aparte (`support_emails`) y nunca aparecen en `/v1/drafts` ni en `/v1/drafts/export`. Siempre llevan `readyToSend: false`.
- En el panel, la pestaña «Soporte» los muestra solo para consulta.

## Conexión futura con JARVIS (sin modificar JARVIS)

1. JARVIS lee `GET /agent`. Ahí ve qué hace el agente, los servicios configurados y sus límites.
2. Con la lista de CITYPULSE y las fichas del Contact Researcher, JARVIS crea una tarea: `POST /v1/tasks` con `{serviceId, businesses: [fichas], requestedBy: 'jarvis'}`.
3. Consulta `GET /v1/tasks/{id}` hasta que el estado sea `completado`, `parcial` o `error`, y recoge `GET /v1/tasks/{id}/results`.
4. Te pasa los borradores. **La aprobación debería hacerla siempre una persona.** JARVIS puede llamar a `approve` en tu nombre solo si tú se lo dices, con la versión que te ha enseñado.
5. Opcional: JARVIS registra su modelo con `PUT /v1/models/jarvis`.

## Conexión futura con PF EMAIL SENDER

El Sender debería leer `GET /v1/drafts/export?status=aprobado` y, antes de enviar cada borrador:
- enviar solo los que tengan `readyToSend: true`. Eso significa que están aprobados, que la aprobación es válida y que no son ejemplos;
- recalcular `sha256(JSON.stringify({recipient, subject, body}))` y comprobar que coincide con `approval.hash`. Si no coincide, no se envía;
- llevar su propia lista de bajas (las respuestas «BAJA») y consultarla antes de cada envío;
- respetar los límites de envío y la normativa (ver el aviso).

## Aviso legal (LSSI y RGPD)

En España, la LSSI (art. 21) **prohíbe enviar comunicaciones comerciales por correo electrónico que no se hayan solicitado ni autorizado**. La AEPD la aplica también a los correos de empresas, incluidos los genéricos como `info@`. El art. 20 exige identificar el mensaje como publicidad («publicidad» o «publi» al comienzo) y al remitente.

Este agente redacta, pero **decidir si se puede enviar es tuyo**: antes de activar PF EMAIL SENDER, consúltalo con un asesor. Otras vías más seguras son:
- usar el borrador como guion para una llamada o una visita;
- usar el formulario de contacto del negocio;
- escribir solo a quien lo haya pedido.

## Limitaciones y pendientes

- **Plantilla fija** solo en español e inglés. Para otros idiomas hace falta un modelo o redactar a mano.
- **No incluye adaptador** para ningún proveedor de IA concreto: el contrato HTTP está definido, pero el adaptador está por hacer.
- **Comprobaciones por patrones de texto**: detectan lo habitual, no todo.
- **Base de datos local (SQLite)**: hace falta disco persistente y una sola instancia.
- **Sin limpieza automática** de borradores antiguos todavía.
- **Lista de bajas**: no existe aquí. Corresponde al Sender.
