--!nonstrict
--!native
--!optimize 2
-- Carrocerías de los coches. Origen a ras de suelo en el centro, morro en -Z, como CarFactory.
local Shape = require(script.Parent.Shape)

local Cars = {}
type Shape = Shape.Shape
type Set = { [string]: Shape }
type Spec = {
	l: number, w: number, r: number, wheels: { number },
	top: { { number } }, plan: { { number } }, bottom: { { number } }, flank: { { number } }?, crown: number?,
	cabin: { front: { number }, back: { number }, belt: number, roof: number, wide: { number }, pillars: { number }, square: number? }?,
	black: boolean?, -- aletas y bajos de plástico
}
type Body = {
	side: (number, number) -> (number, number, number), -- (z, 0..1 de abajo arriba): costado derecho
	top: (number, number) -> (number, number, number), -- (z, -1..1 de lado a lado)
	arch: (number) -> number,
	spec: Spec,
}
local CF = CFrame.new
local ANG = CFrame.Angles
local PI = math.pi

local function set(...: string): Set
	local out: Set = {}
	for _, name in { ... } do
		out[name] = Shape.new()
	end
	return out
end

local FLANK = { { 0, 0.9 }, { 0.1, 0.955 }, { 0.35, 0.99 }, { 0.52, 1 }, { 0.6, 0.997 }, { 0.68, 0.982 }, { 0.86, 0.968 }, { 1, 0.935 } }
local BOX = { { 0, 0.95 }, { 0.05, 0.985 }, { 0.2, 1 }, { 0.6, 1 }, { 0.8, 0.985 }, { 1, 0.95 } }

local function body(s: Spec): Body
	local top, plan, bottom, prof = Shape.spline(s.top), Shape.spline(s.plan), Shape.spline(s.bottom), Shape.spline(s.flank or FLANK)
	local crown = s.crown or 0.12
	local ra = s.r + 0.15
	local function side(z: number, f: number): (number, number, number)
		local yb, yt = bottom(z), top(z) - 0.16
		return plan(z) * prof(f), yb + (yt - yb) * f, z
	end
	local function over(z: number, q: number): (number, number, number)
		local a = math.abs(q)
		local hw, y = plan(z) * prof(1), top(z)
		-- Hombro redondeado y techo abombado
		local fall = if a > 0.86 then 0.16 * ((a - 0.86) / 0.14) ^ 2 else 0
		return hw * q, y + crown * (1 - a * a) - fall, z
	end
	local function arch(z: number): number
		for _, wz in s.wheels do
			local d = z - wz
			if math.abs(d) <= ra + 1e-6 then
				return s.r + math.sqrt(math.max(ra * ra - d * d, 0))
			end
		end
		return 0
	end
	return { side = side, top = over, arch = arch, spec = s }
end

local SIDE = { 0, 0.06, 0.14, 0.24, 0.35, 0.45, 0.52, 0.58, 0.64, 0.7, 0.8, 0.9, 1 }
local OVER = { 0.95, 0.86, 0.6, 0.3 }
local function shell(p: Shape, b: Body)
	local s = b.spec
	local ra = s.r + 0.15
	-- Cortes: más juntos en los extremos y alrededor de las ruedas
	local cuts: { { number } } = {}
	local h = s.l / 2
	for _, e in { 0, 0.05, 0.16, 0.36, 0.7, 1.15 } do
		table.insert(cuts, { -h + e, 0 })
		table.insert(cuts, { h - e, 0 })
	end
	for _, z in Shape.range(-h + 1.8, h - 1.8, 14) do
		local clear = true
		for _, wz in s.wheels do
			clear = clear and math.abs(z - wz) > ra + 0.12
		end
		if clear then
			table.insert(cuts, { z, 0 })
		end
	end
	for _, wz in s.wheels do
		for i = 0, 12 do
			table.insert(cuts, { wz - ra * math.cos(i / 12 * PI), 1 })
		end
		table.insert(cuts, { wz - ra - 1e-3, 0 })
		table.insert(cuts, { wz + ra + 1e-3, 0 })
	end
	table.sort(cuts, function(a, c)
		return a[1] < c[1]
	end)
	local rings = {}
	for _, cut in cuts do
		local z = cut[1]
		local lift = if cut[2] == 1 then b.arch(z) else 0
		local half: { { number } } = {}
		local _, yb = b.side(z, 0)
		local hw = b.side(z, 0.5)
		local inner = math.max(hw - 1.15, hw * 0.4)
		table.insert(half, { 0, yb })
		table.insert(half, { inner, yb })
		table.insert(half, { inner, math.max(yb, lift) })
		for _, f in SIDE do
			local x, y = b.side(z, f)
			table.insert(half, { x, math.max(y, lift) })
		end
		for _, q in OVER do
			local x, y = b.top(z, q)
			table.insert(half, { x, y })
		end
		local x0, y0 = b.top(z, 0)
		local ring = {}
		for _, v in half do
			table.insert(ring, v[1])
			table.insert(ring, v[2])
			table.insert(ring, z)
		end
		table.insert(ring, x0)
		table.insert(ring, y0)
		table.insert(ring, z)
		for i = #half, 2, -1 do
			table.insert(ring, -half[i][1])
			table.insert(ring, half[i][2])
			table.insert(ring, z)
		end
		table.insert(rings, ring)
	end
	p:loft(rings, { crease = 34 })
end

