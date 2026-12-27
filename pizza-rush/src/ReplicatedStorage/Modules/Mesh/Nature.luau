--!nonstrict
--!native
--!optimize 2
-- Árboles y plantas. Origen al pie del tronco, tamaño para escala 1 (ver Props.tree).
local Shape = require(script.Parent.Shape)
local Rng = require(script.Parent.Parent.Util.Rng)

local Nature = {}
type Shape = Shape.Shape
type Set = { [string]: Shape }
local CF = CFrame.new
local PI = math.pi
local sin, cos, _abs, max, min = math.sin, math.cos, math.abs, math.max, math.min
local V = Vector3.new

-- Cantidad de hojas: MeshController la baja en móviles
Nature.detail = 1

local function set(): Set
	return setmetatable({}, {
		__index = function(self: any, name: string)
			local s = Shape.new()
			rawset(self, name, s)
			return s
		end,
	}) :: any
end

-- Ruido suave en la esfera: bultos de follaje
local function lumps(x: number, y: number, z: number, seed: number): number
	return sin(x * 2.3 + seed) * sin(y * 2.7 + seed * 1.7) * sin(z * 2.1 + seed * 0.6) + 0.5 * sin(x * 5.1 + seed * 2) * sin(y * 4.7 + seed) * sin(z * 5.3 - seed)
end

