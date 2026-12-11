-- THE CURRO CATS - Catalogo de casas y muebles
-- ModuleScript en ReplicatedStorage (lo usan servidor y cliente).

local HouseConfig = {}
local C = Color3.fromRGB

----------------------------------------------------------------------
-- 15 CASAS COMPRABLES
-- ext: fachada (w, d, h, roof, floors, rasgos)  |  int: interior (w, d, rooms, floors)
-- colors: paletas de pared que el jugador puede elegir
----------------------------------------------------------------------
HouseConfig.Order = {
	"clasica", "moderna", "dosplantas", "mediterranea", "campo", "rosa", "minimalista", "jardin",
	"lujo", "mansion", "madera", "nordica", "futurista", "piscina", "curro",
}

HouseConfig.Houses = {
	clasica = { name = "Casa Pequena Clasica", price = 0, desc = "Tu primera casita. Gratis!",
		ext = { w = 30, d = 24, h = 12, roof = "gable", roofColor = C(220, 90, 80), chimney = true, shutters = true },
		int = { w = 40, d = 30, rooms = "A", floor = C(214, 170, 120), wall = C(255, 240, 215) },
		colors = { C(255, 238, 200), C(200, 230, 255), C(210, 245, 200), C(255, 215, 215) } },
	moderna = { name = "Casa Familiar Moderna", price = 1500, desc = "Luminosa, con grandes ventanales.",
		ext = { w = 40, d = 28, h = 13, roof = "flat", roofColor = C(80, 80, 90), bigWindows = true, woodPanel = true },
		int = { w = 50, d = 40, rooms = "B", floor = C(225, 205, 175), wall = C(250, 250, 248) },
		colors = { C(245, 245, 245), C(60, 64, 72), C(200, 220, 235), C(250, 230, 200) } },
	dosplantas = { name = "Casa de Dos Plantas", price = 2500, desc = "Dos pisos y balcon con vistas.",
		ext = { w = 34, d = 26, h = 22, roof = "gable", roofColor = C(90, 110, 170), balcony = true, shutters = true },
		int = { w = 50, d = 40, rooms = "A", floors = 2, floor = C(200, 160, 120), wall = C(235, 245, 255) },
		colors = { C(190, 220, 255), C(255, 240, 200), C(220, 200, 250), C(250, 250, 250) } },
	mediterranea = { name = "Casa Mediterranea", price = 3000, desc = "Paredes blancas, arcos y tejas.",
		ext = { w = 38, d = 28, h = 13, roof = "tiles", roofColor = C(220, 120, 70), arches = true, blueShutters = true, plants = true },
		int = { w = 50, d = 40, rooms = "B", floor = C(225, 140, 90), floorMat = "Slate", wall = C(255, 252, 245) },
		colors = { C(255, 252, 245), C(255, 240, 210), C(240, 250, 255) } },
	campo = { name = "Casa de Campo", price = 2000, desc = "Porche, valla y aire de granja.",
		ext = { w = 34, d = 26, h = 12, roof = "gable", roofColor = C(110, 80, 60), porch = true, fence = true },
		int = { w = 48, d = 36, rooms = "A", floor = C(170, 120, 80), wall = C(250, 235, 210) },
		colors = { C(200, 70, 60), C(250, 235, 200), C(150, 190, 140), C(120, 170, 210) } },
	rosa = { name = "Casa Rosa", price = 1800, desc = "Dulce como un algodon de azucar.",
		ext = { w = 32, d = 24, h = 12, roof = "gable", roofColor = C(255, 255, 255), hearts = true, shutters = true },
		int = { w = 44, d = 34, rooms = "A", floor = C(250, 210, 225), wall = C(255, 230, 240) },
		colors = { C(255, 170, 205), C(255, 200, 225), C(230, 170, 255) } },
	minimalista = { name = "Casa Minimalista", price = 3500, desc = "Formas puras y mucho espacio.",
		ext = { w = 40, d = 28, h = 12, roof = "flat", roofColor = C(220, 220, 225), stacked = true, bigWindows = true },
		int = { w = 52, d = 40, rooms = "C", floor = C(235, 235, 235), wall = C(255, 255, 255) },
		colors = { C(250, 250, 250), C(200, 200, 205), C(40, 40, 45) } },
	jardin = { name = "Casa con Jardin Grande", price = 4000, desc = "Flores, arboles y fuente propia.",
		ext = { w = 34, d = 26, h = 12, roof = "gable", roofColor = C(100, 150, 90), bigGarden = true, fence = true, shutters = true },
		int = { w = 50, d = 40, rooms = "B", floor = C(190, 150, 110), wall = C(240, 255, 235) },
		colors = { C(255, 245, 220), C(220, 240, 200), C(255, 225, 200) } },
	lujo = { name = "Casa de Lujo", price = 8000, desc = "Columnas, detalles dorados y dos plantas.",
		ext = { w = 44, d = 30, h = 22, roof = "flat", roofColor = C(240, 220, 160), columns = true, gold = true, balcony = true },
		int = { w = 64, d = 48, rooms = "C", floors = 2, floor = C(240, 236, 228), floorMat = "Marble", wall = C(255, 250, 235) },
		colors = { C(255, 250, 235), C(235, 225, 210), C(250, 245, 255) } },
	mansion = { name = "Mansion Moderna", price = 15000, desc = "La casa mas grande de Curro City.",
		ext = { w = 54, d = 34, h = 24, roof = "flat", roofColor = C(60, 60, 70), wings = true, bigWindows = true, balcony = true, gold = true },
		int = { w = 80, d = 56, rooms = "C", floors = 2, floor = C(245, 245, 245), floorMat = "Marble", wall = C(250, 250, 250) },
		colors = { C(250, 250, 250), C(70, 72, 80), C(230, 220, 205) } },
	madera = { name = "Casa de Madera", price = 2200, desc = "Cabana de troncos muy acogedora.",
		ext = { w = 32, d = 26, h = 12, roof = "gable", roofColor = C(90, 60, 40), logs = true, chimney = true, porch = true },
		int = { w = 46, d = 36, rooms = "A", floor = C(160, 110, 70), wall = C(205, 150, 100), wallMat = "WoodPlanks" },
		colors = { C(170, 115, 70), C(140, 90, 55), C(200, 150, 100) } },
	nordica = { name = "Casa Nordica", price = 3000, desc = "Tejado muy inclinado y altillo.",
		ext = { w = 30, d = 28, h = 10, roof = "aframe", roofColor = C(40, 40, 45), bigWindows = true },
		int = { w = 46, d = 36, rooms = "A", floors = 2, floor = C(225, 210, 185), wall = C(250, 250, 250) },
		colors = { C(250, 250, 250), C(200, 60, 50), C(60, 70, 90) } },
	futurista = { name = "Casa Futurista", price = 12000, desc = "Cupula, luces de neon y estilo espacial.",
		ext = { w = 40, d = 34, h = 14, roof = "dome", roofColor = C(160, 230, 255), neon = true },
		int = { w = 64, d = 48, rooms = "C", floor = C(220, 230, 245), wall = C(240, 248, 255), neon = true },
		colors = { C(240, 248, 255), C(220, 200, 255), C(200, 255, 230) } },
	piscina = { name = "Casa con Piscina", price = 9000, desc = "Piscina en el jardin y terraza.",
		ext = { w = 40, d = 26, h = 13, roof = "flat", roofColor = C(250, 250, 250), pool = true, bigWindows = true, woodPanel = true },
		int = { w = 60, d = 44, rooms = "B", floor = C(230, 225, 215), wall = C(245, 252, 255) },
		colors = { C(250, 250, 250), C(255, 235, 200), C(210, 235, 255) } },
	curro = { name = "Casa Curro (THE CURRO CATS)", price = 20000, desc = "La casa de verdad de los seis gatos.",
		ext = { w = 44, d = 30, h = 13, roof = "gable", roofColor = C(200, 90, 60), catEars = true, terrace = true, plants = true, paws = true },
		int = { w = 64, d = 48, rooms = "C", floor = C(205, 110, 70), floorMat = "Slate", wall = C(255, 245, 230), curro = true },
		colors = { C(255, 245, 230), C(255, 230, 200), C(250, 250, 250) } },
}

