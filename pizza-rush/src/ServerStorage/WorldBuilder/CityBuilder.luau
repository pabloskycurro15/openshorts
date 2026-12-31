--!strict
-- Orquesta la construcción de la ciudad en Workspace. Lo usa el build (para hornear el .rbxl)
-- y, si el lugar llega vacío, el propio servidor al arrancar.
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local Modules = ReplicatedStorage:WaitForChild("Modules")
local CarFactory = require(Modules.World.CarFactory)
local CityLayout = require(Modules.World.CityLayout)
local CityPlan = require(Modules.World.CityPlan)
local RoadNetwork = require(Modules.World.RoadNetwork)
local TerrainField = require(Modules.World.TerrainField)
local Kit = require(Modules.Util.Kit)
local Rng = require(Modules.Util.Rng)
local Buildings = require(script.Parent.Buildings)
local Entrance = require(script.Parent.Entrance)
local Landmarks = require(script.Parent.Landmarks)
local OpenSpaces = require(script.Parent.OpenSpaces)
local Pizzeria = require(script.Parent.Pizzeria)
local Props = require(script.Parent.Props)
local Roads = require(script.Parent.Roads)

local CityBuilder = {}
local M = Enum.Material
local rgb = Color3.fromRGB
local DECO = Kit.DECO

CityBuilder.FOLDERS = { "City", "Roads", "Buildings", "Traffic", "DeliveryHouses", "Ramps", "Obstacles" }

local GROUND = {
	paved = { rgb(150, 145, 135), M.Pavement },
	grass = { rgb(92, 122, 62), M.Grass },
	concrete = { rgb(142, 139, 131), M.Concrete },
	sand = { rgb(216, 196, 154), M.Sand },
}

local function blocks(folder: Instance, plan: CityPlan.Plan, rng: Rng.Rng)
	local curb = CityLayout.CURB
	for i, b in plan.blocks do
		local w, d = b.x1 - b.x0, b.z1 - b.z0
		local k, _ = Kit.model(`Block_{i}_{b.district}`, CFrame.new((b.x0 + b.x1) / 2, 0, (b.z0 + b.z1) / 2), folder)
		k:box(0, -1.6, 0, w, 1.6 + curb, d, rgb(152, 148, 139), M.Pavement, { Name = "Sidewalk", CastShadow = false })
		local g = (GROUND :: any)[b.ground]
		if w > 24 and d > 24 then
			k:box(0, curb, 0, w - 20, 0.06, d - 20, g[1], g[2], { Name = "Ground", CastShadow = false })
		end
		-- Bordillo
		for _, s in { -1, 1 } do
			k:deco(0, 0, s * (d / 2), w + 0.4, curb + 0.04, 0.5, rgb(170, 166, 157), M.Concrete)
			k:deco(s * (w / 2), 0, 0, 0.5, curb + 0.04, d, rgb(170, 166, 157), M.Concrete)
		end
		-- Mobiliario en la acera, solo en su franja exterior
		local palm = b.district == "beach"
		if w > 100 and d > 100 and b.district ~= "harbor" and b.district ~= "farmland" then
			for x = -w / 2 + 26, w / 2 - 26, 42 do
				for _, s in { -1, 1 } do
					local at = k:at(CFrame.new(x + rng:range(-4, 4), curb, s * (d / 2 - 3)) * CFrame.Angles(0, if s < 0 then math.pi else 0, 0))
					local roll = rng:next()
					local wx, wz = at.cf.X, at.cf.Z
					local clear = true
					for _, v in plan.estates do
						clear = clear and (v.door.Position - Vector3.new(wx, 0, wz)).Magnitude > 34
					end
					for _, a in plan.addresses do
						clear = clear and (a.curb - Vector3.new(wx, a.curb.Y, wz)).Magnitude > 13
					end
					if clear and RoadNetwork.clearance(RoadNetwork.get(), wx, wz) > 1 then
						if roll < 0.42 and b.district ~= "industrial" then
							at:deco(0, -0.02, 0, 3.6, 0.1, 3.6, rgb(96, 74, 54), M.Ground)
							Props.tree(at, rng, if palm then "palm" else "round")
						elseif roll < 0.56 then
							Props.bench(at)
						elseif roll < 0.7 then
							Props.bin(at)
						elseif roll < 0.78 then
							Props.hydrant(at)
						end
					end
				end
			end
		end
	end
