# PF CONTACT RESEARCHER

Agente del ecosistema de IA de **PF Digital** (identificador estable: `pf-contact-researcher`).

Su única misión es recibir negocios de **CITYPULSE** (o importados a mano), buscar sus **datos comerciales públicos** y entregar una **ficha verificada** por negocio. Cada dato de la ficha lleva su fuente y su fecha de consulta.

No envía emails, no llama, no manda mensajes comerciales, no crea propuestas ni webs, no modifica CITYPULSE ni PF Business, no busca datos privados de personas y no contrata nada de pago sin autorización.

Es pequeño a propósito: Node 22, sin dependencias externas, con SQLite incluido en Node y una interfaz de tres secciones.

## Qué hace

1. **Recibe negocios.** Pueden venir de varias formas:
   - De la API v1 de CITYPULSE (`/v1/prospects`, solo lectura).
   - Del CSV que exporta la página «Negocios» de CITYPULSE.
   - De cualquier CSV o JSON con nombre, municipio, dirección, web, etc.
   - Dentro de la propia tarea, que es lo que usará JARVIS.
2. **Investiga cada negocio** en las fuentes activas:

   | Fuente | Tipo | Qué aporta |
   |---|---|---|
   | OpenStreetMap | gratuita, sin clave | Lee **el mismo elemento** del que salió el negocio en CITYPULSE (`node/…`), así que no lo confunde con otro de nombre parecido. Aporta teléfono, correo, web, redes y dirección si están anotados. |
   | Web oficial | gratuita, sin clave | Solo lee webs que otra fuente ha señalado. Primero comprueba que la web **menciona el negocio** (o su teléfono). Después lee como máximo 3 páginas (inicio y contacto) y extrae teléfono, correo, formulario, redes y dirección. Respeta `robots.txt` y espera 1,5 s entre peticiones al mismo sitio. |
   | Google Places | **de pago**, desactivada | Busca el negocio cuando no hay web ni datos en OSM. Solo funciona con clave y con un límite mensual de llamadas mayor que 0. |

3. **Verifica cada dato** con reglas fijas (no hay IA de por medio):
   - **Confirmado:** lo publica la web oficial verificada del negocio, o lo dan al menos dos fuentes independientes con el mismo valor.
   - **Pendiente de verificar:** solo lo da una fuente que no es la web oficial, o lo eligió la IA entre dos candidatos.
   - **Datos contradictorios:** fuentes independientes dan valores distintos y ninguno está confirmado. También se usa cuando hay dos negocios parecidos que no se pueden distinguir.
   - **No encontrado:** ninguna de las fuentes consultadas lo tiene. La ficha dice qué fuentes se consultaron, porque «no encontrado» no significa «no existe».

   Para distinguir negocios de nombre parecido usa el nombre (palabras distintivas), el municipio, la calle y el número, y la distancia, siempre que haya coordenadas.

   CITYPULSE sale de OpenStreetMap, así que sus datos cuentan como la misma fuente que OSM: no pueden confirmarse entre ellos.

4. **Entrega una ficha por negocio**, en JSON y CSV. Cada ficha incluye la identidad del negocio, cada dato con su estado, sus fuentes (URL y fecha), otros valores encontrados, las fuentes consultadas, avisos y la fecha hasta la que sigue vigente.

**Privacidad:**
- Solo se guardan correos de empresa: genéricos (`info@`, `reservas@`…) o con el nombre del negocio. Los que parecen personales (`nombre.apellido@`) se descartan sin guardarse; la ficha solo cuenta cuántos se descartaron.
- Los perfiles personales de LinkedIn (`/in/`) se ignoran.
- No se leen páginas de aviso legal ni de privacidad.

## Cómo iniciarlo

Necesitas Node.js 22.13 o superior.

```bash
cd pf-contact-researcher
cp .env.example .env      # y rellena lo que necesites (ver «Configuración»)
npm start                 # http://127.0.0.1:8790
npm test                  # pruebas automáticas
```

Abre http://127.0.0.1:8790. Para probar sin conexión ni claves, pulsa **«Cargar ejemplos ficticios»**: son cinco negocios inventados de «Villaficticia», con webs `.example`. Salen marcados como *EJEMPLO FICTICIO* y nunca tocan la red.

Los datos se guardan en `data/pf-contact-researcher.sqlite`. Ese archivo no se sube al repositorio, porque contiene datos de contacto.

## Cómo importar 20 negocios de CITYPULSE

1. Crea una clave de CITYPULSE de solo lectura. En el SQL Editor de Supabase de CITYPULSE:
   ```sql
   select public.api_client_create('PF CONTACT RESEARCHER', array['places:read']);
   ```
   Copia la clave (`cp_…`) en `.env` como `CITYPULSE_API_KEY`. La clave solo se muestra una vez.
2. En la interfaz, sección **Negocios pendientes**:
   1. Elige los municipios.
   2. Deja «Cuántos» en 20 y, si quieres, elige una necesidad.
   3. Pulsa **Importar de CITYPULSE**.
   4. Pulsa **Investigar seleccionados**.
