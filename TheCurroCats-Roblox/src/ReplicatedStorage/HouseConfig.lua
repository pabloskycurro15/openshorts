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
	{ id = "bano", name = "Bano", icon = "🛁" }, { id = "despacho", name = "Despacho", icon = "💻" },
	{ id = "gaming", name = "Gaming", icon = "🎮" }, { id = "musica", name = "Musica", icon = "🎸" },
	{ id = "jardin", name = "Jardin", icon = "🌳" }, { id = "piscina", name = "Piscina", icon = "🏊" },
	{ id = "fiesta", name = "Fiesta", icon = "🎉" }, { id = "navidad", name = "Navidad", icon = "🎄" },
	{ id = "deporte", name = "Deporte", icon = "⚽" }, { id = "infantil", name = "Infantil", icon = "🧸" },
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

-- Mas variedad de los muebles de siempre
add("sofa_l", "sofas", "Sofa rinconera", 320, "sofa", { 12, 3.8, 3.4 }, C(90, 90, 100), { seats = 4 })
add("sofa_velvet", "sofas", "Sofa terciopelo", 260, "sofa", { 9, 3.6, 3.4 }, C(150, 40, 90), { seats = 3 })
add("sofa_mint", "sofas", "Sofa menta", 180, "sofa", { 8, 3.6, 3.4 }, C(150, 230, 200), { seats = 2 })
add("puff_heart", "sofas", "Puf corazon", 90, "puff", { 3.6, 3.6, 2.4 }, C(255, 110, 150))
add("bed_bunk_kids", "camas", "Cama infantil", 200, "bed", { 5.5, 9, 3 }, C(120, 220, 150), { act = "Sleep" })
add("bed_royal", "camas", "Cama real", 900, "bed", { 10, 11, 9 }, C(250, 200, 60), { act = "Sleep", double = true, canopy = true })
add("table_glass", "mesas", "Mesa de cristal", 220, "table", { 8, 4.5, 3 }, C(190, 230, 250))
add("table_picnic", "mesas", "Mesa de picnic", 120, "table", { 8, 5, 3 }, C(170, 120, 70))
add("chair_bar", "sillas", "Taburete alto", 50, "chair", { 2.2, 2.2, 5 }, C(240, 240, 245))
add("chair_egg", "sillas", "Sillon huevo", 240, "chair", { 3.8, 3.8, 4.5 }, C(250, 250, 250), { arm = true })
add("tv_cinema", "teles", "Tele de cine", 600, "tv", { 12, 2.4, 8 }, C(20, 20, 24), { big = true })
add("rug_rainbow", "alfombras", "Alfombra arcoiris", 140, "rug", { 10, 7, 0.2 }, C(255, 160, 80), { flat = true })
add("rug_star", "alfombras", "Alfombra redonda azul", 90, "rug", { 9, 9, 0.2 }, C(80, 120, 220), { flat = true, round = true })
add("lamp_lava", "lamparas", "Lampara de lava", 120, "lamp", { 1.8, 1.8, 3.6 }, C(255, 90, 200), { neon = true })
add("lamp_tall_gold", "lamparas", "Lampara dorada", 180, "lamp", { 2.2, 2.2, 8 }, C(250, 200, 80))
add("paint_sunset", "cuadros", "Cuadro atardecer", 120, "painting", { 6, 0.4, 4 }, C(255, 150, 90), { wall = true, art = "🌅" })
add("paint_city", "cuadros", "Cuadro Curro City", 140, "painting", { 7, 0.4, 4 }, C(120, 160, 220), { wall = true, art = "🏙️", label = "CURRO CITY" })
add("paint_nene", "cuadros", "Retrato de Nene", 150, "painting", { 5, 0.4, 4 }, C(196, 176, 150), { wall = true, art = "😺", label = "NENE" })
add("paint_fish", "cuadros", "Cuadro del pez", 70, "painting", { 4, 0.4, 3 }, C(120, 210, 255), { wall = true, art = "🐟" })
add("plant_palm", "plantas", "Palmera de interior", 110, "plant", { 3.5, 3.5, 9 }, C(80, 180, 90), { tree = true })
add("plant_flowers", "plantas", "Jarron de flores", 45, "plant", { 2, 2, 3.5 }, C(255, 120, 170))
add("shelf_tall", "estanterias", "Estanteria alta", 160, "shelf", { 5, 2, 10 }, C(240, 240, 240), { books = true })
add("wardrobe_white", "armarios", "Armario blanco", 180, "wardrobe", { 6, 2.6, 8 }, C(250, 250, 250), { doors = 2 })
add("kitchen_pink", "cocinas", "Cocina rosa", 260, "kitchen", { 6, 3, 3.6 }, C(255, 170, 200), { stove = true })
add("kitchen_bar", "cocinas", "Barra de desayuno", 200, "kitchen", { 9, 3.5, 3.6 }, C(60, 60, 70), { island = true })
add("fridge_pink", "neveras", "Nevera rosa", 220, "fridge", { 3.6, 3, 6.5 }, C(255, 170, 200), { act = "Eat", retro = true })
add("catbed_cloud", "camasgato", "Nube para gatos", 160, "catbed", { 4, 4, 1.6 }, C(240, 245, 255), { act = "Sleep" })
add("scratch_castle", "rascadores", "Castillo rascador", 320, "scratcher", { 5, 5, 12 }, C(200, 160, 230), { act = "Scratch", tower = true })

