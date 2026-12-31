--!strict
-- Casas y garajes a la venta. Su lugar en la ciudad lo pone CityPlan (plan.estates[id]).
local Estate = {}

-- w × d: planta en studs; `floors`: plantas que se pueden llegar a construir
export type House = { id: string, name: string, icon: string, price: number, w: number, d: number, floors: number, zone: string, about: string }
export type Garage = { id: string, name: string, price: number, zone: string, about: string }

Estate.HOUSES = {
	{ id = "estudio", name = "Estudio del Mercado", icon = "🏢", price = 0, w = 32, d = 28, floors = 1, zone = "Distrito comercial", about = "Pequeño, pero tuyo. A dos calles de la pizzería." },
	{ id = "adosado", name = "Adosado Jazmín", icon = "🏠", price = 6000, w = 40, d = 32, floors = 2, zone = "Residencial", about = "Dos plantas en un barrio tranquilo." },
	{ id = "loft", name = "Loft de la Fábrica", icon = "🏭", price = 11000, w = 52, d = 36, floors = 2, zone = "Zona industrial", about = "Techos altos y mucho espacio diáfano." },
	{ id = "playa", name = "Casa de la Playa", icon = "🏖️", price = 18000, w = 48, d = 40, floors = 3, zone = "Playa", about = "Tres plantas con el mar al otro lado de la calle." },
	{ id = "chalet", name = "Chalet del Bosque", icon = "🏡", price = 26000, w = 56, d = 44, floors = 3, zone = "Bosque", about = "Madera, silencio y la moto en la puerta." },
	{ id = "atico", name = "Ático Neón", icon = "🌆", price = 38000, w = 60, d = 44, floors = 3, zone = "Downtown", about = "Tres plantas en lo más alto de la ciudad." },
	{ id = "mansion", name = "Mansión Pepperoni", icon = "🏰", price = 75000, w = 76, d = 56, floors = 4, zone = "Sunset Hills", about = "Cuatro plantas enormes para montar lo que quieras." },
} :: { House }
Estate.DEFAULT_HOUSE = "estudio"
Estate.FLOOR_PRICE = 2500 -- cada planta nueva, por el número de plantas que ya hay

Estate.CAPACITY = 5 -- motos por garaje
Estate.GARAGES = {
	{ id = "rush", name = "Garaje Pizza Rush", price = 0, zone = "Junto a la pizzería", about = "El de todo repartidor. Caben 5 motos." },
	{ id = "puerto", name = "Garaje del Puerto Seco", price = 5000, zone = "Zona industrial", about = "Otras 5 plazas entre naves y contenedores." },
	{ id = "marea", name = "Garaje Marea", price = 9000, zone = "Playa", about = "5 plazas a un paso del paseo marítimo." },
	{ id = "torre", name = "Garaje Torre Central", price = 16000, zone = "Downtown", about = "5 plazas bajo los rascacielos." },
} :: { Garage }
Estate.DEFAULT_GARAGE = "rush"

local houseById: { [string]: House } = {}
for _, h in Estate.HOUSES do
	houseById[h.id] = h
end
Estate.houseById = houseById
local garageById: { [string]: Garage } = {}
for _, g in Estate.GARAGES do
	garageById[g.id] = g
end
Estate.garageById = garageById

return Estate
