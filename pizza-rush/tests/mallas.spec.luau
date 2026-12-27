local T = require("./T")
local Project = require("../tools/lib/Project")
local fs = require("@lune/fs")
local roblox = require("@lune/roblox")
local V = roblox.Vector3
local place = roblox.deserializePlace(fs.readFile("dist/PizzaRush.rbxl"))
local city = place:GetService("Workspace")

-- Todos los conjuntos que pide la ciudad horneada, con sus ranuras
local wanted, dressable = {}, 0
local function want(d)
	local key, whole = d:GetAttribute("Mesh"), d:GetAttribute("MeshSet")
	if key then
		local set, slot = key:match("^([^/]+)/(.+)$")
		wanted[set] = wanted[set] or {}
		wanted[set][slot] = true
	end
	if whole then
		wanted[whole] = wanted[whole] or {}
		for name in d:GetAttributes() do
			local slot = name:match("^Slot_(.+)$")
			if slot then
				wanted[whole][slot] = true
			end
		end
	end
end
for _, d in city:GetDescendants() do
	if d:IsA("BasePart") then
		want(d)
	elseif d:IsA("Model") and d:HasTag("MeshModel") then
		dressable += 1
	end
end

local emu = Project.emulator({ meshes = true })
local M = emu.modules
local Library = emu.require(M.Mesh.MeshLibrary)
local Mesh = emu.require(emu.service("StarterPlayer").StarterPlayerScripts.MeshController)
local Quality = emu.require(emu.service("StarterPlayer").StarterPlayerScripts.QualityController)
local ws = emu.service("Workspace")

T.test("la ciudad horneada lleva miles de modelos detallados", function()
	T.ok(dressable > 3000, `{dressable} modelos con malla`)
end)