-- Pasos de rueda: forro oscuro y labio
local function wells(b: Body, dark: Shape, lip: Shape, lipR: number)
	local s = b.spec
	local ra = s.r + 0.13
	for _, wz in s.wheels do
		for _, sx in { -1, 1 } do
			local outer = b.side(wz, 0.4)
			dark:grid(12, 1, function(i, j)
				local a = i / 12 * PI
				return sx * (if j == 0 then outer - 1.2 else outer - 0.1), s.r + math.sin(a) * ra, wz - math.cos(a) * ra
			end)
			dark:close(false, 60, sx < 0)
			local points = {}
			for i = 0, 12 do
				local a = i / 12 * PI
				local z, y = wz - math.cos(a) * (ra + 0.05), s.r + math.sin(a) * (ra + 0.05)
				-- El labio sigue el costado a esa altura
				local _, y0 = b.side(z, 0)
				local _, y1 = b.side(z, 1)
				local x = b.side(z, math.clamp((y - y0) / (y1 - y0), 0, 1))
				table.insert(points, { sx * (x - 0.02), y, z })
			end
			lip:tube(points, lipR, 6)
		end
	end
end

-- Línea fina pegada al costado (juntas de puertas, molduras)
local function seam(t: Shape, b: Body, points: { { number } }, r: number, steps: number?)
	for _, sx in { -1, 1 } do
		local path = {}
		for i = 1, #points - 1 do
			local n = steps or 6
			for k = if i == 1 then 0 else 1, n do
				local a = k / n
				local z, f = points[i][1] + (points[i + 1][1] - points[i][1]) * a, points[i][2] + (points[i + 1][2] - points[i][2]) * a
				local x, y = b.side(z, f)
				table.insert(path, { sx * x, y, z })
			end
		end
		t:tube(path, r, 4)
	end
end

-- Lámina sobre el costado: z0..z1 y altura f0..f1
local function patch(t: Shape, b: Body, sx: number, z0: number, z1: number, f0: number, f1: number, lift: number, nu: number?, nv: number?, taper: number?)
	t:sheet(nu or 6, nv or 4, function(u, v)
		local z = z0 + (z1 - z0) * u
		local k = (taper or 0) * u
		local x, y = b.side(z, f0 + k + (f1 - f0 - k) * v)
		return sx * x, y, z
	end, lift, (sx > 0) ~= (z1 > z0))
end

local function hatch(t: Shape, b: Body, z0: number, z1: number, q0: number, q1: number, lift: number)
	t:sheet(8, 10, function(u, v)
		return b.top(z0 + (z1 - z0) * u, q0 + (q1 - q0) * v)
	end, lift, true)
end

------------------------------------------------------------------ habitáculo
local function cabin(b: Body, paint: Shape, glass: Shape, trim: Shape, chrome: Shape)
	local c = b.spec.cabin :: any
	local e = c.square or 6
	local function dims(v: number): (number, number, number, number)
		local k = v ^ 1.25
		local zf, zr = c.front[1] + (c.front[2] - c.front[1]) * v, c.back[1] + (c.back[2] - c.back[1]) * v
		return c.wide[1] + (c.wide[2] - c.wide[1]) * k, (zr - zf) / 2, (zr + zf) / 2, c.belt + (c.roof - c.belt) * v
	end
	local function pow(x: number): number
		return if x < 0 then -((-x) ^ (2 / e)) else x ^ (2 / e)
	end
	-- a: ángulo (0 = derecha, π/2 = atrás)
	local function round(a: number, v: number): (number, number, number)
		local hw, hl, mid, y = dims(v)
		return hw * pow(math.cos(a)), y, mid + hl * pow(math.sin(a))
	end
	local function flank(t: number, v: number): (number, number, number)
		local hw, hl, mid, y = dims(v)
		return hw * (1 - math.abs(t) ^ e) ^ (1 / e), y, mid + hl * t
	end
	local n = 44
	local rings = {}
	for j = 0, 6 do
		local ring = {}
		for i = 0, n - 1 do
			local x, y, z = round((i + 0.5) / n * PI * 2, j / 6)
			table.insert(ring, x)
			table.insert(ring, y)
			table.insert(ring, z)
		end
		table.insert(rings, ring)
	end
	glass:loft(rings, { crease = 50 })
	-- Techo
	local cap = {}
	for _, r in { { 0.93, 1.022, 0 }, { 1, 1.03, 0.05 }, { 1, 0.985, 0.13 }, { 1, 0.9, 0.2 }, { 1, 0.7, 0.26 }, { 1, 0.35, 0.3 }, { 1, 0.02, 0.31 } } do
		local _, _, mid = dims(r[1])
		local ring = {}
		for i = 0, n - 1 do
			local x, y, z = round((i + 0.5) / n * PI * 2, r[1])
			table.insert(ring, x * r[2])
			table.insert(ring, y + r[3])
			table.insert(ring, mid + (z - mid) * r[2])
		end
		table.insert(cap, ring)
	end
	paint:loft(cap, { crease = 45 })
	local function arc(t: Shape, a0: number, a1: number, v0: number, v1: number, lift: number)
		t:sheet(5, 5, function(u, v)
			return round(math.rad(a0 + (a1 - a0) * u), v0 + (v1 - v0) * v)
		end, lift)
	end
	-- Montantes delantero y trasero, y los que separan puertas
	arc(paint, -56, -36, 0, 0.97, 0.035)
	arc(paint, 180 + 36, 180 + 56, 0, 0.97, 0.035)
	arc(paint, c.pillars[1], 58, 0, 0.97, 0.035)
	arc(paint, 122, 180 - c.pillars[1], 0, 0.97, 0.035)
	for i = 2, #c.pillars do
		for _, sx in { -1, 1 } do
			trim:sheet(2, 5, function(u, v)
				local x, y, z = flank(c.pillars[i] - 0.035 + 0.07 * u, v * 0.98)
				return sx * x, y, z
			end, 0.03, sx < 0)
		end
	end
	-- Junta del parabrisas, línea de cintura y limpiaparabrisas
	local belt = {}
	for i = 0, 48 do
		local x, y, z = round(i / 48 * PI * 2, 0.015)
		table.insert(belt, { x * 1.004, y, z })
	end
	chrome:tube(belt, 0.045, 5)
	for _, x0 in { -1.3, 0.4 } do
		local path = {}
		for i = 0, 4 do
			local v = 0.05 + i * 0.05
			local _, hl, mid, y = dims(v)
			table.insert(path, { x0 + i * 0.42, y + 0.02, mid - hl - 0.03 })
		end
		trim:tube(path, 0.035, 4)
	end
	-- Retrovisores
	local hw, hl, mid, y = dims(0.12)
	for _, sx in { -1, 1 } do
		local z = mid - hl * 0.72
		paint:box(CF(sx * (hw + 0.42), y + 0.12, z) * ANG(0, sx * -0.12, 0), 0.72, 0.42, 0.34, 0.15, 3)
		glass:box(CF(sx * (hw + 0.42), y + 0.12, z + 0.16) * ANG(0, sx * -0.12, 0), 0.58, 0.32, 0.06, 0.02, 1)
		trim:box(CF(sx * (hw + 0.06), y - 0.06, z), 0.5, 0.12, 0.16, 0.04, 1)
	end
