--!strict
-- Mobiliario urbano y vegetación.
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
local LEAF = { rgb(74, 128, 60), rgb(92, 146, 66), rgb(58, 112, 62), rgb(112, 150, 62) }

function Props.tree(k: K, rng: R, kind: string)
	local yaw = CFrame.Angles(0, rng:range(0, 6.28), 0)
	local t = k:at(yaw)
	local s = rng:range(0.85, 1.25)
	if kind == "palm" then
		local h = 17 * s
		local lean = rng:range(-0.08, 0.08)
		local trunk = t:rod(CFrame.new(0, h / 2, 0) * CFrame.Angles(0, 0, math.pi / 2 + lean), 0.6, h, rgb(150, 112, 74), M.Wood, { CastShadow = false })
		trunk.Name = "Trunk"
		local top = CFrame.new(math.sin(-lean) * h / 2, h - 0.2, 0)
		for i = 1, 7 do
			local cf = top * CFrame.Angles(0, i / 7 * math.pi * 2, 0) * CFrame.Angles(math.rad(-24 - (i % 2) * 14), 0, 0) * CFrame.new(0, 0, -4)
			t:boxAt(cf, Vector3.new(1.9, 0.25, 8.4), rng:pick({ rgb(74, 140, 66), rgb(94, 156, 72) }), M.Grass, SOFT)
		end
	elseif kind == "pine" then
		local h = 20 * s
		t:cyl(0, -3, 0, 0.8, h * 0.4 + 3, rgb(92, 66, 46), M.Wood, { CastShadow = false })
		for i = 0, 3 do
			t:cyl(0, h * (0.22 + i * 0.19), 0, (5.2 - i * 1.25) * s, h * 0.15, rgb(44 + i * 6, 88 + i * 8, 52 + i * 4), M.Grass, SOFT)
		end
	elseif kind == "cypress" then
		t:cyl(0, 0, 0, 0.6, 3, rgb(98, 72, 50), M.Wood, DECO)
		t:cyl(0, 2, 0, 1.7 * s, 13 * s, rgb(58, 104, 60), M.Grass, SOFT)
		t:cyl(0, 2 + 13 * s, 0, 1 * s, 3.4 * s, rgb(66, 114, 66), M.Grass, SOFT)
	else
		local leaf = if kind == "blossom" then rng:pick({ rgb(240, 170, 196), rgb(250, 204, 214) }) else rng:pick(LEAF)
		local h = 7.4 * s
		t:cyl(0, 0, 0, 0.75, h, rgb(104, 76, 54), M.Wood, { CastShadow = false })
		t:ball(0, h + 2.4 * s, 0, 4.3 * s, leaf, M.Grass, SOFT)
		t:ball(2.4 * s, h + 0.6 * s, 1.2, 3 * s, leaf:Lerp(rgb(20, 40, 20), 0.15), M.Grass, SOFT)
		t:ball(-2.2 * s, h + 1.2 * s, -1.4, 3.2 * s, leaf:Lerp(rgb(255, 255, 200), 0.12), M.Grass, SOFT)
	end
end

function Props.bench(k: K)
	k:box(0, 1.2, 0, 6, 0.4, 1.8, rgb(146, 98, 60), M.WoodPlanks)
	k:deco(0, 2, 0.9, 6, 1.4, 0.3, rgb(146, 98, 60), M.WoodPlanks)
	for _, x in { -2.4, 2.4 } do
		k:deco(x, 0, 0, 0.4, 1.2, 1.6, rgb(52, 54, 60), M.Metal)
	end
end

function Props.bin(k: K)
	k:cyl(0, 0, 0, 0.9, 2.8, rgb(56, 88, 74), M.Metal, { CastShadow = false })
	k:cyl(0, 2.8, 0, 1, 0.3, rgb(34, 38, 42), M.Metal, DECO)
end

function Props.hydrant(k: K)
	k:cyl(0, 0, 0, 0.6, 2, rgb(206, 48, 40), M.Metal, { CastShadow = false })
	k:ball(0, 2, 0, 0.6, rgb(206, 48, 40), M.Metal, DECO)
	k:rod(CFrame.new(0, 1.3, 0), 0.35, 1.9, rgb(236, 236, 230), M.Metal, DECO)
end

