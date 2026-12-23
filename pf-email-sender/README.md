# PF EMAIL SENDER

Cuarto agente del ecosistema PF Digital (id `pf-email-sender`, puerto 8792).

**Solo hace una cosa:** enviar correos redactados por PF EMAIL WRITER, y solo cuando los han aprobado expresamente
**el usuario y un adulto responsable**, cada uno con su clave personal, sobre exactamente ese destinatario, ese contenido,
ese permiso y esa cuenta de envío.

- No busca destinatarios, no redacta ni cambia mensajes, no envía listas sin revisar ni reintenta solo.
- JARVIS (o cualquier agente con el token de la API) puede **preparar** envíos y consultar resultados. **No puede aprobar**:
  aprobar exige las claves personales, que se escriben en la interfaz y se configuran solo en la consola del servidor.
- Sin cuenta conectada funciona en **modo simulación**: la interfaz lo avisa con un banner morado y todos los resultados
  llevan `simulated: true`. En ese modo no sale ningún correo real.

## Comprobaciones antes de cada envío

Se repiten al preparar, al aprobar y otra vez justo antes de enviar. Si una falla, el envío queda **Bloqueado** con el motivo.

| Comprobación | Código del motivo |
|---|---|
| El destinatario, el asunto y el cuerpo coinciden con la versión aprobada en el Writer (se recalcula su hash sha256) | `contenido_modificado`, `aprobacion_otra_version`, `sin_aprobacion_writer` |
| Hay constancia registrada del permiso del destinatario (art. 21 LSSI) | `sin_permiso` |
| El destinatario no ha pedido la baja | `baja` |
| No se ha enviado ya (mismo borrador o mismo correo) | `duplicado` |
| La cuenta de envío está configurada y autorizada | `cuenta_no_lista`, `cuenta_no_autorizada` |
| Los ejemplos ficticios solo se usan en simulación | `ejemplo` |
| No se supera el máximo de envíos reales del día (`MAX_SENDS_PER_DAY`, 20 por defecto) | `limite_diario` |

Las dos personas aprueban una **huella** (sha256) que incluye destinatario, asunto, cuerpo, versión del borrador, permiso y
cuenta. Si algo cambia, o el envío llega a bloquearse por cualquier motivo, las aprobaciones se anulan y hay que volver a aprobar.

## Estados

`Pendiente de aprobación` → `Aprobado` (las dos personas) → `Enviando` → `Enviado` · `Error` · `Resultado incierto`. Además `Bloqueado`.

- **Enviado** = el proveedor **aceptó** el correo. No significa entregado ni leído. Con Resend, «Consultar» muestra
  el último evento que informa el proveedor (por ejemplo `delivered` o `bounced`); tampoco eso significa «leído».
- **Error** = el proveedor lo rechazó (no salió). «Volver a preparar» exige aprobarlo otra vez.
- **Resultado incierto** = no hubo respuesta clara. **No se reenvía nunca automáticamente.** El botón «Comprobar» pregunta
  al proveedor: si consta, pasa a Enviado; si consta con seguridad que no salió, vuelve a Pendiente (hay que reaprobar);
  si no se puede saber, sigue Incierto. Además, cada envío lleva una clave de idempotencia (`pf-email-sender/<id>`) y Resend
  no duplica un correo con la misma clave durante 24 horas.

## 1. Iniciar el agente

Requisitos: Node.js 22.5 o superior. Sin dependencias que instalar.

```bash
cd pf-email-sender
cp .env.example .env          # en local se puede dejar todo como está (simulación)
npm run aprobadores           # el usuario y el adulto escriben, cada uno, su nombre y SU PROPIA clave (10+ caracteres)
npm start                     # http://127.0.0.1:8792
npm test                      # 32 pruebas, todas en simulación o con un Resend falso
```

La interfaz tiene tres secciones: **Envíos pendientes**, **Historial de envíos** y **Configuración de la cuenta**.

Con Docker: `docker build -t pf-email-sender .` y `docker run -p 8792:8792 -e AGENT_TOKEN=... -v pfes:/data pf-email-sender`;
los aprobadores, con `docker exec -it <contenedor> npm run aprobadores`.

## 2. Prueba controlada en simulación (hazla primero)

1. Configuración de la cuenta → escribe las dos claves → **Autorizar esta cuenta** (la de simulación).
2. Envíos pendientes → **Cargar ejemplos ficticios**. Se crean 4 solicitudes con datos inventados:
   - Tienda Sin Rastro: queda **Bloqueada** porque no tiene permiso registrado (a propósito).
   - Peluquería Sol: lista para aprobar. Aprueba con las dos claves y pulsa «Enviar (simulación)» → Enviado (simulado).
   - Bar La Plaza (`+rechazo@`): el proveedor simulado lo rechaza → Error → «Volver a preparar».
   - Café Duplicado (`+incierto@`): sale Resultado incierto → «Comprobar» → Enviado, sin enviarlo dos veces.
