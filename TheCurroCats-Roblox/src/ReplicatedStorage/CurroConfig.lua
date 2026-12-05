-- THE CURRO CATS - Configuracion compartida (servidor + cliente)
-- ModuleScript en ReplicatedStorage

local Config = {}

local C = Color3.fromRGB

----------------------------------------------------------------------
-- LOS SEIS PROTAGONISTAS
-- look: colores y rasgos que usa CatBuilder para construir el modelo 3D
-- stats: habilidades reales que afectan a la jugabilidad
----------------------------------------------------------------------
Config.CatOrder = { "Milica", "Nene", "Cebolleta", "Lechuga", "Zanahoria", "Langosta" }

Config.Cats = {
	Milica = {
		display = "Milica",
		personality = "Aventurera, divertida, elegante y traviesa. La protagonista.",
		ability = "Salto acrobatico: salta muchisimo mas alto que nadie.",
		unlockText = "Disponible desde el inicio",
		stats = { walk = 16, run = 28, jump = 72, coinMul = 1, hungerMul = 1, sleepMul = 1, regenMul = 1 },
		-- Referencia: FOTO 1 (gata atigrada marron/gris/oscura, ojos claros verdosos)
		look = {
			fur = C(146, 116, 84),
			belly = C(214, 196, 168),
			muzzle = C(222, 206, 182),
			stripes = C(52, 42, 34),
			stripeCount = 6,
			tailRings = true,
			legStripes = true,
			mMark = true,
			ears = C(140, 108, 78),
			earInner = C(236, 170, 160),
			paws = C(206, 186, 156),
			tail = C(146, 116, 84),
			eyes = C(160, 196, 176),
			eyeOpen = 1,
			nose = C(222, 140, 138),
			headScale = 1,
			bodyScale = 1,
			size = 1,
		},
	},
	Nene = {
		display = "Nene",
		personality = "Mimoso, dormilon y valiente cuando hace falta.",
		ability = "Siesta expres: recupera la salud el doble de rapido.",
		unlockText = "Completa la mision 1",
		stats = { walk = 16, run = 27, jump = 50, coinMul = 1, hungerMul = 1, sleepMul = 1, regenMul = 2 },
		-- Referencia: FOTO 2 (cara marron chocolate oscura, cuerpo claro, ojos azulados entrecerrados)
		look = {
			fur = C(196, 176, 150),
			belly = C(226, 212, 190),
			muzzle = C(70, 44, 34),
			face = C(78, 50, 38),
			ears = C(66, 42, 32),
			earInner = C(110, 74, 60),
			paws = C(120, 88, 66),
			tail = C(82, 56, 42),
			eyes = C(120, 156, 196),
			eyeOpen = 0.45,
			nose = C(44, 30, 26),
			headScale = 1.08,
			bodyScale = 1.05,
			size = 1,
		},
	},
	Cebolleta = {
		display = "Cebolleta",
		personality = "Tranquilo, sabio y el estratega del grupo.",
		ability = "Olfato de oro: cada moneda MILICASH vale un 50% mas.",
		unlockText = "Completa la mision 2",
		stats = { walk = 16, run = 27, jump = 50, coinMul = 1.5, hungerMul = 1, sleepMul = 1, regenMul = 1 },
		look = {
			fur = C(24, 24, 28), belly = C(36, 36, 42), muzzle = C(40, 40, 46),
			ears = C(24, 24, 28), earInner = C(70, 50, 56), paws = C(30, 30, 34), tail = C(24, 24, 28),
			eyes = C(80, 210, 90), eyeOpen = 1, nose = C(60, 50, 54),
			collar = C(40, 170, 80), headScale = 1, bodyScale = 1.18, size = 1.02,
		},
	},
	Lechuga = {
		display = "Lechuga",
		personality = "Glotona, carinosa y siempre de buen humor.",
		ability = "Estomago eterno: el hambre y la sed bajan a la mitad.",
		unlockText = "Completa la mision 3",
		stats = { walk = 16, run = 27, jump = 55, coinMul = 1, hungerMul = 0.5, sleepMul = 1, regenMul = 1 },
		look = {
			fur = C(24, 24, 28), belly = C(36, 36, 42), muzzle = C(40, 40, 46),
			ears = C(24, 24, 28), earInner = C(90, 60, 70), paws = C(30, 30, 34), tail = C(24, 24, 28),
			eyes = C(120, 230, 110), eyeOpen = 1, nose = C(70, 50, 60),
			collar = C(240, 110, 170), bow = C(240, 110, 170), headScale = 1.05, bodyScale = 0.92, size = 0.9,
		},
	},
	Zanahoria = {
		display = "El Zanahoria",
		personality = "Nervioso, rapidisimo y un poco fanfarron.",
		ability = "Turbo felino: el que mas corre de toda la ciudad.",
		unlockText = "Completa la mision 4",
		stats = { walk = 18, run = 38, jump = 52, coinMul = 1, hungerMul = 1, sleepMul = 1, regenMul = 1 },
		look = {
			fur = C(24, 24, 28), belly = C(36, 36, 42), muzzle = C(40, 40, 46),
			ears = C(24, 24, 28), earInner = C(70, 50, 56), paws = C(30, 30, 34), tail = C(24, 24, 28),
			eyes = C(60, 190, 70), eyeOpen = 1, nose = C(60, 50, 54),
			collar = C(255, 130, 20), headScale = 0.95, bodyScale = 0.95, size = 1.08,
		},
	},
	Langosta = {
		display = "Langosta",
		personality = "Atigrado aventurero, curioso e incansable.",
		ability = "Resistencia: la energia y el sueno bajan a la mitad.",
		unlockText = "Completa la mision 5",
		stats = { walk = 16, run = 30, jump = 58, coinMul = 1, hungerMul = 1, sleepMul = 0.5, regenMul = 1 },
		look = {
			fur = C(170, 150, 128), belly = C(220, 210, 196), muzzle = C(230, 222, 210),
			stripes = C(90, 66, 50), stripeCount = 5, tailRings = true, legStripes = true, mMark = true,
			ears = C(160, 138, 116), earInner = C(236, 170, 160), paws = C(220, 210, 196), tail = C(170, 150, 128),
			eyes = C(230, 190, 70), eyeOpen = 1, nose = C(210, 110, 100),
			collar = C(210, 40, 40), headScale = 1, bodyScale = 1.05, size = 1.03,
		},
	},
}

