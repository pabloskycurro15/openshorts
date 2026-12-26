--!strict
-- Espacios abiertos: parques, aparcamientos, patios industriales con atajos y skatepark.
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local Modules = ReplicatedStorage:WaitForChild("Modules")
local CityPlan = require(Modules.World.CityPlan)
local CarFactory = require(Modules.World.CarFactory)
local Kit = require(Modules.Util.Kit)
local Rng = require(Modules.Util.Rng)
local Props = require(script.Parent.Props)

type K = Kit.Kit
type R = Rng.Rng
type Building = CityPlan.Building

local Open: { [string]: (k: K, b: Building, rng: R) -> () } = {}
local M = Enum.Material
local rgb = Color3.fromRGB
local DECO = Kit.DECO
local CARGO = { rgb(196, 62, 48), rgb(42, 98, 150), rgb(228, 156, 46), rgb(62, 128, 92), rgb(150, 156, 160), rgb(116, 64, 122) }

-- Rampa con canto pintado; sube hacia -Z local.
local function ramp(k: K, x: number, z: number, w: number, h: number, l: number, yaw: number, color: Color3)
	local s = k:at(CFrame.new(x, 0, z) * CFrame.Angles(0, math.rad(yaw), 0))
	s:wedge(0, 0, 0, w, h, l, 180, color, M.WoodPlanks).Name = "Ramp"
	s:boxAt(CFrame.new(0, h / 2 + 0.06, 0) * CFrame.Angles(math.atan2(h, l), 0, 0), Vector3.new(w * 0.24, 0.12, math.sqrt(h * h + l * l) * 0.86), rgb(255, 206, 60), M.SmoothPlastic, DECO)
end
Open.ramp = ramp :: any

function Open.park(k, b, rng)
	local w, d = b.w, b.d
	k:box(0, 0, 0, w, 0.25, d, rgb(96, 148, 74), M.Grass)
	k:deco(0, 0.26, 0, 9, 0.12, d, rgb(214, 200, 172), M.Pebble)
	k:deco(0, 0.26, 0, w, 0.12, 9, rgb(214, 200, 172), M.Pebble)
	-- Fuente central
	k:cyl(0, 0.2, 0, 15, 0.3, rgb(214, 200, 172), M.Pebble, DECO)
	k:cyl(0, 0.3, 0, 9.4, 2.2, rgb(206, 200, 190), M.Marble)
	k:cyl(0, 2.2, 0, 8.4, 0.5, rgb(84, 176, 206), M.Glass, DECO)
	k:cyl(0, 2, 0, 1.4, 5, rgb(206, 200, 190), M.Marble)
	k:cyl(0, 6.6, 0, 3.8, 0.9, rgb(206, 200, 190), M.Marble, DECO):AddTag("Fountain")
	for _ = 1, 22 do
		local x, z = rng:range(-w / 2 + 8, w / 2 - 8), rng:range(-d / 2 + 8, d / 2 - 8)
		if math.abs(x) > 10 and math.abs(z) > 10 then
			Props.tree(k:at(CFrame.new(x, 0.2, z)), rng, rng:pick({ "round", "round", "blossom", "cypress" }))
		end
	end
	for _, sx in { -1, 1 } do
		for _, sz in { -0.32, 0.32 } do
			Props.bench(k:at(CFrame.new(sx * 6.4, 0.3, sz * d) * CFrame.Angles(0, sx * -math.pi / 2, 0)))
			Props.streetLight(k:at(CFrame.new(sx * 6.4, 0.2, sz * d + 7)), 11, 1.4)
		end
	end
	-- Zona de juegos
	local g = k:at(CFrame.new(w * 0.3, 0.2, -d * 0.3))
	g:deco(0, 0, 0, 26, 0.2, 22, rgb(236, 200, 128), M.Sand)
	g:box(-6, 6, 0, 6, 0.5, 6, rgb(250, 188, 60), M.SmoothPlastic)
	for _, o in { { -8.6, -2.6 }, { -3.4, -2.6 }, { -8.6, 2.6 }, { -3.4, 2.6 } } do
		g:cyl(o[1], 0, o[2], 0.3, 10, rgb(52, 130, 190), M.Metal)
	end
	g:wedge(1.6, 0, 0, 3, 6.2, 9.4, -90, rgb(226, 62, 54), M.SmoothPlastic)
	g:gable(10, 7, 7, 3, rgb(226, 62, 54), M.SmoothPlastic)
end

function Open.parking(k, b, rng)
	local w, d = b.w, b.d
	k:deco(0, 0.02, 0, w, 0.12, d, rgb(78, 80, 84), M.Asphalt)
	local rows = if d > 90 then { -d * 0.32, d * 0.32 } else { 0 }
	local n = math.floor(w / 9.5)
	for _, z in rows do
		for i = 0, n do
			local x = -w / 2 + w * i / n
			k:deco(x, 0.15, z, 0.4, 0.05, 18, rgb(240, 240, 236))
			if i < n and rng:chance(0.42) then
				local cx = x + w / n / 2
				CarFactory.build(CarFactory.pickType(rng:range(0, 0.72)), rng:int(1, 1e7), k.parent, k.cf * CFrame.new(cx, 0.15, z) * CFrame.Angles(0, if rng:chance(0.5) then 0 else math.pi, 0))
			end
		end
	end
	for _, x in { -w * 0.33, 0, w * 0.33 } do
		Props.streetLight(k:at(CFrame.new(x, 0, 12)), 19, 5, true)
	end
	if d > 90 then
		ramp(k, 0, 0, 12, 6, 24, 90, rgb(170, 122, 78))
	end
end