end

local function riverAndCoast(folder: Instance, plan: CityPlan.Plan, rng: Rng.Rng)
	local r = CityLayout.RIVER
	local k, _ = Kit.model("River", CFrame.new(), folder)
	local z0, z1 = r.z0, 1440
	for _, side in { { r.x0, -1 }, { r.x1, 1 } } do
		local x, s = side[1], side[2]
		k:box(x + s * 1.5, r.bedY, (z0 + z1) / 2, 3, -r.bedY + 0.4, z1 - z0, rgb(182, 174, 160), M.Cobblestone, { Name = "Quay" })
		-- Barandilla con huecos en puentes y saltos
		for z = z0 + 10, z1 - 10, 20 do
			local blocked = RoadNetwork.clearance(RoadNetwork.get(), x + s * 2, z) < 11
			for _, ramp in plan.ramps do
				if (ramp.kind == "boost" or ramp.kind == "landing") and math.abs(ramp.cf.Z - z) < 26 then
					blocked = true
				end
			end
			if not blocked then
				Props.railing(k:at(CFrame.new(x + s * 1.5, 0.4, z) * CFrame.Angles(0, math.pi / 2, 0)), rgb(40, 58, 56))
				if math.floor(z / 20) % 3 == 0 then
					Props.streetLight(k:at(CFrame.new(x + s * 5, 0.4, z) * CFrame.Angles(0, s * -math.pi / 2, 0)), 13, 2)
				elseif math.floor(z / 20) % 3 == 1 then
					Props.tree(k:at(CFrame.new(x + s * 11, 0.4, z)), rng, rng:pick({ "round", "blossom" }))
				else
					Props.bench(k:at(CFrame.new(x + s * 7, 0.4, z) * CFrame.Angles(0, s * -math.pi / 2, 0)))
				end
			end
		end
	end
	k:box((r.x0 + r.x1) / 2, r.bedY, r.z0, r.x1 - r.x0, -r.bedY, 4, rgb(182, 174, 160), M.Cobblestone)
	k:deco((r.x0 + r.x1) / 2, r.waterY - 3, r.z0 + 2.2, 40, 7, 0.4, rgb(26, 28, 32), M.Slate)

	-- Paseo marítimo: tablas, palmeras, sombrillas, puestos y muelle
	local c, _ = Kit.model("Beach", CFrame.new(), folder)
	for z = 40, 1380, 20 do
		local a, b = Vector3.new(CityLayout.coastX(z - 10) + 38, 0, z - 10), Vector3.new(CityLayout.coastX(z + 10) + 38, 0, z + 10)
		local cf = CFrame.lookAt(a:Lerp(b, 0.5), b)
		c:boxAt(cf * CFrame.new(0, -0.55, 0), Vector3.new(18, 2, (b - a).Magnitude + 1), rgb(186, 142, 96), M.WoodPlanks, { CastShadow = false })
		local g = c:at(cf)
		local i = math.floor(z / 20)
		if i % 3 == 0 then
			Props.tree(g:at(CFrame.new(-6, 0.4, 0)), rng, "palm")
		elseif i % 3 == 1 then
			Props.streetLight(g:at(CFrame.new(6, 0.4, 0) * CFrame.Angles(0, math.pi / 2, 0)), 15, 5)
		else
			Props.bench(g:at(CFrame.new(5, 0.4, 0) * CFrame.Angles(0, -math.pi / 2, 0)))
		end
		if i % 2 == 0 then
			local x = rng:range(24, 70)
			local shade = g:at(CFrame.new(-x, 0, 0) * CFrame.new(0, 0, rng:range(-8, 8)))
			local tone = rng:pick({ rgb(232, 66, 56), rgb(250, 196, 66), rgb(46, 160, 186), rgb(245, 245, 240), rgb(236, 112, 150) })
			-- El paseo mira a +Z; la arena queda al este (x negativa en este marco)
			Props.parasol(shade:at(CFrame.new(0, -1.6, 0)), tone)
			for _, sx in { -3, 3 } do
				Props.lounger(shade:at(CFrame.new(sx, -2.1, 1)), tone)
			end
		end
	end
	for _, z in { 200, 460, 700, 980, 1240 } do -- casetas de socorrista
		local x = CityLayout.shoreX(z) - 58
		local h = c:at(CFrame.new(x, -2, z) * CFrame.Angles(0, -math.pi / 2, 0))
		for _, o in { { -3, -3 }, { 3, -3 }, { -3, 3 }, { 3, 3 } } do
			h:box(o[1], -2, o[2], 0.6, 9, 0.6, rgb(240, 238, 232), M.Wood)
		end
		h:box(0, 7, 0, 9, 0.5, 9, rgb(240, 238, 232), M.WoodPlanks)
		h:box(0, 7.5, 1, 7, 6, 6, rng:pick({ rgb(178, 72, 60), rgb(208, 166, 92), rgb(76, 134, 148) }), M.WoodPlanks)
		h:gable(13.5, 9, 9, 3, rgb(250, 250, 246), M.WoodPlanks, 0.5)
		h:wedge(0, -1, -9, 4, 8, 9, 0, rgb(190, 150, 106), M.WoodPlanks)
	end
	local pz = 840
	local px = CityLayout.coastX(pz) + 46
	local p = c:at(CFrame.new(px, 0, pz))
	p:box(120, -1, 0, 250, 1.4, 26, rgb(170, 126, 84), M.WoodPlanks, { Name = "Pier" })
	for x = 30, 240, 30 do
		for _, sz in { -11, 11 } do
			p:cyl(x, -34, sz, 1.4, 34, rgb(116, 84, 58), M.Wood, { CastShadow = false })
		end
	end
	for _, sz in { -12.6, 12.6 } do
		p:box(130, 0.4, sz, 226, 3, 0.4, rgb(240, 240, 236), M.Wood)
	end
	for i, name in { "NORIA", "HELADOS", "RECREATIVOS" } do
		local s = p:at(CFrame.new(60 + i * 50, 0.4, 6))
		s:box(0, 0, 0, 16, 9, 9, rng:pick({ rgb(236, 90, 80), rgb(250, 196, 66), rgb(64, 168, 190) }), M.WoodPlanks)
		s:sign(0, 9, -4.6, 15, 3, name, { back = rgb(32, 34, 48), color = rgb(255, 220, 110), glow = true })
	end
	-- Noria al final del muelle
	local wheel = p:at(CFrame.new(232, 27, 0))
	for i = 1, 12 do
		local a = i / 12 * math.pi * 2
		local pos = Vector3.new(math.cos(a) * 22, math.sin(a) * 22, 0)
		wheel:boxAt(CFrame.new(pos) * CFrame.Angles(0, 0, a + math.pi / 2), Vector3.new(12, 0.7, 0.7), rgb(250, 250, 250), M.Metal, DECO)
		wheel:rod(CFrame.new(pos / 2) * CFrame.Angles(0, 0, a), 0.25, 22, rgb(236, 90, 80), M.Metal, DECO)
		wheel:boxAt(CFrame.new(pos - Vector3.new(0, 2.4, 0)), Vector3.new(3.4, 3.4, 3.4), rng:pick({ rgb(236, 90, 80), rgb(250, 196, 66), rgb(64, 168, 190), rgb(120, 200, 110) }), M.SmoothPlastic, DECO)
		wheel:boxAt(CFrame.new(pos), Vector3.new(0.9, 0.9, 1), rgb(255, 220, 130), M.Neon, DECO):AddTag("NeonFlicker")
	end
	for _, sz in { -2.6, 2.6 } do
		for _, sx in { -1, 1 } do
			wheel:boxAt(CFrame.new(sx * 6, -13, sz) * CFrame.Angles(0, 0, sx * 0.43), Vector3.new(1.2, 30, 1.2), rgb(240, 240, 240), M.Metal)
		end
	end
