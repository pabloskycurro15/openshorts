--!nonstrict
--!native
--!optimize 2
-- Motos. Mismas cotas que BikeFactory.SHAPES (batalla, asiento, manillar): el piloto encaja igual con
-- mallas que con piezas. Origen a ras de suelo, morro en -Z.
local Shape = require(script.Parent.Shape)

local Bikes = {}
type Shape = Shape.Shape
type Set = { [string]: Shape }
type Point = { number }
local CF = CFrame.new
local ANG = CFrame.Angles
local PI = math.pi
local sin, cos, abs = math.sin, math.cos, math.abs

Bikes.SHAPES = {
	scooter = { r = 0.98, front = -2.35, rear = 1.95, seatY = 2.95, seatZ = 0.95, barY = 4.05, barZ = -1.35, tire = 0.55 },
	sport = { r = 1.18, front = -2.55, rear = 2.15, seatY = 3.05, seatZ = 0.75, barY = 3.75, barZ = -1.35, tire = 0.7 },
	electric = { r = 1.16, front = -2.6, rear = 2.2, seatY = 3, seatZ = 0.8, barY = 3.8, barZ = -1.35, tire = 0.7 },
	trail = { r = 1.3, front = -2.65, rear = 2.15, seatY = 3.4, seatZ = 0.7, barY = 4.4, barZ = -1.3, tire = 0.58 },
	cruiser = { r = 1.18, front = -3, rear = 2.2, seatY = 2.6, seatZ = 0.95, barY = 3.95, barZ = -1.1, tire = 0.9 },
}

-- Las ranuras aparecen solas al usarlas
local function set(): Set
	return setmetatable({}, {
		__index = function(self: any, name: string)
			local s = Shape.new()
			rawset(self, name, s)
			return s
		end,
	}) :: any
end

local function mirror(s: Set)
	for _, shape in s :: any do
		shape:mirror()
	end
end

------------------------------------------------------------------ volúmenes de cada carrocería
local sp = Shape.spline
local TANK: { [string]: Shape.Pod } = {
	sport = Shape.pod({ { -1.28, 2.62, 0.28, 0.3, 0.5, 2.6 }, { -0.85, 2.74, 0.52, 0.42, 0.5, 2.7 }, { -0.3, 2.74, 0.57, 0.4, 0.5, 2.6 }, { 0.12, 2.66, 0.42, 0.27, 0.45, 2.4 }, { 0.42, 2.55, 0.3, 0.16, 0.4, 2.2 } }, 0.28, 0.2),
	electric = Shape.pod({ { -1.75, 2.5, 0.24, 0.34, 0.6, 2.6 }, { -1.1, 2.15, 0.5, 0.8, 0.95, 3 }, { -0.2, 1.98, 0.6, 0.86, 1, 3.3 }, { 0.45, 1.95, 0.56, 0.7, 0.85, 3.2 }, { 1, 2.05, 0.4, 0.45, 0.6, 2.8 } }, 0.4, 0.3),
	trail = Shape.pod({ { -1.15, 2.95, 0.24, 0.26, 0.3, 2.4 }, { -0.7, 3.06, 0.43, 0.34, 0.42, 2.5 }, { -0.1, 3.02, 0.41, 0.26, 0.42, 2.5 }, { 0.4, 2.98, 0.28, 0.14, 0.3, 2.3 } }, 0.25, 0.2),
	cruiser = Shape.pod({ { -1.45, 2.72, 0.3, 0.24, 0.26, 2.1 }, { -1, 2.74, 0.52, 0.34, 0.38, 2.2 }, { -0.4, 2.68, 0.6, 0.33, 0.4, 2.2 }, { 0.15, 2.5, 0.36, 0.2, 0.28, 2.1 }, { 0.5, 2.38, 0.16, 0.1, 0.16, 2 } }, 0.42, 0.35),
	-- En el scooter, la carrocería trasera
	scooter = Shape.pod({ { 0.12, 2.05, 0.42, 0.5, 0.72, 2.8 }, { 0.6, 2.05, 0.6, 0.56, 0.8, 2.7 }, { 1.4, 2.08, 0.76, 0.58, 0.8, 2.4 }, { 2.1, 2.12, 0.74, 0.52, 0.66, 2.3 }, { 2.95, 2.18, 0.44, 0.36, 0.36, 2.2 } }, 0.16, 0.62),
}
local NOSE: { [string]: Shape.Pod } = {
	sport = Shape.pod({ { -2.66, 2.84, 0.2, 0.1, 0.14, 2.2 }, { -2.3, 2.93, 0.42, 0.22, 0.24, 2.6 }, { -1.9, 3, 0.55, 0.24, 0.34, 2.8 }, { -1.5, 2.98, 0.54, 0.16, 0.3, 2.8 } }, 0.3, 0.06),
	electric = Shape.pod({ { -2.62, 2.94, 0.2, 0.1, 0.16, 2.6 }, { -2.2, 3.02, 0.42, 0.2, 0.28, 3 }, { -1.7, 3, 0.48, 0.2, 0.42, 3 }, { -1.2, 2.86, 0.44, 0.16, 0.5, 3 } }, 0.24, 0.1),
}
-- Carenado lateral de la deportiva: entre las líneas alta y baja, con vientre
local FAIR_TOP = sp({ { -2.3, 3 }, { -1.8, 3.08 }, { -1.3, 2.9 }, { -0.6, 2.4 }, { 0.1, 1.98 }, { 0.85, 1.62 } })
local FAIR_LOW = sp({ { -2.3, 2.68 }, { -1.95, 2.3 }, { -1.55, 1.85 }, { -1, 1.02 }, { -0.35, 0.7 }, { 0.85, 0.86 } })
local FAIR_WIDE = sp({ { -2.3, 0.4 }, { -1.7, 0.58 }, { -1, 0.7 }, { 0, 0.67 }, { 0.85, 0.56 } })
local FAIR_BELLY = sp({ { 0, 0.7 }, { 0.25, 0.95 }, { 0.5, 1 }, { 0.62, 0.99 }, { 0.68, 0.94 }, { 1, 0.8 } })
local function fairing(u: number, v: number): (number, number, number)
	local z = -2.3 + 3.15 * u
	local lo, hi = FAIR_LOW(z), FAIR_TOP(z)
	return FAIR_WIDE(z) * FAIR_BELLY(v), lo + (hi - lo) * v, z
end
local PLATE_TOP = sp({ { 0.7, 2.98 }, { 1.5, 3.08 }, { 2.4, 3.2 } })
local PLATE_LOW = sp({ { 0.7, 2.35 }, { 1.4, 2.3 }, { 2.4, 2.92 } })
local function sidePlate(u: number, v: number): (number, number, number)
	local z = 0.7 + 1.7 * u
	local lo, hi = PLATE_LOW(z), PLATE_TOP(z)
	return 0.46 - 0.13 * u + 0.05 * sin(v * PI), lo + (hi - lo) * v, z
end

-- Costado decorable de cada moto: decal(u, v) recorre la zona de vinilos de delante atrás y de abajo arriba
local function onPod(pod: Shape.Pod, z0: number, z1: number, y0: number, y1: number, drop: number): (number, number) -> (number, number, number)
	return function(u, v)
		local z, y = z0 + (z1 - z0) * u, y0 + (y1 - y0) * v + drop * u
		return pod.x(z, y), y, z
	end
end
local DECAL = {
	scooter = onPod(TANK.scooter, 0.55, 2.5, 1.72, 2.42, 0.08),
	sport = function(u: number, v: number): (number, number, number)
		return fairing(0.24 + 0.62 * u, 0.36 + 0.5 * v)
	end,
	electric = onPod(TANK.electric, -1.15, 0.6, 2.12, 2.72, -0.2),
	trail = function(u: number, v: number): (number, number, number)
		return sidePlate(0.08 + 0.78 * u, 0.16 + 0.7 * v)
	end,
	cruiser = onPod(TANK.cruiser, -1.15, -0.02, 2.42, 2.94, -0.1),
}
Bikes.DECAL = DECAL

