# Seguridad: qué hay, qué se ha probado y qué no

Este documento no declara el sistema seguro. Recoge controles, la prueba de cada uno y los huecos.
Las pruebas son del propio equipo de desarrollo y en local; **no sustituyen a la auditoría independiente**.

Última ejecución completa (31-12-2026, en local): 110 pruebas de seguridad, 8 de R2, 4 del captcha, 19 recorridos de la PWA,
23 de la app en su versión web y la prueba de restauración, sin fallos. La migración 14 y la web se comprobaron además en el servidor publicado: tope real (120 de 150 escrituras), alta sin consentimiento rechazada y datos idénticos antes y después. La app también compila para iOS y Android, pero no se ha ejecutado en ellos.

## Cómo se protege un dato clínico

1. La app y la PWA hablan con Supabase con la identidad de la persona. No hay clave de servicio en ninguna de las dos.
2. PostgreSQL decide cada lectura y escritura con RLS. Ocultar un botón nunca es el control.
3. Para el equipo, el permiso exige a la vez: cuenta activa, segundo factor superado y sesión viva de menos de 12 horas. Retirar un acceso lo corta en la siguiente petición, aunque el token no haya caducado.
4. Las operaciones delicadas son funciones que vuelven a comprobar el rol. Las internas viven en un esquema que la API no expone.
5. Todo acceso a una ficha, cambio o alta queda en una auditoría que nadie puede editar desde las aplicaciones.

## Controles y evidencia (guía: OWASP ASVS 5.0)

| Área | Control | Prueba automática |
|---|---|---|
| Control de acceso | RLS en todas las tablas; paciente aislado; profesional limitado a quien atiende | `aislamiento.test.mjs` |
| Varias personas en una cuenta | Cada cuenta ve solo sus fichas; no se puede apuntar una ficha ajena ni guardar a nombre de otra; consentimiento por persona; máximo seis; cerrar una no toca a las demás | `familias.test.mjs`, `e2e-pacientes` |
| Premios | El servidor cuenta los días completos y solo entrega lo ganado; la app no puede escribirlo por su cuenta | `familias.test.mjs`, `e2e-pacientes` |
| Cuestionarios y citas | Cada paciente ve y crea solo lo suyo; un cuestionario solo admite signos que existan y con límite diario; una sola petición pendiente; solo el equipo confirma | `clinica.test.mjs`, ambos `e2e` |
| Contenidos | Solo administración los cambia; los borradores no llegan al paciente; texto sin HTML y enlaces solo `https` | `clinica.test.mjs`, `e2e-profesionales` |
| Autenticación | Contraseña de 8+ con letras y cifras, correo verificado, TOTP obligatorio para el equipo | `cuentas.test.mjs`, `e2e-profesionales` |
| Fuerza bruta | 5 fallos en 15 min bloquean contraseña o segundo factor | `cuentas.test.mjs` |
| Enumeración | Registro, acceso y bloqueo devuelven la misma respuesta exista o no la cuenta (el tiempo de respuesta sí difiere: ver huecos) | `cuentas.test.mjs` |
| Sesiones | Revocación inmediata, 12 h máximo, cierre por inactividad, cookies `HttpOnly` y `SameSite=Lax` | `cuentas.test.mjs`, `e2e-profesionales` |
| Altas de equipo | Invitación de un solo uso, con caducidad, atada al correo | `cuentas.test.mjs` |
| Ataque general | Las listas de tablas y funciones se sacan de la base de datos y se prueban todas con identificadores ajenos: sin cuenta, paciente curioso, cuenta sin ficha, equipo sin segundo factor y profesional que no atiende. Después se comprueba que la víctima no ha cambiado | `ataques.test.mjs` |
| Ascensos y sesión | Ni por la tabla, ni por la función, ni con un cómplice, ni con los datos de la cuenta; pase manipulado, sin firma o firmado con otra clave; cuenta suspendida o borrada con la sesión abierta | `ataques.test.mjs` |
| Autoría | Quién firma un tratamiento o una observación, y las fechas de las que sale el cumplimiento, los pone el servidor | `ataques.test.mjs` |
| Abusos | 120 escrituras por minuto y cuenta (429), 5 peticiones de cita y 5 de privacidad al día por persona, 10 móviles por cuenta; sin consentimiento no se crea la cuenta | `ataques.test.mjs` |
| Web de pacientes | Solo puede hablar con su propio Supabase; aislada de otras ventanas; no entrega archivos internos | `web.test.mjs` |
| Inyección | Consultas parametrizadas, `search_path` fijo en funciones privilegiadas | `aislamiento.test.mjs` |
| XSS y CSRF | CSP con nonce y sin `unsafe-inline`; Server Actions con comprobación de origen | `e2e-profesionales` (CSP). CSRF: sin prueba propia |
| Archivos | Bucket privado, enlaces firmados, firma binaria comprobada en servidor, límite de tamaño | `plan-y-videos.test.mjs` |
| Vídeos en Cloudflare (apagado) | Enlaces de un archivo y una operación, claves cifradas en Vault, sin segunda subida | `r2.test.mjs` |
| Robots en registro, acceso y recuperación (apagado) | Cloudflare Turnstile, comprobado por Auth y no por la app | `captcha.test.mjs` |
| Avisos push | Texto genérico, sin datos clínicos ni nombres de ejercicio | `plan-y-videos.test.mjs` |
| Copias | Copia cifrada, restauración y comparación completa | `prueba-restauracion.sh` |

