local T = require("./T")
local Project = require("../tools/lib/Project")
local V = require("@lune/roblox").Vector3
local emu = Project.emulator()
local W, Tr = emu.modules.World, emu.modules.Traffic
local net = emu.require(W.RoadNetwork).get()
local RoadNetwork, Factory, Route = emu.require(W.RoadNetwork), emu.require(W.CarFactory), emu.require(W.Route)
local Sim, Codec, Signals = emu.require(Tr.TrafficSim), emu.require(Tr.TrafficCodec), emu.require(Tr.Signals)
local HOME = emu.require(W.CityPlan).get().pizzeria.Position

T.test("semáforos: nunca verde a la vez en los dos sentidos", function()
	for t = 0, 80, 0.25 do
		for node = 1, 6 do
			local a, b = Signals.color(node, 1, t), Signals.color(node, 2, t)
			T.ok(a == "red" or b == "red", `nodo {node} t={t}: {a}/{b}`)
		end
	end
end)

T.test("el paquete conserva posición y cabe en el límite de red", function()
	local cars = {}
	for i = 1, 60 do
		cars[i] = { id = i, type = 1 + i % 9, x = i * 25.3 - 1400, y = i / 9, z = 1400 - i * 40.7, yaw = i / 10, speed = i, flags = i % 16 }
	end
	local b = Codec.encode(1234.5, cars)
	T.ok(buffer.len(b) < 900, `{buffer.len(b)} bytes`)
	local t, out = Codec.decode(b)
	T.eq(t, 1234.5)
	T.eq(#out, 60)
	for i, c in out do
		T.near(c.x, cars[i].x, 0.05)
		T.near(c.y, cars[i].y, 0.02)
		T.near(c.yaw, cars[i].yaw, 0.001)
		T.eq(c.flags, cars[i].flags)
	end
end)

local function boxes(a, b) -- solape de cajas orientadas (ejes separadores)
	local r = 0.8 -- margen de carrocería
	local function axes(c)
		local f = (c.dir * V.new(1, 0, 1)).Unit
		return f, V.new(-f.Z, 0, f.X)
	end
	local fa, ra = axes(a)
	local fb, rb = axes(b)
	local d = (b.pos - a.pos) * V.new(1, 0, 1)
	if math.abs(b.pos.Y - a.pos.Y) > 8 then
		return false
	end
	for _, ax in { fa, ra, fb, rb } do
		local ext = 0
		for _, q in { { a, fa, ra }, { b, fb, rb } } do
			ext += math.abs(q[2]:Dot(ax)) * q[1].len / 2 * r + math.abs(q[3]:Dot(ax)) * q[1].width / 2 * r
		end
		if math.abs(d:Dot(ax)) > ext then
			return false
		end
	end
	return true
end

T.test("150 coches durante 4 minutos: circulan, no se solapan y no se atascan", function()
	local sim = Sim.new(net, 150, 7)
	local eyes = { HOME, V.new(-900, 0, 700), V.new(900, 0, 600) }
	sim:index()
	sim:populate(eyes, 150, true)
	local overlaps, samples, moving, off, redRuns = 0, 0, 0, 0, 0
	local stuck, worst, seen = {}, 0, {}
	local dt = 1 / 15
	local clock = os.clock()
	for i = 1, 240 * 15 do
		local t = i * dt
		sim:step(dt, t, {})
		sim:populate(eyes, 5)
		if i % 15 == 0 and i > 300 then
			local active = {}
			for _, c in sim.cars do
				if c.active then
					table.insert(active, c)
					samples += 1
					moving += if c.speed > 2 then 1 else 0
					stuck[c.id] = if c.speed < 1 then (stuck[c.id] or 0) + 1 else 0
					worst = math.max(worst, stuck[c.id])
					if RoadNetwork.clearance(net, c.pos.X, c.pos.Z, c.pos.Y) > -c.width / 2 + 1 then
						off += 1
					end
				end
			end
			for a = 1, #active do
				for b = a + 1, #active do
					if (active[a].pos - active[b].pos).Magnitude < 34 and boxes(active[a], active[b]) then
						overlaps += 1
						local k = `{active[a].id}-{active[b].id}`
						if not seen[k] and #seen < 8 then
							seen[k] = true
							table.insert(seen, k)
							local x, y = active[a], active[b]
							local nd = net.nodes[x.node ~= 0 and x.node or y.node ~= 0 and y.node or 1]
							print("   solape", math.floor(t), Factory.TYPES[x.type].name, Factory.TYPES[y.type].name, x.path and "cruce" or "calle", y.path and "cruce" or "calle", nd.kind, x.turn, y.turn, x.committed, y.committed, (x.pos-y.pos).Magnitude)
						end
					end
				end
			end
		end
	end
	local ms = (os.clock() - clock) / (240 * 15) * 1000
	print(string.format("   muestras %d, en marcha %.0f%%, solapes %d, peor parada %d s, fuera %d, %.2f ms/paso con comprobaciones", samples, moving / samples * 100, overlaps, worst, off, ms))
	T.ok(moving / samples > 0.5, "el tráfico está casi parado")
	T.ok(overlaps / samples < 0.003, `{overlaps} solapes`)
	T.ok(worst < 90, `un coche estuvo {worst} s parado`)
	T.eq(off, 0, "coches fuera de la calzada")
end)

T.test("frena ante una moto parada, luego la rodea sin tocarla", function()
	local sim = Sim.new(net, 1, 3)
	local e
	for _, x in net.edges do
		if x.class == "avenue" and x.straight and x.length > 330 then e = x break end
	end
	local car = sim.cars[1]
	car.active, car.cur, car.u, car.speed = true, { edge = e.id, dir = 1, lane = 1 }, 20, 30
	sim:plan(car)
	sim:locate(car)
	local Lanes = emu.require(W.Lanes)
	local p = Lanes.at(e, 1, Lanes.offset(e, 1), 150)
	local stopped, near = false, 99
	for i = 1, 15 * 16 do
		sim:step(1 / 15, i / 15, { { pos = p, vel = V.zero } })
		if car.cur.edge == e.id and not car.path then
			stopped = stopped or (car.speed < 1 and car.u < 150)
			local d = (car.pos - p)
			if math.abs(d:Dot(car.dir)) < car.len / 2 then
				near = math.min(near, math.abs(d:Dot(RoadNetwork.right(car.dir))) - car.width / 2)
			end
		end
	end
	T.ok(stopped, "no se detuvo")
	T.ok(near > 1 and near < 99, `pasó a {near} studs`)
end)

T.test("las calles cortadas se vacían y nadie vuelve a entrar", function()
	local sim = Sim.new(net, 120, 9)
	sim:index()
	sim:populate({ HOME }, 120, true)
	local closed = {}
	for _, e in net.edges do
		if e.class == "street" and #closed < 3 and (e.points[1] - HOME).Magnitude < 700 then
			closed[e.id] = true
		end
	end
	sim:setBlocks({ closed = closed, jams = {} })
	for i = 1, 15 * 60 do
		sim:step(1 / 15, i / 15, {})
		sim:populate({ HOME }, 5)
	end
	for _, c in sim.cars do
		T.ok(not (c.active and closed[c.cur.edge]), "queda un coche en una calle cortada")
	end
end)
