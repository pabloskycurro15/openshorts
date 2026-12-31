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
	achievement: string?,
	description: string,
	stats: Stats,
	engine: string,
	paint: string,
	kit: { [string]: string }?, -- piezas que trae de serie y son gratis para ella
}
export type Part = { id: string, name: string, price: number, look: { [string]: any }, stats: { [string]: number }? }

-- topSpeed en studs/s; accel y brake en studs/s²; grip = aceleración lateral máxima.
BikeCatalog.BIKES = {
	{ id = "scooter_classic", name = "Scooter Classic", body = "scooter", price = 0, engine = "scooter", paint = "rojo",
		description = "La de toda la vida: ágil, noble y perfecta para callejear.",
		stats = { topSpeed = 86, accel = 40, brake = 92, grip = 132, handling = 1.1, suspension = 1 } },
	{ id = "street_racer", name = "Street Racer", body = "sport", price = 2500, engine = "sport", paint = "azul",
		description = "Carenado deportivo y mucha punta en las avenidas.",
		stats = { topSpeed = 92, accel = 42, brake = 98, grip = 138, handling = 1, suspension = 0.95 } },
	{ id = "electric_x", name = "Electric X", body = "electric", price = 4800, engine = "electric", paint = "blanco",
		description = "Par instantáneo y silencio absoluto. Sale disparada de cada timbre.",
		stats = { topSpeed = 88, accel = 50, brake = 100, grip = 134, handling = 1.05, suspension = 1 } },
	{ id = "trail_king", name = "Trail King", body = "trail", price = 6200, engine = "scooter", paint = "naranja",
		description = "Suspensión larga: vuela en las rampas y ni nota los baches.",
		stats = { topSpeed = 88, accel = 43, brake = 92, grip = 136, handling = 1.07, suspension = 1.3 } },
	{ id = "night_beast", name = "Night Beast", body = "cruiser", price = 9000, engine = "cruiser", paint = "negro",
		description = "Un monstruo de cromo negro que ruge en la autopista.",
		stats = { topSpeed = 95, accel = 39, brake = 94, grip = 134, handling = 0.95, suspension = 1.05 } },
	{ id = "neon_phantom", name = "Neon Phantom", body = "electric", price = 14000, engine = "electric", paint = "violeta",
		description = "Edición especial. Aparece, reparte y desaparece.",
		stats = { topSpeed = 92, accel = 46, brake = 98, grip = 138, handling = 1.03, suspension = 1.02 } },
	{ id = "abeja", name = "Abeja Exprés", body = "scooter", price = 1200, engine = "scooter", paint = "amarillo",
		description = "Pequeña, rayada y con muy buen genio. Gira en una baldosa.",
		kit = { vinyl = "racing_black", box = "honey", flag = "pizza", windshield = "short" },
		stats = { topSpeed = 87, accel = 44, brake = 95, grip = 134, handling = 1.14, suspension = 1 } },
	{ id = "dakar", name = "Rally Dakar", body = "trail", price = 11000, engine = "scooter", paint = "arena",
		description = "Maletas, cúpula alta y defensas: del horno al desierto sin parar.",
		kit = { windshield = "tall", guards = "panniers", tires = "allroad", flag = "rush", box = "crate" },
		stats = { topSpeed = 91, accel = 45, brake = 95, grip = 138, handling = 1.08, suspension = 1.4 } },
	{ id = "infernal", name = "Chopper Infernal", body = "cruiser", price = 17000, engine = "cruiser", paint = "granate",
		description = "Manillar por las nubes, llamas en el depósito y fuego en el escape.",
		kit = { handlebar = "high", vinyl = "flames", exhaust = "flame", guards = "saddlebags", rims = "spokes", headlight = "yellow" },
		stats = { topSpeed = 96, accel = 42, brake = 96, grip = 135, handling = 0.97, suspension = 1.08 } },
	{ id = "turbo_rr", name = "Turbo 1000 RR", body = "sport", price = 26000, engine = "sport", paint = "verde_acido",
		description = "Nacida en un circuito. El alerón no es de adorno.",
		kit = { wing = "gt", windshield = "racing", handlebar = "sport", rims = "sport", box = "aero", headlight = "ice" },
		stats = { topSpeed = 97, accel = 46, brake = 101, grip = 141, handling = 1.02, suspension = 0.98 } },
	{ id = "cyber_one", name = "Cyber One", body = "electric", price = 40000, engine = "electric", paint = "grafito",
		description = "Viene del futuro para que la pizza llegue ayer.",
		kit = { wheelglow = "cyan", led = "cyan", wing = "fins", box = "neon", rims = "disc", headlight = "ice", trail = "cyan" },
		stats = { topSpeed = 95, accel = 51, brake = 102, grip = 140, handling = 1.06, suspension = 1.05 } },
	{ id = "golden_rush", name = "Golden Rush", body = "sport", price = 0, achievement = "leyenda", engine = "sport", paint = "oro",
		description = "Solo para leyendas: se desbloquea al entregar 150 pizzas.",
		stats = { topSpeed = 93, accel = 44, brake = 98, grip = 138, handling = 1.03, suspension = 1.05 } },
} :: { Bike }

