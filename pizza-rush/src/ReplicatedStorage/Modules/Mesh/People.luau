--!nonstrict
--!native
--!optimize 2
-- Cuerpos, caras, peinados, ropa y cascos. Cada conjunto tiene su origen en el centro del hueso del que
-- cuelga (ver CharacterFactory) y mira a -Z. Ángulo 0 = frente; positivo hacia la derecha (+X).
local Shape = require(script.Parent.Shape)

local People = {}
type Shape = Shape.Shape
type Set = { [string]: Shape }
type Skin = (number, number, number?) -> (number, number, number)
local CF = CFrame.new
local ANG = CFrame.Angles
local PI = math.pi
local sin, cos, abs, sign, max, min, exp = math.sin, math.cos, math.abs, math.sign, math.max, math.min, math.exp
local sp = Shape.spline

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

-- Superficie de secciones horizontales { y, medio ancho, frente, espalda, cuadratura }
local function column(rows: { { number } }): (number) -> (number, number, number, number)
	local col = {}
	for c = 2, 5 do
		local pts = {}
		for _, r in rows do
			table.insert(pts, { r[1], r[c] or 2.2 })
		end
		col[c - 1] = sp(pts)
	end
	return function(y)
		return col[1](y), col[2](y), col[3](y), col[4](y)
	end
end
local function ring(w: number, f: number, b: number, e: number, a: number, off: number): (number, number)
	local s, c = sin(a), cos(a)
	return (w + off) * sign(s) * abs(s) ^ (2 / e), (b - f) / 2 - ((f + b) / 2 + off) * sign(c) * abs(c) ^ (2 / e)
end

------------------------------------------------------------------ cabeza
type Head = { rows: (number) -> (number, number, number, number), bumps: { { number } }, eye: number, lid: number, lip: number, brow: number, neck: number }
local HEAD: { [string]: Head } = {
	m = {
		rows = column({
			{ -0.585, 0.02, 0.3, -0.26 }, { -0.565, 0.13, 0.385, -0.1, 2.4 }, { -0.5, 0.215, 0.418, 0.02, 2.5 }, { -0.42, 0.285, 0.424, 0.12, 2.5 },
			{ -0.3, 0.345, 0.42, 0.3, 2.35 }, { -0.16, 0.378, 0.425, 0.41, 2.25 }, { 0, 0.402, 0.432, 0.47 }, { 0.12, 0.415, 0.44, 0.49 }, { 0.25, 0.41, 0.42, 0.485 },
			{ 0.36, 0.352, 0.35, 0.43 }, { 0.44, 0.248, 0.24, 0.33 }, { 0.49, 0.12, 0.11, 0.2 }, { 0.505, 0, -0.04, 0.05 },
		}),
		-- { x, y, radio x, radio y, relieve }
		bumps = {
			{ 0.165, 0.02, 0.1, 0.07, -0.05 }, { 0.15, 0.125, 0.12, 0.035, 0.03 }, { 0, 0.02, 0.035, 0.1, 0.06 }, { 0, -0.1, 0.042, 0.07, 0.075 }, { 0, -0.145, 0.046, 0.034, 0.05 }, { 0.056, -0.155, 0.026, 0.026, 0.035 },
			{ 0.24, -0.1, 0.09, 0.08, 0.018 }, { 0, -0.275, 0.12, 0.05, 0.028 }, { 0, -0.36, 0.09, 0.024, -0.016 }, { 0, -0.47, 0.1, 0.06, 0.035 }, { 0.2, -0.3, 0.05, 0.08, -0.012 },
		},
		eye = 0.079, lid = 0.62, lip = 0.8, brow = 1, neck = 0.205,
	},
	f = {
		rows = column({
			{ -0.565, 0.02, 0.29, -0.24 }, { -0.545, 0.1, 0.37, -0.1 }, { -0.48, 0.175, 0.402, 0.02, 2.3 }, { -0.4, 0.245, 0.41, 0.12, 2.3 },
			{ -0.3, 0.308, 0.412, 0.27 }, { -0.16, 0.355, 0.42, 0.39 }, { 0, 0.388, 0.428, 0.455 }, { 0.12, 0.402, 0.436, 0.48 }, { 0.25, 0.398, 0.418, 0.475 },
			{ 0.36, 0.344, 0.35, 0.425 }, { 0.44, 0.244, 0.24, 0.33 }, { 0.49, 0.12, 0.11, 0.2 }, { 0.505, 0, -0.04, 0.05 },
		}),
		bumps = {
			{ 0.16, 0.015, 0.1, 0.072, -0.044 }, { 0.15, 0.125, 0.12, 0.035, 0.014 }, { 0, 0, 0.03, 0.09, 0.04 }, { 0, -0.11, 0.034, 0.055, 0.06 }, { 0, -0.14, 0.036, 0.028, 0.045 }, { 0.044, -0.15, 0.022, 0.022, 0.026 },
			{ 0.23, -0.1, 0.09, 0.08, 0.024 }, { 0, -0.27, 0.1, 0.05, 0.034 }, { 0, -0.35, 0.08, 0.022, -0.014 }, { 0, -0.45, 0.07, 0.05, 0.026 },
		},
		eye = 0.086, lid = 0.52, lip = 1.15, brow = 0.7, neck = 0.168,
	},
}
local CROWN = 0.505

local function relief(h: Head, x: number, y: number): number
	local d = 0
	for _, b in h.bumps do
		local dy = (y - b[2]) / b[4]
		if abs(dy) < 3 then
			local g = exp(-dy * dy)
			local p = (x - b[1]) / b[3]
			d += b[5] * g * exp(-p * p)
			if b[1] ~= 0 then
				local q = (x + b[1]) / b[3]
				d += b[5] * g * exp(-q * q)
			end
		end
	end
	return d
end
-- Punto de la superficie de la cabeza (sin rasgos) separado `off`: para pelo, cascos y gafas
local function scalp(h: Head): Skin
	return function(a, y, off)
		local o = off or 0
		local w, f, b, e = h.rows(y)
		local x, z = ring(w, f, b, e, a, o)
		return x, y + o * math.clamp((y - 0.05) / 0.42, 0, 1) ^ 2, z
	end
end
-- Profundidad de la cara en (x, y)
local function faceZ(h: Head, x: number, y: number): number
	local w, f, b, e = h.rows(y)
	local t = min(abs(x) / w, 1)
	return (b - f) / 2 - (f + b) / 2 * (1 - t ^ e) ^ (1 / e) - relief(h, x, y)
end

