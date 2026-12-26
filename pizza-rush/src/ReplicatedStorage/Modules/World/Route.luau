--!strict
-- Rutas por carretera (A*). El GPS nunca inventa atajos: cada punto de la ruta está sobre una
-- calzada del grafo, y las calles cortadas no se atraviesan.
local CityLayout = require(script.Parent.CityLayout)
local Lanes = require(script.Parent.Lanes)
local RoadNetwork = require(script.Parent.RoadNetwork)

local Route = {}

export type Blocks = { closed: { [number]: boolean }, jams: { [number]: boolean } }
export type Step = { at: number, kind: string, name: string }
export type Result = { points: { Vector3 }, cum: { number }, length: number, steps: { Step }, edges: { number }, cost: number }

local NODE_COST = 28
local JAM_COST = 4

Route.NONE = { closed = {}, jams = {} } :: Blocks

function Route.parseList(text: string?): { [number]: boolean }
	local out: { [number]: boolean } = {}
	for id in string.gmatch(text or "", "%d+") do
		out[tonumber(id) :: number] = true
	end
	return out
end

local function costOf(e: RoadNetwork.Edge, length: number, blocks: Blocks): number
	return length * CityLayout.CLASSES[e.class].gpsCost * (if blocks.jams[e.id] then JAM_COST else 1)
end

local function drivable(e: RoadNetwork.Edge): boolean
	return e.class ~= "" -- todas las clases del grafo admiten motos, callejones incluidos
end
Route.drivable = drivable

-- Distancia de conducción desde un punto a todos los cruces (Dijkstra). Para clasificar pedidos.
function Route.distances(net: RoadNetwork.Network, from: RoadNetwork.Location, blocks: Blocks): { [number]: number }
	local dist: { [number]: number } = {}
	local start = net.edges[from.edge]
	dist[start.a], dist[start.b] = from.s, start.length - from.s
	local open: { [number]: boolean } = { [start.a] = true, [start.b] = true }
	while true do
		local node, best = 0, math.huge
		for id in open do
			if dist[id] < best then
				node, best = id, dist[id]
			end
		end
		if node == 0 then
			break
		end
		open[node] = nil
		for _, eid in net.nodes[node].edges do
			if not blocks.closed[eid] then
				local e = net.edges[eid]
				local other = RoadNetwork.other(e, node)
				local d = best + e.length
				if d < (dist[other] or math.huge) then
					dist[other] = d
					open[other] = true
				end
			end
		end
	end
	return dist
end

function Route.distanceTo(net: RoadNetwork.Network, dist: { [number]: number }, edge: number, s: number): number
	local e = net.edges[edge]
	return math.min((dist[e.a] or math.huge) + s, (dist[e.b] or math.huge) + e.length - s)
end

local function heuristic(a: Vector3, b: Vector3): number
	return Vector3.new(a.X - b.X, 0, a.Z - b.Z).Magnitude * 0.8
end

