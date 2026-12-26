--!strict
-- Arquitectura por estilos. Cada función recibe un Kit con origen en el centro de la planta
-- y el frente en -Z. Variedad por semilla: proporciones, colores, coronaciones y rótulos.
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local Modules = ReplicatedStorage:WaitForChild("Modules")
local CityPlan = require(Modules.World.CityPlan)
local Rng = require(Modules.Util.Rng)
local Kit = require(Modules.Util.Kit)
local Props = require(script.Parent.Props)

type Building = CityPlan.Building
type K = Kit.Kit
type R = Rng.Rng

local Buildings: { [string]: (k: K, b: Building, rng: R) -> () } = {}
local M = Enum.Material
local rgb = Color3.fromRGB
local DECO = Kit.DECO

local GLASS = { rgb(74, 112, 138), rgb(58, 88, 116), rgb(92, 132, 140), rgb(48, 62, 84), rgb(110, 136, 150), rgb(70, 96, 88) }
local STONE = { rgb(206, 196, 178), rgb(182, 174, 164), rgb(224, 216, 200), rgb(160, 150, 140) }
local BRICK = { rgb(148, 78, 60), rgb(168, 100, 72), rgb(122, 66, 56), rgb(186, 132, 98) }
local METAL = { rgb(196, 202, 208), rgb(92, 98, 108), rgb(214, 196, 150), rgb(62, 66, 74) }
local BRIGHT = { rgb(228, 70, 58), rgb(250, 172, 48), rgb(52, 152, 180), rgb(82, 168, 110), rgb(236, 110, 148), rgb(114, 96, 190) }

local function glassProps(reflect: number): { [string]: any }
	return { Reflectance = reflect }
end

-- Ventanas encendidas de noche repartidas por las cuatro fachadas.
local function nightWindows(k: K, rng: R, w: number, d: number, y0: number, y1: number, count: number, floorH: number)
	for _ = 1, count do
		local floor = math.floor(rng:range(0, (y1 - y0) / floorH))
		local y = y0 + floor * floorH + floorH * 0.28
		if y + floorH * 0.5 < y1 then
			local face = rng:int(1, 4)
			local len = rng:pick({ 4, 6, 10, 14 })
			local span = (if face <= 2 then w else d) / 2 - len / 2 - 3
			if span > 0 then
				local at = rng:range(-span, span)
				local p
				if face == 1 then
					p = k:deco(at, y, -d / 2 - 0.12, len, floorH * 0.5, 0.2, rgb(255, 214, 140), M.Glass)
				elseif face == 2 then
					p = k:deco(at, y, d / 2 + 0.12, len, floorH * 0.5, 0.2, rgb(255, 214, 140), M.Glass)
				elseif face == 3 then
					p = k:deco(-w / 2 - 0.12, y, at, 0.2, floorH * 0.5, len, rgb(255, 214, 140), M.Glass)
				else
					p = k:deco(w / 2 + 0.12, y, at, 0.2, floorH * 0.5, len, rgb(255, 214, 140), M.Glass)
				end
				p:AddTag("NightWindow")
			end
		end
	end
end

local function rooftop(k: K, rng: R, w: number, d: number, y: number)
	k:box(0, y, -d / 2 + 0.6, w, 2.4, 1.2, rgb(150, 150, 152), M.Concrete, { CanCollide = false })
	k:box(0, y, d / 2 - 0.6, w, 2.4, 1.2, rgb(150, 150, 152), M.Concrete, { CanCollide = false })
	k:box(-w / 2 + 0.6, y, 0, 1.2, 2.4, d - 2.4, rgb(150, 150, 152), M.Concrete, { CanCollide = false })
	k:box(w / 2 - 0.6, y, 0, 1.2, 2.4, d - 2.4, rgb(150, 150, 152), M.Concrete, { CanCollide = false })
	for _ = 1, rng:int(2, 4) do
		k:deco(rng:range(-w / 3, w / 3), y, rng:range(-d / 3, d / 3), rng:range(5, 10), rng:range(3, 6), rng:range(5, 9), rng:pick(METAL), M.Metal)
	end
end

local function beacon(k: K, y: number, h: number)
	k:cyl(0, y, 0, 0.6, h, rgb(196, 200, 206), M.Metal, DECO)
	local top = k:ball(0, y + h, 0, 1.2, rgb(255, 60, 50), M.Neon, DECO)
	top:AddTag("Beacon")
end

local function lobby(k: K, rng: R, w: number, d: number, h: number)
	local stone = rng:pick(STONE)
	k:box(0, 0, 0, w + 2, h, d + 2, stone, M.Marble)
	k:deco(0, 1.2, -d / 2 - 1.1, w - 4, h - 4, 0.4, rgb(255, 226, 176), M.Glass):AddTag("NightWindow")
	k:deco(0, h - 2.2, -d / 2 - 1.8, w + 3, 1, 2, rng:pick(METAL), M.Metal)
	for _, sx in { -1, 1 } do
		k:deco(sx * (w / 2 + 1.1), 1.2, 0, 0.4, h - 4, d - 8, rgb(150, 190, 206), M.Glass)
		k:deco(sx * w * 0.36, 0, -d / 2 - 1.5, 1.6, h - 2, 1.2, stone, M.Marble)
	end
end

------------------------------------------------------------------ RASCACIELOS
function Buildings.glassTower(k, b, rng)
	local w, d, h = b.w, b.d, b.h
	local glass, frame = rng:pick(GLASS), rng:pick(METAL)
	lobby(k, rng, w, d, 16)
	k:box(0, 16, 0, w - 4, h - 16, d - 4, glass, M.Glass, glassProps(0.22))
	local floorH = 12
	for y = 16, h - 6, floorH do
		k:deco(0, y, 0, w - 3.2, 1.1, d - 3.2, frame, M.Metal)
	end
	local n = rng:int(3, 5)
	for i = 0, n do
		local x = -(w - 4) / 2 + (w - 4) * i / n
		k:deco(x, 16, -(d - 4) / 2 - 0.4, 0.9, h - 14, 1.2, frame, M.Metal)
		k:deco(x, 16, (d - 4) / 2 + 0.4, 0.9, h - 14, 1.2, frame, M.Metal)
	end
	nightWindows(k, rng, w - 4, d - 4, 18, h - 4, 22, floorH)
	rooftop(k, rng, w - 4, d - 4, h)
	beacon(k, h, rng:range(18, 44))
