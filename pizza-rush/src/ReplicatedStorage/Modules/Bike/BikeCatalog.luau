--!strict
-- Motos y piezas a la venta. `stats` son multiplicadores; `look` alimenta a BikeFactory.
local BikeCatalog = {}
local rgb = Color3.fromRGB

export type Stats = { topSpeed: number, accel: number, brake: number, grip: number, handling: number, suspension: number }
export type Bike = {
	id: string,
	name: string,
	body: string,
	price: number,
	level: number,
	achievement: string?,
	description: string,
	stats: Stats,
	engine: string,
	paint: string,
}
export type Part = { id: string, name: string, price: number, level: number, look: { [string]: any }, stats: { [string]: number }? }

-- topSpeed en studs/s; accel y brake en studs/s²; grip = aceleración lateral máxima.
BikeCatalog.BIKES = {
	{ id = "scooter_classic", name = "Scooter Classic", body = "scooter", price = 0, level = 1, engine = "scooter", paint = "rojo",
		description = "La de toda la vida: ágil, noble y perfecta para callejear.",
		stats = { topSpeed = 86, accel = 40, brake = 92, grip = 132, handling = 1.1, suspension = 1 } },
	{ id = "street_racer", name = "Street Racer", body = "sport", price = 2500, level = 3, engine = "sport", paint = "azul",
		description = "Carenado deportivo y mucha punta en las avenidas.",
		stats = { topSpeed = 92, accel = 42, brake = 98, grip = 138, handling = 1, suspension = 0.95 } },
	{ id = "electric_x", name = "Electric X", body = "electric", price = 4800, level = 6, engine = "electric", paint = "blanco",
		description = "Par instantáneo y silencio absoluto. Sale disparada de cada timbre.",
		stats = { topSpeed = 88, accel = 50, brake = 100, grip = 134, handling = 1.05, suspension = 1 } },
	{ id = "trail_king", name = "Trail King", body = "trail", price = 6200, level = 9, engine = "scooter", paint = "naranja",
		description = "Suspensión larga: vuela en las rampas y ni nota los baches.",
		stats = { topSpeed = 88, accel = 43, brake = 92, grip = 136, handling = 1.07, suspension = 1.3 } },
	{ id = "night_beast", name = "Night Beast", body = "cruiser", price = 9000, level = 13, engine = "cruiser", paint = "negro",
		description = "Un monstruo de cromo negro que ruge en la autopista.",
		stats = { topSpeed = 95, accel = 39, brake = 94, grip = 134, handling = 0.95, suspension = 1.05 } },
	{ id = "neon_phantom", name = "Neon Phantom", body = "electric", price = 14000, level = 18, engine = "electric", paint = "violeta",
		description = "Edición especial. Aparece, reparte y desaparece.",
		stats = { topSpeed = 92, accel = 46, brake = 98, grip = 138, handling = 1.03, suspension = 1.02 } },
	{ id = "golden_rush", name = "Golden Rush", body = "sport", price = 0, level = 1, achievement = "leyenda", engine = "sport", paint = "oro",
		description = "Solo para leyendas: se desbloquea al entregar 500 pizzas.",
		stats = { topSpeed = 93, accel = 44, brake = 98, grip = 138, handling = 1.03, suspension = 1.05 } },
} :: { Bike }

local PAINTS = {
	{ "rojo", "Rojo Pepperoni", rgb(214, 38, 32), 0 }, { "azul", "Azul Costa", rgb(30, 98, 210), 0 }, { "blanco", "Blanco Mozzarella", rgb(244, 244, 240), 0 },
	{ "negro", "Negro Carbón", rgb(26, 27, 31), 150 }, { "verde", "Verde Albahaca", rgb(34, 138, 78), 150 }, { "naranja", "Naranja Horno", rgb(248, 118, 32), 150 },
	{ "amarillo", "Amarillo Maíz", rgb(250, 200, 40), 200 }, { "rosa", "Rosa Neón", rgb(250, 84, 160), 300 }, { "turquesa", "Turquesa", rgb(30, 196, 190), 300 },
	{ "violeta", "Violeta Fantasma", rgb(116, 60, 220), 450 }, { "cromo", "Cromo Espejo", rgb(206, 212, 220), 900 }, { "oro", "Oro Puro", rgb(244, 186, 56), 1500 },
}