T.test("cada conjunto que pide la ciudad existe, cabe en los límites de Roblox y no tiene caras del revés", function()
	local names = {}
	for name in wanted do
		table.insert(names, name)
		Library.request(name, function() end)
	end
	T.ok(#names > 60, `{#names} conjuntos`)
	emu.run(6)
	T.ok(not Library.failure, Library.failure)
	local empty = {}
	for _, name in names do
		local set = Library.get(name)
		T.ok(set, `{name} no se ha creado`)
		for slot in wanted[name] do
			-- Una ranura puede quedar vacía en alguna variante (un coche sin luneta), pero no el conjunto
			if not set[slot] then
				if not name:match("^car_") and not name:match("^facade_") then
					table.insert(empty, `{name}/{slot}`)
				end
			end
		end
		for slot, t in set do
			local mesh = emu.data(t.part).mesh
			T.ok(#mesh.f <= 20000 and #mesh.v <= 60000, `{name}/{slot}: {#mesh.f} triángulos`)
			T.ok(math.min(t.size.X, t.size.Y, t.size.Z) > 0.001, `{name}/{slot} no tiene grosor: {t.size}`)
			-- La normal de cada cara y la de sus vértices miran al mismo lado
			local bad = 0
			for _, f in mesh.f do
				local a, b, c = mesh.v[f[1]], mesh.v[f[2]], mesh.v[f[3]]
				local n = (b - a):Cross(c - a)
				local sum = mesh.n[f.n[1]] + mesh.n[f.n[2]] + mesh.n[f.n[3]]
				if n.Magnitude > 1e-7 and n:Dot(sum) < 0 then
					bad += 1
				end
			end
			T.ok(bad <= #mesh.f * 0.02, `{name}/{slot}: {bad} de {#mesh.f} caras con la luz al revés`)
		end
	end
	T.eq(table.concat(empty, " "), "", "ranuras que nadie dibuja")
end)

T.test("las piezas macizas tienen las caras hacia fuera", function()
	-- El volumen con signo de un sólido bien orientado es positivo
	for _, key in { "wheels_6.4_13.6_1.12/tire", "leaf_1/door", "street_railing/metal", "street_fountain/stone", "diner_booth/skin", "diner_table/wood", "food_pizza/crust", "street_hydrant/body", "home_door/step" } do
		local name, slot = key:match("^([^/]+)/(.+)$")
		if not Library.get(name) then
			Library.request(name, function() end)
			emu.run(1)
		end
		local t = Library.get(name)[slot]
		if t then
			local mesh, volume = emu.data(t.part).mesh, 0
			for _, f in mesh.f do
				volume += mesh.v[f[1]]:Dot(mesh.v[f[2]]:Cross(mesh.v[f[3]]))
			end
			T.ok(volume > 0, `{key}: volumen {volume}`)
		end
	end
end)

local Kit = emu.require(M.Util.Kit)
local Props = emu.require(emu.service("ServerStorage").WorldBuilder.Props)
local Rng = emu.require(M.Util.Rng)
local CF = emu.CFrame
local function looks(model)
	local out = {}
	for _, d in model:GetDescendants() do
		if d:IsA("BasePart") and d.ClassName ~= "MeshPart" then
			table.insert(out, { d, d.Transparency, d.CastShadow })
		end
	end
	return out
end
local function meshes(model)
	local n = 0
	for _, d in model:GetDescendants() do
		n += if d.ClassName == "MeshPart" then 1 else 0
	end
	return n
end

T.test("vestir y desvestir deja el modelo exactamente como estaba", function()
	local k = Kit.new(CF.new(), ws)
	local before = #ws:GetChildren()
	Props.tree(k, Rng.new(3), "round")
	Props.bench(k:at(CF.new(20, 0, 0)))
	Props.trafficLight(k:at(CF.new(40, 0, 0)), 1, 1, 12)
	local models = {}
	for i = before + 1, #ws:GetChildren() do
		table.insert(models, ws:GetChildren()[i])
	end
	for _, m in models do
		local was = looks(m)
		for _ = 1, 2 do
			Mesh.dress(m)
			for _, inner in m:GetDescendants() do
				if inner:HasTag("MeshModel") then
					Mesh.dress(inner)
				end
			end
			emu.run(2)
			T.ok(meshes(m) > 0, `{m.Name} no se ha vestido`)
			Mesh.undress(m)
			for _, inner in m:GetDescendants() do
				if inner:HasTag("MeshModel") then
					Mesh.undress(inner)
				end
			end
			T.eq(meshes(m), 0, "mallas que quedan")
			for _, w in was do
				T.eq(w[1].Transparency, w[2], `{m.Name}: transparencia`)
				T.eq(w[1].CastShadow, w[3], `{m.Name}: sombra`)
			end
		end
		m:Destroy()
	end
end)

T.test("solo se viste lo cercano y se libera al alejarse", function()
	local k = Kit.new(CF.new(), ws)
	local n = #ws:GetChildren()
	for i = 0, 5 do
		Props.bin(k:at(CF.new(i * 200, 0, 0)))
	end
	local bins = {}
	for i = n + 1, n + 6 do
		table.insert(bins, ws:GetChildren()[i])
	end
	Mesh.start()
	local camera = ws.CurrentCamera
	local range = Quality.level().detail
	local function check(x)
		camera.CFrame = CF.new(x, 5, 0)
		emu.run(3)
		for i, b in bins do
			local d = math.abs((i - 1) * 200 - x)
			if d < range - 10 then
				T.ok(meshes(b) > 0, `cámara en {x}: la papelera a {d} sigue sencilla`)
			elseif d > range * 1.2 + 40 then
				T.eq(meshes(b), 0, `cámara en {x}: papelera a {d}`)
			end
		end
	end
	check(0)
	check(1000)
	check(0)
	for _, b in bins do
		b:Destroy()
	end
end)

T.test("personajes y motos se visten con su talla y sin perder uniones", function()
	local Factory, Catalog = emu.require(M.Bike.BikeFactory), emu.require(M.Bike.BikeCatalog)
	local People = emu.require(M.Character.CharacterFactory)
	local PeopleCatalog = emu.require(M.Character.CharacterCatalog)
	local bike = Factory.build(Catalog.BIKES[1].id, Catalog.defaultLoadout(Catalog.BIKES[1].id), ws)
	local rider = People.build(PeopleCatalog.starter("female"), { name = "Prueba" })
	rider.Parent = ws
	for _, m in { bike, rider } do
		Mesh.dress(m)
	end
	emu.run(4)
	T.ok(not Library.failure, Library.failure)
	T.ok(meshes(bike) > 10, `moto: {meshes(bike)} mallas`)
	T.ok(meshes(rider) > 10, `personaje: {meshes(rider)} mallas`)
	for _, m in { bike, rider } do
		for _, d in m:GetDescendants() do
			if d.ClassName == "MeshPart" then
				T.ok(not d.CanCollide and not d.CanQuery and d.Massless, `{d.Parent.Name}: la malla no debe afectar a la física`)
				if not d.Parent.Anchored then
					T.ok(d:FindFirstChildOfClass("WeldConstraint"), `{d.Parent.Name}: malla sin unir`)
				end
			end
		end
	end
	bike:Destroy()
	rider:Destroy()
end)

T.test("si Roblox no deja crear mallas, se siguen viendo los modelos sencillos", function()
	local plain = Project.emulator()
	local L = plain.require(plain.modules.Mesh.MeshLibrary)
	local C = plain.require(plain.service("StarterPlayer").StarterPlayerScripts.MeshController)
	local w = plain.service("Workspace")
	local K = plain.require(plain.modules.Util.Kit)
	local P = plain.require(plain.service("ServerStorage").WorldBuilder.Props)
	local n = #w:GetChildren()
	P.tree(K.new(plain.CFrame.new(), w), plain.require(plain.modules.Util.Rng).new(3), "pine")
	local m = w:GetChildren()[n + 1]
	local was = looks(m)
	T.ok(not L.supported(), "no debería haber mallas")
	C.start()
	plain.run(2)
	T.eq(meshes(m), 0)
	local visible = 0
	for _, x in was do
		T.eq(x[1].Transparency, x[2])
		visible += if x[2] < 1 then 1 else 0
	end
	T.ok(visible >= 4, `solo {visible} piezas visibles`)
end)
