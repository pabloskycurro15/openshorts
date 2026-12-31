--!strict
-- Edificios y espacios de las zonas nuevas: casco antiguo, universidad, aeropuerto, campo,
-- colinas, puerto y bosque; y las casas y garajes que se pueden comprar.
-- Mismo contrato que Buildings: origen en el centro de la planta y frente en -Z.
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local Modules = ReplicatedStorage:WaitForChild("Modules")
local CityPlan = require(Modules.World.CityPlan)
local CityLayout = require(Modules.World.CityLayout)
local Estate = require(Modules.Game.Estate)
local Kit = require(Modules.Util.Kit)
local Rng = require(Modules.Util.Rng)
local Props = require(script.Parent.Props)

type K = Kit.Kit
type R = Rng.Rng
type Building = CityPlan.Building & { estate: string? }

local L: { [string]: (k: K, b: Building, rng: R) -> () } = {}
local M = Enum.Material
local rgb = Color3.fromRGB
local DECO = Kit.DECO
local BLACK = rgb(0, 0, 0)
local STONE = { rgb(206, 190, 160), rgb(190, 176, 152), rgb(214, 202, 178) }
local GLASS = rgb(58, 74, 86)
local WHITE = rgb(238, 236, 230)
local STEEL = rgb(150, 156, 162)

-- Ventana que se enciende de noche, con marco de malla
local function window(k: K, x: number, y: number, z: number, w: number, h: number, yaw: number, trim: Color3, lit: boolean)
	local at = k:at(CFrame.new(x, y, z) * CFrame.Angles(0, math.rad(yaw), 0))
	local _, holder = Kit.model("Window", at.cf, k.parent)
	local f = Kit.new(at.cf, holder)
	f:deco(0, -0.3, 0, w + 0.9, h + 0.7, 0.3, trim)
	local pane = f:deco(0, 0.2, -0.06, w - 0.4, h - 0.3, 0.14, GLASS, M.Glass)
	pane.Reflectance = 0.25
	pane:SetAttribute("MeshKeep", true)
	f:meshSet("home_window", CFrame.new(0, 0, -0.1), { trim = { trim, M.Wood }, frame = { trim, M.SmoothPlastic }, shade = { rgb(232, 226, 212), M.Fabric } }, Vector3.new(w / 5, h / 5.2, 1))
	if lit then
		pane:AddTag("NightWindow")
	end
	Kit.detailed(holder)
end

-- Banda de cristal corrida: barata y luminosa de noche
local function band(k: K, x: number, y: number, z: number, w: number, h: number, d: number)
	local p = k:deco(x, y, z, w, h, d, GLASS, M.Glass)
	p.Reflectance = 0.3
	p:AddTag("NightWindow")
end

local function lamp(k: K, x: number, y: number, z: number, range: number?)
	k:light(k:deco(x, y, z, 1.2, 0.5, 1.2, rgb(255, 226, 170), M.Neon), range or 26, 1.5, rgb(255, 214, 158), "NightLight")
end

-- ¿Queda libre del recibidor de reparto?
local function clear(b: Building, x: number, half: number): boolean
	return not b.address or math.abs(x) - half > 8.4
end

------------------------------------------------------------------ CASCO ANTIGUO
local FACADES = { rgb(226, 178, 120), rgb(206, 126, 92), rgb(232, 208, 158), rgb(186, 104, 82), rgb(214, 158, 134), rgb(196, 186, 150), rgb(158, 178, 168), rgb(230, 196, 176) }
local SHUTTERS = { rgb(54, 92, 78), rgb(62, 82, 110), rgb(112, 52, 44), rgb(88, 66, 48) }
function L.townhouse(k, b, rng)
	local w, d, h = b.w, b.d, b.h
	local n = if w > 46 then 2 else 1
	for i = 1, n do
		local x, hw = (i - (n + 1) / 2) * w / n, w / n
		local hh = h - (i % 2) * rng:range(0, 7)
		local wall, trim = rng:pick(FACADES), rgb(236, 226, 204)
		local roof = rgb(170, 88, 58):Lerp(rgb(140, 72, 52), rng:next())
		k:box(x, 0, 0, hw - 0.2, hh, d, wall, M.Plaster)
		k:deco(x, 0, 0, hw + 0.2, 3, d + 0.6, rgb(150, 138, 120), M.Cobblestone)
		local g = k:at(CFrame.new(x, 0, 0))
		g:gable(hh, hw + 1.6, d + 4, 8, roof, M.ClayRoofTiles)
		k:deco(x, hh - 0.6, -d / 2 - 1.2, hw + 0.6, 0.8, 2, trim, M.Limestone)
		local shutter = rng:pick(SHUTTERS)
		local cols = math.max(2, math.floor(hw / 13))
		for row = 0, math.floor((hh - 15) / 11) do
			local y = 14 + row * 11
			for c = 1, cols do
				local wx = x - hw / 2 + hw * (c - 0.5) / cols
				window(k, wx, y, -d / 2, 4, 6, 0, trim, rng:chance(0.55))
				k:deco(wx - 3.3, y - 0.2, -d / 2 - 0.25, 1.7, 6, 0.3, shutter, M.Wood)
				k:deco(wx + 3.3, y - 0.2, -d / 2 - 0.25, 1.7, 6, 0.3, shutter, M.Wood)
				if row == 0 and rng:chance(0.7) then -- balcón de hierro con flores
					k:deco(wx, y - 1, -d / 2 - 1.3, 7, 0.4, 2.6, rgb(168, 158, 142), M.Limestone)
					k:deco(wx, y - 0.6, -d / 2 - 2.5, 7, 2.6, 0.15, rgb(34, 36, 38), M.DiamondPlate).Transparency = 0.35
					Props.bush(k, wx, y + 0.3, -d / 2 - 2.1, 0.9, rng:pick({ rgb(196, 70, 84), rgb(90, 136, 62), rgb(222, 150, 66) }))
				end
			end
		end
		for c = 1, cols do -- soportales
			local wx = x - hw / 2 + hw * (c - 0.5) / cols
			if clear(b, wx, 4) then
				band(k, wx, 0.6, -d / 2 - 0.1, 6.4, 8, 0.4)
				k:deco(wx, 8.8, -d / 2 - 0.3, 8, 0.9, 0.8, trim, M.Limestone)
				if rng:chance(0.5) then
					k:wedge(wx, 9, -d / 2 - 2, 8, 2, 3.6, 0, rng:pick({ rgb(176, 52, 44), rgb(58, 104, 82), rgb(208, 156, 62) }), M.Fabric, DECO)
				end
			end
		end
		k:box(x + hw * 0.26, hh + 1, d * 0.16, 2.6, 9, 2.6, rgb(150, 92, 70), M.Brick, { CanCollide = false })
	end
end