function Props.cafeTable(k: K, rng: R, umbrella: boolean)
	k:cyl(0, 0, 0, 0.25, 2.8, rgb(60, 62, 68), M.Metal, DECO)
	k:cyl(0, 2.8, 0, 1.9, 0.3, rgb(240, 234, 222), M.Marble)
	for i = 0, 2 do
		local a = i / 3 * math.pi * 2 + 0.5
		local x, z = math.cos(a) * 3, math.sin(a) * 3
		k:cyl(x, 0, z, 0.8, 1.8, rng:pick({ rgb(214, 74, 56), rgb(60, 120, 140), rgb(236, 186, 74) }), M.Wood, { CastShadow = false })
	end
	if umbrella then
		k:cyl(0, 3, 0, 0.14, 6, rgb(230, 230, 226), M.Metal, DECO)
		local c = rng:pick({ rgb(222, 58, 48), rgb(250, 188, 60), rgb(52, 158, 176), rgb(250, 248, 240) })
		k:cyl(0, 8.6, 0, 4.2, 0.5, c, M.Fabric, SOFT)
		k:cyl(0, 9.1, 0, 2.2, 0.7, c, M.Fabric, DECO)
	end
end

-- Farola: brazo hacia -Z local. La luz la gestiona el cliente (etiqueta StreetLight).
function Props.streetLight(k: K, height: number, reach: number, double: boolean?)
	k:cyl(0, 0, 0, 0.35, height, rgb(58, 62, 70), M.Metal, { CastShadow = false })
	k:cyl(0, 0, 0, 0.8, 1.4, rgb(44, 48, 54), M.Metal, DECO)
	for _, dir in if double then { -1, 1 } else { -1 } do
		k:deco(0, height - 0.4, dir * reach / 2, 0.35, 0.35, reach, rgb(58, 62, 70), M.Metal)
		local head = k:deco(0, height - 0.75, dir * reach, 1.1, 0.35, 2.4, rgb(255, 236, 200), M.Glass)
		head.Name = "LampHead"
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
end

-- Semáforo: `Group` 1 (este-oeste) o 2 (norte-sur); el cliente enciende el foco activo.
function Props.trafficLight(k: K, nodeId: number, group: number, reach: number)
	k:cyl(0, 0, 0, 0.4, 17, rgb(44, 47, 52), M.Metal, { CastShadow = false })
	k:deco(-reach / 2, 16.2, 0, reach, 0.4, 0.4, rgb(44, 47, 52), M.Metal)
	local _, model = k:sub("Signal", CFrame.new(-reach, 12.4, 0))
	local s = Kit.new(k.cf * CFrame.new(-reach, 12.4, 0), model)
	s:deco(0, 0, 0, 1.7, 4.6, 1.2, rgb(26, 27, 30), M.Metal)
	for i, c in { { "Red", rgb(80, 18, 16) }, { "Amber", rgb(84, 58, 14) }, { "Green", rgb(14, 66, 30) } } do
		local lamp = s:boxAt(CFrame.new(0, 3.7 - (i - 1) * 1.45, 0.66) * CFrame.Angles(0, math.pi / 2, 0), Vector3.new(0.2, 1.1, 1.1), c[2] :: Color3, M.Glass, DECO)
		lamp.Shape = Enum.PartType.Cylinder
		lamp.Name = c[1] :: string
	end
	model:SetAttribute("Node", nodeId)
	model:SetAttribute("Group", group)
	model:AddTag("TrafficSignal")
end

function Props.cone(k: K)
	local p = k:cyl(0, 0, 0, 0.9, 2.4, rgb(250, 110, 34), M.SmoothPlastic)
	p.Name = "Cone"
	k:cyl(0, 1.1, 0, 0.94, 0.6, rgb(250, 250, 250), M.SmoothPlastic, DECO)
	k:deco(0, 0, 0, 2.2, 0.25, 2.2, rgb(40, 40, 42))
end

function Props.barrier(k: K, w: number)
	for i = 0, 5 do
		k:box(-w / 2 + w * (i + 0.5) / 6, 1.6, 0, w / 6, 1.6, 0.5, if i % 2 == 0 then rgb(224, 48, 40) else rgb(250, 250, 248), M.SmoothPlastic)
	end
	for _, sx in { -1, 1 } do
		k:box(sx * (w / 2 - 0.6), 0, 0, 0.5, 4, 1.6, rgb(230, 230, 226), M.Metal)
		k:deco(sx * (w / 2 - 0.6), 4, 0, 0.8, 0.8, 0.8, rgb(255, 170, 40), M.Neon):AddTag("Beacon")
	end
end

function Props.container(k: K, y: number, color: Color3, yaw: number)
	local c = k:at(CFrame.new(0, y, 0) * CFrame.Angles(0, math.rad(yaw), 0))
	c:box(0, 0, 0, 9, 9, 24, color, M.CorrodedMetal)
	for _, z in { -8, 0, 8 } do
		c:deco(0, 0.4, z, 9.3, 8.2, 1.2, color:Lerp(rgb(255, 255, 255), 0.12), M.Metal)
	end
	c:deco(0, 0.4, -12.1, 0.4, 8.2, 0.3, rgb(210, 210, 210), M.Metal)
end

return Props