------------------------------------------------------------------ piezas comunes
-- Guardabarros: arco alrededor de la rueda. Ángulo 0 = arriba, positivo hacia atrás.
local function fender(p: Shape, y: number, z: number, radius: number, half: number, a0: number, a1: number, drop: number, steps: number, taper: number?)
	local function at(u: number, v: number, inset: number): (number, number, number)
		local a = a0 + (a1 - a0) * u
		local s = v * 2 - 1
		local edge = if taper then 1 - taper * (2 * u - 1) ^ 4 else 1
		local rr = radius - inset - drop * abs(s) ^ 3
		return (half - inset) * edge * sin(s * 1.35) / 0.976, y + rr * cos(a), z + rr * sin(a)
	end
	p:panel(steps, 8, function(u, v)
		return at(u, v, 0)
	end, function(u, v)
		return at(u, v, 0.05)
	end)
end

local function coil(p: Shape, a: Vector3, b: Vector3, r: number, turns: number, wire: number)
	local axis = CFrame.lookAt(a, b)
	local len = (b - a).Magnitude
	local pts = {}
	for i = 0, turns * 7 do
		local t = i / (turns * 7)
		local q = axis * Vector3.new(cos(t * turns * PI * 2) * r, sin(t * turns * PI * 2) * r, -t * len)
		table.insert(pts, { q.X, q.Y, q.Z })
	end
	p:tube(pts, wire, 4)
end

local function rod(p: Shape, a: Vector3, b: Vector3, r: number, sides: number?, r2: number?)
	p:cylinder(CFrame.lookAt((a + b) / 2, b) * ANG(-PI / 2, 0, 0), r, (b - a).Magnitude, sides or 10, 0.015, r2)
end

-- Cilindro con aletas de refrigeración
local function fins(metal: Shape, steel: Shape, cf: CFrame, w: number, d: number, h: number, n: number)
	metal:box(cf, w * 0.78, h, d * 0.78, 0.06, 1)
	for i = 1, n do
		metal:box(cf * CF(0, -h / 2 + h * (i - 0.4) / n, 0), w, 0.045, d, 0.02, 1)
	end
	steel:box(cf * CF(0, h / 2 + 0.1, 0), w * 0.92, 0.24, d * 0.92, 0.08, 2)
end

-- Culata, cárter y tapas del motor
local function engine(s: Set, y: number, z: number, w: number)
	s.metal:box(CF(0, y, z), w * 1.5, 0.72, 1.35, 0.14, 2)
	fins(s.metal, s.steel, CF(0, y + 0.62, z - 0.42) * ANG(-0.35, 0, 0), w * 1.35, 0.72, 0.62, 6)
	s.black:box(CF(0, y + 0.55, z + 0.32), w * 1.1, 0.5, 0.62, 0.1, 1)
end
local function covers(s: Set, y: number, z: number, x: number) -- solo el lado derecho: va antes del espejo
	local side = CF(x, y, z) * ANG(0, 0, -PI / 2)
	s.metal:lathe(side, { { 0, -0.1 }, { 0.36, -0.1 }, { 0.36, 0.02 }, { 0.32, 0.07 }, { 0.24, 0.08 }, { 0.22, 0.05 }, { 0, 0.05 } }, 18, 30)
	for i = 0, 5 do
		local a = i / 6 * PI * 2
		s.steel:cylinder(side * CF(cos(a) * 0.29, 0.08, sin(a) * 0.29), 0.025, 0.04, 6)
	end
end

local function running(s: Set, kind: string) -- derecha: basculante, estribera y amortiguador
	local k = (Bikes.SHAPES :: any)[kind]
	local x = if kind == "cruiser" then 0.84 else 0.5
	local chain = s.steel
	chain:tube({ { x * 0.75, 1.42, 0.35 }, { x, 1.4, 0.8 }, { x, (1.4 + k.r) / 2, (0.8 + k.rear) / 2 }, { x, k.r, k.rear } }, function(t)
		return 0.15 - 0.03 * t
	end, 6, 0.6)
	s.black:cylinder(CF(x + 0.06, k.r, k.rear) * ANG(0, 0, PI / 2), 0.1, 0.16, 8, 0.02)
	-- Estribera estriada
	s.steel:tube({ { 0.42, 1.38, 0.35 }, { 0.62, 1.27, 0.28 }, { 0.72, 1.25, 0.26 } }, 0.05, 6)
	for i = 0, 3 do
		s.black:box(CF(0.72 + i * 0.12, 1.25, 0.25), 0.09, 0.1, 0.26, 0.03, 1)
	end
	if kind == "cruiser" or kind == "scooter" then
		local top, low = Vector3.new(x + 0.02, 2.15, k.rear - 0.75), Vector3.new(x + 0.02, k.r + 0.18, k.rear - 0.12)
		coil(s.sus, top:Lerp(low, 0.12), top:Lerp(low, 0.8), 0.12, 6, 0.028)
		rod(s.steel, top, low, 0.05, 8)
	end
end
local function chainDrive(s: Set, kind: string) -- izquierda
	local k = (Bikes.SHAPES :: any)[kind]
	local x = if kind == "cruiser" then -0.78 else -0.41
	local pts = {}
	local r1, r2 = 0.14, 0.34
	for i = 0, 8 do
		local a = PI / 2 + i / 8 * PI
		table.insert(pts, { x, 1.42 + r1 * sin(a), 0.45 + r1 * cos(a) })
	end
	for i = 0, 10 do
		local a = -PI / 2 + i / 10 * PI
		table.insert(pts, { x, k.r + r2 * sin(a), k.rear + r2 * cos(a) })
	end
	table.insert(pts, pts[1])
	s.black:tube(pts, 0.03, 4, 1.6, { 1, 0, 0 })
	s.steel:lathe(CF(x, k.r, k.rear) * ANG(0, 0, PI / 2), { { 0.18, -0.02 }, { 0.33, -0.02 }, { 0.33, 0.02 }, { 0.18, 0.02 }, { 0.18, -0.02 } }, 20, 30)
end

-- Parrilla portacajas y luz trasera
local function rack(s: Set, kind: string)
	local k = (Bikes.SHAPES :: any)[kind]
	local y, z = k.seatY - 0.06, k.rear + 0.55
	local loop = {}
	for i = 0, 28 do
		local a = i / 28 * PI * 2
		table.insert(loop, { 0.72 * math.sign(cos(a)) * abs(cos(a)) ^ 0.4, y, z + 0.82 * math.sign(sin(a)) * abs(sin(a)) ^ 0.4 })
	end
	s.steel:tube(loop, 0.045, 6)
	for i = -2, 2 do
		rod(s.steel, Vector3.new(i * 0.26, y, z - 0.8), Vector3.new(i * 0.26, y, z + 0.8), 0.03, 6)
	end
	for _, sx in { -1, 1 } do
		rod(s.steel, Vector3.new(sx * 0.55, y, z - 0.4), Vector3.new(sx * 0.3, y - 0.62, z - 1), 0.035, 6)
		rod(s.steel, Vector3.new(sx * 0.4, y, z + 0.1), Vector3.new(sx * 0.3, y - 0.62, z - 0.6), 0.035, 6)
	end
end
local function rearLight(s: Set, y: number, z: number, plateY: number, plateZ: number)
	s.black:box(CF(0, y, z), 0.86, 0.26, 0.16, 0.07, 2)
	s.tail:box(CF(0, y, z + 0.07), 0.76, 0.17, 0.08, 0.035, 2)
	for _, sx in { -1, 1 } do
		rod(s.black, Vector3.new(sx * 0.4, y - 0.16, z - 0.02), Vector3.new(sx * 0.62, y - 0.18, z), 0.03, 6)
		s.amber:ellipsoid(CF(sx * 0.7, y - 0.18, z + 0.02), 0.11, 0.07, 0.08, 8)
	end
	-- Portamatrícula
	s.black:plate(CF(0, plateY, plateZ - 0.05) * ANG(-0.12, 0, 0), { { -0.44, -0.29 }, { 0.44, -0.29 }, { 0.44, 0.29 }, { -0.44, 0.29 } }, 0.05, 0.015)
	s.plate:box(CF(0, plateY, plateZ - 0.01) * ANG(-0.12, 0, 0), 0.78, 0.48, 0.03, 0.012, 1)
	rod(s.black, Vector3.new(0, plateY + 0.2, plateZ - 0.1), Vector3.new(0, y, z - 0.3), 0.09, 6)