end

function Buildings.decoTower(k, b, rng)
	local w, d, h = b.w, b.d, b.h
	local stone, dark = rng:pick(STONE), rng:pick({ rgb(70, 66, 62), rgb(52, 70, 78), rgb(84, 60, 44) })
	lobby(k, rng, w, d, 18)
	local y = 18
	local tiers = { { 1, 0.5 }, { 0.78, 0.28 }, { 0.54, 0.22 } }
	for _, t in tiers do
		local tw, td, th = w * t[1], d * t[1], (h - 18) * t[2]
		k:box(0, y, 0, tw - 2, th, td - 2, dark, M.Glass, glassProps(0.08))
		local piers = math.max(3, math.round(tw / 13))
		for i = 0, piers do
			local x = -tw / 2 + tw * i / piers
			k:deco(x, y, -td / 2, 3, th + 3, 2.2, stone, M.Limestone)
			k:deco(x, y, td / 2, 3, th + 3, 2.2, stone, M.Limestone)
		end
		for _, sx in { -1, 1 } do
			k:deco(sx * tw / 2, y, -td / 4, 2.2, th + 2, 5, stone, M.Limestone)
			k:deco(sx * tw / 2, y, td / 4, 2.2, th + 2, 5, stone, M.Limestone)
		end
		for fy = y + 13, y + th - 6, 26 do
			k:deco(0, fy, 0, tw - 1, 2, td - 1, stone, M.Limestone)
		end
		nightWindows(k, rng, tw - 2, td - 2, y, y + th, 8, 13)
		k:box(0, y + th, 0, tw + 1.5, 2, td + 1.5, stone, M.Limestone)
		y += th
	end
	k:cyl(0, y, 0, w * 0.13, 12, stone, M.Limestone)
	k:cyl(0, y + 12, 0, w * 0.08, 14, rgb(212, 176, 96), M.Metal)
	beacon(k, y + 26, 30)
end

function Buildings.brickTower(k, b, rng)
	local w, d, h = b.w, b.d, math.min(b.h, 190)
	local brick, trim = rng:pick(BRICK), rng:pick(STONE)
	lobby(k, rng, w, d, 14)
	k:box(0, 14, 0, w, h - 14, d, brick, M.Brick)
	local cols = math.max(3, math.round(w / 15))
	for i = 1, cols do
		local x = -w / 2 + w * (i - 0.5) / cols
		k:deco(x, 18, -d / 2 - 0.1, 6, h - 26, 0.4, rgb(66, 82, 96), M.Glass)
		k:deco(x, 18, d / 2 + 0.1, 6, h - 26, 0.4, rgb(66, 82, 96), M.Glass)
	end
	for _, sx in { -1, 1 } do
		for _, sz in { -0.25, 0.25 } do
			k:deco(sx * (w / 2 + 0.1), 18, sz * d, 0.4, h - 26, 6, rgb(66, 82, 96), M.Glass)
		end
	end
	for y = 26, h - 10, 12 do
		k:deco(0, y, 0, w + 0.9, 2.6, d + 0.9, brick, M.Brick)
	end
	k:box(0, h - 6, 0, w + 3, 3, d + 3, trim, M.Limestone)
	k:deco(0, 22, 0, w + 2, 1.4, d + 2, trim, M.Limestone)
	nightWindows(k, rng, w, d, 18, h - 8, 18, 12)
	rooftop(k, rng, w, d, h - 3)
	-- Depósito de agua
	local tx, tz = w * 0.22, d * 0.18
	for _, o in { { -2.4, -2.4 }, { 2.4, -2.4 }, { -2.4, 2.4 }, { 2.4, 2.4 } } do
		k:deco(tx + o[1], h - 3, tz + o[2], 0.6, 9, 0.6, rgb(70, 60, 52), M.Metal)
	end
	k:cyl(tx, h + 6, tz, 4.6, 10, rgb(132, 88, 58), M.WoodPlanks, DECO)
	k:cyl(tx, h + 16, tz, 3, 2.6, rgb(84, 84, 88), M.Metal, DECO)
end

function Buildings.cylinderTower(k, b, rng)
	local r, h = math.min(b.w, b.d) / 2 - 1, b.h * 0.9
	local glass, frame = rng:pick(GLASS), rng:pick(METAL)
	lobby(k, rng, b.w, b.d, 14)
	k:cyl(0, 14, 0, r, h - 14, glass, M.Glass, glassProps(0.24))
	for y = 14, h, 12 do
		k:cyl(0, y, 0, r + 1, 1.2, frame, M.Metal, DECO)
	end
	for i = 1, 8 do
		local a = i / 8 * math.pi * 2
		k:deco(math.cos(a) * (r + 0.4), 14, math.sin(a) * (r + 0.4), 1.1, h - 12, 1.1, frame, M.Metal)
	end
	for _ = 1, 16 do
		local a, floor = rng:range(0, math.pi * 2), math.floor(rng:range(0, (h - 20) / 12))
		local p = k:boxAt(CFrame.Angles(0, a, 0) * CFrame.new(0, 21 + floor * 12, -r - 0.05), Vector3.new(rng:range(4, 9), 6, 0.8), rgb(255, 214, 140), M.Glass, DECO)
		p:AddTag("NightWindow")
	end
	k:cyl(0, h, 0, r * 0.7, 9, frame, M.Metal)
	k:cyl(0, h + 9, 0, r + 4, 2, rgb(232, 236, 240), M.SmoothPlastic) -- corona-mirador
	beacon(k, h + 11, 36)