local function paints(): { Part }
	local out = {}
	for _, p in PAINTS do
		table.insert(out, { id = p[1], name = p[2], price = p[4], level = 1, look = { color = p[3], chrome = p[1] == "cromo" or p[1] == "oro" } } :: any)
	end
	return out
end

local function part(id: string, name: string, price: number, level: number, look: { [string]: any }, stats: { [string]: number }?): Part
	return { id = id, name = name, price = price, level = level, look = look, stats = stats }
end

BikeCatalog.SLOTS = {
	{ id = "paint", name = "Pintura", parts = paints() },
	{ id = "vinyl", name = "Vinilos", parts = {
		part("none", "Sin vinilo", 0, 1, {}),
		part("racing", "Doble raya", 200, 1, { kind = "racing", color = rgb(255, 255, 255) }),
		part("flames", "Llamas", 450, 4, { kind = "flames", color = rgb(255, 150, 30) }),
		part("checker", "Damero", 350, 3, { kind = "checker", color = rgb(20, 20, 22) }),
		part("tricolor", "Tricolor", 500, 5, { kind = "tricolor", color = rgb(34, 138, 78) }),
	} },
	{ id = "rims", name = "Llantas", parts = {
		part("steel", "Acero", 0, 1, { spokes = 5, color = rgb(186, 190, 198) }),
		part("sport", "Deportivas", 300, 2, { spokes = 3, color = rgb(40, 42, 48) }),
		part("spokes", "Radios clásicos", 350, 2, { spokes = 9, color = rgb(214, 218, 224) }),
		part("gold", "Doradas", 700, 6, { spokes = 5, color = rgb(240, 186, 62) }),
		part("neon", "Aro de neón", 1200, 10, { spokes = 3, color = rgb(24, 24, 30), neon = rgb(60, 240, 230) }),
	} },
	{ id = "tires", name = "Neumáticos", parts = {
		part("street", "Calle", 0, 1, { width = 1 }),
		part("sport", "Deportivos", 600, 3, { width = 1.12 }, { grip = 1.03 }),
		part("rain", "Lluvia", 700, 5, { width = 1.05 }, { rain = 1.12 }),
		part("allroad", "Mixtos", 650, 4, { width = 1.2 }, { suspension = 1.04, grip = 1.01 }),
	} },
	{ id = "engine", name = "Motor", parts = {
		part("stock", "De serie", 0, 1, { color = rgb(120, 124, 130) }),
		part("stage1", "Centralita Fase 1", 900, 4, { color = rgb(200, 60, 40) }, { topSpeed = 1.01, accel = 1.03 }),
		part("stage2", "Fase 2 reforzado", 1800, 9, { color = rgb(240, 180, 50) }, { topSpeed = 1.02, accel = 1.05 }),
	} },
	{ id = "brakes", name = "Frenos", parts = {
		part("stock", "De serie", 0, 1, { color = rgb(150, 154, 160) }),
		part("disc", "Disco perforado", 500, 3, { color = rgb(214, 50, 40) }, { brake = 1.06 }),
		part("ceramic", "Cerámicos", 1100, 8, { color = rgb(250, 200, 50) }, { brake = 1.1 }),
	} },
	{ id = "suspension", name = "Suspensión", parts = {
		part("stock", "De serie", 0, 1, { color = rgb(60, 62, 68), lift = 0 }),
		part("comfort", "Largo recorrido", 550, 3, { color = rgb(250, 200, 50), lift = 0.14 }, { suspension = 1.12 }),
		part("race", "Competición", 950, 7, { color = rgb(210, 50, 40), lift = -0.08 }, { handling = 1.03, suspension = 1.04 }),
	} },
	{ id = "exhaust", name = "Escape", parts = {
		part("stock", "De serie", 0, 1, { color = rgb(150, 152, 158), pipes = 1 }),
		part("steel", "Doble acero", 400, 2, { color = rgb(206, 210, 216), pipes = 2 }, { accel = 1.01 }),
		part("titanium", "Titanio azulado", 900, 6, { color = rgb(92, 118, 190), pipes = 2 }, { accel = 1.02 }),
		part("flame", "Lanzallamas", 1600, 12, { color = rgb(36, 36, 40), pipes = 2, flame = true }, { accel = 1.02 }),
	} },
	{ id = "seat", name = "Asientos", parts = {
		part("black", "Negro", 0, 1, { color = rgb(28, 28, 32) }),
		part("brown", "Cuero marrón", 200, 1, { color = rgb(124, 76, 44) }),
		part("red", "Rojo deportivo", 250, 2, { color = rgb(170, 32, 30) }),
		part("cream", "Crema vintage", 300, 3, { color = rgb(238, 222, 190) }),
	} },
	{ id = "handlebar", name = "Manillares", parts = {
		part("standard", "Estándar", 0, 1, { rise = 0, width = 1 }),
		part("sport", "Semimanillar", 300, 2, { rise = -0.2, width = 0.86 }, { handling = 1.01 }),
		part("high", "Cuelgamonos", 450, 5, { rise = 0.7, width = 1.06 }),
		part("wide", "Ancho trail", 350, 3, { rise = 0.25, width = 1.22 }, { handling = 1.01 }),
	} },
	{ id = "led", name = "Luces LED", parts = {
		part("none", "Sin LED", 0, 1, {}),
		part("red", "LED rojo", 400, 3, { color = rgb(255, 50, 40) }),
		part("blue", "LED azul", 400, 3, { color = rgb(50, 130, 255) }),
		part("green", "LED verde", 400, 3, { color = rgb(60, 255, 120) }),
		part("rainbow", "LED arcoíris", 1500, 11, { color = rgb(255, 80, 220), rainbow = true }),
	} },
	{ id = "box", name = "Cajas de pizza", parts = {
		part("classic", "Clásica roja", 0, 1, { color = rgb(206, 40, 34), trim = rgb(250, 240, 220) }),
		part("thermal", "Térmica negra", 250, 2, { color = rgb(34, 34, 40), trim = rgb(250, 180, 50) }),
		part("retro", "Retro crema", 300, 3, { color = rgb(246, 230, 196), trim = rgb(206, 40, 34) }),
		part("slice", "Porción gigante", 1000, 8, { color = rgb(250, 206, 96), trim = rgb(206, 40, 34), slice = true }),
	} },
	{ id = "sticker", name = "Pegatinas", parts = {
		part("none", "Sin pegatina", 0, 1, {}),
		part("rush", "RUSH", 100, 1, { text = "RUSH", color = rgb(255, 230, 120) }),
		part("number7", "Dorsal 7", 100, 1, { text = "7", color = rgb(255, 255, 255) }),
		part("hot", "¡Caliente!", 150, 2, { text = "¡CALIENTE!", color = rgb(255, 120, 40) }),
		part("pepperoni", "I ♥ Pepperoni", 200, 3, { text = "I ♥ PEPPERONI", color = rgb(255, 90, 90) }),
	} },
} :: { { id: string, name: string, parts: { Part } } }