----------------------------------------------------------------------
-- Muebles NUEVOS pieza a pieza (kind = "parts")
-- { tipo, ancho, alto, fondo, x, y(centro), z, color, material, opciones }
----------------------------------------------------------------------
local function part(id, cat, name, price, size, color, parts, extra)
	extra = extra or {}
	extra.parts = parts
	add(id, cat, name, price, "parts", size, color, extra)
end
local W, B, G = C(250, 250, 250), C(30, 30, 36), C(190, 190, 200)
local WOOD = C(170, 120, 80)

-- BANO
part("bath_tub", "bano", "Banera", 260, { 8, 4, 2.6 }, W, {
	{ "b", 8, 2.2, 4, 0, 1.1, 0, "main", "SmoothPlastic", { c = true } },
	{ "b", 7, 0.4, 3, 0, 2.05, 0, C(140, 210, 255), "Glass", { transp = 0.3 } },
	{ "c", 0.4, 1.2, 0, -3.4, 2.6, 0, G, "Metal" },
}, { act = "Sleep" })
part("bath_toilet", "bano", "Vater", 120, { 2.6, 3.4, 3.6 }, W, {
	{ "b", 2, 1.6, 2.4, 0, 0.8, -0.3, "main", nil, { c = true } },
	{ "b", 2.4, 0.3, 2.8, 0, 1.75, -0.4, "main" },
	{ "b", 2.4, 2, 1, 0, 2.6, 1.2, "main" },
	{ "seat", 1.6, 0, 1.6, 0, 1.9, -0.4 },
})
part("bath_sink", "bano", "Lavabo con espejo", 150, { 4, 2.4, 7 }, W, {
	{ "b", 1, 3, 1, 0, 1.5, 0.3, "main" },
	{ "b", 4, 0.8, 2.4, 0, 3.4, 0, "main" },
	{ "b", 3.4, 3, 0.2, 0, 5.4, 1.1, C(200, 230, 255), "Glass", { transp = 0.15 } },
	{ "c", 0.3, 0.8, 0, 0, 4, 0.6, G, "Metal" },
}, { act = "Drink" })
part("bath_shower", "bano", "Ducha de cristal", 280, { 4.5, 4.5, 8 }, W, {
	{ "b", 4.5, 0.4, 4.5, 0, 0.2, 0, "main" },
	{ "b", 0.2, 7.6, 4.5, -2.15, 4, 0, C(200, 230, 255), "Glass", { transp = 0.55 } },
	{ "b", 4.5, 7.6, 0.2, 0, 4, 2.15, C(200, 230, 255), "Glass", { transp = 0.55 } },
	{ "c", 1.2, 0.2, 0, 1, 7.4, 1, G, "Metal" },
})
part("bath_towels", "bano", "Toallero", 50, { 3, 1, 5 }, C(120, 200, 255), {
	{ "b", 0.2, 5, 0.2, -1.4, 2.5, 0, G, "Metal" }, { "b", 0.2, 5, 0.2, 1.4, 2.5, 0, G, "Metal" },
	{ "b", 2.6, 2, 0.3, 0, 3.4, 0, "main", "Fabric" }, { "b", 2.6, 1.4, 0.3, 0, 1.6, 0, C(255, 170, 200), "Fabric" },
})
part("bath_duck", "bano", "Pato de goma gigante", 40, { 2, 2, 2 }, C(255, 220, 40), {
	{ "s", 2, 1.6, 2, 0, 0.8, 0, "main" }, { "s", 1.1, 1.1, 1.1, 0, 1.9, -0.4, "main" },
	{ "b", 0.6, 0.3, 0.5, 0, 1.8, -1, C(255, 140, 30) },
})

