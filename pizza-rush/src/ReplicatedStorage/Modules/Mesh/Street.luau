--!nonstrict
--!native
--!optimize 2
-- Mobiliario urbano: farolas, semáforos, bancos, papeleras, terrazas, conos… Origen en el suelo.
local Shape = require(script.Parent.Shape)

local Street = {}
type Shape = Shape.Shape
type Set = { [string]: Shape }
local CF = CFrame.new
local ANG = CFrame.Angles
local PI = math.pi
local sin, cos, abs, max, min = math.sin, math.cos, math.abs, math.max, math.min

local function set(): Set
	return setmetatable({}, {
		__index = function(self: any, name: string)
			local s = Shape.new()
			rawset(self, name, s)
			return s
		end,
	}) :: any
end
local function bolts(p: Shape, cf: CFrame, r: number, n: number)
	for i = 0, n - 1 do
		local a = i / n * PI * 2 + PI / 4
		p:cylinder(cf * CF(cos(a) * r, 0, sin(a) * r), 0.07, 0.14, 6)
	end
end

------------------------------------------------------------------ farolas
-- lamp_altura_vuelo_brazos
local function lamp(h: number, reach: number, arms: number): Set
	local s = set()
	if h <= 13 then
		-- Farol clásico de fundición: fuste torneado y linterna
		s.metal:lathe(CF(), { { 0, 0 }, { 0.85, 0 }, { 0.85, 0.3 }, { 0.62, 0.42 }, { 0.56, 1.1 }, { 0.68, 1.22 }, { 0.42, 1.5 }, { 0.28, 1.8 }, { 0.24, 3.4 }, { 0.36, 3.55 }, { 0.24, 3.75 }, { 0.17, h - 1.5 }, { 0.3, h - 1.35 }, { 0.17, h - 1.15 }, { 0.15, h - 0.2 }, { 0, h - 0.2 } }, 16, 32)
		bolts(s.metal, CF(0, 0.34, 0), 0.72, 4)
		for _, dir in if arms > 1 then { -1, 1 } else { -1 } do
			-- Cuello de cisne del que cuelga la linterna
			local pts = {}
			for i = 0, 12 do
				local t = i / 12
				table.insert(pts, { 0, h - 0.6 + 0.75 * sin(t * PI * 0.86), dir * reach * t })
			end
			s.metal:tube(pts, 0.1, 7)
			local at = CF(0, h - 0.62, dir * reach)
			s.metal:lathe(at, { { 0.78, 0.06 }, { 0.8, 0.14 }, { 0.42, 0.52 }, { 0.2, 0.62 }, { 0.12, 0.86 }, { 0, 0.9 } }, 6, 25)
			s.metal:lathe(at, { { 0, -1.02 }, { 0.14, -0.98 }, { 0.42, -0.86 }, { 0.42, -0.78 }, { 0.3, -0.76 } }, 6, 25)
			for k = 0, 5 do
				local a = k / 6 * PI * 2
				s.metal:tube({ { 0.4 * cos(a), h - 1.42, dir * reach + 0.4 * sin(a) }, { 0.74 * cos(a), h - 0.52, dir * reach + 0.74 * sin(a) } }, 0.035, 4)
			end
			s.lens:lathe(at, { { 0, -0.8 }, { 0.36, -0.78 }, { 0.68, 0.08 }, { 0, 0.1 } }, 6, 25)
		end
		return s
	end
	-- Farola de calzada: fuste cónico, puerta de registro, brazo curvo y luminaria LED
	s.metal:lathe(CF(), { { 0, 0 }, { 0.85, 0 }, { 0.85, 0.18 }, { 0.5, 0.24 }, { 0.46, 0.3 }, { 0.42, 1.5 }, { 0.36, 1.62 }, { 0.2, h - 0.5 }, { 0.22, h - 0.4 }, { 0.2, h - 0.1 }, { 0, h } }, 14, 32)
	bolts(s.metal, CF(0, 0.22, 0), 0.68, 4)
	s.dark:box(CF(0, 0.95, -0.42), 0.34, 0.8, 0.06, 0.03, 2)
	for _, dir in if arms > 1 then { -1, 1 } else { -1 } do
		local pts = {}
		for i = 0, 12 do
			local t = i / 12
			table.insert(pts, { 0, h - 1.7 + 1.55 * sin(min(1, t * 1.25) * PI / 2), dir * (reach - 1) * t })
		end
		s.metal:tube(pts, function(t)
			return 0.17 - 0.05 * t
		end, 8)
		s.metal:tube({ { 0, h - 3, dir * 0.18 }, { 0, h - 1.9, dir * reach * 0.12 }, { 0, h - 0.62, dir * reach * 0.32 } }, 0.07, 6)
		-- Carcasa plana con aletas
		local at = CF(0, h - 0.2, dir * reach) * (if dir > 0 then ANG(0, PI, 0) else CF())
		local pod = Shape.pod({ { -1.35, 0, 0.42, 0.12, 0.1, 3 }, { -0.6, 0.02, 0.56, 0.17, 0.12, 3.2 }, { 0.4, 0.04, 0.5, 0.2, 0.12, 3 }, { 1.2, 0.02, 0.2, 0.15, 0.13, 2.4 } }, 0.3, 0.16)
		local head = Shape.new()
		pod.draw(head, 8, 18)
		-- Se copia a su sitio
		for i = 1, #head.px do
			local q = at * Vector3.new(head.px[i], head.py[i], head.pz[i])
			head.px[i], head.py[i], head.pz[i] = q.X, q.Y, q.Z
		end
		if dir > 0 then
			for i = 1, #head.nx do
				head.nx[i], head.nz[i] = -head.nx[i], -head.nz[i]
			end
		end
		s.metal:merge(head)
		for i = 0, 4 do
			s.dark:box(at * CF(0, 0.2, -0.1 + i * 0.17), 0.62, 0.12, 0.05, 0.015, 1)
		end
		s.lens:box(at * CF(0, -0.13, -0.5), 0.84, 0.07, 1.25, 0.03, 2)
	end
	return s