function L.cathedral(k, b, rng)
	local w, d, h = b.w, b.d, b.h
	local stone = rng:pick(STONE)
	local dark = stone:Lerp(BLACK, 0.18)
	k:box(0, 0, 8, w * 0.52, h * 0.72, d - 16, stone, M.Limestone)
	k:at(CFrame.new(0, 0, 8) * CFrame.Angles(0, math.pi / 2, 0)):gable(h * 0.72, d - 14, w * 0.52 + 3, 15, rgb(92, 100, 104), M.Slate)
	for _, s in { -1, 1 } do
		k:box(s * w * 0.38, 0, 12, w * 0.24, h * 0.42, d - 24, stone, M.Limestone)
		k:box(s * w * 0.38, h * 0.42, 12, w * 0.25, 1.4, d - 23, dark, M.Slate)
		for i = 0, 5 do -- contrafuertes y vidrieras
			local z = -d / 2 + 26 + i * (d - 40) / 5
			k:box(s * w * 0.51, 0, z, 3, h * 0.38, 3.4, dark, M.Limestone)
			k:boxAt(CFrame.new(s * w * 0.4, h * 0.54, z) * CFrame.Angles(0, 0, s * 0.75), Vector3.new(1.4, 20, 2), dark, M.Limestone, DECO)
			if i < 5 then
				local g = k:deco(s * w * 0.505, 5, z + (d - 40) / 10, 0.4, 13, 5, rng:pick({ rgb(120, 60, 150), rgb(48, 96, 168), rgb(182, 60, 64), rgb(206, 150, 50) }), M.Glass)
				g:AddTag("NightWindow")
			end
		end
		-- Torres
		local tx, tz = s * w * 0.36, -d / 2 + 13
		k:box(tx, 0, tz, 20, h * 1.25, 20, stone, M.Limestone)
		for y = 1, 4 do
			k:deco(tx, h * 0.27 * y, tz, 21.6, 1.2, 21.6, dark, M.Limestone)
		end
		for _, a in { 0, 90 } do
			local t = k:at(CFrame.new(tx, 0, tz) * CFrame.Angles(0, math.rad(a), 0))
			t:deco(0, h * 0.92, 0, 6, 13, 20.6, rgb(38, 40, 46), M.Slate)
		end
		for i = 0, 5 do -- chapitel escalonado
			k:deco(tx, h * 1.25 + i * 5, tz, 17 - i * 2.9, 5, 17 - i * 2.9, rgb(84, 96, 100), M.Slate)
		end
		k:deco(tx, h * 1.25 + 30, tz, 0.5, 7, 0.5, rgb(222, 184, 90), M.Metal)
		k:deco(tx, h * 1.25 + 34, tz, 3, 0.5, 0.5, rgb(222, 184, 90), M.Metal)
	end
	-- Rosetón y campana de la fachada
	k:rod(CFrame.new(0, h * 0.5, -d / 2 + 15.8) * CFrame.Angles(0, math.pi / 2, 0), 8.6, 0.8, dark, M.Limestone, DECO)
	k:rod(CFrame.new(0, h * 0.5, -d / 2 + 15.4) * CFrame.Angles(0, math.pi / 2, 0), 7.2, 0.8, rgb(96, 84, 178), M.Glass, DECO):AddTag("NightWindow")
	for i = 0, 5 do
		k:boxAt(CFrame.new(0, h * 0.5, -d / 2 + 14.8) * CFrame.Angles(0, 0, i * math.pi / 6), Vector3.new(0.5, 14, 0.3), dark, M.Limestone, DECO)
	end
	k:box(0, 0, -d / 2 + 13, w * 0.5, 13, 7, stone, M.Limestone)
	lamp(k, -12, 12, -d / 2 + 8, 34)
	lamp(k, 12, 12, -d / 2 + 8, 34)
end

function L.square(k, b, rng)
	local w, d = b.w, b.d
	k:box(0, 0, 0, w, 0.25, d, rgb(178, 160, 132), M.Cobblestone)
	for i = -4, 4 do
		k:deco(i * w / 9, 0.26, 0, 0.8, 0.06, d, rgb(222, 208, 182), M.Limestone)
	end
	Props.fountain(k:at(CFrame.new(0, 0.3, 0)), 1.3)
	-- Torre del reloj
	local t = k:at(CFrame.new(-w * 0.32, 0.2, -d * 0.28))
	t:box(0, 0, 0, 14, 46, 14, rgb(196, 150, 110), M.Brick)
	t:box(0, 46, 0, 16, 1.6, 16, rgb(226, 214, 190), M.Limestone)
	for i = 0, 3 do
		t:deco(0, 47.6 + i * 3.6, 0, 13 - i * 3.4, 3.6, 13 - i * 3.4, rgb(150, 78, 56), M.ClayRoofTiles)
	end
	for _, a in { 0, 90, 180, 270 } do
		local f = t:at(CFrame.Angles(0, math.rad(a), 0))
		f:rod(CFrame.new(0, 38, -7.1) * CFrame.Angles(0, math.pi / 2, 0), 4.2, 0.4, rgb(250, 244, 224), M.Neon, DECO)
		f:boxAt(CFrame.new(0, 39.2, -7.5), Vector3.new(0.4, 3, 0.2), rgb(30, 30, 34), M.Metal, DECO)
		f:boxAt(CFrame.new(1, 38, -7.5), Vector3.new(2.2, 0.4, 0.2), rgb(30, 30, 34), M.Metal, DECO)
	end
	-- Mercadillo
	for i = 0, 5 do
		local s = k:at(CFrame.new(w * 0.1 + (i % 3) * 20, 0.2, if i < 3 then -d * 0.3 else d * 0.3) * CFrame.Angles(0, if i < 3 then math.pi else 0, 0))
		local tone = rng:pick({ rgb(196, 58, 48), rgb(52, 116, 92), rgb(222, 164, 58), rgb(66, 104, 156) })
		s:box(0, 0, 0, 12, 3, 5, rgb(140, 100, 66), M.WoodPlanks)
		for _, sx in { -5.6, 5.6 } do
			s:deco(sx, 0, 2, 0.4, 9, 0.4, rgb(110, 78, 50), M.Wood)
			s:deco(sx, 0, -3, 0.4, 8, 0.4, rgb(110, 78, 50), M.Wood)
		end
		for j = -2, 2 do
			s:boxAt(CFrame.new(j * 2.5, 8.6, -0.5) * CFrame.Angles(-0.18, 0, 0), Vector3.new(2.5, 0.2, 7), if j % 2 == 0 then tone else rgb(244, 238, 226), M.Fabric, DECO)
			s:deco(j * 2.2, 3, -0.4, 1.8, 0.9, 3, rng:pick({ rgb(206, 60, 48), rgb(232, 154, 48), rgb(110, 156, 62), rgb(236, 206, 90) }), M.Pebble)
		end
		lamp(s, 0, 8, 0, 20)
	end
	for _, sx in { -1, 1 } do
		for _, sz in { -1, 1 } do
			Props.streetLight(k:at(CFrame.new(sx * w * 0.2, 0.2, sz * d * 0.2)), 13, 2)
			Props.tree(k:at(CFrame.new(sx * w * 0.44, 0.2, sz * d * 0.44)), rng, "round")
			Props.cafeTable(k:at(CFrame.new(-w * 0.12 * sx - 40, 0.2, sz * d * 0.1 + 20)), rng, true)
		end
	end