local function buildHead(sex: string): Set
	local s = set()
	local h = HEAD[sex]
	local on = scalp(h)
	-- Piel: filas y columnas más juntas donde están los rasgos
	local ys = { -0.585, -0.56, -0.51, -0.46, -0.41, -0.365, -0.325, -0.285, -0.245, -0.21, -0.178, -0.152, -0.125, -0.09, -0.05, -0.01, 0.03, 0.07, 0.11, 0.15, 0.2, 0.28, 0.37, 0.44, 0.485, CROWN }
	if sex == "f" then
		ys[1], ys[2] = -0.565, -0.545
	end
	local side = 17
	local angles = {}
	for i = -side, side do
		local t = i / side
		table.insert(angles, PI * (0.42 * t + 0.58 * t * abs(t) ^ 1.6))
	end
	s.skin:grid(#angles - 1, #ys - 1, function(i, j)
		local a, y = angles[i + 1], ys[j + 1]
		local x, _, z = on(a, y)
		local front = math.clamp((cos(a) + 0.1) / 0.5, 0, 1)
		return x, y, z - relief(h, x, y) * front
	end)
	s.skin:close(true, 80)
	-- Cuello
	local n = h.neck
	s.skin:lathe(CF(0, 0, 0.055) * ANG(-0.06, 0, 0), { { 0, -0.9 }, { n * 0.9, -0.9 }, { n, -0.8 }, { n, -0.7 }, { n * 1.02, -0.5 }, { n * 1.12, -0.32 }, { 0, -0.3 } }, 14, 70)
	-- Orejas
	local ear = CF((h.rows(-0.04)) + 0.006, -0.05, 0.04) * ANG(0.12, 0.42, -0.1)
	s.skin:ellipsoid(ear * CF(0.02, 0, 0), 0.028, 0.115, 0.07, 8)
	s.skin:torus(ear * CF(0.042, 0.02, 0) * ANG(0, 0, PI / 2), 0.062, 0.018, 10, 5)
	s.skin:ellipsoid(ear * CF(0.034, -0.075, -0.01), 0.022, 0.035, 0.034, 6)
	-- Ojos: globo, iris, pupila, brillo y párpados
	local ex, ey, r = 0.165, 0.018, h.eye
	if sex == "f" then
		ex = 0.16
	end
	local ez = faceZ(h, ex, ey) + r * 0.62
	local eye = CF(ex, ey, ez) * ANG(0, -0.1, 0)
	s.eye:ellipsoid(eye, r, r, r, 10)
	local look = eye * ANG(0, 0.1, 0) * ANG(-PI / 2, 0, 0) -- eje Y hacia delante
	local function disc(shape: Shape, size: number, lift: number)
		local prof = {}
		for i = 0, 2 do
			local t = size * (1 - i / 2)
			table.insert(prof, { r * sin(t) * (1 + lift), r * cos(t) * (1 + lift) })
		end
		table.insert(prof, 1, { 0, prof[1][2] - 0.004 })
		shape:lathe(look, prof, 12, 60)
	end
	disc(s.iris, 0.52, 0.02)
	disc(s.pupil, 0.25, 0.034)
	s.eye:ellipsoid(look * CF(-r * 0.2, r * 1.0, r * 0.24), 0.011, 0.006, 0.011, 6)
	local function lid(shape: Shape, from: number, to: number, rr: number)
		shape:grid(8, 3, function(i, j)
			local u = -1.45 + 2.9 * i / 8
			local v = from + (to - from) * j / 3
			local p = eye * Vector3.new(sin(u) * rr * 1.06, sin(v) * cos(u) * rr, -cos(v) * cos(u) * rr)
			return p.X, p.Y, p.Z
		end)
		shape:close(false, 80)
	end
	lid(s.skin, h.lid * 0.72, 1.7, r * 1.09)
	lid(s.skin, -1.5, -0.62, r * 1.07)
	-- Pestañas
	local lash = {}
	for i = 0, 8 do
		local u = -1.35 + 2.7 * i / 8
		local v = h.lid * 0.72
		local rr = r * 1.11
		local p = eye * Vector3.new(sin(u) * rr * 1.06, sin(v) * cos(u) * rr, -cos(v) * cos(u) * rr)
		table.insert(lash, { p.X, p.Y, p.Z })
	end
	s.pupil:tube(lash, function(t)
		return if sex == "f" then 0.007 + 0.006 * t else 0.006
	end, 4)
	if sex == "f" then
		local tip = lash[9]
		s.pupil:tube({ tip, { tip[1] + 0.028, tip[2] + 0.018, tip[3] + 0.012 } }, function(t)
			return 0.012 * (1 - t) + 0.002
		end, 5)
	end
	-- Cejas pegadas a la frente
	local brow = {}
	for i = 0, 8 do
		local t = i / 8
		local x = 0.07 + 0.2 * t
		local y = 0.135 + 0.032 * sin(t * PI * 0.8) - 0.012 * t + (if sex == "f" then 0.012 else 0)
		table.insert(brow, { x, y, faceZ(h, x, y) - 0.004 })
	end
	s.brow:tube(brow, function(t)
		return 0.021 * h.brow * (1 - 0.72 * t ^ 2) * min(1, 0.6 + t * 4)
	end, 6, 1.1, { 0, 1, 0 })
	mirror(s)
	-- Labios: dos cuerpos afinados en las comisuras
	local wide = 0.112
	for k = 1, 2 do
		local pts = {}
		for i = 0, 10 do
			local q = i / 5 - 1
			local x = q * wide
			local y = -0.272 + 0.014 * q * q + (if k == 1 then 0.013 * (1 - q * q) - 0.007 * exp(-(q * 5) ^ 2) else -0.02 * (1 - q * q))
			table.insert(pts, { x, y, faceZ(h, x, y) + 0.006 })
		end
		s.lip:tube(pts, function(t)
			local q = t * 2 - 1
			return (if k == 1 then 0.0165 else 0.021) * h.lip * (1 - q * q) ^ 0.55 + 0.002
		end, 6, 1, { 0, 1, 0 })
	end
	-- Fosas nasales
	for _, sx in { -1, 1 } do
		local x = sx * (if sex == "f" then 0.026 else 0.032)
		s.pupil:ellipsoid(CF(x, -0.178, faceZ(h, x, -0.16) + 0.022), 0.009, 0.004, 0.011, 6)
	end
	return s
end

------------------------------------------------------------------ pelo
-- Casquete sobre el cuero cabelludo entre el nacimiento low(a) y la coronilla
local function cap(shape: Shape, on: Skin, low: (number) -> number, thick: (number, number) -> number, nu: number, nv: number)
	shape:grid(nu, nv + 1, function(i, j)
		local a = -PI + i / nu * PI * 2
		local y0 = low(a)
		if j == 0 then
			return on(a, y0, 0.002)
		end
		local t = (j - 1) / nv
		local y = y0 + (CROWN - y0) * (1 - (1 - t) ^ 2)
		return on(a, y, thick(a, t))
	end)
	shape:close(true, 80)
end
-- Nacimiento natural: frente despejada, entradas, patilla delante de la oreja y nuca
local LINE = sp({ { 0, 0.3 }, { 0.5, 0.32 }, { 0.85, 0.25 }, { 1.12, 0.1 }, { 1.28, -0.08 }, { 1.42, -0.09 }, { 1.6, 0.07 }, { 1.85, 0.05 }, { 2.1, -0.16 }, { 2.5, -0.31 }, { PI, -0.35 } })
local function line(a: number): number
	return LINE(abs(a))
end
-- Mechones: surcos finos que dan aspecto de pelo
local function locks(a: number, t: number, k: number, twist: number): number
	local p = a * k + t * twist
	return 0.6 * abs(sin(p)) + 0.4 * abs(sin(p * 1.7 + 1.3))
end

-- Cortina de pelo que cae desde la cabeza: ángulos a0..2π-a0 por detrás, hasta y1
local function curtain(shape: Shape, on: Skin, a0: number, y0: number, y1: number, thick: number, out: number, curl: number)
	local nu, nv = 40, 12
	local function at(u: number, v: number, inset: number): (number, number, number)
		local a = a0 + (PI * 2 - 2 * a0) * u
		if a > PI then
			a -= PI * 2
		end
		local lock = locks(a, v, 11, 2.2)
		local x, _, z = on(a, max(-0.12, y0 - 0.2), 0.05 + 0.02 * lock - inset)
		local drop = v ^ 1.1
		local k = 1 + out * sin(v * PI * 0.8) - curl * v ^ 3
		return x * k, y0 + (y1 - y0) * drop - 0.05 * lock * v, z * k + 0.05 * v
	end
	shape:panel(nu, nv, function(u, v)
		return at(u, v, 0)
	end, function(u, v)
		return at(u, v, thick * (1 - 0.7 * v))
	end, 70)
end

local HAIR: { [string]: (Set, Skin) -> () } = {}
function HAIR.buzz(s, on)
	cap(s.cap, on, line, function()
		return 0.016
	end, 40, 9)
end
function HAIR.short(s, on)
	cap(s.cap, on, line, function(a, t)
		local k = min(1, t * 3.2)
		return 0.01 + k * (0.045 + 0.04 * t + 0.022 * locks(a, t, 9, 3.4) + 0.03 * max(0, cos(a)) * sin(t * PI))
	end, 72, 13)
	-- Mechones sueltos hacia un lado en la frente
	for i = 0, 8 do
		local pts = {}
		for j = 0, 6 do
			local t = j / 6
			local a = 0.78 - i * 0.15 - 0.34 * t
			local x, y, z = on(a, 0.45 - (0.15 + 0.02 * (i % 3)) * t, 0.09 + 0.05 * sin(t * PI) - 0.04 * t * t)
			table.insert(pts, { x, y, z })
		end
		s.cap:tube(pts, function(t)
			return 0.06 * (1 - 0.85 * t ^ 1.6)
		end, 6, 0.7)
	end
end
function HAIR.quiff(s, on)
	cap(s.cap, on, line, function(a, t)
		return 0.01 + min(1, t * 3) * (0.02 + 0.05 * t + 0.014 * locks(a, t, 9, 2))
	end, 60, 11)
	-- Tupé: mechones que suben desde la frente y caen hacia atrás
	for i = -4, 4 do
		local x = i * 0.062
		local lean = i * 0.012
		local pts = {}
		for j = 0, 9 do
			local t = j / 9
			table.insert(pts, { x * (1 - 0.2 * t) + lean * t, 0.3 + 0.36 * sin(t * 2.1) - 0.05 * abs(i) * 0.25, -0.36 - 0.1 * sin(t * PI) + 0.62 * t ^ 1.5 })
		end
		s.cap:tube(pts, function(t)
			return 0.085 * (1 - 0.72 * t) + 0.008 * (i % 2)
		end, 8, 0.8)
	end
end
function HAIR.curly(s, on)
	cap(s.cap, on, line, function()
		return 0.07
	end, 32, 8)
	-- Rizos repartidos en espiral de Fibonacci
	local n = 74
	for i = 1, n do
		local t = (i - 0.5) / n
		local a = (i * 2.39996) % (PI * 2) - PI
		local y0 = line(a) + 0.03
		local y = y0 + (CROWN - y0) * (1 - (1 - t) ^ 1.3)
		local x, yy, z = on(a, y, 0.09 + 0.03 * (i % 3))
		s.cap:ellipsoid(CF(x, yy, z) * ANG(i, i * 2, 0), 0.115, 0.1, 0.11, 6)
	end
