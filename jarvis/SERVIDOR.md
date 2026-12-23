# JARVIS encendido 24 horas

Mientras JARVIS esté en tu PC o Mac, solo funciona con el equipo encendido. En un servidor pequeño funciona siempre:
Telegram, automatizaciones, piloto automático y la app del móvil.

**Tiene coste y no se ha contratado nada.** Orientativo: 4–6 €/mes un VPS con 2 GB de memoria. Mira el precio actual
del proveedor antes de decidir. La IA se paga aparte, como ahora.

> La imagen de Docker todavía no se ha construido en un servidor real. Sus pasos se han ensayado uno a uno (TESTING.md).

## Qué cambia respecto al PC
- Funciona igual: conversación, agentes, memoria, Hogar, conectores, copias, Telegram.
- No puede: abrir programas ni tocar archivos de tu ordenador, ni leer su estado. Verá los del servidor.
- Home Assistant: el servidor tiene que poder llegar a él (por ejemplo, con Tailscale también en tu casa).
- **Usa solo uno.** Si dejas el del PC activo con el mismo bot de Telegram, WhatsApp o automatizaciones, se pisarán.

## Instalación
Necesitas un servidor con Debian o Ubuntu, [Docker](https://docs.docker.com/engine/install/) y
[Tailscale](https://tailscale.com/download) (gratis para uso personal).

```bash
git clone -b claude/busy-ride-kbyp5a https://github.com/pabloskycurro15/openshorts.git
cd openshorts/jarvis
docker compose -f deploy/docker-compose.yml up -d --build
sudo tailscale up
sudo tailscale serve --bg 7777
```

El último comando te da una dirección `https://…ts.net`. Solo la ven tus dispositivos con Tailscale.

1. Saca el token: `docker compose -f deploy/docker-compose.yml exec jarvis cat /data/auth-token`
2. Abre la dirección, pega el token y añade esa dirección en Seguridad y permisos → Dispositivos.
3. Vincula el móvil con el código QR.

No abras el puerto 7777 en el cortafuegos: no hace falta.

## Traer tus datos del PC
1. En el PC: Configuración → Copias de seguridad → crear copia. Cierra JARVIS.
2. Copia el archivo `.jarvisbak` a la carpeta `jarvis` del servidor y mételo en el contenedor:
   ```bash
   docker compose -f deploy/docker-compose.yml exec -T jarvis \
     sh -c 'mkdir -p /data/backups && cat > /data/backups/pc.jarvisbak' < MI-COPIA.jarvisbak
   ```
3. En el JARVIS del servidor: Copias → Restaurar, con tu frase. Después:
   `docker compose -f deploy/docker-compose.yml restart`
4. WhatsApp puede pedir que lo vincules otra vez.

## Google y Spotify
Su autorización vuelve a `127.0.0.1`. Hazla una vez desde tu ordenador con un túnel y abre `http://127.0.0.1:7777`:

```bash
ssh -L 7777:127.0.0.1:7777 usuario@tu-servidor
```

Si traes los datos del PC, ya vienen autorizados y no hace falta.

## Actualizar y vigilar
```bash
git pull && docker compose -f deploy/docker-compose.yml up -d --build   # actualizar (los datos se conservan)
docker compose -f deploy/docker-compose.yml ps                         # debe decir «healthy»
docker compose -f deploy/docker-compose.yml logs --tail 50
```

Activa la copia diaria y guarda alguna fuera del servidor. Quien administre el servidor puede leer sus datos: protégelo
con clave SSH y actualizaciones automáticas.