end

function Buildings.stackTower(k, b, rng)
	local w, d = b.w, b.d
	local glass, accent = rng:pick(GLASS), rng:pick(BRIGHT)
	lobby(k, rng, w, d, 14)
	local y, i = 14, 0
	while y < b.h - 20 do
		i += 1
		local bh = rng:range(34, 58)
		local ox, oz = rng:range(-6, 6), rng:range(-3, 3)
		local bw, bd = w - 13, d - 8
		k:box(ox, y, oz, bw, bh, bd, if i % 2 == 0 then rgb(226, 230, 234) else glass, if i % 2 == 0 then M.Concrete else M.Glass, if i % 2 == 0 then nil else glassProps(0.2))
		for fy = y + 5, y + bh - 6, 12 do
			k:deco(ox, fy, oz, bw + 0.6, if i % 2 == 0 then 6 else 1, bd + 0.6, if i % 2 == 0 then rgb(58, 74, 92) else rgb(226, 230, 234), if i % 2 == 0 then M.Glass else M.Metal)
		end
		nightWindows(k:at(CFrame.new(ox, 0, oz)), rng, bw + 0.6, bd + 0.6, y, y + bh, 6, 12)
		y += bh
		k:box(0, y, 0, w - 18, 3, d - 14, accent, M.Neon, { CanCollide = false }):AddTag("NightAccent")
		y += 3
	end
	rooftop(k, rng, w - 14, d - 10, y)
end

function Buildings.slabTower(k, b, rng)
	local w, d, h = b.w, b.d * 0.8, b.h * 0.8
	local base, accent = rng:pick({ rgb(232, 228, 220), rgb(202, 206, 210), rgb(224, 206, 186) }), rng:pick(BRIGHT)
	lobby(k, rng, w, d, 14)
	k:box(0, 14, 0, w, h - 14, d - 4, base, M.Concrete)
	k:deco(0, 14, -d / 2 + 1.9, w - 6, h - 18, 0.4, rgb(66, 88, 106), M.Glass)
	k:deco(0, 14, d / 2 - 1.9, w - 6, h - 18, 0.4, rgb(66, 88, 106), M.Glass)
	for y = 14, h - 8, 12 do
		k:deco(0, y, -d / 2, w, 1, 5, base, M.Concrete)
		k:deco(0, y + 1, -d / 2 - 2.3, w, 2.8, 0.3, if rng:chance(0.3) then accent else rgb(170, 204, 214), M.Glass)
		k:deco(0, y, d / 2 - 1.2, w + 0.4, 1, 2, base, M.Concrete)
	end
	for _, sx in { -1, -0.33, 0.33, 1 } do
		k:deco(sx * (w / 2 - 0.4), 14, -d / 2, 0.8, h - 14, 5, base, M.Concrete)
	end
	k:deco(w / 2 + 0.2, 14, 0, 0.8, h - 10, 10, accent, M.SmoothPlastic)
	nightWindows(k, rng, w, d - 3.6, 18, h - 4, 16, 12)
	rooftop(k, rng, w, d - 4, h)
end

------------------------------------------------------------------ MEDIA ALTURA
local OFFICE_NAMES = { "NOVA", "ORBITA", "LUMEN", "VERTEX", "ALBA SEGUROS", "BANCO NORTE", "KUBIK", "MERIDIANO", "AURORA", "DELTA 9" }
function Buildings.office(k, b, rng)
	local w, d, h = b.w, b.d, b.h
	local wall, accent = rng:pick({ rgb(236, 234, 228), rgb(72, 78, 88), rgb(196, 160, 124), rgb(156, 168, 174) }), rng:pick(BRIGHT)
	local mat = rng:pick({ M.Concrete, M.Brick, M.Limestone })
	k:box(0, 0, 0, w, h, d, wall, mat)
	k:deco(0, 1.4, -d / 2 - 0.15, w - 6, 9.4, 0.4, rgb(255, 226, 176), M.Glass):AddTag("NightWindow")
	local vertical = rng:chance(0.4)
	if vertical then
		local n = math.round(w / 9)
		for i = 1, n do
			k:deco(-w / 2 + w * (i - 0.5) / n, 15, 0, 4.6, h - 21, d + 0.5, rgb(60, 82, 102), M.Glass)
		end
	else
		for y = 15, h - 8, 11 do
			k:deco(0, y, 0, w + 0.5, 6, d + 0.5, rgb(60, 82, 102), M.Glass)
		end
	end
	k:deco(0, 12, 0, w + 2, 1.6, d + 2, accent, M.Metal)
	nightWindows(k, rng, w + 0.4, d + 0.4, 15, h - 4, 10, 11)
	k:sign(0, h - 6, -d / 2 - 0.5, math.min(w * 0.6, 40), 5, rng:pick(OFFICE_NAMES), { color = accent, back = wall, glow = true })
	rooftop(k, rng, w, d, h)
end