end
function HAIR.mohawk(s, on)
	cap(s.cap, on, line, function()
		return 0.014
	end, 40, 9)
	for i = 0, 10 do
		local t = i / 10
		local g = -0.75 + 2.35 * t
		local base = CF(0, 0.02, 0.03) * ANG(g, 0, 0)
		local pts = {}
		local len = 0.3 * sin(0.35 + t * 2.4) + 0.1
		for j = 0, 4 do
			local q = j / 4
			local p = base * Vector3.new(0, 0.42 + len * q, 0.1 * q * q)
			table.insert(pts, { p.X, p.Y, p.Z })
		end
		s.cap:tube(pts, function(q)
			return 0.1 * (1 - q) ^ 0.7 + 0.006
		end, 8, 1.1, { 0, 0, 1 })
	end
end
local function sleek(s: Set, on: Skin, thick: number)
	cap(s.cap, on, line, function(a, t)
		return 0.01 + min(1, t * 3) * (thick - 0.01 + 0.03 * t + 0.012 * locks(a, t, 13, 1.4) + 0.02 * max(0, cos(a)) * sin(t * PI))
	end, 72, 12)
end
-- Flequillo ladeado
local function fringe(s: Set, on: Skin, dir: number)
	for i = 0, 6 do
		local pts = {}
		for j = 0, 7 do
			local t = j / 7
			local a = dir * (-0.25 + i * 0.07 + (0.55 + i * 0.09) * t)
			local y = 0.47 - 0.05 * i - (0.2 + 0.03 * i) * t ^ 1.6
			local x, yy, z = on(a, y, 0.075 - 0.02 * t)
			table.insert(pts, { x, yy, z })
		end
		s.cap:tube(pts, function(t)
			return 0.055 * (1 - 0.8 * t ^ 2)
		end, 6, 0.6)
	end
end
function HAIR.long(s, on)
	sleek(s, on, 0.045)
	fringe(s, on, 1)
	curtain(s.fall, on, 1.22, 0.16, -1.12, 0.09, 0.1, 0.04)
end
function HAIR.bob(s, on)
	sleek(s, on, 0.05)
	fringe(s, on, -1)
	curtain(s.cap, on, 1.12, 0.16, -0.5, 0.1, 0.16, 0.12)
end
function HAIR.ponytail(s, on)
	sleek(s, on, 0.03)
	s.tie:torus(CF(0, 0.2, 0.55) * ANG(1.15, 0, 0), 0.075, 0.032, 14, 6)
	for i = -2, 2 do
		local pts = {}
		for j = 0, 10 do
			local t = j / 10
			table.insert(pts, { i * 0.05 * sin(t * PI * 0.9 + 0.2) + 0.02 * sin(t * 6 + i), 0.2 + 0.1 * sin(t * PI * 0.55) * (1 - t) - 1.1 * t ^ 1.5, 0.5 + 0.26 * sin(t * 1.9) + 0.02 * abs(i) })
		end
		s.fall:tube(pts, function(t)
			return 0.03 + 0.085 * sin(min(1, t * 1.5 + 0.12) * PI * 0.55) * (1 - t ^ 3 * 0.92)
		end, 8)
	end
end
function HAIR.bun(s, on)
	sleek(s, on, 0.032)
	local c = CF(0, 0.5, 0.34) * ANG(0.75, 0, 0)
	s.tie:torus(c * CF(0, -0.02, 0), 0.13, 0.03, 16, 6)
	for i = 0, 6 do
		s.cap:torus(c * ANG(0, i * 0.9, 0) * CF(0.045, 0.1, 0) * ANG(0.5, 0, 0.35), 0.115, 0.07, 16, 7)
	end
	s.cap:ellipsoid(c * CF(0, 0.1, 0), 0.16, 0.14, 0.16, 12)
end
function HAIR.braids(s, on)
	sleek(s, on, 0.034)
	for i = 0, 11 do
		local t = i / 11
		local x, y, z = 0.37 + 0.09 * sin(t * PI * 0.7), -0.14 - 0.95 * t, 0.2 - 0.36 * t ^ 0.7
		local w = 0.092 * (1 - 0.35 * t)
		s.fall:ellipsoid(CF(x, y, z) * ANG(0, 0, if i % 2 == 0 then 0.6 else -0.6), w * 1.15, w * 0.72, w, 9)
	end
	s.tie:torus(CF(0.4, -1.12, -0.16), 0.045, 0.022, 10, 5)
	s.fall:ellipsoid(CF(0.4, -1.2, -0.16), 0.05, 0.09, 0.05, 8)
	mirror({ fall = s.fall, tie = s.tie })
end

local function beard(): Set
	local s = set()
	local h = HEAD.m
	local on = scalp(h)
	local up = sp({ { 0, -0.35 }, { 0.16, -0.345 }, { 0.3, -0.24 }, { 0.8, -0.2 }, { 1.15, -0.05 }, { 1.45, 0.02 } })
	s.hair:panel(40, 9, function(u, v)
		local a = -1.45 + 2.9 * u
		local top = up(abs(a))
		local y = -0.6 + (top + 0.6) * v
		local x, _, z = on(a, max(y, -0.56), 0.035 + 0.03 * sin(v * PI) * cos(a * 0.8) + 0.012 * locks(a, v, 12, 2) + (if y < -0.4 then 0.03 else 0))
		return x, y - 0.06 * max(0, cos(a)) * (1 - v) ^ 2, z - relief(h, x, y) * max(0, cos(a)) * 0.8
	end, function(u, v)
		local a = -1.45 + 2.9 * u
		local top = up(abs(a))
		local y = -0.58 + (top + 0.58) * v
		local x, _, z = on(a, max(y, -0.55), -0.03)
		return x, y, z
	end, 70)
	return s
end
local function moustache(): Set
	local s = set()
	local h = HEAD.m
	for k = 0, 2 do
		local pts = {}
		for j = 0, 9 do
			local t = j / 9
			local x = 0.006 + 0.24 * t
			local y = -0.214 - 0.05 * sin(t * 2.3) + 0.1 * t ^ 3 - k * 0.014 * (1 - t)
			table.insert(pts, { x, y, faceZ(h, min(x, 0.2), max(y, -0.26)) - 0.016 + 0.02 * t })
		end
		s.hair:tube(pts, function(t)
			return 0.034 * (1 - t) ^ 0.6 + 0.004
		end, 7)
	end
	mirror(s)
	return s
end

------------------------------------------------------------------ cascos y gorras
local HELMET: { [string]: () -> Set } = {}
local function shell(shape: Shape, on: Skin, low: (number) -> number, off: number, nu: number, nv: number)
	shape:grid(nu, nv + 2, function(i, j)
		local a = -PI + i / nu * PI * 2
		local y0 = low(a)
		if j == 0 then
			return on(a, y0 + 0.01, 0.03)
		end
		local t = max(0, (j - 1) / (nv + 1))
		local y = y0 + (CROWN - y0) * (1 - (1 - t) ^ 2)
		return on(a, y, off)
	end)
	shape:close(true, 70)
end
local function edge(shape: Shape, on: Skin, low: (number) -> number, off: number, r: number)
	local pts = {}
	for i = 0, 56 do
		local a = -PI + i / 56 * PI * 2
		local x, y, z = on(a, low(a), off)
		table.insert(pts, { x, y, z })
	end
	shape:tube(pts, r, 6)
end
-- Franja de proa a popa por lo alto del casco
local function crest(shape: Shape, on: Skin, half: number, off: number, front: number, back: number, x0: number?)
	shape:sheet(26, 2, function(u, v)
		local g = u * 2 - 1
		local a = if g < 0 then 0 else PI
		local y0 = if g < 0 then front else back
		local y = y0 + (CROWN - y0) * (1 - abs(g) ^ 2)
		local _, yy, z = on(a, y, off)
		return (x0 or 0) + (v * 2 - 1) * half, yy, z
	end, 0)
end
local JET = sp({ { 0, 0.25 }, { 0.75, 0.22 }, { 1.05, 0.02 }, { 1.2, -0.3 }, { 1.7, -0.4 }, { PI, -0.4 } })
local function jet(a: number): number
	return JET(abs(a))
end
local function jetBase(s: Set, on: Skin)
	shell(s.shell, on, jet, 0.13, 64, 14)
	edge(s.black, on, jet, 0.125, 0.026)
	-- Correa y broches
	local strap = {}
	for i = 0, 12 do
		local a = (i / 12 * 2 - 1) * 1.45
		table.insert(strap, { 0.41 * sin(a), -0.3 - 0.33 * cos(a) ^ 0.8, 0.02 - 0.22 * cos(a) })
	end
	s.black:tube(strap, 0.028, 5, 1.6, { 0, 0, 1 })
	for _, sx in { -1, 1 } do
		local x, y, z = on(sx * 1.35, 0.06, 0.13)
		s.steel:cylinder(CF(x, y, z) * ANG(0, -sx * 0.22, PI / 2), 0.045, 0.03, 12, 0.01)
	end