end
function Street.lamp(item: string): Set
	local p = string.split(item, "_")
	return lamp(tonumber(p[1]) :: number, tonumber(p[2]) :: number, tonumber(p[3]) :: number)
end

------------------------------------------------------------------ semáforos
function Street.mast(item: string): Set
	local reach = tonumber(item) :: number
	local s = set()
	s.metal:lathe(CF(), { { 0, 0 }, { 0.95, 0 }, { 0.95, 0.2 }, { 0.55, 0.28 }, { 0.5, 0.4 }, { 0.42, 8 }, { 0.32, 16.8 }, { 0.36, 16.9 }, { 0.2, 17.15 }, { 0, 17.2 } }, 14, 32)
	bolts(s.metal, CF(0, 0.24, 0), 0.76, 4)
	local pts = {}
	for i = 0, 10 do
		local t = i / 10
		table.insert(pts, { -(reach + 1.4) * t, 15.7 + 0.85 * sin(t * PI / 2), 0 })
	end
	s.metal:tube(pts, function(t)
		return 0.26 - 0.13 * t
	end, 9)
	s.metal:lathe(CF(-0.1, 15.7, 0) * ANG(0, 0, PI / 2), { { 0.36, -0.4 }, { 0.42, -0.34 }, { 0.42, 0.34 }, { 0.36, 0.4 } }, 12, 35)
	-- Caja de control, pulsador de peatones y cuelgue de la cabeza
	s.dark:box(CF(0.42, 4.6, 0), 0.5, 1.5, 0.8, 0.08, 2)
	s.yellow:box(CF(0, 3.9, 0.5), 0.42, 0.7, 0.22, 0.06, 2)
	s.metal:cylinder(CF(0, 3.85, 0.62) * ANG(PI / 2, 0, 0), 0.12, 0.08, 12, 0.02)
	s.metal:tube({ { -reach, 16.5, 0 }, { -reach, 16.9, 0 } }, 0.12, 8)
	return s
end
Street.signal = {}
-- Cabeza: origen en la base de la caja; focos hacia +Z
function Street.signal.head(): Set
	local s = set()
	s.dark:box(CF(0, 2.3, -0.02), 1.62, 4.6, 0.95, 0.16, 3)
	-- Pantalla de contraste con ribete claro
	s.dark:box(CF(0, 2.3, -0.3), 2.5, 5.5, 0.08, 0.035, 1)
	for _, sx in { -1, 1 } do
		s.white:box(CF(sx * 1.17, 2.3, -0.25), 0.1, 5.4, 0.03, 0.01, 1)
	end
	for _, y in { -0.37, 4.97 } do
		s.white:box(CF(0, y, -0.25), 2.44, 0.1, 0.03, 0.01, 1)
	end
	for i = 0, 2 do
		local y = 4.25 - 0.55 + 0.05 - i * 1.45
		s.dark:lathe(CF(0, y, 0.45) * ANG(PI / 2, 0, 0), { { 0.56, 0 }, { 0.66, 0 }, { 0.66, 0.12 }, { 0.6, 0.14 }, { 0.56, 0.1 } }, 22, 35)
		-- Visera: medio tubo más largo por arriba
		s.dark:panel(16, 3, function(u, v)
			local a = -0.5 + (PI + 1) * u
			local len = 0.35 + 0.65 * max(0, sin(a))
			return 0.64 * cos(a), y + 0.64 * sin(a), 0.5 + len * v
		end, function(u, v)
			local a = -0.5 + (PI + 1) * u
			local len = 0.35 + 0.65 * max(0, sin(a))
			return 0.6 * cos(a), y + 0.6 * sin(a), 0.5 + len * v
		end)
	end
	return s
end
-- Lente abombada: eje Y hacia fuera, radio 0,55
function Street.signal.lens(): Set
	local s = set()
	s.lens:lathe(CF(), { { 0, -0.08 }, { 0.56, -0.08 }, { 0.55, 0.02 }, { 0.42, 0.1 }, { 0.2, 0.15 }, { 0, 0.16 } }, 22, 60)
	return s
end