local SHOP_NAMES = {
	"CAFÉ LUNA", "LIBRERÍA NILO", "MODA SOL", "ELECTRO MAX", "PANADERÍA TRIGO", "FLORES IRIS", "ZAPATERÍA PASO", "ÓPTICA VISTA",
	"DISCOS VINILO", "JUGUETES TOP", "BARBER CLUB", "HELADOS POLO", "GIMNASIO FORJA", "TÉ & CO", "BICIS RUEDA", "ARCADE 88", "FARMACIA", "MASCOTAS PIPO", "COMICS ZAP", "RELOJES TIC",
}
function Buildings.shops(k, b, rng)
	local w, d, h = b.w, b.d, b.h
	local n = math.max(2, math.round(w / 30))
	local uw = w / n
	for i = 1, n do
		local x = -w / 2 + uw * (i - 0.5)
		local uh = h * rng:range(0.75, 1.1)
		local wall = rng:pick({ rgb(232, 214, 186), rgb(176, 92, 74), rgb(94, 122, 138), rgb(238, 236, 230), rgb(214, 168, 104), rgb(120, 146, 116), rgb(206, 140, 140) })
		k:box(x, 0, 0, uw, uh, d, wall, rng:pick({ M.Brick, M.Plaster, M.Concrete }))
		k:deco(x, 1.6, -d / 2 - 0.12, uw - 5, 7.4, 0.4, rgb(255, 230, 186), M.Glass):AddTag("NightWindow")
		k:deco(x, 0, -d / 2 - 0.25, uw - 4, 1.6, 0.6, rgb(52, 54, 60), M.Marble)
		k:deco(x, 1.6, -d / 2 - 0.3, 0.5, 7.4, 0.5, rgb(52, 54, 60), M.Metal)
		local accent = rng:pick(BRIGHT)
		-- El recibidor de reparto ocupa el centro: rótulos por encima y toldos a los lados
		k:sign(x, 13, -d / 2 - 0.5, uw - 6, 3.4, rng:pick(SHOP_NAMES), { color = rgb(255, 255, 255), back = accent, glow = true })
		if rng:chance(0.75) then
			local stripes = 6
			for s = 1, stripes do
				local sx = x - (uw - 5) / 2 + (uw - 5) * (s - 0.5) / stripes
				if math.abs(sx) > 9 or not b.address then
					k:wedge(sx, 9.4, -d / 2 - 2.6, (uw - 5) / stripes, 2.2, 5, 0, if s % 2 == 0 then rgb(250, 248, 242) else accent, M.Fabric, DECO)
				end
			end
		end
		local cols = math.max(2, math.round(uw / 9))
		for y = 19, uh - 7, 11 do
			for c = 1, cols do
				local wx = x - uw / 2 + uw * (c - 0.5) / cols
				local pane = k:deco(wx, y, -d / 2 - 0.1, 4.4, 6, 0.4, rgb(88, 112, 128), M.Glass)
				if rng:chance(0.35) then
					pane:AddTag("NightWindow")
				end
				k:deco(wx, y - 0.6, -d / 2 - 0.4, 5.2, 0.6, 1.2, rgb(244, 240, 232), M.SmoothPlastic)
			end
			k:deco(x, y, d / 2 + 0.1, uw - 6, 6, 0.3, rgb(88, 112, 128), M.Glass)
		end
		k:box(x, uh, 0, uw + 0.8, 1.6, d + 1, rng:pick(STONE), M.Limestone, { CanCollide = false })
		if rng:chance(0.6) then
			k:deco(x + rng:range(-6, 6), uh + 1.6, rng:range(-8, 14), 6, 3.6, 6, rng:pick(METAL), M.Metal)
		end
	end
end

function Buildings.mall(k, b, rng)
	local w, d, h = b.w, b.d, b.h
	k:box(0, 0, 0, w, h * 0.72, d, rgb(236, 234, 230), M.Concrete)
	k:box(0, h * 0.72, 6, w * 0.86, h * 0.28, d * 0.8, rgb(214, 218, 222), M.Metal)
	for i = -3, 3 do
		if i ~= 0 then
			local x = i * w / 7.4
			k:deco(x, 0, -d / 2 - 0.4, w / 9, h * 0.6, 0.8, rng:pick({ rgb(84, 118, 142), rgb(110, 146, 156) }), M.Glass)
			local brand = rng:pick(BRIGHT)
			k:sign(x, h * 0.6 + 1, -d / 2 - 0.7, w / 9, 5, rng:pick(SHOP_NAMES), { back = brand, glow = true })
			k:box(x, 0, d / 2 + 0.6, w / 12, 12, 1, rgb(88, 92, 98), M.Metal)
		end
	end
	-- Atrio de vidrio
	k:cyl(0, 14, -d / 2 + 4, 26, h - 4, rgb(120, 170, 190), M.Glass, { Reflectance = 0.2, Transparency = 0.15, CanCollide = false })
	for y = 18, h + 4, 9 do
		k:cyl(0, y, -d / 2 + 4, 26.6, 0.9, rgb(240, 242, 244), M.Metal, DECO)
	end
	k:cyl(0, h + 10, -d / 2 + 4, 29, 2.4, rgb(250, 86, 96), M.SmoothPlastic, DECO)
	k:sign(0, h + 14, -d / 2 + 2, 64, 13, "GALERÍAS RUSH", { color = rgb(255, 255, 255), back = rgb(236, 56, 84), glow = true, depth = 2 })
	for _, x in { -w * 0.36, w * 0.36 } do
		k:sign(x, h * 0.72 + 2, -d / 2 + 14, 36, 10, if x < 0 then "CINES" else "FOOD HALL", { color = rgb(255, 224, 120), back = rgb(34, 36, 48), glow = true, depth = 1.4 })
	end
	for i = -4, 4 do
		if math.abs(i) > 1 then
			Props.tree(k:at(CFrame.new(i * w / 9.4, 0, -d / 2 - 9)), rng, "round")
		end
	end
	rooftop(k, rng, w * 0.86, d * 0.78, h)
end