end

------------------------------------------------------------------ morro y zaga
local function plateOn(plate: Shape, trim: Shape, y: number, z: number, sz: number)
	plate:box(CF(0, y, z + sz * 0.05), 1.7, 0.42, 0.06, 0.03, 1)
	trim:box(CF(0, y, z + sz * 0.02), 1.86, 0.56, 0.06, 0.03, 1)
end

local function lights(o: Set, b: Body, front: { number }, back: { number })
	local h = b.spec.l / 2
	-- {largo, f0, f1}: rodean la esquina de la carrocería
	for _, sx in { -1, 1 } do
		patch(o.head, b, sx, -h + 0.01, -h + front[1], front[2], front[3], 0.03, 7, 4, (front[3] - front[2]) * 0.5)
		patch(o.trim, b, sx, -h, -h + front[1] + 0.08, front[2] - 0.03, front[3] + 0.03, 0.015, 7, 4, (front[3] - front[2]) * 0.5)
		patch(o.tail, b, sx, h - 0.01, h - back[1], back[2], back[3], 0.03, 7, 4, (back[3] - back[2]) * 0.35)
		local turn = if sx < 0 then o.turnL else o.turnR
		patch(turn, b, sx, -h + 0.06, -h + front[1] * 0.75, front[2] - 0.16, front[2] - 0.08, 0.03, 5, 2)
		patch(turn, b, sx, h - 0.06, h - back[1] * 0.7, back[2] - 0.12, back[2] - 0.05, 0.03, 5, 2)
	end
end

local function grille(o: Set, z: number, y: number, w: number, hgt: number, slats: number)
	o.trim:box(CF(0, y, z), w, hgt, 0.12, 0.06, 2)
	for i = 1, slats do
		o.chrome:box(CF(0, y - hgt / 2 + hgt * i / (slats + 1), z - 0.06), w * 0.94, 0.045, 0.06, 0.02, 1)
	end
	o.chrome:cylinder(CF(0, y, z - 0.09) * ANG(PI / 2, 0, 0), 0.19, 0.08, 16, 0.02)
end

local function newSet(): Set
	return set("paint", "glass", "trim", "chrome", "head", "tail", "turnL", "turnR", "plate")
end

local function turismo(s: Spec, d: any): Set
	local o = newSet()
	local b = body(s)
	local h = s.l / 2
	shell(o.paint, b)
	wells(b, o.trim, if s.black then o.trim else o.paint, if s.black then 0.12 else 0.06)
	cabin(b, o.paint, o.glass, o.trim, o.chrome)
	lights(o, b, d.front, d.back)
	grille(o, -h - 0.01, d.grille[1], d.grille[2], d.grille[3], d.grille[4])
	-- Toma inferior y paragolpes trasero
	local _, y0 = b.side(-h, 0)
	o.trim:box(CF(0, y0 + 0.32, -h + 0.02), s.w * 0.58, 0.4, 0.14, 0.08, 2)
	local _, y1 = b.side(h, 0)
	o.trim:box(CF(0, y1 + 0.2, h - 0.02), s.w * 0.62, 0.36, 0.14, 0.08, 2)
	plateOn(o.plate, o.trim, y0 + 0.42, -h - 0.06, -1)
	plateOn(o.plate, o.trim, d.plate, h + 0.02, 1)
	for _, x in d.pipes do
		o.chrome:cylinder(CF(x, y1 + 0.1, h - 0.1) * ANG(PI / 2, 0, 0), 0.14, 0.7, 12, 0.03)
	end
	-- Taloneras, juntas de puertas y tiradores
	for _, sx in { -1, 1 } do
		patch(o.trim, b, sx, s.wheels[1] + s.r + 0.36, s.wheels[2] - s.r - 0.36, 0, if s.black then 0.2 else 0.09, 0.02, 8, 2)
	end
	for _, line in d.doors do
		seam(o.trim, b, line, 0.022)
	end
	for _, z in d.handles do
		for _, sx in { -1, 1 } do
			local x, y = b.side(z, 0.8)
			o.chrome:box(CF(sx * (x + 0.04), y, z), 0.1, 0.1, 0.62, 0.04, 2)
		end
	end
	-- Capó: juntas y nervios
	for _, sx in { -1, 1 } do
		local path = {}
		for i = 0, 8 do
			local x, y, z = b.top(-h + 0.55 + (d.hood + h - 0.55) * i / 8, sx * (0.8 + 0.06 * i / 8))
			table.insert(path, { x, y, z })
		end
		o.trim:tube(path, 0.02, 4)
	end
	return o