end
function HELMET.open(): Set
	local s = set()
	local on = scalp(HEAD.m)
	jetBase(s, on)
	crest(s.stripe, on, 0.075, 0.137, 0.27, -0.38)
	-- Visera de sol
	s.stripe:panel(14, 5, function(u, v)
		local a = (u * 2 - 1) * 1.05
		local x, y, z = on(a, 0.29, 0.13)
		return x * (1 + 0.05 * v), y + 0.02 - 0.06 * v, z - 0.24 * v * cos(a) ^ 0.7
	end, function(u, v)
		local a = (u * 2 - 1) * 1.05
		local x, y, z = on(a, 0.29, 0.13)
		return x * (1 + 0.05 * v), y - 0.005 - 0.06 * v, z - 0.23 * v * cos(a) ^ 0.7
	end)
	return s
end
function HELMET.pizza(): Set
	local s = set()
	local on = scalp(HEAD.m)
	jetBase(s, on)
	-- Borde de corteza y rodajas de pepperoni
	edge(s.crust, on, function(a)
		return jet(a) + 0.03 + 0.012 * sin(a * 11)
	end, 0.14, 0.06)
	for i = 1, 17 do
		local a = (i * 2.39996) % (PI * 2) - PI
		local y0 = jet(a) + 0.16
		local y = y0 + (CROWN - y0) * (1 - (1 - (i - 0.3) / 17) ^ 1.4)
		local x, yy, z = on(a, y, 0.13)
		local x2, y2, z2 = on(a, y, 0.2)
		local n = Vector3.new(x2 - x, y2 - yy + 0.02, z2 - z).Unit
		local up = CFrame.lookAt(Vector3.new(x, yy, z), Vector3.new(x, yy, z) + n) * ANG(-PI / 2, 0, 0)
		s.stripe:lathe(up, { { 0, -0.02 }, { 0.085, -0.02 }, { 0.092, 0.008 }, { 0.072, 0.02 }, { 0, 0.012 } }, 14, 45)
	end
	return s
end
function HELMET.full(): Set
	local s = set()
	local on = scalp(HEAD.m)
	-- Calota: despeja el visor por delante
	local open = sp({ { 0, 0.25 }, { 0.8, 0.235 }, { 1.15, 0.12 }, { 1.3, -0.06 }, { PI, -0.06 } })
	shell(s.shell, on, function(a)
		return open(abs(a))
	end, 0.16, 72, 12)
	-- Mentonera y nuca
	local out = sp({ { 0, 0.3 }, { 0.6, 0.25 }, { 1.2, 0.165 }, { PI, 0.16 } })
	local rim = sp({ { 0, -0.17 }, { 0.8, -0.15 }, { 1.25, -0.06 }, { PI, -0.06 } })
	local function jaw(u: number, v: number, inset: number): (number, number, number)
		local a = -PI + u * PI * 2
		local y1 = rim(abs(a))
		local y0 = -0.6 + 0.06 * abs(sin(a))
		local y = y0 + (y1 - y0) * v
		local x, _, z = on(a, max(y, -0.3), out(abs(a)) - 0.07 * (1 - v) ^ 2 - inset)
		return x, y, z
	end
	s.shell:panel(72, 9, function(u, v)
		return jaw(u, v, 0)
	end, function(u, v)
		return jaw(u, v, 0.09)
	end, 60)
	-- Goma del hueco, toma de aire y pantalla
	edge(s.black, on, function(a)
		return open(abs(a)) + 0.005
	end, 0.155, 0.018)
	s.black:box(CF(0, -0.36, -0.68) * ANG(0.12, 0, 0), 0.3, 0.1, 0.05, 0.02, 2)
	for _, sx in { -1, 1 } do
		s.black:box(CF(sx * 0.3, -0.38, -0.6) * ANG(0.1, -sx * 0.5, 0), 0.13, 0.07, 0.05, 0.02, 1)
		local x, y, z = on(sx * 1.32, 0.03, 0.17)
		s.black:cylinder(CF(x, y, z) * ANG(0, -sx * 0.25, PI / 2), 0.085, 0.04, 16, 0.012)
	end
	s.visor:sheet(24, 6, function(u, v)
		local a = (u * 2 - 1) * 1.28
		local lo, hi = rim(abs(a)) - 0.015, open(abs(a)) + 0.03
		local y = lo + (hi - lo) * v
		return on(a, y, 0.172 + 0.055 * cos(a * 0.9) * (1 - v * 0.6))
	end, 0)
	-- Franja y alerón
	crest(s.stripe, on, 0.05, 0.168, 0.29, -0.03, 0.1)
	crest(s.stripe, on, 0.05, 0.168, 0.29, -0.03, -0.1)
	s.shell:panel(14, 4, function(u, v)
		local q = u * 2 - 1
		return q * 0.28, 0.47 + 0.06 * v - 0.1 * q * q, 0.46 + 0.24 * v
	end, function(u, v)
		local q = u * 2 - 1
		return q * 0.28, 0.4 + 0.1 * v - 0.1 * q * q, 0.46 + 0.22 * v
	end)
	return s
end
function HELMET.cap(): Set
	local s = set()
	local on = scalp(HEAD.m)
	local low = function(a: number): number
		return 0.17 + 0.02 * cos(a)
	end
	shell(s.shell, on, low, 0.06, 60, 11)
	edge(s.black, on, low, 0.052, 0.014)
	-- Costuras de los gajos y botón
	for k = 0, 2 do
		local pts = {}
		for i = 0, 20 do
			local g = i / 10 - 1
			local a = k * PI / 3 + (if g < 0 then 0 else PI)
			local y = 0.2 + (CROWN - 0.2) * (1 - g * g)
			if a > PI then
				a -= PI * 2
			end
			local x, yy, z = on(a, y, 0.061)
			table.insert(pts, { x, yy, z })
		end
		s.black:tube(pts, 0.006, 4)
	end
	s.shell:ellipsoid(CF(0, 0.57, 0.05), 0.035, 0.02, 0.035, 10)
	-- Visera curva
	local function bill(u: number, v: number, dy: number): (number, number, number)
		local a = (u * 2 - 1) * 1.15
		local x, y, z = on(a, 0.18, 0.045)
		local reach = 0.42 * max(0, cos(a * 1.25)) ^ 0.5
		return x * (1 + 0.06 * v), y + dy - 0.05 * v - 0.12 * sin(a) ^ 2 * v, z - reach * v
	end
	s.shell:panel(20, 6, function(u, v)
		return bill(u, v, 0.016)
	end, function(u, v)
		return bill(u, v, -0.016)
	end)
	-- Parche frontal
	s.stripe:sheet(10, 6, function(u, v)
		local a = (u * 2 - 1) * 0.5
		return on(a, 0.235 + 0.15 * v * (1 - 0.3 * (u * 2 - 1) ^ 2), 0.066)
	end, 0)
	return s
end
function HELMET.crown(): Set
	local s = set()
	local n = 60
	local function wall(u: number, v: number, r: number): (number, number, number)
		local a = u * PI * 2
		local spike = 0.13 + 0.24 * (0.5 + 0.5 * cos(a * 6)) ^ 1.6
		local rr = r + 0.03 * v
		return rr * sin(a) * 0.92, 0.29 + spike * v, 0.04 - rr * cos(a)
	end
	s.shell:grid(n, 8, function(i, j)
		if j <= 3 then
			return wall(i / n, j / 3, 0.47)
		elseif j <= 7 then
			return wall(i / n, 1 - (j - 4) / 3, 0.44)
		end
		return wall(i / n, 0, 0.47)
	end)
	s.shell:close(true, 40)
	s.shell:torus(CF(0, 0.3, 0.04), 0.465, 0.028, 40, 7)
	for i = 0, 5 do
		local a = i / 6 * PI * 2
		s.shell:ellipsoid(CF(0.46 * sin(a), 0.68, 0.04 - 0.5 * cos(a)), 0.04, 0.04, 0.04, 10)
		local b = a + PI / 6
		s.stripe:ellipsoid(CF(0.45 * sin(a), 0.4, 0.04 - 0.49 * cos(a)) * ANG(0, -a, 0), 0.045, 0.06, 0.022, 10)
		s.stripe:ellipsoid(CF(0.44 * sin(b), 0.36, 0.04 - 0.48 * cos(b)) * ANG(0, -b, 0), 0.026, 0.026, 0.018, 8)
	end
	return s
end
function HELMET.chef(): Set
	local s = set()
	local at = CF(0, 0, 0.04)
	s.shell:lathe(at, { { 0.4, 0.2 }, { 0.475, 0.2 }, { 0.48, 0.24 }, { 0.47, 0.5 }, { 0.4, 0.52 } }, 32, 40)
	-- Copa plisada
	s.shell:grid(72, 10, function(i, j)
		local a = i / 72 * PI * 2
		local t = j / 10
		local r = (0.44 + 0.22 * sin(min(1, t * 1.35) * PI * 0.62)) * (if t > 0.72 then math.sqrt(max(0, 1 - ((t - 0.72) / 0.28) ^ 2)) else 1)
		r += 0.025 * abs(sin(a * 9)) * sin(t * PI)
		return r * sin(a), 0.47 + 0.52 * t ^ 0.9 + 0.02 * sin(a * 3) * t, 0.04 + r * cos(a) + 0.05 * t
	end)
	s.shell:close(false, 60)
	return s
end