-- Supermercado con interior accesible: pasillos, cajas y neveras.
function Buildings.supermarket(k, b, rng)
	local w, d, h = b.w, b.d, b.h
	local red = rgb(222, 58, 48)
	local wall = rgb(238, 236, 230)
	k:box(0, -0.1, 0, w, 0.6, d, rgb(222, 224, 226), M.CeramicTiles)
	k:box(0, 0, d / 2 - 0.5, w, h, 1, wall, M.Concrete)
	k:box(-w / 2 + 0.5, 0, 0, 1, h, d - 2, wall, M.Concrete)
	k:box(w / 2 - 0.5, 0, 0, 1, h, d - 2, wall, M.Concrete)
	k:box(0, h, 0, w + 2, 1.4, d + 2, rgb(94, 98, 104), M.Metal)
	-- Fachada: la entrada del local queda a la izquierda; el recibidor de reparto, en el centro
	local z = -d / 2 + 0.5
	k:box(0, 12, z, w, h - 12, 1, red, M.SmoothPlastic)
	k:box(0, 0, z, 18, 12, 1, wall, M.Concrete)
	local gx = -w * 0.28
	k:box((gx + 7 - 9) / 2, 0, z, -9 - (gx + 7), 12, 0.6, rgb(170, 208, 220), M.Glass, { Transparency = 0.45 })
	k:box((-w / 2 + gx - 7) / 2, 0, z, (gx - 7) + w / 2, 12, 0.6, rgb(170, 208, 220), M.Glass, { Transparency = 0.45 })
	k:box((w / 2 + 9) / 2, 0, z, w / 2 - 9, 12, 0.6, rgb(170, 208, 220), M.Glass, { Transparency = 0.45 })
	k:deco(gx, 11, z - 1.6, 16, 0.8, 4, red, M.Metal)
	k:sign(0, h - 10, z - 0.8, w * 0.66, 8.4, "SÚPER TOMATE", { color = rgb(255, 255, 255), back = red, glow = true })
	-- Interior
	for i = -2, 3 do
		local x = i * w / 7
		for _, y in { 1, 4, 7 } do
			k:deco(x, y, 8, 4, 0.4, d * 0.5, rgb(236, 238, 240), M.Metal)
			for s = -3, 3 do
				k:deco(x, y + 0.4, 8 + s * d * 0.068, 3.4, rng:range(1.2, 2.2), d * 0.055, rng:pick(BRIGHT))
			end
		end
		k:box(x, 0.4, 8, 0.6, 9, d * 0.5, rgb(210, 212, 216), M.Metal)
	end
	for i = 0, 3 do
		local x = 14 + i * 9
		if x < w / 2 - 5 then
			k:box(x, 0.4, -d / 2 + 16, 3, 3.2, 8, rgb(70, 74, 82), M.Metal)
			k:deco(x, 3.6, -d / 2 + 13, 2, 1.8, 1.4, rgb(30, 32, 38))
			k:sign(x, 9, -d / 2 + 16, 2.4, 2, tostring(i + 1), { back = red, glow = true })
		end
	end
	for i = -2, 2 do
		local fridge = k:deco(i * w / 6, 0.4, d / 2 - 3, w / 7, 8.6, 3, rgb(206, 232, 240), M.Glass)
		k:light(fridge, 14, 0.7, rgb(214, 238, 255), "InteriorLight")
		local strip = k:deco(i * w / 6, h - 1.2, 0, 1, 0.3, d * 0.7, rgb(255, 250, 238), M.Neon)
		k:light(strip, 34, 0.9, rgb(255, 246, 230), "InteriorLight")
	end
	for i = 0, 4 do
		k:deco(-w / 2 + 6 + i * 2.4, 0.4, -d / 2 - 3, 1.8, 3, 3.4, rgb(176, 182, 190), M.DiamondPlate)
	end
	rooftop(k, rng, w, d, h + 1.4)
end

local HOTELS = { "HOTEL BRISA", "GRAN COSTA", "HOTEL CORAL", "MARINA PALACE", "SOL Y SAL", "HOTEL ANCLA", "OCEANIA", "LAS PALMERAS" }
local function balconies(k: K, b: Building, rng: R, base: Color3, accent: Color3, d: number)
	local w, h = b.w, b.h
	k:box(0, 0, 0, w, h, d, base, M.Plaster)
	k:deco(0, 1.2, -d / 2 - 0.1, w - 6, 9.6, 0.4, rgb(255, 228, 180), M.Glass):AddTag("NightWindow")
	k:deco(0, 14, -d / 2 - 0.1, w - 4, h - 20, 0.4, rgb(84, 118, 140), M.Glass)
	k:deco(0, 14, d / 2 + 0.1, w - 4, h - 20, 0.4, rgb(84, 118, 140), M.Glass)
	for y = 13, h - 9, 11 do
		k:deco(0, y, -d / 2 - 2.4, w, 0.9, 5, base, M.Concrete)
		k:deco(0, y + 0.9, -d / 2 - 4.8, w - 0.6, 2.6, 0.25, accent, M.Glass)
		k:deco(0, y, d / 2 + 0.8, w, 0.9, 1.8, base, M.Concrete)
	end
	local n = math.max(3, math.round(w / 15))
	for i = 0, n do
		k:deco(-w / 2 + w * i / n, 11, -d / 2 - 2.4, 0.7, h - 13, 5, base, M.Concrete)
	end
	nightWindows(k, rng, w, d + 0.4, 14, h - 6, 12, 11)
	rooftop(k, rng, w, d, h)
end

function Buildings.hotel(k, b, rng)
	local base = rng:pick({ rgb(250, 248, 242), rgb(250, 224, 196), rgb(214, 236, 240), rgb(252, 212, 206) })
	local accent = rng:pick({ rgb(70, 190, 206), rgb(255, 146, 92), rgb(240, 98, 130), rgb(250, 196, 76) })
	balconies(k, b, rng, base, accent, b.d)
	k:sign(0, b.h + 3, -b.d / 2 + 2, math.min(b.w * 0.86, 64), 9, rng:pick(HOTELS), { color = rgb(255, 255, 255), back = accent, glow = true, depth = 1.4 })
	k:box(0, 11, -b.d / 2 - 7, b.w * 0.5, 1, 15, accent, M.SmoothPlastic, { CanCollide = false })
	for _, sx in { -1, 1 } do
		Props.tree(k:at(CFrame.new(sx * (b.w / 2 - 6), 0, -b.d / 2 - 9)), rng, "palm")
	end
end

