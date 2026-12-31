# Arquitectura

**El servidor decide; el cliente enseña y conduce.** Ningún remoto acepta monedas, puntos ni posiciones de premio: el cliente solo pide («quiero recoger», «he tocado este timbre») y el servidor comprueba fase, distancia, tiempo de trayecto, turno y ritmo de peticiones.

## Servidor (`ServerScriptService`)

| Módulo | Qué hace |
|---|---|
| `Main` | arranque y orden de carga |
| `MatchManager` | espera, cuenta atrás, partida según el modo, puestos y bonificación, paseo libre al acabar, resultados, votación (empates al azar entre los empatados), prueba de moto |
| `DeliveryManager` | el turno de cada jugador (lista de pizzas y casas), horneado según el chef, recoger → timbre → puerta → entregar → volver; dos minutos por casa y propinas |
| `CustomerManager` | clientes, puertas, trabajadores de la pizzería |
| `TrafficManager` | 150 coches simulados: carriles, semáforos, distancias, giros, cortes |
| `WeatherManager` | reloj, clima y eventos; antes de cortar una calle comprueba que todos los clientes siguen accesibles |
| `EconomyManager` | pagos por transacción única, misiones, logros, premio diario |
| `GarageManager` | motos, piezas, plazas de garaje, configuraciones, chefs, casas, ropa y personaje |
| `HomeManager` | entrar y salir de casa, comprar, colocar y vender muebles, acabados, plantas, dormir |
| `BikeManager` / `PlayerManager` | motos y jugadores en el mundo |
| `DataManager` | perfiles con bloqueo de sesión, reintentos, autoguardado y cierre |
| `SecurityManager` | tipos y ritmo de los remotos, control de velocidad y teletransporte |

## Cliente

`StarterPlayerScripts`: `BikeController` (física arcade), `BikeVisuals`, `CameraController`, `GPSController`, `MobileControls`, `InputController`, `ActionController` (el botón contextual), `NpcController`, `TrafficController` (dibuja los coches), `AmbienceController` (luz, clima, farolas), `SceneController` (portada, garaje y tienda en 3D), `HomeController` (construir y pasear por casa), `QualityController`, `SoundController`.
`StarterGui`: una pantalla por módulo.

## Compartido (`ReplicatedStorage.Modules`)

- `World`: `CityLayout` y `RoadNetwork` (calles y carriles), `Route` (rutas), `CityPlan` (edificios y direcciones), `Traffic`. Son deterministas: servidor, cliente y montaje calculan lo mismo, así que el GPS y el tráfico usan exactamente la carretera que se ve.
- `Bike`: `BikeCatalog`, `BikeDynamics`, `BikeFactory`.
- `Home`: `HomeCatalog` (muebles por categorías, paredes, suelos y techos), `HomeRules` (qué cabe y dónde; lo comprueban igual cliente y servidor), `HomeBuilder`.
- `Character`: catálogo, constructor R15, poses y animador.
- `Game`: `Config` (todos los números), `Modes`, `Economy`, `Pizzas`, `Chefs`, `Estate` (casas y garajes), `Progress`, `Profile`, `Net` (lista de remotos), `State` (estado público), `AssetIds`.

## Decisiones que conviene conocer

- **Animación por código.** Las poses se calculan (`Poses`, `RigAnimator`) y se aplican a un esqueleto R15 estándar. No dependen de animaciones subidas a una cuenta, así que funcionan en cualquier copia del juego.
- **Tráfico ligero.** El servidor simula puntos sobre carriles y manda posiciones comprimidas; cada cliente dibuja solo los coches cercanos.
- **Las motos no tienen vida ni daño.** No existe ese dato en ningún sitio.
- **Cambiar precios, tiempos o premios:** `Config`, `Modes`, `Pizzas`, `Chefs`, `Estate`, `HomeCatalog`, `BikeCatalog`, `CharacterCatalog` y `Progress`.