-- DESPACHO
part("office_desk", "despacho", "Escritorio con ordenador", 260, { 7, 3.6, 6 }, WOOD, {
	{ "b", 7, 0.4, 3.6, 0, 3, 0, "main", "Wood", { c = true } },
	{ "b", 0.4, 3, 3.4, -3.2, 1.5, 0, "dark", "Wood" }, { "b", 0.4, 3, 3.4, 3.2, 1.5, 0, "dark", "Wood" },
	{ "screen", 3.2, 2, 0.2, 0, 4.6, 0.8, nil, nil, { art = "💻", bg = C(60, 140, 230) } },
	{ "b", 2.4, 0.15, 1, 0, 3.27, -0.6, B },
})
part("office_chair", "despacho", "Silla de oficina", 110, { 2.8, 2.8, 4.6 }, B, {
	{ "c", 2.6, 0.3, 0, 0, 0.3, 0, G, "Metal" }, { "c", 0.4, 1.6, 0, 0, 1.2, 0, G, "Metal" },
	{ "b", 2.6, 0.5, 2.6, 0, 2.2, 0, "main", "Fabric" }, { "b", 2.6, 2.4, 0.4, 0, 3.6, 1.1, "main", "Fabric" },
	{ "seat", 2, 0, 2, 0, 2.5, 0 },
})
part("office_lamp", "despacho", "Flexo", 40, { 1.6, 1.6, 2.6 }, C(255, 90, 90), {
	{ "c", 1.4, 0.2, 0, 0, 0.1, 0, "main" }, { "b", 0.2, 2, 0.2, 0, 1.2, 0, G, "Metal", { rx = 15 } },
	{ "s", 1, 0.8, 1, 0, 2.3, -0.4, "main" }, { "light", 12, 0, 0, 0, 2, -0.6, C(255, 240, 200) },
})
part("office_globe", "despacho", "Bola del mundo", 80, { 2, 2, 3.6 }, C(80, 160, 230), {
	{ "c", 1.6, 0.3, 0, 0, 0.15, 0, WOOD, "Wood" }, { "b", 0.2, 1.4, 0.2, 0, 1, 0, WOOD, "Wood" },
	{ "s", 2, 2, 2, 0, 2.6, 0, "main" }, { "s", 1.2, 1.1, 1.4, 0.4, 2.8, -0.2, C(110, 200, 90) },
})
part("office_board", "despacho", "Pizarra", 70, { 6, 0.4, 4 }, W, {
	{ "b", 6, 4, 0.3, 0, 2, 0, WOOD, "Wood" }, { "screen", 5.4, 3.4, 0.1, 0, 2, -0.2, nil, nil, { art = "🐟+🐟=🐱", bg = C(245, 245, 245) } },
}, { wall = true })

-- GAMING
part("game_setup", "gaming", "Puesto gamer RGB", 450, { 8, 4, 6 }, B, {
	{ "b", 8, 0.4, 4, 0, 3, 0, "main", nil, { c = true } },
	{ "b", 0.4, 3, 3.6, -3.7, 1.5, 0, "main" }, { "b", 0.4, 3, 3.6, 3.7, 1.5, 0, "main" },
	{ "b", 8.1, 0.15, 4.1, 0, 2.75, 0, C(255, 60, 200), "Neon" },
	{ "screen", 3, 1.9, 0.2, -1.6, 4.4, 0.8, nil, nil, { art = "🎮", bg = C(120, 60, 230) } },
	{ "screen", 3, 1.9, 0.2, 1.6, 4.4, 0.8, nil, nil, { art = "🏆", bg = C(30, 200, 160) } },
	{ "light", 14, 0, 0, 0, 4, 0, C(200, 80, 255) },
})
part("game_console", "gaming", "Consola con mandos", 160, { 4, 2, 1.4 }, W, {
	{ "b", 3, 0.8, 2, 0, 0.4, 0, "main" }, { "b", 3.1, 0.1, 2.1, 0, 0.85, 0, C(60, 160, 255), "Neon" },
	{ "s", 0.9, 0.4, 0.6, -1.6, 0.25, -1.2, B }, { "s", 0.9, 0.4, 0.6, 1.6, 0.25, -1.2, C(230, 40, 60) },
}, { act = "Play" })
part("game_arcade", "gaming", "Maquina recreativa", 380, { 3.6, 3.4, 7.6 }, C(230, 50, 70), {
	{ "b", 3.6, 7.6, 3.4, 0, 3.8, 0, "main", nil, { c = true } },
	{ "screen", 2.8, 2.2, 0.2, 0, 5.2, -1.75, nil, nil, { art = "👾", bg = C(20, 20, 60) } },
	{ "b", 3.6, 0.4, 1.4, 0, 3.6, -2.2, "dark" }, { "s", 0.4, 0.4, 0.4, -0.6, 4, -2.3, C(255, 220, 40) },
	{ "b", 3.7, 0.8, 3.5, 0, 7.2, 0, C(255, 240, 80), "Neon" },
}, { act = "Play" })
part("game_beanbag", "gaming", "Puf gamer", 90, { 3.6, 3.6, 2.6 }, C(60, 200, 160), {
	{ "s", 3.6, 2.2, 3.6, 0, 1.1, 0, "main", "Fabric" }, { "s", 3, 2.4, 1.4, 0, 2, 1.1, "main", "Fabric" },
	{ "seat", 2, 0, 2, 0, 1.6, -0.2 },
})
part("game_neon_sign", "gaming", "Cartel neon GAMER", 120, { 6, 0.4, 2.4 }, C(255, 60, 200), {
	{ "screen", 6, 2.4, 0.2, 0, 1.2, 0, nil, nil, { art = "GAMER", bg = C(20, 0, 40) } },
	{ "b", 6.2, 0.15, 0.25, 0, 2.45, 0, "main", "Neon" }, { "b", 6.2, 0.15, 0.25, 0, -0.05, 0, "main", "Neon" },
}, { wall = true })