------------------------------------------------------------------ torso y ropa
local TORSO = {
	m = column({ { -0.86, 0.47, 0.27, 0.27, 2.6 }, { -0.8, 0.505, 0.3, 0.3, 2.6 }, { -0.55, 0.505, 0.31, 0.3, 2.6 }, { -0.2, 0.56, 0.34, 0.325, 2.6 }, { 0.15, 0.655, 0.375, 0.36, 2.7 }, { 0.4, 0.71, 0.355, 0.36, 2.7 }, { 0.53, 0.68, 0.3, 0.335, 2.5 }, { 0.64, 0.5, 0.245, 0.29, 2.3 }, { 0.76, 0.27, 0.2, 0.235, 2.1 }, { 0.8, 0.235, 0.18, 0.225, 2 } }),
	f = column({ { -0.86, 0.47, 0.27, 0.29, 2.5 }, { -0.8, 0.5, 0.295, 0.32, 2.5 }, { -0.5, 0.425, 0.265, 0.265, 2.4 }, { -0.2, 0.44, 0.285, 0.27, 2.4 }, { 0.12, 0.535, 0.385, 0.31, 2.5 }, { 0.28, 0.58, 0.375, 0.325, 2.5 }, { 0.42, 0.62, 0.315, 0.32, 2.5 }, { 0.53, 0.6, 0.265, 0.3, 2.4 }, { 0.64, 0.42, 0.215, 0.26, 2.2 }, { 0.76, 0.22, 0.175, 0.205, 2 }, { 0.8, 0.195, 0.16, 0.195, 2 } }),
}
-- Tela: pliegues suaves en la cintura y bajo las axilas
local function torso(sex: string): Skin
	local rows = (TORSO :: any)[sex]
	return function(a, y, off)
		local w, f, b, e = rows(y)
		local waist, pit = exp(-((y + 0.5) / 0.2) ^ 2), exp(-((y - 0.2) / 0.2) ^ 2) * sin(a) ^ 4
		local fold = 0.012 * waist * sin(a * 5 + y * 17) + 0.014 * pit * sin(y * 26 + a * 3)
		local x, z = ring(w, f, b, e, a, (off or 0) + fold)
		return x, y, z
	end
end
local function band(shape: Shape, on: Skin, y0: number, y1: number, off: number, a0: number?, a1: number?, nu: number?)
	local from, to = a0 or -PI, a1 or PI
	local n = nu or 28
	shape:grid(n, 5, function(i, j)
		local a = from + (to - from) * i / n
		local o = if j == 0 or j == 5 then -0.01 else off
		local t = if j <= 1 then 0 elseif j >= 4 then 1 else (j - 1) / 3
		return on(a, y0 + (y1 - y0) * t, o)
	end)
	shape:close(false, 45)
end
local function buildTorso(sex: string): Set
	local s = set()
	local on = torso(sex)
	local ys = { -0.86, -0.78, -0.7, -0.62, -0.54, -0.46, -0.37, -0.26, -0.13, 0, 0.12, 0.22, 0.31, 0.4, 0.49, 0.57, 0.64, 0.7, 0.75, 0.8 }
	s.top:grid(32, #ys - 1, function(i, j)
		return on(-PI + i / 32 * PI * 2, ys[j + 1])
	end)
	s.top:close(false, 80)
	-- Dobladillo y cuello redondo
	band(s.top, on, -0.87, -0.8, 0.022)
	local w, f, b = (TORSO :: any)[sex](0.77)
	local neck = {}
	for i = 0, 28 do
		local a = i / 28 * PI * 2
		local x, z = ring(w, f, b, 2, a, 0.004)
		table.insert(neck, { x, 0.785 - 0.045 * cos(a), z })
	end
	s.trim:tube(neck, 0.034, 7, 1.2)
	return s
end

local WEAR: { [string]: (Set, Skin, string) -> () } = {}
function WEAR.stripes(s, on)
	band(s.trim, on, 0.02, 0.14, 0.014)
	band(s.trim, on, -0.34, -0.22, 0.014)
end
function WEAR.zip(s, on, sex)
	-- Cremallera, solapas del cuello alto y costuras de hombro
	local pts = {}
	for i = 0, 20 do
		local _, y, z = on(0, -0.84 + 1.58 * i / 20, 0.012)
		table.insert(pts, { 0, y, z })
	end
	s.trim:tube(pts, 0.018, 6, 0.6, { 0, 0, 1 })
	s.trim:box(CF(0, 0.6, pts[19][3] - 0.02), 0.035, 0.09, 0.02, 0.008, 1)
	local w, f, b = (TORSO :: any)[sex](0.72)
	s.top:panel(40, 3, function(u, v)
		local a = 0.12 + (PI * 2 - 0.24) * u
		local x, z = ring(w, f, b, 2, a, 0.035 - 0.02 * v)
		return x, 0.7 + 0.2 * v, z
	end, function(u, v)
		local a = 0.12 + (PI * 2 - 0.24) * u
		local x, z = ring(w, f, b, 2, a, 0.005 - 0.02 * v)
		return x, 0.7 + 0.2 * v, z
	end)
	for _, sx in { -1, 1 } do
		local seam = {}
		for i = 0, 10 do
			local t = i / 10
			local x, y, z = on(sx * (0.35 + 0.5 * t), 0.56 - 0.1 * t, 0.01)
			table.insert(seam, { x, y, z })
		end
		s.dark:tube(seam, 0.009, 4)
		local pocket = {}
		for i = 0, 5 do
			local x, y, z = on(sx * (0.62 + 0.06 * i), -0.42 + 0.05 * i, 0.008)
			table.insert(pocket, { x, y, z })
		end
		s.trim:tube(pocket, 0.012, 5)
	end
end
function WEAR.buttons(s, on, sex)
	-- Tapeta doble y botones
	local pts = {}
	for i = 0, 18 do
		local x, y, z = on(0.17, -0.84 + 1.5 * i / 18, 0.006)
		table.insert(pts, { x, y, z })
	end
	s.dark:tube(pts, 0.007, 4)
	for i = 0, 4 do
		for _, sx in { -1, 1 } do
			local x, y, z = on(sx * 0.27, 0.42 - i * 0.24, 0.012)
			s.trim:lathe(CF(x, y, z) * ANG(-PI / 2, 0, 0), { { 0, -0.01 }, { 0.032, -0.01 }, { 0.032, 0.006 }, { 0.022, 0.014 }, { 0, 0.008 } }, 12, 40)
		end
	end
	local w, f, b = (TORSO :: any)[sex](0.74)
	for _, sx in { -1, 1 } do
		s.top:panel(14, 3, function(u, v)
			local a = sx * (0.1 + 2.9 * u)
			local x, z = ring(w, f, b, 2, a, 0.03 + 0.05 * v)
			return x, 0.86 - 0.13 * v, z
		end, function(u, v)
			local a = sx * (0.1 + 2.9 * u)
			local x, z = ring(w, f, b, 2, a, 0.005 + 0.05 * v)
			return x, 0.84 - 0.12 * v, z
		end)
	end
end
function WEAR.hood(s, on)
	-- Capucha caída sobre la espalda, cordones y bolsillo canguro
	s.top:panel(26, 8, function(u, v)
		local a = PI + (u * 2 - 1) * 2.1
		local r = 0.27 + 0.17 * sin(v * PI * 0.9)
		return r * sin(a) * 1.05, 0.84 - 0.5 * v ^ 1.2 * (0.45 + 0.55 * max(0, -cos(a))) + 0.06 * sin(v * PI), 0.03 - r * cos(a) * (1 + 0.35 * v)
	end, function(u, v)
		local a = PI + (u * 2 - 1) * 2.1
		local r = 0.21 + 0.1 * sin(v * PI * 0.9)
		return r * sin(a) * 1.05, 0.82 - 0.5 * v ^ 1.2 * (0.45 + 0.55 * max(0, -cos(a))) + 0.02 * sin(v * PI), 0.03 - r * cos(a) * (1 + 0.35 * v)
	end, 60)
	for _, sx in { -1, 1 } do
		local x, y, z = on(sx * 0.24, 0.64, 0.02)
		local x2, y2, z2 = on(sx * 0.2, 0.3, 0.02)
		s.trim:tube({ { x, y, z }, { x2 * 1.05, 0.45, z2 }, { x2, y2, z2 } }, 0.012, 5)
	end
	band(s.top, on, -0.66, -0.3, 0.03, -0.72, 0.72, 20)
