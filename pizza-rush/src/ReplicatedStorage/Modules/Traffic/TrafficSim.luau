--!strict
-- Simulación del tráfico. Módulo puro: guarda distancia (modelo IDM), respeta semáforos, cede en
-- cruces y rotondas, no bloquea intersecciones, frena ante las motos y rodea a las paradas.
local CarFactory = require(script.Parent.Parent.World.CarFactory)
local CityLayout = require(script.Parent.Parent.World.CityLayout)
local Lanes = require(script.Parent.Parent.World.Lanes)
local RoadNetwork = require(script.Parent.Parent.World.RoadNetwork)
local Route = require(script.Parent.Parent.World.Route)
local Rng = require(script.Parent.Parent.Util.Rng)
local Signals = require(script.Parent.Signals)
local TrafficCodec = require(script.Parent.TrafficCodec)

local TrafficSim = {}
TrafficSim.__index = TrafficSim

export type Leg = { edge: number, dir: number, lane: number }
export type Car = {
	id: number, type: number, len: number, width: number, pace: number,
	cur: Leg, nxt: Leg, after: Leg, path: Lanes.Path?, node: number, -- path ~= nil: atraviesa el cruce `node`
	u: number, speed: number, accel: number, side: number, turn: number, waiting: number, blocked: number,
	pos: Vector3, dir: Vector3, flags: number, active: boolean, committed: boolean, -- ya ha rebasado la línea de detención
}
export type Obstacle = { pos: Vector3, vel: Vector3 }

local ACCEL, BRAKE = 15, 26
local FAR, NEAR = 900, 350

local function key(l: Leg): number
	return l.edge * 8 + (if l.dir > 0 then 4 else 0) + l.lane
end

function TrafficSim.new(net: RoadNetwork.Network, count: number, seed: number)
	local self = setmetatable({
		net = net, rng = Rng.new(seed), cars = {} :: { Car }, target = count, lanes = {} :: { [number]: { Car } }, inside = {} :: { [number]: { Car } },
		claims = {} :: { [number]: Car }, blocks = Route.NONE, paths = {} :: { [string]: Lanes.Path }, pool = {} :: { RoadNetwork.Edge }, time = 0, cursor = 0,
	}, TrafficSim)
	for _, e in net.edges do
		if CityLayout.CLASSES[e.class].traffic then
			-- Las calles largas y anchas salen más veces en el sorteo
			for _ = 1, math.max(1, math.floor(e.length * Lanes.count(e) / 150)) do
				table.insert(self.pool, e)
			end
		end
	end
	for id = 1, count do
		local typeIndex = CarFactory.pickType(self.rng:next())
		local info = CarFactory.TYPES[typeIndex]
		local none = { edge = 1, dir = 1, lane = 1 }
		self.cars[id] = {
			id = id, type = typeIndex, len = info.l, width = info.w, pace = info.speed * self.rng:range(0.9, 1.08), cur = none, nxt = none, after = none, path = nil, node = 0,
			u = 0, speed = 0, accel = 0, side = 0, turn = 0, waiting = 0, blocked = 0, pos = Vector3.zero, dir = Vector3.zAxis, flags = 0, active = false, committed = false,
		}
	end
	return self
end
export type Sim = typeof(TrafficSim.new(nil :: any, 0, 0))

local function endNode(net: RoadNetwork.Network, l: Leg): number
	local e = net.edges[l.edge]
	return if l.dir > 0 then e.b else e.a
end

local function turnBetween(net: RoadNetwork.Network, a: Leg, b: Leg): number
	local ea, eb = net.edges[a.edge], net.edges[b.edge]
	local _, d0 = Lanes.at(ea, a.dir, 0, Lanes.span(ea))
	local _, d1 = Lanes.at(eb, b.dir, 0, 0)
	return Lanes.turn(d0, d1)
end