function Open.containers(k, b, rng)
	local cols = math.floor(b.w / 14)
	for i = 0, cols - 1 do
		local x = -b.w / 2 + 7 + i * 14
		if i % 4 ~= 3 then
			local stack = rng:int(1, 3)
			for y = 0, stack - 1 do
				Props.container(k:at(CFrame.new(x, 0, rng:range(-3, 3))), y * 9, rng:pick(CARGO), 0)
			end
		end
	end
	ramp(k, 0, -b.d / 2 + 8, 12, 5, 20, 90, rgb(200, 160, 60))
end

-- Patio de acrobacias: rampa de entrada, pasarela sobre contenedores y salto final.
function Open.stuntyard(k, b, rng)
	local w, d = b.w, b.d
	k:deco(0, 0.02, 0, w, 0.12, d, rgb(128, 124, 116), M.Concrete)
	local n = math.floor((w - 96) / 25)
	local x0 = -(n - 1) * 25 / 2
	for i = 0, n - 1 do
		for y = 0, 1 do
			Props.container(k:at(CFrame.new(x0 + i * 25, 0, -d * 0.18)), y * 9, rng:pick(CARGO), 90)
		end
	end
	k:box(0, 18, -d * 0.18, n * 25, 0.6, 9, rgb(150, 152, 156), M.DiamondPlate).Name = "Shortcut"
	local half = n * 25 / 2
	ramp(k, -half - 24, -d * 0.18, 12, 18.6, 48, -90, rgb(186, 132, 80))
	ramp(k, half + 16, -d * 0.18, 12, 18.6, 32, 90, rgb(186, 132, 80))
	-- Segunda línea: triple salto a ras de suelo
	for i = -1, 1 do
		ramp(k, i * 58 - 9, d * 0.22, 16, 7, 22, -90, rgb(222, 84, 60))
		ramp(k, i * 58 + 13, d * 0.22, 16, 7, 22, 90, rgb(222, 84, 60))
	end
	for i = 1, 5 do
		Props.container(k:at(CFrame.new(-w / 2 + 16 + (i - 1) * 12, 0, d * 0.42)), 0, rng:pick(CARGO), 0)
		Props.cone(k:at(CFrame.new(w / 2 - 10 - i * 6, 0, d * 0.36)))
	end
	k:sign(0, 24, -d * 0.18 + 5, 40, 8, "¡A VOLAR!", { back = rgb(240, 62, 48), glow = true, yaw = 180 })
end

function Open.skatepark(k, b, rng)
	local w, d = b.w, b.d
	k:box(0, 0, 0, w, 0.3, d, rgb(176, 172, 168), M.Concrete)
	-- Medio tubo
	for _, sx in { -1, 1 } do
		for i = 0, 5 do
			local a = math.rad(8 + i * 13)
			local r = 26
			local cx = sx * (18 + math.sin(a) * r)
			local cy = r - math.cos(a) * r
			k:boxAt(CFrame.new(cx, cy, -d * 0.24) * CFrame.Angles(0, 0, sx * a), Vector3.new(6.6, 1, 46), if i % 2 == 0 then rgb(236, 120, 72) else rgb(248, 196, 88), M.WoodPlanks).Name = "Ramp"
		end
	end
	-- Rampa curva: sube girando 90 grados
	for i = 0, 8 do
		local a = math.rad(i * 11)
		local r = 34
		k:boxAt(CFrame.new(-w * 0.3 + math.cos(a) * r, 0.2 + i * 1.35, d * 0.2 - math.sin(a) * r) * CFrame.Angles(0, a, 0) * CFrame.Angles(math.atan2(1.35, 6.6), 0, 0), Vector3.new(14, 1, 9), if i % 2 == 0 then rgb(66, 152, 190) else rgb(52, 126, 170), M.WoodPlanks).Name = "Ramp"
		if i > 0 then
			k:boxAt(CFrame.new(-w * 0.3 + math.cos(a) * r, (i * 1.35 - 0.6) / 2, d * 0.2 - math.sin(a) * r) * CFrame.Angles(0, a, 0), Vector3.new(12, i * 1.35 - 0.6, 5), rgb(92, 78, 66), M.WoodPlanks, { CastShadow = false })
		end
	end
	ramp(k, w * 0.24, d * 0.08, 16, 9, 30, 0, rgb(222, 84, 60))
	ramp(k, w * 0.24, d * 0.34, 16, 6, 24, 180, rgb(222, 84, 60))
	ramp(k, 0, d * 0.36, 20, 5, 18, -90, rgb(110, 96, 190))
	for _, sx in { -1, 1 } do
		local mural = k:box(sx * (w / 2 - 1), 0, 0, 1.4, 12, d * 0.6, rgb(120, 90, 180), M.Brick)
		mural.Name = "Mural"
		for i = -3, 3 do
			k:boxAt(CFrame.new(sx * (w / 2 - 1.8), 6, i * d * 0.08) * CFrame.Angles(rng:range(-0.6, 0.6), 0, 0), Vector3.new(0.2, rng:range(4, 8), rng:range(7, 14)), rng:pick({ rgb(250, 80, 110), rgb(60, 210, 200), rgb(255, 210, 60), rgb(130, 240, 110) }), M.SmoothPlastic, DECO)
		end
		Props.streetLight(k:at(CFrame.new(sx * w * 0.42, 0.3, -d * 0.42)), 22, 6)
	end
	k:sign(0, 0.3, -d / 2 + 3, 50, 9, "RUSH SKATEPARK", { back = rgb(30, 30, 40), color = rgb(255, 210, 60), glow = true, depth = 1 })
	for _ = 1, 8 do
		Props.tree(k:at(CFrame.new(rng:pick({ -1, 1 }) * w * 0.44, 0.3, rng:range(-d / 2 + 14, d / 2 - 14))), rng, "round")
	end
end

return Open