-- MUSICA
part("music_piano", "musica", "Piano de cola", 700, { 7, 8, 4.6 }, B, {
	{ "b", 7, 1.6, 6, 0, 3.4, 0.6, "main", nil, { c = true } },
	{ "b", 6.6, 0.3, 1.2, 0, 3.3, -2.6, W }, { "b", 0.5, 2.6, 0.5, -3, 1.3, -2, "main" }, { "b", 0.5, 2.6, 0.5, 3, 1.3, -2, "main" },
	{ "b", 0.5, 2.6, 0.5, 0, 1.3, 3.2, "main" }, { "w", 7, 2.6, 6, 0, 5.4, 0.6, "main", nil, { ry = 180 } },
}, { act = "Play" })
part("music_guitar", "musica", "Guitarra electrica", 180, { 2, 1, 5 }, C(230, 40, 60), {
	{ "b", 1.8, 2.4, 0.4, 0, 1.4, 0, "main" }, { "b", 0.4, 2.6, 0.3, 0, 3.8, 0, WOOD, "Wood" },
	{ "b", 2, 0.3, 1, 0, 0.15, 0.2, B },
}, { act = "Play" })
part("music_drums", "musica", "Bateria", 420, { 6, 5, 4.6 }, C(60, 110, 230), {
	{ "c", 2.6, 2.6, 0, 0, 1.3, 0.6, "main" }, { "c", 1.6, 1, 0, -1.8, 2.6, -0.4, "main" }, { "c", 1.6, 1, 0, 1.8, 2.6, -0.4, "main" },
	{ "c", 2, 0.15, 0, -2.6, 4.2, 0.8, C(250, 200, 60), "Metal" }, { "c", 2, 0.15, 0, 2.6, 4.2, 0.8, C(250, 200, 60), "Metal" },
	{ "b", 0.2, 4, 0.2, -2.6, 2.1, 0.8, G, "Metal" }, { "b", 0.2, 4, 0.2, 2.6, 2.1, 0.8, G, "Metal" },
}, { act = "Play" })
part("music_speaker", "musica", "Altavoz gigante", 150, { 3, 3, 6 }, B, {
	{ "b", 3, 6, 3, 0, 3, 0, "main", nil, { c = true } },
	{ "c", 2.2, 0.2, 0, 0, 4.2, -1.55, G, "Metal", { rx = 90 } }, { "c", 1.4, 0.2, 0, 0, 1.8, -1.55, G, "Metal", { rx = 90 } },
	{ "light", 10, 0, 0, 0, 5, -2, C(120, 200, 255) },
})
part("music_jukebox", "musica", "Maquina de discos", 340, { 4, 2.6, 6.4 }, C(250, 120, 40), {
	{ "b", 4, 5, 2.6, 0, 2.5, 0, "main", nil, { c = true } }, { "s", 4, 3, 2.6, 0, 5, 0, "main" },
	{ "screen", 3, 1.6, 0.2, 0, 3.4, -1.35, nil, nil, { art = "🎵", bg = C(255, 230, 120) } },
	{ "b", 4.1, 0.3, 2.7, 0, 1.2, 0, C(255, 80, 200), "Neon" },
})