-- Siguiente calle al final de `leg`: recto es lo más frecuente, media vuelta solo si no hay otra
function TrafficSim.pickNext(self: Sim, leg: Leg): Leg
	local node = endNode(self.net, leg)
	local options, total = {}, 0
	for _, id in self.net.nodes[node].edges do
		local e = self.net.edges[id]
		if id ~= leg.edge and not self.blocks.closed[id] and CityLayout.CLASSES[e.class].traffic then
			local l: Leg = { edge = id, dir = if e.a == node then 1 else -1, lane = 1 }
			local t = math.abs(turnBetween(self.net, leg, l))
			local w = (if t < 0.6 then 3 else 1.4) * Lanes.count(e)
			table.insert(options, { l, w } :: { any })
			total += w
		end
	end
	if #options == 0 then
		return { edge = leg.edge, dir = -leg.dir, lane = 1 }
	end
	local at = self.rng:range(0, total)
	for _, o in options do
		at -= o[2]
		if at <= 0 then
			return o[1]
		end
	end
	return options[#options][1]
end

-- Carril según lo que hará al final de la calle: izquierda por dentro, derecha por fuera
function TrafficSim.pickLane(self: Sim, leg: Leg, after: Leg): number
	local n = Lanes.count(self.net.edges[leg.edge])
	if n == 1 then
		return 1
	end
	local t = turnBetween(self.net, leg, after)
	return if t < -0.6 then 1 elseif t > 0.6 then n else self.rng:int(1, n)
end

function TrafficSim.connector(self: Sim, a: Leg, b: Leg): Lanes.Path
	local id = `{key(a)}>{key(b)}`
	local p = self.paths[id]
	if not p then
		local ea, eb = self.net.edges[a.edge], self.net.edges[b.edge]
		p = Lanes.connector(self.net, ea, a.dir, Lanes.offset(ea, a.lane), eb, b.dir, Lanes.offset(eb, b.lane))
		self.paths[id] = p
	end
	return p
end

function TrafficSim.locate(self: Sim, car: Car)
	local p, d
	if car.path then
		p, d = Lanes.along(car.path, car.u)
	else
		local e = self.net.edges[car.cur.edge]
		p, d = Lanes.at(e, car.cur.dir, Lanes.offset(e, car.cur.lane), car.u)
	end
	if car.side ~= 0 then
		p += RoadNetwork.right(d) * car.side
	end
	car.pos, car.dir = p, d
end

function TrafficSim.plan(self: Sim, car: Car)
	local net = self.net
	car.nxt = self:pickNext(car.cur)
	car.after = self:pickNext(car.nxt)
	car.nxt.lane = self:pickLane(car.nxt, car.after)
	car.turn = turnBetween(net, car.cur, car.nxt)
end

-- Coloca un coche en un punto libre a la distancia pedida de los jugadores
function TrafficSim.respawn(self: Sim, car: Car, players: { Vector3 }, minDist: number, maxDist: number): boolean
	for _ = 1, 24 do
		local e = self.pool[self.rng:int(1, #self.pool)]
		if not self.blocks.closed[e.id] then
			local lane = self.rng:int(1, Lanes.count(e))
			local dir = if self.rng:chance(0.5) then 1 else -1
			local span = Lanes.span(e)
			local u = self.rng:range(car.len, math.max(car.len + 1, span - car.len * 2))
			local p = Lanes.at(e, dir, Lanes.offset(e, lane), u)
			local nearest = math.huge
			for _, q in players do
				nearest = math.min(nearest, (q - p).Magnitude)
			end
			if #players == 0 or (nearest >= minDist and nearest <= maxDist) then
				local leg: Leg = { edge = e.id, dir = dir, lane = lane }
				local free = span > car.len * 2
				for _, other in self.lanes[key(leg)] or {} do
					if math.abs(other.u - u) < (other.len + car.len) / 2 + 14 then
						free = false
					end
				end
				if free then
					self:release(car)
					car.cur, car.u, car.path, car.active, car.side, car.waiting, car.blocked = leg, u, nil, true, 0, 0, 0
					car.committed = false
					self:plan(car)
					-- El carril ya está sorteado: se adapta el giro si no es posible desde él
					car.speed = CityLayout.CLASSES[e.class].speed * 0.6
					self:locate(car)
					self:index()
					return true
				end
			end
		end
	end
	return false
end

function TrafficSim.release(self: Sim, car: Car)
	for node, c in self.claims do
		if c == car then
			self.claims[node] = nil
		end
	end
	car.active = false
end

function TrafficSim.occupy(self: Sim, node: number, car: Car)
	local list = self.inside[node]
	if not list then
		list = {}
		self.inside[node] = list
	end
	if not table.find(list, car) then
		table.insert(list, car)
	end
end

function TrafficSim.index(self: Sim)
	table.clear(self.lanes)
	table.clear(self.inside)
	for _, car in self.cars do
		if car.active then
			local map, k = self.lanes, 0
			if car.path then
				map, k = self.inside, car.node
			else
				k = key(car.cur)
			end
			local list = map[k]
			if not list then
				list = {}
				map[k] = list
			end
			table.insert(list, car)
			if car.committed and not car.path then
				self:occupy(endNode(self.net, car.cur), car)
			end
		end
	end
	for _, list in self.lanes do
		table.sort(list, function(a: Car, b: Car): boolean
			return a.u > b.u
		end)
	end
end

-- ¿Pueden cruzarse a la vez sin tocarse?
local function compatible(net: RoadNetwork.Network, a: Car, b: Car): boolean
	if a.cur.edge == b.cur.edge then
		return true
	end
	local opposite = math.abs(math.abs(turnBetween(net, a.cur, { edge = b.cur.edge, dir = -b.cur.dir, lane = 1 }))) < 0.5
	return opposite and a.turn > -0.6 and b.turn > -0.6 and a.nxt.edge ~= b.nxt.edge
end

local function angleTo(node: RoadNetwork.Node, p: Vector3): number
	return math.atan2(p.Z - node.pos.Z, p.X - node.pos.X)
end

-- Separación en la rotonda, en studs, desde `from` hasta `to` en el sentido de giro
local function ringGap(node: RoadNetwork.Node, from: Vector3, to: Vector3): number
	return ((angleTo(node, from) - angleTo(node, to)) % (2 * math.pi)) * RoadNetwork.ROUNDABOUT_LANE
end

-- Último coche del carril de destino: ¿cabe uno más sin quedarse en medio del cruce?
function TrafficSim.room(self: Sim, car: Car): boolean
	local list = self.lanes[key(car.nxt)]
	local last = list and list[#list]
	local need = car.len + 8
	-- También cuentan los que ya van hacia ese mismo carril
	for _, other in self.inside[car.node ~= 0 and car.node or endNode(self.net, car.cur)] or {} do
		if other ~= car and key(other.nxt) == key(car.nxt) then
			need += other.len + 5
		end
	end
	return last == nil or last.u - last.len / 2 > need or last.speed > 22
end

function TrafficSim.mayEnter(self: Sim, car: Car, distance: number): boolean
	local node = self.net.nodes[endNode(self.net, car.cur)]
	if node.kind == "joint" or node.kind == "end" or #node.edges <= 2 then
		return true
	end
	if not self:room(car) then
		return false
	end
	local inside = self.inside[node.id] or {}
	if node.kind == "roundabout" then
		local entry = Lanes.at(self.net.edges[car.cur.edge], car.cur.dir, Lanes.offset(self.net.edges[car.cur.edge], car.cur.lane), math.huge)
		for _, other in inside do
			if ringGap(node, other.pos, entry) < 44 + other.speed * 0.6 or ringGap(node, entry, other.pos) < other.len / 2 + car.len / 2 + 6 then
				return false
			end
		end
		return true
	end
	if node.signal then
		local color = Signals.color(node.id, Signals.group(car.dir), self.time)
		if color == "red" then
			return false
		elseif color == "amber" and car.speed * car.speed / (2 * BRAKE) < distance then
			return false
		end
	end
	local claim = self.claims[node.id]
	if claim and claim ~= car and claim.active and not claim.path and not compatible(self.net, claim, car) then
		return false
	end
	for _, other in inside do
		if other ~= car and not compatible(self.net, car, other) then
			return false
		end
	end
	-- Giro a la izquierda: cede a los que vienen de frente
	if car.turn < -0.6 and car.waiting < 7 then
		for _, id in node.edges do
			if id ~= car.cur.edge then
				local e = self.net.edges[id]
				local dir = if e.b == node.id then 1 else -1
				for lane = 1, Lanes.count(e) do
					local list = self.lanes[key({ edge = id, dir = dir, lane = lane })]
					local first = list and list[1]
					if first and first.turn > -0.6 and not compatible(self.net, car, first) then
						local gap = Lanes.span(e) - first.u
						if gap < 14 + first.speed * 1.6 and first.speed > 4 then
							return false
						end
					end
				end
			end
		end
	end
	return true
end

local function follow(v: number, v0: number, gap: number, lead: number): number
	local want = 3.5 + math.max(0, v * 1.1 + v * (v - lead) / (2 * math.sqrt(ACCEL * BRAKE)))
	return ACCEL * (1 - (v / math.max(v0, 1)) ^ 4 - (want / math.max(gap, 0.4)) ^ 2)
end

function TrafficSim.step(self: Sim, dt: number, time: number, obstacles: { Obstacle })
	self.time = time
	self:index()
	local net = self.net
	for _, car in self.cars do
		if car.active then
			local e = net.edges[car.cur.edge]
			local limit = CityLayout.CLASSES[e.class].speed * car.pace
			if self.blocks.jams[car.cur.edge] then
				limit *= 0.28
			end
			local turning = math.abs(car.turn)
			local node = net.nodes[if car.path then car.node else endNode(net, car.cur)]
			local corner = if node.kind == "roundabout" then 25 elseif turning > 0.6 then 18 elseif turning > 0.25 then 32 else 60
			local accel
			if car.path then
				limit = math.min(limit, corner)
				accel = follow(car.speed, limit, 1e4, limit)
				if node.kind == "roundabout" then
					for _, other in self.inside[node.id] or {} do
						if other ~= car then
							local gap = ringGap(node, car.pos, other.pos)
							if gap > 0 and gap < 70 then
								accel = math.min(accel, follow(car.speed, limit, gap - (car.len + other.len) / 2, other.speed))
							end
						end
					end
				else
					for _, other in self.inside[node.id] or {} do
						if other ~= car and other.path and other.cur.edge == car.cur.edge and key(other.nxt) == key(car.nxt) and (other.u > car.u or (other.u == car.u and other.id < car.id)) then
							accel = math.min(accel, follow(car.speed, limit, other.u - car.u - (car.len + other.len) / 2, other.speed))
						end
					end
				end
				local list = self.lanes[key(car.nxt)]
				local last = list and list[#list]
				if last then
					accel = math.min(accel, follow(car.speed, limit, car.path.length - car.u + last.u - (car.len + last.len) / 2, last.speed))
				end
			else
				local span = Lanes.span(e)
				local toLine = span - car.u - car.len / 2
				-- Frena con antelación para tomar la curva a su velocidad
				limit = math.min(limit, math.sqrt(corner * corner + 2 * 16 * math.max(toLine, 0)))
				accel = follow(car.speed, limit, 1e4, limit)
				local list = self.lanes[key(car.cur)]
				local ahead: Car? = nil
				for i, other in list do
					if other == car then
						ahead = list[i - 1]
						break
					end
				end
				if ahead then
					accel = math.min(accel, follow(car.speed, limit, ahead.u - car.u - (car.len + ahead.len) / 2, ahead.speed))
				else
					for _, other in self.inside[node.id] or {} do
						if other.path and other.cur.edge == car.cur.edge and other.cur.lane == car.cur.lane then
							accel = math.min(accel, follow(car.speed, limit, span - car.u + other.u - (car.len + other.len) / 2, other.speed))
						end
					end
					local stopLine = toLine - (if node.signal then 13 elseif node.kind == "cross" then 5 else 1)
					if stopLine < 70 and not car.committed then
						if self:mayEnter(car, stopLine) then
							if stopLine < 2 then
								car.committed = true
								self:occupy(node.id, car)
							end
						else
							accel = math.min(accel, follow(car.speed, limit, math.max(stopLine, 0) + 2, 0))
							if stopLine < 8 and car.speed < 2 then
								local green = not node.signal or Signals.color(node.id, Signals.group(car.dir), time) == "green"
								car.waiting += if green then dt else 0
								if car.waiting > 6 and not self.claims[node.id] then
									self.claims[node.id] = car
								end
							end
						end
					end
				end
			end

			-- Motos y peatones delante
			local right = RoadNetwork.right(car.dir)
			local close, halted = false, false
			for _, o in obstacles do
				local d = o.pos - car.pos
				if math.abs(d.Y) < 9 and d.X * d.X + d.Z * d.Z < 8000 then
					local along, across = d:Dot(car.dir), math.abs(d:Dot(right))
					if along > 0 and along < 80 and across < car.width / 2 + 2.6 then
						local lead = o.vel:Dot(car.dir)
						accel = math.min(accel, follow(car.speed, limit, along - car.len / 2 - 3, math.max(lead, 0)))
						if car.speed < 3 and along < car.len / 2 + 14 and math.abs(lead) < 4 then
							halted = true
						end
					end
					if math.abs(along) < car.len / 2 + 16 and across < 14 then
						close = true
					end
				end
			end
			if halted then
				car.blocked += dt
			elseif not close then
				car.blocked = 0
			end
			-- Tras esperar un poco, rodea despacio a quien está parado en su carril
			local side = if car.blocked > 2.5 then -8.5 else 0
			if side ~= 0 and car.speed < 5 then
				car.speed = math.max(car.speed, 3 * math.min(1, math.abs(car.side) / 6))
			end
			local move = math.clamp(side - car.side, -5 * dt, 5 * dt)
			car.side = if math.abs(car.side + move) < 0.02 then 0 else car.side + move

			car.accel = math.clamp(accel, -BRAKE * 2.4, ACCEL)
			car.speed = math.clamp(car.speed + car.accel * dt, 0, 110)
			car.u += car.speed * dt

			-- Cambio de tramo
			if car.path then
				if car.u >= car.path.length then
					car.u -= car.path.length
					car.path = nil
					car.node = 0
					car.cur, car.nxt = car.nxt, car.after
					if self.blocks.closed[car.nxt.edge] then
						car.nxt = self:pickNext(car.cur)
					end
					car.after = self:pickNext(car.nxt)
					car.nxt.lane = self:pickLane(car.nxt, car.after)
					car.turn = turnBetween(net, car.cur, car.nxt)
					car.waiting = 0
				end
			else
				local span = Lanes.span(e)
				if self.blocks.closed[car.nxt.edge] then
					self:plan(car)
				end
				if car.u >= span then
					car.u -= span
					car.node = node.id
					car.path = self:connector(car.cur, car.nxt)
					if self.claims[node.id] == car then
						self.claims[node.id] = nil
					end
					car.committed = false
					self:occupy(node.id, car)
				end
			end
			self:locate(car)
			local f = 0
			if car.accel < -6 or car.speed < 1 then
				f += TrafficCodec.BRAKE
			end
			if (car.path or Lanes.span(e) - car.u < 90) and turning > 0.6 then
				f += if car.turn < 0 then TrafficCodec.LEFT else TrafficCodec.RIGHT
			end
			if car.blocked > 1.2 and car.blocked < 1.8 then
				f += TrafficCodec.HORN
			end
			car.flags = f
		end
	end
end

-- Mantiene la población alrededor de los jugadores. Barato: revisa unos pocos coches por llamada.
function TrafficSim.populate(self: Sim, players: { Vector3 }, checks: number, first: boolean?)
	for _ = 1, checks do
		self.cursor = self.cursor % #self.cars + 1
		local car = self.cars[self.cursor]
		if car.id > self.target then
			if car.active then
				local seen = false
				for _, p in players do
					seen = seen or (p - car.pos).Magnitude < 450
				end
				if not seen then
					self:release(car)
				end
			end
		else
			local far = not car.active or self.blocks.closed[car.cur.edge]
			if not far and #players > 0 then
				far = true
				for _, p in players do
					if (p - car.pos).Magnitude < FAR then
						far = false
						break
					end
				end
			end
			if far then
				self:respawn(car, players, if first then 60 else NEAR, FAR - 80)
			end
		end
	end
end

function TrafficSim.setBlocks(self: Sim, blocks: Route.Blocks)
	self.blocks = blocks
end

-- Coches más cercanos a un punto, listos para enviar
function TrafficSim.visible(self: Sim, eye: Vector3, radius: number): { TrafficCodec.Packed }
	local list = {}
	for _, car in self.cars do
		if car.active then
			local d = (car.pos - eye).Magnitude
			if d < radius then
				table.insert(list, { car, d } :: { any })
			end
		end
	end
	table.sort(list, function(a: any, b: any): boolean
		return a[2] < b[2]
	end)
	local out: { TrafficCodec.Packed } = {}
	for i = 1, math.min(#list, TrafficCodec.MAX_CARS) do
		local c: Car = list[i][1]
		out[i] = { id = c.id, type = c.type, x = c.pos.X, y = c.pos.Y, z = c.pos.Z, yaw = math.atan2(-c.dir.X, -c.dir.Z), speed = c.speed, flags = c.flags }
	end
	return out
end

return TrafficSim