------------------------------------------------------------------ mobiliario
Street.street = {}
function Street.street.bench(): Set
	local s = set()
	-- Lamas curvas en asiento y respaldo
	for i = 0, 4 do
		s.wood:box(CF(0, 1.52 + 0.03 * abs(i - 2), -0.72 + i * 0.34), 5.9, 0.13, 0.29, 0.045, 2)
	end
	for i = 0, 3 do
		local a = 0.18 + i * 0.05
		s.wood:box(CF(0, 1.98 + i * 0.37, 0.86 + i * 0.1) * ANG(a, 0, 0), 5.9, 0.29, 0.12, 0.045, 2)
	end
	for _, x in { -2.45, 0, 2.45 } do
		s.metal:tube({ { x, 0.05, -0.85 }, { x, 0.75, -0.62 }, { x, 1.4, -0.75 }, { x, 1.43, 0.3 }, { x, 1.45, 0.78 }, { x, 2.2, 0.98 }, { x, 3.3, 1.28 } }, 0.085, 6, 0.6, { 1, 0, 0 })
		s.metal:tube({ { x, 0.05, 0.95 }, { x, 0.8, 0.6 }, { x, 1.42, 0.7 } }, 0.085, 6, 0.6, { 1, 0, 0 })
		if x ~= 0 then
			-- Reposabrazos de fundición
			s.metal:tube({ { x, 1.45, -0.74 }, { x, 2.05, -0.86 }, { x, 2.28, -0.6 }, { x, 2.26, 0.3 }, { x, 2.35, 1.0 } }, 0.09, 6, 1.4, { 1, 0, 0 })
		end
		for _, z in { -0.85, 0.95 } do
			s.metal:box(CF(x, 0.06, z), 0.3, 0.12, 0.42, 0.03, 1)
		end
	end
	return s
end
function Street.street.bin(): Set
	local s = set()
	s.metal:lathe(CF(), { { 0, 0 }, { 0.72, 0 }, { 0.72, 0.16 }, { 0.6, 0.2 }, { 0.62, 0.3 }, { 0.8, 0.34 }, { 0.8, 0.44 }, { 0.72, 0.48 }, { 0.8, 2.4 }, { 0.9, 2.46 }, { 0.9, 2.62 }, { 0.78, 2.66 } }, 20, 32)
	for i = 0, 21 do
		s.metal:box(ANG(0, i / 22 * PI * 2, 0) * CF(0, 1.44, 0.81) * ANG(0.04, 0, 0), 0.13, 1.96, 0.06, 0.02, 1)
	end
	s.dark:lathe(CF(), { { 0, 2.5 }, { 0.76, 2.5 }, { 0.76, 2.66 }, { 0.3, 2.62 }, { 0, 2.6 } }, 18, 35)
	-- Tapa sobre cuatro patas
	s.dark:lathe(CF(), { { 0, 3.05 }, { 0.92, 3.05 }, { 0.96, 3.12 }, { 0.8, 3.28 }, { 0.4, 3.42 }, { 0, 3.46 } }, 20, 40)
	for i = 0, 3 do
		local a = i / 4 * PI * 2 + 0.78
		s.dark:cylinder(CF(cos(a) * 0.76, 2.85, sin(a) * 0.76), 0.045, 0.46, 6)
	end
	return s
end
function Street.street.hydrant(): Set
	local s = set()
	s.red:lathe(CF(), { { 0, 0 }, { 0.62, 0 }, { 0.62, 0.16 }, { 0.44, 0.22 }, { 0.4, 0.4 }, { 0.4, 1.4 }, { 0.54, 1.46 }, { 0.54, 1.62 }, { 0.42, 1.68 }, { 0.44, 1.8 }, { 0.36, 2.1 }, { 0.2, 2.3 }, { 0.1, 2.34 }, { 0.1, 2.5 }, { 0, 2.52 } }, 18, 32)
	bolts(s.red, CF(0, 1.66, 0), 0.47, 8)
	bolts(s.red, CF(0, 0.2, 0), 0.52, 6)
	for _, sx in { -1, 1 } do
		s.red:lathe(CF(sx * 0.4, 1.12, 0) * ANG(0, 0, -sx * PI / 2), { { 0.2, 0 }, { 0.2, 0.14 }, { 0, 0.16 } }, 14, 32)
		s.white:lathe(CF(sx * 0.54, 1.12, 0) * ANG(0, 0, -sx * PI / 2), { { 0, 0 }, { 0.25, 0 }, { 0.25, 0.16 }, { 0.2, 0.2 }, { 0.09, 0.2 }, { 0.09, 0.3 }, { 0, 0.3 } }, 8, 30)
	end
	s.white:lathe(CF(0, 1, -0.4) * ANG(-PI / 2, 0, 0), { { 0, 0 }, { 0.31, 0 }, { 0.31, 0.2 }, { 0.25, 0.25 }, { 0.1, 0.25 }, { 0.1, 0.36 }, { 0, 0.36 } }, 10, 30)
	s.white:tube({ { 0.3, 0.95, -0.44 }, { 0.42, 0.7, -0.4 }, { 0.5, 0.8, -0.1 }, { 0.54, 0.95, 0 } }, 0.03, 4)
	return s
end
function Street.street.table(): Set
	local s = set()
	s.metal:lathe(CF(), { { 0, 0 }, { 1.05, 0 }, { 1.05, 0.08 }, { 0.3, 0.24 }, { 0.14, 0.4 }, { 0.12, 2.5 }, { 0.3, 2.7 }, { 0.3, 2.8 }, { 0, 2.8 } }, 20, 35)
	s.top:lathe(CF(), { { 0, 2.8 }, { 1.82, 2.8 }, { 1.9, 2.87 }, { 1.9, 3 }, { 1.84, 3.07 }, { 0, 3.07 } }, 34, 35)
	s.metal:torus(CF(0, 2.93, 0), 1.9, 0.045, 34, 5)
	-- Servilletero y taza
	s.metal:box(CF(0.5, 3.25, 0.3) * ANG(0, 0.5, 0), 0.4, 0.36, 0.26, 0.05, 2)
	s.cup:lathe(CF(-0.6, 3.07, -0.4), { { 0, 0 }, { 0.3, 0 }, { 0.34, 0.03 }, { 0.12, 0.05 }, { 0.12, 0.08 }, { 0.17, 0.3 }, { 0.15, 0.3 }, { 0.1, 0.1 }, { 0, 0.1 } }, 14, 35)
	return s