-- JARDIN
part("garden_swing", "jardin", "Columpio de jardin", 260, { 8, 5, 8 }, WOOD, {
	{ "b", 0.6, 8, 0.6, -3.6, 4, -2, "main", "Wood" }, { "b", 0.6, 8, 0.6, 3.6, 4, -2, "main", "Wood" },
	{ "b", 0.6, 8, 0.6, -3.6, 4, 2, "main", "Wood" }, { "b", 0.6, 8, 0.6, 3.6, 4, 2, "main", "Wood" },
	{ "b", 8, 0.6, 0.6, 0, 7.9, 0, "main", "Wood" }, { "b", 3.4, 0.4, 1.6, 0, 2.6, 0, C(255, 140, 120) },
	{ "b", 0.1, 5, 0.1, -1.5, 5.2, 0, G }, { "b", 0.1, 5, 0.1, 1.5, 5.2, 0, G },
	{ "seat", 2.6, 0, 1.4, 0, 2.9, 0 },
})
part("garden_bbq", "jardin", "Barbacoa", 200, { 4, 3, 4.6 }, B, {
	{ "s", 3.4, 2, 3, 0, 3.2, 0, "main", "Metal" }, { "b", 0.3, 3, 0.3, -1.2, 1.5, -1, G, "Metal" }, { "b", 0.3, 3, 0.3, 1.2, 1.5, -1, G, "Metal" },
	{ "b", 0.3, 3, 0.3, 0, 1.5, 1.2, G, "Metal" }, { "b", 3, 0.2, 2.6, 0, 3.6, 0, C(255, 110, 30), "Neon" },
	{ "light", 10, 0, 0, 0, 4.2, 0, C(255, 140, 60) },
}, { act = "Eat" })
part("garden_hammock", "jardin", "Hamaca", 180, { 9, 3, 4 }, C(255, 200, 80), {
	{ "b", 0.5, 4, 0.5, -4.2, 2, 0, WOOD, "Wood" }, { "b", 0.5, 4, 0.5, 4.2, 2, 0, WOOD, "Wood" },
	{ "s", 7.4, 0.6, 2.6, 0, 2.4, 0, "main", "Fabric" },
}, { act = "Sleep" })
part("garden_gnome", "jardin", "Gnomo de jardin", 35, { 1.6, 1.6, 3 }, C(220, 40, 50), {
	{ "s", 1.4, 1.6, 1.4, 0, 0.8, 0, C(60, 110, 220) }, { "s", 1, 1, 1, 0, 1.9, 0, C(255, 210, 180) },
	{ "w", 1, 1.4, 1, 0, 3, 0, "main" }, { "s", 0.9, 0.8, 0.5, 0, 1.6, -0.4, W },
})
part("garden_fountain", "jardin", "Fuente de piedra", 320, { 6, 6, 5 }, C(210, 210, 215), {
	{ "c", 6, 1.2, 0, 0, 0.6, 0, "main", "Marble", { c = true } }, { "c", 5.2, 0.3, 0, 0, 1.15, 0, C(90, 170, 230), "Glass", { transp = 0.2 } },
	{ "c", 1, 2.6, 0, 0, 2.3, 0, "main", "Marble" }, { "c", 2.6, 0.5, 0, 0, 3.6, 0, "main", "Marble" },
	{ "s", 0.8, 1.2, 0.8, 0, 4.4, 0, C(140, 210, 255), "Glass", { transp = 0.3 } },
}, { act = "Drink" })
part("garden_flowerbed", "jardin", "Parterre de flores", 60, { 6, 3, 1.4 }, C(130, 90, 60), {
	{ "b", 6, 0.8, 3, 0, 0.4, 0, "main", "Wood" }, { "s", 1, 1, 1, -2, 1.1, -0.6, C(255, 90, 120) },
	{ "s", 1, 1, 1, 0, 1.1, 0.4, C(255, 220, 60) }, { "s", 1, 1, 1, 2, 1.1, -0.4, C(200, 120, 255) },
	{ "s", 0.9, 0.9, 0.9, -1, 1.1, 0.6, C(255, 160, 200) }, { "s", 0.9, 0.9, 0.9, 1, 1.1, -0.8, C(255, 255, 255) },
})
part("garden_tree", "jardin", "Arbol de flores", 150, { 5, 5, 10 }, C(255, 170, 210), {
	{ "c", 1, 5, 0, 0, 2.5, 0, WOOD, "Wood", { c = true } }, { "s", 5, 4.4, 5, 0, 6.4, 0, "main" },
	{ "s", 3, 3, 3, 1.4, 8.2, 0.6, "light" },
})
part("garden_lamp", "jardin", "Farolillo de jardin", 70, { 1.4, 1.4, 5 }, B, {
	{ "b", 0.3, 4.4, 0.3, 0, 2.2, 0, "main", "Metal" }, { "b", 1.2, 1.2, 1.2, 0, 4.6, 0, C(255, 230, 150), "Neon", { transp = 0.2 } },
	{ "light", 14, 0, 0, 0, 4.6, 0, C(255, 220, 150) },
})

-- PISCINA
part("pool_small", "piscina", "Piscina", 900, { 14, 9, 1.4 }, C(80, 190, 240), {
	{ "b", 14, 1, 9, 0, 0.5, 0, W, "SmoothPlastic" }, { "b", 12.6, 0.3, 7.6, 0, 1.02, 0, "main", "Glass", { transp = 0.25 } },
	{ "b", 0.3, 3, 0.3, 6.5, 2, -4, G, "Metal" },
}, { flat = true })
part("pool_float", "piscina", "Flotador donut", 60, { 3.4, 3.4, 1 }, C(255, 140, 190), {
	{ "c", 3.4, 0.8, 0, 0, 0.4, 0, "main" }, { "c", 1.4, 0.9, 0, 0, 0.42, 0, C(140, 210, 255), "Glass", { transp = 0.6 } },
	{ "s", 0.4, 0.2, 0.4, 0.6, 0.85, 0.6, C(255, 240, 80) }, { "s", 0.4, 0.2, 0.4, -0.8, 0.85, 0.3, C(120, 220, 255) },
}, { act = "Play" })
part("pool_lounger", "piscina", "Tumbona", 110, { 3, 7, 2.6 }, W, {
	{ "b", 3, 0.5, 6, 0, 1.4, 0.4, "main" }, { "b", 3, 0.4, 2.4, 0, 2.2, -2.6, "main", nil, { rx = -35 } },
	{ "b", 2.8, 0.15, 5.8, 0, 1.7, 0.4, C(90, 180, 240), "Fabric" },
	{ "b", 0.3, 1.2, 0.3, -1.2, 0.6, 2.8, G }, { "b", 0.3, 1.2, 0.3, 1.2, 0.6, 2.8, G }, { "b", 0.3, 1.2, 0.3, -1.2, 0.6, -2, G }, { "b", 0.3, 1.2, 0.3, 1.2, 0.6, -2, G },
}, { act = "Sleep" })
part("pool_umbrella", "piscina", "Sombrilla", 80, { 6, 6, 7 }, C(255, 90, 90), {
	{ "b", 0.3, 7, 0.3, 0, 3.5, 0, W }, { "s", 6, 1.4, 6, 0, 7, 0, "main" },
	{ "c", 1.2, 0.3, 0, 0, 0.15, 0, G },
})
part("pool_slide", "piscina", "Tobogan de agua", 500, { 4, 10, 7 }, C(255, 200, 40), {
	{ "b", 3.6, 0.6, 3.6, 0, 6.5, 3, "main" }, { "w", 3, 6.4, 8, 0, 3.2, -1.5, C(80, 190, 240), nil, { ry = 0 } },
	{ "b", 0.4, 6.5, 0.4, -1.5, 3.25, 4.6, G, "Metal" }, { "b", 0.4, 6.5, 0.4, 1.5, 3.25, 4.6, G, "Metal" },
}, { act = "Play" })

