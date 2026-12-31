# Augevisión

Plataforma de terapia visual con dos aplicaciones y un único backend:

| Carpeta | Qué es |
|---|---|
| `apps/profesionales` | PWA privada de la clínica (Next.js) |
| `apps/pacientes` | App para iOS y Android (Expo / React Native) |
| `packages/core` | Logotipo, fotografías, colores, iris generativo, calendario clínico y validación, compartidos |
| `supabase` | Base de datos, permisos (RLS), funciones y pruebas de seguridad |

**No está lista para datos reales.** Lo que falta está en [docs/antes-de-publicar.md](docs/antes-de-publicar.md).

## Ponerla en marcha en un Mac

Hacen falta Node 22 o posterior, Docker Desktop abierto y `brew install ffmpeg age`.

```bash
cd augevision
npm install
echo "AVISOS_SECRETO=$(openssl rand -hex 32)" > supabase/functions/.env
npm run db:start      # Supabase local
npm run env:local     # escribe los .env.local de las dos apps
npm run db:demo       # personas ficticias; cuentas y secretos TOTP en .salida/demo.json
npm run dev:pro       # http://localhost:3000
npm run dev:pacientes # pulsa «w» para verla en el navegador o «i» para el simulador de iOS
```

En un móvil físico, `127.0.0.1` es el propio móvil: usa un proyecto Supabase de desarrollo o el simulador.
Para el código de 6 cifras de Marta (administradora), añade el `secreto` de `.salida/demo.json` a tu app de autenticación.
Los correos locales se leen en http://127.0.0.1:54324.

## Comprobaciones

```bash
npm run typecheck && npm run lint && npm test
npm run test:seguridad      # Auth, API, Storage y funciones reales, en local
npm run test:r2             # Vídeos en Cloudflare R2, con el simulador oficial (docs/videos-en-cloudflare.md)
npm run test:captcha        # Protección contra robots, con las claves de prueba de Cloudflare (docs/captcha.md)
npm run test:restauracion   # copia cifrada, restauración y comparación
npm run test:e2e            # con la PWA compilada en :3000 y la app exportada a web
```

`test:e2e` necesita Playwright y, antes: `npm run build -w @augevision/profesionales && npm run start -w @augevision/profesionales`
y, en `apps/pacientes`, `npx expo export -p web --output-dir dist`.

## Información de la clínica

El apartado «La clínica» recoge lo que Augevisión publica en su web: optometría, problemas y síntomas, tratamientos, cuestionarios de signos, preguntas, blog, equipo, instalaciones y contacto.
Sale de la base de datos (`20260101000006_contenido_inicial.sql` es la carga inicial): administración lo crea, edita, publica o guarda en borrador desde la PWA, y los pacientes ven solo lo publicado.
El texto admite `##`, `###`, listas con `-` y avisos con `>`. Se pinta siempre como texto, nunca como HTML.

Los cuestionarios los responde el paciente en su app o el equipo desde la ficha. El equipo confirma las citas y el paciente las ve en su app; pedirlas desde la app está retirado por ahora.

## Personas, premios y recordatorio

Una cuenta puede llevar hasta seis personas, cada una con su número, su plan, su progreso y su mascota. Se cambia de una a otra sin cerrar sesión.
Los premios de Auge están en `packages/core/src/premios.ts` y se ganan con días completos: el servidor los cuenta (`privado.dias_completos`) y una prueba comprueba que la app y él cuentan igual. Al añadir uno hay que ponerlo en los dos sitios.
El recordatorio lo programa el propio móvil a la hora elegida, solo los días con algo por hacer. En la versión web la hora se guarda, pero no suena.

## Logotipo

`packages/core/marca/` contiene el logotipo oficial, extraído del material de la clínica (806 px de ancho), y el símbolo recortado de él. Va siempre sobre blanco, sin deformar ni recolorear; la única excepción es la silueta blanca que Android exige para los avisos.
Para usar el archivo vectorial cuando la clínica lo facilite, sustituye esas dos imágenes, ajusta sus medidas en `index.ts` y ejecuta `node scripts/iconos.mjs`, que regenera todos los iconos.

## Decisiones que conviene conocer

- El segundo factor es obligatorio para todo el equipo, administradores incluidos.
- Un profesional localiza a cualquier paciente, pero solo ve lo clínico de quien marca que atiende. Ese paso queda registrado.
- No hay forma de crear pacientes a mano: la ficha nace cuando el paciente verifica su correo o cuando añade a alguien a su cuenta.
- La PWA no guarda ninguna clave secreta; trabaja con los permisos de quien ha entrado.
- El registro y la recuperación usan códigos, no enlaces, para que ningún correo abra una sesión.

Más detalle: [seguridad](docs/seguridad.md), [privacidad](docs/privacidad.md), [despliegue](docs/despliegue.md), [incidentes y copias](docs/incidentes-y-copias.md).

## El juego: Misión Visión

Está en `apps/pacientes/src/juego` y se abre desde la pestaña «La clínica» (`/juego`). Recrea el local en 3D, con sus dos plantas, y se juega con las cuatro profesionales: recibir, graduar, mirar el ojo, dirigir ejercicios.

- **Pacientes inventados** (`datos.ts`). No lee la ficha de nadie, no usa la red y no guarda nada: al salir desaparece. Los «¿Sabías que…?» resumen textos ya publicados en la app.
- No es terapia ni evalúa la vista. No cuenta para el progreso ni para los premios de Auge.
- Las cuatro profesionales salen como personajes dibujados, con su nombre y su cargo, y en la foto de equipo. **Deben dar su visto bueno antes de publicarlo.**
- Está hecho con three.js, sin modelos ni sonidos descargados. Se carga aparte, solo al entrar; en iPhone y Android va en una vista web dentro de la app (`pantalla.tsx`, «use dom»).
- Si el dispositivo va justo, baja la nitidez y quita las sombras. Falta probarlo en teléfonos reales.