end

------------------------------------------------------------------ modelos
function Cars.compact(): Set
	local s: Spec = {
		l = 11.5, w = 6.2, r = 1.12, wheels = { -3.68, 3.68 },
		top = { { -5.75, 1.9 }, { -5.55, 2.35 }, { -4.8, 2.68 }, { -3, 2.98 }, { 0, 3.12 }, { 4, 3.2 }, { 5.3, 3.15 }, { 5.75, 2.85 } },
		plan = { { -5.75, 1.95 }, { -5.5, 2.5 }, { -5, 2.85 }, { -3.7, 3.08 }, { 0, 3.05 }, { 3.7, 3.1 }, { 5, 2.95 }, { 5.55, 2.65 }, { 5.75, 2.3 } },
		bottom = { { -5.75, 0.85 }, { -5.2, 0.62 }, { 0, 0.6 }, { 5.2, 0.66 }, { 5.75, 0.95 } },
		cabin = { front = { -3.1, -1.05 }, back = { 5.45, 4.1 }, belt = 3.0, roof = 4.95, wide = { 2.84, 2.2 }, pillars = { 14, -0.02, 0.5 }, square = 5.5 },
	}
	return turismo(s, {
		front = { 1.35, 0.6, 0.95 }, back = { 0.8, 0.5, 0.98 }, grille = { 1.9, 2.5, 0.42, 2 }, plate = 1.9, pipes = { 1.7 }, hood = -2.9, handles = { 0.6 },
		doors = { { { -2.1, 0.08 }, { -2.1, 0.97 } }, { { 1.4, 0.12 }, { 1.5, 0.97 } }, { { -2.1, 0.08 }, { 1.4, 0.1 } } },
	})
end

local SEDAN: Spec = {
	l = 15, w = 6.6, r = 1.16, wheels = { -4.8, 4.8 },
	top = { { -7.5, 1.85 }, { -7.25, 2.3 }, { -6.2, 2.62 }, { -4, 2.86 }, { -2, 2.98 }, { 3, 3.1 }, { 5, 3.12 }, { 6.9, 3.05 }, { 7.3, 2.9 }, { 7.5, 2.55 } },
	plan = { { -7.5, 2 }, { -7.25, 2.6 }, { -6.6, 3.02 }, { -4.8, 3.27 }, { 0, 3.24 }, { 4.8, 3.3 }, { 6.6, 3.08 }, { 7.25, 2.75 }, { 7.5, 2.3 } },
	bottom = { { -7.5, 0.8 }, { -6.8, 0.6 }, { 0, 0.56 }, { 6.6, 0.64 }, { 7.5, 0.95 } },
	cabin = { front = { -3.3, -0.75 }, back = { 5.7, 3.3 }, belt = 2.95, roof = 4.62, wide = { 3, 2.32 }, pillars = { 16, 0, 0.62 } },
}
function Cars.sedan(): Set
	return turismo(SEDAN, {
		front = { 1.7, 0.58, 0.93 }, back = { 1.3, 0.58, 0.96 }, grille = { 1.78, 2.7, 0.62, 4 }, plate = 1.95, pipes = { -1.9, 1.9 }, hood = -3.2, handles = { -0.3, 3 },
		doors = { { { -2.6, 0.08 }, { -2.6, 0.97 } }, { { 0.75, 0.08 }, { 0.75, 0.97 } }, { { 3.2, 0.42 }, { 3.9, 0.97 } }, { { -2.6, 0.08 }, { 2.9, 0.1 } } },
	})
end
Cars.taxi = Cars.sedan

function Cars.suv(): Set
	local s: Spec = {
		l = 15.2, w = 7.2, r = 1.38, wheels = { -4.86, 4.86 }, black = true, crown = 0.1,
		top = { { -7.6, 2.5 }, { -7.35, 3.05 }, { -6.4, 3.4 }, { -4, 3.62 }, { -2, 3.72 }, { 4, 3.82 }, { 7, 3.8 }, { 7.35, 3.6 }, { 7.6, 3.2 } },
		plan = { { -7.6, 2.4 }, { -7.35, 3 }, { -6.7, 3.38 }, { -4.8, 3.57 }, { 0, 3.55 }, { 4.8, 3.6 }, { 6.8, 3.42 }, { 7.35, 3.1 }, { 7.6, 2.75 } },
		bottom = { { -7.6, 1.15 }, { -6.8, 0.9 }, { 0, 0.85 }, { 6.8, 0.92 }, { 7.6, 1.2 } },
		cabin = { front = { -3.4, -1.5 }, back = { 7.35, 6.1 }, belt = 3.62, roof = 5.95, wide = { 3.3, 2.72 }, pillars = { 13, -0.12, 0.42 }, square = 7 },
	}
	local o = turismo(s, {
		front = { 1.3, 0.62, 0.92 }, back = { 0.9, 0.42, 0.98 }, grille = { 2.55, 3.1, 0.95, 5 }, plate = 2.5, pipes = { -2.2 }, hood = -3.4, handles = { -0.2, 3.2 },
		doors = { { { -2.8, 0.08 }, { -2.8, 0.97 } }, { { 0.8, 0.08 }, { 0.8, 0.97 } }, { { 3.3, 0.5 }, { 4.2, 0.97 } }, { { -2.8, 0.08 }, { 2.9, 0.1 } } },
	})
	for _, sx in { -1, 1 } do -- barras del techo
		o.chrome:tube({ { sx * 2.35, 6.05, -0.7 }, { sx * 2.4, 6.42, -0.3 }, { sx * 2.4, 6.44, 2.5 }, { sx * 2.4, 6.42, 5.1 }, { sx * 2.35, 6.05, 5.5 } }, 0.07, 6)
	end
	o.chrome:box(CF(0, 1.12, -7.6), 3, 0.22, 0.2, 0.08, 2)
	return o
