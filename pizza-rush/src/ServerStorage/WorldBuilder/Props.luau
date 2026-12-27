--!strict
-- Mobiliario urbano y vegetación. Las piezas llevan el nombre de su malla detallada (ver MeshController):
-- donde no se puedan crear mallas se ven las piezas tal cual.
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local Modules = ReplicatedStorage:WaitForChild("Modules")
local Kit = require(Modules.Util.Kit)
local Rng = require(Modules.Util.Rng)

local Props = {}
local M = Enum.Material
local rgb = Color3.fromRGB
local DECO = Kit.DECO
type K = Kit.Kit
type R = Rng.Rng

local SOFT = { CanCollide = false, CanQuery = false }
local STEEL, IRON = rgb(96, 102, 110), rgb(38, 42, 46)

-- Modelo propio para vestirlo entero; `cf` es el origen de sus mallas
local function piece(k: K, name: string): (K, Model)
	local _, model = Kit.model(name, k.cf, k.parent)
	return Kit.new(k.cf, model), model
end

------------------------------------------------------------------ vegetación
local LEAF = { rgb(78, 122, 46), rgb(96, 134, 52), rgb(62, 104, 48), rgb(112, 138, 54) }
local BLOSSOM = { rgb(236, 158, 188), rgb(248, 200, 212) }
local PINE = rgb(46, 84, 48)
local CYPRESS = rgb(52, 92, 48)
local PALM = { rgb(82, 132, 54), rgb(98, 142, 60) }

-- Una pieza de follaje con su malla; la hoja es fina, así que se ve por las dos caras
local function foliage(p: BasePart, key: string, origin: CFrame, s: number, thin: boolean?)
	Kit.wear(p, key, origin, Vector3.new(s, s, s))
	if thin then
		p:SetAttribute("MeshThin", true)
	end
end

function Props.tree(k: K, rng: R, kind: string)
	local base = k:at(CFrame.Angles(0, rng:range(0, 6.28), 0))
	local s = rng:range(0.85, 1.25)
	local t, model = piece(base, "Tree")
	local white, black = rgb(255, 250, 190), rgb(8, 22, 12)
	local slots: { [string]: BasePart } = {}
	local set
	local h = 7.4 * s
	if kind == "palm" then
		set = "tree_palm"
		local leaf = rng:pick(PALM)
		h = 17 * s
		slots.bark = t:cyl(0, 0, 0, 0.5, h, rgb(142, 116, 88), M.Wood, { CastShadow = false })
		for i = 1, 7 do
			local cf = CFrame.new(0, h - 0.2, 0) * CFrame.Angles(0, i / 7 * math.pi * 2, 0) * CFrame.Angles(math.rad(-24 - (i % 2) * 14), 0, 0) * CFrame.new(0, 0, -4)
			local p = t:boxAt(cf, Vector3.new(1.9, 0.25, 8.4), if i == 2 then leaf:Lerp(white, 0.12) elseif i == 3 then leaf:Lerp(black, 0.25) else leaf, M.Grass, SOFT)
			if i <= 3 then
				slots[({ "leaf", "light", "shade" })[i]] = p
			end
		end
		slots.nut = t:ball(0, h - 0.5, 0, 0.6, rgb(104, 70, 40), M.Wood, DECO)
	elseif kind == "pine" then
		set = "tree_pine"
		h = 20 * s
		local c = PINE:Lerp(rgb(70, 96, 60), rng:range(0, 0.5))
		slots.bark = t:cyl(0, -3, 0, 0.8, h * 0.4 + 3, rgb(88, 66, 48), M.Wood, { CastShadow = false })
		for i = 0, 3 do
			local p = t:cyl(0, h * (0.22 + i * 0.19), 0, (5.2 - i * 1.25) * s, h * 0.15, c:Lerp(white, i * 0.04), M.Grass, SOFT)
			if i < 3 then
				slots[({ "shade", "leaf", "light" })[i + 1]] = p
				p.Color = if i == 0 then c:Lerp(black, 0.25) elseif i == 1 then c else c:Lerp(white, 0.08)
			end
		end
	elseif kind == "cypress" then
		set = "tree_cypress"
		slots.bark = t:cyl(0, 0, 0, 0.6, 3, rgb(98, 76, 56), M.Wood, DECO)
		slots.shade = t:cyl(0, 2, 0, 1.7 * s, 7 * s, CYPRESS:Lerp(black, 0.35), M.Grass, SOFT)
		slots.leaf = t:cyl(0, 2 + 7 * s, 0, 1.6 * s, 6 * s, CYPRESS, M.Grass, SOFT)
		slots.light = t:cyl(0, 2 + 13 * s, 0, 1 * s, 3.4 * s, CYPRESS:Lerp(white, 0.1), M.Grass, SOFT)
	else
		set = `tree_round{rng:int(1, 3)}`
		local leaf = if kind == "blossom" then rng:pick(BLOSSOM) else rng:pick(LEAF)
		local dark = if kind == "blossom" then rgb(150, 70, 96) else black
		slots.bark = t:cyl(0, 0, 0, 0.75, h, rgb(108, 84, 64), M.Wood, { CastShadow = false })
		slots.shade = t:ball(0, h + 2.4 * s, 0, 4.3 * s, leaf:Lerp(dark, 0.38), M.Grass, SOFT)
		slots.leaf = t:ball(2.4 * s, h + 0.6 * s, 1.2, 3 * s, leaf, M.Grass, SOFT)
		slots.light = t:ball(-2.2 * s, h + 1.2 * s, -1.4, 3.2 * s, leaf:Lerp(white, 0.16), M.Grass, SOFT)
	end
	for slot, p in slots do
		foliage(p, `{set}/{slot}`, t.cf, s, slot ~= "bark" and slot ~= "nut" and not (slot == "shade" and kind ~= "palm"))
	end
	Kit.detailed(model)