end

-- Tornillería y tapón del depósito
local function cap(s: Set, y: number, z: number)
	s.steel:lathe(CF(0, y, z), { { 0, -0.05 }, { 0.15, -0.05 }, { 0.15, 0.02 }, { 0.12, 0.05 }, { 0, 0.05 } }, 16, 35)
end

local function seat(s: Set, sections: { { number } })
	local pod = Shape.pod(sections, 0.14, 0.14)
	pod.draw(s.seat, 12, 20, 60)
	-- Pespunte
	for _, sx in { -1, 1 } do
		local pts = {}
		for i = 0, 12 do
			local z = pod.z0 + 0.2 + (pod.z1 - pod.z0 - 0.4) * i / 12
			local cy, w, up, _, e = pod.at(z)
			local x = w * 0.8
			table.insert(pts, { sx * x, cy + up * (1 - 0.8 ^ e) ^ (1 / e) + 0.004, z })
		end
		s.black:tube(pts, 0.014, 4)
	end
end

------------------------------------------------------------------ carrocerías
local BODY: { [string]: () -> Set } = {}

function BODY.scooter(): Set
	local s = set()
	local cowl = TANK.scooter
	running(s, "scooter")
	-- Moldura cromada y rejilla del costado
	local pts = {}
	for i = 0, 14 do
		local z = 0.4 + 2.2 * i / 14
		local y = 1.62 + 0.1 * sin(i / 14 * PI)
		table.insert(pts, { cowl.x(z, y) + 0.012, y, z })
	end
	s.steel:tube(pts, 0.03, 5)
	for i = 0, 4 do
		local y0 = 1.95 + i * 0.09
		s.black:sheet(6, 1, function(u, v)
			local z = 0.72 + 0.5 * u - i * 0.03
			local y = y0 + 0.04 * v
			return cowl.x(z, y), y, z
		end, 0.008)
	end
	mirror(s)
	cowl.draw(s.paint, 18, 32)
	-- Escudo delantero: borde vuelto hacia atrás y cordón cromado
	local wide = sp({ { 0, 0.68 }, { 0.35, 0.82 }, { 0.75, 0.74 }, { 0.93, 0.5 }, { 1, 0.24 } })
	local lean = sp({ { 0, -0.92 }, { 0.12, -1.3 }, { 0.5, -1.5 }, { 1, -1.32 } })
	local function shield(u: number, v: number, inset: number): (number, number, number)
		local q = v * 2 - 1
		return wide(u) * q, 1.1 + 2.72 * u, lean(u) + 0.34 * q * q + inset
	end
	s.paint:panel(20, 14, function(u, v)
		return shield(u, v, 0)
	end, function(u, v)
		return shield(u, v, 0.09)
	end)
	local rim = {}
	for i = 0, 40 do
		local t = i / 20 - 1
		local x, y, z = shield(1 - t * t * 0.98, if t < 0 then 0 else 1, 0.045)
		table.insert(rim, { x + (if t < 0 then -0.01 else 0.01), y, z })
	end
	s.steel:tube(rim, 0.035, 6)
	-- Guantera y claxon
	s.paint:box(CF(0, 2.5, -1.1) * ANG(0.05, 0, 0), 1.05, 0.72, 0.42, 0.14, 3)
	s.black:box(CF(0, 2.62, -0.885) * ANG(0.05, 0, 0), 0.24, 0.07, 0.03, 0.012, 1)
	s.black:box(CF(0, 2.75, -1.6) * ANG(0.12, 0, 0), 0.34, 0.5, 0.06, 0.03, 2)
	for i = 0, 4 do
		s.steel:box(CF(0, 2.59 + i * 0.08, -1.635 + i * 0.008), 0.28, 0.025, 0.02, 0.008, 1)
	end
	-- Plataforma con alfombrilla de goma
	s.paint:box(CF(0, 1.08, -0.35), 1.36, 0.2, 1.9, 0.09, 3)
	for i = -3, 3 do
		s.black:box(CF(i * 0.17, 1.2, -0.38), 0.1, 0.05, 1.5, 0.02, 1)
	end
	s.black:box(CF(0, 1.05, 1.0), 0.72, 0.6, 1.4, 0.12, 2)
	s.metal:box(CF(-0.42, 1.12, 1.35), 0.4, 0.56, 1.3, 0.16, 3)
	seat(s, { { 0.05, 2.66, 0.36, 0.13, 0.14, 2.6 }, { 0.5, 2.68, 0.52, 0.16, 0.16, 2.8 }, { 1.4, 2.7, 0.55, 0.17, 0.16, 2.8 }, { 2.2, 2.72, 0.4, 0.13, 0.12, 2.6 } })
	rack(s, "scooter")
	-- Piloto, matrícula e intermitentes
	rearLight(s, 2.3, 2.9, 1.78, 3.02)
	return s
end

function BODY.sport(): Set
	local s = set()
	local tank, nose = TANK.sport, NOSE.sport
	running(s, "sport")
	covers(s, 1.35, 0.1, 0.52)
	s.paint:panel(22, 10, fairing, function(u, v)
		local x, y, z = fairing(u, v)
		return x - 0.05, y, z
	end)
	-- Salidas de aire negras y filo de contraste
	for i = 0, 2 do
		s.black:sheet(8, 1, function(u, v)
			return fairing(0.4 + i * 0.075 + 0.03 * v - 0.05 * u, 0.3 + 0.36 * u)
		end, 0.012, true)
	end
	s.black:sheet(24, 2, function(u, v)
		return fairing(0.12 + 0.88 * u, 0.09 * v)
	end, 0.01, true)
	-- Chasis de doble viga
	s.steel:tube({ { 0.28, 3, -1.2 }, { 0.5, 2.55, -0.5 }, { 0.52, 1.95, 0.2 }, { 0.42, 1.4, 0.5 } }, 0.14, 6, 0.55, { 1, 0, 0 })
	-- Faros rasgados con su marco
	s.black:sheet(8, 4, function(u, v)
		local z = -2.52 + 0.5 * u
		local y = 2.8 + 0.1 * u + (0.05 + 0.1 * u) * (v * 2 - 1)
		return nose.x(z, y), y, z
	end, 0.008)
	s.head:sheet(8, 4, function(u, v)
		local z = -2.48 + 0.42 * u
		local y = 2.81 + 0.09 * u + (0.03 + 0.07 * u) * (v * 2 - 1)
		return nose.x(z, y), y, z
	end, 0.02)
	s.black:tube({ { 0.42, 3.12, -1.75 }, { 0.62, 3.3, -1.72 }, { 0.78, 3.4, -1.7 } }, 0.035, 6)
	s.black:ellipsoid(CF(0.94, 3.44, -1.68) * ANG(0, -0.12, 0), 0.24, 0.13, 0.07, 14)
	s.mirror:ellipsoid(CF(0.94, 3.44, -1.63) * ANG(0, -0.12, 0), 0.2, 0.1, 0.03, 14)
	mirror(s)
	tank.draw(s.paint, 16, 28)
	nose.draw(s.paint, 10, 28)
	Shape.pod({ { 0.9, 2.56, 0.34, 0.14, 0.26, 2.6 }, { 1.7, 2.68, 0.4, 0.18, 0.2, 2.8 }, { 2.5, 2.8, 0.34, 0.14, 0.13, 2.8 }, { 3.08, 2.88, 0.24, 0.09, 0.08, 2.4 } }, 0.1, 0.2).draw(s.paint, 10, 20)
	cap(s, 3.13, -0.55)
	-- Cúpula
	s.glass:panel(10, 12, function(u, v)
		local q = v * 2 - 1
		return q * (0.46 - 0.1 * u), 3.14 + 0.66 * u ^ 0.9 - 0.22 * q * q, -2.12 + 0.72 * u + 0.18 * q * q
	end, function(u, v)
		local q = v * 2 - 1
		return q * (0.44 - 0.1 * u), 3.12 + 0.64 * u ^ 0.9 - 0.22 * q * q, -2.09 + 0.72 * u + 0.18 * q * q
	end)
	-- Quilla, radiador y motor
	Shape.pod({ { -1.5, 1.55, 0.3, 0.3, 0.5, 3 }, { -0.9, 1.25, 0.5, 0.4, 0.5, 3 }, { 0, 1.12, 0.54, 0.34, 0.36, 3 }, { 0.85, 1.15, 0.44, 0.26, 0.22, 3 } }, 0.2, 0.2).draw(s.black, 8, 16)
	s.black:box(CF(0, 1.95, -1.25) * ANG(-0.18, 0, 0), 0.86, 1, 0.16, 0.05, 1)
	engine(s, 1.4, 0, 0.62)
	s.black:box(CF(0, 2.32, 0.55), 0.56, 0.62, 1.3, 0.14, 2)
	coil(s.sus, Vector3.new(0, 2.35, 0.85), Vector3.new(0, 1.55, 0.72), 0.14, 6, 0.032)
	chainDrive(s, "sport")
	seat(s, { { 0.28, 2.76, 0.28, 0.1, 0.12, 2.6 }, { 0.6, 2.76, 0.42, 0.13, 0.14, 2.8 }, { 1.3, 2.82, 0.44, 0.15, 0.14, 2.8 }, { 1.62, 2.92, 0.36, 0.11, 0.12, 2.6 } })
	rack(s, "sport")
	rearLight(s, 2.72, 3.08, 2.02, 3.02)
	return s