## App móvil (guía: OWASP MASVS)

| Grupo | Estado |
|---|---|
| Almacenamiento | Sesión en Keychain/Keystore, solo con el móvil desbloqueado y sin pasar a otro dispositivo. Copia de seguridad de Android desactivada. En iOS se descarta la sesión si la app se reinstaló. **Sin probar en dispositivo real** |
| Red | Solo HTTPS en las versiones publicadas. Sin fijación de certificado |
| Autenticación | Comprobada en servidor; cierre y revocación por sesión |
| Código | Solo la clave publicable viaja en la app; todo lo demás está en el servidor |
| Privacidad | Sin analítica, publicidad ni rastreadores |
| Resistencia | Sin detección de root/jailbreak ni ofuscación específica: decisión pendiente según el análisis de riesgos |

## Carga

Medida en local el 30-12-2026, con 10.000 pacientes ficticios (1.000 cuentas con dos personas) y 1,68 millones de ejercicios registrados. La base y PostgREST comparten 2 CPU, como en el servidor de Supabase, y la base tiene 1 GB. Cada persona abre su inicio y una de cada cuatro marca un ejercicio.

| Personas a la vez | Antes (5 consultas) | Ahora (`mi_inicio`) |
|---|---|---|
| 500, una pantalla cada 10 s | 95 % en 250 ms | 95 % en 16 ms |
| 1.000, una pantalla cada 10 s | la mitad espera más de 13 s | sin medir |
| 2.500, una pantalla cada 10 s | no termina | 95 % en 8 ms, sin fallos |
| 5.000, una pantalla cada 10 s | sin medir | 95 % en 68 ms, sin fallos |

- 2.500 abren la app en 45 s con una sesión recién renovada: 95 % en 0,2 s, sin fallos.
- Al abrir solo puede haber una petición. Con una sesión nueva, el servidor comprueba la firma en cada una: pidiendo además los textos de la clínica (cuatro peticiones más), la misma prueba tarda 29 s y da errores 504. Por eso se piden al entrar en su pestaña.
- Entrar con la contraseña tiene su propio límite: Auth comprueba unas 18 por segundo con 2 CPU (bcrypt de coste 10). 1.080 en 60 s: 95 % en 1,3 s, sin fallos. 2.500 en 45 s: solo entran 385 y el resto recibe un 504. La web pide la contraseña cada vez que se abre; la app instalada guarda la sesión. No se rebaja el coste de bcrypt.
- 2.500 entran en 5 s: 95 % en 1,5 s. Si PostgREST acaba de arrancar y no recuerda ninguna sesión, 16 s, sin fallos.
- El límite era comprobar la firma ES256 de cada sesión: PostgREST recordaba 1.000 y con más gente las repetía. La migración 12 lo sube a 10.000. Una sesión caducada o cerrada se sigue rechazando aunque esté recordada (comprobado).
- La migración 12 pasa a plpgsql las funciones de permisos, con las mismas condiciones, para que PostgreSQL no las planifique en cada llamada: la pantalla baja de 5 a 1,3 ms.
- La app no vuelve a pedir lo cargado hace menos de un minuto y, si el servidor está lleno, reintenta tres veces con esperas distintas en cada móvil.
- Las 5.000 personas se reparten entre 2.500 cuentas distintas. La pasarela local no admite tantas conexiones: la prueba va directa a PostgREST.
- Panel de administración: 0,8 s; listado de pacientes, 0,5 s; tratamientos, 1,5 s. Antes de la migración 8 fallaban con este volumen.
- El historial ocupa unos 230 bytes por ejercicio registrado: unos 2,4 GB al año si 10.000 pacientes hacen 4 al día al 70 %.