end

function Cars.sport(): Set
	local s: Spec = {
		l = 14.6, w = 6.9, r = 1.18, wheels = { -4.67, 4.67 }, crown = 0.1,
		top = { { -7.3, 1.2 }, { -7, 1.7 }, { -6, 2.1 }, { -4.6, 2.5 }, { -3, 2.52 }, { 1, 2.62 }, { 4.6, 2.86 }, { 6.6, 2.84 }, { 7.1, 2.7 }, { 7.3, 2.4 } },
		plan = { { -7.3, 1.9 }, { -7, 2.65 }, { -6.2, 3.15 }, { -4.6, 3.42 }, { -1.5, 3.2 }, { 1.5, 3.22 }, { 4.6, 3.5 }, { 6.4, 3.3 }, { 7.05, 2.95 }, { 7.3, 2.5 } },
		bottom = { { -7.3, 0.6 }, { -6.6, 0.45 }, { 0, 0.44 }, { 6.4, 0.5 }, { 7.3, 0.85 } },
		cabin = { front = { -2.9, 0.1 }, back = { 5.9, 2.6 }, belt = 2.52, roof = 3.82, wide = { 2.85, 2 }, pillars = { 20, 0.18 }, square = 4.5 },
	}
	local o = turismo(s, {
		front = { 1.7, 0.66, 0.96 }, back = { 1.1, 0.62, 0.86 }, grille = { 1.12, 2.4, 0.3, 1 }, plate = 1.5, pipes = { -1.5, -1.1, 1.1, 1.5 }, hood = -2.9, handles = { 1 },
		doors = { { { -2.4, 0.1 }, { -2.5, 0.97 } }, { { 1.8, 0.14 }, { 1.9, 0.97 } }, { { -2.4, 0.1 }, { 1.8, 0.12 } } },
	})
	-- Alerón, difusor, tomas laterales y labio delantero
	o.trim:tube({ { -3.1, 3.25, 6.75 }, { -2.9, 3.5, 6.8 }, { 0, 3.58, 6.85 }, { 2.9, 3.5, 6.8 }, { 3.1, 3.25, 6.75 } }, 0.34, 8, 0.18)
	for _, sx in { -1, 1 } do
		o.trim:box(CF(sx * 1.7, 3.1, 6.7), 0.12, 0.8, 0.5, 0.04, 1)
		o.trim:box(CF(sx * 3.28, 1.75, 2.4) * ANG(0, sx * 0.14, 0), 0.16, 0.7, 1.1, 0.08, 2)
		for i = 1, 2 do
			o.trim:box(CF(sx * i * 0.6, 0.72, 7.2), 0.08, 0.4, 0.5, 0.02, 1)
		end
	end
	o.trim:box(CF(0, 0.5, -7.05), 5, 0.1, 0.9, 0.04, 1)
	return o
end

function Cars.pickup(): Set
	local s: Spec = {
		l = 16.4, w = 7.1, r = 1.42, wheels = { -5.25, 5.25 }, black = true, crown = 0.08,
		top = { { -8.2, 2.5 }, { -7.95, 3.1 }, { -7, 3.45 }, { -4, 3.62 }, { 0, 3.68 }, { 8, 3.7 }, { 8.2, 3.6 } },
		plan = { { -8.2, 2.5 }, { -7.95, 3.05 }, { -7.2, 3.4 }, { -5, 3.55 }, { 5, 3.55 }, { 7.9, 3.45 }, { 8.2, 3.25 } },
		bottom = { { -8.2, 1.2 }, { -7.4, 0.95 }, { 0, 0.9 }, { 7.4, 1.05 }, { 8.2, 1.3 } },
		cabin = { front = { -4.1, -2.3 }, back = { 1.7, 1.35 }, belt = 3.6, roof = 5.65, wide = { 3.22, 2.7 }, pillars = { 26, -0.1 }, square = 8 },
	}
	local o = turismo(s, {
		front = { 1.1, 0.6, 0.94 }, back = { 0.55, 0.45, 0.95 }, grille = { 2.5, 3.4, 1.05, 3 }, plate = 2.3, pipes = { 2 }, hood = -4.1, handles = { -1.4, 0.9 },
		doors = { { { -3.5, 0.08 }, { -3.5, 0.97 } }, { { -0.8, 0.08 }, { -0.8, 0.97 } }, { { 1.8, 0.08 }, { 1.8, 0.97 } }, { { -3.5, 0.08 }, { 1.8, 0.08 } } },
	})
	-- Caja de carga: fondo, bordes y portón
	o.trim:box(CF(0, 3.77, 5.05), 5.7, 0.08, 5.9, 0.03, 1)
	for i = -4, 4 do
		o.trim:box(CF(i * 0.62, 3.83, 5.05), 0.2, 0.06, 5.8, 0.02, 1)
	end
	for _, sx in { -1, 1 } do
		o.paint:box(CF(sx * 3.12, 4.15, 5.05), 0.42, 0.95, 6.2, 0.1, 2)
		o.trim:box(CF(sx * 3.12, 4.66, 5.05), 0.46, 0.08, 6.1, 0.03, 1)
	end
	o.paint:box(CF(0, 4.15, 8.02), 6.5, 0.95, 0.3, 0.1, 2)
	o.paint:box(CF(0, 4.3, 2), 6.2, 1.2, 0.2, 0.05, 1)
	o.chrome:box(CF(0, 1.5, 8.25), 6.2, 0.45, 0.4, 0.14, 2)
	o.chrome:box(CF(0, 4.3, 8.2), 1, 0.16, 0.1, 0.04, 1)
	o.chrome:tube({ { -2.7, 3.8, 2.4 }, { -2.65, 5.9, 2.3 }, { 0, 6, 2.3 }, { 2.65, 5.9, 2.3 }, { 2.7, 3.8, 2.4 } }, 0.11, 8)
	return o
