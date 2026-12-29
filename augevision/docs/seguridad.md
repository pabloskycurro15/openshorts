# Seguridad: qué hay, qué se ha probado y qué no

Este documento no declara el sistema seguro. Recoge controles, la prueba de cada uno y los huecos.
Las pruebas son del propio equipo de desarrollo y en local; **no sustituyen a la auditoría independiente**.

Última ejecución completa (29-12-2026, base de datos recreada desde cero): 82 pruebas de seguridad, 19 recorridos de la PWA,
21 de la app en su versión web y la prueba de restauración, sin fallos. La app también compila para iOS y Android, pero no se ha ejecutado en ellos.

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
| Inyección | Consultas parametrizadas, `search_path` fijo en funciones privilegiadas | `aislamiento.test.mjs` |
| XSS y CSRF | CSP con nonce y sin `unsafe-inline`; Server Actions con comprobación de origen | `e2e-profesionales` (CSP). CSRF: sin prueba propia |
| Archivos | Bucket privado, enlaces firmados, firma binaria comprobada en servidor, límite de tamaño | `plan-y-videos.test.mjs` |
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

Medida en local el 29-12-2026, con 10.000 pacientes ficticios (1.000 cuentas con dos personas), 1,68 millones de ejercicios registrados y la base limitada a 2 CPU y 1 GB:

- 500 personas a la vez, abriendo su inicio (5 consultas) cada 10 s y marcando ejercicios: 267 peticiones por segundo, sin fallos, con el 95 % de las pantallas en 24 ms.
- Con la base recién arrancada y todos entrando a la vez, el 95 % sube a 2,2 s durante el primer medio minuto.
- 1.500 a la vez (medido el 28-12-2026, antes de admitir varias personas por cuenta): sin fallos, pero el 95 % sube a 2,4 s. Es el momento de ampliar la base.
- Panel de administración: 0,8 s; listado de pacientes, 0,5 s; tratamientos, 1,5 s. Antes de la migración 8 fallaban con este volumen.
- El historial ocupa unos 230 bytes por ejercicio registrado: unos 2,4 GB al año si 10.000 pacientes hacen 4 al día al 70 %.

No incluye internet, vídeo, inicios de sesión simultáneos ni el servidor de producción: hay que repetirla allí.

## Huecos conocidos

- **Antivirus**: se comprueba que el archivo es un vídeo de verdad, pero no se analiza en busca de malware. Los sube solo el equipo.
- **Bloqueo por intentos**: los hooks de Auth que lo aplican requieren plan Team o Enterprise en Supabase alojado. Con un plan inferior, el bloqueo por cuenta no existirá y solo quedarán CAPTCHA y límites de Auth.
- **Averiguar qué correos tienen cuenta midiendo tiempos**: Supabase Auth tarda más en rechazar una contraseña si la cuenta existe (62 ms frente a 2 ms en local). El comportamiento es del proveedor. Ser paciente de la clínica ya es un dato sensible, así que conviene CAPTCHA y límites por IP antes de abrir, y que la auditoría lo valore.
- **Bloqueo como molestia**: alguien que conozca un correo puede bloquear esa cuenta 15 minutos a propósito.
- **Enlaces de vídeo**: quien tenga un enlace firmado puede verlo hasta que caduque (30 min en la app). Tampoco se impide grabar la pantalla.
- **Límites de peticiones por IP** en la PWA: dependen del alojamiento (WAF); no están en el código.
- **Representación sin comprobar**: quien añade a otra persona declara que la representa y nada lo verifica. No da acceso a fichas que ya existan: siempre crea una nueva.
- **Móvil compartido**: todas las personas de una cuenta se ven con la misma sesión. Es lo buscado para una familia, pero no hay un acceso aparte para el menor.
- **Recordatorio diario**: lo programa el propio móvil para los 30 días siguientes, así que se agota si no se abre la app en un mes, y Android puede retrasarlo unos minutos. En la versión web no suena. **Sin probar en dispositivo real.**
- **Auditoría**: un administrador de la base de datos podría alterarla. Conviene exportarla a un destino externo.
- **Dependencias**: `npm audit` da 7 avisos (2 altos, 0 críticos; 28-12-2026). Proceden de `react-native-svg` (`css-select`, `domutils`) y de la herramienta de compilación de Expo (`minimatch`). Los altos son de denegación de servicio al procesar CSS o documentos ajenos, y la app solo dibuja trazos propios. No hay corrección sin bajar de versión: revisar cada semana.

## Qué no se ha hecho

Auditoría o pentest externo, pruebas en iOS y Android reales, envío push real, recordatorio diario real, prueba de carga en el servidor de producción, revisión de una configuración de producción (no existe todavía) y verificación completa requisito a requisito de ASVS y MASVS.