----------------------------------------------------------------------
-- CASA CURRO: distribucion editable
-- Basada en las pistas de las fotos (terraza de baldosas de barro, macetas,
-- maceta de rayas naranjas y blancas, muro blanco con banco y vistas al mar).
-- Cambia estos datos cuando tengas fotos de las habitaciones reales.
----------------------------------------------------------------------
HouseConfig.CurroLayout = {
	-- Interior 64 x 48 dividido en: Salon (delante izq.), Cocina-comedor (detras izq.),
	-- Dormitorio (delante der.) y Cuarto de los gatos (detras der.)
	roomNames = {
		{ "SALON", -12, -10 }, { "COCINA", -12, 14 }, { "DORMITORIO", 20, -10 }, { "CUARTO DE LOS GATOS", 20, 14 },
	},
	-- Rincon de cada gato: su cama (con nombre), comedero y bebedero
	catCorners = {
		{ cat = "Milica", x = 12.3 }, { cat = "Nene", x = 15.7 }, { cat = "Cebolleta", x = 19.1 },
		{ cat = "Lechuga", x = 22.5 }, { cat = "Zanahoria", x = 25.9 }, { cat = "Langosta", x = 29.3 },
	},
	catBedZ = 20.5, feederZ = 16, waterZ = 13,
	-- Muebles fijos: { id del catalogo, x, z, rotacion en grados }
	furniture = {
		{ "sofa3", -16, -6, 0 }, { "sofa_puff", -8, -6, 0 }, { "tv_big", -14, -16, 180 },
		{ "rug_paw", -14, -11, 0 }, { "plant_pot", -29, -20, 0 }, { "deco_statue", 0, -12, 0 },
		{ "kitchen_counter", -28, 9, 90 }, { "kitchen_stove", -28, 15, 90 }, { "fridge_retro", -28, 20.5, 90 },
		{ "table_round", -14, 14, 0 }, { "chair_wood", -14, 9.8, 180 }, { "chair_wood", -14, 18.2, 0 },
		{ "bed_double", 22, -14, 0 }, { "wardrobe_big", 29.7, -2, 270 }, { "lamp_floor", 14, -20, 0 },
		{ "plant_tree", 29, -20, 0 }, { "scratch_tower", 29, 9, 0 }, { "toy_yarn", 20, 9, 0 },
		{ "toy_mouse", 24, 9, 0 }, { "plant_striped", -4, 20, 0 }, { "toy_wand", 0, 14, 0 },
	},
	paintings = { { "paint_milica", -14, 23 }, { "paint_paw", 20, 23 }, { "deco_poster", 20, -23 }, { "paint_sea", -20, -23 } },
}