end

function Cars.van(): Set
	local o = newSet()
	local s: Spec = {
		l = 17, w = 7.4, r = 1.35, wheels = { -5.44, 5.44 }, flank = BOX, crown = 0.12,
		top = { { -8.5, 3 }, { -8.25, 3.7 }, { -7.4, 4.3 }, { -6.6, 4.7 }, { -4.2, 8 }, { -3.4, 8.45 }, { 0, 8.6 }, { 8, 8.55 }, { 8.4, 8.35 }, { 8.5, 8.1 } },
		plan = { { -8.5, 2.6 }, { -8.25, 3.15 }, { -7.5, 3.5 }, { -6, 3.68 }, { 0, 3.7 }, { 7.8, 3.68 }, { 8.3, 3.58 }, { 8.5, 3.4 } },
		bottom = { { -8.5, 1 }, { -7.8, 0.8 }, { 0, 0.75 }, { 7.8, 0.85 }, { 8.5, 1.1 } },
	}
	local b = body(s)
	shell(o.paint, b)
	wells(b, o.trim, o.trim, 0.1)
	lights(o, b, { 1, 0.62, 0.95 }, { 0.4, 0.2, 0.42 })
	hatch(o.glass, b, -6.45, -4.05, -0.86, 0.86, 0.03) -- parabrisas
	for _, sx in { -1, 1 } do
		patch(o.glass, b, sx, -5.1, -2.2, 0.53, 0.86, 0.025, 6, 4)
		patch(o.trim, b, sx, -3.75, -3.6, 0.53, 0.86, 0.04, 2, 4)
		patch(o.trim, b, sx, s.wheels[1] + 1.95, s.wheels[2] - 1.95, 0.02, 0.09, 0.03, 8, 2)
		o.trim:box(CF(sx * 4.15, 5.3, -5.1), 0.4, 1.1, 0.35, 0.12, 2)
		o.trim:box(CF(sx * 3.85, 5, -5.05), 0.5, 0.12, 0.16, 0.04, 1)
		o.glass:box(CF(sx * 2, 6.3, 8.5), 2.6, 1.9, 0.08, 0.03, 1)
	end
	for _, line in { { { -5.3, 0.05 }, { -5.3, 0.5 } }, { { -2, 0.05 }, { -2, 0.95 } }, { { 2.8, 0.05 }, { 2.8, 0.95 } }, { { -2, 0.5 }, { 7.6, 0.5 } } } do
		seam(o.trim, b, line, 0.03)
	end
	for _, z in { -2.7, 2 } do
		for _, sx in { -1, 1 } do
			o.trim:box(CF(sx * 3.74, 4.1, z), 0.12, 0.14, 0.7, 0.05, 1)
		end
	end
	grille(o, -8.52, 2.35, 3.2, 0.7, 3)
	o.trim:box(CF(0, 1.35, -8.46), 5, 0.6, 0.2, 0.1, 2)
	o.trim:box(CF(0, 1.3, 8.5), 6.2, 0.6, 0.3, 0.12, 2)
	o.trim:box(CF(0, 4.8, 8.52), 0.05, 6.6, 0.05, 0.01, 1)
	plateOn(o.plate, o.trim, 1.45, -8.58, -1)
	plateOn(o.plate, o.trim, 2.5, 8.54, 1)
	return o
end

local function rearLamp(o: Set, sx: number, z: number)
	o.tail:box(CF(sx * 3.1, 2.2, z + 0.04), 1.3, 0.5, 0.14, 0.05, 2)
	o.trim:box(CF(sx * 3.1, 2.2, z), 1.5, 0.7, 0.12, 0.04, 1)
end

