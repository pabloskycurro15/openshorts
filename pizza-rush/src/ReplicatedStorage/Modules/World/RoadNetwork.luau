--!strict
--!native
-- Grafo de carreteras. Es la única fuente de verdad: de aquí salen el asfalto que se ve,
-- los carriles del tráfico, las rutas del GPS y las direcciones de reparto.
local CityLayout = require(script.Parent.CityLayout)

local RoadNetwork = {}

export type Node = {
	id: number,
	pos: Vector3,
	edges: { number },
	kind: string, -- "cross" | "roundabout" | "joint" | "end"
	signal: boolean,
	halfX: number,
	halfZ: number,
	radius: number,
}

export type Edge = {
	id: number,
	a: number,
	b: number,
	class: string,
	width: number,
	name: string,
	district: string,
	points: { Vector3 },
	cum: { number },
	length: number,
	trimA: number,
	trimB: number,
	straight: boolean,
	bridge: { number }?, -- tramo elevado, en studs a lo largo de la calle
	tunnel: { number }?,
}

export type Network = {
	nodes: { Node },
	edges: { Edge },
	grid: { [number]: { Ref } },
}

-- Tramo indexado: inicio (ax, ay, az), vector (dx, dy, dz) y media anchura, ya en números sueltos
export type Ref = { edge: number, seg: number, ax: number, ay: number, az: number, dx: number, dy: number, dz: number, half: number }

export type Location = { edge: number, s: number, pos: Vector3, dir: Vector3, dist: number }

RoadNetwork.ROUNDABOUT_RADIUS = 62
RoadNetwork.ROUNDABOUT_ISLAND = 26
RoadNetwork.ROUNDABOUT_LANE = 44

local CELL = 100
local function cellKey(cx: number, cz: number): number
	return (cx + 500) * 1000 + (cz + 500)
end

local function flat(v: Vector3): Vector3
	return Vector3.new(v.X, 0, v.Z)
end

local function catmull(p0: Vector3, p1: Vector3, p2: Vector3, p3: Vector3, t: number): Vector3
	local t2, t3 = t * t, t * t * t
	return (p1 * 2 + (p2 - p0) * t + (p0 * 2 - p1 * 5 + p2 * 4 - p3) * t2 + (p1 * 3 - p0 - p2 * 3 + p3) * t3) * 0.5
end