----------------------------------------------------------------------
-- MUEBLES (19 categorias)
-- size = {ancho X, fondo Z, alto}; wall = va colgado en la pared; flat = alfombra
-- act = interaccion de los gatos: Sleep, Eat, Drink, Scratch, Play
----------------------------------------------------------------------
HouseConfig.Categories = {
	{ id = "sofas", name = "Sofas", icon = "🛋️" }, { id = "camas", name = "Camas", icon = "🛏️" },
	{ id = "mesas", name = "Mesas", icon = "🪵" }, { id = "sillas", name = "Sillas", icon = "🪑" },
	{ id = "teles", name = "Televisores", icon = "📺" }, { id = "alfombras", name = "Alfombras", icon = "🟫" },
	{ id = "lamparas", name = "Lamparas", icon = "💡" }, { id = "cuadros", name = "Cuadros", icon = "🖼️" },
	{ id = "plantas", name = "Plantas", icon = "🪴" }, { id = "estanterias", name = "Estanterias", icon = "📚" },
	{ id = "armarios", name = "Armarios", icon = "🚪" }, { id = "cocinas", name = "Cocinas", icon = "🍳" },
	{ id = "neveras", name = "Neveras", icon = "🧊" }, { id = "decogatos", name = "Deco gatuna", icon = "🐱" },
	{ id = "juguetes", name = "Juguetes", icon = "🧶" }, { id = "camasgato", name = "Camas de gato", icon = "😺" },
	{ id = "rascadores", name = "Rascadores", icon = "🐾" }, { id = "comederos", name = "Comederos", icon = "🐟" },
	{ id = "bebederos", name = "Bebederos", icon = "💧" },
}

local F = {}
local function add(id, cat, name, price, kind, size, color, extra)
	local item = { id = id, cat = cat, name = name, price = price, kind = kind, size = size, color = color }
	for k, v in pairs(extra or {}) do
		item[k] = v
	end
	F[id] = item
end