end

function Props.bushSlots(color: Color3): Kit.Slots
	return {
		shade = { color:Lerp(rgb(8, 22, 12), 0.4), M.Grass, { shadow = true } }, leaf = { color, M.Grass, { thin = true } }, light = { color:Lerp(rgb(255, 250, 190), 0.16), M.Grass, { thin = true } },
	}
end
-- Arbusto de radio r (r2 en Z); la malla mide 1
function Props.bush(k: K, x: number, y: number, z: number, r: number, color: Color3, stretch: Vector3?)
	local b, model = piece(k:at(CFrame.new(x, y, z)), "Bush")
	local size = (stretch or Vector3.one) * r
	b:ball(0, 0, 0, r, color:Lerp(rgb(8, 22, 12), 0.3), M.Grass, DECO)
	b:meshSet("tree_bush", CFrame.new(), Props.bushSlots(color), size)
	Kit.detailed(model)
end

------------------------------------------------------------------ mobiliario
local WOOD = rgb(140, 92, 56)
function Props.bench(k: K)
	local b, model = piece(k, "Bench")
	Kit.wear(b:box(0, 1.2, 0, 6, 0.4, 1.8, WOOD, M.Wood), "street_bench/wood", b.cf)
	b:deco(0, 2, 0.9, 6, 1.4, 0.3, WOOD, M.WoodPlanks)
	for i, x in { -2.4, 2.4 } do
		local leg = b:deco(x, 0, 0, 0.4, 1.2, 1.6, IRON, M.Metal)
		if i == 1 then
			Kit.wear(leg, "street_bench/metal", b.cf)
		end
	end
	Kit.detailed(model)
end

function Props.bin(k: K)
	local b, model = piece(k, "Bin")
	Kit.wear(b:cyl(0, 0, 0, 0.9, 2.8, rgb(48, 76, 64), M.Metal, { CastShadow = false }), "street_bin/metal", b.cf)
	Kit.wear(b:cyl(0, 2.8, 0, 1, 0.3, rgb(30, 34, 38), M.Metal, DECO), "street_bin/dark", b.cf)
	Kit.detailed(model)
end

function Props.hydrant(k: K)
	local b, model = piece(k, "Hydrant")
	Kit.wear(b:cyl(0, 0, 0, 0.6, 2, rgb(196, 40, 32), M.Metal, { CastShadow = false }), "street_hydrant/red", b.cf)
	b:ball(0, 2, 0, 0.6, rgb(196, 40, 32), M.Metal, DECO)
	Kit.wear(b:rod(CFrame.new(0, 1.3, 0), 0.35, 1.9, rgb(226, 226, 220), M.Metal, DECO), "street_hydrant/white", b.cf)
	Kit.detailed(model)
