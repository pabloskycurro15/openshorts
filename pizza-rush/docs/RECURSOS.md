# Sustituir los modelos provisionales

Motos, personajes, edificios y coches están construidos con piezas por código. Son funcionales y están pensados para poder cambiarlos sin tocar la lógica.

## Motos → `ReplicatedStorage.BikeAssets`

Model con este nombre, mirando hacia **−Z**, 1 stud ≈ 28 cm:

| Nombre | Origen (pivote) |
|---|---|
| `<moto>_Body` | en el suelo, bajo el centro de la moto |
| `<moto>_Fork` | igual que Body (horquilla, manillar) |
| `<moto>_Wheel` | centro de la rueda, eje en X |

`<moto>`: `scooter_classic`, `street_racer`, `electric_x`, `trail_king`, `night_beast`, `neon_phantom`, `golden_rush`. Las piezas con atributo `Paint = true` toman el color elegido por el jugador. Asiento, faros, choques y suspensión siguen funcionando. Al cambiar un grupo dejan de verse sus piezas personalizables (vinilos, escape…).

## Personajes → `CharacterAssets` y `CustomerAssets`

Model llamado `<ranura>_<id>` (p. ej. `helmet_full`) con `PrimaryPart` centrada en la cabeza o el torso. Lo que haya en `CustomerAssets` solo lo usan clientes y trabajadores.

## Logotipo → `UIAssets`

Un `ImageLabel` llamado `Logo` sustituye al título escrito de la portada.

## Que no se pierdan al volver a montar

El montaje parte de `default.project.json`, donde esas carpetas están vacías. Guarda tus modelos como `.rbxm` y cambia la carpeta por `"BikeAssets": { "$path": "assets/BikeAssets" }`.

## Edificios

Cada tipo está en `src/ServerStorage/WorldBuilder`. El plano (`CityPlan`) fija solar, puerta y dirección; el constructor solo dibuja.