end

local function mountain(folder: Instance, plan: CityPlan.Plan, rng: Rng.Rng)
	local field = TerrainField.new(RoadNetwork.get(), plan.pads)
	local net = RoadNetwork.get()
	local k, _ = Kit.model("Mountain", CFrame.new(), folder)
	local planted = 0
	for _ = 1, 900 do
		if planted >= 260 then
			break
		end
		local x, z = rng:range(-1350, -500), rng:range(-1350, -40)
		local h = field.height(x, z)
		local slope = math.abs(field.height(x + 4, z) - h) + math.abs(field.height(x, z + 4) - h)
		local free = RoadNetwork.clearance(net, x, z) > 9
		for _, pad in plan.pads do
			free = free and (pad.x - x) ^ 2 + (pad.z - z) ^ 2 > 30 ^ 2
		end
		if free and slope < 6 and h < 150 then
			planted += 1
			if rng:chance(0.1) then
				k:boxAt(CFrame.new(x, h, z) * CFrame.Angles(rng:range(0, 3), rng:range(0, 3), 0), Vector3.new(rng:range(3, 8), rng:range(3, 6), rng:range(3, 7)), rgb(124, 120, 114), M.Rock)
			else
				Props.tree(k:at(CFrame.new(x, h - 0.6, z)), rng, "pine")
			end
		end
	end
	-- Quitamiedos en el lado del barranco y paneles de curva
	for _, e in net.edges do
		if e.class == "mountain" then
			for s = e.trimA + 6, e.length - e.trimB - 18, 14 do
				local covered = (e.tunnel and s > e.tunnel[1] - 24 and s < e.tunnel[2] + 24) or (e.bridge and s > e.bridge[1] - 8 and s < e.bridge[2])
				local p, dir = RoadNetwork.sample(e, s + 7)
				if not covered and p.Y > 8 then
					for _, side in { 1, -1 } do
						local right = RoadNetwork.right(dir) * side
						local out = p + right * (e.width / 2 + 14)
						if field.height(out.X, out.Z) < p.Y - 5 and RoadNetwork.clearance(net, out.X, out.Z) > 6 then
							local at = p + right * (e.width / 2 + 0.6)
							local cf = CFrame.lookAt(at, at + dir) * CFrame.new(0, 1.9, 0)
							local g, model = Kit.model("GuardRail", cf, folder)
							Kit.wear(g:boxAt(CFrame.new(), Vector3.new(0.4, 1.2, 14.6), rgb(178, 182, 186), M.Metal, { CastShadow = false }), "street_guard/steel", cf)
							Kit.detailed(model)
							k:boxAt(CFrame.lookAt(at, at + dir) * CFrame.new(side * 0.4, 0.4, 0), Vector3.new(0.4, 3.6, 0.5), rgb(120, 124, 130), M.Metal, DECO)
						end
					end
				end
			end
		end
	end
	local m = CityLayout.MIRADOR
	local v = k:at(CFrame.new(m[1] + 24, m[2], m[3] + 14))
	v:sign(0, 1, 0, 14, 5, "MIRADOR · 118 m", { back = rgb(112, 74, 46), color = rgb(255, 240, 210) })
	v:cyl(-6, -4, 0.6, 0.4, 5.6, rgb(112, 74, 46), M.Wood)
	v:cyl(6, -4, 0.6, 0.4, 5.6, rgb(112, 74, 46), M.Wood)
