# Pruebas

`tests/all.sh` ejecuta el **código real** del servidor y de los clientes dentro de un emulador de Roblox (`tools/lib/Emulator.luau`) con reloj virtual, física simplificada, DataStore, remotos y pantallas.

| Prueba | Comprueba |
|---|---|
| `world` | ciudad, conexiones, puertas, direcciones, límites |
| `mallas` | todas las mallas que pide la ciudad existen, caben en los límites de Roblox y no tienen caras del revés; se visten y desvisten sin dejar rastro; sin permiso se ven los modelos sencillos |
| `bike` | conducción, saltos, derrape, piezas que cambian el modelo |
| `traffic` | semáforos, distancias, cruces, atascos |
| `game` | repartos conduciendo de verdad desde la pizzería hasta la puerta |
| `match` | fases, resultados, votación, trampas en los remotos |
| `economy` | premios, compras, misiones, logros, premio diario, ajustes |
| `home` | casa: entrar, comprar, colocar, girar, vender, plantas, acabados, dormir, trampas y guardado |
| `shift` | el turno de 10 pizzas entero: horneado, cronómetro, bonificación por puesto, «ve a tu casa y descansa», y los 15 modos |
| `data` | DataStore caído, bloqueo de sesión, datos dañados, autoguardado |
| `events` | 300 eventos: siempre hay ruta a todos los clientes; el GPS esquiva los cortes |
| `twelve` | 12 jugadores a la vez |
| `studio`, `studio_espera` | Play en Studio sin publicar, con la API apagada o sin respuesta: nunca se queda en la carga |
| `arranque` | si un módulo falla, el resto arranca y se enseña el motivo |
| `terreno` | el relieve se construye con los permisos de un script normal |
| `ui`, `uimatch`, `uifinal` | se pulsan los botones de las pantallas y se mira el efecto en el servidor |

El emulador rechaza las propiedades que Roblox reserva a Studio (`tools/lib/Restricted.luau`, generado con `tools/restricted.py`).

**Lo que el emulador no puede comprobar:** la física exacta del motor, el aspecto final de la iluminación, el sonido, el rendimiento en un teléfono y la red real. Eso se prueba en Studio.

## Ver las pantallas sin Studio

```bash
cd tools/preview && npm install && cd ../..
rojo build default.project.json -o .build/base.rbxl
PIZZA_PREBUILT=1 lune run tools/show_ui.luau movil conduciendo garaje_motos
node tools/preview/ui.mjs movil conduciendo garaje_motos     # imágenes en tools/preview/out
```

Dispositivos: `pc`, `movil`, `tablet`. Es una aproximación: colores y luces no son los de Roblox.

## Ver los modelos sin Studio

```bash
PIZZA_PREBUILT=1 lune run tools/show_models motos            # o coches, naturaleza, calle, edificios house shops…
PIZZA_PREBUILT=1 lune run tools/show_city vistas.json 300    # la ciudad vestida alrededor de cada vista
node tools/preview/shoot.mjs vistas.json 1100x620 ./out/models.json 1
```

`vistas.json` es una lista de `{ "name", "eye": [x,y,z], "at": [x,y,z], "fov" }`.

## Lista de comprobación en Studio

1. Play: creador, portada, garaje, tienda, compra, prueba de moto; entra en casa y coloca un mueble.
2. Un reparto completo; mira que la puerta gire, el cliente salude y el GPS siga la calle.
3. Salto, giro en el aire, caballito y derrape; rampas, túnel, puente, agua y botón de recuperar.
4. 2 clientes a la vez: se ven las motos, la clasificación y la votación.
5. *Device Emulator* con un teléfono; comprueba los fotogramas por segundo con calidad Baja y Media, y que los modelos detallados aparecen sin tirones.
6. Lugar publicado: gana monedas, sal, vuelve a entrar.