local PAINTS = {
	{ "rojo", "Rojo Pepperoni", rgb(214, 38, 32), 0 }, { "azul", "Azul Costa", rgb(30, 98, 210), 0 }, { "blanco", "Blanco Mozzarella", rgb(244, 244, 240), 0 },
	{ "negro", "Negro Carbón", rgb(26, 27, 31), 150 }, { "verde", "Verde Albahaca", rgb(34, 138, 78), 150 }, { "naranja", "Naranja Horno", rgb(248, 118, 32), 150 },
	{ "amarillo", "Amarillo Maíz", rgb(250, 200, 40), 200 }, { "rosa", "Rosa Neón", rgb(250, 84, 160), 300 }, { "turquesa", "Turquesa", rgb(30, 196, 190), 300 },
	{ "violeta", "Violeta Fantasma", rgb(116, 60, 220), 450 }, { "cromo", "Cromo Espejo", rgb(206, 212, 220), 900 }, { "oro", "Oro Puro", rgb(244, 186, 56), 1500 },
	{ "granate", "Granate Vino", rgb(112, 18, 34), 200 }, { "arena", "Arena Desierto", rgb(206, 172, 116), 200 }, { "grafito", "Grafito", rgb(68, 72, 80), 200 },
	{ "cielo", "Azul Cielo", rgb(112, 188, 244), 250 }, { "menta", "Menta", rgb(140, 226, 186), 250 }, { "lila", "Lila", rgb(190, 158, 244), 250 },
	{ "coral", "Coral", rgb(255, 122, 104), 300 }, { "verde_acido", "Verde Ácido", rgb(146, 232, 40), 350 }, { "marino", "Azul Marino", rgb(18, 38, 84), 250 },
	{ "chocolate", "Chocolate", rgb(92, 56, 36), 250 }, { "cobre", "Cobre", rgb(196, 110, 66), 1000 }, { "zafiro", "Zafiro Metalizado", rgb(30, 70, 200), 1200 },
}
local METALLIC = { cromo = true, oro = true, cobre = true, zafiro = true }

local function paints(): { Part }
	local out = {}
	for _, p in PAINTS do
		table.insert(out, { id = p[1], name = p[2], price = p[4], look = { color = p[3], chrome = METALLIC[p[1]] == true } } :: any)
	end
	return out
end

local function part(id: string, name: string, price: number, look: { [string]: any }, stats: { [string]: number }?): Part
	return { id = id, name = name, price = price, look = look, stats = stats }
end