end
-- Silla de terraza. Origen en el suelo, mira a -Z; asiento a 1,8
function Street.street.chair(): Set
	local s = set()
	for _, sx in { -1, 1 } do
		s.metal:tube({ { sx * 0.72, 0, -0.75 }, { sx * 0.66, 1.72, -0.62 } }, 0.055, 6)
		s.metal:tube({ { sx * 0.72, 0, 0.85 }, { sx * 0.64, 1.75, 0.62 }, { sx * 0.6, 3.1, 0.86 }, { sx * 0.42, 3.42, 0.94 } }, 0.055, 6)
		s.metal:tube({ { sx * 0.7, 0.6, -0.72 }, { sx * 0.69, 0.6, 0.78 } }, 0.035, 5)
	end
	s.metal:tube({ { -0.42, 3.42, 0.94 }, { 0, 3.5, 0.98 }, { 0.42, 3.42, 0.94 } }, 0.055, 6)
	for i = 0, 5 do
		s.seat:box(CF(0, 1.78 - 0.02 * abs(i - 2.5), -0.6 + i * 0.245), 1.44, 0.08, 0.2, 0.03, 1)
	end
	for i = 0, 3 do
		s.seat:box(CF(0, 2.32 + i * 0.28, 0.74 + i * 0.055) * ANG(0.18, 0, 0), 1.2, 0.2, 0.06, 0.025, 1)
	end
	return s
end
function Street.street.umbrella(): Set
	local s = set()
	s.metal:lathe(CF(), { { 0, 0 }, { 0.09, 0 }, { 0.09, 9.7 }, { 0.16, 9.75 }, { 0.12, 9.95 }, { 0, 10 } }, 10, 35)
	-- Lona de ocho gajos con caída y faldón
	local function canopy(a: number, t: number, drop: number): (number, number, number)
		local seg = (a / (PI / 4)) % 1
		local sag = 1 - 0.07 * sin(seg * PI) * t
		local r = 4.3 * t * sag
		return r * cos(a), 9.72 - 1.35 * t ^ 1.25 - 0.1 * sin(seg * PI) * t - drop, r * sin(a)
	end
	local n = 40
	s.cloth:grid(n, 6, function(i, j)
		return canopy(i / n * PI * 2, j / 6, 0)
	end)
	s.cloth:close(false, 28, true)
	s.cloth:grid(n, 2, function(i, j)
		local a = i / n * PI * 2
		local x, y, z = canopy(a, 1, j * 0.24)
		return x, y + (if j == 2 then 0.09 * abs(sin(a * 12)) else 0), z
	end)
	s.cloth:close(false, 28, true)
	-- Cara de abajo
	s.under:grid(n, 6, function(i, j)
		return canopy(i / n * PI * 2, j / 6, 0.04)
	end)
	s.under:close(false, 28)
	for i = 0, 7 do
		local a = i / 8 * PI * 2
		local x, y, z = canopy(a, 0.98, 0.07)
		s.metal:tube({ { 0, 9.55, 0 }, { x * 0.5, 9.06, z * 0.5 }, { x, y, z } }, 0.03, 4)
		s.metal:tube({ { 0.08 * cos(a), 7.7, 0.08 * sin(a) }, { x * 0.5, 9.0, z * 0.5 } }, 0.025, 4)
	end
	return s
end
function Street.street.cone(): Set
	local s = set()
	s.orange:lathe(CF(), { { 0.78, 0.14 }, { 0.72, 0.2 }, { 0.2, 2.5 }, { 0.16, 2.54 }, { 0.12, 2.5 } }, 20, 35)
	s.white:lathe(CF(), { { 0.52, 1.02 }, { 0.555, 1.04 }, { 0.41, 1.66 }, { 0.375, 1.66 } }, 20, 35)
	s.white:lathe(CF(), { { 0.345, 1.86 }, { 0.36, 1.88 }, { 0.3, 2.14 }, { 0.27, 2.14 } }, 20, 35)
	s.dark:box(CF(0, 0.09, 0), 2.1, 0.18, 2.1, 0.06, 2)
	return s
end
function Street.street.beacon(): Set
	local s = set()
	s.dark:cylinder(CF(0, 0.08, 0), 0.4, 0.16, 16, 0.03)
	s.lens:lathe(CF(0, 0.14, 0), { { 0, 0 }, { 0.36, 0 }, { 0.36, 0.42 }, { 0.26, 0.6 }, { 0, 0.66 } }, 16, 45)
	return s
