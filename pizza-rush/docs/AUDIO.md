# Audio

`audio/` contiene 39 sonidos y músicas originales, sintetizados por `tools/audio/synth.py`: no hay muestras ni derechos de terceros.

Roblox exige que el audio esté subido a la cuenta dueña de la experiencia. Hasta entonces suenan efectos incluidos en Roblox como provisionales, y **la música y los ambientes de mar, ciudad y cocina están en silencio**.

## Subirlo con el script

1. <https://create.roblox.com/dashboard/credentials> → crea una API Key con el permiso **Assets: Read and Write**.
2. En la Terminal, dentro de `pizza-rush`:

```bash
read -s ROBLOX_API_KEY && export ROBLOX_API_KEY      # pega la clave y pulsa Intro; no se ve ni se guarda
python3 tools/audio/upload.py --user TU_ID --dry     # ensayo: no sube nada
python3 tools/audio/upload.py --user TU_ID           # o --group ID_DEL_GRUPO
lune run tools/build.luau                            # vuelve a montar el juego
```

Se puede repetir si se corta: salta lo ya subido. Roblox limita cuántos audios se suben al mes según la verificación de la cuenta; si se alcanza el límite, continúa cuando se renueve.

## A mano

Sube cada `.ogg` en *Creator Hub → Development Items → Audio* y pega su identificador en `src/ReplicatedStorage/Modules/Game/AssetIds.luau`: `bell = { id = "rbxassetid://123", ...`.

## Usar otro sonido

Sustituye el archivo en `audio/` conservando el nombre, vacía su `id` y repite. Los que tienen `loop = true` deben enlazar el final con el principio.
