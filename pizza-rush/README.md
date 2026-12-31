# PIZZA RUSH

Videojuego multijugador de reparto de pizzas en moto para Roblox. Hasta 12 jugadores, 15 tipos de partida y un mapa cuadrado con 13 zonas. En cada turno repartes 10 pizzas, con 2 minutos por casa; con lo que ganas (los **pepperones** 🪙) contratas chefs, compras motos, piezas y garajes, y montas tu casa.

## Abrirlo en el Mac

1. Instala **Roblox Studio** desde <https://create.roblox.com> y entra con tu cuenta.
2. Abre `dist/PizzaRush.rbxl` (doble clic). La ciudad entera ya está dentro; no hace falta nada más.
3. Pulsa **Play** (F5). La primera vez eliges el aspecto de tu personaje; después aparece la portada.

Para probar con varios jugadores: pestaña **Test** → *Clients and Servers* → elige 2 o más jugadores → **Start**.
Para probar en móvil: **Test** → *Device Emulator*.

### Guardado dentro de Studio

El guardado usa DataStore. En un lugar sin publicar no existe, así que el juego avisa y juega con datos temporales.
Para probarlo de verdad: publica el lugar y activa *Game Settings → Security → Enable Studio Access to API Services*.

## Publicarlo

1. **File → Publish to Roblox As…** y crea una experiencia nueva.
2. En <https://create.roblox.com> → tu experiencia → *Places* → el lugar → *Access*: **Maximum Visitor Count = 12**.
3. *Settings → Playable devices*: ordenador, teléfono y tableta.
4. Rellena el cuestionario de madurez y pon la experiencia pública.
5. **Activa los modelos detallados** (si no, en el juego publicado se ven los modelos sencillos): en Studio, *Experience Settings → Security → Allow Mesh / Image APIs* (o en la web: tu juego → *Configure → Settings → Enable Mesh / Image APIs*). Dentro de Studio funcionan sin hacer nada.
6. Sube el sonido propio: [docs/AUDIO.md](docs/AUDIO.md).

## Controles

| | Ordenador | Móvil y tableta |
|---|---|---|
| Acelerar / frenar | W / S o flechas | GAS / FRENO |
| Girar | A / D | control izquierdo |
| Saltar; en el aire, girar | Espacio | SALTO; en el aire, 🌀 GIRO |
| Derrape | Mayús | DERRAPE |
| Caballito | Q | CABALLITO |
| Tus pedidos | Tab | tocar la franja de arriba |
| Recoger, timbre, entregar | E | botón central |
| Subir y bajar de la moto | F (o E) | botón central |
| Volver a la carretera | R | ↺ |
| Primera / tercera persona | C | 👁 |
| Claxon | H | 🔊 |
| Mapa | M | tocar el minimapa |
| Pausa | P | ☰ |

## Carpetas

| | |
|---|---|
| `src/` | código del juego (Luau), organizado como en Studio |
| `dist/PizzaRush.rbxl` | el juego montado, listo para abrir |
| `audio/` | sonido y música originales |
| `tests/` | pruebas automáticas |
| `tools/` | montaje del `.rbxl`, emulador, visor y sonido |
| `docs/` | [arquitectura](docs/ARQUITECTURA.md), [audio](docs/AUDIO.md), [cambiar modelos](docs/RECURSOS.md), [pruebas](docs/PRUEBAS.md) |

## Modificar el código

Hace falta [Rokit](https://github.com/rojo-rbx/rokit) (o instalar a mano `rojo` 7.6 y `lune` 0.10):

```bash
lune run tools/build.luau     # vuelve a montar dist/PizzaRush.rbxl
tests/all.sh                  # todas las pruebas
tests/all.sh bike economy     # solo algunas
./tools/check.sh              # análisis contra la API real de Roblox (necesita luau-lsp)
```

La ciudad se genera por código (`src/ServerStorage/WorldBuilder`): no edites a mano lo que hay en `Workspace`, porque el siguiente montaje lo sustituye.
