--!nonstrict
--!native
--!optimize 2
-- Geometría pura: construye superficies curvas con normales suaves. No toca el motor de Roblox:
-- MeshLibrary convierte el resultado en mallas. Todo en números sueltos para que sea rápido.
local Shape = {}
Shape.__index = Shape

export type Fn = (number) -> number
export type Shape = typeof(setmetatable(
	{} :: {
		x: { number }, y: { number }, z: { number }, -- vértices en bruto de la superficie abierta
		t: { number },
		px: { number }, py: { number }, pz: { number }, -- resultado
		nx: { number }, ny: { number }, nz: { number },
		tp: { number }, tn: { number },
	},
	Shape
))

-- MeshLibrary lo sustituye para repartir el trabajo entre fotogramas
Shape.breathe = function() end

local PI = math.pi
local sin, cos, floor, sqrt, abs = math.sin, math.cos, math.floor, math.sqrt, math.abs

function Shape.new(): Shape
	return setmetatable({ x = {}, y = {}, z = {}, t = {}, px = {}, py = {}, pz = {}, nx = {}, ny = {}, nz = {}, tp = {}, tn = {} }, Shape)
end

------------------------------------------------------------------ utilidades
-- Curva suave que pasa por los puntos sin rebasarlos (Hermite monótona)
function Shape.spline(points: { { number } }): Fn
	local n = #points
	local m: { number } = {}
	local d: { number } = {}
	for i = 1, n - 1 do
		d[i] = (points[i + 1][2] - points[i][2]) / (points[i + 1][1] - points[i][1])
	end
	m[1], m[n] = d[1], d[n - 1]
	for i = 2, n - 1 do
		m[i] = if d[i - 1] * d[i] <= 0 then 0 else 2 * d[i - 1] * d[i] / (d[i - 1] + d[i])
	end
	return function(x: number): number
		if x <= points[1][1] then
			return points[1][2]
		elseif x >= points[n][1] then
			return points[n][2]
		end
		local i = 1
		while points[i + 1][1] < x do
			i += 1
		end
		local h = points[i + 1][1] - points[i][1]
		local s = (x - points[i][1]) / h
		local a, b = points[i][2], points[i + 1][2]
		local s2, s3 = s * s, s * s * s
		return a * (2 * s3 - 3 * s2 + 1) + m[i] * h * (s3 - 2 * s2 + s) + b * (3 * s2 - 2 * s3) + m[i + 1] * h * (s3 - s2)
	end
end

function Shape.range(a: number, b: number, n: number): { number }
	local out = {}
	for i = 0, n do
		table.insert(out, a + (b - a) * i / n)
	end
	return out
end

------------------------------------------------------------------ superficie abierta
function Shape.vertex(self: Shape, x: number, y: number, z: number): number
	local n = #self.x + 1
	self.x[n], self.y[n], self.z[n] = x, y, z
	return n
end

function Shape.tri(self: Shape, a: number, b: number, c: number)
	local t = self.t
	local n = #t
	t[n + 1], t[n + 2], t[n + 3] = a, b, c
end

function Shape.quad(self: Shape, a: number, b: number, c: number, d: number)
	self:tri(a, b, c)
	self:tri(a, c, d)
end