function Buildings.apartments(k, b, rng)
	local base = rng:pick({ rgb(238, 232, 222), rgb(226, 178, 142), rgb(178, 196, 204), rgb(240, 214, 156), rgb(196, 120, 100) })
	balconies(k, b, rng, base, rng:pick({ rgb(120, 150, 164), rgb(240, 240, 240), rgb(92, 140, 120) }), b.d)
	k:deco(-b.w / 2 - 0.3, 0, 0, 0.8, b.h + 5, 9, base:Lerp(rgb(0, 0, 0), 0.25), M.Brick)
end

local RESTAURANTS = { "CHIRINGUITO PEPE", "LA GAMBA LOCA", "SUNSET GRILL", "EL PESCAÍTO", "TIKI BAR", "ARROCES MAR", "COCO LOUNGE" }
-- Pabellón abierto con terraza: se puede entrar.
function Buildings.restaurant(k, b, rng)
	local w, d, h = b.w, b.d, b.h
	local accent = rng:pick(BRIGHT)
	k:box(0, -0.1, 0, w, 0.7, d, rgb(176, 128, 84), M.WoodPlanks)
	k:box(0, 0.6, d / 2 - 0.5, w, h - 3, 1, rgb(248, 242, 230), M.Plaster)
	for _, sx in { -1, 1 } do
		k:box(sx * (w / 2 - 0.5), 0.6, d / 4, 1, h - 3, d / 2, rgb(248, 242, 230), M.Plaster)
		k:cyl(sx * (w / 2 - 1.4), 0.6, -d / 2 + 1.4, 0.6, h - 3, rgb(126, 84, 52), M.Wood)
		k:cyl(sx * w * 0.2, 0.6, -d / 2 + 1.4, 0.6, h - 3, rgb(126, 84, 52), M.Wood)
	end
	k:gable(h - 2.4, w + 5, d + 6, 6, rng:pick({ rgb(206, 164, 92), rgb(170, 84, 62), rgb(94, 120, 128) }), M.WoodPlanks)
	k:sign(0, h - 5.6, -d / 2 - 0.4, w * 0.6, 3.4, rng:pick(RESTAURANTS), { back = accent, glow = true })
	k:box(0, 0.6, d / 2 - 8, w * 0.6, 3.6, 2.4, rgb(112, 74, 46), M.WoodPlanks)
	k:box(0, 4.2, d / 2 - 8, w * 0.62, 0.4, 3.2, rgb(232, 226, 214), M.Marble)
	for i = -3, 3 do
		k:deco(i * w * 0.075, 6, d / 2 - 1.6, 1, rng:range(1.6, 2.8), 1, rng:pick(BRIGHT), M.Glass)
	end
	for _, x in { -0.3, 0, 0.3 } do
		local lamp = k:ball(x * w, h - 4.4, -2, 0.7, rgb(255, 220, 160), M.Neon, DECO)
		k:light(lamp, 22, 1.1, rgb(255, 208, 140), "InteriorLight")
		Props.cafeTable(k:at(CFrame.new(x * w, 0.6, -d / 4)), rng, false)
		if not b.address or x ~= 0 then
			Props.cafeTable(k:at(CFrame.new(x * w, 0, -d / 2 - 6)), rng, true)
		end
	end
end

------------------------------------------------------------------ INDUSTRIA
function Buildings.warehouse(k, b, rng)
	local w, d, h = b.w, b.d, b.h
	local c = rng:pick({ rgb(142, 152, 160), rgb(96, 122, 140), rgb(170, 92, 66), rgb(186, 176, 152), rgb(104, 130, 104) })
	k:box(0, 0, 0, w, h, d, c, M.CorrodedMetal)
	k:deco(0, 0, 0, w + 0.6, 4, d + 0.6, rgb(120, 118, 114), M.Concrete)
	k:gable(h, w + 3, d + 3, 7, c:Lerp(rgb(0, 0, 0), 0.25), M.Metal)
	local n = math.floor(w / 26)
	for i = 1, n do
		local x = -w / 2 + w * (i - 0.5) / n
		if math.abs(x) > 14 or not b.address then
			local door = k:deco(x, 0, -d / 2 - 0.4, 14, 14, 0.7, rng:pick({ rgb(214, 216, 220), rgb(236, 178, 58), rgb(84, 90, 100) }), M.DiamondPlate)
			door.Name = "Dock"
			for _, sx in { -7.6, 7.6 } do
				k:deco(x + sx, 0, -d / 2 - 1.6, 0.9, 4.4, 1.6, rgb(250, 200, 50), M.SmoothPlastic)
			end
			local lamp = k:deco(x, 15.6, -d / 2 - 1, 2, 0.6, 1.4, rgb(255, 236, 200), M.Neon)
			k:light(lamp, 24, 1, rgb(255, 224, 176), "NightLight")
		end
	end
	for x = -w / 2 + 10, w / 2 - 10, 20 do
		k:deco(x, h - 7, 0, 8, 3.4, d + 0.7, rgb(150, 186, 200), M.Glass)
	end
	k:sign(-w * 0.3, h - 9, -d / 2 - 0.7, w * 0.26, 6, rng:pick({ "LOGÍSTICA 24H", "ALMACENES RUIZ", "TRANS-CARGO", "FRÍO NORTE", "PALETS VEGA" }), { back = rgb(28, 34, 46), color = rgb(255, 206, 70) })
end