end
-- Contenedor marítimo de 9 × 9 × 24 con chapa grecada, puertas y cantoneras
function Street.street.container(): Set
	local s = set()
	local function wave(t: number, n: number): number
		local p = (t * n) % 1
		return 0.16 * math.clamp(abs(p * 2 - 1) * 2 - 0.5, 0, 1)
	end
	local n = 96
	for _, sx in { -1, 1 } do
		s.body:grid(n, 1, function(i, j)
			local z = -11.7 + 23.4 * i / n
			return sx * (4.42 - wave(i / n, 24)), 0.7 + 7.7 * j, z
		end)
		s.body:close(false, 20, sx < 0)
	end
	s.body:grid(n, 1, function(i, j)
		return -4.3 + 8.6 * j, 8.72 - wave(i / n, 24) * 0.6, -11.7 + 23.4 * i / n
	end)
	s.body:close(false, 20, true)
	s.body:grid(32, 1, function(i, j)
		return -4.3 + 8.6 * i / 32, 0.7 + 7.7 * j, 11.78 - wave(i / 32, 8)
	end)
	s.body:close(false, 20, false)
	-- Bastidor
	for _, sx in { -1, 1 } do
		for _, z in { -11.75, 11.75 } do
			s.frame:box(CF(sx * 4.25, 4.5, z), 0.5, 9, 0.5, 0.06, 1)
		end
		for _, y in { 0.32, 8.7 } do
			s.frame:box(CF(sx * 4.32, y, 0), 0.36, 0.6, 23.6, 0.05, 1)
		end
		for _, z in { -11.7, 11.7 } do
			for _, y in { 0.3, 8.75 } do
				s.steel:box(CF(sx * 4.24, y, z), 0.6, 0.55, 0.66, 0.05, 1)
			end
		end
	end
	for _, z in { -11.75, 11.75 } do
		for _, y in { 0.35, 8.65 } do
			s.frame:box(CF(0, y, z), 8.2, 0.62, 0.42, 0.05, 1)
		end
	end
	-- Puertas con fallebas
	for _, sx in { -1, 1 } do
		s.body:box(CF(sx * 2.02, 4.5, -11.72), 3.96, 7.6, 0.18, 0.05, 1)
		for _, y in { 2.4, 4.5, 6.6 } do
			s.body:box(CF(sx * 2.02, y, -11.84), 3.5, 0.24, 0.1, 0.03, 1)
		end
		for _, x in { 0.9, 2.9 } do
			s.steel:cylinder(CF(sx * x, 4.5, -11.98), 0.09, 7.9, 8)
			for _, y in { 1.2, 4.2, 7.8 } do
				s.steel:box(CF(sx * x, y, -11.93), 0.34, 0.22, 0.2, 0.03, 1)
			end
			s.steel:box(CF(sx * (x + 0.35), 3.6, -12.02), 0.9, 0.12, 0.08, 0.03, 1)
		end
	end
	return s
end
-- Barandilla de forja del río: tramo de 19,4 × 3
function Street.street.railing(): Set
	local s = set()
	for i = 0, 4 do
		local x = -9.5 + i * 4.75
		s.metal:box(CF(x, 1.55, 0), 0.34, 3.1, 0.34, 0.05, 1)
		s.metal:lathe(CF(x, 3.1, 0), { { 0.2, 0 }, { 0.24, 0.06 }, { 0.12, 0.12 }, { 0.2, 0.28 }, { 0.12, 0.44 }, { 0, 0.48 } }, 10, 40)
	end
	s.metal:box(CF(0, 2.9, 0), 19.4, 0.18, 0.26, 0.06, 2)
	s.metal:box(CF(0, 0.35, 0), 19.4, 0.12, 0.14, 0.03, 1)
	s.metal:box(CF(0, 2.35, 0), 19.4, 0.08, 0.1, 0.02, 1)
	for i = 0, 47 do
		local x = -9.3 + i * 0.396
		s.metal:block(x - 0.04, 0.38, -0.04, x + 0.04, 2.35, 0.04, "ud")
	end
	return s
end
-- Quitamiedos de doble onda: tramo de 14,6 a lo largo de Z, cara a la carretera en +X y -X
function Street.street.guard(): Set
	local s = set()
	local profile = { { 0.02, -0.62 }, { 0.16, -0.5 }, { 0.16, -0.24 }, { 0, -0.08 }, { 0, 0.08 }, { 0.16, 0.24 }, { 0.16, 0.5 }, { 0.02, 0.62 } }
	for _, q in { -1, 1 } do
		s.steel:grid(1, 7, function(i, j)
			local p = profile[j + 1]
			return q * (p[1] + 0.03), p[2], -7.3 + 14.6 * i
		end)
		s.steel:close(false, 50, q < 0)
	end
	return s