end

function BODY.electric(): Set
	local s = set()
	local tank, nose = TANK.electric, NOSE.electric
	running(s, "electric")
	-- Motor en el buje del basculante: disco aleteado
	local hub = CF(0.5, 1.4, 0.45) * ANG(0, 0, -PI / 2)
	s.metal:lathe(hub, { { 0, -0.1 }, { 0.46, -0.1 }, { 0.46, 0.06 }, { 0.4, 0.1 }, { 0.36, 0.04 }, { 0.2, 0.04 }, { 0.18, 0.1 }, { 0, 0.1 } }, 26, 30)
	for i = 0, 11 do
		s.black:box(hub * ANG(0, i / 12 * PI * 2, 0) * CF(0.28, 0.06, 0), 0.13, 0.05, 0.045, 0.015, 1)
	end
	-- Líneas de luz que recorren el costado
	s.glow:sheet(24, 1, function(u, v)
		local z = -1.5 + 2.3 * u
		local y = 2.62 - 0.75 * u ^ 1.6 + 0.055 * v
		return tank.x(z, y), y, z
	end, 0.014)
	s.glow:sheet(10, 1, function(u, v)
		local z = -0.95 + 1 * u
		local y = 1.62 + 0.05 * v - 0.12 * u
		return tank.x(z, y), y, z
	end, 0.014)
	-- Paneles técnicos
	s.black:sheet(12, 6, function(u, v)
		local z = -1 + 1.5 * u + 0.18 * v
		local y = 1.18 + 0.34 * v
		return tank.x(z, y), y, z
	end, 0.01)
	for i = 0, 5 do
		s.metal:sheet(2, 4, function(u, v)
			local z = -0.72 + i * 0.17 + 0.07 * u + 0.14 * v
			local y = 1.24 + 0.22 * v
			return tank.x(z, y), y, z
		end, 0.02)
	end
	s.black:tube({ { 0.36, 3.12, -1.75 }, { 0.6, 3.36, -1.7 }, { 0.78, 3.46, -1.68 } }, 0.028, 6)
	s.black:box(CF(0.95, 3.5, -1.66) * ANG(0, -0.12, 0.06), 0.42, 0.18, 0.07, 0.035, 2)
	s.mirror:box(CF(0.95, 3.5, -1.62) * ANG(0, -0.12, 0.06), 0.36, 0.13, 0.02, 0.008, 1)
	mirror(s)
	tank.draw(s.paint, 22, 32)
	nose.draw(s.paint, 12, 28)
	Shape.pod({ { 0.8, 2.46, 0.34, 0.2, 0.3, 2.8 }, { 1.7, 2.66, 0.36, 0.14, 0.18, 3 }, { 2.6, 2.78, 0.3, 0.09, 0.1, 3 }, { 3.12, 2.84, 0.24, 0.06, 0.06, 2.6 } }, 0.1, 0.16).draw(s.paint, 10, 20)
	-- Faro: una sola barra que abraza el morro, con lente bajo ella
	local function visor(from: number, to: number, y0: number, y1: number, out: number)
		return function(u: number, v: number): (number, number, number)
			local t = from + (to - from) * u
			return (0.43 + out) * sin(t), y0 + (y1 - y0) * v, -2.65 - out + 0.5 * (1 - cos(t))
		end
	end
	s.black:sheet(20, 2, visor(1.25, -1.25, 2.82, 3.06, 0), 0)
	s.head:sheet(20, 1, visor(1.15, -1.15, 2.96, 3.02, 0.02), 0)
	s.head:sheet(8, 1, visor(0.35, -0.35, 2.85, 2.92, 0.02), 0)
	-- Pantalla y visera
	s.glass:panel(6, 10, function(u, v)
		local q = v * 2 - 1
		return q * (0.38 - 0.06 * u), 3.14 + 0.42 * u - 0.14 * q * q, -2.0 + 0.52 * u + 0.16 * q * q
	end, function(u, v)
		local q = v * 2 - 1
		return q * (0.36 - 0.06 * u), 3.12 + 0.42 * u - 0.14 * q * q, -1.97 + 0.52 * u + 0.16 * q * q
	end)
	s.black:box(CF(0, 1.02, -0.2), 0.76, 0.26, 2, 0.1, 2)
	s.black:box(CF(0, 2.5, 0.85), 0.5, 0.42, 0.9, 0.12, 2)
	coil(s.sus, Vector3.new(0, 2.35, 1), Vector3.new(0, 1.55, 0.85), 0.14, 6, 0.032)
	seat(s, { { 0.2, 2.66, 0.26, 0.1, 0.14, 2.6 }, { 0.6, 2.68, 0.4, 0.13, 0.14, 2.8 }, { 1.5, 2.76, 0.42, 0.13, 0.14, 2.8 }, { 1.95, 2.84, 0.3, 0.09, 0.1, 2.6 } })
	rack(s, "electric")
	rearLight(s, 2.7, 3.1, 2.0, 3.04)
	s.glow:box(CF(0, 2.88, 3.14), 0.72, 0.045, 0.05, 0.02, 1)
	return s
end