-- Masa de follaje: volumen irregular cubierto de hojas sueltas que rompen la silueta
local function clump(body: Shape, leaves: { Shape }, rng: Rng.Rng, c: Vector3, r: Vector3, seed: number, count: number, size: number)
	local function radius(d: Vector3): number
		return 0.9 + 0.13 * lumps(d.X * 1.5, d.Y * 1.5, d.Z * 1.5, seed)
	end
	body:grid(14, 8, function(i, j)
		local u, v = i / 14 * PI * 2, -PI / 2 + j / 8 * PI
		local d = V(cos(u) * cos(v), sin(v), sin(u) * cos(v))
		local k = radius(d)
		return c.X + d.X * r.X * k, c.Y + d.Y * r.Y * k, c.Z + d.Z * r.Z * k
	end)
	body:close(true, 180)
	local n = math.floor(count * Nature.detail)
	local grow = size * (if Nature.detail < 1 then 1.35 else 1)
	for i = 1, n do
		local y = 1 - 2 * (i - 0.5) / n
		local a = i * 2.39996 + rng:range(-0.3, 0.3)
		local h = math.sqrt(max(0, 1 - y * y))
		local d = V(cos(a) * h, y, sin(a) * h)
		local k = radius(d) * rng:range(0.96, 1.07)
		local p = c + V(d.X * r.X, d.Y * r.Y, d.Z * r.Z) * k
		-- La hoja cuelga hacia fuera y abajo
		local side = d:Cross(V(rng:range(-1, 1), rng:range(-1, 1), rng:range(-1, 1)))
		side = if side.Magnitude < 0.05 then V(1, 0, 0) else side.Unit
		local along = (side:Cross(d) * rng:range(-1, 1) + d * rng:range(0.25, 0.75) + side * rng:range(-0.8, 0.8) + V(0, -0.35, 0)).Unit
		local across = along:Cross(d)
		across = if across.Magnitude < 0.05 then side else across.Unit
		local l = grow * rng:range(0.75, 1.25)
		leaves[i % #leaves + 1]:leaf(p.X - along.X * l * 0.3, p.Y - along.Y * l * 0.3, p.Z - along.Z * l * 0.3, along * l, across * l * 0.23, (d + V(0, 0.25, 0)).Unit, l * 0.08)
	end
end

local function trunk(p: Shape, points: { { number } }, r0: number, r1: number, sides: number, flare: number?)
	local n = #points
	p:tube(points, function(t)
		return r0 + (r1 - r0) * t + (flare or 0) * max(0, 1 - t * 6) ^ 2
	end, sides)
	return points[n]
end

local function round(variant: number): Set
	local s = set()
	local rng = Rng.new(500 + variant * 77)
	local h = 7.4
	local bend = rng:range(-0.5, 0.5)
	trunk(s.bark, { { 0, -0.3, 0 }, { 0.02, 0.6, 0 }, { bend * 0.3, 2.6, 0.1 }, { bend * 0.7, 5, -0.1 }, { bend, h + 0.6, 0 }, { bend, h + 2.4, 0.2 } }, 0.66, 0.26, 9, 0.6)
	-- Ramas principales hacia cada masa de hojas
	local masses = {
		{ V(bend, h + 3.4, 0), V(3.7, 3.1, 3.6) }, { V(2.9, h + 1.3, 1.3), V(2.6, 2.1, 2.5) }, { V(-2.7, h + 1.7, -1.3), V(2.7, 2.2, 2.6) },
		{ V(-0.9, h + 1.1, 2.7), V(2.4, 1.9, 2.3) }, { V(0.9, h + 1.9, -2.7), V(2.5, 2, 2.4) },
	}
	for i, m in masses do
		local c = m[1] + V(rng:range(-0.4, 0.4), rng:range(-0.4, 0.4), rng:range(-0.4, 0.4))
		local y0 = h - 2.6 + i * 0.35
		s.bark:tube({ { bend * 0.75, y0, 0 }, { bend + (c.X - bend) * 0.35, y0 + 1.3, c.Z * 0.35 }, { bend + (c.X - bend) * 0.8, c.Y - 0.5, c.Z * 0.8 } }, function(t)
			return 0.26 - 0.17 * t
		end, 6)
		clump(s.shade, if i == 1 then { s.leaf, s.leaf, s.light } else { s.leaf, s.light }, rng, c, m[2], variant * 3 + i, if i == 1 then 430 else 250, 0.92)
	end
	return s
end

local function pine(): Set
	local s = set()
	local rng = Rng.new(91)
	trunk(s.bark, { { 0, -3, 0 }, { 0, 0, 0 }, { 0.1, 8, 0 }, { 0, 19.4, 0 } }, 0.8, 0.12, 8, 0)
	-- Corazón oscuro para que no se vea el cielo entre las ramas
	s.shade:grid(12, 10, function(i, j)
		local a, t = i / 12 * PI * 2, j / 10
		local r = (3.1 * (1 - t) ^ 0.9 + 0.05) * (1 + 0.14 * sin(a * 3 + j * 2.1))
		return cos(a) * r, 3.4 + 15.6 * t - 0.5 * (1 - t), sin(a) * r
	end)
	s.shade:close(true, 60)
	-- Ramas caídas: un nervio con ramillas a los lados, cada piso girado respecto al anterior
	local tiers = 15
	for i = 0, tiers - 1 do
		local t = i / (tiers - 1)
		local y, r = 3.6 + 15 * t, 5.1 * (1 - t) ^ 0.82 + 0.5
		local n = 10 - math.floor(t * 4)
		local turn = i * 2.39996
		for k = 0, n - 1 do
			local a = turn + (k + rng:range(-0.3, 0.3)) / n * PI * 2
			local len = r * rng:range(0.8, 1.12)
			local dir, side = V(cos(a), 0, sin(a)), V(-sin(a), 0, cos(a))
			local lift = rng:range(-0.2, 0.2)
			local function rib(u: number): Vector3
				return dir * (0.2 + len * u) + V(0, y + lift + 0.5 * sin(u * PI) - len * 0.4 * u ^ 1.3, 0)
			end
			local shape = if (i + k) % 3 == 0 then s.light else s.leaf
			local twigs = math.floor((if t < 0.6 then 8 else 5) * (0.5 + 0.5 * Nature.detail))
			for j = 1, twigs do
				local u = 0.18 + 0.82 * j / twigs
				local p = rib(u)
				local ahead = (rib(min(1, u + 0.05)) - rib(u - 0.05)).Unit
				local l = len * 0.42 * (1.05 - u * 0.55) * rng:range(0.85, 1.15)
				for _, q in { -1, 1 } do
					local out = (side * q + ahead * 0.85 + V(0, -0.22, 0)).Unit
					shape:leaf(p.X, p.Y, p.Z, out * l, ahead * l * 0.24, (V(0, 1, 0) + dir * 0.45 + side * q * 0.25).Unit, 0.05)
				end
			end
			local tip, from = rib(1), rib(0.72)
			shape:leaf(from.X, from.Y, from.Z, (tip - from) * 1.5, side * len * 0.07, (V(0, 1, 0) + dir * 0.4).Unit, 0.04)
		end
	end
	for i = 0, 5 do
		local a = i * PI / 3
		s.light:leaf(0, 18.2, 0, V(cos(a) * 0.45, 1.7, sin(a) * 0.45), V(-sin(a), 0, cos(a)) * 0.25, V(cos(a), 0.4, sin(a)).Unit, 0.03)
	end
	return s
end

local function cypress(): Set
	local s = set()
	local rng = Rng.new(17)
	trunk(s.bark, { { 0, -0.2, 0 }, { 0, 1.5, 0 }, { 0, 4, 0 } }, 0.5, 0.35, 8, 0.25)
	local function r(y: number): number
		local t = (y - 1.6) / 16.4
		return 1.72 * sin(min(1, t * 2.4 + 0.16) * PI / 2) * (1 - max(0, t - 0.35) / 0.65) ^ 0.62
	end
	s.shade:grid(16, 18, function(i, j)
		local a, y = i / 16 * PI * 2, 1.6 + 16.4 * j / 18
		local k = max(0, r(y)) * (0.92 + 0.13 * sin(a * 5 + y * 0.9) * sin(y * 1.9 + a * 2))
		return cos(a) * k, y, sin(a) * k
	end)
	s.shade:close(true, 180)
	local n = math.floor(420 * Nature.detail)
	for i = 1, n do
		local y = 1.8 + 15.6 * ((i - 0.5) / n) ^ 1.08
		local a = i * 2.39996
		local d = V(cos(a), 0.15, sin(a)).Unit
		local k = r(y) * rng:range(0.93, 1.08)
		local up = (V(0, 1, 0) + d * rng:range(0.05, 0.4) + V(-d.Z, 0, d.X) * rng:range(-0.4, 0.4)).Unit
		local l = rng:range(0.9, 1.5) * (if Nature.detail < 1 then 1.3 else 1)
		local shape = if i % 3 == 0 then s.light else s.leaf
		shape:leaf(cos(a) * k, y - l * 0.4, sin(a) * k, up * l, up:Cross(d).Unit * l * 0.2, d, 0.06)
	end
	return s
end

local function palm(): Set
	local s = set()
	local rng = Rng.new(23)
	-- Tronco anillado
	local pts = {}
	for i = 0, 34 do
		local t = i / 34
		table.insert(pts, { 0.5 * sin(t * PI) * 0.5, -0.4 + 17.2 * t, 0 })
	end
	s.bark:tube(pts, function(t)
		return 0.56 - 0.22 * t + 0.3 * max(0, 1 - t * 9) ^ 2 + 0.045 * (((t * 34) % 2 < 1) and 1 or 0) + 0.16 * max(0, t - 0.93) / 0.07
	end, 9)
	local c = V(0, 16.9, 0)
	-- Palmas: nervio arqueado y dos filas de foliolos
	local fronds = math.floor(17 * (0.55 + 0.45 * Nature.detail))
	for f = 0, fronds - 1 do
		local a = f * 2.39996
		local up = 1.05 - 1.35 * (f / (fronds - 1))
		local len = rng:range(6.6, 7.8)
		local dir, side = V(cos(a), 0, sin(a)), V(-sin(a), 0, cos(a))
		local function rib(t: number): Vector3
			local reach = len * (t - 0.16 * t * t * (1 + max(0, -up)))
			return c + dir * (0.3 + reach * cos(up * 0.8)) + V(0, len * (t * sin(up) - (0.62 + 0.25 * up) * t * t), 0)
		end
		local line = {}
		for j = 0, 6 do
			local p = rib(j / 6)
			table.insert(line, { p.X, p.Y, p.Z })
		end
		s.leaf:tube(line, function(t)
			return 0.1 - 0.075 * t
		end, 4)
		local n = math.floor(19 * (0.6 + 0.4 * Nature.detail))
		local shape = if f % 3 == 0 then s.light elseif f % 3 == 1 then s.leaf else s.shade
		for j = 1, n do
			local t = 0.1 + 0.9 * j / n
			local p = rib(t)
			local ahead = (rib(min(1, t + 0.03)) - rib(t - 0.03)).Unit
			local l = 2 * sin(min(1, 0.25 + t * 0.85) * PI * 0.94) + 0.35
			for _, q in { -1, 1 } do
				local out = (side * q + ahead * (0.45 + 0.7 * t) + V(0, -0.35 - 0.25 * t, 0)).Unit
				local across = ahead * 0.2
				local normal = out:Cross(ahead) * q
				shape:leaf(p.X, p.Y, p.Z, out * l, across, (V(0, 1, 0) + normal * 0.3 + dir * 0.15).Unit, 0.03)
			end
		end
	end
	for i = 0, 4 do
		local a = i * 1.3
		s.nut:ellipsoid(CF(cos(a) * 0.5, 16.3, sin(a) * 0.5), 0.3, 0.36, 0.3, 8)
	end
	return s
end

-- Seto de caja: 1 × 1 × 1, se estira con MeshScale
local function planter(): Set
	local s = set()
	local rng = Rng.new(41)
	clump(s.shade, { s.leaf, s.light }, rng, V(0, 0, 0), V(1, 0.95, 1), 4, 330, 0.34)
	return s
end

Nature.tree = {
	round1 = function()
		return round(1)
	end,
	round2 = function()
		return round(2)
	end,
	round3 = function()
		return round(3)
	end,
	pine = pine,
	cypress = cypress,
	palm = palm,
	bush = planter,
}

return Nature