-- FIESTA
part("party_balloons", "fiesta", "Globos de colores", 40, { 2.6, 2.6, 7 }, C(255, 90, 140), {
	{ "s", 1.6, 2, 1.6, 0, 6, 0, "main" }, { "s", 1.6, 2, 1.6, 0.9, 5.4, 0.5, C(90, 170, 255) }, { "s", 1.6, 2, 1.6, -0.9, 5.2, -0.4, C(255, 220, 60) },
	{ "b", 0.05, 4.6, 0.05, 0, 2.6, 0, W }, { "b", 1, 0.4, 1, 0, 0.2, 0, G },
})
part("party_cake", "fiesta", "Tarta gigante", 120, { 4, 4, 4 }, C(255, 200, 220), {
	{ "c", 4, 1.6, 0, 0, 0.8, 0, "main" }, { "c", 3, 1.4, 0, 0, 2.3, 0, W }, { "c", 2, 1.2, 0, 0, 3.6, 0, C(255, 120, 160) },
	{ "b", 0.2, 0.8, 0.2, 0, 4.6, 0, C(255, 240, 120) }, { "s", 0.3, 0.4, 0.3, 0, 5.1, 0, C(255, 160, 40), "Neon" },
}, { act = "Eat" })
part("party_disco", "fiesta", "Bola de discoteca", 200, { 3, 3, 9 }, G, {
	{ "b", 0.1, 3, 0.1, 0, 7.5, 0, B }, { "s", 2.6, 2.6, 2.6, 0, 5.2, 0, "main", "Metal" },
	{ "light", 18, 0, 0, 0, 5.2, 0, C(255, 80, 220) }, { "b", 3, 0.2, 3, 0, 0.1, 0, B },
})
part("party_dj", "fiesta", "Mesa de DJ", 380, { 6, 3, 4 }, B, {
	{ "b", 6, 3.4, 3, 0, 1.7, 0, "main", nil, { c = true } }, { "b", 6.1, 0.2, 3.1, 0, 2.5, 0, C(80, 255, 200), "Neon" },
	{ "c", 1.6, 0.2, 0, -1.6, 3.5, 0, G, "Metal" }, { "c", 1.6, 0.2, 0, 1.6, 3.5, 0, G, "Metal" },
	{ "light", 16, 0, 0, 0, 4, -1, C(80, 255, 200) },
}, { act = "Play" })
part("party_confetti", "fiesta", "Canon de confeti", 90, { 2, 2, 3 }, C(255, 200, 40), {
	{ "c", 1.4, 2.4, 0, 0, 1.4, 0, "main", nil, { rx = 20 } }, { "c", 2, 0.4, 0, 0, 0.2, 0, B },
	{ "s", 0.4, 0.4, 0.4, 0.3, 3, -0.6, C(255, 90, 140), "Neon" }, { "s", 0.3, 0.3, 0.3, -0.3, 3.3, -0.8, C(90, 170, 255), "Neon" },
})