end
-- Fuente de tres tazas; vaso de radio 9,4 a ras de suelo
function Street.street.fountain(): Set
	local s = set()
	s.stone:lathe(CF(), {
		{ 8.3, 0.4 }, { 8.3, 1.9 }, { 8.5, 2.1 }, { 9.5, 2.1 }, { 9.7, 1.95 }, { 9.7, 1.6 }, { 9.3, 1.45 }, { 9.3, 0.6 }, { 9.8, 0.4 }, { 9.8, 0 }, { 8.3, 0 }, { 8.3, 0.4 },
	}, 48, 32)
	s.stone:lathe(CF(), {
		{ 0, 0.3 }, { 2.3, 0.3 }, { 2.3, 1.7 }, { 1.7, 2 }, { 0.9, 2.6 }, { 0.75, 3.4 }, { 1.1, 3.9 }, { 0.7, 4.3 }, { 1.2, 4.6 }, { 3.2, 5.1 }, { 4.2, 5.7 }, { 4.35, 5.95 }, { 4.1, 5.95 }, { 3, 5.45 }, { 0.8, 5.2 },
		{ 0.55, 5.8 }, { 0.7, 6.4 }, { 0.45, 6.8 }, { 0.9, 7.1 }, { 1.9, 7.5 }, { 2.1, 7.8 }, { 1.9, 7.8 }, { 1, 7.45 }, { 0.3, 7.4 }, { 0.25, 8 }, { 0.45, 8.3 }, { 0.3, 8.7 }, { 0, 8.8 },
	}, 32, 34)
	s.water:lathe(CF(), { { 8.4, 1.78 }, { 0, 1.78 } }, 40)
	s.water:lathe(CF(), { { 4, 5.78 }, { 0.6, 5.78 } }, 28)
	s.water:lathe(CF(), { { 1.92, 7.7 }, { 0.3, 7.7 } }, 20)
	-- Hilos de agua que caen de cada taza
	for i = 0, 11 do
		local a = i / 12 * PI * 2
		local pts, pts2 = {}, {}
		for j = 0, 5 do
			local t = j / 5
			table.insert(pts, { cos(a) * (4.3 + 0.7 * t), 5.95 - 4.15 * t * t, sin(a) * (4.3 + 0.7 * t) })
			table.insert(pts2, { cos(a + 0.26) * (2.08 + 0.5 * t), 7.8 - 2 * t * t, sin(a + 0.26) * (2.08 + 0.5 * t) })
		end
		s.water:tube(pts, function(t)
			return 0.07 + 0.08 * t
		end, 5)
		s.water:tube(pts2, function(t)
			return 0.05 + 0.05 * t
		end, 5)
	end
	return s
end
-- Tapa de registro
function Street.street.manhole(): Set
	local s = set()
	s.metal:lathe(CF(), { { 1.52, 0 }, { 1.5, 0.07 }, { 1.24, 0.07 }, { 1.24, 0.03 }, { 0, 0.03 } }, 24, 30)
	for i = -4, 4 do
		local half = math.sqrt(1.12 - (i * 0.25) ^ 2)
		s.metal:block(i * 0.25 - 0.06, 0.03, -half, i * 0.25 + 0.06, 0.065, half, "d")
	end
	return s
end
-- Tumbona de playa de 2,4 × 7
function Street.street.lounger(): Set
	local s = set()
	for _, sx in { -1, 1 } do
		s.wood:box(CF(sx * 1.12, 1.05, -0.6), 0.16, 0.26, 5, 0.04, 1)
		for _, z in { -2.7, 1.5 } do
			s.wood:box(CF(sx * 1.12, 0.5, z), 0.16, 1, 0.22, 0.03, 1)
		end
	end
	for i = 0, 8 do
		s.wood:box(CF(0, 1.16, -2.9 + i * 0.54), 2.1, 0.08, 0.36, 0.02, 1)
	end
	local tilt = CF(0, 1.15, 1.8) * ANG(-0.75, 0, 0)
	for i = 0, 4 do
		s.wood:box(tilt * CF(0, 0, 0.25 + i * 0.5), 2.1, 0.08, 0.34, 0.02, 1)
	end
	s.cloth:box(CF(0, 1.36, -0.65), 2, 0.3, 4.8, 0.13, 2)
	s.cloth:box(tilt * CF(0, 0.2, 1.25), 2, 0.3, 2.6, 0.13, 2)
	s.cloth:box(tilt * CF(0, 0.45, 2.1), 1.5, 0.34, 0.8, 0.16, 2)
	return s
end

------------------------------------------------------------------ pizza de radio 1
Street.food = {}
function Street.food.pizza(): Set
	local s = set()
	local function wobble(a: number): number
		return 1 + 0.018 * sin(a * 7 + 1) + 0.012 * sin(a * 13)
	end
	-- Borde hinchado con burbujas
	s.crust:grid(56, 10, function(i, j)
		local a = i / 56 * PI * 2
		local v = j / 10 * PI * 2
		local r = 0.105 * (1 + 0.16 * sin(a * 11 + 0.7) * sin(a * 5))
		local x = (0.9 + cos(v) * r) * wobble(a)
		return cos(a) * x, 0.1 + sin(v) * r * 0.95, sin(a) * x
	end)
	s.crust:close(true, 180)
	s.crust:lathe(CF(), { { 0, 0 }, { 0.92, 0 }, { 0.9, 0.05 } }, 32, 40)
	-- Queso fundido con burbujas suaves y ocho cortes finos
	local PER = 9
	s.cheese:grid(8 * PER, 9, function(i, j)
		local t = j / 9
		local r = 0.87 * t
		local slice, k = i // PER, i % PER
		local gap = math.min(0.2, 0.013 / math.max(r, 0.05))
		local step = PI / 4
		local off = if k == 0 then 0 elseif k == 1 then gap elseif k == PER - 1 then step - gap else gap + (step - 2 * gap) * (k - 1) / (PER - 2)
		local a = slice * step + off
		local h = 0.15 + 0.007 * sin(cos(a) * r * 23 + 1) * sin(sin(a) * r * 19) + 0.005 * sin(r * 31 + a * 2) - 0.02 * t ^ 6
		if k == 0 then
			h -= 0.03 * t
		end
		return cos(a) * r, h, sin(a) * r
	end)
	s.cheese:close(false, 60, true)
	s.sauce:lathe(CF(), { { 0.89, 0.12 }, { 0.86, 0.142 }, { 0.78, 0.13 } }, 48, 60)
	-- Pepperoni abarquillado y hojas de albahaca
	for i = 0, 12 do
		local r = if i == 0 then 0.02 elseif i < 5 then 0.33 else 0.63
		local a = if i == 0 then 0 elseif i < 5 then (i - 1) * PI / 2 + 0.38 else (i - 5) * PI / 4 + 0.39 / 2 + 0.2
		local at = CF(cos(a) * r, 0.155, sin(a) * r) * ANG(0.06 * sin(i * 3), i, 0.05 * cos(i * 5))
		s.pepperoni:lathe(at, { { 0.112, -0.01 }, { 0.118, 0.03 }, { 0.106, 0.034 }, { 0.078, 0.017 }, { 0, 0.014 } }, 18, 45)
	end
	for i = 0, 6 do
		local a, r = i * 2.4 + 0.9, 0.2 + 0.09 * i
		local u = Vector3.new(cos(i * 1.7), 0.12, sin(i * 1.7)) * 0.17
		s.basil:leaf(cos(a) * r * 0.9, 0.185, sin(a) * r * 0.9, u, Vector3.new(-u.Z, 0.02, u.X) * 0.36, Vector3.new(0, 1, 0), 0.012)
	end
	return s