function BODY.trail(): Set
	local s = set()
	local tank = TANK.trail
	running(s, "trail")
	covers(s, 1.72, 0, 0.42)
	-- Aletines del radiador, afilados hacia delante
	local top = sp({ { 0, 2.86 }, { 0.35, 3.1 }, { 1, 2.96 } })
	local low = sp({ { 0, 2.66 }, { 0.3, 2.1 }, { 0.55, 2.05 }, { 1, 2.62 } })
	local out = sp({ { 0, 0.6 }, { 0.4, 0.62 }, { 1, 0.44 } })
	local function shroud(u: number, v: number): (number, number, number)
		return out(u) + 0.05 * sin(v * PI), low(u) + (top(u) - low(u)) * v, -1.75 + 1.65 * u
	end
	s.paint:panel(14, 6, shroud, function(u, v)
		local x, y, z = shroud(u, v)
		return x - 0.045, y, z
	end)
	s.black:sheet(8, 2, function(u, v)
		return shroud(0.16 + 0.5 * u, 0.3 + 0.12 * v + 0.22 * u)
	end, 0.01, true)
	s.black:box(CF(0.34, 2.45, -1.15) * ANG(-0.2, 0, 0), 0.3, 0.75, 0.12, 0.03, 1)
	s.paint:panel(12, 6, sidePlate, function(u, v)
		local x, y, z = sidePlate(u, v)
		return x - 0.045, y, z
	end)
	-- Bastidor de tubo
	s.steel:tube({ { 0.12, 3.05, -1.15 }, { 0.26, 2.4, -0.9 }, { 0.36, 1.3, -0.72 }, { 0.36, 1.08, -0.4 }, { 0.36, 1.08, 0.3 }, { 0.36, 1.5, 0.6 }, { 0.32, 2.5, 0.55 }, { 0.26, 2.85, 0.4 } }, 0.06, 7)
	s.steel:tube({ { 0.34, 1.9, 0.6 }, { 0.32, 2.6, 1.5 }, { 0.28, 2.95, 2.2 } }, 0.045, 6)
	mirror(s)
	tank.draw(s.paint, 12, 26)
	cap(s, 3.38, -0.55)
	-- Guardabarros trasero en punta
	s.paint:panel(12, 8, function(u, v)
		local q = v * 2 - 1
		return q * (0.4 - 0.12 * u), 3.02 + 0.28 * u - 0.12 * q * q, 1.4 + 1.95 * u
	end, function(u, v)
		local q = v * 2 - 1
		return q * (0.38 - 0.12 * u), 2.97 + 0.28 * u - 0.12 * q * q, 1.4 + 1.92 * u
	end)
	engine(s, 1.72, -0.12, 0.52)
	-- Cubrecárter
	s.steel:panel(8, 6, function(u, v)
		local q = v * 2 - 1
		return q * 0.46, 1.62 - 0.72 * math.min(1, u * 2.2) ^ 0.7 + 0.12 * q * q, -0.95 + 1.5 * u
	end, function(u, v)
		local q = v * 2 - 1
		return q * 0.44, 1.67 - 0.72 * math.min(1, u * 2.2) ^ 0.7 + 0.12 * q * q, -0.9 + 1.42 * u
	end)
	s.black:box(CF(0, 2.5, 0.95), 0.44, 0.7, 0.9, 0.1, 2)
	coil(s.sus, Vector3.new(0, 2.6, 0.75), Vector3.new(0, 1.65, 0.62), 0.15, 7, 0.034)
	chainDrive(s, "trail")
	seat(s, { { -0.25, 3.14, 0.24, 0.12, 0.14, 2.6 }, { 0.3, 3.17, 0.34, 0.15, 0.16, 2.8 }, { 1.3, 3.18, 0.37, 0.16, 0.16, 2.8 }, { 2.05, 3.2, 0.28, 0.11, 0.12, 2.6 } })
	rack(s, "trail")
	rearLight(s, 3.02, 3.16, 2.32, 3.1)
	return s
end

function BODY.cruiser(): Set
	local s = set()
	local tank = TANK.cruiser
	running(s, "cruiser")
	-- Tirantes del guardabarros
	rod(s.steel, Vector3.new(0.84, 1.95, 1.35), Vector3.new(0.84, 2.3, 2.7), 0.06, 8)
	s.steel:tube({ { 0.16, 2.6, -1.3 }, { 0.34, 1.8, -1.05 }, { 0.38, 0.85, -0.78 }, { 0.38, 0.75, -0.4 }, { 0.38, 0.75, 0.75 }, { 0.38, 1.4, 1.05 }, { 0.3, 2.15, 1.0 } }, 0.075, 8)
	-- Bielas de las válvulas
	mirror(s)
	tank.draw(s.paint, 18, 32)
	cap(s, 3.08, -0.85)
	-- Consola cromada con velocímetro
	s.steel:box(CF(0, 3.02, -0.35) * ANG(-0.2, 0, 0), 0.26, 0.08, 1, 0.035, 2)
	s.black:lathe(CF(0, 3.1, -0.45) * ANG(-0.2, 0, 0), { { 0, 0 }, { 0.14, 0 }, { 0.14, 0.05 }, { 0, 0.05 } }, 16, 35)
	fender(s.paint, 1.18, 2.2, 1.42, 0.8, -0.75, 1.55, 0.2, 22, 0.12)
	s.black:box(CF(0, 1.85, 1.15), 0.6, 0.62, 0.62, 0.12, 2)
	-- Bicilíndrico en V
	s.metal:box(CF(0, 1.08, -0.05), 0.74, 0.66, 1.5, 0.22, 3)
	for _, q in { -1, 1 } do
		fins(s.metal, s.steel, CF(0, 1.78, -0.1 + q * 0.42) * ANG(q * 0.42, 0, 0), 0.72, 0.68, 0.72, 8)
		local a, b = Vector3.new(0.4, 1.15, -0.05 + q * 0.12), Vector3.new(0.36, 2.15, -0.1 + q * 0.62)
		rod(s.steel, a, b, 0.045, 8)
	end
	-- Filtro de aire en lágrima (derecha) y tapa de la primaria (izquierda)
	s.steel:lathe(CF(0.46, 1.95, -0.1) * ANG(0, 0, -PI / 2), { { 0, -0.12 }, { 0.3, -0.12 }, { 0.32, 0 }, { 0.26, 0.1 }, { 0.1, 0.14 }, { 0, 0.14 } }, 22, 40)
	local oval = {}
	for i = 0, 25 do
		local a = i / 26 * PI * 2
		table.insert(oval, { cos(a) * 0.36 + math.sign(cos(a)) * 0.42, sin(a) * 0.34 })
	end
	s.steel:plate(CF(-0.46, 1.1, 0.1) * ANG(0, PI / 2, 0), oval, 0.2, 0.06)
	chainDrive(s, "cruiser")
	seat(s, { { 0.12, 2.36, 0.26, 0.12, 0.14, 2.4 }, { 0.6, 2.34, 0.54, 0.14, 0.18, 2.7 }, { 1.25, 2.44, 0.56, 0.16, 0.2, 2.7 }, { 1.62, 2.66, 0.44, 0.14, 0.14, 2.5 } })
	rack(s, "cruiser")
	rearLight(s, 2.1, 3.42, 1.62, 3.55)
	return s
end

------------------------------------------------------------------ horquilla
local FORK: { [string]: () -> Set } = {}
local function legs(s: Set, kind: string, upper: number, lower: number)
	local k = (Bikes.SHAPES :: any)[kind]
	local x = math.max(k.tire / 2 * 1.2 + 0.17, 0.42)
	local a, b = Vector3.new(x, k.barY - 0.2, k.barZ - 0.02), Vector3.new(x, k.r, k.front)
	rod(s.steel, a, a:Lerp(b, 0.62), upper, 12)
	rod(s.sus, a:Lerp(b, 0.48), b, lower, 12)
	rod(s.black, a:Lerp(b, 0.46), a:Lerp(b, 0.5), lower + 0.025, 12)
	s.black:cylinder(CF(x, k.r, k.front) * ANG(0, 0, PI / 2), 0.09, lower * 2.6, 10, 0.02)
	return a, b, x
end
local function clamps(s: Set, a: Vector3, b: Vector3, x: number)
	local dir = CFrame.lookAt(a, b) * ANG(PI / 2, 0, 0)
	local turn = dir - dir.Position
	for _, t in { 0.04, 0.2 } do
		local p = a:Lerp(b, t)
		s.black:box(CF(0, p.Y, p.Z) * turn, x * 2 + 0.24, 0.12, 0.34, 0.05, 2)
	end
end
local function caliper(s: Set, kind: string, x: number)
	local k = (Bikes.SHAPES :: any)[kind]
	s.brake:box(CF(x - 0.06, k.r + 0.36 * k.r, k.front + 0.34) * ANG(-0.5, 0, 0), 0.17, 0.42, 0.22, 0.05, 2)
	s.black:tube({ { x + 0.02, k.r + 0.5, k.front + 0.34 }, { x + 0.08, k.r + 1.1, k.front + 0.5 }, { x - 0.1, k.barY - 0.4, k.barZ + 0.02 } }, 0.022, 5)
end