function Buildings.factory(k, b, rng)
	local w, d, h = b.w, b.d, b.h * 0.7
	local brick = rng:pick(BRICK)
	k:box(0, 0, 0, w, h, d, brick, M.Brick)
	local teeth = math.floor(w / 24)
	for i = 1, teeth do
		local x = -w / 2 + w * (i - 0.5) / teeth
		k:wedge(x, h, 0, d, 9, w / teeth, 90, rgb(108, 114, 122), M.Metal)
	end
	for i = 1, math.floor(w / 15) do
		local x = -w / 2 + w * (i - 0.5) / math.floor(w / 15)
		k:deco(x, 9, 0, 6.4, h - 14, d + 0.5, rgb(112, 142, 152), M.Glass)
		k:deco(x, h - 6, 0, 8, 1.4, d + 1, rgb(206, 196, 178), M.Limestone)
	end
	for i, x in { -0.34, 0.34 } do
		local ch = 62 + i * 14
		k:cyl(x * w, 0, d / 2 + 7, 4.4, ch, rgb(172, 96, 74), M.Brick)
		k:cyl(x * w, ch - 12, d / 2 + 7, 4.8, 4, rgb(238, 236, 232), M.Concrete, DECO)
		local mouth = k:cyl(x * w, ch, d / 2 + 7, 3.8, 1, rgb(40, 38, 38), M.Slate, DECO)
		mouth:AddTag("Smoke")
	end
	for y = 0, 1 do
		k:rod(CFrame.new(0, h * 0.45 + y * 5, d / 2 + 3), 1.4, w * 0.8, rng:pick(METAL), M.Metal, DECO)
	end
	k:sign(0, h - 5, -d / 2 - 0.6, w * 0.4, 6, rng:pick({ "FUNDICIÓN SUR", "ACEROS VOLTA", "MOTORES TITÁN", "FÁBRICA 57" }), { back = rgb(36, 38, 44), color = rgb(255, 176, 60), glow = true })
end

function Buildings.tanks(k, b, rng)
	local r = math.min(b.w, b.d) * 0.2
	for _, o in { { -1, -1 }, { 1, -1 }, { -1, 1 }, { 1, 1 } } do
		local x, z, h = o[1] * b.w * 0.24, o[2] * b.d * 0.24, rng:range(24, 42)
		local c = rng:pick({ rgb(236, 238, 240), rgb(206, 212, 216), rgb(230, 200, 150) })
		k:cyl(x, 0, z, r, h, c, M.Metal)
		k:cyl(x, h, z, r * 0.94, 1.6, c:Lerp(rgb(0, 0, 0), 0.2), M.Metal, DECO)
		k:cyl(x, h * 0.6, z, r + 0.3, 2.4, rng:pick(BRIGHT), M.SmoothPlastic, DECO)
		k:cyl(x, 0, z, r + 1, 1.4, rgb(140, 138, 134), M.Concrete, DECO)
		k:deco(x, 0, z - r - 0.6, 2, h + 2, 0.4, rgb(250, 200, 50), M.DiamondPlate)
	end
	k:rod(CFrame.new(0, 7, 0), 1.2, b.w * 0.5, rgb(214, 90, 60), M.Metal, DECO)
	k:rod(CFrame.new(0, 10, 0) * CFrame.Angles(0, math.pi / 2, 0), 1.2, b.d * 0.5, rgb(84, 130, 160), M.Metal, DECO)
end

------------------------------------------------------------------ VIVIENDA
local ROOFS = { rgb(150, 72, 54), rgb(84, 88, 98), rgb(120, 86, 62), rgb(66, 92, 104), rgb(176, 108, 70) }
local WALLS = { rgb(244, 234, 216), rgb(214, 226, 234), rgb(236, 206, 180), rgb(204, 220, 196), rgb(250, 246, 240), rgb(230, 184, 160), rgb(188, 202, 214) }

local function windowAt(k: K, x: number, y: number, z: number, w: number, h: number, yaw: number, trim: Color3, lit: boolean)
	local s = k:at(CFrame.new(x, y, z) * CFrame.Angles(0, math.rad(yaw), 0))
	s:deco(0, -0.3, 0, w + 0.9, h + 0.7, 0.35, trim)
	local pane = s:deco(0, 0, -0.1, w, h, 0.35, rgb(120, 156, 176), M.Glass)
	s:deco(0, 0, -0.2, 0.25, h, 0.3, trim)
	if lit then
		pane:AddTag("NightWindow")
	end
end

