# THE CURRO CATS (Roblox Studio)

Juego 3D de mundo abierto en Roblox con seis gatos protagonistas. **Milica** (la atigrada de la foto 1) es la protagonista y sale en primer plano en la portada. **Nene** (el de la cara marrón chocolate de la foto 2) es el segundo personaje.

Todo se construye por código al pulsar **Play**: la ciudad, los gatos, los coches, las casas, los muebles y los animales. No hace falta importar modelos ni assets.

> **Gran actualización: ciudad cartoon, 15 casas, decoración y tuneo de coches.** Más abajo tienes [qué hay de nuevo](#novedades-de-la-gran-actualización) y [cómo probarlo](#cómo-probar-la-actualización).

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
| ReplicatedStorage | ModuleScript | `HouseConfig` | `src/ReplicatedStorage/HouseConfig.lua` |
| ReplicatedStorage | ModuleScript | `FurnitureBuilder` | `src/ReplicatedStorage/FurnitureBuilder.lua` |
| ReplicatedStorage | ModuleScript | `HouseBuilder` | `src/ReplicatedStorage/HouseBuilder.lua` |
| ReplicatedStorage | ModuleScript | `StoryConfig` **(nuevo)** | `src/ReplicatedStorage/StoryConfig.lua` |
| ServerScriptService | ModuleScript | `WorldBuilder` | `src/ServerScriptService/WorldBuilder.lua` |
| ServerScriptService | ModuleScript | `HouseService` | `src/ServerScriptService/HouseService.lua` |
| ServerScriptService | ModuleScript | `StoryService` **(nuevo)** | `src/ServerScriptService/StoryService.lua` |
| ServerScriptService | ModuleScript | `PetService` **(nuevo)** | `src/ServerScriptService/PetService.lua` |
| ServerScriptService | Script | `GameServer` | `src/ServerScriptService/GameServer.server.lua` |
| StarterPlayer → StarterPlayerScripts | LocalScript | `CurroClient` | `src/StarterPlayerScripts/CurroClient.client.lua` |
| StarterPlayer → StarterPlayerScripts | LocalScript | `CurroHouses` | `src/StarterPlayerScripts/CurroHouses.client.lua` |
| StarterPlayer → StarterPlayerScripts | LocalScript | `CurroExtra` **(nuevo)** | `src/StarterPlayerScripts/CurroExtra.client.lua` |

Borra la Baseplate y el SpawnLocation porque el juego crea su propio suelo.

Ajustes recomendados (el `.rbxlx` ya los trae):
- **Lighting → Technology = Future**: da luces más bonitas y brillo cartoon. Esta propiedad no se puede cambiar por script.
- **Workspace → StreamingEnabled = desactivado**: los interiores de las casas están muy lejos, en el cielo, y con streaming no cargarían a tiempo.

### Si ya tenías el juego en Studio (actualizar sin perder nada)
1. **Sustituye** el contenido de todos los scripts que ya tenías.
2. **Crea** los 4 scripts nuevos de la tabla (marcados como nuevo) con su nombre exacto.
3. Pon **Lighting → Technology** en **Future** y desactiva **Workspace → StreamingEnabled**.
4. Las partidas guardadas se conservan. El DataStore sigue siendo `TheCurroCats_v1`, y el color y el turbo antiguos del coche pasan solos al nuevo sistema de tuneo.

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
| Gatos, Mapa, Mochila, **Casas** y Bailes | Botones de la derecha | Botones de la derecha |
| Entrar o salir de una casa | Tocar el aviso de la puerta | E |
| Decorar (solo dentro de tu casa) | Botón **🛋️ DECORAR** | Botón **🛋️ DECORAR** |
| Colocar un mueble | Toca el suelo, ajusta con las flechas y pulsa ✔ | El mueble sigue al ratón: clic para colocar |
| Girar un mueble | Botón ⟳ | R |
| Cancelar | Botón ✖ | Esc |
| Nitro (si lo tienes) | Botón **NITRO** | Q |
| Salto hidráulico (si lo tienes) | Botón **SALTO** | X |
| Sirena (Patrulla Bigotes) | Botón **SIRENA** | H |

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

## Novedades de la gran actualización

### Ciudad cartoon
- Colores pastel y plástico liso.
- Árboles esponjosos con flores, arbustos, parterres de flores y farolas redondas.
- Pasos de cebra en todos los cruces y línea central discontinua.
- Rascacielos de colores.
- Fuentes nuevas en la plaza y en el parque (puedes beber en ellas).
- Carteles de zona: Plaza de Milica, Centro, Zona de tiendas, Parque de los gatos, Barrio de los Bigotes y Casa Curro.
- Gatos estilo chibi: cabeza más grande, ojos grandes con brillos y coloretes.

### 15 casas
Todas tienen exterior, interior con habitaciones, muebles iniciales, rincón para los gatos y colores a elegir.

| Casa | Precio |
|---|---|
| Casa Pequeña Clásica | gratis, es la casa inicial |
| Familiar Moderna | 1500 |
| Dos Plantas (con escalera y segunda planta decorable) | 2500 |
| Mediterránea | 3000 |
| De Campo | 2000 |
| Rosa | 1800 |
| Minimalista | 3500 |
| Con Jardín | 4000 |
| De Lujo | 8000 |
| Mansión | 15000 |
| De Madera | 2200 |
| Nórdica | 3000 |
| Futurista | 12000 |
| Con Piscina | 9000 |
| Casa Curro | 20000 |

Cómo funcionan:
- Cada jugador recibe una **parcela propia** en el barrio residencial. Hay 20 parcelas por servidor, una por jugador.
- Pulsa el botón **🏠 Casas** para:
  - ver el catálogo con una vista 3D, el nombre, el precio y los indicadores **TUYA** y **TU HOGAR**;
  - comprar (**COMPRAR**) y cambiar de hogar (**EQUIPAR**);
  - elegir el color de tu casa;
  - ir a tu casa.
- **Acceso** a tu casa:
  - 🔓 abierta;
  - 👥 amigos (solo tus amigos de Roblox y las personas que invites);
  - 🔒 cerrada (además echa a las visitas que haya dentro).
- Puedes **invitar** a jugadores (les aparece una ventana para aceptar), **visitar** sus casas y **echar visitas**.
- Las casas compradas, la casa equipada, los colores y los muebles se guardan.
- El servidor comprueba siempre el precio, la propiedad y los permisos. No se puede comprar sin dinero ni comprar dos veces.

### Decoración (botón 🛋️ DECORAR dentro de tu casa)
- Hay 58 muebles en las 19 categorías: sofás, camas, mesas, sillas, televisores, alfombras, lámparas, cuadros, plantas, estanterías, armarios, cocinas, neveras, decoración gatuna, juguetes, camas de gato, rascadores, comederos y bebederos.
- Para colocar un mueble, elige la categoría y pulsa **COMPRAR** o **COLOCAR**. Aparece un **fantasma** verde (cabe) o rojo (no cabe). Ajusta la posición, gíralo y confirma.
- Para cambiar un mueble que ya está puesto, toca encima. Puedes **moverlo**, **girarlo** o **guardarlo en el inventario**.
- Un mueble que ya has comprado se queda en tu inventario y se puede volver a colocar gratis.
- El servidor no deja colocar muebles fuera de la casa, atravesando paredes o la escalera, tapando la puerta, encima de otro mueble ni flotando. Los cuadros se pegan solos a la pared.
- **💾 GUARDAR CAMBIOS** guarda la decoración.
  - El juego no escribe en DataStore cada vez que mueves un mueble.
  - Como mucho hace una escritura cada 7 segundos por jugador. Si pides guardar antes, queda una sola escritura pendiente.
  - También guarda solo cada 90 segundos y al salir del juego.
  - Si DataStore falla, lo reintenta con espera creciente.

### Los gatos usan los muebles
Dentro de una casa aparecen los gatos desbloqueados del dueño (en la Casa Curro pública salen los 6). Van solos a:
- dormir en camas y cojines;
- comer en comederos y neveras;
- beber en bebederos;
- afilarse las uñas en los rascadores;
- jugar con los juguetes;
- sentarse en los sofás.

Tu gato también puede usarlos: acércate y pulsa **Dormir**, **Comer**, **Beber**, **Rascar** o **Jugar**. Cada acción mejora tus estadísticas.

### Casa Curro (la casa real de los gatos)
- Hay una **Casa Curro pública** que siempre se puede visitar, en el sitio de la antigua: es el objetivo de la misión 4.
- También se puede comprar como hogar propio por 20000.
- Por fuera tiene orejas de gato, huellas y una terraza con suelo de barro (terracota), muro blanco, banco y maceta de rayas, como en la foto de Nene.
- Por dentro tiene salón, cocina, dormitorio y el **cuarto de los gatos**, con los 6 rincones con su nombre: cama, comedero y bebedero para cada uno.
- **Importante:** es una estructura **editable y provisional**. No he inventado cómo es la casa real. Para dejarla igual, mándame fotos de:
  - la fachada y la entrada;
  - el salón;
  - la cocina;
  - las habitaciones;
  - los rincones donde duermen, comen y juegan los gatos.

  La distribución está en `HouseConfig.CurroLayout` y el aspecto en `HouseBuilder.lua` (busca `curro`).

### Coches de todo tipo y taller de tuneo
- Ahora hay **21 vehículos originales**:
  - compactos, urbanos y berlinas;
  - familiar, taxi, furgoneta y pickup;
  - SUV y todoterreno 4x4;
  - clásico, lowrider y muscle car;
  - patrulla ficticia con sirena;
  - deportivos y superdeportivos;
  - monster truck, moto y limusina.
- Todos se pueden probar gratis en el aparcamiento del concesionario Ruedas Felinas.
- En el concesionario hay tarjetas con vista 3D, velocidad, aceleración, precio y los botones COMPRAR y SELECCIONAR.
- **Taller de tuneo El Tornillo**. Ves una vista previa del coche y solo pagas al pulsar **INSTALAR**. Puedes cambiar:

| Mejora | Opciones o efecto |
|---|---|
| Pintura | 12 colores, oro y cromo incluidos |
| Rayas de carreras | varios colores |
| Llantas | cromo, oro, negras y neón |
| Ruedas | normales, grandes y monster |
| Alerón | pequeño, GT o gigante |
| Neones bajos | 5 colores |
| Suspensión | baja o alta |
| Hidráulica | salta con el coche |
| Nitro | acelerón de 2,5 segundos |
| Turbo | +25 % de velocidad |

- El tuneo se guarda **por coche**.

## Novedades: Historia, Online, mascotas y Barrio Nuevo

### Portada y modos
- Al entrar sale una **pantalla de carga** con todos los gatos, el título y los botones **EMPEZAR** y **TIENDA**.
- **EMPEZAR** deja elegir:
  - **MODO HISTORIA**: «La gran estafa de las Ratas Bandidas», 8 misiones cortas con cinemáticas, tiempo y estrellas.
  - **MODO ONLINE**: aquí se compra todo (gatos, huevos, coches, motos, tuneo, peluquería, casas, muebles y garajes) y se pueden robar coches.
- Se cambia de modo cuando quieras en **MODO → Online / Historia**. La comida se puede comprar en los dos modos.

### Menú por categorías (arriba a la izquierda)
**MI GATO · CASA · VEHÍCULOS · CIUDAD · TIENDA · MODO · AJUSTES**. Cada botón abre una fila con sus opciones. CIUDAD trae un **GPS** con todos los sitios.

### Modo Historia (8 misiones)
1. Bienvenidos a Curro City.
2. Ruedas prestadas: contrarreloj en coche.
3. Persecución de la furgoneta de las ratas.
4. Infiltración en el almacén del puerto sin que te vean los guardias.
5. Carrera de motos contra La Rayas.
6. Huida hasta el puerto con 3 perseguidores.
7. Caza de ratas en la plaza.
8. Duelo final con el Rey Rata en la azotea de la Torre Bigote.

El premio final es el gato **Curro Dorado** y el coche **Tigre Hyper dorado**. Cada misión da 1 a 3 estrellas y se puede repetir.

### Gatos y mascotas
- **15 gatos**, cada uno con su rareza. Al comprar uno sale una **presentación 3D** del gato girando.
- **Huevos** Común, Raro y Legendario, con animación de eclosión. Mascotas: gatitos, perrito, conejo, zorro, panda, unicornio y dragón.
- Las mascotas te siguen y crecen de Bebé a Joven y a Adulto.
- Botones a la derecha: **COGER** (tecla **G**) para llevarla en brazos, **Comer** y **Mimos**.

### Robar coches (solo Online)
- Acércate al coche de otro jugador fuera de las zonas seguras y mantén **F** 2,5 s. Al dueño le sale una alerta.
- Lleva el coche robado al **Desguace** y cobrarás MILICASH. El dueño no pierde su coche: lo vuelve a llamar.
- Con el **modo pasivo** (en AJUSTES) nadie te roba, pero tú tampoco puedes robar.

### Barrio Nuevo (la ciudad casi el doble de grande)
- **Torre Bigote**, con ascensor a la azotea, y el Gran Banco.
- **Calle de restaurantes**: pizzería, sushi, hamburguesas y heladería.
- **Peluquería** con 8 tintes y brillo, **concesionario de motos** con 6 motos y **taller de motos**.
- **3 garajes en venta**, desde los que puedes sacar cualquiera de tus vehículos.
- **Comisaría**, desguace, carrusel, almacén y puerto.
- **4 territorios conquistables**: quédate 10 s dentro y te dan MILICASH cada minuto.

### Casas
- Todas las casas tienen ahora farolillos, jardineras, molduras, número y escalón.
- El catálogo tiene un botón **VER POR DENTRO**, con vista 3D girable del interior.
- **139 muebles** en 29 categorías: baño, despacho, gaming, música, jardín, piscina, fiesta, Navidad, deporte, infantil…

## Cómo probar la actualización
1. Abre `TheCurroCats.rbxlx` y pulsa **Play**. En la Salida debe aparecer `Servidor listo` y `Casas y decoracion listas`.
2. **Casas:**
   1. Pulsa **🏠 Casas → MI CASA → IR A MI CASA**. Entras en tu casa inicial, que ya trae muebles.
   2. Pulsa **🛋️ DECORAR**, coloca un mueble, muévelo, gíralo, guárdalo en el inventario y pulsa **GUARDAR CAMBIOS**.
   3. Sal por la puerta. Fuera verás tu casa con un cartel con tu nombre.
3. **Comprar:** para probar compras rápido, sube temporalmente `Config.StartMoney` en `CurroConfig` (por ejemplo a 50000). En Studio sin guardado activado cada sesión empieza de cero, así que se aplica siempre. Compra una casa, pulsa **EQUIPAR** y entra. **Devuélvelo a 50 antes de publicar.**
4. **Multijugador:** ve a **Test → Clients and Servers**, elige 2 jugadores y pulsa Start. Con uno, invita al otro desde **MI CASA**. Prueba los modos abierta, amigos y cerrada, la visita y echar visitas. Comprueba que el invitado no ve el botón DECORAR en una casa ajena.
5. **Coches:** compra un coche en Ruedas Felinas y llévalo al Taller El Tornillo. Instala nitro e hidráulica y prueba Q y X conduciendo. En móvil salen los botones NITRO y SALTO.
6. **Historia:** EMPEZAR → MODO HISTORIA → MODO → Historia → JUGAR. Sigue los anillos amarillos.
7. **Online:** MODO → Online, compra un huevo en TIENDA → Huevos y pulsa G para coger a tu mascota. Con 2 jugadores, roba el coche del otro en una carretera del Barrio Nuevo.
8. **Guardado:** publica el juego y activa **Enable Studio Access to API Services**. Sal, vuelve a entrar y comprueba que conservas las casas, los muebles en su sitio, los colores y el tuneo.

## Próximas fases
- Fase 7: aeropuerto, persecuciones de policía, zona industrial, museo, cine, bolera, recreativos y acuario.
- Fase 8: llegar a unos 100 vehículos, negocios propios y más trabajos (taxista, cocinero, mecánico…).
- Casa Curro real: rehacerla con las fotos de la casa de verdad.
- Fase 9: sistema propio de salas privadas con invitación (TeleportService) y amigos.
- Fase 10: optimización (StreamingEnabled y LOD) y publicación en iOS y Android a través de Roblox.