function FORK.scooter(): Set
	local s = set()
	local k = Bikes.SHAPES.scooter
	-- Brazo oscilante a un lado y guardabarros envolvente
	s.steel:tube({ { 0.42, 2.0, -1.95 }, { 0.44, 1.5, -2.05 }, { 0.44, 1.15, -2.2 }, { 0.42, k.r, k.front } }, 0.09, 8)
	coil(s.sus, Vector3.new(0.5, 2.0, -2.12), Vector3.new(0.5, 1.12, -2.36), 0.1, 6, 0.026)
	s.brake:box(CF(0.36, 1.3, -2.02), 0.15, 0.36, 0.2, 0.05, 2)
	mirror(s)
	fender(s.paint, k.r, k.front, k.r + 0.2, 0.52, -1.15, 1.5, 0.3, 20, 0.35)
	s.steel:tube({ { 0, k.r + 1.22, k.front - 0.3 }, { 0, k.r + 1.24, k.front }, { 0, k.r + 1.16, k.front + 0.36 } }, 0.035, 6)
	rod(s.steel, Vector3.new(0, 3.9, -1.4), Vector3.new(0, 2, -1.98), 0.11, 12)
	-- Cabeza: carcasa del faro
	Shape.pod({ { -1.98, 3.7, 0.36, 0.34, 0.34, 2 }, { -1.7, 3.76, 0.44, 0.36, 0.4, 2.2 }, { -1.3, 3.84, 0.44, 0.28, 0.36, 2.4 }, { -1, 3.86, 0.34, 0.18, 0.22, 2.4 } }, 0, 0.16).draw(s.paint, 8, 24)
	s.steel:torus(CF(0, 3.7, -1.98) * ANG(PI / 2, 0, 0), 0.35, 0.035, 26, 8)
	s.head:lathe(CF(0, 3.7, -1.97) * ANG(-PI / 2, 0, 0), { { 0, 0 }, { 0.33, 0 }, { 0.31, 0.06 }, { 0.2, 0.11 }, { 0, 0.13 } }, 24, 60)
	s.black:lathe(CF(0, 4.06, -1.2) * ANG(0.35, 0, 0), { { 0, 0 }, { 0.2, 0 }, { 0.2, 0.07 }, { 0, 0.07 } }, 18, 35)
	return s
end

function FORK.sport(): Set
	local s = set()
	local a, b, x = legs(s, "sport", 0.085, 0.115)
	caliper(s, "sport", x)
	mirror(s)
	clamps(s, a, b, x)
	local k = Bikes.SHAPES.sport
	fender(s.paint, k.r, k.front, k.r + 0.13, k.tire / 2 + 0.12, -0.5, 1.15, 0.16, 16, 0.3)
	return s
end

function FORK.electric(): Set
	local s = set()
	local a, b, x = legs(s, "electric", 0.085, 0.12)
	caliper(s, "electric", x)
	-- Carenas de horquilla
	s.paint:box(CF(x + 0.06, 1.75, -2.28) * ANG(0.42, 0, 0), 0.12, 1.1, 0.34, 0.05, 2)
	mirror(s)
	clamps(s, a, b, x)
	local k = Bikes.SHAPES.electric
	fender(s.black, k.r, k.front, k.r + 0.13, k.tire / 2 + 0.12, -0.35, 0.95, 0.16, 14, 0.3)
	return s
end

function FORK.trail(): Set
	local s = set()
	local a, b, x = legs(s, "trail", 0.09, 0.12)
	caliper(s, "trail", x)
	-- Fuelles de goma
	for i = 0, 6 do
		local p = a:Lerp(b, 0.36 + i * 0.022)
		s.black:torus(CF(p.X, p.Y, p.Z) * ANG(0.42, 0, 0), 0.1, 0.035, 12, 6)
	end
	mirror(s)
	clamps(s, a, b, x)
	-- Guardabarros alto en pico
	local function beak(u: number, v: number, inset: number): (number, number, number)
		local q = v * 2 - 1
		local w = 0.42 - 0.24 * abs(u * 2 - 1) ^ 2.4
		return q * w, 2.95 + 0.3 * sin(u * 2.3) - 0.14 * q * q - inset, -3.7 + 2.05 * u
	end
	s.paint:panel(16, 8, function(u, v)
		return beak(u, v, 0)
	end, function(u, v)
		return beak(u, v, 0.05)
	end)
	-- Máscara del faro
	local outline = { { -0.4, 3.62 }, { -0.44, 4.12 }, { -0.28, 4.42 }, { 0.28, 4.42 }, { 0.44, 4.12 }, { 0.4, 3.62 }, { 0.24, 3.4 }, { -0.24, 3.4 } }
	s.paint:plate(CF(0, 0, -1.86) * ANG(0, 0, 0), outline, 0.16, 0.05)
	s.black:box(CF(0, 3.95, -1.68), 0.62, 0.6, 0.3, 0.1, 2)
	s.black:lathe(CF(0, 4.02, -1.95) * ANG(-PI / 2, 0, 0), { { 0, 0 }, { 0.31, 0 }, { 0.33, 0.06 }, { 0.28, 0.08 }, { 0.27, 0.04 }, { 0, 0.04 } }, 22, 35)
	s.head:lathe(CF(0, 4.02, -1.96) * ANG(-PI / 2, 0, 0), { { 0, 0 }, { 0.27, 0.02 }, { 0.2, 0.07 }, { 0, 0.1 } }, 20, 60)
	return s
end

function FORK.cruiser(): Set
	local s = set()
	local k = Bikes.SHAPES.cruiser
	local a, b, x = legs(s, "cruiser", 0.1, 0.14)
	caliper(s, "cruiser", x)
	mirror(s)
	clamps(s, a, b, x)
	fender(s.paint, k.r, k.front, k.r + 0.15, k.tire / 2 + 0.13, -0.7, 1.35, 0.18, 20, 0.2)
	-- Faro de bala cromado
	s.steel:lathe(CF(0, 3.6, -1.32) * ANG(-PI / 2, 0, 0), { { 0, -0.34 }, { 0.14, -0.31 }, { 0.27, -0.18 }, { 0.35, 0.02 }, { 0.38, 0.24 }, { 0.38, 0.3 }, { 0.33, 0.3 }, { 0.33, 0.2 }, { 0, 0.2 } }, 26, 50)
	s.head:lathe(CF(0, 3.6, -1.58) * ANG(-PI / 2, 0, 0), { { 0, -0.05 }, { 0.32, -0.02 }, { 0.28, 0.05 }, { 0.16, 0.09 }, { 0, 0.1 } }, 24, 60)
	return s
end

------------------------------------------------------------------ manillar
local function handlebar(kind: string, rise: number, width: number): Set
	local s = set()
	local k = (Bikes.SHAPES :: any)[kind]
	local y, z = k.barY + rise, k.barZ
	local x1 = 1.2 * width
	-- Tubo continuo desde la tija hasta el puño
	local path: { Point } = {}
	local y0 = k.barY - 0.16
	local curve = sp({ { 0, y0 }, { 0.12 * width, y0 }, { 0.42 * width, y - 0.02 }, { 0.75 * width, y }, { x1 + 0.3, y - 0.02 } })
	local back = sp({ { 0, z }, { 0.6 * width, z - 0.02 }, { x1 + 0.3, z + 0.12 } })
	for i = 0, 18 do
		local x = (x1 + 0.3) * i / 18
		table.insert(path, { x, curve(x), back(x) })
	end
	s.steel:tube(path, 0.062, 8)
	-- Puño estriado, contrapeso, maneta, piña y espejo
	local g = CF(x1, y - 0.02, z + 0.1) * ANG(0, 0, -PI / 2)
	local prof: { Point } = { { 0, -0.32 }, { 0.17, -0.32 }, { 0.17, -0.27 } }
	for i = 0, 8 do
		table.insert(prof, { 0.128, -0.25 + i * 0.058 })
		table.insert(prof, { 0.142, -0.221 + i * 0.058 })
	end
	table.insert(prof, { 0.13, 0.29 })
	table.insert(prof, { 0, 0.29 })
	s.grip:lathe(g, prof, 14, 35)
	s.steel:cylinder(CF(x1 + 0.34, y - 0.02, z + 0.12) * ANG(0, 0, PI / 2), 0.115, 0.09, 12, 0.03)
	s.black:box(CF(x1 - 0.42, y, z + 0.04), 0.22, 0.24, 0.25, 0.06, 2)
	s.steel:tube({ { x1 - 0.4, y - 0.04, z - 0.1 }, { x1 - 0.18, y - 0.05, z - 0.2 }, { x1 + 0.2, y - 0.07, z - 0.18 }, { x1 + 0.32, y - 0.07, z - 0.14 } }, 0.032, 6, 1.6, { 0, 0, 1 })
	if kind ~= "sport" and kind ~= "electric" then
		local mx = 0.98 * width
		s.black:tube({ { x1 - 0.42, y + 0.06, z + 0.02 }, { mx - 0.06, y + 0.24, z - 0.08 }, { mx, y + 0.42, z - 0.12 } }, 0.028, 6)
		local face = CF(mx, y + 0.56, z - 0.12) * ANG(0, -0.12, 0)
		local rx, ry = if kind == "cruiser" then 0.26 else 0.21, if kind == "cruiser" then 0.15 else 0.2
		s.black:ellipsoid(face, rx, ry, 0.08, 16)
		s.mirror:ellipsoid(face * CF(0, 0, 0.06), rx * 0.86, ry * 0.86, 0.03, 16)
	end
	if kind == "trail" then
		-- Cubremanos
		s.paint:panel(12, 5, function(u, v)
			local a = u * PI
			return x1 - 0.5 + 0.92 * u, y - 0.06 + (v - 0.42) * (0.34 + 0.1 * sin(a)), z - 0.12 - 0.36 * sin(a) ^ 0.6
		end, function(u, v)
			local a = u * PI
			return x1 - 0.48 + 0.88 * u, y - 0.06 + (v - 0.42) * (0.34 + 0.1 * sin(a)), z - 0.07 - 0.36 * sin(a) ^ 0.6
		end)
	end
	mirror(s)
	s.black:box(CF(0, y0, z), 0.34, 0.2, 0.26, 0.05, 2)
	return s