3. Para los 20 siguientes, el campo «Desde la posición» se actualiza solo. Vuelve a importar.

Sin clave también puedes hacerlo: exporta el CSV desde la página «Negocios» de CITYPULSE y pulsa **Importar CSV**. Si un negocio llega por las dos vías, no se duplica.

Por API:
```bash
curl -X POST localhost:8790/v1/businesses/import -H 'content-type: application/json' \
  -d '{"source":"citypulse","query":{"cities":"nerja,torrox","limit":20}}'
curl -X POST localhost:8790/v1/tasks -H 'content-type: application/json' -d '{"pendingLimit":20}'
```

## Lotes, progreso y reintentos

- **Lotes:** una tarea admite de 1 a 500 negocios. Se investigan 2 a la vez (`CONCURRENCY`).
- **Progreso:** en la interfaz se actualiza cada 2 s; por API, `GET /v1/tasks/{id}`.
- **Cada ficha se guarda en cuanto termina.** Si el proceso se corta, al volver a arrancar los negocios que estaban «investigando» vuelven a la cola y la tarea sigue.
- **Sin repeticiones:** un negocio con una ficha vigente (90 días por defecto; 30 si usó Google) se marca como «reutilizado» y no se vuelve a consultar. Para repetirlo, marca «Volver a investigar» (`force: true`).
- **Pausar y reanudar:** los negocios en curso terminan y no empieza ninguno más hasta que reanudes.
- **Reintentar fallidos:** solo vuelven a la cola los negocios en «error» o «parcial».
- **Límites:**
  - OSM: 1 petición por segundo.
  - Webs: 1 cada 1,5 s por sitio, 12 s de tiempo máximo y 1,5 MB por página.
  - Un 429 o 503 se reintenta 2 veces, respetando `Retry-After`.
  - Google: cada llamada se cuenta **antes** de hacerla. Si se agota el presupuesto del mes, el negocio queda «parcial» y la tarea sigue.

**Estados de una tarea:** `pendiente`, `investigando`, `completado`, `parcial` y `error`. Si está en pausa, se indica además con `paused: true`.

**Estados de cada negocio dentro de la tarea:**
- `completado`: todas las fuentes respondieron.
- `parcial`: alguna fuente falló, faltó presupuesto o ninguna fuente podía buscarlo.
- `error`: fallaron todas.
- `reutilizado`: tenía una ficha vigente.

## Configuración de las fuentes de búsqueda (`.env`)

| Variable | Para qué |
|---|---|
| `SOURCE_OSM`, `SOURCE_WEBSITE` | `on`/`off`. Activadas por defecto. |
| `GOOGLE_PLACES_API_KEY` | Clave de Google Cloud con «Places API (New)» activada. Ponla solo en `.env`, nunca en el código. |
| `GOOGLE_PLACES_MONTHLY_LIMIT` | Llamadas máximas al mes. **Con 0 está desactivada**: es la autorización de gasto. |
| `FICHA_TTL_DAYS` | Días que una ficha sigue vigente (por defecto 90). |
| `USER_AGENT` | Cómo se identifica el agente ante las webs y OSM. Añade una URL o correo de la agencia si quieres. |
| `CITYPULSE_API_URL`, `CITYPULSE_API_KEY` | Importación desde CITYPULSE. |
| `AGENT_TOKEN` | Token para la API. **Obligatorio** si `HOST` no es local. |
| `MODEL_ENDPOINT`, `MODEL_TOKEN` | Modelo de IA opcional (ver abajo). |

**Google Places, antes de activarla:**
- Revisa el precio actual en la web de Google. Los campos de teléfono y web están en la tarifa más alta de Text Search.
- Revisa también las condiciones de uso: limitan cuánto tiempo se pueden guardar sus datos. Por eso las fichas que la usan caducan a los 30 días como máximo.

## Inteligencia artificial

El agente **no necesita IA**: todas las decisiones son reglas fijas y comprobables. Hay preparada una interfaz independiente del proveedor (`src/models.js`) con un único uso: elegir entre dos candidatos que las fuentes ya devolvieron, cuando las reglas no los distinguen.

- La IA **nunca crea datos**.
- Lo que elige queda como «Pendiente de verificar».
- Si `MODEL_ENDPOINT` está vacío, el caso queda como «Datos contradictorios».

El endpoint puede ser cualquier servicio, por ejemplo uno de JARVIS. Recibe `POST {task:'disambiguate', agent, input}` y debe responder `{choice, reason}`.

## API (para JARVIS)

