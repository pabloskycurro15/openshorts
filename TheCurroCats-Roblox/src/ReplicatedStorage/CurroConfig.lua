-- THE CURRO CATS - Configuracion compartida (servidor + cliente)
-- ModuleScript en ReplicatedStorage

local Config = {}

local C = Color3.fromRGB

----------------------------------------------------------------------
-- LOS SEIS PROTAGONISTAS
-- look: colores y rasgos que usa CatBuilder para construir el modelo 3D
-- stats: habilidades reales que afectan a la jugabilidad
----------------------------------------------------------------------
Config.CatOrder = {
	"Milica", "Nene", "Cebolleta", "Lechuga", "Zanahoria", "Langosta",
	"Canela", "Galleta", "Nieve", "Bombon", "Pirata", "Tigreton", "Luna", "Galaxia", "Dorado",
}

-- Rarezas (color del marco de la tarjeta y de la presentacion)
Config.Rarity = {
	Comun = { name = "COMUN", color = C(170, 180, 190) },
	Raro = { name = "RARO", color = C(80, 170, 255) },
	Epico = { name = "EPICO", color = C(190, 90, 255) },
	Legendario = { name = "LEGENDARIO", color = C(255, 190, 40) },
}

Config.Cats = {
	Milica = {
		price = 0, rarity = "Comun",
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
		price = 400, rarity = "Raro",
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
		price = 600, rarity = "Raro",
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
		price = 600, rarity = "Raro",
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
		price = 900, rarity = "Epico",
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
		price = 900, rarity = "Epico",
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
	-- Gatos nuevos: se compran en el modo Online (Tienda > Gatos)
	Canela = {
		price = 300, rarity = "Comun", display = "Canela",
		personality = "Dulce, risuena y muy cotilla.",
		ability = "Olfato: cada moneda vale un 20% mas.",
		unlockText = "Compralo en la tienda (modo Online)",
		stats = { walk = 16, run = 28, jump = 54, coinMul = 1.2, hungerMul = 1, sleepMul = 1, regenMul = 1 },
		look = { fur = C(236, 150, 70), belly = C(255, 230, 200), muzzle = C(255, 235, 210), stripes = C(196, 104, 40), stripeCount = 5, tailRings = true, legStripes = true, mMark = true,
			ears = C(230, 140, 64), earInner = C(255, 180, 170), paws = C(255, 230, 200), tail = C(236, 150, 70), eyes = C(120, 200, 120), eyeOpen = 1, nose = C(240, 140, 140), headScale = 1, bodyScale = 1, size = 1 },
	},
	Galleta = {
		price = 350, rarity = "Comun", display = "Galleta",
		personality = "Tranquila y comilona, adora las siestas al sol.",
		ability = "Barriga feliz: el hambre baja un 30% mas lento.",
		unlockText = "Compralo en la tienda (modo Online)",
		stats = { walk = 16, run = 27, jump = 52, coinMul = 1, hungerMul = 0.7, sleepMul = 1, regenMul = 1 },
		look = { fur = C(240, 214, 170), belly = C(255, 250, 240), muzzle = C(255, 250, 240), ears = C(230, 200, 150), earInner = C(255, 190, 180), paws = C(255, 255, 255), tail = C(240, 214, 170),
			eyes = C(210, 160, 60), eyeOpen = 1, nose = C(240, 150, 150), collar = C(90, 190, 255), headScale = 1.05, bodyScale = 1.05, size = 1 },
	},
	Nieve = {
		price = 800, rarity = "Raro", display = "Nieve",
		personality = "Elegante y presumida, siempre impecable.",
		ability = "Agil: corre mas que la mayoria.",
		unlockText = "Compralo en la tienda (modo Online)",
		stats = { walk = 17, run = 32, jump = 58, coinMul = 1, hungerMul = 1, sleepMul = 1, regenMul = 1 },
		look = { fur = C(250, 250, 252), belly = C(255, 255, 255), muzzle = C(255, 255, 255), ears = C(245, 245, 250), earInner = C(255, 190, 200), paws = C(255, 255, 255), tail = C(250, 250, 252),
			eyes = C(90, 170, 255), eyeOpen = 1, nose = C(255, 160, 180), bow = C(120, 190, 255), headScale = 1, bodyScale = 0.95, size = 0.98 },
	},
	Bombon = {
		price = 900, rarity = "Raro", display = "Bombon",
		personality = "Timido pero muy leal a sus amigos.",
		ability = "Dormilon: el sueno baja la mitad de rapido.",
		unlockText = "Compralo en la tienda (modo Online)",
		stats = { walk = 16, run = 28, jump = 54, coinMul = 1, hungerMul = 1, sleepMul = 0.5, regenMul = 1.2 },
		look = { fur = C(130, 140, 160), belly = C(165, 175, 192), muzzle = C(175, 184, 200), ears = C(125, 134, 152), earInner = C(220, 160, 170), paws = C(150, 160, 178), tail = C(130, 140, 160),
			eyes = C(90, 210, 120), eyeOpen = 1, nose = C(110, 110, 130), collar = C(255, 120, 160), headScale = 1.02, bodyScale = 1.05, size = 1 },
	},
	Pirata = {
		price = 1000, rarity = "Raro", display = "Pirata",
		personality = "Gato blanco y negro con alma de aventurero.",
		ability = "Saqueador: monedas +30% y salta bien.",
		unlockText = "Compralo en la tienda (modo Online)",
		stats = { walk = 16, run = 29, jump = 60, coinMul = 1.3, hungerMul = 1, sleepMul = 1, regenMul = 1 },
		look = { fur = C(28, 28, 32), belly = C(250, 250, 250), muzzle = C(250, 250, 250), ears = C(28, 28, 32), earInner = C(90, 60, 70), paws = C(250, 250, 250), tail = C(28, 28, 32),
			eyes = C(240, 200, 60), eyeOpen = 1, nose = C(255, 160, 170), collar = C(210, 40, 40), headScale = 1, bodyScale = 1, size = 1.02 },
	},
	Tigreton = {
		price = 2500, rarity = "Epico", display = "Tigreton",
		personality = "Grande, fuerte y con un rugido tremendo.",
		ability = "Potente: salta y corre muy bien, y se cura rapido.",
		unlockText = "Compralo en la tienda (modo Online)",
		stats = { walk = 17, run = 34, jump = 66, coinMul = 1, hungerMul = 1.1, sleepMul = 1, regenMul = 1.6 },
		look = { fur = C(250, 140, 30), belly = C(255, 245, 225), muzzle = C(255, 245, 225), stripes = C(30, 24, 20), stripeCount = 8, tailRings = true, legStripes = true, mMark = true,
			ears = C(245, 130, 25), earInner = C(255, 200, 180), paws = C(255, 245, 225), tail = C(250, 140, 30), eyes = C(120, 220, 90), eyeOpen = 0.9, nose = C(220, 110, 100), headScale = 1.05, bodyScale = 1.15, size = 1.15 },
	},
	Luna = {
		price = 3000, rarity = "Epico", display = "Luna",
		personality = "Misteriosa y nocturna, ve en la oscuridad.",
		ability = "Nocturna: monedas +40% y energia infinita casi.",
		unlockText = "Compralo en la tienda (modo Online)",
		stats = { walk = 17, run = 31, jump = 60, coinMul = 1.4, hungerMul = 1, sleepMul = 0.6, regenMul = 1 },
		look = { fur = C(170, 175, 190), belly = C(215, 220, 230), muzzle = C(225, 228, 236), stripes = C(110, 115, 130), stripeCount = 4, tailRings = true,
			ears = C(160, 165, 180), earInner = C(210, 170, 200), paws = C(215, 220, 230), tail = C(170, 175, 190), eyes = C(255, 200, 40), eyeOpen = 1, nose = C(170, 130, 160), collar = C(60, 60, 140), sparkle = C(200, 220, 255), headScale = 1, bodyScale = 1, size = 1.02 },
	},
	Galaxia = {
		price = 8000, rarity = "Legendario", display = "Galaxia",
		personality = "Vino de las estrellas. Brilla en la oscuridad.",
		ability = "Estelar: corre y salta como nadie y monedas x2.",
		unlockText = "Compralo en la tienda (modo Online)",
		stats = { walk = 18, run = 38, jump = 74, coinMul = 2, hungerMul = 0.8, sleepMul = 0.8, regenMul = 1.5 },
		look = { fur = C(110, 70, 210), belly = C(190, 150, 255), muzzle = C(200, 170, 255), stripes = C(70, 220, 255), stripeCount = 6, tailRings = true, legStripes = true,
			ears = C(100, 60, 200), earInner = C(255, 150, 230), paws = C(190, 150, 255), tail = C(110, 70, 210), eyes = C(255, 120, 220), eyeOpen = 1, nose = C(255, 140, 220), sparkle = C(150, 230, 255), glow = C(170, 120, 255), headScale = 1.05, bodyScale = 1, size = 1.05 },
	},
	Dorado = {
		rarity = "Legendario", display = "Curro Dorado", storyReward = true,
		personality = "El heroe de la ciudad. Hecho de puro MILICASH.",
		ability = "Leyenda: monedas x2, corre y salta muchisimo.",
		unlockText = "Premio por terminar el MODO HISTORIA",
		stats = { walk = 18, run = 36, jump = 72, coinMul = 2, hungerMul = 0.8, sleepMul = 0.8, regenMul = 1.5 },
		look = { fur = C(250, 200, 60), belly = C(255, 235, 150), muzzle = C(255, 240, 170), stripes = C(220, 150, 30), stripeCount = 5, tailRings = true, mMark = true,
			ears = C(245, 190, 50), earInner = C(255, 200, 160), paws = C(255, 235, 150), tail = C(250, 200, 60), eyes = C(80, 200, 255), eyeOpen = 1, nose = C(240, 150, 120), collar = C(200, 40, 60), sparkle = C(255, 240, 150), headScale = 1, bodyScale = 1, size = 1.05 },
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
Config.CarOrder = {
	"Bolita", "Gatito", "Michi", "Bigotudo", "Familia", "Taxi", "Furgo", "Ronroneo", "Bigotes", "Zarpa4x4",
	"Zarpa", "LowGato", "Rugido", "Patrulla", "Felino", "Garra", "Monster", "Moto", "Limo", "Pantera", "Tigre",
}
-- style: car | van | pickup | moto | limo ; wheelR = radio de rueda
Config.Cars = {
	Bolita = { name = "Bolita", category = "Compacto", price = 250, color = C(255, 150, 190),
		maxSpeed = 62, accel = 28, turn = 2.6, length = 8.5, width = 5.4, bodyH = 2.2, round = true , roof = true },
	Gatito = { name = "Gatito Mini", category = "Compacto", price = 300, color = C(120, 200, 230),
		maxSpeed = 70, accel = 30, turn = 2.4, length = 10, width = 5.6, bodyH = 1.9 },
	Michi = { name = "Michi Urbano", category = "Urbano", price = 450, color = C(170, 230, 120),
		maxSpeed = 72, accel = 30, turn = 2.4, length = 10.5, width = 5.8, bodyH = 2.0 , roof = true },
	Bigotudo = { name = "Bigotudo Sedan", category = "Berlina", price = 700, color = C(90, 100, 160),
		maxSpeed = 82, accel = 32, turn = 2.2, length = 13, width = 6.2, bodyH = 1.8 , roof = true },
	Familia = { name = "Familia Miau", category = "Familiar", price = 800, color = C(230, 220, 200),
		maxSpeed = 76, accel = 28, turn = 2.1, length = 14, width = 6.4, bodyH = 2.2 , roof = true },
	Taxi = { name = "Taxi Gatuno", category = "Taxi", price = 900, color = C(255, 205, 40),
		maxSpeed = 80, accel = 32, turn = 2.3, length = 13, width = 6.2, bodyH = 1.9, roofSign = "TAXI" , roof = true },
	Furgo = { name = "Furgo Felina", category = "Furgoneta", price = 1000, color = C(250, 250, 250),
		maxSpeed = 68, accel = 24, turn = 1.9, length = 14, width = 6.8, bodyH = 2.2, style = "van" , roof = true },
	Ronroneo = { name = "Ronroneo Pickup", category = "Pickup", price = 1200, color = C(200, 70, 50),
		maxSpeed = 78, accel = 30, turn = 2.0, length = 14, width = 6.8, bodyH = 2.4, style = "pickup", wheelR = 1.4 },
	Bigotes = { name = "Bigotes SUV", category = "SUV", price = 1300, color = C(70, 110, 70),
		maxSpeed = 78, accel = 30, turn = 2.0, length = 13, width = 6.6, bodyH = 2.8, wheelR = 1.35 , roof = true },
	Zarpa4x4 = { name = "Zarpa 4x4", category = "Todoterreno", price = 1600, color = C(150, 120, 80),
		maxSpeed = 76, accel = 34, turn = 2.1, length = 12.5, width = 6.8, bodyH = 2.6, wheelR = 1.7 },
	Zarpa = { name = "Zarpa Clasico", category = "Clasico", price = 1700, color = C(200, 40, 40),
		maxSpeed = 84, accel = 30, turn = 2.1, length = 13, width = 6.2, bodyH = 1.9, chrome = true },
	LowGato = { name = "Low Gato", category = "Lowrider", price = 2200, color = C(120, 40, 160),
		maxSpeed = 80, accel = 30, turn = 2.1, length = 14, width = 6.4, bodyH = 1.6, chrome = true, low = true, hydraulics = true },
	Rugido = { name = "Rugido V8", category = "Muscle", price = 2600, color = C(250, 120, 20),
		maxSpeed = 100, accel = 48, turn = 2.0, length = 13.5, width = 6.6, bodyH = 1.8, stripes = C(30, 30, 30) },
	Patrulla = { name = "Patrulla Bigotes", category = "Patrulla ficticia", price = 3000, color = C(240, 240, 245),
		maxSpeed = 98, accel = 44, turn = 2.3, length = 13, width = 6.4, bodyH = 1.9, lightbar = true, stripes = C(40, 80, 200) , roof = true },
	Felino = { name = "Felino GT", category = "Deportivo", price = 3500, color = C(250, 200, 30),
		maxSpeed = 108, accel = 48, turn = 2.3, length = 12.5, width = 6.2, bodyH = 1.4, spoiler = true },
	Garra = { name = "Garra RS", category = "Deportivo", price = 4500, color = C(40, 160, 230),
		maxSpeed = 112, accel = 52, turn = 2.4, length = 12.5, width = 6.4, bodyH = 1.35, spoiler = true, stripes = C(255, 255, 255) },
	Monster = { name = "Monster Michi", category = "Monster", price = 6000, color = C(60, 200, 90),
		maxSpeed = 84, accel = 40, turn = 2.0, length = 13, width = 7.4, bodyH = 2.4, wheelR = 2.6 },
	Moto = { name = "Moto Bigotes", category = "Moto", price = 700, color = C(230, 40, 60),
		maxSpeed = 96, accel = 50, turn = 2.8, length = 7, width = 2.4, bodyH = 1.4, style = "moto" },
	Limo = { name = "Limo Real", category = "Limusina", price = 8000, color = C(20, 20, 24),
		maxSpeed = 82, accel = 26, turn = 1.6, length = 22, width = 6.6, bodyH = 1.9, chrome = true, style = "limo" , roof = true },
	Pantera = { name = "Pantera V12", category = "Superdeportivo", price = 9000, color = C(30, 30, 34),
		maxSpeed = 130, accel = 60, turn = 2.4, length = 13, width = 6.6, bodyH = 1.2, spoiler = true },
	Tigre = { name = "Tigre Hyper", category = "Superdeportivo", price = 15000, color = C(255, 110, 20),
		maxSpeed = 145, accel = 70, turn = 2.5, length = 13.5, width = 6.8, bodyH = 1.15, spoiler = true, stripes = C(20, 20, 20) },
}

-- MOTOS (concesionario Motos Zarpa y Taller de Motos)
Config.MotoOrder = { "Moto", "Scooter", "Motocross", "Chopper", "Quad", "Rayo" }
Config.Cars.Scooter = { name = "Scooter Ronroneo", category = "Moto", price = 400, color = C(140, 220, 200),
	maxSpeed = 70, accel = 40, turn = 3.0, length = 6, width = 2.2, bodyH = 1.3, style = "moto" }
Config.Cars.Motocross = { name = "Motocross Barro", category = "Moto", price = 1400, color = C(255, 140, 20),
	maxSpeed = 92, accel = 56, turn = 3.0, length = 7, width = 2.4, bodyH = 1.6, style = "moto", wheelR = 1.4 }
Config.Cars.Chopper = { name = "Chopper Bigotes", category = "Moto", price = 2200, color = C(30, 30, 34),
	maxSpeed = 100, accel = 44, turn = 2.4, length = 9, width = 2.6, bodyH = 1.3, style = "moto", chrome = true }
Config.Cars.Quad = { name = "Quad Zarpas", category = "Quad", price = 1800, color = C(90, 170, 60),
	maxSpeed = 80, accel = 50, turn = 2.8, length = 7, width = 4.6, bodyH = 1.6, wheelR = 1.3 }
Config.Cars.Rayo = { name = "Rayo GP", category = "Moto", price = 5000, color = C(40, 120, 255),
	maxSpeed = 140, accel = 72, turn = 2.9, length = 7.5, width = 2.4, bodyH = 1.2, style = "moto", stripes = C(255, 255, 255) }

Config.PaintColors = {
	{ id = "Rojo", color = C(230, 50, 50) },
	{ id = "Azul", color = C(50, 110, 230) },
	{ id = "Verde", color = C(60, 190, 90) },
	{ id = "Amarillo", color = C(255, 210, 40) },
	{ id = "Rosa", color = C(255, 130, 190) },
	{ id = "Morado", color = C(150, 80, 220) },
	{ id = "Naranja", color = C(255, 140, 30) },
	{ id = "Turquesa", color = C(40, 210, 200) },
	{ id = "Negro", color = C(25, 25, 28) },
	{ id = "Blanco", color = C(245, 245, 245) },
	{ id = "Oro", color = C(240, 190, 60), material = "Metal" },
	{ id = "Cromo", color = C(210, 215, 225), material = "Metal" },
}

-- TALLER DE TUNEO (estilo garajes de tuneo): cada cambio cuesta MILICASH
Config.CarMods = {
	{ key = "paint", name = "Pintura", icon = "🎨", price = 60, options = { "Rojo", "Azul", "Verde", "Amarillo", "Rosa", "Morado", "Naranja", "Turquesa", "Negro", "Blanco", "Oro", "Cromo" } },
	{ key = "stripes", name = "Rayas de carreras", icon = "🏁", price = 80, options = { "Ninguna", "Blanco", "Negro", "Rojo", "Azul", "Amarillo", "Rosa" } },
	{ key = "rims", name = "Llantas", icon = "⚙️", price = 120, options = { "Clasicas", "Cromo", "Oro", "Negras", "Neon" } },
	{ key = "wheels", name = "Tamano de ruedas", icon = "🛞", price = 200, options = { "Normal", "Grandes", "Monster" } },
	{ key = "spoiler", name = "Aleron", icon = "🪽", price = 150, options = { "Ninguno", "Pequeno", "GT", "Gigante" } },
	{ key = "neon", name = "Neones bajos", icon = "💜", price = 150, options = { "Ninguno", "Rosa", "Azul", "Verde", "Morado", "Naranja" } },
	{ key = "height", name = "Suspension", icon = "↕️", price = 100, options = { "Normal", "Baja", "Alta" } },
	{ key = "hydraulics", name = "Hidraulica (saltar)", icon = "🦘", price = 400, options = { "No", "Si" } },
	{ key = "nitro", name = "Nitro", icon = "🔥", price = 500, options = { "No", "Si" } },
	{ key = "turbo", name = "Turbo (+25% velocidad)", icon = "🚀", price = 400, options = { "No", "Si" } },
}

Config.NeonColors = { Rosa = C(255, 80, 200), Azul = C(60, 160, 255), Verde = C(80, 255, 120), Morado = C(170, 80, 255), Naranja = C(255, 150, 40) }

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
	taller = { title = "TALLER DE TUNEO EL TORNILLO", kind = "tuning" },
	motos = { title = "MOTOS ZARPA", kind = "car", list = "MotoOrder" },
	tallermotos = { title = "TALLER DE MOTOS LA BUJIA", kind = "tuning" },
	peluqueria = { title = "PELUQUERIA FELINA GLAMOUR", kind = "salon" },
	pizzeria = {
		title = "PIZZERIA BIGOTONI",
		items = {
			{ id = "PizzaAtun", label = "Pizza de atun", price = 30, kind = "food", hunger = 80, desc = "+80 hambre" },
			{ id = "PizzaQueso", label = "Pizza cuatro quesos", price = 25, kind = "food", hunger = 65, desc = "+65 hambre" },
			{ id = "Refresco", label = "Refresco de cola", price = 8, kind = "food", thirst = 45, energy = 10, desc = "+45 sed" },
		},
	},
	sushi = {
		title = "SUSHI NEKO",
		items = {
			{ id = "Sushi", label = "Bandeja de sushi", price = 35, kind = "food", hunger = 85, desc = "+85 hambre" },
			{ id = "Ramen", label = "Ramen de pescado", price = 28, kind = "food", hunger = 60, thirst = 25, desc = "+60 hambre +25 sed" },
			{ id = "Te", label = "Te verde", price = 6, kind = "food", thirst = 40, energy = 20, desc = "+40 sed +20 energia" },
		},
	},
	burger = {
		title = "HAMBURGUESERIA MIAUBURGER",
		items = {
			{ id = "Burger", label = "Hamburguesa de salmon", price = 22, kind = "food", hunger = 70, desc = "+70 hambre" },
			{ id = "Patatas", label = "Patatas fritas", price = 10, kind = "food", hunger = 30, desc = "+30 hambre" },
			{ id = "Batido", label = "Batido de leche", price = 12, kind = "food", thirst = 55, energy = 15, desc = "+55 sed" },
		},
	},
	heladeria = {
		title = "HELADERIA COPO DE NATA",
		items = {
			{ id = "Cucurucho", label = "Cucurucho de nata", price = 10, kind = "food", hunger = 20, thirst = 30, desc = "+20 hambre +30 sed" },
			{ id = "Copa", label = "Copa gigante", price = 24, kind = "food", hunger = 45, thirst = 40, energy = 25, desc = "Mucho de todo" },
		},
	},
}

----------------------------------------------------------------------
-- PELUQUERIA: tintes y brillos para tu gato (se guardan por gato)
----------------------------------------------------------------------
Config.Dyes = {
	{ id = "Natural", price = 0 },
	{ id = "Rosa", price = 150, color = C(255, 150, 200) },
	{ id = "Azul", price = 150, color = C(110, 170, 255) },
	{ id = "Menta", price = 150, color = C(140, 230, 190) },
	{ id = "Lila", price = 150, color = C(190, 150, 255) },
	{ id = "Fresa", price = 150, color = C(255, 110, 120) },
	{ id = "Dorado", price = 400, color = C(250, 200, 60) },
	{ id = "Noche", price = 300, color = C(50, 50, 80) },
}
Config.SparklePrice = 400

----------------------------------------------------------------------
-- MASCOTAS: se consiguen abriendo huevos. Se pueden coger en brazos (COGER),
-- dar de comer y acariciar. Crecen: Bebe -> Joven -> Adulto.
----------------------------------------------------------------------
Config.PetOrder = {
	"GatitoNaranja", "GatitoGris", "Perrito", "Conejo", "Zorro", "Panda", "GatitoNieve", "Unicornio", "Dragon",
}
Config.Pets = {
	GatitoNaranja = { name = "Gatito Naranja", rarity = "Comun", cat = "Canela" },
	GatitoGris = { name = "Gatito Gris", rarity = "Comun", cat = "Bombon" },
	Perrito = { name = "Perrito", rarity = "Comun", animal = "Perrito" },
	Conejo = { name = "Conejito", rarity = "Raro", animal = "Conejo" },
	Zorro = { name = "Zorrito", rarity = "Raro", animal = "Zorro" },
	Panda = { name = "Panda", rarity = "Epico", animal = "Panda" },
	GatitoNieve = { name = "Gatito de Nieve", rarity = "Epico", cat = "Nieve" },
	Unicornio = { name = "Unicornio", rarity = "Legendario", animal = "Unicornio" },
	Dragon = { name = "Dragon", rarity = "Legendario", animal = "Dragon" },
}
Config.PetAges = { { name = "Bebe", xp = 0, scale = 0.7 }, { name = "Joven", xp = 6, scale = 0.85 }, { name = "Adulto", xp = 15, scale = 1 } }
Config.EggOrder = { "Comun", "Raro", "Legendario" }
Config.Eggs = {
	Comun = { name = "Huevo Comun", price = 150, color = C(250, 240, 200), odds = { Comun = 80, Raro = 18, Epico = 2 } },
	Raro = { name = "Huevo Raro", price = 450, color = C(120, 190, 255), odds = { Comun = 30, Raro = 50, Epico = 17, Legendario = 3 } },
	Legendario = { name = "Huevo Legendario", price = 1500, color = C(255, 200, 60), odds = { Raro = 40, Epico = 40, Legendario = 20 } },
}
Config.MaxPets = 30

----------------------------------------------------------------------
-- GARAJES EN VENTA (barrio nuevo) y TERRITORIOS
----------------------------------------------------------------------
Config.Garages = {
	{ id = "g1", name = "Garaje Sardina", price = 1500 },
	{ id = "g2", name = "Garaje Bigote", price = 3000 },
	{ id = "g3", name = "Garaje Real", price = 6000 },
}
Config.Territories = {
	{ id = "t1", name = "Plaza del Atun", color = C(255, 120, 80) },
	{ id = "t2", name = "Rincon Ovillo", color = C(90, 170, 255) },
	{ id = "t3", name = "Esquina Bigotes", color = C(120, 220, 110) },
	{ id = "t4", name = "Muelle Raspa", color = C(200, 120, 255) },
}
Config.TerritoryIncome = 20 -- MILICASH por minuto mientras sea tuyo
Config.TerritoryCapture = 10 -- segundos dentro para conquistarlo

-- Robar coches (modo Online)
Config.Theft = { hold = 2.5, maxSpeed = 18, cooldown = 120, reward = 0.12 }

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
	{ title = "Hogar, dulce hogar", desc = "Visita la Casa Curro (barrio residencial) y echate una siesta en una cama.", goal = 1,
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