end

------------------------------------------------------------------ rueda: eje en X, tamaño real
local function wheel(r: number, w: number, spokes: number): Set
	local s = set()
	local a = CFrame.Angles(0, 0, -PI / 2)
	local h = w / 2
	-- Neumático con hombros redondos y dos canales de agua
	local tire: { Point } = { { r * 0.68, -h * 0.72 } }
	table.insert(tire, { r * 0.78, -h * 0.98 })
	table.insert(tire, { r * 0.86, -h })
	for i = 0, 10 do
		local t = -1 + i / 5
		table.insert(tire, { r - 0.16 * r * abs(t) ^ 2.6, t * h * 0.94 })
		if i == 3 or i == 6 then
			local m = t + 0.1
			local y = r - 0.16 * r * abs(m) ^ 2.6
			table.insert(tire, { y - 0.035, (m - 0.045) * h * 0.94 })
			table.insert(tire, { y - 0.035, (m + 0.045) * h * 0.94 })
		end
	end
	table.insert(tire, { r * 0.86, h })
	table.insert(tire, { r * 0.78, h * 0.98 })
	table.insert(tire, { r * 0.68, h * 0.72 })
	table.insert(tire, { r * 0.68, -h * 0.72 })
	s.tire:lathe(a, tire, 40, 38)
	-- Tacos laterales
	for i = 0, 27 do
		for _, sx in { -1, 1 } do
			s.tire:box(ANG(i / 28 * PI * 2 + (if sx > 0 then PI / 28 else 0), 0, 0) * CF(sx * h * 0.8, r * 0.925, 0) * ANG(0.35 * sx, 0, sx * -0.75), 0.13 * w / 0.6, 0.03, 0.09, 0.01, 1)
		end
	end
	-- Aro con garganta
	local wall = h * 0.74
	s.rim:lathe(a, { { r * 0.7, -wall }, { r * 0.655, -wall }, { r * 0.63, -wall * 0.7 }, { r * 0.6, -wall * 0.3 }, { r * 0.6, wall * 0.3 }, { r * 0.63, wall * 0.7 }, { r * 0.655, wall }, { r * 0.7, wall }, { r * 0.7, -wall } }, 40, 38)
	local hub = r * 0.15
	s.rim:lathe(a, { { 0, -h * 0.92 }, { hub * 0.7, -h * 0.92 }, { hub, -h * 0.78 }, { hub * 0.86, 0 }, { hub, h * 0.78 }, { hub * 0.7, h * 0.92 }, { 0, h * 0.92 } }, 18, 38)
	if spokes >= 9 then
		for i = 0, 17 do
			local t = i / 18 * PI * 2
			for _, sx in { -1, 1 } do
				local t2 = t + sx * 0.32 * (if i % 2 == 0 then 1 else -1)
				rod(s.rim, Vector3.new(sx * h * 0.72, cos(t) * hub, sin(t) * hub), Vector3.new(sx * h * 0.12, cos(t2) * r * 0.615, sin(t2) * r * 0.615), 0.016, 4)
			end
		end
	else
		for i = 0, spokes - 1 do
			local turn = ANG(i / spokes * PI * 2, 0, 0)
			local split = if spokes == 3 then 0.3 else 0.17
			for _, q in { -1, 1 } do
				local pts = {}
				for j = 0, 5 do
					local t = j / 5
					local v = turn * Vector3.new(0, hub * 0.7 + (r * 0.62 - hub * 0.7) * t, q * r * split * (0.18 + 0.82 * t ^ 1.3))
					table.insert(pts, { v.X, v.Y, v.Z })
				end
				s.rim:tube(pts, function(t)
					return (0.075 - 0.02 * t) * (if spokes == 3 then 1.35 else 1)
				end, 6, h * 6.2, { 1, 0, 0 })
			end
		end
	end
	-- Discos de freno ventilados a ambos lados
	for _, sx in { -1, 1 } do
		local x = sx * (h * 0.8 + 0.03)
		local d = CF(x, 0, 0) * a
		s.disc:lathe(d, { { r * 0.33, -0.018 }, { r * 0.5, -0.018 }, { r * 0.5, 0.018 }, { r * 0.33, 0.018 }, { r * 0.33, -0.018 } }, 30, 30)
		for i = 0, 5 do
			s.disc:box(CF(x, 0, 0) * ANG(i / 6 * PI * 2, 0, 0) * CF(0, r * 0.25, 0), 0.03, r * 0.2, 0.06, 0.01, 1)
		end
		for i = 0, 17 do
			s.tire:cylinder(CF(x + sx * 0.012, 0, 0) * ANG(i / 18 * PI * 2, 0, 0) * CF(0, r * (0.38 + 0.035 * (i % 3)), 0) * ANG(0, 0, PI / 2), 0.022, 0.02, 5)
		end
		s.neon:torus(CF(sx * h * 0.76, 0, 0) * a, r * 0.685, 0.03, 36, 6)
	end
	return s
end