end

function Props.mailbox(k: K, color: Color3)
	local b, model = piece(k, "Mailbox")
	Kit.wear(b:cyl(0, 0, 0, 0.75, 4, color, M.Metal, { CastShadow = false }), "street_mailbox/body", b.cf)
	b:mesh("street_mailbox/dark", CFrame.new(), IRON, M.Metal)
	b:mesh("street_mailbox/white", CFrame.new(), rgb(240, 238, 230), M.SmoothPlastic)
	Kit.detailed(model)
end

-- Silla mirando a -Z local
function Props.chair(k: K, color: Color3)
	local c, model = piece(k, "Chair")
	Kit.wear(c:box(0, 1.6, 0, 1.5, 0.25, 1.5, color, M.Wood, { CastShadow = false }), "street_chair/seat", c.cf)
	Kit.wear(c:deco(0, 1.8, 0.7, 1.4, 1.6, 0.2, IRON, M.Metal), "street_chair/metal", c.cf)
	Kit.detailed(model)
end

function Props.cafeTable(k: K, rng: R, umbrella: boolean)
	local t, model = piece(k, "CafeTable")
	Kit.wear(t:cyl(0, 0, 0, 0.25, 2.8, IRON, M.Metal, DECO), "street_table/metal", t.cf)
	Kit.wear(t:cyl(0, 2.8, 0, 1.9, 0.3, rgb(236, 230, 218), M.Marble), "street_table/top", t.cf)
	t:mesh("street_table/cup", CFrame.new(), rgb(250, 248, 242), M.SmoothPlastic)
	local color = rng:pick({ rgb(168, 60, 46), rgb(54, 98, 112), rgb(196, 146, 70), rgb(150, 104, 64) })
	for i = 0, 2 do
		local a = i / 3 * math.pi * 2 + 0.5
		Props.chair(k:at(CFrame.new(math.cos(a) * 3, 0, math.sin(a) * 3) * CFrame.Angles(0, math.pi / 2 - a, 0)), color)
	end
	if umbrella then
		Kit.wear(t:cyl(0, 3, 0, 0.14, 6, rgb(216, 216, 210), M.Metal, DECO), "street_umbrella/metal", t.cf)
		local c = rng:pick({ rgb(196, 48, 40), rgb(226, 166, 60), rgb(44, 128, 146), rgb(240, 234, 220) })
		Kit.wear(t:cyl(0, 8.6, 0, 4.2, 0.5, c, M.Fabric, SOFT), "street_umbrella/cloth", t.cf)
		Kit.wear(t:cyl(0, 9.1, 0, 2.2, 0.7, c:Lerp(rgb(0, 0, 0), 0.2), M.Fabric, DECO), "street_umbrella/under", t.cf)
	end
	Kit.detailed(model)
end

-- Fuente ornamental; `s` escala su diámetro. El cliente añade el chorro (etiqueta Fountain)
function Props.fountain(k: K, s: number)
	local f, model = piece(k, "Fountain")
	local stone = rgb(196, 188, 174)
	f:cyl(0, 0, 0, 9.4 * s, 2 * s, stone, M.Marble)
	f:cyl(0, 1.9 * s, 0, 8.4 * s, 0.2, rgb(84, 150, 172), M.Glass, DECO)
	f:cyl(0, 0, 0, 1.4 * s, 7 * s, stone, M.Marble)
	f:cyl(0, 5 * s, 0, 3.8 * s, 0.9 * s, stone, M.Marble, DECO)
	local top = f:cyl(0, 8 * s, 0, 0.4 * s, 0.6 * s, stone, M.Marble, DECO)
	top:AddTag("Fountain")
	f:meshSet("street_fountain", CFrame.new(), { stone = { stone, M.Limestone, { shadow = true } }, water = { rgb(112, 172, 190), M.Glass, { alpha = 0.25, reflect = 0.15 } } }, Vector3.new(s, s, s))
	Kit.detailed(model)