end

------------------------------------------------------------------ UNIVERSIDAD
local function columns(k: K, b: Building, w: number, z: number, h: number, stone: Color3)
	local n = math.floor(w / 9)
	for i = 0, n do
		local x = -w / 2 + w * i / n
		if clear(b, x, 1.6) then
			k:cyl(x, 1, z, 1.3, h - 2, stone, M.Marble)
			k:deco(x, 0, z, 3.4, 1, 3.4, stone, M.Marble)
			k:deco(x, h - 1.4, z, 3.4, 1.4, 3.4, stone, M.Marble)
		end
	end
end

function L.college(k, b, rng)
	local w, d, h = b.w, b.d, b.h
	local brick, trim = rng:pick({ rgb(150, 78, 60), rgb(168, 96, 72), rgb(134, 70, 58) }), rgb(230, 220, 198)
	k:box(0, 0, 0, w, h, d, brick, M.Brick)
	k:deco(0, 0, 0, w + 1, 3, d + 1, trim, M.Limestone)
	k:deco(0, h, 0, w + 2.4, 1.4, d + 2.4, trim, M.Limestone)
	k:gable(h + 1.4, w + 1, d + 1, 9, rgb(86, 90, 96), M.Slate)
	local cols = math.floor(w / 15)
	for row = 0, math.floor((h - 13) / 12) do
		for c = 1, cols do
			local x = -w / 2 + w * (c - 0.5) / cols
			local y = 5 + row * 12
			if row > 0 or clear(b, x, 3) then
				window(k, x, y, -d / 2, 5, 7, 0, trim, rng:chance(0.55))
			end
			if c % 2 == 0 then
				band(k, x, y, d / 2 + 0.1, 5, 7, 0.4)
			end
		end
	end
	-- Torreón central
	k:box(0, h, 0, 17, 18, 17, brick, M.Brick, { CanCollide = false })
	k:deco(0, h + 18, 0, 19, 1.2, 19, trim, M.Limestone)
	for i = 0, 3 do
		k:deco(0, h + 19.2 + i * 3, 0, 14 - i * 3.8, 3, 14 - i * 3.8, rgb(78, 110, 98), M.Metal)
	end
	k:rod(CFrame.new(0, h + 10, -8.7) * CFrame.Angles(0, math.pi / 2, 0), 4, 0.4, rgb(250, 244, 224), M.Neon, DECO)
end

function L.library(k, b, rng)
	local w, d, h = b.w, b.d, b.h
	local stone = rgb(226, 218, 200)
	k:box(0, 0, 6, w, h - 8, d - 12, stone, M.Limestone)
	k:box(0, h - 8, 0, w + 4, 4, d + 4, stone:Lerp(BLACK, 0.06), M.Limestone, { CanCollide = false })
	columns(k, b, w - 6, -d / 2 + 1, h - 8, stone)
	k:at(CFrame.new(0, 0, 0)):gable(h - 4, w * 0.5, 40, 9, stone, M.Limestone)
	k:cyl(0, h - 4, 10, 24, 10, stone, M.Limestone, { CanCollide = false })
	k:ball(0, h + 6, 10, 23, rgb(92, 138, 122), M.Metal, { CanCollide = false })
	for i = -3, 3 do
		if clear(b, i * 20, 6) then
			band(k, i * 20, 4, -d / 2 + 11.7, 10, h - 18, 0.6)
		end
	end
	k:sign(0, h - 7.4, -d / 2 - 2.3, 70, 3, "BIBLIOTECA UNIVERSITARIA", { back = stone, color = rgb(70, 54, 40) })
end

function L.stadium(k, b, rng)
	local w, d = b.w, b.d
	local x, z = math.min(w, 380) - 40, math.min(d, 260) - 30
	k:box(0, 0, 0, w, 0.2, d, rgb(178, 82, 62), M.Fabric)
	k:box(0, 0.2, 0, x - 70, 0.12, z - 60, rgb(74, 138, 62), M.Grass)
	for i = -3, 3, 2 do
		k:deco(i * (x - 70) / 8, 0.33, 0, (x - 70) / 8, 0.04, z - 60, rgb(88, 156, 72), M.Grass)
	end
	k:deco(0, 0.38, 0, 0.6, 0.05, z - 60, WHITE)
	for _, s in { -1, 1 } do
		k:deco(s * (x - 70) / 2, 0.38, 0, 0.6, 0.05, z - 60, WHITE)
		k:deco(0, 0.38, s * (z - 60) / 2, x - 70, 0.05, 0.6, WHITE)
		local g = k:at(CFrame.new(s * (x - 72) / 2, 0.3, 0))
		g:box(0, 0, -9, 0.5, 9, 0.5, WHITE, M.Metal)
		g:box(0, 0, 9, 0.5, 9, 0.5, WHITE, M.Metal)
		g:box(0, 9, 0, 0.5, 0.5, 18.5, WHITE, M.Metal)
		for i = 1, 3 do
			k:deco(0, 0.22, s * ((z - 60) / 2 + 3 + i * 4), x - 60, 0.05, 0.3, WHITE)
		end
		-- Gradas
		for i = 0, 5 do
			k:box(0, 0, s * (z / 2 + 2 + i * 4), x * 0.7, 2 + i * 2.4, 4, if i % 2 == 0 then rgb(198, 200, 204) else rgb(178, 182, 188), M.Concrete)
			k:deco(0, 2 + i * 2.4, s * (z / 2 + 2 + i * 4), x * 0.68, 0.7, 1.8, if i % 2 == 0 then rgb(110, 70, 190) else rgb(240, 190, 60))
		end
		for _, sx in { -1, 1 } do
			Props.streetLight(k:at(CFrame.new(sx * x * 0.42, 0.2, s * (z / 2 - 6))), 27, 12, true)
		end
	end
	k:sign(0, 18, z / 2 + 22, 60, 10, "ESTADIO CAMPUS RUSH", { back = rgb(58, 36, 110), color = rgb(255, 214, 90), glow = true })
end