-- NAVIDAD
part("xmas_tree", "navidad", "Arbol de Navidad", 250, { 5, 5, 10 }, C(40, 150, 70), {
	{ "c", 1, 1.4, 0, 0, 0.7, 0, WOOD, "Wood" }, { "w", 5, 3.4, 2.5, 0, 3, -1.25, "main", nil, { ry = 0 } },
	{ "w", 5, 3.4, 2.5, 0, 3, 1.25, "main", nil, { ry = 180 } }, { "w", 3.8, 3, 1.9, 0, 5.6, -0.95, "main" },
	{ "w", 3.8, 3, 1.9, 0, 5.6, 0.95, "main", nil, { ry = 180 } }, { "w", 2.4, 2.6, 1.2, 0, 7.9, -0.6, "main" },
	{ "w", 2.4, 2.6, 1.2, 0, 7.9, 0.6, "main", nil, { ry = 180 } }, { "s", 1, 1, 1, 0, 9.5, 0, C(255, 220, 40), "Neon" },
	{ "s", 0.5, 0.5, 0.5, -1.4, 2.4, -1.4, C(230, 40, 60), "Neon" }, { "s", 0.5, 0.5, 0.5, 1.2, 4.6, -1.1, C(60, 140, 255), "Neon" },
	{ "s", 0.5, 0.5, 0.5, 0.6, 6.8, -0.8, C(255, 200, 40), "Neon" }, { "light", 12, 0, 0, 0, 5, 0, C(255, 220, 160) },
})
part("xmas_gifts", "navidad", "Montana de regalos", 90, { 4, 4, 2.4 }, C(230, 40, 60), {
	{ "b", 2, 2, 2, -0.8, 1, 0, "main" }, { "b", 1.6, 1.4, 1.6, 1, 0.7, 0.4, C(60, 160, 80) }, { "b", 1.2, 1.2, 1.2, 0.2, 2.6, 0.2, C(60, 120, 230) },
	{ "b", 2.05, 0.3, 2.05, -0.8, 1, 0, C(255, 220, 60) }, { "b", 1.25, 0.25, 1.25, 0.2, 2.6, 0.2, C(255, 220, 60) },
}, { act = "Play" })
part("xmas_snowman", "navidad", "Muneco de nieve", 70, { 3, 3, 6 }, W, {
	{ "s", 3, 3, 3, 0, 1.5, 0, "main" }, { "s", 2.2, 2.2, 2.2, 0, 3.6, 0, "main" }, { "s", 1.6, 1.6, 1.6, 0, 5.2, 0, "main" },
	{ "b", 0.3, 0.3, 0.8, 0, 5.2, -1, C(255, 140, 30), nil, { rx = 0 } }, { "c", 1.4, 1, 0, 0, 6.2, 0, B },
	{ "b", 2, 0.4, 2, 0, 4.4, 0, C(230, 40, 60), "Fabric" },
})
part("xmas_fireplace", "navidad", "Chimenea navidena", 300, { 7, 2.6, 6 }, C(170, 80, 60), {
	{ "b", 7, 6, 2.6, 0, 3, 0.2, "main", "Brick", { c = true } }, { "b", 3.6, 2.8, 0.4, 0, 1.6, -1.1, B },
	{ "b", 2.6, 0.8, 0.8, 0, 0.8, -0.9, C(255, 120, 30), "Neon" }, { "b", 7.6, 0.5, 3, 0, 6.2, 0.2, W, "Marble" },
	{ "light", 14, 0, 0, 0, 1.4, -2, C(255, 150, 60) },
	{ "b", 0.8, 1.2, 0.3, -2.2, 5.2, -1.15, C(230, 40, 60), "Fabric" }, { "b", 0.8, 1.2, 0.3, 2.2, 5.2, -1.15, C(60, 160, 80), "Fabric" },
}, { act = "Sleep" })
part("xmas_lights", "navidad", "Guirnalda de luces", 50, { 8, 0.4, 1 }, C(255, 220, 120), {
	{ "b", 8, 0.1, 0.1, 0, 0.5, 0, C(40, 120, 50) },
	{ "s", 0.4, 0.5, 0.4, -3, 0.3, 0, C(230, 40, 60), "Neon" }, { "s", 0.4, 0.5, 0.4, -1.5, 0.3, 0, C(60, 140, 255), "Neon" },
	{ "s", 0.4, 0.5, 0.4, 0, 0.3, 0, C(255, 220, 40), "Neon" }, { "s", 0.4, 0.5, 0.4, 1.5, 0.3, 0, C(60, 200, 90), "Neon" },
	{ "s", 0.4, 0.5, 0.4, 3, 0.3, 0, C(255, 120, 200), "Neon" },
}, { wall = true })