| Método | Ruta | Qué hace |
|---|---|---|
| GET | `/agent` | Descripción del agente: capacidades, campos, estados, fuentes y límites. Sin token. |
| GET | `/health` | Comprobación de vida. |
| POST | `/v1/businesses/import` | `{source: 'citypulse'|'csv'|'manual'|'citypulse-items'|'ejemplos', …}` |
| GET | `/v1/businesses?state=pendientes|todos` | Negocios importados. |
| POST | `/v1/tasks` | `{businessIds}` o `{businesses:[…]}` o `{pendingLimit:20}`, con `force` y `requestedBy` opcionales. Devuelve `202` con `id` (`task_<uuid>`). |
| GET | `/v1/tasks` · `/v1/tasks/{id}` | Historial y progreso de una tarea. |
| POST | `/v1/tasks/{id}/pause` · `resume` · `retry` | Control de la tarea. |
| GET | `/v1/tasks/{id}/results` · `results.csv` · `logs` | Fichas en JSON o CSV y registro. |
| GET | `/v1/fichas` · `/v1/fichas.csv` · `/v1/fichas/{businessId}` | Todas las fichas. |
| GET | `/v1/status` | Fuentes activas y consumo de las APIs de pago. |
| DELETE | `/v1/businesses/{id}` | Borra todo lo guardado del negocio y lo excluye (`?exclude=false` para no excluir). |
| GET · DELETE | `/v1/exclusions` · `/v1/exclusions/{ref}` | Cuántos negocios están excluidos · quitar una exclusión. |
| POST | `/v1/maintenance/purge` | Ejecuta ya la limpieza por retención. |
| GET | `/openapi.json` | Especificación OpenAPI 3.1 de todo lo anterior. Sin token. |

Autenticación: `Authorization: Bearer <AGENT_TOKEN>`.

Límite: `API_RATE_LIMIT` peticiones por minuto y cliente en `/v1` (240 por defecto; la interfaz abierta consume unas 90). Al superarlo responde `429` con `Retry-After`. Ojo: detrás de un proxy inverso todas las peticiones llegan con la misma IP y el límite pasa a ser global.

## Borrado de datos y retención

- **Borrar un negocio** (botón «Borrar» en la interfaz o `DELETE /v1/businesses/{id}`): elimina su ficha, su registro y su paso por las tareas. Además lo añade a una lista de exclusión para que no vuelva a entrar aunque CITYPULSE lo mande otra vez. La lista guarda solo referencias (id, `est:…`, `node/…`), nunca nombre ni datos de contacto. Sirve para atender una petición de supresión (RGPD).
- **Limpieza automática** al arrancar y cada 24 h:
  - fichas caducadas hace más de 30 días;
  - registros de más de 90 días;
  - tareas terminadas hace más de 180 días;
  - negocios importados que llevan 180 días sin ficha ni tarea.

  Todos los plazos se cambian en `.env`.

## Instalarlo en un servidor (Docker)

```bash
docker build -t pf-contact-researcher .
docker run -d --name pf-contact-researcher -p 8790:8790 \
  -v pfcr-data:/data --env-file .env pf-contact-researcher
```

- El `.env` del servidor debe tener un `AGENT_TOKEN` largo; sin él, el contenedor no arranca (escucha en `0.0.0.0`).
- La base de datos vive en el volumen `/data`: hay que conservarlo entre despliegues.
- Sirve cualquier alojamiento con Docker y disco persistente. Lo ponemos detrás de HTTPS (Caddy, Nginx o el propio alojamiento) antes de abrirlo a JARVIS.
- El contenedor trae un *healthcheck* contra `/health`.

### Cómo se conectará JARVIS

Sin modificar JARVIS, el camino previsto es este:
1. JARVIS lee `GET /agent` para saber qué hace el agente.
2. Crea una tarea con `POST /v1/tasks`, mandando los negocios que le dio CITYPULSE (`format: 'citypulse'`) y `requestedBy: 'jarvis'`.
3. Consulta `GET /v1/tasks/{id}` hasta que el estado no sea `pendiente` ni `investigando`.
4. Recoge `GET /v1/tasks/{id}/results`.

Para eso hace falta:
- Desplegar el agente donde JARVIS lo alcance, con `HOST=0.0.0.0` y un `AGENT_TOKEN` largo.
- Guardar el token en JARVIS como secreto.

Opcionalmente, JARVIS puede ofrecer su modelo en `MODEL_ENDPOINT`.

## Limitaciones conocidas

- **Sin web ni datos en OSM no hay casi nada que confirmar.** Los prospectos de CITYPULSE son justo negocios sin web anotada. En la prueba real (`docs/prueba-real.md`), 13 de 20 quedaron sin teléfono con las fuentes gratuitas. Para ellos hace falta Google Places u otra fuente de pago.
- **Webs que se cargan con JavaScript:** si el contenido no está en el HTML, el agente no puede confirmar la web.
- **Una web compartida por varios negocios** (por ejemplo, un hotel con su restaurante) puede listar redes o correos de otro negocio del grupo. La web cuenta como oficial porque menciona el negocio.
- **Persistencia:** la base de datos es un archivo local (SQLite). En un alojamiento sin disco persistente se pierde al reiniciar, y no admite varias instancias a la vez.
- **El borrado no alcanza las copias:** si haces copias de seguridad del volumen `/data`, un negocio borrado sigue en las copias antiguas hasta que caduquen.
- **SSRF:** se bloquean IP privadas y se valida cada redirección. Un ataque de *DNS rebinding* entre la comprobación y la conexión no está cubierto.