- El tope de escrituras (migración 14) no se nota: abrir la app con 50 peticiones a la vez da unas 1.000 por segundo con él y sin él (diferencias del 5 al 10 % en los dos sentidos entre tandas).

No incluye internet, vídeo, la pasarela de Supabase ni el servidor de producción: hay que repetirla allí.

## Huecos conocidos

- **Antivirus**: se comprueba que el archivo es un vídeo de verdad, pero no se analiza en busca de malware. Los sube solo el equipo.
- **Bloqueo por intentos**: los hooks de Auth que lo aplican requieren plan Team o Enterprise en Supabase alojado. Con un plan inferior, el bloqueo por cuenta no existirá y solo quedarán CAPTCHA y límites de Auth.
- **Averiguar qué correos tienen cuenta midiendo tiempos**: Supabase Auth tarda más en rechazar una contraseña si la cuenta existe (62 ms frente a 2 ms en local). El comportamiento es del proveedor. Ser paciente de la clínica ya es un dato sensible, así que conviene encender el captcha (`captcha.md`) y poner límites por IP antes de abrir, y que la auditoría lo valore.
- **Bloqueo como molestia**: alguien que conozca un correo puede bloquear esa cuenta 15 minutos a propósito.
- **Enlaces de vídeo**: quien tenga un enlace firmado puede verlo hasta que caduque (30 min en la app). Tampoco se impide grabar la pantalla.
- **El tope de peticiones no cuenta las lecturas** ni las llamadas que acaban en error: en ellas la base de datos no puede apuntar nada. Un ataque desde muchas conexiones depende de la protección de Supabase y del alojamiento.
- **Correo sin confirmar**: si se desactiva la confirmación en Supabase Auth, cualquiera puede abrir una cuenta con el correo y el nombre de otra persona. No ve datos de nadie, pero la clínica podría asignarle por error el tratamiento de esa persona: antes de asignar, comprobar el número de ficha (AV-…) con el paciente delante.
- **Cualquier profesional puede ponerse a atender a cualquier paciente**: es lo buscado en un equipo pequeño y queda en la auditoría.
- **Límites de peticiones por IP** en la PWA: dependen del alojamiento (WAF); no están en el código.
- **Representación sin comprobar**: quien añade a otra persona declara que la representa y nada lo verifica. No da acceso a fichas que ya existan: siempre crea una nueva.
- **Móvil compartido**: todas las personas de una cuenta se ven con la misma sesión. Es lo buscado para una familia, pero no hay un acceso aparte para el menor.
- **Recordatorio diario**: lo programa el propio móvil para los 30 días siguientes, así que se agota si no se abre la app en un mes, y Android puede retrasarlo unos minutos. En la versión web no suena. **Sin probar en dispositivo real.**
- **Auditoría**: un administrador de la base de datos podría alterarla. Conviene exportarla a un destino externo.
- **Dependencias**: `npm audit` da 7 avisos (2 altos, 0 críticos; 31-12-2026). Proceden de `react-native-svg` (`css-select`, `domutils`) y de la herramienta de compilación de Expo (`minimatch`). Los altos son de denegación de servicio al procesar CSS o documentos ajenos, y la app solo dibuja trazos propios. No hay corrección sin bajar de versión: revisar cada semana.

## Qué no se ha hecho

Auditoría o pentest externo, pruebas en iOS y Android reales, envío push real, recordatorio diario real, prueba de carga en el servidor de producción, revisión de una configuración de producción (no existe todavía) y verificación completa requisito a requisito de ASVS y MASVS.
