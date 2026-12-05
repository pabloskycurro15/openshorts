# THE CURRO CATS (Roblox Studio)

Juego 3D de mundo abierto en Roblox con seis gatos protagonistas. **Milica** (la atigrada de la foto 1) es la protagonista y sale en primer plano en la portada. **Nene** (el de la cara marrón chocolate de la foto 2) es el segundo personaje.

Todo se construye por código al pulsar **Play**: la ciudad, los gatos, los coches y los animales. No hace falta importar modelos ni assets.

## Cómo ejecutarlo (2 minutos)

### Opción A: abrir el archivo de lugar (la más fácil)
1. Descarga `TheCurroCats.rbxlx`.
2. Abre **Roblox Studio** y ve a **File → Open from File…**. Elige `TheCurroCats.rbxlx`.
3. Pulsa **Play** (F5).
4. Para probarlo con aspecto de móvil, usa **Test → Device** y elige un iPhone o un Android.
5. Para probar el multijugador, ve a **Test → Clients and Servers**, elige 2 o más jugadores y pulsa Start.

### Opción B: copiar y pegar los scripts
En un lugar nuevo y vacío (Baseplate), crea estos objetos y pega dentro el contenido de cada archivo de `src/`:

| Dónde (Explorer) | Tipo | Nombre exacto | Archivo |
|---|---|---|---|
| ReplicatedStorage | ModuleScript | `CurroConfig` | `src/ReplicatedStorage/CurroConfig.lua` |
| ReplicatedStorage | ModuleScript | `CatBuilder` | `src/ReplicatedStorage/CatBuilder.lua` |
| ReplicatedStorage | ModuleScript | `CarBuilder` | `src/ReplicatedStorage/CarBuilder.lua` |
| ReplicatedStorage | ModuleScript | `AnimalBuilder` | `src/ReplicatedStorage/AnimalBuilder.lua` |
| ServerScriptService | ModuleScript | `WorldBuilder` | `src/ServerScriptService/WorldBuilder.lua` |
| ServerScriptService | Script | `GameServer` | `src/ServerScriptService/GameServer.server.lua` |
| StarterPlayer → StarterPlayerScripts | LocalScript | `CurroClient` | `src/StarterPlayerScripts/CurroClient.client.lua` |

Borra la Baseplate y el SpawnLocation porque el juego crea su propio suelo.

### Opción C: Rojo
Si usas Rojo, ejecuta `rojo serve` en esta carpeta (ya incluye `default.project.json`).

Si cambias los `.lua`, regenera el `.rbxlx` con `python3 build_place.py`.

## Guardado de partida
Para que se guarden el progreso, el dinero, los coches y los accesorios, publica el juego (**File → Publish to Roblox**). Después ve a **Game Settings → Security** y activa **Enable Studio Access to API Services**. Sin hacer esto el juego funciona igual, pero avisa de que no guarda.

## Controles
| Acción | Móvil | PC |
|---|---|---|
| Moverse | Joystick virtual | WASD |
| Saltar | Botón de salto | Espacio |
| Correr | Botón **CORRER** (activa y desactiva) | Shift |
| Interactuar, entrar en el coche, comprar o hablar | Tocar el aviso que aparece | E (F para conducir, G para copiloto) |
| Salir del coche | Saltar | Espacio |
| Conducir | Joystick | WASD |
| Cámara en 1ª o 3ª persona | Botón 🎥 | Botón 🎥 o rueda del ratón |
| Gatos, Mapa, Mochila y Bailes | Botones de la derecha | Botones de la derecha |

Hay una configuración alternativa de controles en el menú de Roblox: **Settings → Touch Movement Mode** (Thumbstick, DPad, Click to Move…).