end
function WEAR.apron(s, on)
	-- Peto, tirantes y falda del delantal
	s.apron:panel(18, 14, function(u, v)
		local wide = if v > 0.62 then 0.6 - (v - 0.62) * 0.55 else 1.25 - v * 0.8
		return on((u * 2 - 1) * wide, -0.8 + 1.22 * v, 0.03)
	end, function(u, v)
		local wide = if v > 0.62 then 0.6 - (v - 0.62) * 0.55 else 1.25 - v * 0.8
		return on((u * 2 - 1) * wide, -0.8 + 1.22 * v, 0.008)
	end, 60)
	s.apron:panel(16, 5, function(u, v)
		local q = u * 2 - 1
		return q * 0.46, -0.78 - 0.62 * v, -0.36 - 0.07 * v + 0.1 * q * q + 0.012 * sin(q * 9) * v
	end, function(u, v)
		local q = u * 2 - 1
		return q * 0.46, -0.78 - 0.62 * v, -0.34 - 0.07 * v + 0.1 * q * q + 0.012 * sin(q * 9) * v
	end)
	for _, sx in { -1, 1 } do
		local pts = {}
		for i = 0, 10 do
			local t = i / 10
			local x, y, z = on(sx * (0.44 + 0.75 * t), 0.4 + 0.3 * sin(t * 1.7), 0.02)
			table.insert(pts, { x, y, z })
		end
		s.apron:tube(pts, 0.035, 5, 0.35, { 0, 0, 1 })
	end
	band(s.apron, on, -0.5, -0.44, 0.02)
end

local function pelvis(sex: string): Set
	local s = set()
	local rows = if sex == "f" then column({ { -0.44, 0.1, 0.13, 0.15 }, { -0.38, 0.32, 0.24, 0.3, 2.4 }, { -0.24, 0.5, 0.3, 0.37, 2.5 }, { -0.06, 0.52, 0.31, 0.36, 2.5 }, { 0.16, 0.47, 0.29, 0.31, 2.5 }, { 0.36, 0.44, 0.26, 0.28, 2.5 } })
		else column({ { -0.44, 0.1, 0.14, 0.14 }, { -0.38, 0.32, 0.25, 0.27, 2.5 }, { -0.24, 0.49, 0.31, 0.34, 2.6 }, { -0.06, 0.5, 0.315, 0.335, 2.6 }, { 0.16, 0.485, 0.3, 0.3, 2.6 }, { 0.36, 0.47, 0.28, 0.28, 2.6 } })
	local function on(a: number, y: number, off: number?): (number, number, number)
		local w, f, b, e = rows(y)
		local x, z = ring(w, f, b, e, a, (off or 0) + 0.008 * sin(a * 6 + y * 14) * exp(-((y + 0.2) / 0.15) ^ 2))
		return x, y, z
	end
	s.pants:grid(28, 8, function(i, j)
		return on(-PI + i / 28 * PI * 2, -0.44 + 0.8 * j / 8)
	end)
	s.pants:close(false, 80)
	-- Cinturón con hebilla, trabillas y bragueta
	band(s.belt, on, 0.1, 0.2, 0.024)
	local z = select(3, on(0, 0.15, 0.03))
	s.buckle:box(CF(0, 0.15, z), 0.15, 0.13, 0.03, 0.012, 2)
	s.belt:box(CF(0, 0.15, z - 0.008), 0.09, 0.075, 0.025, 0.006, 1)
	for _, a in { -2.4, -0.75, 0.75, 2.4 } do
		local x, y, zz = on(a, 0.15, 0.03)
		s.pants:box(CF(x, y, zz) * ANG(0, -a, 0), 0.045, 0.15, 0.03, 0.01, 1)
	end
	return s
end
local function skirt(): Set
	local s = set()
	local function at(u: number, v: number, inset: number): (number, number, number)
		local a = u * PI * 2
		local pleat = 0.05 * v * (abs(((u * 18) % 1) * 2 - 1) - 0.5)
		local r = 0.5 + 0.3 * v ^ 0.8 + pleat - inset
		return r * sin(a), 0.2 - 1.02 * v, -r * cos(a) * 0.82
	end
	s.pants:grid(72, 6, function(i, j)
		return at(i / 72, j / 6, 0)
	end)
	s.pants:close(false, 60)
	s.pants:grid(72, 6, function(i, j)
		return at(1 - i / 72, j / 6, 0.02)
	end)
	s.pants:close(false, 60)
	s.belt:torus(CF(0, 0.18, 0), 0.47, 0.04, 30, 6)
	return s
end

