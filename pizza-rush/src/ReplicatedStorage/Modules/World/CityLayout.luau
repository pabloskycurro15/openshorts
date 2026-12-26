--!strict
-- Datos base de la ciudad: 3.000 x 3.000 studs, +X este, +Z sur, asfalto en Y = 0.
-- Solo hay datos y funciones puras: aquí se cambia el trazado y todo lo demás se recalcula.
local CityLayout = {}

export type RoadClass = "highway" | "avenue" | "street" | "alley" | "mountain" | "skyway"

export type ClassInfo = {
	width: number,
	lanes: number,
	laneOffsets: { number },
	speed: number,
	gpsCost: number,
	traffic: boolean,
}

CityLayout.SEED = 20261
CityLayout.HALF = 1500
CityLayout.SIDEWALK = 10
CityLayout.CURB = 0.4

CityLayout.CLASSES = {
	highway = { width = 72, lanes = 2, laneOffsets = { 9.5, 22.5 }, speed = 74, gpsCost = 0.8, traffic = true },
	skyway = { width = 40, lanes = 1, laneOffsets = { 9 }, speed = 64, gpsCost = 0.85, traffic = true },
	avenue = { width = 60, lanes = 2, laneOffsets = { 9.5, 20.5 }, speed = 50, gpsCost = 0.95, traffic = true },
	street = { width = 36, lanes = 1, laneOffsets = { 5.5 }, speed = 38, gpsCost = 1.1, traffic = true },
	mountain = { width = 34, lanes = 1, laneOffsets = { 6.5 }, speed = 36, gpsCost = 1.1, traffic = true },
	alley = { width = 16, lanes = 1, laneOffsets = { 3.5 }, speed = 20, gpsCost = 1.6, traffic = false },
} :: { [string]: ClassInfo }

-- Líneas maestras que separan los distritos.
CityLayout.W, CityLayout.C1, CityLayout.C2, CityLayout.E = -1400, -480, 480, 1400
CityLayout.N, CityLayout.MID, CityLayout.S = -1400, 0, 1400

CityLayout.RIVER = { x0 = -628, x1 = -532, z0 = 36, z1 = 1700, waterY = -9, bedY = -20 }

export type District = {
	id: string,
	name: string,
	rect: { x0: number, x1: number, z0: number, z1: number },
	color: Color3,
	streets: { string },
}

CityLayout.DISTRICTS = {
	{
		id = "mountain",
		name = "MOUNTAIN ROAD",
		rect = { x0 = -1400, x1 = -480, z0 = -1400, z1 = 0 },
		color = Color3.fromRGB(110, 168, 96),
		streets = { "Camino del Mirador", "Senda del Águila", "Carretera del Puerto", "Camino de los Pinos" },
	},
	{
		id = "downtown",
		name = "DOWNTOWN",
		rect = { x0 = -480, x1 = 480, z0 = -1400, z1 = 0 },
		color = Color3.fromRGB(94, 140, 255),
		streets = { "Gran Vía", "Calle de la Bolsa", "Paseo Central", "Calle Neón", "Avenida del Rascacielos", "Calle Mayor" },
	},
	{
		id = "industrial",
		name = "INDUSTRIAL ZONE",
		rect = { x0 = 480, x1 = 1400, z0 = -1400, z1 = 0 },
		color = Color3.fromRGB(255, 168, 60),
		streets = { "Calle del Acero", "Calle de la Forja", "Avenida del Puerto Seco", "Calle Turbina" },
	},
	{
		id = "residential",
		name = "RESIDENTIAL",
		rect = { x0 = -1400, x1 = -480, z0 = 0, z1 = 1400 },
		color = Color3.fromRGB(126, 214, 124),
		streets = { "Calle Olivo", "Calle Jazmín", "Calle Almendro", "Calle Limonero", "Calle Magnolia", "Calle Cerezo", "Calle Laurel" },
	},
	{
		id = "commercial",
		name = "COMMERCIAL DISTRICT",
		rect = { x0 = -480, x1 = 480, z0 = 0, z1 = 1400 },
		color = Color3.fromRGB(255, 92, 138),
		streets = { "Calle del Mercado", "Avenida de las Marcas", "Calle Escaparate", "Paseo de las Tiendas" },
	},
	{
		id = "beach",
		name = "BEACH AREA",
		rect = { x0 = 480, x1 = 1500, z0 = 0, z1 = 1400 },
		color = Color3.fromRGB(64, 208, 224),
		streets = { "Paseo Marítimo", "Calle Coral", "Calle Gaviota", "Calle Marea", "Calle Palmera" },
	},
} :: { District }