------------------------------------------------------------------ AEROPUERTO
function L.terminal(k, b, _rng)
	local w, d, h = b.w, b.d, b.h
	k:box(0, 0, 0, w, h * 0.7, d, rgb(214, 218, 222), M.Concrete)
	for _, sx in { -1, 1 } do
		band(k, sx * (w / 4 + 5), 3, -d / 2 - 0.2, w / 2 - 16, h * 0.55, 0.8)
		for i = 1, 8 do
			k:deco(sx * (14 + i * (w / 2 - 18) / 8), 0, -d / 2 - 0.8, 0.9, h * 0.7, 1.2, WHITE, M.Metal)
		end
	end
	band(k, 0, 4, d / 2 + 0.2, w - 10, h * 0.5, 0.8)
	-- Cubierta ondulada: tres bóvedas
	for i = -1, 1 do
		k:rod(CFrame.new(i * w / 3, h * 0.7, 0) * CFrame.Angles(0, math.pi / 2, 0), w / 6 - 14, d + 14, rgb(236, 240, 244), M.Metal, { CanCollide = false })
	end
	k:box(0, h * 0.68, -4, w + 8, 1.6, d + 18, rgb(236, 240, 244), M.Metal, { CanCollide = false })
	k:sign(0, h * 0.7 + 2, -d / 2 - 12, 120, 9, "AEROPUERTO PIZZA RUSH", { back = rgb(20, 50, 92), color = rgb(255, 255, 255), glow = true })
	for i = -3, 3 do
		if clear(b, i * 44, 4) then
			lamp(k, i * 44, h * 0.62, -d / 2 - 8, 34)
		end
	end
	for _, sx in { -1, 1 } do -- pasarelas de embarque
		k:box(sx * w * 0.3, 11, d / 2 + 16, 9, 9, 34, rgb(186, 192, 198), M.Metal)
		k:cyl(sx * w * 0.3, 0, d / 2 + 28, 1.6, 11, STEEL, M.Metal)
	end
end

local function plane(k: K, body: Color3, tail: Color3, s: number)
	local r = 5.4 * s
	k:rod(CFrame.new(0, r + 5 * s, 0) * CFrame.Angles(0, math.pi / 2, 0), r, 62 * s, WHITE, M.SmoothPlastic)
	k:ball(0, r + 5 * s, -31 * s, r, WHITE)
	for i = 0, 2 do
		k:rod(CFrame.new(0, r + (5.6 + i) * s, (34 + i * 6) * s) * CFrame.Angles(0, math.pi / 2, 0), r * (0.86 - i * 0.24), 7 * s, WHITE, M.SmoothPlastic, DECO)
	end
	k:deco(0, r + 3.6 * s, 0, r * 2.02, 1.6 * s, 60 * s, body)
	for i = -7, 7 do
		k:deco(0, r + 6.6 * s, i * 3.4 * s, r * 2.03, 1.1 * s, 1.1 * s, rgb(40, 56, 74), M.Glass)
	end
	k:deco(0, r + 7 * s, -33 * s, r * 1.3, 1.8 * s, 3.6 * s, rgb(34, 44, 58), M.Glass)
	for _, sx in { -1, 1 } do
		k:boxAt(CFrame.new(sx * 19 * s, r + 2.6 * s, 6 * s) * CFrame.Angles(0, sx * -0.42, sx * 0.07), Vector3.new(36 * s, 0.9 * s, 9 * s), rgb(206, 212, 218), M.Metal)
		k:boxAt(CFrame.new(sx * 36 * s, r + 6 * s, 14 * s), Vector3.new(0.5 * s, 5 * s, 4 * s), tail, M.SmoothPlastic, DECO)
		k:boxAt(CFrame.new(sx * 9 * s, r + 7 * s, 44 * s) * CFrame.Angles(0, sx * -0.35, 0), Vector3.new(14 * s, 0.7 * s, 5 * s), rgb(206, 212, 218), M.Metal, DECO)
		k:rod(CFrame.new(sx * 14 * s, r - 1.6 * s, 0) * CFrame.Angles(0, math.pi / 2, 0), 2.5 * s, 9 * s, body, M.Metal, DECO)
		k:rod(CFrame.new(sx * 14 * s, r - 1.6 * s, -4.4 * s) * CFrame.Angles(0, math.pi / 2, 0), 2.1 * s, 0.6 * s, rgb(40, 42, 48), M.Metal, DECO)
		k:rod(CFrame.new(sx * 4 * s, 1.6 * s, 8 * s), 1.6 * s, 2 * s, rgb(30, 30, 32), M.Rubber)
		k:deco(sx * 4 * s, 1.6 * s, 8 * s, 0.7 * s, 6 * s, 0.7 * s, STEEL, M.Metal)
	end
	k:rod(CFrame.new(0, 1.4 * s, -24 * s), 1.4 * s, 1.6 * s, rgb(30, 30, 32), M.Rubber)
	k:deco(0, 1.4 * s, -24 * s, 0.7 * s, 6 * s, 0.7 * s, STEEL, M.Metal)
	k:wedge(0, r + 9 * s, 42 * s, 0.9 * s, 15 * s, 13 * s, 0, tail, M.SmoothPlastic, DECO)
end

function L.airfield(k, b, rng)
	local w, d = b.w, b.d
	-- Pista: se puede recorrer con la moto
	local rz = d * 0.24
	k:deco(0, 0.02, rz, w - 20, 0.14, 74, rgb(56, 57, 60), M.Asphalt)
	for i = -13, 13 do
		k:deco(i * 28, 0.17, rz, 15, 0.04, 1.6, WHITE)
	end
	for _, sx in { -1, 1 } do
		for i = -4, 4 do
			k:deco(sx * (w / 2 - 36), 0.17, rz + i * 7, 26, 0.04, 3, WHITE)
		end
	end
	for i = 0, 20 do
		for _, sz in { -1, 1 } do
			k:deco(-w / 2 + 20 + i * (w - 40) / 20, 0.1, rz + sz * 39, 0.7, 0.7, 0.7, if i % 5 == 0 then rgb(255, 196, 80) else rgb(110, 200, 255), M.Neon)
		end
	end
	-- Plataforma y calles de rodaje
	k:deco(0, 0.02, -d * 0.24, w - 60, 0.12, d * 0.36, rgb(120, 121, 122), M.Concrete)
	for _, sx in { -1, 1 } do
		k:deco(sx * w * 0.36, 0.03, 0, 40, 0.14, d * 0.34, rgb(62, 63, 66), M.Asphalt)
		k:deco(sx * w * 0.36, 0.18, 0, 0.8, 0.04, d * 0.34, rgb(240, 196, 60))
	end
	local tones = { { rgb(214, 48, 40), rgb(214, 48, 40) }, { rgb(34, 92, 176), rgb(255, 196, 60) }, { rgb(46, 144, 96), rgb(236, 236, 232) }, { rgb(240, 140, 40), rgb(90, 50, 140) } }
	for i = 1, 4 do
		plane(k:at(CFrame.new((i - 2.5) * 170, 0.1, -d * 0.27) * CFrame.Angles(0, if i % 2 == 0 then 0 else math.pi, 0)), tones[i][1], tones[i][2], if i % 2 == 0 then 1.15 else 0.95)
	end
	plane(k:at(CFrame.new(-w * 0.26, 0.1, rz) * CFrame.Angles(0, -math.pi / 2, 0)), rgb(214, 48, 40), rgb(255, 206, 60), 1.3)
	k:deco(w / 2 - 12, 0, 0, 0.5, 16, 0.5, WHITE, M.Metal) -- manga de viento
	for i = 0, 3 do
		k:rod(CFrame.new(w / 2 - 10 + i * 2, 15.4 - i * 0.3, 0), 1.3 - i * 0.22, 2, if i % 2 == 0 then rgb(240, 100, 40) else WHITE, M.Fabric, DECO)
	end
	for i = -3, 3 do
		Props.streetLight(k:at(CFrame.new(i * w * 0.14, 0.1, -d * 0.45)), 22, 6)
	end
	-- Rampa grande para volar sobre el avión de la pista
	for _, s in { -1, 1 } do
		k:wedge(-w * 0.26 + s * 78, 0.1, rz, 18, 15, 46, s * 90, rgb(190, 104, 62), M.WoodPlanks).Name = "Ramp"
	end
	local _ = rng