function Cars.truck(): Set
	local o = newSet()
	o.cargo = Shape.new()
	local s: Spec = {
		l = 6.8, w = 7.9, r = 1.7, wheels = { 1.1 }, flank = BOX, crown = 0.1,
		top = { { -3.4, 7.7 }, { -3.2, 8.2 }, { -2.4, 8.8 }, { 1, 9.3 }, { 3.2, 9.35 }, { 3.4, 9.2 } },
		plan = { { -3.4, 3.35 }, { -3.2, 3.7 }, { -2.7, 3.88 }, { 0, 3.94 }, { 3.3, 3.9 }, { 3.4, 3.8 } },
		bottom = { { -3.4, 1.2 }, { -2.8, 1 }, { 3.4, 1 } },
	}
	-- La cabina se modela centrada y se coloca delante
	local cab = body(s)
	local at = -12.5 + 3.4
	local parts = newSet()
	shell(parts.paint, cab)
	wells(cab, parts.trim, parts.trim, 0.12)
	lights(parts, cab, { 0.8, 0.14, 0.27 }, { 0.2, 0.05, 0.09 })
	for _, sx in { -1, 1 } do
		patch(parts.glass, cab, sx, -2.2, 1.5, 0.52, 0.84, 0.03, 6, 4)
		seam(parts.trim, cab, { { -2.6, 0.25 }, { -2.6, 0.9 } }, 0.03)
		seam(parts.trim, cab, { { 2, 0.45 }, { 2, 0.9 } }, 0.03)
		parts.trim:box(CF(sx * 4.4, 6.6, -2.9), 0.4, 1.9, 0.5, 0.14, 2)
		parts.trim:tube({ { sx * 3.7, 7.4, -2.6 }, { sx * 4.35, 7.5, -2.8 }, { sx * 4.4, 5.7, -2.8 }, { sx * 3.8, 5.6, -2.6 } }, 0.05, 5)
		parts.chrome:box(CF(sx * 4, 3.6, 1.8), 0.12, 0.16, 0.7, 0.05, 1)
	end
	parts.glass:box(CF(0, 6.55, -3.42), 6.5, 2.4, 0.2, 0.1, 3)
	parts.trim:box(CF(0, 6.55, -3.4), 6.8, 2.7, 0.16, 0.08, 2)
	parts.trim:box(CF(0, 8.35, -3.2) * ANG(0.35, 0, 0), 6.6, 0.1, 0.9, 0.04, 1)
	grille(parts, -3.44, 3.9, 4.6, 1.4, 5)
	parts.trim:box(CF(0, 1.55, -3.44), 7, 0.9, 0.3, 0.14, 2)
	plateOn(parts.plate, parts.trim, 1.5, -3.6, -1)
	for _, x in { -1.3, 1.3 } do
		parts.trim:tube({ { x - 1, 5.45, -3.56 }, { x + 1.1, 5.7, -3.56 } }, 0.05, 4)
	end
	for name, p in parts do
		p:move(0, 0, at)
		o[name] = p
	end
	-- Caja de carga con perfiles y puertas
	local z0, z1 = -12.5 + 7.2, 12.5
	local mid, len = (z0 + z1) / 2, z1 - z0
	o.cargo:box(CF(0, 6.9, mid), 7.9, 8.1, len, 0.12, 2)
	for _, sx in { -1, 1 } do
		for _, y in { 2.95, 10.85 } do
			o.chrome:box(CF(sx * 3.93, y, mid), 0.14, 0.26, len + 0.06, 0.05, 1)
		end
		for i = 0, 9 do
			o.cargo:box(CF(sx * 3.97, 6.9, z0 + len * (i + 0.5) / 10), 0.07, 7.5, 0.18, 0.03, 1)
		end
		o.chrome:tube({ { sx * 0.5, 3.2, z1 + 0.08 }, { sx * 0.5, 10.6, z1 + 0.08 } }, 0.06, 6)
		o.chrome:tube({ { sx * 2.8, 3.2, z1 + 0.08 }, { sx * 2.8, 10.6, z1 + 0.08 } }, 0.06, 6)
		-- Largueros, guardabarros y depósito
		o.trim:box(CF(sx * 1.5, 2.3, mid - 0.2), 0.5, 0.9, len, 0.06, 1)
		o.trim:torus(CF(sx * 3.2, 1.7, 8) * ANG(0, 0, PI / 2), 2.05, 0.1, 14, 5, { -PI / 2, PI / 2 })
		o.trim:box(CF(sx * 3.6, 1.9, -1), 0.12, 1.2, 9, 0.05, 1)
		rearLamp(o, sx, z1)
	end
	o.chrome:cylinder(CF(-3, 2, -2.8) * ANG(PI / 2, 0, 0), 0.75, 2.6, 18, 0.12)
	o.trim:box(CF(0, 4.6 + 2.3, z1 + 0.05), 0.08, 7.8, 0.05, 0.01, 1)
	o.trim:box(CF(0, 1.5, z1 - 0.1), 7.2, 0.4, 0.3, 0.1, 1)
	plateOn(o.plate, o.trim, 2.2, z1 + 0.04, 1)
	return o
end