-- DEPORTE
part("sport_treadmill", "deporte", "Cinta de correr", 300, { 3.6, 7, 4.6 }, B, {
	{ "b", 3.2, 0.8, 6.4, 0, 0.4, 0.2, "main", nil, { c = true } }, { "b", 2.8, 0.1, 5.6, 0, 0.85, 0.2, C(60, 60, 70) },
	{ "b", 0.3, 4, 0.3, -1.5, 2.6, -2.8, G, "Metal" }, { "b", 0.3, 4, 0.3, 1.5, 2.6, -2.8, G, "Metal" },
	{ "screen", 3.2, 1, 0.2, 0, 4.6, -2.9, nil, nil, { art = "🏃", bg = C(40, 200, 120) } },
}, { act = "Play" })
part("sport_weights", "deporte", "Pesas", 120, { 5, 2, 1.6 }, G, {
	{ "b", 4, 0.3, 0.3, 0, 0.8, 0, "main", "Metal" }, { "c", 1.6, 0.4, 0, -1.9, 0.8, 0, B, nil, { rz = 90 } },
	{ "c", 1.6, 0.4, 0, 1.9, 0.8, 0, B, nil, { rz = 90 } },
}, { act = "Play" })
part("sport_basket", "deporte", "Canasta de baloncesto", 220, { 4, 3, 10 }, C(255, 120, 30), {
	{ "b", 0.4, 9, 0.4, 0, 4.5, 1, G, "Metal" }, { "b", 4, 2.8, 0.2, 0, 8.6, 0.6, W },
	{ "c", 1.8, 0.15, 0, 0, 7.8, -0.4, "main", "Metal" }, { "s", 1.2, 1.2, 1.2, 1, 0.6, -0.6, "main" },
}, { act = "Play" })
part("sport_football", "deporte", "Porteria con balon", 180, { 8, 4, 5 }, W, {
	{ "b", 0.3, 4.6, 0.3, -3.8, 2.3, 0, "main" }, { "b", 0.3, 4.6, 0.3, 3.8, 2.3, 0, "main" }, { "b", 8, 0.3, 0.3, 0, 4.6, 0, "main" },
	{ "b", 7.6, 4.4, 0.1, 0, 2.3, 1.6, G, "Fabric", { transp = 0.5 } }, { "s", 1.2, 1.2, 1.2, 0, 0.6, -1.4, "main" },
}, { act = "Play" })

-- INFANTIL
part("kids_teddy", "infantil", "Osito de peluche gigante", 100, { 3, 3, 4.6 }, C(200, 140, 90), {
	{ "s", 2.6, 2.8, 2.4, 0, 1.4, 0, "main", "Fabric" }, { "s", 2, 2, 2, 0, 3.4, 0, "main", "Fabric" },
	{ "s", 0.8, 0.8, 0.5, -0.8, 4.3, 0, "main", "Fabric" }, { "s", 0.8, 0.8, 0.5, 0.8, 4.3, 0, "main", "Fabric" },
	{ "s", 0.9, 0.6, 0.5, 0, 3.2, -0.9, C(240, 210, 180), "Fabric" }, { "b", 1.6, 0.4, 0.3, 0, 2.5, -1, C(230, 60, 90), "Fabric" },
}, { act = "Play" })
part("kids_rocking", "infantil", "Caballito balancin", 130, { 2, 5, 3.6 }, C(255, 220, 80), {
	{ "b", 1.4, 1.4, 3.6, 0, 1.8, 0, "main" }, { "b", 1, 1.4, 1.6, 0, 3, -1.6, "main" }, { "b", 0.4, 0.8, 1.4, 0, 3.4, -1, C(230, 90, 60) },
	{ "b", 0.4, 0.4, 5, -0.6, 0.3, 0, C(200, 80, 60) }, { "b", 0.4, 0.4, 5, 0.6, 0.3, 0, C(200, 80, 60) },
	{ "seat", 1, 0, 1.4, 0, 2.6, 0.4 },
})
part("kids_blocks", "infantil", "Bloques de juguete", 45, { 3, 3, 2 }, C(255, 90, 90), {
	{ "b", 1, 1, 1, -0.7, 0.5, 0, "main" }, { "b", 1, 1, 1, 0.5, 0.5, 0.4, C(90, 170, 255) }, { "b", 1, 1, 1, 0, 1.5, 0.2, C(255, 220, 60) },
	{ "b", 1, 1, 1, 0.8, 0.5, -0.8, C(90, 220, 120) },
}, { act = "Play" })
part("kids_tent", "infantil", "Tienda india de juegos", 150, { 5, 5, 6 }, C(255, 200, 220), {
	{ "w", 5, 5.6, 2.5, 0, 2.8, -1.25, "main", "Fabric" }, { "w", 5, 5.6, 2.5, 0, 2.8, 1.25, "main", "Fabric", { ry = 180 } },
	{ "b", 4.6, 0.2, 4.6, 0, 0.1, 0, C(130, 200, 255), "Fabric" },
}, { act = "Sleep" })
part("kids_slide", "infantil", "Tobogan infantil", 160, { 3, 7, 4.4 }, C(120, 200, 255), {
	{ "b", 3, 4, 2.4, 0, 2, 2.2, C(255, 220, 60) }, { "w", 2.4, 3.8, 4.8, 0, 1.9, -1.4, "main", nil, { ry = 0 } },
}, { act = "Play" })

HouseConfig.Furniture = F

-- Muebles iniciales que trae cada casa al comprarla (se colocan solos)
HouseConfig.Starter = {
	"bed_single", "sofa2", "tv_small", "rug_round", "table_round", "chair_wood", "kitchen_counter",
	"fridge_white", "catbed_round", "feeder_bowl", "water_bowl", "plant_pot", "lamp_floor",
}

HouseConfig.MaxItemsPerHouse = 150
HouseConfig.LockModes = { "abierta", "amigos", "cerrada" }

return HouseConfig
