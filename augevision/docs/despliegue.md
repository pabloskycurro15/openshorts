# Despliegue

Tres entornos independientes, cada uno con su proyecto Supabase, claves, correo y dominio. Nunca se copian datos reales a desarrollo ni a pruebas.

| | Desarrollo | Pruebas | Producción |
|---|---|---|---|
| Backend | Supabase local | Proyecto propio | Proyecto propio, región UE |
| Datos | Ficticios | Ficticios | Reales, solo tras completar `antes-de-publicar.md` |
| App | Expo | TestFlight / prueba interna | App Store / Google Play |

No reutilices cuentas, claves, bases de datos ni servidores de instalaciones anteriores.

## 1. Supabase

1. Crea una organización nueva, con segundo factor para todas las personas, y el proyecto en una región de la UE.
2. Aplica la base de datos: `npx supabase link --project-ref REFERENCIA` y `npx supabase db push`.
3. Autenticación. No subas `config.jsonc` tal cual, sus límites son de desarrollo:

| Ajuste | Producción |
|---|---|
| Confirmar correo | Sí |
| Longitud mínima, letras y cifras | 12 |
| Contraseñas filtradas | Rechazar (plan Pro) |
| Duración del token | 900 s |
| Código OTP | 6 cifras, 900 s |
| Espera entre correos | 60 s |
| Correos por hora | Según altas previstas (empieza en 30) |
| Proveedor de teléfono | Desactivado, con «Confirm phone» **activado**: si no, Auth delata qué correos tienen cuenta |
| Sesiones anónimas | No |
| TOTP | Activado |
| Hooks de contraseña y MFA | `hook_intento_clave` y `hook_intento_mfa` (plan Team o Enterprise) |
| CAPTCHA | Muy recomendable (ver huecos en `seguridad.md`). **Requiere cambios**: las apps todavía no envían el token |
| Plantillas | Las de `supabase/templates`: muestran el código, no un enlace |

4. SMTP propio con SPF, DKIM y DMARC. El correo de serie de Supabase no sirve para producción.
5. Funciones: `npx supabase secrets set AVISOS_SECRETO=… EXPO_ACCESS_TOKEN=…` y `npx supabase functions deploy`.
6. Almacenamiento: el límite global de tamaño debe admitir 500 MB. El plan gratuito se queda en 50 MB por archivo.
7. Ejecuta `docs/tareas-programadas.sql`. Mientras una petición está en cola, `pg_net` guarda sus cabeceras en la base: limita quién puede conectarse a ella.
8. Activa la recuperación a un momento dado (PITR), restringe el acceso directo a la base de datos y revisa los asesores de seguridad del panel.

### Primera cuenta de administración

En el editor SQL: `select public.crear_invitacion('correo-de-la-persona', 'administrador');`
Con el resultado, abre `https://DOMINIO/invitacion#t=RESULTADO`. Es de un solo uso.

## 2. PWA de profesionales

Alojamiento con Node 22 y HTTPS (por ejemplo, Vercel, con `augevision/apps/profesionales` como directorio raíz). Variables: las de `apps/profesionales/.env.example`. Usa un subdominio propio y activa WAF y límites por IP. La cabecera HSTS incluye subdominios: comprueba que todos funcionan con HTTPS.

## 3. App de pacientes

1. Decide el identificador antes de la primera publicación; luego no se puede cambiar. Ahora es `com.augevision.pacientes`.
2. En `apps/pacientes`: `npx eas-cli init`. Sin el `projectId` que crea, no hay avisos push.
3. Define `EXPO_PUBLIC_SUPABASE_URL` y `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` en cada entorno de EAS.
4. Sube las credenciales de APNs y FCM a EAS y activa la seguridad reforzada de push de Expo.
5. `npx eas-cli build --profile preview` para móviles reales; `production` para las tiendas.

## 4. Vigilancia

Alertas de errores 5xx, picos de fallos de acceso, avisos sin enviar (`privado.avisos` con `enviado_en` nulo) y fallos de `cron.job_run_details`. Ningún registro externo debe recibir nombres, correos ni datos clínicos.
