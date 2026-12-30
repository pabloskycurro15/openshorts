# Protección contra robots (Cloudflare Turnstile)

Preparada y apagada: sin la clave pública en las apps y sin el ajuste de Supabase, todo funciona como antes y no se carga nada de Cloudflare.

## Cómo funciona

- La app pide a Turnstile una ficha de un solo uso (dura 5 minutos) y la manda junto con la petición. Casi nadie ve nada: la casilla solo aparece si Cloudflare duda.
- Quien decide es **Supabase Auth**, que pregunta a Cloudflare con la clave secreta. Quitar la comprobación de la app no sirve de nada: sin ficha, el servidor rechaza la petición, y responde igual exista o no la cuenta.
- La clave secreta solo está en el panel de Supabase. Las apps llevan la pública.

| Se comprueba | No se comprueba |
|---|---|
| Crear cuenta, entrar, pedir el código de recuperación, reenviar el código, repetir la contraseña para cambiarla | Escribir el código del correo o del autenticador (límites de Auth), renovar una sesión abierta y el resto de la app |

El código está en `apps/pacientes/src/ui/robots` y `apps/profesionales/components/robots.tsx`.

## Encenderla

Es un ajuste para todo el proyecto de Supabase: **una app sin la clave pública no podría entrar**. El orden importa.

1. En Cloudflare, Turnstile → «Add widget», modo **Managed**, con los dominios de las dos apps. El plan gratuito basta. No añadir `localhost`.
2. Publicar las dos apps con la clave pública («site key»): `CLAVE_CAPTCHA` en la del personal y `EXPO_PUBLIC_CLAVE_CAPTCHA` en la de pacientes. Mientras Supabase no la exija, no afecta a nadie.
3. En iOS y Android, además `EXPO_PUBLIC_ORIGEN_CAPTCHA=https://…` con uno de esos dominios, y esperar a que la versión esté en las tiendas.
4. En Supabase, Authentication → «Bot and Abuse Protection» → «Enable CAPTCHA protection», Turnstile, y pegar ahí la clave secreta. No enviarla por ningún otro sitio.
5. Probar en las dos apps: crear cuenta, entrar, recuperar y cambiar la contraseña. Quien tuviera la app abierta debe recargarla.

Para apagarla basta con quitar el ajuste del paso 4.

Antes del paso 4, la asesoría debe conocer que Cloudflare recibe la IP y datos técnicos del navegador, y el aviso de privacidad debe decirlo.

## Probado y sin probar

`npm run test:captcha` enciende en local las claves de prueba oficiales de Cloudflare. Con ellas pasan también las pruebas de seguridad y las de navegador de las dos apps, la casilla visible y el caso de que Cloudflare no responda:

```bash
node scripts/captcha-local.mjs npm run test:seguridad
node scripts/captcha-local.mjs npm run test:e2e   # con las dos apps usando la clave pública de prueba 1x00000000000000000000AA
```

Las claves de prueba aceptan siempre, así que **no demuestran que frene a robots reales**. Falta probar con claves reales, y en concreto que Cloudflare acepta las fichas de la app del personal, que llegan a Supabase desde su servidor y no desde el navegador. En iOS y Android compila, pero está **sin probar en un móvil**.

Un captcha encarece los ataques automáticos, no los impide: no sustituye a los límites de Auth ni al bloqueo por cuenta.