local byId: { [string]: District } = {}
for _, d in CityLayout.DISTRICTS do
	byId[d.id] = d
end
CityLayout.districtById = byId

function CityLayout.districtAt(x: number, z: number): District
	if z < 0 then
		return if x < -480 then byId.mountain elseif x <= 480 then byId.downtown else byId.industrial
	end
	return if x < -480 then byId.residential elseif x <= 480 then byId.commercial else byId.beach
end

local function smooth(t: number): number
	t = math.clamp(t, 0, 1)
	return t * t * (3 - 2 * t)
end
CityLayout.smoothstep = smooth

-- Eje de la carretera de la costa: x en función de z (0..1400).
function CityLayout.coastX(z: number): number
	return 1400 - 235 * smooth(z / 330) + 34 * math.sin(z / 150) * smooth(z / 330)
end

-- Orilla del mar.
function CityLayout.shoreX(z: number): number
	return CityLayout.coastX(math.clamp(z, 0, 1400)) + 190
end

-- Líneas rectas de la trama. axis "x" = calle norte-sur en esa x; axis "z" = calle este-oeste.
export type Line = { axis: string, at: number, from: number, to: number, class: string, narrow: boolean? }

local W, C1, C2, E = CityLayout.W, CityLayout.C1, CityLayout.C2, CityLayout.E
local N, S = CityLayout.N, CityLayout.S

CityLayout.LINES = {
	-- Circunvalación y ejes entre distritos
	{ axis = "z", at = N, from = W, to = E, class = "highway" },
	{ axis = "x", at = W, from = N, to = S, class = "highway" },
	{ axis = "z", at = S, from = W, to = 1e4, class = "highway" },
	{ axis = "x", at = E, from = N, to = 0, class = "highway" },
	{ axis = "z", at = 0, from = W, to = E, class = "avenue" },
	{ axis = "x", at = C1, from = N, to = S, class = "avenue" },
	{ axis = "x", at = C2, from = N, to = S, class = "avenue" },
	-- Downtown
	{ axis = "x", at = -240, from = N, to = 0, class = "street" },
	{ axis = "x", at = 0, from = N, to = S, class = "avenue" },
	{ axis = "x", at = 240, from = N, to = 0, class = "street" },
	{ axis = "z", at = -1120, from = C1, to = C2, class = "street" },
	{ axis = "z", at = -840, from = C1, to = C2, class = "avenue" },
	{ axis = "z", at = -560, from = C1, to = C2, class = "street" },
	{ axis = "z", at = -280, from = C1, to = C2, class = "street" },
	{ axis = "z", at = -980, from = -240, to = 0, class = "alley" },
	{ axis = "z", at = -700, from = 0, to = 240, class = "alley" },
	{ axis = "z", at = -420, from = -480, to = -240, class = "alley" },
	{ axis = "z", at = -420, from = 240, to = 480, class = "alley" },
	-- Comercial
	{ axis = "x", at = -240, from = 0, to = 700, class = "street" },
	{ axis = "x", at = 240, from = 350, to = S, class = "street" },
	{ axis = "z", at = 350, from = C1, to = C2, class = "street" },
	{ axis = "z", at = 700, from = C1, to = C2, class = "avenue" },
	{ axis = "z", at = 1050, from = C1, to = C2, class = "street" },
	-- Industrial
	{ axis = "x", at = 790, from = N, to = 0, class = "street" },
	{ axis = "x", at = 1100, from = N, to = 0, class = "street" },
	{ axis = "z", at = -1050, from = C2, to = E, class = "street" },
	{ axis = "z", at = -700, from = C2, to = E, class = "avenue" },
	{ axis = "z", at = -350, from = C2, to = E, class = "street" },
	-- Residencial (dos de las calles que cruzan el río son puentes estrechos)
	{ axis = "x", at = -1180, from = 0, to = S, class = "street" },
	{ axis = "x", at = -945, from = 0, to = S, class = "street" },
	{ axis = "x", at = -710, from = 0, to = S, class = "street" },
	{ axis = "z", at = 233, from = W, to = -710, class = "street" },
	{ axis = "z", at = 467, from = W, to = C1, class = "street", narrow = true },
	{ axis = "z", at = 700, from = W, to = C1, class = "avenue" },
	{ axis = "z", at = 933, from = W, to = -710, class = "street" },
	{ axis = "z", at = 1167, from = W, to = C1, class = "street", narrow = true },
	-- Playa (to = 1e4 significa "hasta la carretera de la costa")
	{ axis = "x", at = 720, from = 0, to = S, class = "street" },
	{ axis = "x", at = 945, from = 0, to = S, class = "street" },
	{ axis = "z", at = 280, from = C2, to = 1e4, class = "street" },
	{ axis = "z", at = 560, from = C2, to = 1e4, class = "avenue" },
	{ axis = "z", at = 840, from = C2, to = 1e4, class = "street" },
	{ axis = "z", at = 1120, from = C2, to = 1e4, class = "street" },
} :: { Line }