-- Miembro vertical: secciones { y, radio, desplazamiento z, aplastado }
local function limb(shape: Shape, rows: { { number } }, fold: number, seg: number?)
	local r, dz, flat = {}, {}, {}
	for i, q in rows do
		r[i], dz[i], flat[i] = { q[1], q[2] }, { q[1], q[3] or 0 }, { q[1], q[4] or 1 }
	end
	local R, Z, F = sp(r), sp(dz), sp(flat)
	local y0, y1 = rows[1][1], rows[#rows][1]
	local n, m = seg or 14, 10
	shape:grid(n, m, function(i, j)
		local a = i / n * PI * 2
		local y = y0 + (y1 - y0) * j / m
		local k = R(y) + fold * (sin(y * 23 + a * 2) + 0.6 * sin(y * 41 - a * 3)) * sin(j / m * PI)
		return k * sin(a) * F(y), y, Z(y) - k * cos(a)
	end)
	shape:close(true, 75)
end
local LIMB: { [string]: () -> Set } = {}
function LIMB.arm(): Set -- manga larga
	local s = set()
	limb(s.sleeve, { { -0.62, 0 }, { -0.6, 0.1 }, { -0.55, 0.158 }, { -0.42, 0.174 }, { -0.2, 0.18 }, { 0.05, 0.2 }, { 0.22, 0.214 }, { 0.34, 0.204 }, { 0.43, 0.165 }, { 0.485, 0.1 }, { 0.51, 0 } }, 0.007)
	return s
end
function LIMB.armshort(): Set
	local s = set()
	limb(s.skin, { { -0.59, 0 }, { -0.57, 0.09 }, { -0.52, 0.135 }, { -0.42, 0.147 }, { -0.2, 0.158 }, { 0.05, 0.17 }, { 0.2, 0.17 } }, 0)
	limb(s.sleeve, { { -0.14, 0.17 }, { -0.12, 0.218 }, { 0.1, 0.216 }, { 0.22, 0.22 }, { 0.34, 0.206 }, { 0.43, 0.166 }, { 0.485, 0.1 }, { 0.51, 0 } }, 0.006)
	s.trim:torus(CF(0, -0.11, 0), 0.208, 0.016, 16, 5)
	return s
end
function LIMB.forearm(): Set
	local s = set()
	limb(s.sleeve, { { -0.42, 0.1 }, { -0.4, 0.142 }, { -0.2, 0.155 }, { 0.1, 0.168 }, { 0.32, 0.166 }, { 0.45, 0.145 }, { 0.53, 0.09 }, { 0.55, 0 } }, 0.008)
	s.trim:lathe(CF(0, 0, 0), { { 0.09, -0.46 }, { 0.142, -0.46 }, { 0.152, -0.43 }, { 0.152, -0.36 }, { 0.1, -0.33 } }, 18, 45)
	limb(s.skin, { { -0.56, 0.06 }, { -0.5, 0.09 }, { -0.4, 0.094 } }, 0, 14)
	return s
end
function LIMB.forearmshort(): Set
	local s = set()
	limb(s.skin, { { -0.56, 0.07 }, { -0.45, 0.09, 0, 0.9 }, { -0.25, 0.108 }, { 0.05, 0.138 }, { 0.25, 0.143 }, { 0.4, 0.13 }, { 0.5, 0.09 }, { 0.53, 0 } }, 0)
	return s
end
-- Mano derecha: palma hacia el cuerpo (-X), dedos algo cerrados y pulgar adelante
local function hand(left: boolean, glove: boolean): Set
	local s = set()
	local fat = if glove then 1.16 else 1
	s.hand:box(CF(0, -0.03, 0), 0.105 * fat, 0.26, 0.235 * fat, 0.05, 2)
	s.hand:ellipsoid(CF(-0.02, -0.02, -0.07), 0.062 * fat, 0.1, 0.06 * fat, 8)
	for i = 0, 3 do
		local z = -0.088 + i * 0.058
		local len = ({ 0.19, 0.215, 0.2, 0.155 })[i + 1]
		local pts = {}
		for j = 0, 4 do
			local t = j / 4
			local bend = 0.25 + 1.35 * t
			table.insert(pts, { -0.005 - len * 0.62 * (1 - cos(bend * t)) * 1.3, -0.13 - len * sin(bend * t * 0.9) / 0.9, z * (1 + 0.06 * t) })
		end
		s.hand:tube(pts, function(t)
			return 0.0315 * fat * (1 - 0.2 * t) * (if t > 0.95 then 0.62 else 1)
		end, 6)
		s.hand:ellipsoid(CF(pts[5][1], pts[5][2], pts[5][3]), 0.024 * fat, 0.024 * fat, 0.024 * fat, 5)
	end
	s.hand:tube({ { -0.01, 0.03, -0.085 }, { -0.035, -0.02, -0.15 }, { -0.065, -0.085, -0.175 }, { -0.085, -0.14, -0.168 } }, function(t)
		return 0.043 * fat * (1 - 0.32 * t)
	end, 8)
	s.hand:ellipsoid(CF(-0.085, -0.14, -0.168), 0.03 * fat, 0.03 * fat, 0.03 * fat, 8)
	if glove then
		s.hand:lathe(CF(0, 0, 0), { { 0.09, 0.02 }, { 0.12, 0.05 }, { 0.15, 0.2 }, { 0.155, 0.24 }, { 0.1, 0.24 } }, 16, 45)
		s.black:torus(CF(0, 0.09, 0), 0.128, 0.018, 16, 6)
		s.black:box(CF(0.062, -0.06, 0), 0.03, 0.11, 0.2, 0.014, 2)
	else
		limb(s.hand, { { 0.04, 0.085, 0, 0.8 }, { 0.12, 0.088, 0, 0.88 }, { 0.2, 0.08 } }, 0, 12)
	end
	if left then
		for _, shape in s :: any do
			shape:reflect()
		end
	end
	return s
end
function LIMB.thigh(): Set
	local s = set()
	limb(s.pants, { { -0.73, 0 }, { -0.71, 0.11 }, { -0.65, 0.18 }, { -0.5, 0.2 }, { -0.3, 0.208 }, { 0, 0.235 }, { 0.3, 0.262 }, { 0.5, 0.262 }, { 0.62, 0.2 }, { 0.68, 0 } }, 0.007, 16)
	return s
end
function LIMB.thighshort(): Set
	local s = set()
	limb(s.skin, { { -0.72, 0 }, { -0.7, 0.1 }, { -0.64, 0.152 }, { -0.5, 0.166 }, { -0.35, 0.172 }, { 0, 0.2 }, { 0.1, 0.2 } }, 0, 14)
	limb(s.pants, { { -0.32, 0.18 }, { -0.3, 0.262 }, { 0, 0.262 }, { 0.3, 0.272 }, { 0.5, 0.262 }, { 0.62, 0.2 }, { 0.68, 0 } }, 0.007, 16)
	return s
end
function LIMB.thighbare(): Set
	local s = set()
	limb(s.skin, { { -0.72, 0 }, { -0.7, 0.1 }, { -0.64, 0.15 }, { -0.5, 0.162 }, { -0.35, 0.168 }, { 0, 0.2 }, { 0.3, 0.22 }, { 0.5, 0.2 }, { 0.6, 0 } }, 0, 18)
	return s
end
function LIMB.shin(): Set
	local s = set()
	limb(s.pants, { { -0.5, 0.13 }, { -0.48, 0.175 }, { -0.3, 0.168 }, { 0, 0.186, 0.02 }, { 0.28, 0.192, 0.01 }, { 0.45, 0.178 }, { 0.56, 0.12 }, { 0.6, 0 } }, 0.007, 14)
	return s
end
function LIMB.shinbare(): Set
	local s = set()
	limb(s.skin, { { -0.6, 0.085 }, { -0.45, 0.092 }, { -0.2, 0.125, 0.02 }, { 0.1, 0.165, 0.035 }, { 0.3, 0.152, 0.02 }, { 0.45, 0.14 }, { 0.55, 0.1 }, { 0.59, 0 } }, 0, 16)
	s.sock:lathe(CF(0, 0, 0), { { 0.08, -0.56 }, { 0.108, -0.56 }, { 0.112, -0.34 }, { 0.12, -0.3 }, { 0.09, -0.29 } }, 16, 45)
	return s
end

-- Zapatillas y botas. Suelo en y = -0.18
local function shoe(high: boolean): Set
	local s = set()
	local upper = Shape.pod({ { -0.6, -0.04, 0.13, 0.075, 0.1, 2.4 }, { -0.45, -0.02, 0.185, 0.12, 0.12, 2.5 }, { -0.25, 0.02, 0.18, 0.165, 0.16, 2.4 }, { -0.05, 0.05, 0.155, 0.2, 0.18, 2.4 }, { 0.12, 0.06, 0.15, 0.2, 0.2, 2.4 }, { 0.27, 0.04, 0.125, 0.18, 0.18, 2.4 } }, 0.13, 0.08)
	upper.draw(s.shoe, 7, 16)
	local sole = Shape.pod({ { -0.64, -0.13, 0.15, 0.045, 0.05, 3 }, { -0.42, -0.13, 0.21, 0.05, 0.05, 3 }, { -0.12, -0.13, 0.18, 0.055, 0.05, 3 }, { 0.15, -0.13, 0.175, 0.06, 0.05, 3 }, { 0.31, -0.13, 0.145, 0.06, 0.05, 3 } }, 0.15, 0.1)
	sole.draw(s.sole, 6, 12, 35)
	if high then
		s.shoe:lathe(CF(0, 0, 0.06), { { 0.1, 0.05 }, { 0.17, 0.06 }, { 0.172, 0.3 }, { 0.19, 0.58 }, { 0.185, 0.62 }, { 0.13, 0.62 } }, 20, 45)
		for _, y in { 0.2, 0.42 } do
			s.sole:torus(CF(0, y, 0.06), 0.18, 0.02, 20, 6, nil)
			s.lace:box(CF(0.18, y, 0.02), 0.03, 0.07, 0.08, 0.01, 1)
		end
	else
		-- Boca acolchada, lengüeta, cordones y puntera
		s.shoe:torus(CF(0, 0.2, 0.09) * ANG(-0.12, 0, 0), 0.118, 0.036, 14, 6)
		s.shoe:panel(4, 4, function(u, v)
			local q = u * 2 - 1
			return q * 0.07, 0.12 + 0.2 * v, -0.16 + 0.12 * v
		end, function(u, v)
			local q = u * 2 - 1
			return q * 0.07, 0.1 + 0.2 * v, -0.13 + 0.12 * v
		end)
		for i = 0, 4 do
			local z = -0.36 + i * 0.055
			local cy, _, up = upper.at(z)
			s.lace:tube({ { -0.075, cy + up * 0.94, z }, { 0, cy + up + 0.012, z + 0.012 }, { 0.075, cy + up * 0.94, z } }, 0.011, 5)
		end
		for _, sx in { -1, 1 } do
			s.lace:sheet(8, 1, function(u, v)
				local t = if sx > 0 then u else 1 - u
				local z = -0.16 + 0.26 * t
				local y = -0.03 + 0.09 * t + 0.045 * v
				return sx * (upper.x(z, y) + 0.004), y, z
			end, 0)
		end
	end
	return s
end

------------------------------------------------------------------ complementos
local ACCESSORY: { [string]: () -> Set } = {}
local function specs(shades: boolean): Set
	local s = set()
	local h = HEAD.m
	local z = faceZ(h, 0.17, 0.02) - 0.052
	local outline = {}
	for i = 0, 20 do
		local a = i / 20 * PI * 2
		table.insert(outline, { 0.17 + 0.115 * sign(cos(a)) * abs(cos(a)) ^ 0.75, 0.008 + (if shades then 0.092 else 0.085) * sign(sin(a)) * abs(sin(a)) ^ 0.75 })
	end
	local loop = {}
	for i, p in outline do
		loop[i] = { p[1], p[2], z + 0.35 * max(0, p[1] - 0.12) ^ 1.5 }
	end
	s.frame:tube(loop, if shades then 0.017 else 0.013, 6)
	s.lens:sheet(8, 6, function(u, v)
		local a = u * PI * 2
		local x = 0.17 - 0.11 * v * cos(a)
		return x, 0.008 + 0.085 * v * sin(a), z + 0.35 * max(0, x - 0.12) ^ 1.5
	end, 0)
	s.frame:tube({ { 0.285, 0.04, z + 0.03 }, { 0.37, 0.045, z + 0.12 }, { 0.425, 0.035, -0.02 }, { 0.42, 0.01, 0.07 }, { 0.41, -0.05, 0.12 } }, 0.013, 6, 1.4, { 0, 1, 0 })
	mirror(s)
	s.frame:tube({ { -0.062, 0.03, z }, { 0, 0.045, z - 0.012 }, { 0.062, 0.03, z } }, 0.012, 6)
	return s
end
function ACCESSORY.glasses(): Set
	return specs(false)
end
function ACCESSORY.shades(): Set
	return specs(true)
end
function ACCESSORY.headphones(): Set
	local s = set()
	local at = CF(0.47, -0.03, 0.03) * ANG(0, 0, -PI / 2)
	s.main:lathe(at, { { 0, -0.03 }, { 0.15, -0.03 }, { 0.16, 0 }, { 0.15, 0.06 }, { 0.09, 0.085 }, { 0, 0.085 } }, 22, 40)
	s.black:torus(at * CF(0, -0.05, 0), 0.115, 0.045, 20, 8)
	s.black:lathe(at, { { 0, 0.086 }, { 0.06, 0.086 }, { 0.055, 0.096 }, { 0, 0.096 } }, 16, 35)
	mirror(s)
	local band_ = {}
	for i = 0, 20 do
		local a = (i / 20 * 2 - 1) * 1.62
		table.insert(band_, { 0.5 * sin(a), 0.03 + 0.58 * cos(a), 0.03 })
	end
	s.black:tube(band_, 0.032, 6, 2.2, { 0, 0, 1 })
	return s
end
function ACCESSORY.moustache(): Set
	return moustache()
end
function ACCESSORY.scarf(): Set -- hueso: torso
	local s = set()
	for k = 0, 2 do
		local pts = {}
		for i = 0, 24 do
			local a = i / 24 * PI * 2
			local r = 0.27 + 0.02 * sin(a * 3 + k)
			table.insert(pts, { r * sin(a), 0.76 + k * 0.075 - 0.05 * cos(a) + 0.015 * sin(a * 5 + k * 2), 0.03 - r * cos(a) })
		end
		s.main:tube(pts, 0.075, 8)
	end
	local on = torso("m")
	s.main:panel(6, 12, function(u, v)
		local x, y, z = on(0.38 + (u - 0.5) * 0.36, 0.74 - 1.05 * v, 0.05 + 0.012 * sin(v * 11))
		return x, y, z
	end, function(u, v)
		return on(0.38 + (u - 0.5) * 0.36, 0.74 - 1.05 * v, 0.012)
	end, 60)
	for i = 0, 7 do
		local x, y, z = on(0.22 + i * 0.045, -0.31, 0.03)
		s.main:tube({ { x, y, z }, { x + 0.004, y - 0.1, z - 0.005 } }, 0.014, 4)
	end
	return s
end
function ACCESSORY.wings(): Set -- hueso: torso
	local s = set()
	-- Plumas en tres filas que se abren en abanico
	for row, cfg in { { 9, 1.15, 0.6 }, { 7, 0.78, 0.63 }, { 5, 0.46, 0.66 } } do
		for i = 0, cfg[1] - 1 do
			local t = i / (cfg[1] - 1)
			local bx, by = 0.16 + 0.95 * t * (1 - row * 0.12), 0.5 + 0.34 * sin(t * 2.4)
			local ang = -1.45 + 1.15 * t
			local len = cfg[2] * (0.72 + 0.28 * sin(t * PI * 0.75 + 0.5))
			local dx, dy = sin(ang + PI / 2 + 0.35) * 0.5, -cos(ang + PI / 2 - 0.9)
			local l = math.sqrt(dx * dx + dy * dy)
			dx, dy = dx / l, dy / l
			s.main:panel(6, 2, function(u, v)
				local w = 0.105 * sin(min(1, u * 1.15 + 0.12) * PI * 0.94) ^ 0.6
				local q = (v * 2 - 1) * w
				return bx + dx * len * u - dy * q, by + dy * len * u + dx * q, cfg[3] + 0.12 * t + 0.02 * q
			end, function(u, v)
				local w = 0.1 * sin(min(1, u * 1.15 + 0.12) * PI * 0.94) ^ 0.6
				local q = (v * 2 - 1) * w
				return bx + dx * len * u - dy * q, by + dy * len * u + dx * q, cfg[3] - 0.02 + 0.12 * t + 0.02 * q
			end)
		end
	end
	s.main:tube({ { 0.1, 0.42, 0.42 }, { 0.3, 0.66, 0.62 }, { 0.7, 0.85, 0.7 }, { 1.12, 0.72, 0.74 } }, function(t)
		return 0.075 - 0.035 * t
	end, 8)
	mirror(s)
	return s
end

local PACK: { [string]: () -> Set } = {}
local function straps(s: Set)
	local on = torso("m")
	for _, sx in { -1, 1 } do
		local pts = {}
		for i = 0, 18 do
			local t = i / 18
			local x, y, z
			if t < 0.7 then
				-- Por delante, del costado al hombro
				local q = t / 0.7
				x, y, z = on(sx * (0.95 - 0.4 * q), -0.45 + 1.02 * q, 0.022)
			else
				local q = (t - 0.7) / 0.3
				x, y, z = sx * (0.34 - 0.02 * q), 0.63 + 0.08 * sin(q * PI) - 0.12 * q, -0.22 + 0.66 * q
			end
			table.insert(pts, { x, y, z })
		end
		s.dark:tube(pts, 0.05, 6, 0.36, { 0, 0, 1 })
	end
end
function PACK.bag(): Set
	local s = set()
	s.main:box(CF(0, 0, 0.63), 0.98, 1.28, 0.5, 0.18, 4)
	s.main:box(CF(0, 0.46, 0.655), 1, 0.42, 0.53, 0.18, 4)
	s.dark:box(CF(0, -0.28, 0.88), 0.72, 0.52, 0.18, 0.08, 3)
	s.dark:box(CF(0, 0.27, 0.655), 0.99, 0.03, 0.52, 0.01, 1)
	s.steel:box(CF(0, -0.05, 0.98), 0.5, 0.025, 0.015, 0.006, 1)
	for _, sx in { -1, 1 } do
		s.dark:box(CF(sx * 0.52, -0.3, 0.63), 0.12, 0.5, 0.34, 0.05, 2)
		s.dark:box(CF(sx * 0.26, 0.08, 0.895), 0.075, 0.46, 0.03, 0.012, 1)
		s.steel:box(CF(sx * 0.26, -0.06, 0.915), 0.11, 0.08, 0.03, 0.012, 1)
	end
	s.dark:tube({ { -0.12, 0.64, 0.5 }, { -0.1, 0.75, 0.5 }, { 0.1, 0.75, 0.5 }, { 0.12, 0.64, 0.5 } }, 0.025, 6)
	straps(s)
	return s
end
function PACK.rocket(): Set
	local s = set()
	local at = CF(0, 0, 0.72)
	s.main:lathe(at, { { 0, -0.62 }, { 0.2, -0.62 }, { 0.26, -0.5 }, { 0.3, -0.1 }, { 0.3, 0.3 }, { 0.26, 0.52 } }, 24, 50)
	s.red:lathe(at, { { 0.262, 0.5 }, { 0.22, 0.68 }, { 0.12, 0.86 }, { 0.03, 0.95 }, { 0, 0.96 } }, 24, 50)
	s.red:torus(at * CF(0, 0.5, 0), 0.262, 0.024, 24, 6)
	s.dark:lathe(at, { { 0, -0.6 }, { 0.14, -0.62 }, { 0.2, -0.8 }, { 0.17, -0.8 }, { 0, -0.66 } }, 20, 40)
	s.flame:lathe(at, { { 0, -0.7 }, { 0.13, -0.78 }, { 0.09, -0.95 }, { 0, -1.12 } }, 14, 60)
	s.dark:lathe(at * CF(0, 0.16, 0.27) * ANG(PI / 2, 0, 0), { { 0, 0 }, { 0.11, 0 }, { 0.11, 0.05 }, { 0.085, 0.05 }, { 0.08, 0.03 }, { 0, 0.03 } }, 18, 35)
	for i = 0, 2 do
		s.red:plate(at * ANG(0, i / 3 * PI * 2, 0) * CF(0, 0, 0), { { 0.24, -0.1 }, { 0.5, -0.5 }, { 0.52, -0.78 }, { 0.42, -0.7 }, { 0.22, -0.52 } }, 0.06, 0.02)
	end
	straps(s)
	return s
end

------------------------------------------------------------------ caja de pizza (origen: centro de la base)
local function pizzaBox(): Set
	local s = set()
	s.box:box(CF(0, 0.14, 0), 1.96, 0.28, 1.96, 0.025, 1)
	s.box:box(CF(0, 0.3, 0), 2.02, 0.05, 2.02, 0.02, 1)
	s.dark:box(CF(0, 0.268, 0), 1.985, 0.012, 1.985, 0.004, 1)
	-- Solapa delantera, y estampado redondo de la tapa
	s.box:box(CF(0, 0.2, -1.01), 0.5, 0.2, 0.03, 0.012, 1)
	s.print:lathe(CF(0, 0.326, 0), { { 0.6, 0 }, { 0.72, 0 }, { 0.72, 0.004 }, { 0.6, 0.004 } }, 36, 35)
	s.print:lathe(CF(0, 0.326, 0), { { 0, 0.004 }, { 0.52, 0.004 }, { 0.52, 0 } }, 36, 35)
	for _, sx in { -1, 1 } do
		s.print:box(CF(sx * 0.985, 0.13, 0), 0.02, 0.09, 1.5, 0.004, 1)
	end
	return s
end

------------------------------------------------------------------ catálogo
People.head = {
	m = function()
		return buildHead("m")
	end,
	f = function()
		return buildHead("f")
	end,
}
function People.hair(item: string): Set
	local s = set()
	HAIR[item](s, scalp(HEAD.m))
	return s
end
People.beard = { full = beard }
People.helmet = HELMET
People.torso = {
	m = function()
		return buildTorso("m")
	end,
	f = function()
		return buildTorso("f")
	end,
}
function People.garment(item: string): Set -- garment_m_zip
	local p = string.split(item, "_")
	local s = set()
	WEAR[p[2]](s, torso(p[1]), p[1])
	return s
end
People.pelvis = {
	m = function()
		return pelvis("m")
	end,
	f = function()
		return pelvis("f")
	end,
	skirt = skirt,
}
People.limb = LIMB
function People.hand(item: string): Set -- hand_L_bare, hand_R_glove
	local p = string.split(item, "_")
	return hand(p[1] == "L", p[2] == "glove")
end
People.shoe = {
	low = function()
		return shoe(false)
	end,
	high = function()
		return shoe(true)
	end,
}
People.accessory = ACCESSORY
People.pack = PACK
People.pizzabox = { flat = pizzaBox }

return People