end

function L.hangar(k, b, rng)
	local w, d, h = b.w, b.d, b.h
	local c = rng:pick({ rgb(196, 204, 210), rgb(150, 170, 186) })
	k:box(0, 0, 0, w, h * 0.45, d, c, M.Metal)
	-- Bóveda por tramos rectos
	local prev: Vector3? = nil
	for i = 0, 8 do
		local a = math.pi * i / 8
		local p = Vector3.new(-math.cos(a) * w / 2, h * 0.45 + math.sin(a) * h * 0.55, 0)
		if prev then
			local m, v = (p + prev) / 2, p - prev
			k:boxAt(CFrame.new(m) * CFrame.Angles(0, 0, math.atan2(v.Y, v.X)), Vector3.new(v.Magnitude + 0.6, 1.4, d + 2), c:Lerp(BLACK, 0.08 + (i % 2) * 0.05), M.Metal, { CanCollide = false })
		end
		prev = p
	end
	k:deco(0, h * 0.45, 0, w * 0.92, h * 0.24, d - 2, c:Lerp(BLACK, 0.2), M.Metal)
	k:deco(0, h * 0.69, 0, w * 0.68, h * 0.18, d - 2, c:Lerp(BLACK, 0.2), M.Metal)
	for i = -2, 2 do
		if clear(b, i * w * 0.19, w * 0.09) then
			k:deco(i * w * 0.19, 0, -d / 2 - 0.4, w * 0.185, h * 0.42, 0.8, if i % 2 == 0 then rgb(214, 218, 222) else rgb(196, 200, 206), M.Metal)
		end
	end
	k:sign(0, h * 0.47, -d / 2 - 0.8, 44, 5, `HANGAR {rng:int(1, 9)}`, { back = rgb(28, 44, 70), color = rgb(255, 214, 90), glow = true })
	lamp(k, -w * 0.3, h * 0.46, -d / 2 - 2, 34)
	lamp(k, w * 0.3, h * 0.46, -d / 2 - 2, 34)
end

function L.controlTower(k, b, _rng)
	local h = b.h
	k:box(0, 0, 4, b.w - 6, 14, b.d - 8, rgb(214, 218, 222), M.Concrete)
	k:cyl(0, 14, 2, 6, h - 34, rgb(224, 226, 228), M.Concrete)
	for i = 0, 3 do
		k:cyl(0, h - 22 + i * 2.4, 2, 7 + i * 2.2, 2.4, rgb(206, 210, 214), M.Concrete, DECO)
	end
	local glass = k:cyl(0, h - 12.4, 2, 13, 8, GLASS, M.Glass, DECO)
	glass.Reflectance = 0.3
	glass:AddTag("NightWindow")
	k:cyl(0, h - 4.4, 2, 14.5, 1.6, rgb(236, 240, 244), M.Metal, DECO)
	k:cyl(0, h - 2.8, 2, 4, 3, STEEL, M.Metal, DECO)
	k:cyl(0, h, 2, 0.3, 14, STEEL, M.Metal, DECO)
	k:ball(0, h + 14, 2, 0.9, rgb(255, 60, 50), M.Neon, DECO):AddTag("Beacon")
end

