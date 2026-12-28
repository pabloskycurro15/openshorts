# Augevisión

Plataforma de terapia visual con dos aplicaciones y un único backend:

| Carpeta | Qué es |
|---|---|
| `apps/profesionales` | PWA privada de la clínica (Next.js) |
| `apps/pacientes` | App para iOS y Android (Expo / React Native) |
| `packages/core` | Marca, iris generativo, calendario clínico y validación, compartidos |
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
npm run test:restauracion   # copia cifrada, restauración y comparación
npm run test:e2e            # con la PWA compilada en :3000 y la app exportada a web
```

`test:e2e` necesita Playwright y, antes: `npm run build -w @augevision/profesionales && npm run start -w @augevision/profesionales`
y, en `apps/pacientes`, `npx expo export -p web --output-dir dist`.

## Poner el logotipo oficial

No se ha dibujado ninguno: hasta tenerlo aparece el nombre en texto.
1. Guarda el archivo sin modificar en `apps/profesionales/public/marca/` y rellena `LOGO` en `apps/profesionales/lib/marca.ts`.
2. Sustituye los iconos de `apps/pacientes/assets/` y `apps/profesionales/public/iconos/`, que son provisionales.
3. En la app, cambia el nombre en texto de `src/app/(cuenta)/bienvenida.tsx`.

## Decisiones que conviene conocer

- El segundo factor es obligatorio para todo el equipo, administradores incluidos.
- Un profesional localiza a cualquier paciente, pero solo ve lo clínico de quien marca que atiende. Ese paso queda registrado.
- No hay forma de crear pacientes a mano: la ficha nace cuando el paciente verifica su correo.
- La PWA no guarda ninguna clave secreta; trabaja con los permisos de quien ha entrado.
- El registro y la recuperación usan códigos, no enlaces, para que ningún correo abra una sesión.

Más detalle: [seguridad](docs/seguridad.md), [privacidad](docs/privacidad.md), [despliegue](docs/despliegue.md), [incidentes y copias](docs/incidentes-y-copias.md).