## Qué incluye esta versión (fases 1 a 6 jugables, más una base de la 7 y la 8)
- **6 gatos 3D**: Milica, Nene, Cebolleta, Lechuga, El Zanahoria y Langosta. Cada uno tiene su pelaje, sus ojos, su collar y una habilidad que de verdad cambia el juego (salto, velocidad, monedas, hambre, sueño o curación). Se cambia de gato en cualquier momento desde el panel 🐱.
- **Animaciones**: caminar, correr, saltar, sentarse, dormir, comer, bailar y saludar.
- **Curro City**: un mapa de 1000 × 1000 studs con calles en cuadrícula, farolas y estos barrios:
  - Centro con rascacielos.
  - Plaza de Milica, con su estatua gigante.
  - Banco MILICASH con cajero.
  - Hospital.
  - Barrio residencial con la **Casa Curro**, que se puede visitar por dentro (cama, nevera, sofá, tele y las camitas de los 6 gatos) y tiene garaje.
  - Supermercado, Boutique Miau, Taller El Tornillo y el concesionario Ruedas Felinas.
  - Parque con estanque, fuente y "el banco de Milica".
  - Callejón de los rivales.
  - Zoo con elefante, jirafa, león y cebras.
  - Feria con noria y tiovivo que giran.
  - Paseo marítimo y playa con chiringuito, sombrillas y mar en el que se puede nadar.
- **Coches que se conducen de verdad**: 5 modelos originales (compacto, SUV, clásico, deportivo y superdeportivo).
  - Hay coches públicos gratis y coches de prueba en el concesionario.
  - Puedes comprar tu propio coche, guardarlo en el garaje y pedirlo desde la mochila.
  - En el taller puedes pintarlo y ponerle turbo.
  - Lleva asiento de copiloto para un amigo, faros por la noche y velocímetro.
- **MILICASH**: los billetes del HUD llevan el retrato de Milica y las monedas tienen huellas de gato.
  - Hay 56 monedas repartidas por la ciudad.
  - Hay un evento de "Lluvia de MILICASH" en la plaza.
  - El cajero da intereses.
- **Tiendas con interfaz de compra real**: supermercado, chiringuito, boutique de accesorios, concesionario y taller.
- **Accesorios** que se ven en el gato: gorra, pajarita, gafas, sombrero y corona. Algunos se desbloquean por nivel.
- **Supervivencia**: salud, hambre, sed, energía y sueño.
  - Si te quedas sin energía no puedes correr.
  - Si tienes mucho sueño andas más lento.
  - Si pasas hambre o sed pierdes salud.
  - Si te desmayas, reapareces en el hospital.
- **Trabajo**: repartidor. Recoges el paquete en el supermercado, sigues la baliza y entregas en la casa marcada para cobrar.
- **7 misiones de historia** que desbloquean a los gatos por orden: Nene, Cebolleta, Lechuga, El Zanahoria y Langosta.
- **Enemigos** que hablan contigo:
  - La Rayas (enemiga de Milica y de Langosta), con una carrera hasta la noria.
  - El Rubio y El Cabezón (enemigos de Nene), a los que hay que plantar cara jugando como Nene.
- **Niveles del 1 al 100** con experiencia y recompensas.
- **Mundo vivo**:
  - Ciclo de día y noche de 16 minutos, con farolas que se encienden.
  - Lluvia y tormentas.
  - Tráfico, gatos peatones, palomas, patos, perros, gaviotas y animales del zoo.
- **Portada oficial** al entrar: "THE CURRO CATS" con los seis gatos, Milica delante, la ciudad de fondo y coches deportivos.
- **Multijugador**: los servidores públicos de Roblox ya funcionan. Pon el máximo en **Game Settings → Places → Max Players = 20**. Los servidores privados para jugar con amigos se activan en **Game Settings → Monetization → Private Servers**.

## Próximas fases
- Fase 7: aeropuerto, puerto, zona industrial, museo, cine, bolera, recreativos y acuario.
- Fase 8: llegar a unos 100 vehículos (motos y furgonetas), comprar más viviendas y negocios, y más trabajos (taxista, cocinero, mecánico…).
- Fase 9: sistema propio de salas privadas con invitación (TeleportService) y amigos.
- Fase 10: optimización (StreamingEnabled y LOD) y publicación en iOS y Android a través de Roblox.