end

------------------------------------------------------------------ interior de la pizzería
Street.diner = {}
-- Banco corrido acolchado de 2,7 × 4: asiento a 1,8, respaldo en +X
function Street.diner.booth(): Set
	local s = set()
	s.wood:box(CF(0.35, 0.3, 0), 2.5, 0.6, 4, 0.05, 1)
	s.skin:box(CF(0.2, 1.2, 0), 2.7, 1.2, 4.05, 0.24, 3)
	-- Respaldo con canales verticales y remate redondo
	for i = 0, 5 do
		local z = -1.68 + i * 0.672
		s.skin:box(CF(1.32, 3, z) * ANG(0, 0, -0.1), 0.62, 2.9, 0.69, 0.24, 3)
	end
	s.skin:cylinder(CF(1.5, 4.42, 0) * ANG(PI / 2, 0, 0), 0.32, 4.1, 16, 0.1)
	s.wood:box(CF(1.78, 2.3, 0) * ANG(0, 0, -0.1), 0.18, 4.4, 4.05, 0.04, 1)
	s.wood:box(CF(1.62, 4.78, 0), 0.7, 0.14, 4.1, 0.05, 1)
	return s
end
-- Mesa redonda de madera sobre pie de forja
function Street.diner.table(): Set
	local s = set()
	s.metal:lathe(CF(), { { 0, 0 }, { 1.35, 0 }, { 1.35, 0.1 }, { 0.5, 0.26 }, { 0.2, 0.5 }, { 0.16, 1.4 }, { 0.24, 1.5 }, { 0.16, 1.6 }, { 0.18, 2.4 }, { 0.7, 2.72 }, { 0, 2.76 } }, 24, 35)
	s.wood:lathe(CF(), { { 0, 2.76 }, { 2.62, 2.76 }, { 2.78, 2.86 }, { 2.8, 3 }, { 2.72, 3.12 }, { 0, 3.15 } }, 44, 35)
	-- Platos, cubiertos y vasos para dos
	for _, sx in { -1, 1 } do
		s.plate:lathe(CF(sx * 2.02, 3.14, 0), { { 0, 0 }, { 0.3, 0 }, { 0.52, 0.06 }, { 0.54, 0.09 }, { 0.32, 0.04 }, { 0, 0.035 } }, 22, 40)
		s.metal:box(CF(sx * 2.02, 3.17, 0.68), 0.62, 0.03, 0.07, 0.01, 1)
		s.metal:box(CF(sx * 2.02, 3.17, -0.68), 0.62, 0.03, 0.05, 0.01, 1)
		s.glass:lathe(CF(sx * 1.35, 3.14, -1.5 * sx), { { 0, 0 }, { 0.16, 0 }, { 0.21, 0.62 }, { 0.18, 0.62 }, { 0.14, 0.05 }, { 0, 0.05 } }, 16, 40)
	end
	return s
end
-- Lámpara colgante: pantalla esmaltada con la boca en y=0
function Street.diner.pendant(): Set
	local s = set()
	s.shade:lathe(CF(), {
		{ 1.7, 0 }, { 1.74, 0.06 }, { 1.62, 0.34 }, { 1.2, 0.72 }, { 0.6, 0.98 }, { 0.34, 1.16 }, { 0.3, 1.5 }, { 0, 1.54 },
	}, 32, 45)
	s.inner:lathe(CF(), { { 0, 1.02 }, { 0.56, 0.92 }, { 1.15, 0.66 }, { 1.56, 0.3 }, { 1.7, 0 } }, 32, 60)
	s.bulb:ellipsoid(CF(0, 0.34, 0), 0.36, 0.4, 0.36, 14)
	return s