end

function Props.railing(k: K, color: Color3)
	local r, model = piece(k, "Railing")
	Kit.wear(r:box(0, 0, 0, 19.4, 3, 0.4, color, M.Metal, { CastShadow = false }), "street_railing/metal", r.cf)
	Kit.detailed(model)
end

function Props.parasol(k: K, tone: Color3)
	local p, model = piece(k, "Parasol")
	p:cyl(0, 0, 0, 0.18, 9.4, rgb(226, 222, 212), M.Wood, DECO)
	p:cyl(0, 8.4, 0, 4.8, 0.5, tone, M.Fabric, SOFT)
	p:cyl(0, 8.9, 0, 2.4, 0.8, rgb(244, 240, 230), M.Fabric, DECO)
	p:meshSet("street_umbrella", CFrame.new(), { metal = { rgb(214, 206, 190), M.Wood }, cloth = { tone, M.Fabric, { shadow = true } }, under = { tone:Lerp(rgb(0, 0, 0), 0.2), M.Fabric } }, Vector3.new(1.12, 1, 1.12))
	Kit.detailed(model)
end

function Props.lounger(k: K, tone: Color3)
	local p, model = piece(k, "Lounger")
	Kit.wear(p:deco(0, 0.9, 0, 2.4, 0.3, 6, tone, M.Fabric), "street_lounger/cloth", p.cf)
	p:mesh("street_lounger/wood", CFrame.new(), rgb(150, 110, 74), M.Wood)
	Kit.detailed(model)
end

------------------------------------------------------------------ alumbrado y tráfico
-- Farola: brazo hacia -Z local. La luz la gestiona el cliente (etiqueta StreetLight).
function Props.streetLight(k: K, height: number, reach: number, double: boolean?)
	local s, model = piece(k, "StreetLight")
	local set = `lamp_{height}_{reach}_{if double then 2 else 1}`
	local classic = height <= 13
	Kit.wear(s:cyl(0, 0, 0, 0.35, height, if classic then IRON else STEEL, M.Metal, { CastShadow = false }), `{set}/metal`, s.cf)
	local foot = s:cyl(0, 0, 0, 0.8, 1.4, IRON, M.Metal, DECO)
	if not classic then
		Kit.wear(foot, `{set}/dark`, s.cf)
	end
	for i, dir in if double then { -1, 1 } else { -1 } do
		s:deco(0, height - 0.4, dir * reach / 2, 0.35, 0.35, reach, STEEL, M.Metal)
		local head = s:deco(0, height - 0.75, dir * reach, 1.1, 0.35, 2.4, rgb(255, 240, 214), M.Glass)
		head.Name = "LampHead"
		if i == 1 then
			-- Las dos luminarias de una farola doble comparten malla
			Kit.wear(head, `{set}/lens`, s.cf)
			head:SetAttribute("MeshLive", true)
		end
		local l = Instance.new("SpotLight")
		l.Face = Enum.NormalId.Bottom
		l.Angle = 120
		l.Range = height + 26
		l.Brightness = 2.4
		l.Color = rgb(255, 214, 158)
		l.Shadows = false
		l.Enabled = false
		l.Parent = head
		head:AddTag("StreetLight")
	end
	Kit.detailed(model)
end