-- Cierra la superficie en curso: suelda vértices, la orienta hacia fuera si es un volumen y calcula
-- normales, suaves salvo en aristas de más de `crease` grados.
function Shape.close(self: Shape, solid: boolean, crease: number?, flip: boolean?)
	local X, Y, Z, T = self.x, self.y, self.z, self.t
	local base = #self.px
	local PX, PY, PZ = self.px, self.py, self.pz
	local remap: { number } = table.create(#X)
	local seen: { [number]: number } = {}
	for i = 1, #X do
		local x, y, z = X[i], Y[i], Z[i]
		local key = (floor(x * 1024 + 0.5) + 65536) * 17179869184 + (floor(y * 1024 + 0.5) + 65536) * 131072 + floor(z * 1024 + 0.5) + 65536
		local at = seen[key]
		if not at then
			at = #PX + 1
			PX[at], PY[at], PZ[at] = x, y, z
			seen[key] = at
		end
		remap[i] = at
	end
	Shape.breathe()
	-- Caras: se descartan las que se quedan sin área
	local A: { number }, B: { number }, C: { number } = {}, {}, {}
	local FX: { number }, FY: { number }, FZ: { number }, FL: { number } = {}, {}, {}, {}
	local volume = 0
	local m = 0
	for i = 1, #T, 3 do
		local a, b, c = remap[T[i]], remap[T[i + 1]], remap[T[i + 2]]
		if a ~= b and b ~= c and a ~= c then
			local ax, ay, az = PX[a], PY[a], PZ[a]
			local ux, uy, uz = PX[b] - ax, PY[b] - ay, PZ[b] - az
			local vx, vy, vz = PX[c] - ax, PY[c] - ay, PZ[c] - az
			local fx, fy, fz = uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx
			local len = sqrt(fx * fx + fy * fy + fz * fz)
			if len > 1e-7 then
				m += 1
				A[m], B[m], C[m] = a, b, c
				FX[m], FY[m], FZ[m], FL[m] = fx, fy, fz, len
				volume += ax * fx + ay * fy + az * fz
			end
		end
	end
	if (solid and volume < 0) or flip then
		for i = 1, m do
			B[i], C[i] = C[i], B[i]
			FX[i], FY[i], FZ[i] = -FX[i], -FY[i], -FZ[i]
		end
	end
	-- Caras que tocan cada vértice
	local head: { number }, nextOf: { number }, faceOf: { number } = table.create(#PX - base, 0), {}, {}
	local links = 0
	for i = 1, m do
		for k = 1, 3 do
			local v = (if k == 1 then A[i] elseif k == 2 then B[i] else C[i]) - base
			links += 1
			nextOf[links], faceOf[links] = head[v], i
			head[v] = links
		end
	end
	Shape.breathe()
	local limit = cos(math.rad(crease or 42))
	local NX, NY, NZ, TP, TN = self.nx, self.ny, self.nz, self.tp, self.tn
	local own: { { number } } = {}
	for i = 1, m do
		local fx, fy, fz, fl = FX[i], FY[i], FZ[i], FL[i]
		for k = 1, 3 do
			local p = if k == 1 then A[i] elseif k == 2 then B[i] else C[i]
			local v = p - base
			local sx, sy, sz = 0, 0, 0
			local l = head[v]
			while l ~= 0 do
				local f = faceOf[l]
				if f == i or (fx * FX[f] + fy * FY[f] + fz * FZ[f]) > limit * fl * FL[f] then
					sx += FX[f]
					sy += FY[f]
					sz += FZ[f]
				end
				l = nextOf[l]
			end
			local s = sqrt(sx * sx + sy * sy + sz * sz)
			if s < 1e-9 then
				sx, sy, sz, s = fx, fy, fz, fl
			end
			sx, sy, sz = sx / s, sy / s, sz / s
			local list = own[v]
			if not list then
				list = {}
				own[v] = list
			end
			local id = 0
			for _, n in list do
				if NX[n] * sx + NY[n] * sy + NZ[n] * sz > 0.9995 then
					id = n
					break
				end
			end
			if id == 0 then
				id = #NX + 1
				NX[id], NY[id], NZ[id] = sx, sy, sz
				table.insert(list, id)
			end
			local at = #TP + 1
			TP[at], TN[at] = p, id
		end
	end
	self.x, self.y, self.z, self.t = {}, {}, {}, {}
	Shape.breathe()
end

------------------------------------------------------------------ primitivas
-- Malla de (nu+1)×(nv+1) puntos; fn(i, j) con i en 0..nu, j en 0..nv
function Shape.grid(self: Shape, nu: number, nv: number, fn: (number, number) -> (number, number, number)): (number) -> number
	local first = #self.x
	for i = 0, nu do
		for j = 0, nv do
			self:vertex(fn(i, j))
		end
	end
	local row = nv + 1
	for i = 0, nu - 1 do
		for j = 0, nv - 1 do
			local a = first + i * row + j + 1
			self:quad(a, a + 1, a + row + 1, a + row)
		end
	end
	return function(i: number): number
		return first + i * row + 1
	end
end

-- Une una serie de anillos con el mismo número de puntos {x,y,z, x,y,z, …}
function Shape.loft(self: Shape, rings: { { number } }, options: { caps: boolean?, open: boolean?, crease: number?, flip: boolean? }?)
	local o = options or {}
	local n = #rings[1] // 3
	local caps = o.caps ~= false
	local first = #self.x
	for _, r in rings do
		for k = 1, n * 3, 3 do
			self:vertex(r[k], r[k + 1], r[k + 2])
		end
	end
	for i = 0, #rings - 2 do
		for k = 0, (if o.open then n - 2 else n - 1) do
			local k2 = (k + 1) % n
			self:quad(first + i * n + k + 1, first + i * n + k2 + 1, first + (i + 1) * n + k2 + 1, first + (i + 1) * n + k + 1)
		end
	end
	if caps and not o.open then
		for side = 0, 1 do
			local at = first + (if side == 0 then 0 else (#rings - 1) * n)
			local cx, cy, cz = 0, 0, 0
			for k = 1, n do
				cx += self.x[at + k]
				cy += self.y[at + k]
				cz += self.z[at + k]
			end
			local c = self:vertex(cx / n, cy / n, cz / n)
			for k = 1, n do
				local k2 = k % n + 1
				if side == 0 then
					self:tri(c, at + k2, at + k)
				else
					self:tri(c, at + k, at + k2)
				end
			end
		end
	end
	self:close(caps and not o.open, o.crease, o.flip)
end

local function matrix(cf: CFrame): (number, number, number, number, number, number, number, number, number, number, number, number)
	return cf:GetComponents()
end

function Shape.ellipsoid(self: Shape, cf: CFrame, rx: number, ry: number, rz: number, seg: number?, from: number?, to: number?)
	local x0, y0, z0, a, b, c, d, e, f, g, h, i9 = matrix(cf)
	local n = seg or 12
	local rows = math.max(4, n // 2)
	local v0, v1 = from or -PI / 2, to or PI / 2
	self:grid(n, rows, function(i, j)
		local u, v = i / n * PI * 2, v0 + (v1 - v0) * j / rows
		local x, y, z = cos(u) * cos(v) * rx, sin(v) * ry, sin(u) * cos(v) * rz
		return x0 + a * x + b * y + c * z, y0 + d * x + e * y + f * z, z0 + g * x + h * y + i9 * z
	end)
	self:close(true, 60)
end

-- Caja de aristas redondeadas
function Shape.box(self: Shape, cf: CFrame, sx: number, sy: number, sz: number, bevel: number?, seg: number?)
	local x0, y0, z0, a, b, c, d, e, f, g, h, i9 = matrix(cf)
	local r = math.min(bevel or 0.05, sx / 2, sy / 2, sz / 2)
	local s = seg or 1
	local hx, hy, hz = sx / 2 - r, sy / 2 - r, sz / 2 - r
	local function at(q: number, k: number, v: number, top: number): (number, number, number)
		local u = (q + k / s) * PI / 2
		local cu, su = cos(u), sin(u)
		local ox = if q == 0 or q == 3 then hx else -hx
		local oz = if q < 2 then hz else -hz
		local cv = cos(v)
		local x, y, z = cu * cv * r + ox, sin(v) * r + top * hy, su * cv * r + oz
		return x0 + a * x + b * y + c * z, y0 + d * x + e * y + f * z, z0 + g * x + h * y + i9 * z
	end
	local n = 4 * (s + 1)
	local rings: { { number } } = {}
	for _, top in { -1, 1 } do
		for j = 0, s do
			local v = if top < 0 then -PI / 2 + PI / 2 * j / s else PI / 2 * j / s
			local ring = {}
			for k = 0, n - 1 do
				local x, y, z = at(k // (s + 1), k % (s + 1), v, top)
				table.insert(ring, x)
				table.insert(ring, y)
				table.insert(ring, z)
			end
			table.insert(rings, ring)
		end
	end
	self:loft(rings, { crease = if s > 1 then 50 else 30 })
end

-- Cuerpo de revolución alrededor del eje Y de cf. Perfil {radio, altura}, de abajo arriba.
function Shape.lathe(self: Shape, cf: CFrame, profile: { { number } }, seg: number?, crease: number?, arc: { number }?)
	local x0, y0, z0, a, b, c, d, e, f, g, h, i9 = matrix(cf)
	local n = seg or 16
	local u0, u1 = if arc then arc[1] else 0, if arc then arc[2] else PI * 2
	local solid = profile[1][1] < 1e-3 and profile[#profile][1] < 1e-3 or (profile[1][1] == profile[#profile][1] and profile[1][2] == profile[#profile][2])
	self:grid(n, #profile - 1, function(i, j)
		local u = u0 + (u1 - u0) * i / n
		local p = profile[j + 1]
		local x, y, z = cos(u) * p[1], p[2], sin(u) * p[1]
		return x0 + a * x + b * y + c * z, y0 + d * x + e * y + f * z, z0 + g * x + h * y + i9 * z
	end)
	self:close(solid, crease or 40)
end

function Shape.cylinder(self: Shape, cf: CFrame, r: number, len: number, seg: number?, bevel: number?, r2: number?)
	local top = r2 or r
	local b = math.min(bevel or 0, len / 3, r * 0.9, top * 0.9)
	local h = len / 2
	local profile = if b > 0 then { { 0, -h }, { r - b, -h }, { r, -h + b }, { top, h - b }, { top - b, h }, { 0, h } } else { { 0, -h }, { r, -h }, { top, h }, { 0, h } }
	self:lathe(cf, profile, seg or 14, 35)
end

-- Tubo que recorre puntos {x,y,z}. `radius` puede cambiar a lo largo (0..1) y `flat` aplasta la sección.
function Shape.tube(self: Shape, points: { { number } }, radius: number | Fn, sides: number?, flat: number?, normal: { number }?)
	local n = #points
	local s = sides or 8
	local rings: { { number } } = {}
	local nx, ny, nz = 0, 1, 0
	if normal then
		nx, ny, nz = normal[1], normal[2], normal[3]
	end
	for i = 1, n do
		local p, q = points[math.max(1, i - 1)], points[math.min(n, i + 1)]
		local tx, ty, tz = q[1] - p[1], q[2] - p[2], q[3] - p[3]
		local l = sqrt(tx * tx + ty * ty + tz * tz)
		tx, ty, tz = tx / l, ty / l, tz / l
		-- Transporte del marco: la sección no se retuerce
		local dt = nx * tx + ny * ty + nz * tz
		if abs(dt) > 0.98 then
			nx, ny, nz = 1, 0, 0
			dt = tx
			if abs(dt) > 0.98 then
				nx, ny, nz, dt = 0, 0, 1, tz
			end
		end
		nx, ny, nz = nx - tx * dt, ny - ty * dt, nz - tz * dt
		l = sqrt(nx * nx + ny * ny + nz * nz)
		nx, ny, nz = nx / l, ny / l, nz / l
		local bx, by, bz = ty * nz - tz * ny, tz * nx - tx * nz, tx * ny - ty * nx
		local r = if type(radius) == "number" then radius else radius((i - 1) / (n - 1))
		local ring = table.create(s * 3)
		for k = 0, s - 1 do
			local u = k / s * PI * 2
			local cu, su = cos(u) * r * (flat or 1), sin(u) * r
			ring[k * 3 + 1] = points[i][1] + nx * cu + bx * su
			ring[k * 3 + 2] = points[i][2] + ny * cu + by * su
			ring[k * 3 + 3] = points[i][3] + nz * cu + bz * su
		end
		table.insert(rings, ring)
	end
	self:loft(rings, { crease = if s < 6 then 30 else 62 })
end

function Shape.torus(self: Shape, cf: CFrame, big: number, small: number, seg: number?, sides: number?, arc: { number }?)
	local profile = {}
	local s = sides or 8
	for j = 0, s do
		local v = j / s * PI * 2
		table.insert(profile, { big + cos(v) * small, sin(v) * small })
	end
	self:lathe(cf, profile, seg or 20, 60, arc)
end

-- Chapa recortada: contorno {x,y} en el plano XY de cf, grosor en Z y canto biselado
function Shape.plate(self: Shape, cf: CFrame, outline: { { number } }, depth: number, bevel: number?)
	local x0, y0, z0, a, b, c, d, e, f, g, h, i9 = matrix(cf)
	local n = #outline
	local r = bevel or 0
	local cx, cy = 0, 0
	for _, p in outline do
		cx += p[1] / n
		cy += p[2] / n
	end
	local rings = {}
	local function ring(z: number, inset: number)
		local out = {}
		for i, p in outline do
			local q, s = outline[(i - 2) % n + 1], outline[i % n + 1]
			local ex, ey = s[1] - q[1], s[2] - q[2]
			local l = sqrt(ex * ex + ey * ey)
			local ox, oy = -ey / l, ex / l
			if ox * (cx - p[1]) + oy * (cy - p[2]) < 0 then
				ox, oy = -ox, -oy
			end
			local x, y = p[1] + ox * inset, p[2] + oy * inset
			table.insert(out, x0 + a * x + b * y + c * z)
			table.insert(out, y0 + d * x + e * y + f * z)
			table.insert(out, z0 + g * x + h * y + i9 * z)
		end
		table.insert(rings, out)
	end
	if r > 0 then
		ring(-depth / 2, r)
		ring(-depth / 2 + r, 0)
		ring(depth / 2 - r, 0)
		ring(depth / 2, r)
	else
		ring(-depth / 2, 0)
		ring(depth / 2, 0)
	end
	self:loft(rings, { crease = 32 })
end

-- Lámina pegada a una superficie: fn(u, v) da el punto; se separa `lift` siguiendo la normal
function Shape.sheet(self: Shape, nu: number, nv: number, fn: (number, number) -> (number, number, number), lift: number?, flip: boolean?)
	local d = lift or 0
	local e = 1e-3
	self:grid(nu, nv, function(i, j)
		local u, v = i / nu, j / nv
		local x, y, z = fn(u, v)
		if d == 0 then
			return x, y, z
		end
		local u2, v2 = if u > 0.5 then u - e else u + e, if v > 0.5 then v - e else v + e
		local ax, ay, az = fn(u2, v)
		local bx, by, bz = fn(u, v2)
		local su, sv = if u > 0.5 then -1 else 1, if v > 0.5 then -1 else 1
		ax, ay, az = (ax - x) * su, (ay - y) * su, (az - z) * su
		bx, by, bz = (bx - x) * sv, (by - y) * sv, (bz - z) * sv
		-- Mismo sentido que las caras de grid(): v × u
		local nx, ny, nz = by * az - bz * ay, bz * ax - bx * az, bx * ay - by * ax
		local l = sqrt(nx * nx + ny * ny + nz * nz)
		if l < 1e-12 then
			return x, y, z
		end
		local k = d / l * (if flip then -1 else 1)
		return x + nx * k, y + ny * k, z + nz * k
	end)
	self:close(false, 50, flip)
end

------------------------------------------------------------------ cuerpos estirados
-- Cuerpo a lo largo de Z definido por secciones { z, centro Y, medio ancho, alto arriba, alto abajo, cuadratura }.
-- `nose` y `tail` son los largos de remate redondeado en cada extremo.
export type Pod = { x: (number, number) -> number, draw: (Shape, number, number, number?) -> (), z0: number, z1: number, at: (number) -> (number, number, number, number, number) }
function Shape.pod(sections: { { number } }, nose: number, tail: number): Pod
	local col: { Fn } = {}
	for c = 2, 6 do
		local pts = {}
		for _, s in sections do
			table.insert(pts, { s[1], s[c] or 2.4 })
		end
		col[c - 1] = Shape.spline(pts)
	end
	local z0, z1 = sections[1][1], sections[#sections][1]
	local function at(z: number): (number, number, number, number, number)
		local k = 1
		if nose > 0 and z < z0 + nose then
			local d = math.min((z0 + nose - z) / nose, 1)
			k = sqrt(1 - d * d)
		elseif tail > 0 and z > z1 - tail then
			local d = math.min((z - z1 + tail) / tail, 1)
			k = sqrt(1 - d * d)
		end
		k = math.max(k, 0.03)
		return col[1](z), col[2](z) * k, col[3](z) * k, col[4](z) * k, col[5](z)
	end
	local pod = { z0 = z0, z1 = z1, at = at }
	-- Medio ancho de la superficie a una altura dada: para pegar vinilos, luces y tapas
	function pod.x(z: number, y: number): number
		local cy, w, up, down, e = at(z)
		local t = abs(y - cy) / (if y > cy then up else down)
		return if t >= 1 then 0 else w * (1 - t ^ e) ^ (1 / e)
	end
	function pod.draw(shape: Shape, steps: number, sides: number, crease: number?)
		local cuts = {}
		if nose > 0 then
			for i = 0, 4 do
				table.insert(cuts, z0 + nose * (1 - cos(i / 5 * PI / 2)))
			end
		end
		for _, z in Shape.range(z0 + nose, z1 - tail, steps) do
			table.insert(cuts, z)
		end
		if tail > 0 then
			for i = 4, 0, -1 do
				table.insert(cuts, z1 - tail * (1 - cos(i / 5 * PI / 2)))
			end
		end
		local rings = {}
		for _, z in cuts do
			local cy, w, up, down, e = at(z)
			local ring = {}
			for k = 0, sides - 1 do
				local u = k / sides * PI * 2
				local c, s = cos(u), sin(u)
				table.insert(ring, w * math.sign(c) * abs(c) ^ (2 / e))
				table.insert(ring, cy + (if s > 0 then up else down) * math.sign(s) * abs(s) ^ (2 / e))
				table.insert(ring, z)
			end
			table.insert(rings, ring)
		end
		shape:loft(rings, { crease = crease or 50 })
	end
	return pod
end

------------------------------------------------------------------ resultado
export type Bounds = { cx: number, cy: number, cz: number, sx: number, sy: number, sz: number }
function Shape.bounds(self: Shape): Bounds
	local ax, ay, az, bx, by, bz = math.huge, math.huge, math.huge, -math.huge, -math.huge, -math.huge
	for i = 1, #self.px do
		local x, y, z = self.px[i], self.py[i], self.pz[i]
		ax, ay, az = math.min(ax, x), math.min(ay, y), math.min(az, z)
		bx, by, bz = math.max(bx, x), math.max(by, y), math.max(bz, z)
	end
	return { cx = (ax + bx) / 2, cy = (ay + by) / 2, cz = (az + bz) / 2, sx = math.max(bx - ax, 0.01), sy = math.max(by - ay, 0.01), sz = math.max(bz - az, 0.01) }
end

function Shape.triangles(self: Shape): number
	return #self.tp // 3
end

function Shape.move(self: Shape, x: number, y: number, z: number)
	for i = 1, #self.px do
		self.px[i] += x
		self.py[i] += y
		self.pz[i] += z
	end
end

-- Volumen con grosor: cara exterior outer(u, v) y cara interior inner(u, v), con u, v en 0..1
function Shape.panel(self: Shape, nu: number, nv: number, outer: (number, number) -> (number, number, number), inner: (number, number) -> (number, number, number), crease: number?)
	local rings = {}
	for i = 0, nu do
		local ring = {}
		local function put(x: number, y: number, z: number)
			table.insert(ring, x)
			table.insert(ring, y)
			table.insert(ring, z)
		end
		for j = 0, nv do
			put(outer(i / nu, j / nv))
		end
		for j = nv, 0, -1 do
			put(inner(i / nu, j / nv))
		end
		table.insert(rings, ring)
	end
	self:loft(rings, { crease = crease or 45 })
end

-- Bloque de aristas vivas entre dos esquinas; `skip` quita caras que no se ven: l r (x), d u (y), f b (z)
local FACES = {
	{ "l", -1, 0, 0, 1, 5, 7, 3 }, { "r", 1, 0, 0, 2, 4, 8, 6 }, { "d", 0, -1, 0, 1, 2, 6, 5 },
	{ "u", 0, 1, 0, 3, 7, 8, 4 }, { "f", 0, 0, -1, 1, 3, 4, 2 }, { "b", 0, 0, 1, 5, 6, 8, 7 },
} :: { { any } }
function Shape.block(self: Shape, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, skip: string?)
	local p, q, t = #self.px, #self.nx, #self.tp
	for i = 0, 7 do
		self.px[p + i + 1] = if i % 2 == 0 then x0 else x1
		self.py[p + i + 1] = if i // 2 % 2 == 0 then y0 else y1
		self.pz[p + i + 1] = if i < 4 then z0 else z1
	end
	for _, f in FACES do
		if not (skip and string.find(skip, f[1], 1, true)) then
			q += 1
			self.nx[q], self.ny[q], self.nz[q] = f[2], f[3], f[4]
			for _, i in { 5, 6, 7, 5, 7, 8 } do
				t += 1
				self.tp[t], self.tn[t] = p + f[i], q
			end
		end
	end
end

-- Hoja: rombo de dos caras con la normal que se le diga, para que la copa se ilumine como un volumen
function Shape.leaf(self: Shape, x: number, y: number, z: number, u: Vector3, v: Vector3, n: Vector3, fold: number)
	local p, q = #self.px, #self.nx
	local lx, ly, lz = n.X * fold, n.Y * fold, n.Z * fold
	self.px[p + 1], self.py[p + 1], self.pz[p + 1] = x, y, z
	self.px[p + 2], self.py[p + 2], self.pz[p + 2] = x + u.X * 0.5 + v.X + lx, y + u.Y * 0.5 + v.Y + ly, z + u.Z * 0.5 + v.Z + lz
	self.px[p + 3], self.py[p + 3], self.pz[p + 3] = x + u.X, y + u.Y, z + u.Z
	self.px[p + 4], self.py[p + 4], self.pz[p + 4] = x + u.X * 0.5 - v.X + lx, y + u.Y * 0.5 - v.Y + ly, z + u.Z * 0.5 - v.Z + lz
	local a, b = (n + v * 0.4).Unit, (n - v * 0.4).Unit
	self.nx[q + 1], self.ny[q + 1], self.nz[q + 1] = a.X, a.Y, a.Z
	self.nx[q + 2], self.ny[q + 2], self.nz[q + 2] = b.X, b.Y, b.Z
	-- Orden de los vértices según hacia dónde mira la normal
	local cross = u:Cross(v)
	local out = cross.X * n.X + cross.Y * n.Y + cross.Z * n.Z > 0
	local t = #self.tp
	local face = if out then { 1, 3, 2, 1, 4, 3 } else { 1, 2, 3, 1, 3, 4 }
	for i = 1, 6 do
		self.tp[t + i] = p + face[i]
		self.tn[t + i] = q + (if i <= 3 then 1 else 2)
	end
end

-- Refleja en el plano X = 0 sin duplicar
function Shape.reflect(self: Shape)
	for i = 1, #self.px do
		self.px[i] = -self.px[i]
	end
	for i = 1, #self.nx do
		self.nx[i] = -self.nx[i]
	end
	for i = 1, #self.tp, 3 do
		self.tp[i + 1], self.tp[i + 2] = self.tp[i + 2], self.tp[i + 1]
		self.tn[i + 1], self.tn[i + 2] = self.tn[i + 2], self.tn[i + 1]
	end
end

-- Añade otra geometría ya cerrada
function Shape.merge(self: Shape, other: Shape)
	local n, m = #self.px, #self.nx
	for i = 1, #other.px do
		self.px[n + i], self.py[n + i], self.pz[n + i] = other.px[i], other.py[i], other.pz[i]
	end
	for i = 1, #other.nx do
		self.nx[m + i], self.ny[m + i], self.nz[m + i] = other.nx[i], other.ny[i], other.nz[i]
	end
	local t = #self.tp
	for i = 1, #other.tp do
		self.tp[t + i], self.tn[t + i] = other.tp[i] + n, other.tn[i] + m
	end
end

-- Igual, pero colocada en `cf` y con escala
function Shape.place(self: Shape, other: Shape, cf: CFrame, scale: Vector3)
	local n, m = #self.px, #self.nx
	self:merge(other)
	local turn = cf.Rotation
	for i = 1, #other.px do
		local p = cf * (Vector3.new(other.px[i], other.py[i], other.pz[i]) * scale)
		self.px[n + i], self.py[n + i], self.pz[n + i] = p.X, p.Y, p.Z
	end
	for i = 1, #other.nx do
		local v = (turn * (Vector3.new(other.nx[i], other.ny[i], other.nz[i]) / scale)).Unit
		self.nx[m + i], self.ny[m + i], self.nz[m + i] = v.X, v.Y, v.Z
	end
end

-- Simetría: copia todo lo construido al otro lado del plano X = 0
function Shape.mirror(self: Shape)
	local n, m, t = #self.px, #self.nx, #self.tp
	for i = 1, n do
		self.px[n + i], self.py[n + i], self.pz[n + i] = -self.px[i], self.py[i], self.pz[i]
	end
	for i = 1, m do
		self.nx[m + i], self.ny[m + i], self.nz[m + i] = -self.nx[i], self.ny[i], self.nz[i]
	end
	for i = 1, t, 3 do
		self.tp[t + i], self.tp[t + i + 1], self.tp[t + i + 2] = self.tp[i] + n, self.tp[i + 2] + n, self.tp[i + 1] + n
		self.tn[t + i], self.tn[t + i + 1], self.tn[t + i + 2] = self.tn[i] + m, self.tn[i + 2] + m, self.tn[i + 1] + m
	end
end

return Shape
