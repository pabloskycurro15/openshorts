--!strict
-- Geometría de carriles y giros. La comparten el tráfico (por dónde circulan los coches) y el
-- GPS (por dónde se dibuja la ruta).
local CityLayout = require(script.Parent.CityLayout)
local RoadNetwork = require(script.Parent.RoadNetwork)

local Lanes = {}

export type Path = { points: { Vector3 }, cum: { number }, length: number }

function Lanes.count(e: RoadNetwork.Edge): number
	return CityLayout.CLASSES[e.class].lanes
end

function Lanes.offset(e: RoadNetwork.Edge, lane: number): number
	local offsets = CityLayout.CLASSES[e.class].laneOffsets
	return offsets[math.clamp(lane, 1, #offsets)]
end

-- Tramo útil de una calle entre cruces, en el sentido de la marcha: u de 0 a span
function Lanes.span(e: RoadNetwork.Edge): number
	return math.max(e.length - e.trimA - e.trimB, 1)
end

-- Punto a distancia u del comienzo del tramo, circulando en sentido `dir` (1 = de a hacia b)
function Lanes.at(e: RoadNetwork.Edge, dir: number, offset: number, u: number): (Vector3, Vector3)
	local s = if dir > 0 then e.trimA + u else e.length - e.trimB - u
	local p, d = RoadNetwork.sample(e, s)
	d = d * dir
	return p + RoadNetwork.right(d) * offset, d
end

function Lanes.path(points: { Vector3 }): Path
	local cum = { 0 }
	for i = 2, #points do
		cum[i] = cum[i - 1] + (points[i] - points[i - 1]).Magnitude
	end
	return { points = points, cum = cum, length = cum[#points] }
end

function Lanes.along(path: Path, u: number): (Vector3, Vector3)
	local points, cum = path.points, path.cum
	u = math.clamp(u, 0, path.length)
	local i = 1
	while i < #points - 1 and cum[i + 1] < u do
		i += 1
	end
	local span = cum[i + 1] - cum[i]
	local a, b = points[i], points[i + 1]
	local d = b - a
	return a:Lerp(b, if span > 0 then (u - cum[i]) / span else 0), if d.Magnitude > 1e-3 then d.Unit else Vector3.zAxis
end

-- Une el final de un carril con el comienzo de otro a través de un cruce o una rotonda
function Lanes.connector(net: RoadNetwork.Network, from: RoadNetwork.Edge, fromDir: number, fromOffset: number, to: RoadNetwork.Edge, toDir: number, toOffset: number): Path
	local p0, d0 = Lanes.at(from, fromDir, fromOffset, Lanes.span(from))
	local p1, d1 = Lanes.at(to, toDir, toOffset, 0)
	local node = net.nodes[if fromDir > 0 then from.b else from.a]
	local points = {}
	if node.kind == "roundabout" then
		-- Se gira en sentido antihorario visto desde arriba: el ángulo atan2(z, x) decrece
		local c, r = node.pos, RoadNetwork.ROUNDABOUT_LANE
		local function angle(p: Vector3): number
			return math.atan2(p.Z - c.Z, p.X - c.X)
		end
		local a0, a1 = angle(p0) - 0.3, angle(p1) + 0.3
		while a1 >= a0 do
			a1 -= 2 * math.pi
		end
		table.insert(points, p0)
		local n = math.max(2, math.ceil((a0 - a1) / 0.22))
		for i = 0, n do
			local a = a0 + (a1 - a0) * i / n
			table.insert(points, Vector3.new(c.X + math.cos(a) * r, c.Y, c.Z + math.sin(a) * r))
		end
		table.insert(points, p1)
	else
		local reach = (p1 - p0).Magnitude * 0.42
		local c0, c1 = p0 + d0 * reach, p1 - d1 * reach
		local n = if d0:Dot(d1) > 0.98 then 2 else 8
		for i = 0, n do
			local t = i / n
			local k = 1 - t
			table.insert(points, p0 * (k * k * k) + c0 * (3 * k * k * t) + c1 * (3 * k * t * t) + p1 * (t * t * t))
		end
	end
	return Lanes.path(points)
end

-- Giro con signo entre dos direcciones: positivo a la derecha
function Lanes.turn(d0: Vector3, d1: Vector3): number
	return math.atan2(d0.X * d1.Z - d0.Z * d1.X, d0.X * d1.X + d0.Z * d1.Z)
end

return Lanes