end
-- Horno napolitano: cúpula de ladrillo sobre base, boca en arco mirando a -Z. Base de 13 × 10
function Street.diner.oven(): Set
	local s = set()
	s.brick:block(-6.5, 0, -5, 6.5, 4.1, 5, "ud")
	s.stone:box(CF(0, 4.32, -0.4), 13.4, 0.5, 11.2, 0.08, 1)
	-- Leñera en arco bajo el hogar
	s.dark:plate(CF(0, 0, -5.02), { { -3, 0.4 }, { 3, 0.4 }, { 3, 2.2 }, { 2.4, 3 }, { 1.3, 3.4 }, { 0, 3.5 }, { -1.3, 3.4 }, { -2.4, 3 }, { -3, 2.2 } }, 0.06, 0)
	for i = 0, 8 do
		local row = if i < 5 then 0 else 1
		local x = if row == 0 then -2.3 + i * 1.15 else -1.75 + (i - 5) * 1.15
		s.log:cylinder(CF(x, 0.95 + row * 0.95, -4.6) * ANG(PI / 2, 0, 0), 0.5, 1.4, 10, 0.05)
	end
	-- Cúpula
	s.brick:lathe(CF(0, 4.5, 0.4), { { 5.7, 0 }, { 5.72, 1.4 }, { 5.45, 3 }, { 4.8, 4.5 }, { 3.7, 5.8 }, { 2.3, 6.7 }, { 1.2, 7.05 }, { 0, 7.1 } }, 40, 50)
	-- Portada: arco de dovelas
	local inner, outer = 2.9, 3.9
	for i = 0, 10 do
		local a0, a1 = i / 11 * PI + 0.015, (i + 1) / 11 * PI - 0.015
		s.arch:plate(CF(0, 5.6, -5.3), {
			{ cos(a0) * inner, sin(a0) * inner * 0.86 }, { cos(a0) * outer, sin(a0) * outer * 0.9 }, { cos(a1) * outer, sin(a1) * outer * 0.9 }, { cos(a1) * inner, sin(a1) * inner * 0.86 },
		}, 1.3, 0.05)
	end
	for _, sx in { -1, 1 } do
		s.arch:box(CF(sx * 3.4, 5.08, -5.3), 1, 1.08, 1.3, 0.05, 1)
	end
	local mouth = { { -2.9, 4.55 }, { 2.9, 4.55 }, { 2.9, 5.6 } }
	for i = 1, 9 do
		local a = i / 10 * PI
		table.insert(mouth, { cos(a) * inner, 5.6 + sin(a) * inner * 0.86 })
	end
	table.insert(mouth, { -2.9, 5.6 })
	s.dark:plate(CF(0, 0, -4.95), mouth, 0.1, 0)
	-- Remate de cobre y tiro
	s.metal:lathe(CF(0, 11.3, 1), { { 1.9, 0 }, { 1.95, 0.25 }, { 1.45, 0.6 }, { 1.42, 7.6 } }, 24, 35)
	s.metal:torus(CF(0, 13.4, 1), 1.44, 0.09, 24, 6)
	return s
end
-- Caja registradora con pantalla inclinada hacia +Z
function Street.diner.register(): Set
	local s = set()
	s.body:box(CF(0, 0.45, 0), 2.3, 0.9, 2, 0.08, 2)
	s.body:box(CF(0, 1.15, -0.2), 0.3, 0.8, 0.3, 0.05, 1)
	s.body:box(CF(0, 1.95, 0) * ANG(-0.35, 0, 0), 2.2, 1.5, 0.22, 0.08, 2)
	s.screen:box(CF(0, 1.98, 0.1) * ANG(-0.35, 0, 0), 1.96, 1.24, 0.06, 0.02, 1)
	s.metal:box(CF(0, 0.42, 1.01), 1.9, 0.5, 0.06, 0.03, 1)
	s.metal:cylinder(CF(0.6, 0.5, 1.06) * ANG(PI / 2, 0, 0), 0.09, 0.08, 10)
	return s
end
-- Damero de losetas: ancho_fondo_lado; solo las oscuras
function Street.diner.checker(): Set
	local s = set()
	for ix = 0, 24 do
		for iz = 0, 15 do
			if (ix + iz) % 2 == 0 then
				local x, z = -50 + ix * 4, -32.2 + iz * 4
				s.tile:quad(s.tile:vertex(x + 0.03, 0, z + 0.03), s.tile:vertex(x + 0.03, 0, z + 3.97), s.tile:vertex(x + 3.97, 0, z + 3.97), s.tile:vertex(x + 3.97, 0, z + 0.03))
			end
		end
	end
	s.tile:close(false, 40)
	-- Un canto mínimo: una malla sin grosor daría un tamaño nulo
	s.tile:block(-50, -0.05, -32.2, -49.9, -0.01, -32.1, "")
	return s
end

-- Buzón, parquímetro y armario eléctrico: rincones con vida
function Street.street.mailbox(): Set
	local s = set()
	s.body:lathe(CF(), { { 0, 0 }, { 0.78, 0 }, { 0.78, 0.3 }, { 0.68, 0.36 }, { 0.68, 3.3 }, { 0.8, 3.38 }, { 0.8, 3.56 }, { 0.6, 3.86 }, { 0.3, 4 }, { 0, 4.04 } }, 20, 35)
	s.dark:box(CF(0, 2.95, -0.66), 0.82, 0.12, 0.12, 0.03, 1)
	s.white:box(CF(0, 2.2, -0.675), 0.62, 0.8, 0.05, 0.02, 1)
	return s
end

return Street