------------------------------------------------------------------ CAMPO
function L.barn(k, b, rng)
	local w, d, h = b.w, b.d, b.h
	local c = rng:pick({ rgb(158, 48, 40), rgb(142, 58, 44), rgb(126, 92, 62) })
	k:box(0, 0, 0, w, h * 0.7, d, c, M.WoodPlanks)
	local g = k:at(CFrame.Angles(0, math.pi / 2, 0))
	g:gable(h * 0.7, d + 3, w + 4, h * 0.7, rgb(86, 82, 80), M.Metal)
	for _, sx in { -1, 1 } do
		k:deco(sx * w / 2, 0, -d / 2, 1.2, h * 0.7, 1.2, WHITE, M.Wood)
		if clear(b, sx * w * 0.36, 5) then
			k:deco(sx * w * 0.36, 0.4, -d / 2 - 0.2, 9, 11, 0.4, c:Lerp(BLACK, 0.2), M.WoodPlanks)
			for _, a in { 0.86, -0.86 } do
				k:boxAt(CFrame.new(sx * w * 0.36, 6, -d / 2 - 0.5) * CFrame.Angles(0, 0, a), Vector3.new(0.7, 13.5, 0.3), WHITE, M.Wood, DECO)
			end
		end
	end
	k:deco(0, h * 0.74, -d / 2 - 1.6, 6, 6, 0.4, WHITE, M.Wood)
	-- Silo y balas de paja
	k:cyl(w / 2 + 9, 0, 8, 7, h * 1.3, rgb(196, 200, 204), M.Metal)
	k:ball(w / 2 + 9, h * 1.3, 8, 7, rgb(170, 176, 182), M.Metal, DECO)
	for i = 0, 4 do
		k:rod(CFrame.new(-w / 2 - 7, 2.6 + (i // 3) * 4.6, -d / 4 + (i % 3) * 6 + (i // 3) * 3) * CFrame.Angles(0, 0, 0), 2.6, 5, rgb(222, 186, 92), M.Fabric)
	end
	lamp(k, 0, h * 0.68, -d / 2 - 1.4, 30)
end

function L.windmill(k, b, _rng)
	local h = b.h
	for i = 0, 5 do
		k:cyl(0, i * h * 0.12, 0, 11 - i * 0.9, h * 0.12, rgb(238, 232, 218), M.Plaster, { CanCollide = i < 2 })
	end
	for i = 0, 3 do
		k:cyl(0, h * 0.72 + i * 2.6, 0, 7.4 - i * 1.9, 2.6, rgb(112, 74, 50), M.WoodPlanks, DECO)
	end
	local hub = CFrame.new(0, h * 0.68, -9)
	k:rod(hub * CFrame.Angles(0, math.pi / 2, 0), 1, 7, rgb(92, 64, 44), M.Wood, DECO)
	for i = 0, 3 do
		local arm = hub * CFrame.new(0, 0, -3) * CFrame.Angles(0, 0, i * math.pi / 2 + 0.3)
		k:boxAt(arm * CFrame.new(0, 12, 0), Vector3.new(0.6, 24, 0.5), rgb(92, 64, 44), M.Wood, DECO)
		k:boxAt(arm * CFrame.new(2.2, 14, 0.1), Vector3.new(4, 18, 0.2), rgb(244, 238, 222), M.Fabric, DECO)
	end
	lamp(k, 5, 10, -11.6, 30)
end

local CROPS = { { rgb(222, 184, 84), 2.6 }, { rgb(108, 150, 60), 5 }, { rgb(240, 192, 50), 4 }, { rgb(128, 178, 84), 1 } }
function L.field(k, b, rng)
	local crop = CROPS[(b.seed - 1) % #CROPS + 1]
	local w, d = b.w, b.d
	k:deco(0, 0.02, 0, w, 0.2, d, rgb(118, 84, 56), M.Ground)
	local rows = math.floor(d / 9)
	for i = 1, rows do
		-- Un pasillo central deja cruzar el sembrado en moto
		local z = -d / 2 + d * (i - 0.5) / rows
		for _, sx in { -1, 1 } do
			k:deco(sx * (w / 4 + 6), 0.2, z, w / 2 - 14, crop[2] :: number * rng:range(0.86, 1.08), 3.4, (crop[1] :: Color3):Lerp(BLACK, rng:range(0, 0.12)), M.LeafyGrass)
		end
	end
	if rng:chance(0.5) then -- espantapájaros
		k:deco(0, 0, 0, 0.5, 8, 0.5, rgb(112, 78, 50), M.Wood)
		k:deco(0, 5, 0, 6.6, 1, 0.9, rgb(70, 96, 150), M.Fabric)
		k:deco(0, 3.4, 0, 2.2, 2.8, 1.2, rgb(178, 56, 46), M.Fabric)
		k:ball(0, 7.6, 0, 1, rgb(226, 190, 120), M.Fabric, DECO)
		k:cyl(0, 8.2, 0, 1.8, 0.2, rgb(196, 160, 84), M.Fabric, DECO)
	end
end

function L.orchard(k, b, rng)
	local w, d = b.w, b.d
	for x = -2, 2 do
		for z = -2, 2 do
			if x ~= 0 and z ~= 0 then
				Props.tree(k:at(CFrame.new(x * w / 5.4, 0, z * d / 5.4)), rng, if (x + z) % 2 == 0 then "blossom" else "round")
			end
		end
	end
	-- Estanque con una rampa a cada lado
	k:deco(0, 0.05, 0, 40, 0.16, 26, rgb(60, 118, 140), M.Glass).Reflectance = 0.3
	for _, s in { -1, 1 } do
		k:wedge(s * 32, 0, 0, 14, 7, 24, s * 90, rgb(170, 122, 78), M.WoodPlanks).Name = "Ramp"
	end
end

------------------------------------------------------------------ COLINAS
function L.golf(k, b, rng)
	local w, d = b.w, b.d
	k:box(0, 0, 0, w, 0.2, d, rgb(86, 142, 66), M.Grass)
	for i = 1, 3 do
		local x, z = (i - 2) * w * 0.3, (if i % 2 == 0 then 1 else -1) * d * 0.24
		k:cyl(x, 0.1, z, 24, 0.24, rgb(118, 178, 84), M.Grass, DECO)
		k:cyl(x + 30, 0.1, z + 8, 9, 0.22, rgb(228, 208, 156), M.Sand, DECO)
		k:deco(x, 0.2, z, 0.25, 11, 0.25, WHITE, M.Metal)
		k:deco(x + 1.8, 8.6, z, 3.4, 2.2, 0.15, rgb(214, 48, 40), M.Fabric)
	end
	k:cyl(w * 0.12, 0.1, -d * 0.18, 26, 0.24, rgb(60, 118, 140), M.Glass, DECO).Reflectance = 0.3
	for _ = 1, 16 do
		Props.tree(k:at(CFrame.new(rng:range(-w / 2 + 8, w / 2 - 8), 0.1, rng:pick({ -1, 1 }) * rng:range(d * 0.36, d * 0.47))), rng, rng:pick({ "cypress", "round" }))
	end
end

------------------------------------------------------------------ PUERTO
function L.quay(k, b, rng)
	local w, d = b.w, b.d -- el frente (-Z) mira al mar
	k:box(0, -30, -d / 2 - 2, w, 30.5, 4, rgb(150, 146, 138), M.Concrete, { Name = "Quay" })
	for x = -w / 2 + 14, w / 2 - 10, 22 do
		k:cyl(x, 0.4, -d / 2 + 2, 0.9, 1.6, rgb(210, 160, 40), M.Metal)
		k:deco(x + 11, -5, -d / 2 - 4.4, 2, 4, 0.9, rgb(28, 28, 30), M.Rubber)
	end
	-- Grúa pórtico
	local tone = rng:pick({ rgb(214, 74, 48), rgb(40, 110, 170), rgb(226, 160, 44) })
	local g = k:at(CFrame.new(rng:range(-40, 40), 0.4, -d / 2 + 26))
	for _, sx in { -13, 13 } do
		for _, sz in { -15, 15 } do
			g:box(sx, 0, sz, 2.6, 58, 2.6, tone, M.Metal)
		end
		g:box(sx, 20, 0, 2, 2, 30, tone, M.Metal, { CanCollide = false })
		g:box(sx, 57, -22, 2.4, 3, 116, tone, M.Metal, { CanCollide = false })
		g:boxAt(CFrame.new(sx, 72, -28) * CFrame.Angles(-0.55, 0, 0), Vector3.new(1, 1, 66), tone, M.Metal, DECO)
	end
	g:box(0, 58, 0, 28, 3, 3, tone, M.Metal, { CanCollide = false })
	g:box(0, 60, 14, 24, 9, 12, rgb(226, 228, 230), M.Metal, { CanCollide = false })
	for _, sx in { -9, 9 } do
		g:box(sx, 60, -4, 2.4, 28, 2.4, tone, M.Metal, { CanCollide = false })
	end
	g:deco(0, 34, -44, 0.3, 24, 0.3, rgb(40, 42, 46), M.Metal)
	Props.container(g:at(CFrame.new(0, 0, -44)), 25, tone:Lerp(rgb(60, 120, 90), 0.6), 0)
	-- Barco amarrado
	local ship = k:at(CFrame.new(0, 0, -d / 2 - 36))
	local hull = rng:pick({ rgb(140, 40, 36), rgb(30, 60, 100), rgb(36, 80, 66) })
	if b.seed % 2 == 0 then
		ship:box(0, -10, 0, w * 0.62, 17, 40, hull, M.Metal)
		ship:deco(0, -10, 0, w * 0.62 + 0.4, 5, 40.4, rgb(120, 34, 32), M.Metal)
		ship:wedge(-w * 0.31 - 14, -10, 0, 40, 17, 28, 90, hull, M.Metal)
		ship:deco(0, 7, 0, w * 0.62, 1, 41, rgb(206, 208, 210), M.Metal)
		for x = -2, 1 do
			for y = 0, rng:int(0, 2) do
				for z = -1, 1 do
					Props.container(ship:at(CFrame.new(x * 26, 8, z * 11) * CFrame.Angles(0, math.pi / 2, 0)), y * 9, rng:pick({ rgb(196, 62, 48), rgb(42, 98, 150), rgb(228, 156, 46), rgb(62, 128, 92) }), 0)
				end
			end
		end
		ship:box(w * 0.24, 8, 0, 22, 32, 32, WHITE, M.Metal)
		band(ship, w * 0.24, 31, 0, 22.6, 5, 32.6)
		ship:cyl(w * 0.24 + 4, 40, 0, 4, 10, hull, M.Metal, DECO)
	else -- yate y barcas
		for i = -1, 1 do
			local y = ship:at(CFrame.new(i * 80, 0, 14) * CFrame.Angles(0, math.pi / 2, 0))
			y:box(0, -9, 0, 14, 8, 36, WHITE, M.SmoothPlastic)
			y:wedge(0, -9, -24, 14, 8, 12, 0, WHITE, M.SmoothPlastic)
			y:deco(0, -5, 0, 14.3, 1, 36, rng:pick({ rgb(34, 92, 176), rgb(214, 48, 40), rgb(46, 144, 96) }))
			y:box(0, -1, 5, 10, 5, 16, WHITE, M.SmoothPlastic)
			band(y, 0, 0.6, 5, 10.3, 2.4, 16.3)
			y:cyl(0, 4, 5, 0.3, 14, STEEL, M.Metal, DECO)
		end
	end
	if b.seed % 4 == 1 then -- faro
		local f = k:at(CFrame.new(w / 2 - 26, 0.4, d / 2 - 28))
		for i = 0, 6 do
			f:cyl(0, i * 9, 0, 8.5 - i * 0.7, 9, if i % 2 == 0 then WHITE else rgb(206, 50, 42), M.Concrete, { CanCollide = i < 2 })
		end
		f:cyl(0, 63, 0, 5.4, 1, rgb(50, 52, 56), M.Metal, DECO)
		local light = f:cyl(0, 64, 0, 3, 5, rgb(255, 238, 180), M.Neon, DECO)
		f:light(light, 60, 3, rgb(255, 236, 190), "NightLight")
		f:cyl(0, 69, 0, 4, 2.4, rgb(206, 50, 42), M.Metal, DECO)
	end
	for _, sx in { -0.25, 0.25 } do
		Props.streetLight(k:at(CFrame.new(sx * w, 0.4, d / 2 - 8)), 27, 12, true)
	end
end

------------------------------------------------------------------ BOSQUE
function L.campsite(k, b, rng)
	for i = 0, 4 do
		local a = i / 5 * math.pi * 2
		local t = k:at(CFrame.new(math.cos(a) * b.w * 0.34, -0.6, math.sin(a) * b.d * 0.34) * CFrame.Angles(0, -a + math.pi / 2, 0))
		local tone = rng:pick({ rgb(222, 120, 44), rgb(58, 128, 150), rgb(120, 158, 66), rgb(196, 62, 62) })
		t:gable(0, 14, 11, 8, tone, M.Fabric)
		t:deco(-7.05, 0, 0, 0.2, 5.4, 3, tone:Lerp(BLACK, 0.5), M.Fabric)
	end
	for i = 0, 7 do
		local a = i / 8 * math.pi * 2
		k:ball(math.cos(a) * 3, -0.3, math.sin(a) * 3, 0.9, rgb(120, 116, 110), M.Slate, DECO)
	end
	for i = 0, 2 do
		k:rod(CFrame.new(0, 0.4, 0) * CFrame.Angles(0, i * 1.05, 0.2), 0.5, 4.6, rgb(92, 60, 40), M.Wood, DECO)
		local log = k:at(CFrame.Angles(0, i * 2.1, 0))
		log:rod(CFrame.new(0, 0.4, 9), 1, 9, rgb(112, 78, 50), M.Wood)
	end
	local fire = k:ball(0, 1.4, 0, 1.1, rgb(255, 150, 50), M.Neon, DECO)
	k:light(fire, 40, 2, rgb(255, 160, 80), "NightLight")
	fire:AddTag("Smoke")
	k:sign(0, 1, b.d * 0.46, 22, 5, "CAMPING LAS ESTRELLAS", { back = rgb(74, 50, 34), color = rgb(255, 226, 150), yaw = 180 })
end

function L.lake(k, b, rng)
	local y = CityLayout.LAKE.waterY
	-- Embarcadero en la orilla sur, barcas y juncos
	local dock = k:at(CFrame.new(20, 0, b.d / 2 - 14))
	dock:box(0, -1.6, 0, 9, 1.2, 62, rgb(150, 108, 72), M.WoodPlanks)
	for z = -28, 20, 12 do
		for _, sx in { -4, 4 } do
			dock:cyl(sx, -16, z, 0.6, 15.6, rgb(110, 78, 52), M.Wood, DECO)
		end
	end
	for i = 0, 2 do
		local boat = k:at(CFrame.new(20 + (if i % 2 == 0 then -1 else 1) * 12, y - 0.8, b.d / 2 - 30 + i * 12) * CFrame.Angles(0, rng:range(-0.3, 0.3), 0))
		local tone = rng:pick({ rgb(196, 62, 48), rgb(42, 98, 150), rgb(62, 128, 92) })
		boat:box(0, 0, 0, 5, 2, 10, tone, M.WoodPlanks)
		boat:wedge(0, 0, -7, 5, 2, 4, 0, tone, M.WoodPlanks)
		boat:deco(0, 2, 0, 4, 0.1, 9, rgb(120, 84, 54), M.WoodPlanks)
	end
	for i = 1, 26 do
		local a = i / 26 * math.pi * 2 + rng:range(-0.08, 0.08)
		local x, z = math.cos(a) * b.w * 0.55, math.sin(a) * b.d * 0.56
		if rng:chance(0.5) then
			k:boxAt(CFrame.new(x, -1.4, z) * CFrame.Angles(rng:range(0, 3), rng:range(0, 3), 0), Vector3.new(rng:range(4, 9), rng:range(3, 6), rng:range(4, 8)), rgb(122, 118, 112), M.Rock)
		else
			Props.bush(k, x, -0.8, z, rng:range(1.8, 3), rgb(82, 130, 66))
		end
	end
end

------------------------------------------------------------------ CASAS Y GARAJES EN VENTA
local LOOKS: { [string]: { wall: Color3, mat: Enum.Material, roof: Color3, trim: Color3, flat: boolean? } } = {
	estudio = { wall = rgb(206, 126, 92), mat = M.Brick, roof = rgb(84, 86, 92), trim = WHITE, flat = true },
	adosado = { wall = rgb(236, 220, 188), mat = M.Plaster, roof = rgb(160, 86, 60), trim = WHITE },
	loft = { wall = rgb(132, 72, 58), mat = M.Brick, roof = rgb(70, 74, 80), trim = rgb(50, 52, 58), flat = true },
	playa = { wall = rgb(240, 248, 250), mat = M.WoodPlanks, roof = rgb(70, 150, 176), trim = WHITE },
	chalet = { wall = rgb(126, 86, 54), mat = M.WoodPlanks, roof = rgb(78, 82, 86), trim = rgb(226, 210, 180) },
	atico = { wall = rgb(44, 50, 66), mat = M.Concrete, roof = rgb(34, 38, 50), trim = rgb(170, 110, 255), flat = true },
	mansion = { wall = rgb(238, 228, 206), mat = M.Limestone, roof = rgb(120, 52, 46), trim = rgb(222, 184, 90) },
}
function L.estateHouse(k, b, rng)
	local id = b.estate :: string
	local info, style = Estate.houseById[id], LOOKS[id]
	local w, d = b.w, b.d
	local floors = info.floors
	local h = floors * 11 + 2
	k:box(0, 0, 0, w, h, d, style.wall, style.mat)
	k:deco(0, 0, 0, w + 0.8, 1.6, d + 0.8, rgb(142, 134, 124), M.Cobblestone)
	for f = 1, floors - 1 do
		k:deco(0, f * 11 + 1, 0, w + 0.5, 0.7, d + 0.5, style.trim, M.Concrete)
	end
	if style.flat then
		k:box(0, h, 0, w + 1.6, 1.6, d + 1.6, style.roof, M.Concrete)
		k:box(w * 0.2, h + 1.6, d * 0.1, w * 0.3, 6, d * 0.4, style.wall:Lerp(BLACK, 0.2), style.mat, { CanCollide = false })
	else
		k:gable(h, w + 4, d + 5, 10, style.roof, M.RoofShingles)
		k:box(w * 0.32, h + 2, d * 0.18, 3.4, 12, 3.4, rgb(150, 92, 70), M.Brick, { CanCollide = false })
	end
	local cols = math.max(2, math.floor(w / 13))
	for f = 0, floors - 1 do
		for c = 1, cols do
			local x = -w / 2 + w * (c - 0.5) / cols
			if f > 0 or math.abs(x) > 6 then
				window(k, x, 4 + f * 11, -d / 2, 5, 5.4, 0, style.trim, true)
			end
		end
		window(k, -w / 2, 4 + f * 11, 0, 5, 5.4, 90, style.trim, true)
		window(k, w / 2, 4 + f * 11, 0, 5, 5.4, -90, style.trim, true)
	end
	-- Entrada
	k:deco(0, 0.2, -d / 2 - 0.2, 5, 8.6, 0.5, rng:pick({ rgb(150, 44, 38), rgb(44, 82, 112), rgb(48, 92, 74) }), M.Wood)
	for _, sx in { -1, 1 } do
		k:deco(sx * 2.8, 0, -d / 2 - 0.3, 0.7, 9, 0.7, style.trim)
		k:cyl(sx * 5, 0, -d / 2 - 5, 0.45, 10, style.trim, M.Wood)
		Props.bush(k, sx * 8, 1, -d / 2 - 2, 1.4, rgb(84, 130, 62))
	end
	k:ball(1.8, 4.2, -d / 2 - 0.6, 0.25, rgb(222, 184, 90), M.Metal, DECO)
	k:box(0, 10, -d / 2 - 3, 13, 0.7, 7, style.roof, M.Metal, { CanCollide = false })
	lamp(k, 0, 9.4, -d / 2 - 3, 30)
	k:box(0, 0, -d / 2 - 3, 12, 0.35, 7, rgb(176, 168, 154), M.Concrete)
	k:sign(0, 10.8, -d / 2 - 6.4, math.min(w, 26), 2.8, info.name, { back = rgb(28, 32, 48), color = rgb(255, 214, 100), glow = true })
	if id == "mansion" then
		for _, sx in { -1, 1 } do
			k:box(sx * w * 0.42, 0, -2, 15, h + 9, d + 5, style.wall, style.mat)
			for i = 0, 2 do
				k:deco(sx * w * 0.42, h + 9 + i * 4, -2, 15 - i * 5, 4, 15 - i * 5, style.roof, M.RoofShingles)
			end
			for i = 1, 3 do
				k:cyl(sx * (5 + i * 6), 0, -d / 2 - 5, 0.8, 20, WHITE, M.Marble)
			end
		end
	elseif id == "atico" then
		for f = 1, floors do
			k:deco(0, f * 11, -d / 2 - 0.4, w + 1, 0.5, 0.5, rgb(170, 90, 255), M.Neon)
		end
	end
end

function L.estateGarage(k, b, _rng)
	local info = Estate.garageById[b.estate :: string]
	local w, d = b.w, b.d
	k:box(0, 0, 0, w, 15, d, rgb(74, 78, 88), M.Concrete)
	k:deco(0, 0, 0, w + 0.6, 3, d + 0.6, rgb(206, 60, 44), M.Concrete)
	k:box(0, 15, 0, w + 2, 1.2, d + 2, rgb(48, 50, 58), M.Metal)
	for _, sx in { -1, 1 } do
		local f = k:at(CFrame.new(sx * w * 0.25, 0, -d / 2 - 0.2))
		f:deco(0, 0, 0, w * 0.42, 11.6, 0.6, rgb(34, 36, 42), M.Metal)
		for i = 0, 6 do
			f:deco(0, 0.3 + i * 1.6, -0.3, w * 0.4, 1.4, 0.4, if i % 2 == 0 then rgb(196, 200, 206) else rgb(178, 184, 190), M.Metal)
		end
		lamp(k, sx * w * 0.25, 12.6, -d / 2 - 1.6, 34)
	end
	k:sign(0, 15.6, -d / 2 - 1.4, w * 0.92, 5, info.name:upper(), { back = rgb(24, 26, 36), color = rgb(255, 196, 60), glow = true })
	k:deco(0, 0.02, -d / 2 - 7, w, 0.1, 13, rgb(66, 67, 72), M.Asphalt)
	for i = 0, 5 do
		k:deco(-w / 2 + 3 + i * (w - 6) / 5, 0.12, -d / 2 - 7, 0.4, 0.05, 11, rgb(250, 206, 70))
	end
end

return L