function Route.find(net: RoadNetwork.Network, from: RoadNetwork.Location, to: RoadNetwork.Location, blocks: Blocks, heading: Vector3?): Result?
	local startEdge, endEdge = net.edges[from.edge], net.edges[to.edge]
	-- Piezas de la ruta: {calle, desde s, hasta s, sentido}
	local pieces: { { any } } = {}
	local cost = math.huge
	if from.edge == to.edge then
		pieces = { { startEdge, from.s, to.s, if to.s >= from.s then 1 else -1 } }
		cost = costOf(startEdge, math.abs(to.s - from.s), blocks)
	else
		local g: { [number]: number } = {}
		local via: { [number]: { edge: number, prev: number } } = {}
		local open: { [number]: number } = {}
		for _, start in { { startEdge.a, from.s, -1 }, { startEdge.b, startEdge.length - from.s, 1 } } do
			local node = start[1]
			local c = costOf(startEdge, start[2], blocks)
			-- Dar media vuelta cuesta un poco: evita que la ruta cambie de sentido sin parar
			if heading and heading:Dot(from.dir * start[3]) < -0.3 then
				c += 60
			end
			if c < (g[node] or math.huge) then
				g[node] = c
				via[node] = { edge = from.edge, prev = 0 }
				open[node] = c + heuristic(net.nodes[node].pos, to.pos)
			end
		end
		local bestEnd, bestNode = math.huge, 0
		local closedSet: { [number]: boolean } = {}
		while true do
			local node, f = 0, math.huge
			for id, value in open do
				if value < f then
					node, f = id, value
				end
			end
			if node == 0 or f >= bestEnd then
				break
			end
			open[node] = nil
			closedSet[node] = true
			for _, eid in net.nodes[node].edges do
				local e = net.edges[eid]
				if eid == to.edge then
					local d = if e.a == node then to.s else e.length - to.s
					local total = g[node] + costOf(e, d, blocks) + NODE_COST
					if total < bestEnd then
						bestEnd, bestNode = total, node
					end
				elseif not blocks.closed[eid] and drivable(e) then
					local other = RoadNetwork.other(e, node)
					local c = g[node] + costOf(e, e.length, blocks) + NODE_COST
					if not closedSet[other] and c < (g[other] or math.huge) then
						g[other] = c
						via[other] = { edge = eid, prev = node }
						open[other] = c + heuristic(net.nodes[other].pos, to.pos)
					end
				end
			end
		end
		if bestNode == 0 then
			return nil
		end
		cost = bestEnd
		table.insert(pieces, { endEdge, if endEdge.a == bestNode then 0 else endEdge.length, to.s, if endEdge.a == bestNode then 1 else -1 })
		local node = bestNode
		while node ~= 0 do
			local v = via[node]
			local e = net.edges[v.edge]
			local last = if e.b == node then e.length else 0
			if v.prev == 0 then
				table.insert(pieces, 1, { e, from.s, last, if e.b == node then 1 else -1 })
			else
				table.insert(pieces, 1, { e, e.length - last, last, if e.b == node then 1 else -1 })
			end
			node = v.prev
		end
	end

	-- Trazado: carril derecho de cada calle, unido por los giros reales de cada cruce
	local points: { Vector3 } = {}
	local steps: { Step } = {}
	local edges: { number } = {}
	local travelled = 0
	local function push(p: Vector3)
		local last = points[#points]
		if not last or (p - last).Magnitude > 0.5 then
			if last then
				travelled += (p - last).Magnitude
			end
			table.insert(points, p)
		end
	end
	for i, piece in pieces do
		local e: RoadNetwork.Edge, s0: number, s1: number = piece[1], piece[2], piece[3]
		table.insert(edges, e.id)
		local dir: number = piece[4]
		local offset = math.min(e.width / 4, 13)
		local span = Lanes.span(e)
		local function toU(s: number): number
			return math.clamp(if dir > 0 then s - e.trimA else e.length - e.trimB - s, 0, span)
		end
		local u0, u1 = if i == 1 then toU(s0) else 0, if i == #pieces then toU(s1) else span
		if u1 > u0 or #pieces == 1 then -- origen y destino en el mismo punto también son una ruta
			local n = if e.straight then 1 else math.max(1, math.ceil((u1 - u0) / 18))
			for k = 0, n do
				push((Lanes.at(e, dir, offset, u0 + (u1 - u0) * k / n)))
			end
		end
		local nextPiece = pieces[i + 1]
		if nextPiece then
			local e2: RoadNetwork.Edge = nextPiece[1]
			local dir2: number = nextPiece[4]
			local c = Lanes.connector(net, e, dir, offset, e2, dir2, math.min(e2.width / 4, 13))
			local node = net.nodes[if dir > 0 then e.b else e.a]
			local _, d0 = Lanes.at(e, dir, 0, span)
			local _, d1 = Lanes.at(e2, dir2, 0, 0)
			local turn = Lanes.turn(d0, d1)
			local kind = if node.kind == "roundabout" then "roundabout" elseif turn > 0.6 then "right" elseif turn < -0.6 then "left" else "straight"
			if kind ~= "straight" or e2.name ~= e.name then
				table.insert(steps, { at = travelled, kind = kind, name = e2.name })
			end
			for _, p in c.points do
				push(p)
			end
		end
	end
	if #points == 1 then
		table.insert(points, points[1] + Vector3.new(0, 0, 0.6))
		travelled += 0.6
	end
	table.insert(steps, { at = travelled, kind = "arrive", name = endEdge.name })
	local path = Lanes.path(points)
	return { points = points, cum = path.cum, length = path.length, steps = steps, edges = edges, cost = cost }
end

return Route