----------------------------------------------------------------------
-- ENEMIGOS (aventura, sin violencia)
----------------------------------------------------------------------
Config.Enemies = {
	Rayas = {
		display = "La Rayas",
		look = {
			fur = C(108, 100, 92), belly = C(150, 142, 132), muzzle = C(170, 162, 150),
			stripes = C(34, 30, 28), stripeCount = 7, tailRings = true, legStripes = true, mMark = true,
			ears = C(100, 92, 84), earInner = C(190, 130, 130), paws = C(150, 142, 132), tail = C(108, 100, 92),
			eyes = C(240, 210, 40), eyeOpen = 0.8, nose = C(150, 80, 80), angry = true,
			collar = C(120, 30, 160), headScale = 1, bodyScale = 1, size = 1,
		},
	},
	Rubio = {
		display = "El Rubio",
		look = {
			fur = C(236, 196, 120), belly = C(250, 232, 190), muzzle = C(250, 236, 200),
			stripes = C(214, 160, 80), stripeCount = 4, tailRings = true,
			ears = C(230, 186, 110), earInner = C(240, 170, 160), paws = C(250, 232, 190), tail = C(236, 196, 120),
			eyes = C(230, 150, 40), eyeOpen = 0.85, nose = C(230, 140, 130), angry = true,
			headScale = 1, bodyScale = 1.05, size = 1.05,
		},
	},
	Cabezon = {
		display = "El Cabezon",
		look = {
			fur = C(20, 20, 22), belly = C(34, 34, 38), muzzle = C(38, 38, 42),
			ears = C(20, 20, 22), earInner = C(60, 44, 50), paws = C(28, 28, 30), tail = C(20, 20, 22),
			eyes = C(250, 220, 40), eyeOpen = 0.75, nose = C(50, 40, 44), angry = true,
			headScale = 1.55, bodyScale = 1.35, size = 1.25,
		},
	},
}

----------------------------------------------------------------------
-- VEHICULOS (originales, inspirados en categorias reales)
----------------------------------------------------------------------
Config.CarOrder = { "Gatito", "Bigotes", "Zarpa", "Felino", "Pantera" }
Config.Cars = {
	Gatito = { name = "Gatito Mini", category = "Compacto", price = 300, color = C(120, 200, 230),
		maxSpeed = 70, accel = 30, turn = 2.4, length = 10, width = 5.6, bodyH = 1.9, spoiler = false },
	Bigotes = { name = "Bigotes SUV", category = "SUV", price = 600, color = C(70, 110, 70),
		maxSpeed = 75, accel = 28, turn = 2.0, length = 13, width = 6.6, bodyH = 2.8, spoiler = false },
	Zarpa = { name = "Zarpa Clasico", category = "Clasico", price = 750, color = C(200, 40, 40),
		maxSpeed = 82, accel = 30, turn = 2.1, length = 13, width = 6.2, bodyH = 1.9, spoiler = false, chrome = true },
	Felino = { name = "Felino GT", category = "Deportivo", price = 900, color = C(250, 200, 30),
		maxSpeed = 105, accel = 45, turn = 2.3, length = 12.5, width = 6.2, bodyH = 1.4, spoiler = true },
	Pantera = { name = "Pantera V12", category = "Superdeportivo", price = 2000, color = C(30, 30, 34),
		maxSpeed = 130, accel = 60, turn = 2.4, length = 13, width = 6.6, bodyH = 1.2, spoiler = true },
}