function Cars.bus(): Set
	local o = newSet()
	local s: Spec = {
		l = 32, w = 8.4, r = 1.7, wheels = { -10.24, 10.24 }, flank = BOX, crown = 0.18,
		top = { { -16, 9 }, { -15.8, 9.7 }, { -15.2, 10.05 }, { -13, 10.2 }, { 14, 10.2 }, { 15.6, 10.05 }, { 16, 9.5 } },
		plan = { { -16, 3.45 }, { -15.8, 3.85 }, { -15.2, 4.1 }, { -14, 4.2 }, { 15, 4.2 }, { 15.8, 4 }, { 16, 3.7 } },
		bottom = { { -16, 1.15 }, { -15.2, 0.95 }, { 15.2, 0.95 }, { 16, 1.2 } },
	}
	local b = body(s)
	shell(o.paint, b)
	wells(b, o.trim, o.trim, 0.1)
	lights(o, b, { 0.9, 0.12, 0.2 }, { 0.6, 0.14, 0.32 })
	-- Frontal acristalado y rótulo de línea
	o.glass:box(CF(0, 6.3, -16.02), 6.9, 4, 0.26, 0.13, 3)
	o.trim:box(CF(0, 8.95, -15.95), 6.6, 0.9, 0.3, 0.1, 2)
	o.plate:box(CF(0, 8.95, -16.1), 4.2, 0.5, 0.06, 0.02, 1)
	o.glass:box(CF(0, 7.2, 16.02), 6.4, 2.4, 0.2, 0.1, 2)
	for _, sx in { -1, 1 } do
		-- Ventanas corridas con montantes finos
		patch(o.trim, b, sx, -14.6, 14.9, 0.5, 0.86, 0.02, 12, 4)
		for i = 0, 8 do
			local z = -14.4 + i * 3.25
			patch(o.glass, b, sx, z + 0.09, z + 3.1, 0.52, 0.84, 0.045, 3, 3)
		end
		patch(o.chrome, b, sx, -14.6, 14.9, 0.455, 0.475, 0.03, 10, 1)
		patch(o.trim, b, sx, -8.2, 8.2, 0.02, 0.07, 0.03, 8, 1)
		o.trim:tube({ { sx * 3.9, 8.6, -15.5 }, { sx * 4.7, 8.7, -16.3 }, { sx * 4.75, 7.9, -16.5 } }, 0.07, 6)
		o.trim:box(CF(sx * 4.75, 7.2, -16.5), 0.5, 1.4, 0.4, 0.14, 2)
	end
	-- Puertas (lado derecho), aire acondicionado y parrilla
	for _, z in { -13, 1.6 } do
		patch(o.trim, b, 1, z - 1.6, z + 1.6, 0.03, 0.86, 0.05, 3, 4)
		for _, d in { -1.5, 0.08 } do
			patch(o.glass, b, 1, z + d, z + d + 1.42, 0.07, 0.83, 0.07, 3, 4)
		end
	end
	o.plate:box(CF(0, 10.75, 3), 5.4, 0.8, 9, 0.25, 2)
	for i = -3, 3 do
		o.trim:box(CF(0, 11.16, 3 + i * 1.1), 4.4, 0.05, 0.5, 0.02, 1)
	end
	for i = 0, 4 do
		o.trim:box(CF(0, 2.6 + i * 0.35, 16), 4.6, 0.14, 0.12, 0.04, 1)
	end
	o.trim:box(CF(0, 1.6, -16.02), 6.4, 0.7, 0.24, 0.12, 2)
	plateOn(o.plate, o.trim, 1.7, -16.14, -1)
	plateOn(o.plate, o.trim, 1.7, 16.02, 1)
	return o
end

------------------------------------------------------------------ rueda de radio 1, eje X, cara vista en +X
function Cars.wheel(): Set
	local o = set("tire", "rim", "disc")
	local side = ANG(0, 0, -PI / 2) -- eje Y de lathe → +X
	local w = 0.36
	o.tire:lathe(side, {
		{ 0.66, -w * 0.8 }, { 0.7, -w * 0.96 }, { 0.82, -w }, { 0.93, -w * 0.93 }, { 0.985, -w * 0.76 }, { 1, -w * 0.6 }, { 1, -w * 0.4 }, { 0.965, -w * 0.38 }, { 0.965, -w * 0.28 }, { 1, -w * 0.26 },
		{ 1, w * 0.26 }, { 0.965, w * 0.28 }, { 0.965, w * 0.38 }, { 1, w * 0.4 }, { 1, w * 0.6 }, { 0.985, w * 0.76 }, { 0.93, w * 0.93 }, { 0.82, w }, { 0.7, w * 0.96 }, { 0.66, w * 0.8 },
	}, 28, 34)
	-- Llanta: aro con pestaña, cinco radios dobles y tapa
	o.rim:lathe(side, { { 0.62, -w * 0.8 }, { 0.66, -w * 0.8 }, { 0.64, 0 }, { 0.66, w * 0.86 }, { 0.71, w * 0.98 }, { 0.68, w * 1.02 }, { 0.62, w * 0.9 }, { 0.6, 0 }, { 0.62, -w * 0.8 } }, 28, 34)
	for i = 0, 4 do
		for _, d in { -0.13, 0.13 } do
			local a = i / 5 * PI * 2
			local c0, c1 = a + d * 1.5, a + d
			o.rim:tube({ { w * 0.62, math.cos(c0) * 0.16, math.sin(c0) * 0.16 }, { w * 0.78, math.cos(c1) * 0.38, math.sin(c1) * 0.38 }, { w * 0.82, math.cos(c1) * 0.63, math.sin(c1) * 0.63 } }, function(t)
				return 0.075 - 0.02 * t
			end, 6)
		end
		local a = (i + 0.5) / 5 * PI * 2
		o.rim:cylinder(CF(w * 0.68, math.cos(a) * 0.14, math.sin(a) * 0.14) * side, 0.022, 0.05, 6)
	end
	o.rim:cylinder(CF(w * 0.55, 0, 0) * side, 0.21, 0.2, 18, 0.04)
	o.rim:cylinder(CF(w * 0.72, 0, 0) * side, 0.1, 0.1, 14, 0.03)
	o.disc:cylinder(CF(w * 0.16, 0, 0) * side, 0.46, 0.06, 22)
	o.disc:box(CF(w * 0.2, 0.28, -0.3) * ANG(0.8, 0, 0), 0.2, 0.22, 0.34, 0.05, 1)
	return o
end

-- Las cuatro ruedas de un coche aparcado en un solo conjunto: ancho_largo_radio
function Cars.wheels(item: string): Set
	local p = string.split(item, "_")
	local w, l, r = tonumber(p[1]) :: number, tonumber(p[2]) :: number, tonumber(p[3]) :: number
	local one = Cars.wheel()
	local o = set("tire", "rim")
	for _, sx in { -1, 1 } do
		for _, sz in { -0.32, 0.32 } do
			local axle = CF(sx * (w / 2 - 0.56), r, sz * l) * ANG(0, if sx < 0 then PI else 0, 0)
			o.tire:place(one.tire, axle, Vector3.new(1.25, r, r))
			o.rim:place(one.rim, axle, Vector3.new(1.25, r, r))
		end
	end
	return o
end

return Cars