local bikeById: { [string]: Bike } = {}
for _, b in BikeCatalog.BIKES do
	bikeById[b.id] = b
end
BikeCatalog.bikeById = bikeById

local slotById: { [string]: { [string]: Part } } = {}
for _, slot in BikeCatalog.SLOTS do
	slotById[slot.id] = {}
	for _, p in slot.parts do
		slotById[slot.id][p.id] = p
	end
end
BikeCatalog.partById = slotById

export type Loadout = { [string]: string }

function BikeCatalog.defaultLoadout(bikeId: string): Loadout
	local out: Loadout = {}
	for _, slot in BikeCatalog.SLOTS do
		out[slot.id] = slot.parts[1].id
	end
	out.paint = bikeById[bikeId].paint
	return out
end

-- Límite de mejora: ninguna combinación comprada supera estos márgenes sobre la moto de serie.
BikeCatalog.CAPS = { topSpeed = 1.03, accel = 1.07, brake = 1.1, grip = 1.04, handling = 1.05, suspension = 1.2 }

function BikeCatalog.tuned(bikeId: string, loadout: Loadout): (Stats, number)
	local bike = bikeById[bikeId] or BikeCatalog.BIKES[1]
	local mult: { [string]: number } = { topSpeed = 1, accel = 1, brake = 1, grip = 1, handling = 1, suspension = 1 }
	local rain = 1
	for slotId, partId in loadout do
		local p = slotById[slotId] and slotById[slotId][partId]
		if p and p.stats then
			for stat, m in p.stats do
				if stat == "rain" then
					rain *= m
				else
					mult[stat] *= m
				end
			end
		end
	end
	local out: any = {}
	for stat, base in bike.stats :: any do
		out[stat] = base * math.min(mult[stat], (BikeCatalog.CAPS :: any)[stat])
	end
	return out, rain
end

return BikeCatalog