Config.PaintColors = {
	{ id = "Rojo", color = C(210, 40, 40) },
	{ id = "Azul", color = C(40, 90, 210) },
	{ id = "Verde", color = C(50, 170, 80) },
	{ id = "Amarillo", color = C(250, 205, 40) },
	{ id = "Rosa", color = C(240, 120, 180) },
	{ id = "Negro", color = C(25, 25, 28) },
	{ id = "Blanco", color = C(240, 240, 240) },
	{ id = "Naranja", color = C(255, 130, 20) },
}

----------------------------------------------------------------------
-- ACCESORIOS (con nivel minimo: progresion)
----------------------------------------------------------------------
Config.AccessoryOrder = { "Gorra", "Pajarita", "Gafas", "Sombrero", "Corona" }
Config.Accessories = {
	Gorra = { name = "Gorra Curro", price = 60, level = 1 },
	Pajarita = { name = "Pajarita elegante", price = 40, level = 1 },
	Gafas = { name = "Gafas de sol", price = 90, level = 2 },
	Sombrero = { name = "Sombrero de playa", price = 120, level = 3 },
	Corona = { name = "Corona real", price = 400, level = 5 },
}

----------------------------------------------------------------------
-- TIENDAS: cada una tiene una interfaz de compra real
----------------------------------------------------------------------
Config.Shops = {
	super = {
		title = "SUPERMERCADO CURRO",
		items = {
			{ id = "Pescado", label = "Pescado fresco", price = 15, kind = "food", hunger = 45, desc = "+45 hambre" },
			{ id = "Leche", label = "Leche de gato", price = 8, kind = "food", thirst = 40, hunger = 5, desc = "+40 sed" },
			{ id = "Cafe", label = "Cafe Bigotudo", price = 12, kind = "food", energy = 50, thirst = 5, desc = "+50 energia" },
			{ id = "Atun", label = "Lata de atun", price = 25, kind = "food", hunger = 70, desc = "+70 hambre" },
			{ id = "Agua", label = "Botella de agua", price = 5, kind = "food", thirst = 50, desc = "+50 sed" },
		},
	},
	chiringuito = {
		title = "CHIRINGUITO LA RASPA",
		items = {
			{ id = "Sardinas", label = "Espeto de sardinas", price = 25, kind = "food", hunger = 75, thirst = 5, desc = "+75 hambre" },
			{ id = "Granizado", label = "Granizado de limon", price = 10, kind = "food", thirst = 65, desc = "+65 sed" },
			{ id = "Helado", label = "Helado de pescado", price = 15, kind = "food", hunger = 25, thirst = 25, energy = 10, desc = "+25 hambre/sed" },
		},
	},
	accesorios = { title = "BOUTIQUE MIAU", kind = "accessory" },
	coches = { title = "CONCESIONARIO RUEDAS FELINAS", kind = "car" },
	taller = {
		title = "TALLER EL TORNILLO",
		items = {
			{ id = "Turbo", label = "Turbo (+25% velocidad)", price = 400, kind = "turbo", desc = "Mejora tu coche" },
		},
		paintPrice = 50,
	},
}

----------------------------------------------------------------------
-- MISIONES (historia principal + desbloqueo de personajes)
----------------------------------------------------------------------
Config.Missions = {
	{ title = "La moneda de Milica", desc = "Recoge 5 monedas MILICASH por la ciudad.", goal = 5,
		reward = 60, xp = 120, unlock = "Nene", target = nil },
	{ title = "Barriga llena", desc = "Compra pescado en el Supermercado y comelo.", goal = 1,
		reward = 50, xp = 120, unlock = "Cebolleta", target = "super" },
	{ title = "Al volante", desc = "Sube a un coche y conduce hasta la bandera de la playa.", goal = 1,
		reward = 120, xp = 160, unlock = "Lechuga", target = "beachFlag" },
	{ title = "Hogar, dulce hogar", desc = "Entra en la Casa Curro y echate una siesta en la cama.", goal = 1,
		reward = 80, xp = 160, unlock = "Zanahoria", target = "home" },
	{ title = "La gata Rayas", desc = "Habla con la Rayas en el parque y ganale la carrera hasta la noria.", goal = 1,
		reward = 200, xp = 250, unlock = "Langosta", target = "rayas" },
	{ title = "Los rivales de Nene", desc = "Juega como Nene y planta cara al Rubio y al Cabezon en el callejon.", goal = 2,
		reward = 300, xp = 300, target = "rivals" },
	{ title = "Repartidor estrella", desc = "Haz 3 repartos (trabajo en el Supermercado).", goal = 3,
		reward = 400, xp = 400, target = "super" },
}

Config.MaxLevel = 100
function Config.XPForLevel(level)
	return 60 + level * 40
end

Config.StartMoney = 50

return Config