3. Historial de envíos → exporta JSON y CSV (sin cuerpo del mensaje ni credenciales).

## 3. Conectar una cuenta real (Resend)

Se usa la API oficial de Resend. No se guarda ninguna contraseña en el código ni en el repositorio.

1. Crea una cuenta en resend.com y **verifica tu dominio** (registros DNS SPF y DKIM que te indica Resend).
   Sin dominio verificado, Resend rechaza los envíos (error 403).
2. Crea una **API key con permiso solo de envío** («Sending access»), si puede ser limitada a ese dominio.
3. Ponla **solo** en el archivo `.env` del servidor (nunca en el chat, ni en GitHub, ni en la interfaz):
   ```
   EMAIL_PROVIDER=resend
   RESEND_API_KEY=re_...
   SENDER_FROM=PF Digital <hola@tudominio.es>
   SENDER_REPLY_TO=hola@tudominio.es
   ```
4. Reinicia (`npm start`). El banner pasa a naranja: **CUENTA REAL**. La cuenta aparece **sin autorizar**: las dos personas
   tienen que autorizarla con sus claves. Si cambias la clave o el remitente, hay que volver a autorizar.

El plan gratuito de Resend permite un número limitado de correos; este agente no contrata nada.

## 4. Prueba controlada con la cuenta real

1. Usa como destinatario **tu propio correo**, o la dirección de pruebas de Resend `delivered@resend.dev`.
2. En PF EMAIL WRITER, redacta y aprueba un borrador para ese correo y expórtalo (o configura `WRITER_URL`/`WRITER_TOKEN`
   y pulsa «Desde el Writer»).
3. Configuración de la cuenta → registra el permiso de ese correo (por ejemplo «Solicitud expresa: es mi propio correo de pruebas»)
   con la clave del usuario.
4. Revisa la tarjeta (destinatario, asunto, mensaje completo, permiso), aprueba con las dos claves y envía **uno**.
5. Comprueba que llega y que en el Historial figura como Enviado con el ID de Resend; pulsa «Consultar» para ver el último evento.

## 5. Conectarlo más adelante con JARVIS

No se ha modificado JARVIS ni ningún otro agente. Cuando toque integrarlo, JARVIS solo necesita:

- `GET /agent`: qué hace el agente y qué está reservado a las personas. `GET /openapi.json`: todos los endpoints.
- `POST /v1/tasks` con `{ "type": "preparar_envios", "drafts": [ ...items exportados por el Writer... ] }` y
  `Authorization: Bearer <AGENT_TOKEN>`. Devuelve, por borrador, el id del envío y su estado (normalmente
  «Pendiente de aprobación» o «Bloqueado» con los motivos).
- `GET /v1/tasks/{id}` o `GET /v1/sends/{id}` para seguir el estado.
- `POST /v1/suppressions` para registrar una baja si alguien responde «BAJA» (registrarla está permitido a cualquiera).

Las personas aprueban en la interfaz del agente. JARVIS puede avisarles por WhatsApp de que hay envíos pendientes, pero
no puede aprobar en su nombre.

## Aviso legal (LSSI)

En España está prohibido enviar comunicaciones comerciales por correo que no se hayan solicitado o autorizado
expresamente (art. 21 LSSI), salvo a clientes con relación contractual previa para productos o servicios similares.
Cada comunicación comercial debe identificarse como tal (art. 20: «Publicidad» o «Publi» al principio del asunto, que ya
pone el Writer) y ofrecer una forma sencilla de darse de baja. Este agente **no** permite enviar sin registrar la
constancia del permiso, pero la responsabilidad de que ese permiso sea real es de quien lo registra.

## Qué está probado y qué necesita una cuenta real

Probado (32 pruebas automáticas + prueba en navegador, todo en simulación o con un Resend falso):
bloqueo sin permiso, sin aprobación (del Writer y de las dos personas), duplicados, contenido modificado, baja, cuenta sin
autorizar, ejemplos en modo real, límite diario; anulación de aprobaciones por cambios; claves incorrectas y bloqueo tras 5
intentos; el token de la API no aprueba; rechazo → error → reaprobar; incierto → comprobar sin reenviar; petición a Resend
con clave de idempotencia; 5xx → incierto, 4xx → rechazado; ocultación de claves en registros; historial JSON/CSV sin
cuerpo; persistencia; consola de aprobadores.

Necesita una cuenta real de Resend para comprobarse: el envío real, la verificación del dominio, la consulta de un envío
incierto contra la API real (`GET /emails`) y el último evento (`GET /emails/{id}`), y la entregabilidad (spam, rebotes).

## Datos que guarda

En `data/pf-email-sender.sqlite` (SQLite, fuera de Git): las solicitudes de envío con su contenido, aprobaciones, permisos
(correo, tipo, constancia, fecha), bajas **solo como hash** del correo, autorizaciones de cuenta, tareas y un registro de
actividad sin credenciales. Las claves de los aprobadores se guardan con scrypt y sal, nunca en claro.