add("sofa2", "sofas", "Sofa pequeno", 120, "sofa", { 7, 3.6, 3.4 }, C(240, 110, 120), { seats = 2 })
add("sofa3", "sofas", "Sofa grande", 200, "sofa", { 10, 3.6, 3.4 }, C(110, 160, 230), { seats = 3 })
add("sofa_puff", "sofas", "Puf redondo", 60, "puff", { 3.4, 3.4, 2.2 }, C(250, 200, 80))
add("bed_single", "camas", "Cama individual", 150, "bed", { 5.5, 9, 3 }, C(120, 180, 240), { act = "Sleep" })
add("bed_double", "camas", "Cama doble", 280, "bed", { 9, 10, 3 }, C(240, 130, 160), { act = "Sleep", double = true })
add("bed_canopy", "camas", "Cama con dosel", 600, "bed", { 9, 10, 9 }, C(200, 150, 240), { act = "Sleep", double = true, canopy = true })
add("table_round", "mesas", "Mesa redonda", 90, "table", { 5, 5, 3 }, C(200, 150, 100), { round = true })
add("table_rect", "mesas", "Mesa de comedor", 140, "table", { 9, 5, 3 }, C(170, 120, 80))
add("table_coffee", "mesas", "Mesa baja", 70, "table", { 6, 3.5, 1.6 }, C(240, 240, 240))
add("chair_wood", "sillas", "Silla de madera", 40, "chair", { 2.6, 2.6, 4.5 }, C(180, 130, 90))
add("chair_gamer", "sillas", "Silla gamer", 160, "chair", { 3, 3, 5.5 }, C(60, 60, 70), { accent = C(250, 60, 90) })
add("chair_arm", "sillas", "Sillon", 110, "chair", { 3.6, 3.6, 4 }, C(120, 200, 150), { arm = true })
add("tv_small", "teles", "Tele pequena", 120, "tv", { 5, 2, 4.5 }, C(40, 40, 45))
add("tv_big", "teles", "Tele gigante", 350, "tv", { 9, 2.2, 6.5 }, C(25, 25, 30), { big = true })
add("tv_retro", "teles", "Tele retro", 90, "tv", { 4, 3.5, 4 }, C(200, 150, 100), { retro = true })
add("rug_round", "alfombras", "Alfombra redonda", 50, "rug", { 8, 8, 0.2 }, C(250, 200, 90), { flat = true, round = true })
add("rug_rect", "alfombras", "Alfombra grande", 70, "rug", { 12, 8, 0.2 }, C(130, 190, 240), { flat = true })
add("rug_paw", "alfombras", "Alfombra de huella", 120, "rug", { 9, 9, 0.2 }, C(255, 150, 190), { flat = true, paw = true })
add("lamp_floor", "lamparas", "Lampara de pie", 60, "lamp", { 2, 2, 7 }, C(250, 220, 150))
add("lamp_mushroom", "lamparas", "Lampara seta", 90, "lamp", { 2.5, 2.5, 4 }, C(240, 80, 80), { mushroom = true })
add("lamp_neon", "lamparas", "Lampara neon", 140, "lamp", { 2, 2, 6 }, C(120, 240, 255), { neon = true })
add("paint_milica", "cuadros", "Retrato de Milica", 150, "painting", { 5, 0.4, 4 }, C(146, 116, 84), { wall = true, art = "🐱", label = "MILICA" })
add("paint_sea", "cuadros", "Cuadro del mar", 80, "painting", { 6, 0.4, 4 }, C(80, 170, 220), { wall = true, art = "🌊" })
add("paint_paw", "cuadros", "Pata dorada", 100, "painting", { 4, 0.4, 4 }, C(250, 200, 60), { wall = true, art = "🐾" })
add("plant_pot", "plantas", "Planta en maceta", 30, "plant", { 2.4, 2.4, 4 }, C(90, 170, 80))
add("plant_cactus", "plantas", "Cactus", 35, "plant", { 2, 2, 4 }, C(80, 160, 90), { cactus = true })
add("plant_tree", "plantas", "Arbolito", 80, "plant", { 3.5, 3.5, 8 }, C(70, 160, 70), { tree = true })
add("plant_striped", "plantas", "Maceta de rayas", 60, "plant", { 3, 3, 5 }, C(110, 180, 80), { striped = true })
add("shelf_books", "estanterias", "Estanteria de libros", 110, "shelf", { 6, 2, 8 }, C(160, 110, 70), { books = true })
add("shelf_low", "estanterias", "Mueble bajo", 80, "shelf", { 7, 2, 3 }, C(245, 245, 245))
add("shelf_cubes", "estanterias", "Estanteria de cubos", 130, "shelf", { 6, 2, 6 }, C(250, 200, 120), { cubes = true })
add("wardrobe_small", "armarios", "Armario pequeno", 120, "wardrobe", { 4, 2.6, 7 }, C(230, 210, 180))
add("wardrobe_big", "armarios", "Armario grande", 220, "wardrobe", { 8, 2.6, 8 }, C(180, 130, 90), { doors = 3 })
add("wardrobe_dresser", "armarios", "Comoda", 90, "wardrobe", { 5, 2.4, 3.5 }, C(250, 220, 230), { dresser = true })
add("kitchen_counter", "cocinas", "Encimera con fregadero", 150, "kitchen", { 6, 3, 3.6 }, C(250, 250, 250), { sink = true })
add("kitchen_stove", "cocinas", "Cocina y horno", 180, "kitchen", { 5, 3, 3.6 }, C(220, 220, 225), { stove = true })
add("kitchen_island", "cocinas", "Isla de cocina", 240, "kitchen", { 8, 4, 3.6 }, C(120, 170, 200), { island = true })
add("fridge_white", "neveras", "Nevera blanca", 140, "fridge", { 3.6, 3, 7 }, C(245, 245, 250), { act = "Eat" })
add("fridge_retro", "neveras", "Nevera retro", 200, "fridge", { 3.6, 3, 6.5 }, C(140, 220, 200), { act = "Eat", retro = true })
add("fridge_double", "neveras", "Nevera doble", 300, "fridge", { 6, 3, 7.5 }, C(190, 195, 205), { act = "Eat", double = true })
add("deco_statue", "decogatos", "Estatua de gato dorada", 250, "catstatue", { 2.5, 2.5, 4 }, C(250, 200, 60))
add("deco_aquarium", "decogatos", "Acuario con peces", 300, "aquarium", { 6, 2.6, 5 }, C(80, 180, 230))
add("deco_poster", "decogatos", "Poster THE CURRO CATS", 60, "painting", { 5, 0.4, 6 }, C(255, 140, 60), { wall = true, art = "😺", label = "CURRO CATS" })
add("toy_yarn", "juguetes", "Ovillo de lana", 15, "toy", { 1.6, 1.6, 1.4 }, C(240, 80, 120), { act = "Play", yarn = true })
add("toy_mouse", "juguetes", "Raton de juguete", 20, "toy", { 1.8, 1.2, 1 }, C(160, 160, 170), { act = "Play", mouse = true })
add("toy_wand", "juguetes", "Cana con plumas", 35, "toy", { 1.4, 1.4, 5 }, C(120, 200, 255), { act = "Play", wand = true })
add("catbed_round", "camasgato", "Cojin redondo", 40, "catbed", { 3.4, 3.4, 1 }, C(250, 160, 80), { act = "Sleep" })
add("catbed_basket", "camasgato", "Cesta de mimbre", 70, "catbed", { 3.6, 3.6, 1.6 }, C(200, 160, 100), { act = "Sleep", basket = true })
add("catbed_igloo", "camasgato", "Iglu gatuno", 120, "catbed", { 4, 4, 3.6 }, C(200, 150, 240), { act = "Sleep", igloo = true })
add("scratch_post", "rascadores", "Rascador poste", 50, "scratcher", { 2.4, 2.4, 5 }, C(210, 180, 140), { act = "Scratch" })
add("scratch_tower", "rascadores", "Torre rascadora", 180, "scratcher", { 4, 4, 10 }, C(230, 200, 160), { act = "Scratch", tower = true })
add("scratch_box", "rascadores", "Caja de carton", 25, "scratcher", { 3.4, 3.4, 2.4 }, C(190, 150, 100), { act = "Scratch", box = true })
add("feeder_bowl", "comederos", "Cuenco de comida", 20, "bowl", { 1.8, 1.8, 0.8 }, C(240, 100, 100), { act = "Eat", food = true })
add("feeder_double", "comederos", "Comedero doble", 45, "bowl", { 3.4, 1.8, 0.8 }, C(120, 200, 255), { act = "Eat", food = true, double = true })
add("feeder_deluxe", "comederos", "Comedero deluxe", 110, "bowl", { 3, 3, 2.4 }, C(250, 200, 60), { act = "Eat", food = true, deluxe = true })
add("water_bowl", "bebederos", "Cuenco de agua", 20, "bowl", { 1.8, 1.8, 0.8 }, C(80, 160, 240), { act = "Drink" })
add("water_fountain", "bebederos", "Fuente de agua", 90, "bowl", { 2.4, 2.4, 2 }, C(240, 240, 250), { act = "Drink", fountain = true })
add("water_deluxe", "bebederos", "Bebedero deluxe", 130, "bowl", { 3, 3, 2.6 }, C(150, 230, 255), { act = "Drink", deluxe = true })

HouseConfig.Furniture = F

-- Muebles iniciales que trae cada casa al comprarla (se colocan solos)
HouseConfig.Starter = {
	"bed_single", "sofa2", "tv_small", "rug_round", "table_round", "chair_wood", "kitchen_counter",
	"fridge_white", "catbed_round", "feeder_bowl", "water_bowl", "plant_pot", "lamp_floor",
}

HouseConfig.MaxItemsPerHouse = 150
HouseConfig.LockModes = { "abierta", "amigos", "cerrada" }

return HouseConfig
