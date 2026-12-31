local T = require("./T")
local Project = require("../tools/lib/Project")
local fs = require("@lune/fs")
local roblox = require("@lune/roblox")
local emu = Project.emulator()
local W = emu.modules.World
local CityLayout, RoadNetwork = emu.require(W.CityLayout), emu.require(W.RoadNetwork)
local CityPlan, TerrainField = emu.require(W.CityPlan), emu.require(W.TerrainField)
local net, plan = RoadNetwork.get(), CityPlan.get()

T.test("la red es conexa: se llega a cualquier cruce desde cualquier otro", function()
	local seen, stack, n = { [1] = true }, { 1 }, 1
	while #stack > 0 do
		local node = table.remove(stack)
		for _, id in net.nodes[node].edges do
			local o = RoadNetwork.other(net.edges[id], node)
			if not seen[o] then
				seen[o] = true
				n += 1
				table.insert(stack, o)
			end
		end
	end
	T.eq(n, #net.nodes, "cruces alcanzables")
end)

T.test("no hay callejones sin salida ni tramos degenerados", function()
	for _, node in net.nodes do
		T.ok(#node.edges >= 2, `el cruce {node.id} en {node.pos} tiene {#node.edges} calle(s)`)
	end
	for _, e in net.edges do
		T.ok(e.length - e.trimA - e.trimB > 20, `{e.name} es demasiado corta`)
	end
end)

T.test("la ciudad es cuadrada, cubre más de 3.000 x 3.000 studs y tiene trece zonas", function()
	T.ok(CityLayout.HALF * 2 >= 3000)
	T.eq(#CityLayout.DISTRICTS, 13)
	local count = {}
	for _, b in plan.buildings do
		count[b.district] = (count[b.district] or 0) + 1
	end
	for _, d in CityLayout.DISTRICTS do
		T.ok((count[d.id] or 0) >= 5, `{d.id} tiene {count[d.id]} edificios`)
	end
end)

T.test("ningún edificio invade la calzada", function()
	for _, b in plan.buildings do
		if b.kind ~= "parking" and b.kind ~= "containers" then
			for ix = -1, 1, 0.25 do
				for iz = -1, 1, 0.25 do
					local p = b.cf * roblox.Vector3.new(ix * b.w / 2, 0, iz * b.d / 2)
					T.ok(RoadNetwork.clearance(net, p.X, p.Z) > -0.01, `{b.kind} en {b.cf.Position} pisa una calle`)
				end
			end
		end
	end
end)

T.test("las direcciones son únicas, abundantes y dan a una calle con tráfico rodado", function()
	T.ok(#plan.addresses >= 100, `solo {#plan.addresses} direcciones`)
	local names = {}
	for _, a in plan.addresses do
		T.ok(not names[a.name], "dirección repetida: " .. a.name)
		names[a.name] = true
		local e = net.edges[a.edge]
		T.ok(e.class ~= "highway" and e.class ~= "skyway")
		local p = RoadNetwork.sample(e, a.s)
		local d = roblox.Vector3.new(p.X - a.door.X, 0, p.Z - a.door.Z)
		T.ok(d.Magnitude < 150, `{a.name} queda a {d.Magnitude} de su calle`)
		T.ok(d.Unit:Dot(a.door.LookVector) > 0.85, `{a.name} no mira a su calle`)
	end
end)

T.test("el terreno nunca tapa una carretera y el túnel sí está cubierto", function()
	local field = TerrainField.new(net, plan.pads)
	local covered = 0
	for _, e in net.edges do
		if e.class == "mountain" then
			for s = 0, e.length, 5 do
				local p, dir = RoadNetwork.sample(e, s)
				local inside = e.tunnel and s > e.tunnel[1] and s < e.tunnel[2]
				for _, o in { -15, 0, 15 } do
					local q = p + RoadNetwork.right(dir) * o
					local h = field.height(q.X, q.Z)
					if inside then
						T.ok(field.inTunnel(q.X, p.Y + 5, q.Z), "el túnel no está excavado")
						covered = math.max(covered, h - p.Y)
					else
						T.ok(h < p.Y, `{e.name} enterrada en s={s}: {h - p.Y}`)
					end
				end
				if s + 10 < e.length then
					local q = RoadNetwork.sample(e, s + 10)
					T.ok(math.abs(q.Y - p.Y) / 10 < 0.26, `{e.name}: pendiente excesiva`)
				end
			end
		end
	end
	T.ok(covered > 100, "el túnel debería atravesar la montaña")
end)

T.test("las rampas no ocupan carriles y los coches aparcados tampoco", function()
	for _, r in plan.ramps do
		local at = RoadNetwork.nearest(net, r.cf.Position, 200)
		local e = net.edges[at.edge]
		if at.dist < e.width / 2 then
			local first = CityLayout.CLASSES[e.class].laneOffsets[1]
			T.ok(at.dist + r.w / 2 <= first - 3.4, `rampa sobre un carril en {r.cf.Position}`)
		end
	end
	for _, p in plan.parked do
		local at = RoadNetwork.nearest(net, p.cf.Position, 60)
		T.ok(at.dist > 5.5 + 3.4 + 3, "coche aparcado en un carril")
	end
end)

T.test("el lugar horneado contiene la estructura pedida y un número razonable de piezas", function()
	local place = roblox.deserializePlace(fs.readFile("dist/PizzaRush.rbxl"))
	local ws = place:GetService("Workspace")
	for _, name in { "City", "Roads", "Buildings", "Traffic", "DeliveryHouses", "PizzaRestaurant", "Ramps", "Obstacles" } do
		T.ok(ws:FindFirstChild(name), "falta Workspace." .. name)
	end
	T.eq(ws.StreamingEnabled, true)
	T.eq(#ws.DeliveryHouses:GetChildren(), #plan.addresses)
	local n = 0
	for _, d in ws:GetDescendants() do
		if d:IsA("BasePart") then
			n += 1
			T.ok(d.Anchored or d.ClassName == "Terrain", d:GetFullName() .. " no está anclada")
			T.ok(d.Size.X <= 2048 and d.Size.Y <= 2048 and d.Size.Z <= 2048, d:GetFullName() .. " supera 2048 studs")
		end
	end
	T.ok(n > 20000 and n < 110000, `{n} piezas`)
	for _, h in ws.DeliveryHouses:GetChildren() do
		for _, child in { "Door", "Bell", "CustomerSpot", "PlayerSpot", "BackSpot" } do
			T.ok(h:FindFirstChild(child), `{h.Name} sin {child}`)
		end
	end
end)

T.test("dos planificaciones independientes dan exactamente la misma ciudad", function()
	local other = Project.emulator()
	local p2 = other.require(other.modules.World.CityPlan).get()
	T.eq(#p2.addresses, #plan.addresses)
	for i, a in plan.addresses do
		T.eq(p2.addresses[i].name, a.name)
		T.ok(p2.addresses[i].door == a.door)
	end
end)