local function splinePoints(control: { { number } }, step: number): { Vector3 }
	local pts: { Vector3 } = {}
	for _, c in control do
		table.insert(pts, Vector3.new(c[1], c[2], c[3]))
	end
	local out = { pts[1] }
	for i = 1, #pts - 1 do
		local p0 = pts[i - 1] or (pts[1] * 2 - pts[2])
		local p3 = pts[i + 2] or (pts[#pts] * 2 - pts[#pts - 1])
		local n = math.max(1, math.round((pts[i + 1] - pts[i]).Magnitude / step))
		for k = 1, n do
			table.insert(out, catmull(p0, pts[i], pts[i + 1], p3, k / n))
		end
	end
	return out
end

local function cumulative(points: { Vector3 }): ({ number }, number)
	local cum = { 0 }
	for i = 2, #points do
		cum[i] = cum[i - 1] + (points[i] - points[i - 1]).Magnitude
	end
	return cum, cum[#points]
end

function RoadNetwork.build(): Network
	local net: Network = { nodes = {}, edges = {}, grid = {} }
	local nodeByKey: { [string]: number } = {}

	local function nodeAt(p: Vector3): number
		local key = string.format("%d:%d:%d", math.round(p.X), math.round(p.Y / 8), math.round(p.Z))
		local id = nodeByKey[key]
		if id then
			return id
		end
		id = #net.nodes + 1
		nodeByKey[key] = id
		net.nodes[id] =
			{ id = id, pos = p, edges = {}, kind = "cross", signal = false, halfX = 0, halfZ = 0, radius = 0 }
		return id
	end

	local function addEdge(points: { Vector3 }, class: string, width: number, name: string, straight: boolean): Edge
		local cum, length = cumulative(points)
		local mid = points[math.max(1, math.floor(#points / 2 + 0.5))]:Lerp(points[#points // 2 + 1], 0.5)
		local e: Edge = {
			id = #net.edges + 1,
			a = nodeAt(points[1]),
			b = nodeAt(points[#points]),
			class = class,
			width = width,
			name = name,
			district = CityLayout.districtAt(mid.X, mid.Z).id,
			points = points,
			cum = cum,
			length = length,
			trimA = 0,
			trimB = 0,
			straight = straight,
		}
		net.edges[e.id] = e
		table.insert(net.nodes[e.a].edges, e.id)
		table.insert(net.nodes[e.b].edges, e.id)
		return e
	end

	-- 1. Trama ortogonal: cada línea se corta donde la cruza otra o donde nace una carretera curva.
	local extraNodes: { Vector3 } = {}
	for _, spline in CityLayout.SPLINES do
		local first, last = spline.points[1], spline.points[#spline.points]
		table.insert(extraNodes, Vector3.new(first[1], first[2], first[3]))
		table.insert(extraNodes, Vector3.new(last[1], last[2], last[3]))
	end
	local sky = CityLayout.SKYWAY.points
	table.insert(extraNodes, Vector3.new(sky[1][1], 0, sky[1][3]))
	table.insert(extraNodes, Vector3.new(sky[#sky][1], 0, sky[#sky][3]))

	local coastNodes: { [number]: boolean } = { [0] = true, [CityLayout.S] = true }
	for index, line in CityLayout.LINES do
		local to = line.to
		if to == 1e4 then
			to = CityLayout.coastX(line.at)
			coastNodes[line.at] = true
		end
		local cuts: { [number]: boolean } = { [line.from] = true, [to] = true }
		for _, other in CityLayout.LINES do
			if other.axis ~= line.axis then
				local otherTo = if other.to == 1e4 then CityLayout.coastX(other.at) else other.to
				if
					other.at > line.from
					and other.at < to
					and line.at >= other.from
					and line.at <= otherTo
				then
					cuts[other.at] = true
				end
			end
		end
		for _, p in extraNodes do
			local along = if line.axis == "x" then p.Z else p.X
			local across = if line.axis == "x" then p.X else p.Z
			if p.Y < 4 and math.abs(across - line.at) < 1 and along > line.from + 1 and along < to - 1 then
				cuts[along] = true
			end
		end
		local sorted: { number } = {}
		for c in cuts do
			table.insert(sorted, c)
		end
		table.sort(sorted)
		for i = 1, #sorted - 1 do
			local function at(v: number): Vector3
				return if line.axis == "x" then Vector3.new(line.at, 0, v) else Vector3.new(v, 0, line.at)
			end
			local mid = at((sorted[i] + sorted[i + 1]) / 2)
			local names = CityLayout.districtAt(mid.X, mid.Z).streets
			local name = if line.class == "highway"
				then "Circunvalación"
				elseif line.at == 0 and line.axis == "z" then "Avenida Pepperoni"
				elseif line.at == 0 then "Avenida Mozzarella"
				elseif line.class == "alley" then "Callejón de " .. names[index % #names + 1]
				else names[index % #names + 1]
			local width = CityLayout.CLASSES[line.class].width
			local river = CityLayout.RIVER
			if line.narrow and mid.X > river.x0 - 90 and mid.X < river.x1 + 60 then
				width = 26 -- puente estrecho
			end
			addEdge({ at(sorted[i]), at(sorted[i + 1]) }, line.class, width, name, true)
		end
	end

	-- 2. Carretera de la costa.
	local zs: { number } = {}
	for z in coastNodes do
		table.insert(zs, z)
	end
	table.sort(zs)
	for i = 1, #zs - 1 do
		local pts = {}
		local n = math.round((zs[i + 1] - zs[i]) / 20)
		for k = 0, n do
			local z = zs[i] + (zs[i + 1] - zs[i]) * k / n
			table.insert(pts, Vector3.new(CityLayout.coastX(z), 0, z))
		end
		local e = addEdge(pts, "avenue", CityLayout.CLASSES.avenue.width, "Paseo Marítimo", false)
		e.district = "beach"
	end

	-- 3. Carreteras curvas, partidas donde otra curva enlaza con ellas.
	for _, spline in CityLayout.SPLINES do
		local pts = splinePoints(spline.points, 20)
		local _, total = cumulative(pts)
		local startIndex = 1
		local offset = 0
		for i = 2, #pts do
			local isCut = i == #pts
			for _, p in extraNodes do
				isCut = isCut or (p - pts[i]).Magnitude < 1
			end
			if isCut then
				local sub = table.move(pts, startIndex, i, 1, {})
				local e = addEdge(sub, spline.class, CityLayout.CLASSES[spline.class].width, spline.name, false)
				local function clip(range: { number }?): { number }?
					if not range then
						return nil
					end
					local from = math.max(range[1] * total - offset, 0)
					local to = math.min(range[2] * total - offset, e.length)
					return if to - from > 20 then { from, to } else nil
				end
				e.bridge = clip(spline.bridge)
				e.tunnel = clip(spline.tunnel)
				offset += e.length
				startIndex = i
			end
		end
	end
	do
		local spline = CityLayout.SKYWAY
		local pts: { Vector3 } = {}
		for _, c in spline.points do
			table.insert(pts, Vector3.new(c[1], c[2], c[3]))
		end
		local e = addEdge(pts, "skyway", CityLayout.CLASSES.skyway.width, spline.name, false)
		e.district = "downtown"
		e.bridge = { 40, e.length - 40 }
	end

	-- 4. Tamaño y tipo de cada cruce.
	for _, node in net.nodes do
		local avenues, minor, highways = 0, 0, 0
		for _, id in node.edges do
			local e = net.edges[id]
			local dir = RoadNetwork.directionAtNode(net, e, node.id)
			if math.abs(dir.X) > math.abs(dir.Z) then
				node.halfZ = math.max(node.halfZ, e.width / 2)
			else
				node.halfX = math.max(node.halfX, e.width / 2)
			end
			if e.class == "avenue" or e.class == "skyway" then
				avenues += 1
			elseif e.class == "highway" then
				highways += 1
			elseif e.class ~= "alley" then
				minor += 1
			end
		end
		if node.halfX == 0 then
			node.halfX = node.halfZ
		end
		if node.halfZ == 0 then
			node.halfZ = node.halfX
		end
		node.radius = math.max(node.halfX, node.halfZ)
		local real = avenues + minor + highways
		if node.pos.Y > 4 then
			node.kind = "joint"
		elseif #node.edges == 1 then
			node.kind = "end"
		end
		node.signal = real >= 3 and (avenues + highways) >= 2 and node.kind == "cross"
		for _, r in CityLayout.ROUNDABOUTS do
			if math.abs(node.pos.X - r.x) < 2 and math.abs(node.pos.Z - r.z) < 2 then
				node.kind = "roundabout"
				node.signal = false
				node.radius = RoadNetwork.ROUNDABOUT_RADIUS
				node.halfX, node.halfZ = node.radius, node.radius
			end
		end
	end

	for _, e in net.edges do
		for _, side in { "a", "b" } do
			local node = net.nodes[if side == "a" then e.a else e.b]
			local dir = RoadNetwork.directionAtNode(net, e, node.id)
			local trim = if node.kind == "roundabout"
				then node.radius - 4
				elseif node.kind == "joint" then e.width / 2
				elseif math.abs(dir.X) > math.abs(dir.Z) then node.halfX
				else node.halfZ
			if side == "a" then
				e.trimA = trim
			else
				e.trimB = trim
			end
		end
		for i = 1, #e.points - 1 do
			local p, q = e.points[i], e.points[i + 1]
			local n = math.max(1, math.ceil(flat(q - p).Magnitude / (CELL / 2)))
			local seen: { [number]: boolean } = {}
			local d = q - p
			local ref: Ref = { edge = e.id, seg = i, ax = p.X, ay = p.Y, az = p.Z, dx = d.X, dy = d.Y, dz = d.Z, half = e.width / 2 }
			for k = 0, n do
				local m = p:Lerp(q, k / n)
				local key = cellKey(math.floor(m.X / CELL), math.floor(m.Z / CELL))
				if not seen[key] then
					seen[key] = true
					net.grid[key] = net.grid[key] or {}
					table.insert(net.grid[key], ref)
				end
			end
		end
	end
	return net
end

-- Dirección (unitaria, horizontal) con la que una calle SALE de un nodo.
function RoadNetwork.directionAtNode(_net: Network, e: Edge, nodeId: number): Vector3
	local d = if e.a == nodeId then e.points[2] - e.points[1] else e.points[#e.points - 1] - e.points[#e.points]
	return flat(d).Unit
end

function RoadNetwork.sample(e: Edge, s: number): (Vector3, Vector3)
	s = math.clamp(s, 0, e.length)
	local lo, hi = 1, #e.points
	while hi - lo > 1 do
		local mid = (lo + hi) // 2
		if e.cum[mid] <= s then
			lo = mid
		else
			hi = mid
		end
	end
	local p, q = e.points[lo], e.points[hi]
	local span = e.cum[hi] - e.cum[lo]
	return p:Lerp(q, if span > 0 then (s - e.cum[lo]) / span else 0), (q - p).Unit
end

-- Punto de la red más próximo. Con `y` se distingue el viaducto de la calle de debajo.
function RoadNetwork.nearest(
	net: Network,
	pos: Vector3,
	maxDist: number?,
	accept: ((Edge) -> boolean)?
): Location?
	local limit = maxDist or 700
	local best: Location? = nil
	local bestScore = limit
	local cx, cz = math.floor(pos.X / CELL), math.floor(pos.Z / CELL)
	local maxRing = math.ceil(limit / CELL)
	local px, py, pz = pos.X, pos.Y, pos.Z
	for ring = 0, maxRing do
		if best and (ring - 1) * CELL > bestScore then
			break
		end
		for dx = -ring, ring do
			for dz = -ring, ring do
				if math.max(math.abs(dx), math.abs(dz)) == ring then
					local cell = net.grid[cellKey(cx + dx, cz + dz)]
					if cell then
						for _, ref in cell do
							if not accept or accept(net.edges[ref.edge]) then
								local dx, dz = ref.dx, ref.dz
								local t = math.clamp(((px - ref.ax) * dx + (pz - ref.az) * dz) / (dx * dx + dz * dz), 0, 1)
								local ox, oz = px - ref.ax - dx * t, pz - ref.az - dz * t
								local horizontal = math.sqrt(ox * ox + oz * oz)
								local score = horizontal + math.abs(py - ref.ay - ref.dy * t) * 1.5
								if score < bestScore then
									bestScore = score
									local e = net.edges[ref.edge]
									local d = Vector3.new(dx, ref.dy, dz)
									best = {
										edge = e.id,
										s = e.cum[ref.seg] + d.Magnitude * t,
										pos = Vector3.new(ref.ax + dx * t, ref.ay + ref.dy * t, ref.az + dz * t),
										dir = d.Unit,
										dist = horizontal,
									}
								end
							end
						end
					end
				end
			end
		end
	end
	return best
end

-- Distancia horizontal mínima desde un punto al borde de la calzada más cercana (negativa = encima).
function RoadNetwork.clearance(net: Network, x: number, z: number, y: number?): number
	local best = math.huge
	local cx, cz = math.floor(x / CELL), math.floor(z / CELL)
	for i = -1, 1 do
		for k = -1, 1 do
			local cell = net.grid[cellKey(cx + i, cz + k)]
			if cell then
				for _, r in cell do
					local dx, dz = r.dx, r.dz
					local t = math.clamp(((x - r.ax) * dx + (z - r.az) * dz) / (dx * dx + dz * dz), 0, 1)
					if y == nil or math.abs(r.ay + r.dy * t - y) < 14 then
						local ox, oz = x - r.ax - dx * t, z - r.az - dz * t
						best = math.min(best, math.sqrt(ox * ox + oz * oz) - r.half)
					end
				end
			end
		end
	end
	for _, r in CityLayout.ROUNDABOUTS do
		best = math.min(best, math.sqrt((x - r.x) ^ 2 + (z - r.z) ^ 2) - RoadNetwork.ROUNDABOUT_RADIUS)
	end
	return best
end

-- Vector a la derecha del sentido de la marcha (se circula por la derecha).
function RoadNetwork.right(dir: Vector3): Vector3
	return Vector3.new(-dir.Z, 0, dir.X).Unit
end

function RoadNetwork.other(e: Edge, nodeId: number): number
	return if e.a == nodeId then e.b else e.a
end

local cached: Network? = nil
function RoadNetwork.get(): Network
	if not cached then
		cached = RoadNetwork.build()
	end
	return cached :: Network
end

return RoadNetwork