function Buildings.house(k, b, rng)
	local w, d = b.w, b.d
	local wall, roof, trim = rng:pick(WALLS), rng:pick(ROOFS), rgb(252, 250, 246)
	local mat = rng:pick({ M.Plaster, M.WoodPlanks, M.Brick })
	local two = rng:chance(0.6)
	local floors = if two then 21 else 12
	local variant = rng:int(1, 3)
	k:box(0, 0, 0, w, floors, d, wall, mat)
	k:deco(0, 0, 0, w + 0.6, 1.4, d + 0.6, rgb(150, 140, 130), M.Cobblestone)
	if variant == 1 then
		k:gable(floors, w + 4, d + 5, 9, roof, M.Slate)
	elseif variant == 2 then
		-- Cumbrera perpendicular a la calle con ala lateral
		local r = k:at(CFrame.Angles(0, math.pi / 2, 0))
		r:gable(floors, d + 5, w + 4, 11, roof, M.Slate)
	else
		k:box(0, floors, 0, w + 2, 1.6, d + 2, roof, M.Concrete)
		k:box(w * 0.18, floors + 1.6, 2, w * 0.4, 8, d * 0.6, wall:Lerp(rgb(60, 60, 70), 0.3), mat)
		k:box(w * 0.18, floors + 9.6, 2, w * 0.4 + 2, 1, d * 0.6 + 2, roof, M.Concrete)
	end
	for _, sx in { -1, 1 } do
		local wx = sx * (w / 2 - 5)
		if math.abs(wx) > 9.5 then
			windowAt(k, wx, 3.4, -d / 2, 5, 5, 0, trim, rng:chance(0.6))
		end
		windowAt(k, sx * w / 2, 3.6, 2, 5, 4.6, if sx > 0 then -90 else 90, trim, rng:chance(0.5))
		if two then
			windowAt(k, sx * w * 0.27, 13.6, -d / 2, 5, 4.6, 0, trim, rng:chance(0.6))
			windowAt(k, sx * w * 0.27, 13.6, d / 2, 5, 4.6, 180, trim, false)
		end
	end
	if rng:chance(0.6) then
		k:box(w * 0.3, floors + 1, d * 0.2, 3, 12, 3, rgb(150, 84, 66), M.Brick, { CanCollide = false })
	end
	-- Garaje y rampa de coche
	local gs = if rng:chance(0.5) then 1 else -1
	local gx = gs * (w / 2 + 6)
	if w < 40 then
		k:box(gx, 0, 3, 12, 10, d * 0.7, wall, mat)
		k:box(gx, 10, 3, 13, 1, d * 0.7 + 1.4, roof, M.Slate)
		k:deco(gx, 0.3, 3 - d * 0.35 - 0.1, 9, 8, 0.4, rgb(236, 236, 234), M.Metal)
		k:deco(gx, 0.02, -d / 2 - 11, 10, 0.12, 22, rgb(176, 172, 166), M.Concrete)
	end
	-- Jardín: sendero, valla, buzón y vegetación
	k:deco(0, 0.02, -d / 2 - 20, 5, 0.14, 17, rgb(198, 190, 176), M.Cobblestone)
	local fence = rng:pick({ rgb(250, 248, 244), rgb(150, 108, 72), rgb(92, 128, 84) })
	for _, sx in { -1, 1 } do
		k:box(sx * (w / 2 - 1), 0, -d / 2 - 26, w / 2 - 8, 2.6, 0.6, fence, if fence.G > 0.45 and fence.R < 0.5 then M.Grass else M.Wood, { CastShadow = false })
	end
	k:deco(3.8, 0, -d / 2 - 28, 0.4, 3.2, 0.4, rgb(90, 70, 54), M.Wood)
	k:deco(3.8, 3.2, -d / 2 - 28, 1.2, 1.2, 1.8, rng:pick(BRIGHT), M.Metal)
	Props.tree(k:at(CFrame.new(-gs * (w / 2 - 4), 0, -d / 2 - 17)), rng, rng:pick({ "round", "round", "cypress", "blossom" }))
	if rng:chance(0.6) then
		Props.tree(k:at(CFrame.new(rng:range(-12, 12), 0, d / 2 + 9)), rng, "round")
	end
	for i = 1, 3 do
		k:ball(-gs * (w / 2 - 5 - i * 3), 0.8, -d / 2 - 1.6, 1.3, rng:pick({ rgb(226, 88, 110), rgb(250, 190, 70), rgb(88, 142, 72), rgb(190, 120, 210) }), M.Grass, DECO)
	end
end

function Buildings.villa(k, b, rng)
	local w, d = b.w, b.d
	local white, accent = rgb(250, 249, 246), rng:pick({ rgb(168, 118, 78), rgb(70, 74, 82), rgb(64, 160, 176) })
	k:box(0, 0, 0, w * 0.9, 11, d * 0.8, white, M.Plaster)
	k:box(w * 0.12, 11, 2, w * 0.6, 10, d * 0.7, white, M.Plaster)
	k:box(w * 0.12, 21, 0, w * 0.68, 1.2, d * 0.86, accent, M.WoodPlanks, { CanCollide = false })
	k:box(0, 11, -d * 0.1, w * 0.96, 0.9, d * 0.9, accent, M.WoodPlanks, { CanCollide = false })
	for _, sx in { -1, 1 } do
		local p = k:deco(sx * w * 0.32, 1, -d * 0.4 - 0.1, w * 0.2, 8.6, 0.4, rgb(120, 174, 192), M.Glass)
		if rng:chance(0.6) then
			p:AddTag("NightWindow")
		end
	end
	local up = k:deco(w * 0.12, 13, 2 - d * 0.35 - 0.1, w * 0.5, 6.4, 0.4, rgb(120, 174, 192), M.Glass)
	up:AddTag("NightWindow")
	k:deco(w * 0.12, 12, -d * 0.42, w * 0.6, 2.4, 0.2, rgb(190, 226, 232), M.Glass)
	-- Piscina trasera
	k:box(0, -0.1, d / 2 + 13, 26, 0.8, 15, rgb(238, 232, 218), M.CeramicTiles)
	local pool = k:deco(0, 0.35, d / 2 + 13, 22, 0.5, 11, rgb(60, 196, 220), M.Glass)
	pool.Transparency = 0.15
	Props.tree(k:at(CFrame.new(-w * 0.42, 0, -d / 2 - 8)), rng, "palm")
	if rng:chance(0.6) then
		Props.tree(k:at(CFrame.new(w * 0.42, 0, -d / 2 - 10)), rng, "palm")
	end
end

function Buildings.chalet(k, b, rng)
	local w, d = b.w, b.d
	local log = rng:pick({ rgb(128, 84, 52), rgb(104, 70, 46), rgb(150, 104, 66) })
	k:box(0, -14, 0, w + 2, 15, d + 2, rgb(128, 122, 116), M.Cobblestone)
	k:box(0, 1, 0, w, 11, d, log, M.WoodPlanks)
	for y = 2, 10, 2.6 do
		k:deco(0, y, 0, w + 0.7, 0.7, d + 0.7, log:Lerp(rgb(0, 0, 0), 0.2), M.Wood)
	end
	k:gable(12, w + 7, d + 9, 17, rng:pick({ rgb(86, 62, 48), rgb(70, 78, 84) }), M.WoodPlanks)
	k:box(w * 0.3, 14, d * 0.12, 4, 18, 4, rgb(136, 130, 124), M.Cobblestone, { CanCollide = false }):AddTag("Smoke")
	for _, sx in { -1, 1 } do
		windowAt(k, sx * (w / 2 - 5.4), 4, -d / 2 - 0.3, 5, 5, 0, rgb(238, 228, 208), true)
	end
	Props.tree(k:at(CFrame.new(-w / 2 - 6, 0, -d / 2 - 2)), rng, "pine")
	Props.tree(k:at(CFrame.new(w / 2 + 7, 0, 4)), rng, "pine")
end

return Buildings