end

-- Pinar: denso junto a los caminos, siempre fuera de ellos, del lago y de las cabañas
local function forest(folder: Instance, plan: CityPlan.Plan, rng: Rng.Rng)
	local net = RoadNetwork.get()
	local lake = CityLayout.LAKE
	local near: { CityPlan.Building } = {}
	for _, b in plan.buildings do
		if b.district == "forest" and b.kind ~= "lake" then
			table.insert(near, b)
		end
	end
	local k, _ = Kit.model("Forest", CFrame.new(), folder)
	local planted = 0
	while planted < 430 do
		local x, z = rng:range(-2660, -1440), rng:range(-2660, -1440)
		local free = RoadNetwork.clearance(net, x, z) > 9 and ((x - lake.x) / (lake.rx + 14)) ^ 2 + ((z - lake.z) / (lake.rz + 14)) ^ 2 > 1
		for _, b in near do
			local p = b.cf:PointToObjectSpace(Vector3.new(x, b.cf.Y, z))
			free = free and not (math.abs(p.X) < b.w / 2 + 6 and p.Z < b.d / 2 + 6 and p.Z > -b.d / 2 - 26)
		end
		if free then
			planted += 1
			local roll = rng:next()
			if roll < 0.08 then
				k:boxAt(CFrame.new(x, -1, z) * CFrame.Angles(rng:range(0, 3), rng:range(0, 3), 0), Vector3.new(rng:range(3, 9), rng:range(3, 6), rng:range(3, 8)), rgb(118, 122, 112), M.Rock)
			else
				Props.tree(k:at(CFrame.new(x, -1.9, z)), rng, if roll < 0.85 then "pine" else "round")
			end
		end
	end