------------------------------------------------------------------ escape
local function pipe(kind: string, left: boolean): Set
	local s = set()
	local k = (Bikes.SHAPES :: any)[kind]
	local rear = k.rear
	local x = if kind == "cruiser" then 0.98 else 0.74
	-- El silenciador acaba donde BikeFactory pone la salida de la llama
	local a, b = Vector3.new(x, 1.12, rear - 1.15), Vector3.new(x, 1.46, rear + 0.98)
	local len = (b - a).Magnitude
	local axis = CFrame.lookAt((a + b) / 2, b) * ANG(-PI / 2, 0, 0)
	local h = len / 2
	local R = if kind == "cruiser" then 0.2 else 0.24
	s.can:lathe(axis, { { 0, -h }, { 0.1, -h }, { 0.14, -h + 0.06 }, { R, -h + 0.42 }, { R, h - 0.16 }, { R - 0.05, h - 0.06 }, { R - 0.08, h - 0.05 }, { 0, h - 0.05 } }, 20, 28)
	for _, t in { -h + 0.44, h - 0.2 } do
		s.black:torus(axis * CF(0, t, 0), R, 0.022, 20, 6)
	end
	s.black:lathe(axis, { { 0, h - 0.12 }, { 0.15, h - 0.12 }, { 0.15, h }, { 0.115, h }, { 0.115, h - 0.1 }, { 0, h - 0.1 } }, 16, 30)
	-- Colector
	local path: { Point }
	if kind == "scooter" then
		path = { { 0.2, 1.05, 0.5 }, { 0.45, 0.85, 0.55 }, { x, 0.95, 0.65 }, { x, 1.12, rear - 1.1 } }
	elseif kind == "cruiser" then
		path = { { 0.36, 1.95, -0.62 }, { 0.72, 1.8, -0.72 }, { 0.94, 1.35, -0.6 }, { x, 1.05, -0.15 }, { x, 1.02, 0.4 }, { x, 1.12, rear - 1.1 } }
	elseif kind == "trail" then
		path = { { 0.12, 2, -0.72 }, { 0.3, 1.75, -1.0 }, { 0.5, 1.3, -0.85 }, { 0.62, 1.05, -0.3 }, { 0.7, 1.02, 0.4 }, { x, 1.12, rear - 1.1 } }
	else
		path = { { 0.2, 1.7, -0.75 }, { 0.3, 1.2, -0.95 }, { 0.42, 0.8, -0.6 }, { 0.6, 0.76, 0.1 }, { x, 0.92, 0.65 }, { x, 1.12, rear - 1.1 } }
	end
	-- Suaviza la curva pasando por los puntos
	local fx, fy, fz = {}, {}, {}
	for i, p in path do
		fx[i], fy[i], fz[i] = { i, p[1] }, { i, p[2] }, { i, p[3] }
	end
	local X, Y, Z = sp(fx), sp(fy), sp(fz)
	local pts = {}
	for i = 0, 22 do
		local t = 1 + (#path - 1) * i / 22
		table.insert(pts, { X(t), Y(t), Z(t) })
	end
	s.steel:tube(pts, 0.095, 10)
	if left then
		for _, shape in s :: any do
			shape:reflect()
		end
	end
	return s
end

------------------------------------------------------------------ baúl
local BOX: { [string]: () -> Set } = {}
-- Origen: centro de la base. Mide 2 × 1.75 × 1.9, como el provisional
function BOX.case(): Set
	local s = set()
	s.case:box(CF(0, 0.74, 0), 2, 1.4, 1.9, 0.16, 4)
	s.trim:box(CF(0, 1.52, 0), 2.06, 0.32, 1.96, 0.15, 4)
	s.black:box(CF(0, 1.4, 0), 2.03, 0.06, 1.93, 0.02, 1)
	s.black:box(CF(0, 0.05, 0), 1.7, 0.12, 1.6, 0.04, 1)
	-- Cantoneras, cierres, bisagras y asa
	for _, sx in { -1, 1 } do
		for _, sz in { -1, 1 } do
			s.black:box(CF(sx * 0.9, 0.12, sz * 0.85), 0.26, 0.24, 0.26, 0.09, 2)
		end
		s.steel:box(CF(sx * 0.55, 1.36, 0.975), 0.2, 0.32, 0.06, 0.025, 2)
		s.black:box(CF(sx * 0.55, 1.4, -0.96), 0.3, 0.16, 0.06, 0.03, 2)
	end
	s.black:tube({ { -0.4, 1.66, 0 }, { -0.34, 1.76, 0 }, { 0.34, 1.76, 0 }, { 0.4, 1.66, 0 } }, 0.045, 8)
	-- Banda reflectante
	s.trim:box(CF(0, 0.2, 0), 2.015, 0.07, 1.915, 0.02, 1)
	return s
end

function BOX.slice(): Set
	local s = set()
	-- Porción: punta atrás-abajo y borde de corteza delante
	local function top(u: number, v: number): (number, number, number)
		local q = v * 2 - 1
		local w = 0.06 + 0.94 * u
		local bump = 0.03 * sin(u * 17 + q * 5) * cos(q * 9 - u * 4)
		return q * w, 0.2 + 1.55 * u + bump, 1 - 1.9 * u
	end
	s.case:panel(18, 16, top, function(u, v)
		local x, y, z = top(u, v)
		return x, y - 0.16, z + 0.06
	end, 60)
	s.crust:panel(18, 4, function(u, v)
		local x, y, z = top(u, v)
		return x * 1.02, y - 0.13, z + 0.07
	end, function(u, v)
		local x, y, z = top(u, v)
		return x * 1.02, y - 0.32, z + 0.2
	end)
	local pts = {}
	for i = 0, 20 do
		local q = i / 10 - 1
		table.insert(pts, { q * 1.06, 1.74 + 0.04 * sin(i * 2.1), -0.93 - 0.05 * cos(q * 2) })
	end
	s.crust:tube(pts, function(t)
		return 0.25 + 0.03 * sin(t * 31) - 0.1 * abs(t * 2 - 1) ^ 6
	end, 12)
	for _, o in { { 0.72, 0.28 }, { 0.78, 0.7 }, { 0.5, 0.42 }, { 0.42, 0.74 }, { 0.24, 0.5 } } do
		local x, y, z = top(o[1], o[2])
		s.trim:lathe(CF(x, y, z) * ANG(math.atan2(1.55, 1.9), 0, 0), { { 0, -0.05 }, { 0.2, -0.05 }, { 0.215, 0.02 }, { 0.17, 0.045 }, { 0, 0.025 } }, 16, 45)
	end
	return s
end

------------------------------------------------------------------ vinilos: láminas que siguen la carrocería
local VINYL: { [string]: (Set, (number, number) -> (number, number, number)) -> () } = {}
function VINYL.racing(s, at)
	for i = 0, 1 do
		s.a:sheet(20, 2, function(u, v)
			return at(u, 0.42 + i * 0.26 + 0.15 * v)
		end, 0.012)
	end
end
function VINYL.tricolor(s, at)
	for i, slot in { "a", "b", "c" } do
		s[slot]:sheet(20, 2, function(u, v)
			return at(u, 0.86 - i * 0.2 + 0.2 * v)
		end, 0.012)
	end
end
function VINYL.checker(s, at)
	for i = 0, 11 do
		for j = 0, 2 do
			s[if (i + j) % 2 == 0 then "a" else "b"]:sheet(2, 2, function(u, v)
				return at((i + u) / 12, 0.24 + (j + v) * 0.17)
			end, 0.012)
		end
	end
end
function VINYL.flames(s, at)
	-- Lenguas que nacen delante y se afilan hacia atrás
	for i, f in { { 0.5, 0.5, 1 }, { 0.82, 0.24, 0.72 }, { 0.18, 0.24, 0.8 }, { 0.66, 0.2, 0.9 }, { 0.34, 0.2, 0.62 } } do
		for k, slot in { "a", "b" } do
			s[slot]:sheet(18, 3, function(u, v)
				local t = u * (if k == 1 then 1 else 0.72)
				local half = f[2] / 2 * (if k == 1 then 1 else 0.5) * (1 - t) ^ 0.8
				local mid = f[1] + 0.09 * sin(t * 7 + i) * t
				return at(t * f[3], math.clamp(mid + half * (v * 2 - 1), 0, 1))
			end, 0.01 + k * 0.006 + i * 0.001)
		end
	end
end

------------------------------------------------------------------ catálogo: nombre del conjunto → constructor
Bikes.body = BODY
Bikes.fork = FORK
Bikes.case = BOX
-- Conjuntos con medidas en el nombre: bar_sport_0.7_1.06, wheel_1.18_0.7_5, pipe_sport_L, vinyl_sport_flames
function Bikes.bar(item: string): Set
	local p = string.split(item, "_")
	return handlebar(p[1], tonumber(p[2]) :: number, tonumber(p[3]) :: number)
end
function Bikes.wheel(item: string): Set
	local p = string.split(item, "_")
	return wheel(tonumber(p[1]) :: number, tonumber(p[2]) :: number, tonumber(p[3]) :: number)
end
function Bikes.pipe(item: string): Set
	local p = string.split(item, "_")
	return pipe(p[1], p[2] == "L")
end
function Bikes.vinyl(item: string): Set
	local p = string.split(item, "_")
	local s = set()
	VINYL[p[2]](s, (DECAL :: any)[p[1]])
	mirror(s)
	return s
end

return Bikes