-- Semáforo: `Group` 1 (este-oeste) o 2 (norte-sur); el cliente enciende el foco activo.
function Props.trafficLight(k: K, nodeId: number, group: number, reach: number)
	local t, whole = piece(k, "TrafficLight")
	local set = `mast_{reach}`
	Kit.wear(t:cyl(0, 0, 0, 0.4, 17, rgb(74, 80, 86), M.Metal, { CastShadow = false }), `{set}/metal`, t.cf)
	Kit.wear(t:deco(-reach / 2, 16.2, 0, reach, 0.4, 0.4, IRON, M.Metal), `{set}/dark`, t.cf)
	t:mesh(`{set}/yellow`, CFrame.new(), rgb(226, 170, 40), M.SmoothPlastic)
	local at = CFrame.new(-reach, 12.4, 0)
	local _, model = t:sub("Signal", at)
	local s = Kit.new(t.cf * at, model)
	Kit.wear(s:deco(0, 0, 0, 1.7, 4.6, 1.2, rgb(24, 25, 28), M.Metal), "signal_head/dark", s.cf)
	s:mesh("signal_head/white", CFrame.new(), rgb(236, 236, 230), M.SmoothPlastic)
	for i, c in { { "Red", rgb(80, 18, 16) }, { "Amber", rgb(84, 58, 14) }, { "Green", rgb(14, 66, 30) } } do
		local cf = CFrame.new(0, 3.75 - (i - 1) * 1.45, 0.66)
		local lamp = s:boxAt(cf * CFrame.Angles(0, math.pi / 2, 0), Vector3.new(0.2, 1.1, 1.1), c[2] :: Color3, M.Glass, DECO)
		lamp.Shape = Enum.PartType.Cylinder
		lamp.Name = c[1] :: string
		Kit.wear(lamp, "signal_lens/lens", s.cf * cf * CFrame.new(0, 0, -0.12) * CFrame.Angles(math.pi / 2, 0, 0))
		lamp:SetAttribute("MeshLive", true)
	end
	model:SetAttribute("Node", nodeId)
	model:SetAttribute("Group", group)
	model:AddTag("TrafficSignal")
	Kit.detailed(whole)
end

function Props.cone(k: K)
	local c, model = piece(k, "TrafficCone")
	local p = c:cyl(0, 0, 0, 0.9, 2.4, rgb(240, 92, 24), M.SmoothPlastic)
	p.Name = "Cone"
	Kit.wear(p, "street_cone/orange", c.cf)
	Kit.wear(c:cyl(0, 1.1, 0, 0.94, 0.6, rgb(245, 245, 245), M.SmoothPlastic, DECO), "street_cone/white", c.cf)
	Kit.wear(c:deco(0, 0, 0, 2.2, 0.25, 2.2, rgb(36, 36, 38), M.Rubber), "street_cone/dark", c.cf)
	Kit.detailed(model)
end

function Props.barrier(k: K, w: number)
	for i = 0, 5 do
		k:box(-w / 2 + w * (i + 0.5) / 6, 1.6, 0, w / 6, 1.6, 0.5, if i % 2 == 0 then rgb(210, 42, 34) else rgb(244, 244, 240), M.SmoothPlastic)
	end
	k:deco(0, 0.7, 0, w - 1, 0.3, 0.3, rgb(170, 172, 174), M.Metal)
	for _, sx in { -1, 1 } do
		k:box(sx * (w / 2 - 0.6), 0, 0, 0.5, 4, 1.6, rgb(200, 202, 204), M.Metal)
		k:deco(sx * (w / 2 - 0.6), 0, 0, 0.7, 0.3, 3.4, IRON, M.Rubber)
		local b, model = piece(k:at(CFrame.new(sx * (w / 2 - 0.6), 4, 0)), "Lamp")
		local light = b:deco(0, 0, 0, 0.8, 0.8, 0.8, rgb(255, 170, 40), M.Neon)
		light:AddTag("Beacon")
		Kit.wear(light, "street_beacon/lens", b.cf)
		light:SetAttribute("MeshLive", true)
		b:mesh("street_beacon/dark", CFrame.new(), IRON, M.SmoothPlastic)
		Kit.detailed(model)
	end
end

function Props.container(k: K, y: number, color: Color3, yaw: number)
	local c, model = piece(k:at(CFrame.new(0, y, 0) * CFrame.Angles(0, math.rad(yaw), 0)), "Container")
	Kit.wear(c:box(0, 0, 0, 9, 9, 24, color, M.CorrodedMetal), "street_container/body", c.cf)
	for i, z in { -8, 0, 8 } do
		local p = c:deco(0, 0.4, z, 9.3, 8.2, 1.2, color:Lerp(rgb(0, 0, 0), 0.18), M.Metal)
		if i == 1 then
			Kit.wear(p, "street_container/frame", c.cf)
		end
	end
	Kit.wear(c:deco(0, 0.4, -12.1, 0.4, 8.2, 0.3, rgb(176, 178, 180), M.Metal), "street_container/steel", c.cf)
	Kit.detailed(model)
end

return Props