end

-- Pórticos de bienvenida entre distritos
local function gantries(folder: Instance)
	local net = RoadNetwork.get()
	local gates = {
		{ -240, 0, "downtown" }, { 240, 0, "commercial" }, { -900, 0, "residential" }, { 940, 0, "beach" },
		{ 480, -900, "industrial" }, { -480, -700, "mountain" }, { -480, 900, "residential" }, { 480, 900, "beach" },
		{ -2000, -2050, "forest" }, { -1200, -2050, "university" }, { -400, -2050, "oldtown" }, { 700, -2050, "airport" },
		{ -1600, 0, "farmland" }, { -1600, 700, "hills" }, { 1500, -700, "harbor" },
	}
	for _, g in gates do
		local at = RoadNetwork.nearest(net, Vector3.new(g[1] :: number, 0, (g[2] :: number)), 200, function(e)
			return e.class == "avenue"
		end)
		if at then
			local e = net.edges[at.edge]
			local p, dir = RoadNetwork.sample(e, (e.trimA + e.length - e.trimB) / 2)
			local k, _ = Kit.model("Gantry", CFrame.lookAt(p, p + dir), folder)
			local info = CityLayout.districtById[g[3] :: string]
			for _, sx in { -1, 1 } do
				k:box(sx * (e.width / 2 + 2), 0, 0, 1.2, 25, 1.2, rgb(134, 138, 140), M.Metal)
				k:deco(sx * (e.width / 2 + 2), 0, 0, 2.6, 0.7, 2.6, rgb(150, 146, 138), M.Concrete)
			end
			local span = e.width + 5
			for _, y in { 19.2, 24 } do
				for _, z in { -0.7, 0.7 } do
					k:deco(0, y, z, span, 0.35, 0.35, rgb(134, 138, 140), M.Metal)
				end
			end
			local bays = math.round(span / 5)
			for i = 0, bays - 1 do -- celosía
				local tilt = math.atan2(4.6, span / bays) * (if i % 2 == 0 then 1 else -1)
				k:boxAt(CFrame.new(-span / 2 + (i + 0.5) * span / bays, 21.8, 0) * CFrame.Angles(0, 0, tilt), Vector3.new(math.sqrt((span / bays) ^ 2 + 4.6 ^ 2), 0.24, 0.24), rgb(134, 138, 140), M.Metal, DECO)
			end
			for _, yaw in { 0, 180 } do
				k:sign(if yaw == 0 then -14 else 14, 17.6, if yaw == 0 then -0.9 else 0.9, 26, 6, info.name, { yaw = yaw, back = info.color:Lerp(rgb(24, 44, 58), 0.72), glow = true })
			end
		end
	end
end

function CityBuilder.build(root: Instance)
	local plan = CityPlan.get()
	local rng = Rng.new(CityLayout.SEED + 1)
	local folders: { [string]: Folder } = {}
	for _, name in CityBuilder.FOLDERS do
		local f = Instance.new("Folder")
		f.Name = name
		f.Parent = root
		folders[name] = f
	end
	blocks(folders.City, plan, rng)
	riverAndCoast(folders.City, plan, rng)
	mountain(folders.City, plan, rng)
	forest(folders.City, plan, rng)
	gantries(folders.City)
	Roads.build(folders.Roads, folders.Obstacles, folders.Ramps, plan)
	for i, b in plan.buildings do
		if b.kind == "pizzeria" then
			Pizzeria.build(root, b.cf)
		else
			local fn = (Buildings :: any)[b.kind] or (OpenSpaces :: any)[b.kind] or (Landmarks :: any)[b.kind]
			local tall = b.h > 40
			local k, model = Kit.model(`{b.kind}_{i}`, b.cf, folders.Buildings, tall)
			model:SetAttribute("District", b.district)
			fn(k, b, Rng.new(b.seed))
		end
	end
	for _, a in plan.addresses do
		Entrance.build(folders.DeliveryHouses, a)
	end
	for _, spot in plan.parked do
		CarFactory.build(CarFactory.pickType(Rng.new(spot.seed):range(0, 0.76)), spot.seed, folders.Obstacles, spot.cf, false, true)
	end
	root:SetAttribute("CityVersion", CityBuilder.VERSION)
end

CityBuilder.VERSION = 3

return CityBuilder