BikeCatalog.SLOTS = {
	{ id = "paint", name = "Pintura", parts = paints() },
	{ id = "vinyl", name = "Vinilos", parts = {
		part("none", "Sin vinilo", 0, {}),
		part("racing", "Doble raya", 200, { kind = "racing", color = rgb(255, 255, 255) }),
		part("flames", "Llamas", 450, { kind = "flames", color = rgb(255, 150, 30) }),
		part("checker", "Damero", 350, { kind = "checker", color = rgb(20, 20, 22) }),
		part("tricolor", "Tricolor", 500, { kind = "tricolor", color = rgb(34, 138, 78) }),
		part("racing_black", "Doble raya negra", 200, { kind = "racing", color = rgb(22, 22, 26) }),
		part("racing_gold", "Doble raya dorada", 350, { kind = "racing", color = rgb(244, 186, 56) }),
		part("flames_blue", "Llamas azules", 550, { kind = "flames", color = rgb(40, 120, 255) }),
		part("flames_green", "Llamas verdes", 550, { kind = "flames", color = rgb(60, 220, 90) }),
		part("checker_red", "Damero rojo", 400, { kind = "checker", color = rgb(206, 40, 34) }),
		part("racing_pink", "Doble raya rosa", 300, { kind = "racing", color = rgb(255, 110, 180) }),
	} },
	{ id = "rims", name = "Llantas", parts = {
		part("steel", "Acero", 0, { spokes = 5, color = rgb(186, 190, 198) }),
		part("sport", "Deportivas", 300, { spokes = 3, color = rgb(40, 42, 48) }),
		part("spokes", "Radios clásicos", 350, { spokes = 9, color = rgb(214, 218, 224) }),
		part("gold", "Doradas", 700, { spokes = 5, color = rgb(240, 186, 62) }),
		part("neon", "Aro de neón", 1200, { spokes = 3, color = rgb(24, 24, 30), neon = rgb(60, 240, 230) }),
		part("white", "Blancas", 300, { spokes = 5, color = rgb(244, 244, 242) }),
		part("red", "Rojo racing", 400, { spokes = 6, color = rgb(214, 40, 34) }),
		part("star", "Estrella", 550, { spokes = 7, color = rgb(120, 126, 136) }),
		part("disc", "Turbina", 800, { spokes = 12, color = rgb(70, 74, 82) }),
		part("neon_pink", "Aro rosa neón", 1200, { spokes = 3, color = rgb(24, 24, 30), neon = rgb(255, 70, 190) }),
		part("neon_green", "Aro verde neón", 1200, { spokes = 3, color = rgb(24, 24, 30), neon = rgb(90, 255, 90) }),
	} },
	{ id = "tires", name = "Neumáticos", parts = {
		part("street", "Calle", 0, { width = 1 }),
		part("sport", "Deportivos", 600, { width = 1.12 }, { grip = 1.03 }),
		part("rain", "Lluvia", 700, { width = 1.05 }, { rain = 1.12 }),
		part("allroad", "Mixtos", 650, { width = 1.2 }, { suspension = 1.04, grip = 1.01 }),
		part("slick", "Slick de circuito", 1200, { width = 1.25 }, { grip = 1.04 }),
		part("monster", "Tacos gigantes", 1000, { width = 1.4 }, { suspension = 1.08 }),
	} },
	{ id = "engine", name = "Motor", parts = {
		part("stock", "De serie", 0, { color = rgb(120, 124, 130) }),
		part("stage1", "Centralita Fase 1", 900, { color = rgb(200, 60, 40) }, { topSpeed = 1.01, accel = 1.03 }),
		part("stage2", "Fase 2 reforzado", 1800, { color = rgb(240, 180, 50) }, { topSpeed = 1.02, accel = 1.05 }),
		part("turbo", "Turbocompresor", 3200, { color = rgb(60, 130, 230) }, { topSpeed = 1.025, accel = 1.06 }),
		part("nitro", "Kit nitro", 5000, { color = rgb(150, 70, 240) }, { topSpeed = 1.03, accel = 1.07 }),
	} },
	{ id = "brakes", name = "Frenos", parts = {
		part("stock", "De serie", 0, { color = rgb(150, 154, 160) }),
		part("disc", "Disco perforado", 500, { color = rgb(214, 50, 40) }, { brake = 1.06 }),
		part("ceramic", "Cerámicos", 1100, { color = rgb(250, 200, 50) }, { brake = 1.1 }),
		part("carbon", "Carbono", 1800, { color = rgb(40, 40, 46) }, { brake = 1.1, handling = 1.01 }),
	} },
	{ id = "suspension", name = "Suspensión", parts = {
		part("stock", "De serie", 0, { color = rgb(60, 62, 68), lift = 0 }),
		part("comfort", "Largo recorrido", 550, { color = rgb(250, 200, 50), lift = 0.14 }, { suspension = 1.12 }),
		part("race", "Competición", 950, { color = rgb(210, 50, 40), lift = -0.08 }, { handling = 1.03, suspension = 1.04 }),
		part("jump", "Saltarina", 1400, { color = rgb(60, 220, 120), lift = 0.2 }, { suspension = 1.2 }),
		part("low", "Rebajada", 800, { color = rgb(150, 70, 240), lift = -0.14 }, { handling = 1.04 }),
	} },
	{ id = "exhaust", name = "Escape", parts = {
		part("stock", "De serie", 0, { color = rgb(150, 152, 158), pipes = 1 }),
		part("steel", "Doble acero", 400, { color = rgb(206, 210, 216), pipes = 2 }, { accel = 1.01 }),
		part("titanium", "Titanio azulado", 900, { color = rgb(92, 118, 190), pipes = 2 }, { accel = 1.02 }),
		part("flame", "Lanzallamas", 1600, { color = rgb(36, 36, 40), pipes = 2, flame = true }, { accel = 1.02 }),
		part("gold", "Doble dorado", 1100, { color = rgb(240, 186, 62), pipes = 2 }, { accel = 1.02 }),
		part("carbon", "Carbono", 1300, { color = rgb(34, 34, 40), pipes = 1 }, { accel = 1.02 }),
		part("red", "Rojo racing", 700, { color = rgb(206, 40, 34), pipes = 2 }, { accel = 1.01 }),
	} },
	{ id = "seat", name = "Asientos", parts = {
		part("black", "Negro", 0, { color = rgb(28, 28, 32) }),
		part("brown", "Cuero marrón", 200, { color = rgb(124, 76, 44) }),
		part("red", "Rojo deportivo", 250, { color = rgb(170, 32, 30) }),
		part("cream", "Crema vintage", 300, { color = rgb(238, 222, 190) }),
		part("blue", "Azul marino", 250, { color = rgb(30, 50, 100) }), part("green", "Verde oliva", 250, { color = rgb(82, 96, 52) }),
		part("pink", "Rosa chicle", 300, { color = rgb(250, 130, 180) }), part("white", "Blanco nieve", 350, { color = rgb(244, 244, 242) }),
		part("gold", "Dorado", 900, { color = rgb(226, 172, 60) }),
	} },
	{ id = "handlebar", name = "Manillares", parts = {
		part("standard", "Estándar", 0, { rise = 0, width = 1 }),
		part("sport", "Semimanillar", 300, { rise = -0.2, width = 0.86 }, { handling = 1.01 }),
		part("high", "Cuelgamonos", 450, { rise = 0.7, width = 1.06 }),
		part("wide", "Ancho trail", 350, { rise = 0.25, width = 1.22 }, { handling = 1.01 }),
		part("ape", "Cuelgamonos XXL", 800, { rise = 1.05, width = 1.1 }),
		part("narrow", "Mensajero estrecho", 350, { rise = 0.1, width = 0.8 }, { handling = 1.02 }),
	} },
	{ id = "headlight", name = "Color del faro", parts = {
		part("warm", "Blanco cálido", 0, { color = rgb(255, 244, 220) }), part("ice", "Blanco hielo", 250, { color = rgb(206, 230, 255) }),
		part("yellow", "Amarillo clásico", 250, { color = rgb(255, 206, 80) }), part("blue", "Azul", 450, { color = rgb(70, 140, 255) }),
		part("green", "Verde", 450, { color = rgb(90, 255, 130) }), part("pink", "Rosa", 450, { color = rgb(255, 110, 200) }),
		part("violet", "Violeta", 450, { color = rgb(170, 100, 255) }), part("red", "Rojo", 500, { color = rgb(255, 60, 50) }),
	} },
	{ id = "wheelglow", name = "Luces de rueda", parts = {
		part("none", "Sin luces", 0, {}), part("red", "Rojo", 450, { color = rgb(255, 50, 40) }), part("blue", "Azul", 450, { color = rgb(50, 130, 255) }),
		part("green", "Verde", 450, { color = rgb(60, 255, 120) }), part("cyan", "Cian", 450, { color = rgb(60, 240, 255) }),
		part("pink", "Rosa", 450, { color = rgb(255, 80, 200) }), part("orange", "Naranja", 450, { color = rgb(255, 140, 40) }),
		part("rainbow", "Arcoíris", 1800, { color = rgb(255, 80, 220), rainbow = true }),
	} },
	{ id = "trail", name = "Estela", parts = {
		part("none", "Sin estela", 0, {}), part("white", "Humo blanco", 400, { color = rgb(240, 240, 244) }), part("fire", "Fuego", 900, { color = rgb(255, 120, 30), color2 = rgb(255, 40, 20) }),
		part("cyan", "Neón cian", 900, { color = rgb(60, 240, 255), color2 = rgb(60, 90, 255) }), part("pink", "Neón rosa", 900, { color = rgb(255, 80, 200), color2 = rgb(150, 60, 255) }),
		part("green", "Ácida", 900, { color = rgb(150, 255, 60), color2 = rgb(30, 160, 60) }), part("gold", "Polvo de oro", 1500, { color = rgb(255, 214, 90), color2 = rgb(255, 150, 40) }),
		part("rainbow", "Arcoíris", 2500, { color = rgb(255, 80, 80), color2 = rgb(80, 120, 255), rainbow = true }),
	} },
	{ id = "windshield", name = "Cúpula", parts = {
		part("none", "Sin cúpula", 0, {}), part("short", "Corta ahumada", 300, { h = 0.7, color = rgb(40, 46, 54) }), part("tall", "Alta de viaje", 450, { h = 1.5, color = rgb(170, 200, 214) }),
		part("racing", "Burbuja racing", 600, { h = 0.95, color = rgb(60, 80, 100) }), part("amber", "Ámbar", 600, { h = 0.95, color = rgb(255, 160, 40) }),
		part("iris", "Iridio", 900, { h = 1.1, color = rgb(120, 90, 255) }),
	} },
	{ id = "wing", name = "Alerón", parts = {
		part("none", "Sin alerón", 0, {}), part("lip", "Colín", 350, { kind = "lip" }), part("gt", "GT de competición", 900, { kind = "gt" }),
		part("double", "Doble plano", 1300, { kind = "double" }), part("fins", "Aletas de tiburón", 1100, { kind = "fins" }),
	} },
	{ id = "guards", name = "Defensas y maletas", parts = {
		part("none", "Nada", 0, {}), part("bars", "Barras de defensa", 400, { kind = "bars", color = rgb(188, 192, 200) }), part("bars_red", "Defensas rojas", 500, { kind = "bars", color = rgb(214, 40, 34) }),
		part("panniers", "Maletas de aluminio", 800, { kind = "panniers", color = rgb(186, 190, 196) }), part("panniers_black", "Maletas negras", 900, { kind = "panniers", color = rgb(38, 40, 46) }),
		part("saddlebags", "Alforjas de cuero", 750, { kind = "saddlebags", color = rgb(112, 68, 40) }),
	} },
	{ id = "flag", name = "Banderín", parts = {
		part("none", "Sin banderín", 0, {}), part("pizza", "Porción de pizza", 250, { text = "🍕", color = rgb(255, 206, 80) }), part("rush", "RUSH", 250, { text = "RUSH", color = rgb(214, 40, 34) }),
		part("pirate", "Pirata", 400, { text = "☠", color = rgb(28, 28, 32) }), part("checker", "Meta", 400, { text = "🏁", color = rgb(236, 236, 236) }), part("heart", "Corazón", 300, { text = "♥", color = rgb(255, 110, 170) }),
	} },
	{ id = "led", name = "Luces LED", parts = {
		part("none", "Sin LED", 0, {}),
		part("red", "LED rojo", 400, { color = rgb(255, 50, 40) }),
		part("blue", "LED azul", 400, { color = rgb(50, 130, 255) }),
		part("green", "LED verde", 400, { color = rgb(60, 255, 120) }),
		part("cyan", "LED cian", 400, { color = rgb(60, 240, 255) }), part("pink", "LED rosa", 400, { color = rgb(255, 80, 200) }),
		part("violet", "LED violeta", 400, { color = rgb(150, 80, 255) }), part("orange", "LED naranja", 400, { color = rgb(255, 140, 40) }),
		part("white", "LED blanco", 400, { color = rgb(240, 246, 255) }),
		part("rainbow", "LED arcoíris", 1500, { color = rgb(255, 80, 220), rainbow = true }),
	} },
	{ id = "box", name = "Baúl de pizzas", parts = {
		part("classic", "Clásica roja", 0, { color = rgb(206, 40, 34), trim = rgb(250, 240, 220) }),
		part("thermal", "Térmica negra", 250, { color = rgb(34, 34, 40), trim = rgb(250, 180, 50) }),
		part("retro", "Retro crema", 300, { color = rgb(246, 230, 196), trim = rgb(206, 40, 34) }),
		part("slice", "Porción gigante", 1000, { color = rgb(250, 206, 96), trim = rgb(206, 40, 34), slice = true }),
		part("honey", "Panal", 350, { color = rgb(250, 196, 50), trim = rgb(30, 28, 26) }),
		part("crate", "Cajón de madera", 400, { color = rgb(170, 122, 76), trim = rgb(104, 70, 42), kind = "crate" }),
		part("aero", "Aerodinámico", 900, { color = rgb(44, 46, 54), trim = rgb(146, 232, 40), kind = "aero" }),
		part("tower", "Torre de cajas", 700, { color = rgb(238, 226, 200), trim = rgb(206, 40, 34), kind = "tower" }),
		part("neon", "Cubo de neón", 1600, { color = rgb(22, 24, 34), trim = rgb(60, 240, 255), kind = "neon" }),
		part("oven", "Horno de leña", 2000, { color = rgb(156, 84, 62), trim = rgb(255, 150, 50), kind = "oven" }),
		part("fridge", "Nevera retro", 800, { color = rgb(120, 206, 200), trim = rgb(236, 240, 242), kind = "fridge" }),
		part("chest", "Cofre del tesoro", 2500, { color = rgb(120, 72, 40), trim = rgb(244, 190, 60), kind = "chest" }),
	} },
	{ id = "boxcolor", name = "Color del baúl", parts = {
		part("stock", "El suyo", 0, {}), part("red", "Rojo", 120, { color = rgb(226, 30, 38) }), part("black", "Negro", 120, { color = rgb(34, 34, 40) }), part("white", "Blanco", 120, { color = rgb(244, 244, 242) }),
		part("blue", "Azul", 150, { color = rgb(36, 96, 206) }), part("green", "Verde", 150, { color = rgb(40, 146, 84) }), part("yellow", "Amarillo", 150, { color = rgb(250, 200, 40) }),
		part("pink", "Rosa", 200, { color = rgb(250, 100, 170) }), part("violet", "Violeta", 200, { color = rgb(116, 60, 220) }), part("gold", "Oro", 900, { color = rgb(244, 186, 56) }),
	} },
	{ id = "boxlight", name = "Luces del baúl", parts = {
		part("none", "Sin luces", 0, {}), part("taxi", "Letrero PIZZA", 500, { kind = "taxi", color = rgb(255, 206, 80) }), part("siren", "Sirena", 800, { kind = "siren", color = rgb(255, 50, 40) }),
		part("strip_blue", "Tiras azules", 450, { kind = "strip", color = rgb(50, 130, 255) }), part("strip_pink", "Tiras rosas", 450, { kind = "strip", color = rgb(255, 80, 200) }),
		part("strip_green", "Tiras verdes", 450, { kind = "strip", color = rgb(60, 255, 120) }), part("strip_rainbow", "Tiras arcoíris", 1500, { kind = "strip", color = rgb(255, 80, 220), rainbow = true }),
	} },
	{ id = "rack", name = "Soporte del baúl", parts = {
		part("standard", "De serie", 0, { rise = 0 }), part("low", "Bajo", 200, { rise = -0.12 }), part("high", "Elevado", 350, { rise = 0.45 }), part("sissy", "Respaldo cromado", 600, { rise = 0, back = true }),
	} },
	{ id = "sticker", name = "Pegatinas", parts = {
		part("none", "Sin pegatina", 0, {}),
		part("rush", "RUSH", 100, { text = "RUSH", color = rgb(255, 230, 120) }),
		part("number7", "Dorsal 7", 100, { text = "7", color = rgb(255, 255, 255) }),
		part("hot", "¡Caliente!", 150, { text = "¡CALIENTE!", color = rgb(255, 120, 40) }),
		part("pepperoni", "I ♥ Pepperoni", 200, { text = "I ♥ PEPPERONI", color = rgb(255, 90, 90) }),
		part("turbo", "TURBO", 100, { text = "TURBO", color = rgb(120, 230, 255) }), part("number1", "Dorsal 1", 100, { text = "1", color = rgb(255, 214, 90) }),
		part("number99", "Dorsal 99", 100, { text = "99", color = rgb(255, 255, 255) }), part("extra", "Extra de queso", 150, { text = "EXTRA QUESO", color = rgb(255, 220, 90) }),
		part("noolives", "Sin aceitunas", 150, { text = "SIN ACEITUNAS", color = rgb(150, 230, 120) }),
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
	for slot, id in bikeById[bikeId].kit or {} do
		out[slot] = id
	end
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