CityLayout.ROUNDABOUTS = {
	{ x = 0, z = 700 },
	{ x = -945, z = 700 },
	{ x = 1100, z = -700 },
	{ x = 720, z = 560 },
	{ x = 0, z = -840 },
}

-- Carreteras de montaña: puntos de control {x, y, z}; los extremos coinciden con nodos.
export type Spline = { name: string, class: string, points: { { number } }, tunnel: { number }?, bridge: { number }? }

CityLayout.MIRADOR = { -930, 118, -760 }
CityLayout.SPLINES = {
	{
		name = "Puerto Este",
		class = "mountain",
		points = { { -480, 0, -840 }, { -560, 5, -842 }, { -650, 22, -810 }, { -690, 42, -720 }, { -620, 58, -640 }, { -660, 74, -570 }, { -750, 88, -610 }, { -790, 100, -700 }, { -850, 112, -770 }, { -930, 118, -760 } },
	},
	{
		name = "Puerto Oeste",
		class = "mountain",
		points = { { -930, 118, -760 }, { -990, 110, -700 }, { -1070, 98, -690 }, { -1160, 82, -720 }, { -1240, 66, -680 }, { -1230, 50, -600 }, { -1160, 38, -550 }, { -1190, 24, -480 }, { -1290, 8, -480 }, { -1400, 0, -540 } },
		bridge = { 0.1, 0.32 },
	},
	{
		name = "Serpentina Sur",
		class = "mountain",
		points = { { -945, 0, 0 }, { -945, 3, -80 }, { -900, 16, -170 }, { -790, 30, -220 }, { -720, 44, -300 }, { -800, 58, -370 }, { -930, 74, -380 }, { -1020, 90, -450 }, { -980, 104, -560 }, { -900, 112, -640 }, { -930, 118, -760 } },
	},
	{
		name = "Falda Este",
		class = "mountain",
		points = { { -480, 0, -280 }, { -560, 6, -290 }, { -640, 24, -330 }, { -720, 44, -300 } },
	},
	{
		name = "Túnel de la Sierra",
		class = "mountain",
		points = { { -480, 0, -1120 }, { -580, 1, -1120 }, { -760, 6, -1110 }, { -940, 8, -1080 }, { -1120, 6, -1110 }, { -1300, 1, -1120 }, { -1400, 0, -1120 } },
		tunnel = { 0.2, 0.8 },
	},
} :: { Spline }

-- Viaducto urbano: cruza Industrial y Downtown por encima de las calles.
CityLayout.SKYWAY = {
	name = "Skyway",
	class = "skyway",
	points = { { 1100, 0, -140 }, { 1070, 0, -140 }, { 830, 26, -140 }, { 760, 30, -140 }, { 480, 30, -140 }, { 0, 30, -140 }, { -215, 30, -140 }, { -260, 27, -140 }, { -455, 0, -140 }, { -480, 0, -140 } },
	bridge = { 0.02, 0.98 },
} :: Spline

CityLayout.PIZZERIA = { x = 134, z = 96 }

return CityLayout
