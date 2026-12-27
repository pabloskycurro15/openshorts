--!strict
-- Arquitectura por estilos. Cada función recibe un Kit con origen en el centro de la planta
-- y el frente en -Z. Variedad por semilla: proporciones, colores, coronaciones y rótulos.
-- Las fachadas llevan mallas detalladas (Mesh/Facade); las piezas lisas son lo que se ve sin ellas.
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
local BLACK, WHITE = rgb(0, 0, 0), rgb(255, 255, 255)

local GLASS = { rgb(60, 88, 106), rgb(50, 74, 94), rgb(76, 104, 112), rgb(42, 54, 70), rgb(84, 104, 116), rgb(58, 78, 74) }
local PANE = { rgb(54, 68, 78), rgb(46, 58, 68), rgb(64, 80, 88), rgb(40, 48, 56) }
local STONE = { rgb(198, 188, 170), rgb(174, 166, 156), rgb(214, 206, 190), rgb(154, 146, 136) }
local BRICK = { rgb(138, 74, 58), rgb(156, 94, 70), rgb(112, 62, 54), rgb(172, 126, 98), rgb(126, 84, 70) }
local METAL = { rgb(186, 192, 198), rgb(92, 98, 106), rgb(150, 132, 104), rgb(58, 62, 70) }
local FRAME = { rgb(236, 234, 228), rgb(48, 50, 54), rgb(74, 62, 52), rgb(40, 58, 52), rgb(222, 218, 208) }
local BRIGHT = { rgb(196, 58, 48), rgb(222, 150, 48), rgb(44, 122, 146), rgb(62, 128, 88), rgb(190, 88, 116), rgb(92, 80, 150) }
local CURTAIN = { rgb(226, 220, 206), rgb(206, 196, 178), rgb(232, 230, 224), rgb(180, 168, 156) }

local function glassProps(reflect: number): { [string]: any }
	return { Reflectance = reflect }
end

------------------------------------------------------------------ fachadas
type Look = { frame: Color3, glass: Color3, trim: Color3, shade: Color3, extra: Color3?, trimMat: Enum.Material?, frameMat: Enum.Material? }
local function look(rng: R, trim: Color3, more: { [string]: any }?): Look
	local l: any = { frame = rng:pick(FRAME), glass = rng:pick(PANE), trim = trim, shade = rng:pick(CURTAIN), trimMat = M.Limestone, frameMat = M.SmoothPlastic }
	for key, v in more or {} do
		l[key] = v
	end
	return l
end
-- Ranuras de malla de cada estilo y hueco de cristal dentro del módulo de 10 × 11
local STYLES: { [string]: { slots: { string }, hole: { number } } } = {
	sash = { slots = { "frame", "glass", "trim", "shade" }, hole = { -2, 2.8, 2, 8.7 } },
	french = { slots = { "frame", "glass", "trim", "shade", "shutter", "rail" }, hole = { -1.5, 1.35, 1.5, 8.85 } },
	punched = { slots = { "frame", "glass", "trim", "shade" }, hole = { -3, 2.8, 3, 8.6 } },
	ribbon = { slots = { "frame", "trim", "shade" }, hole = { -4.85, 3.2, 4.85, 8.8 } },
	curtain = { slots = { "frame", "trim", "shade" }, hole = { -4.8, 2.65, 4.8, 10.8 } },
	deco = { slots = { "frame", "glass", "trim", "shade", "metal" }, hole = { -3.2, 3.1, -0.8, 10.2 } },
	steel = { slots = { "frame", "glass", "trim" }, hole = { -3.3, 1.8, 3.3, 9.5 } },
	balcony = { slots = { "frame", "glass", "trim", "shade", "rail", "panel", "pot", "plant" }, hole = { -3.8, 0.9, 3.8, 8.7 } },
	iron = { slots = { "frame", "glass", "trim", "shade", "rail", "pot", "plant" }, hole = { -3.8, 0.9, 3.8, 8.7 } },
}

local CHUNK = 8 -- plantas por malla

-- Marco de cada cara: f delante, b detrás, l y r laterales. Devuelve su origen (pie del muro) y su largo.
local function side(face: string, w: number, d: number): (CFrame, number)
	if face == "f" then
		return CFrame.new(0, 0, -d / 2), w
	elseif face == "b" then
		return CFrame.new(0, 0, d / 2) * CFrame.Angles(0, math.pi, 0), w
	elseif face == "l" then
		return CFrame.new(-w / 2, 0, 0) * CFrame.Angles(0, math.pi / 2, 0), d
	end
	return CFrame.new(w / 2, 0, 0) * CFrame.Angles(0, -math.pi / 2, 0), d
end

local function group(k: K, name: string): (K, Model)
	local _, model = Kit.model(name, k.cf, k.parent)
	return Kit.new(k.cf, model), model
end

-- Ventana que se enciende de noche; de día es un cristal más
local function litPane(k: K, cf: CFrame, w: number, h: number, glass: Color3): Part
	local p = k:boxAt(cf, Vector3.new(w, h, 0.06), glass, M.Glass, { CanCollide = false, CanQuery = false, CastShadow = false, Reflectance = 0.25 })
	p:SetAttribute("MeshKeep", true)
	p:AddTag("NightWindow")
	return p
end

-- Cubre las caras `faces` de un volumen w × d entre y0 e y1 con ventanas del estilo pedido.
local function facade(k: K, rng: R, style: string, w: number, d: number, y0: number, y1: number, l: Look, lit: number, faces: string, cell: number?)
	local f, model = group(k, "Facade")
	local info = STYLES[style]
	local rows = math.max(1, math.round((y1 - y0) / 11.6))
	local fh = (y1 - y0) / rows
	local sy0 = fh / 11
	local terrace = style == "balcony" or style == "iron"
	local hole = info.hole
	local list = string.split(faces, "")
	local columns: { [string]: number } = {}
	for _, face in list do
		local cf, len = side(face, w, d)
		local cols = math.max(1, math.round(len / (cell or 10.5)))
		columns[face] = cols
		local sx, sy = len / (cols * 10), fh / 11
		for r0 = 0, rows - 1, CHUNK do
			local n = math.min(CHUNK, rows - r0)
			local slots: Kit.Slots = {}
			for _, slot in info.slots do
				local color, material, o = l.frame, l.frameMat or M.SmoothPlastic, {} :: { [string]: any }
				if slot == "glass" then
					color, material, o = l.glass, M.Glass, { reflect = 0.25 }
				elseif slot == "trim" then
					color, material, o = l.trim, l.trimMat or M.Limestone, { shadow = terrace or style == "deco" }
				elseif slot == "shade" then
					color, material = l.shade, M.Fabric
				elseif slot == "shutter" or slot == "metal" then
					color, material = l.extra or l.frame, if slot == "metal" then M.Metal else M.Wood
				elseif slot == "rail" then
					color, material = if style == "balcony" then rgb(196, 200, 204) else rgb(34, 36, 40), M.Metal
				elseif slot == "panel" then
					color, material, o = l.extra or l.glass, M.Glass, { alpha = 0.45 }
				elseif slot == "pot" then
					color, material = rgb(168, 96, 68), M.Concrete
				elseif slot == "plant" then
					color, material, o = rgb(70, 116, 52), M.Grass, { thin = true }
				end
				slots[slot] = { color, material, o }
			end
			f:meshSet(`facade_{style}_{cols}_{n}`, cf * CFrame.new(0, y0 + r0 * fh, 0), slots, Vector3.new(sx, sy, 1))
		end
	end
	-- Lo que se ve sin mallas: una banda de cristal por planta
	if style ~= "curtain" then
		local ring = faces == "fblr"
		for r = 0, rows - 1 do
			local y, h = y0 + r * fh + hole[2] * sy0, (hole[4] - hole[2]) * sy0
			if ring then
				local strip = f:box(0, y, 0, w + 0.08, h, d + 0.08, l.glass, M.Glass, { CanCollide = false, CanQuery = false, CastShadow = false, Reflectance = 0.25 })
				strip:SetAttribute("MeshKeep", if style == "ribbon" then true else nil)
			else
				for _, face in list do
					local cf, len = side(face, w, d)
					local strip = f:boxAt(cf * CFrame.new(0, y + h / 2, -0.01), Vector3.new(len - 1.4, h, 0.08), l.glass, M.Glass, { CanCollide = false, CanQuery = false, CastShadow = false, Reflectance = 0.25 })
					strip:SetAttribute("MeshKeep", if style == "ribbon" then true else nil)
					if terrace then
						f:boxAt(cf * CFrame.new(0, y0 + r * fh, -2.4), Vector3.new(len, 0.9, 5), l.trim, M.Concrete, DECO)
						f:boxAt(cf * CFrame.new(0, y0 + r * fh + 2.2, -4.8), Vector3.new(len - 0.6, 2.8, 0.2), l.extra or l.frame, M.Glass, DECO)
					end
				end
			end
		end
	end
	-- Luces de la noche, cada una en un hueco distinto
	local used: { [string]: boolean } = {}
	for _ = 1, lit do
		local face = rng:pick(list)
		local cf, len = side(face, w, d)
		local cols = columns[face]
		local c, r = rng:int(0, cols - 1), rng:int(0, rows - 1)
		local id = `{face}{c}_{r}`
		if not used[id] then
			used[id] = true
			local sx, sy = len / (cols * 10), fh / 11
			local x = -len / 2 + (c * 10 + 5 + (hole[1] + hole[3]) / 2) * sx
			litPane(f, cf * CFrame.new(x, y0 + r * fh + (hole[2] + hole[4]) / 2 * sy, -0.06), (hole[3] - hole[1]) * sx, (hole[4] - hole[2]) * sy, l.glass)
		end
	end
	Kit.detailed(model)
end

-- Tramos de una planta baja libres del recibidor de reparto, que ocupa el centro
local function clearOf(b: Building?, x0: number, x1: number): { { number } }
	if not (b and b.address) or x1 < -8.6 or x0 > 8.6 then
		return { { x0, x1 } }
	end
	local out = {}
	if x0 < -13 then
		table.insert(out, { x0, -8.6 })
	end
	if x1 > 13 then
		table.insert(out, { 8.6, x1 })
	end
	return out
end

type Front = { trim: Color3, panel: Color3, frame: Color3, trimMat: Enum.Material? }
-- Planta baja comercial entre x0 y x1, con el muro en z y altura h. `kind`: shop o lobby
local function storefront(k: K, rng: R, x0: number, x1: number, z: number, h: number, kind: string, c: Front, turn: CFrame?)
	local f, model = group(k:at((turn or CFrame.identity) * CFrame.new((x0 + x1) / 2, 0, z)), "Storefront")
	local len = x1 - x0
	local n = math.max(1, math.round(len / 13))
	local glass = litPane(f, CFrame.new(0, h * 0.5, -0.06), len - 0.6, h * 0.8, rgb(78, 88, 92))
	glass.Name = "ShopWindow"
	local door = if kind == "shop" then rng:int(1, n) else 0
	for i = 1, n do
		local set = if i == door then "front_door" else `front_{kind}`
		local cf = CFrame.new(-len / 2 + len * (i - 0.5) / n, 0, 0)
		f:meshSet(set, cf, {
			frame = { c.frame, M.Metal }, trim = { c.trim, c.trimMat or M.Limestone },
			panel = if kind == "shop" then { c.panel, M.Wood } else nil, metal = if i == door then { rgb(206, 178, 110), M.Metal } else nil,
		} :: Kit.Slots, Vector3.new(len / n / 12, h / 11, 1))
		-- Sin mallas: pilastra lisa
		if i < n then
			f:deco(-len / 2 + len * i / n, 0, -0.2, 0.8, h, 0.4, c.trim, c.trimMat or M.Limestone)
		end
	end
	Kit.detailed(model)
end

local function awning(k: K, x: number, y: number, z: number, w: number, a: Color3)
	local f, model = group(k:at(CFrame.new(x, y, z)), "Awning")
	f:wedge(0, 0.1, -2.4, w, 2.2, 4.6, 0, a, M.Fabric, DECO)
	f:meshSet("awning_striped", CFrame.new(), {
		a = { a, M.Fabric, { shadow = true } }, b = { rgb(240, 234, 222), M.Fabric, { shadow = true } }, arm = { rgb(60, 62, 66), M.Metal },
	}, Vector3.new(w / 10, 1, 1))
	Kit.detailed(model)
end

-- Cornisa de piedra: tres molduras escalonadas
local function cornice(k: K, y: number, w: number, d: number, color: Color3, size: number, material: Enum.Material?)
	local m = material or M.Limestone
	k:deco(0, y, 0, w + size * 0.7, size * 0.5, d + size * 0.7, color, m)
	k:deco(0, y + size * 0.5, 0, w + size * 1.6, size * 0.45, d + size * 1.6, color, m)
	k:box(0, y + size * 0.95, 0, w + size * 2.2, size * 0.3, d + size * 2.2, color, m, { CanCollide = false })
end

-- Maquinaria de azotea
local function roofUnit(k: K, rng: R, x: number, y: number, z: number, big: number)
	local f, model = group(k:at(CFrame.new(x, y, z) * CFrame.Angles(0, rng:int(0, 1) * math.pi / 2, 0)), "RoofUnit")
	local tone = rng:pick({ rgb(196, 198, 198), rgb(172, 176, 178), rgb(206, 204, 196) })
	local roll = rng:next()
	if roll < 0.6 then
		local s = Vector3.new(big, big, big)
		Kit.wear(f:deco(0, 0, 0, 7.6 * big, 4.2 * big, 5.6 * big, tone, M.Metal), "roof_hvac/body", f.cf, s)
		f:mesh("roof_hvac/dark", CFrame.new(), rgb(52, 54, 58), M.Metal, { MeshScale = s })
	elseif roll < 0.85 then
		Kit.wear(f:cyl(0, 0, 0, 1, 2.6, tone, M.Metal, DECO), "roof_vent/body", f.cf, Vector3.one * 1.5)
	else
		Kit.wear(f:deco(0, 1.6, 0, 3, 2.4, 0.4, rgb(222, 222, 218), M.Metal), "roof_dish/body", f.cf, Vector3.one * 1.4)
		f:mesh("roof_dish/dark", CFrame.new(), rgb(70, 74, 80), M.Metal, { MeshScale = Vector3.one * 1.4 })
	end
	Kit.detailed(model)
end

local function rooftop(k: K, rng: R, w: number, d: number, y: number, wall: Color3?, mat: Enum.Material?)
	local c, m = wall or rgb(164, 160, 154), mat or M.Concrete
	k:deco(0, y, 0, w - 1, 0.12, d - 1, rgb(104, 102, 100), M.Pebble)
	for _, s in { -1, 1 } do
		k:box(0, y, s * (d / 2 - 0.6), w, 2.6, 1.2, c, m, { CanCollide = false })
		k:box(s * (w / 2 - 0.6), y, 0, 1.2, 2.6, d - 2.4, c, m, { CanCollide = false })
		k:deco(0, y + 2.6, s * (d / 2 - 0.6), w + 0.5, 0.3, 1.8, rgb(196, 192, 184), M.Concrete)
		k:deco(s * (w / 2 - 0.6), y + 2.6, 0, 1.8, 0.3, d + 0.5, rgb(196, 192, 184), M.Concrete)
	end
	for _ = 1, rng:int(2, 4) do
		roofUnit(k, rng, rng:range(-w / 3, w / 3), y, rng:range(-d / 3, d / 3), rng:range(0.9, 1.5))
	end
end

local function beacon(k: K, y: number, h: number)
	k:cyl(0, y, 0, 1.1, h * 0.35, rgb(176, 180, 186), M.Metal, DECO)
	k:cyl(0, y + h * 0.35, 0, 0.6, h * 0.35, rgb(186, 190, 196), M.Metal, DECO)
	k:cyl(0, y + h * 0.7, 0, 0.3, h * 0.3, rgb(196, 200, 206), M.Metal, DECO)
	local top = k:ball(0, y + h, 0, 0.8, rgb(255, 60, 50), M.Neon, DECO)
	top:AddTag("Beacon")
end

local function lobby(k: K, b: Building, rng: R, w: number, d: number, h: number)
	local stone = rng:pick(STONE)
	local frame = rng:pick(METAL)
	k:box(0, 0, 0, w + 2, h, d + 2, stone, M.Marble)
	k:deco(0, 0, 0, w + 2.5, 1.1, d + 2.5, stone:Lerp(BLACK, 0.45), M.Granite)
	local c: Front = { trim = frame, panel = frame, frame = frame, trimMat = M.Metal }
	for _, s in clearOf(b, -w / 2 + 3, w / 2 - 3) do
		storefront(k, rng, s[1], s[2], -d / 2 - 1, h - 3.4, "lobby", c)
	end
	for i, sx in { -1, 1 } do
		local cf, len = side(if i == 1 then "l" else "r", w + 2, d + 2)
		storefront(k, rng, -len / 2 + 5, len / 2 - 5, 0, h - 3.4, "lobby", c, cf)
		k:deco(sx * w * 0.47, 0, -d / 2 - 1.5, 1.8, h - 2, 1.6, stone, M.Marble)
	end
	k:deco(0, h - 2.4, -d / 2 - 2.6, w * 0.62, 0.7, 4.4, frame, M.Metal)
	k:deco(0, h - 2.6, -d / 2 - 2.6, w * 0.6, 0.2, 4.2, rgb(214, 208, 196), M.SmoothPlastic)
	k:deco(0, h - 0.7, 0, w + 3.2, 0.9, d + 3.2, stone, M.Limestone)
end

------------------------------------------------------------------ RASCACIELOS
function Buildings.glassTower(k, b, rng)
	local w, d, h = b.w, b.d, b.h
	local glass, frame = rng:pick(GLASS), rng:pick(METAL)
	lobby(k, b, rng, w, d, 16)
	k:box(0, 16, 0, w - 4, h - 16, d - 4, glass, M.Glass, glassProps(0.32))
	for y = 28, h - 6, 24 do
		k:deco(0, y, 0, w - 3.7, 0.7, d - 3.7, frame, M.Metal)
	end
	facade(k, rng, "curtain", w - 4, d - 4, 16, h, look(rng, glass:Lerp(BLACK, 0.45), { frame = frame, frameMat = M.Metal, glass = glass, shade = glass:Lerp(WHITE, 0.28), trimMat = M.SmoothPlastic }), 24, "fblr")
	-- Remate: lamas verticales alrededor de la maquinaria
	k:box(0, h, 0, w * 0.6, 7, d * 0.6, frame:Lerp(BLACK, 0.3), M.Metal, { CanCollide = false })
	rooftop(k, rng, w - 4, d - 4, h, frame, M.Metal)
	beacon(k, h + 7, rng:range(18, 44))
end

function Buildings.decoTower(k, b, rng)
	local w, d, h = b.w, b.d, b.h
	local stone, dark = rng:pick(STONE), rng:pick({ rgb(66, 62, 58), rgb(50, 64, 70), rgb(78, 58, 44) })
	lobby(k, b, rng, w, d, 18)
	local y = 18
	local l = look(rng, stone, { extra = rgb(112, 88, 56):Lerp(dark, 0.35), frame = dark })
	local tiers = { { 1, 0.5 }, { 0.78, 0.28 }, { 0.54, 0.22 } }
	for _, t in tiers do
		local tw, td, th = w * t[1], d * t[1], (h - 18) * t[2]
		k:box(0, y, 0, tw - 2, th, td - 2, stone:Lerp(BLACK, 0.08), M.Limestone)
		facade(k, rng, "deco", tw - 2, td - 2, y, y + th, l, 9, "fblr", 12)
		for _, sx in { -1, 1 } do
			for _, sz in { -1, 1 } do
				k:deco(sx * (tw / 2 - 1), y, sz * (td / 2 - 1), 3.4, th + 4, 3.4, stone, M.Limestone)
			end
		end
		cornice(k, y + th - 1.2, tw - 2, td - 2, stone, 1.6)
		y += th
	end
	k:cyl(0, y, 0, w * 0.15, 5, stone, M.Limestone)
	k:cyl(0, y + 5, 0, w * 0.13, 8, stone, M.Limestone)
	k:cyl(0, y + 13, 0, w * 0.1, 7, rgb(186, 154, 88), M.Metal)
	k:cyl(0, y + 20, 0, w * 0.06, 7, rgb(196, 164, 96), M.Metal)
	beacon(k, y + 27, 30)
end

function Buildings.brickTower(k, b, rng)
	local w, d, h = b.w, b.d, math.min(b.h, 190)
	local brick, trim = rng:pick(BRICK), rng:pick(STONE)
	lobby(k, b, rng, w, d, 14)
	k:box(0, 14, 0, w, h - 14, d, brick, M.Brick)
	facade(k, rng, if rng:chance(0.7) then "sash" else "steel", w, d, 14, h - 6, look(rng, trim), 26, "fblr")
	for y = 38, h - 20, 47 do
		k:deco(0, y - 0.4, 0, w + 0.9, 0.9, d + 0.9, trim, M.Limestone)
	end
	cornice(k, h - 6, w, d, trim, 2.2)
	rooftop(k, rng, w, d, h - 3.2, brick, M.Brick)
	-- Depósito de agua
	local t, model = group(k:at(CFrame.new(w * 0.22, h - 3, d * 0.18)), "WaterTank")
	for _, o in { { -2.4, -2.4 }, { 2.4, -2.4 }, { -2.4, 2.4 }, { 2.4, 2.4 } } do
		t:deco(o[1], 0, o[2], 0.6, 9, 0.6, rgb(70, 60, 52), M.Metal)
	end
	Kit.wear(t:cyl(0, 9, 0, 4.6, 10, rgb(116, 80, 54), M.WoodPlanks, DECO), "roof_tank/wood", t.cf)
	Kit.wear(t:cyl(0, 19, 0, 3, 2.6, rgb(78, 76, 76), M.Metal, DECO), "roof_tank/metal", t.cf)
	Kit.detailed(model)
end

function Buildings.cylinderTower(k, b, rng)
	local r, h = math.min(b.w, b.d) / 2 - 1, b.h * 0.9
	local glass, frame = rng:pick(GLASS), rng:pick(METAL)
	lobby(k, b, rng, b.w, b.d, 14)
	k:cyl(0, 14, 0, r, h - 14, glass, M.Glass, glassProps(0.32))
	local f, model = group(k, "Facade")
	local rows = math.floor((h - 14) / 12)
	for y = 14, h, 24 do
		f:cyl(0, y, 0, r + 0.6, 1.2, frame, M.Metal, DECO)
	end
	local fh, s = (h - 14) / rows, r / 30
	for r0 = 0, rows - 1, 10 do
		local n = math.min(10, rows - r0)
		local props = { MeshScale = Vector3.new(s, fh / 12, s), MeshShadow = false }
		f:mesh(`drum_{n}/frame`, CFrame.new(0, 14 + r0 * fh, 0), frame, M.Metal, props)
		f:mesh(`drum_{n}/trim`, CFrame.new(0, 14 + r0 * fh, 0), glass:Lerp(BLACK, 0.4), M.SmoothPlastic, props)
	end
	Kit.detailed(model)
	for _ = 1, 18 do
		local a, floor = rng:int(0, 23) / 24 * math.pi * 2 + math.pi / 24, rng:int(0, rows - 1)
		local p = k:boxAt(CFrame.Angles(0, a, 0) * CFrame.new(0, 14 + (floor + 0.61) * fh, -r + 0.02), Vector3.new(r * 0.25, fh * 0.74, 0.5), glass, M.Glass, { CanCollide = false, CanQuery = false, CastShadow = false, Reflectance = 0.32 })
		p:AddTag("NightWindow")
	end
	k:cyl(0, h, 0, r * 0.7, 9, frame, M.Metal)
	k:cyl(0, h + 9, 0, r + 4, 0.8, rgb(206, 210, 214), M.Metal) -- corona-mirador
	k:cyl(0, h + 9.8, 0, r + 3.4, 2.4, glass, M.Glass, { Reflectance = 0.3, CanCollide = false })
	k:cyl(0, h + 12.2, 0, r + 4, 0.5, rgb(206, 210, 214), M.Metal, DECO)
	beacon(k, h + 12, 36)
end

function Buildings.stackTower(k, b, rng)
	local w, d = b.w, b.d
	local glass, accent = rng:pick(GLASS), rng:pick(BRIGHT)
	lobby(k, b, rng, w, d, 14)
	local y, i = 14, 0
	local wall = rng:pick({ rgb(214, 212, 206), rgb(186, 180, 172), rgb(120, 118, 116) })
	while y < b.h - 20 do
		i += 1
		local bh = rng:range(34, 58)
		local ox, oz = rng:range(-6, 6), rng:range(-3, 3)
		local bw, bd = w - 13, d - 8
		local s = k:at(CFrame.new(ox, 0, oz))
		if i % 2 == 0 then
			s:box(0, y, 0, bw, bh, bd, wall, M.Concrete)
			facade(s, rng, "punched", bw, bd, y, y + bh, look(rng, wall:Lerp(WHITE, 0.3), { frame = rgb(48, 50, 54), trimMat = M.Concrete }), 9, "fblr")
		else
			s:box(0, y, 0, bw, bh, bd, glass, M.Glass, glassProps(0.3))
			facade(s, rng, "curtain", bw, bd, y, y + bh, look(rng, glass:Lerp(BLACK, 0.45), { frame = rgb(206, 210, 214), frameMat = M.Metal, glass = glass, shade = glass:Lerp(WHITE, 0.28), trimMat = M.SmoothPlastic }), 9, "fblr")
		end
		y += bh
		k:box(0, y, 0, w - 18, 3, d - 14, accent, M.Neon, { CanCollide = false }):AddTag("NightAccent")
		y += 3
	end
	rooftop(k, rng, w - 14, d - 10, y)
end

function Buildings.slabTower(k, b, rng)
	local w, d, h = b.w, b.d * 0.8, b.h * 0.8
	local base, accent = rng:pick({ rgb(216, 210, 200), rgb(188, 190, 192), rgb(204, 184, 164) }), rng:pick(BRIGHT)
	lobby(k, b, rng, w, d, 14)
	k:box(0, 14, 0, w, h - 14, d - 4, base, M.Concrete)
	local l = look(rng, base, { trimMat = M.Concrete, extra = if rng:chance(0.4) then accent else rgb(150, 178, 186) })
	facade(k, rng, "balcony", w, d - 4, 14, h - 2, l, 14, "fb", 11.5)
	facade(k, rng, "punched", w, d - 4, 14, h - 2, l, 6, "lr", 14)
	rooftop(k, rng, w, d - 4, h, base)
end

------------------------------------------------------------------ MEDIA ALTURA
local OFFICE_NAMES = { "NOVA", "ORBITA", "LUMEN", "VERTEX", "ALBA SEGUROS", "BANCO NORTE", "KUBIK", "MERIDIANO", "AURORA", "DELTA 9" }
function Buildings.office(k, b, rng)
	local w, d, h = b.w, b.d, b.h
	local wall, accent = rng:pick({ rgb(214, 210, 202), rgb(84, 88, 94), rgb(178, 146, 116), rgb(146, 154, 158), rgb(138, 78, 62) }), rng:pick(BRIGHT)
	local mat = if wall.R > 0.5 and wall.R < 0.6 and wall.G < 0.35 then M.Brick else rng:pick({ M.Concrete, M.Limestone })
	k:box(0, 0, 0, w, h, d, wall, mat)
	k:deco(0, 0, 0, w + 0.5, 1.2, d + 0.5, wall:Lerp(BLACK, 0.45), M.Granite)
	local frame = rng:pick(METAL)
	for _, s in clearOf(b, -w / 2 + 2, w / 2 - 2) do
		storefront(k, rng, s[1], s[2], -d / 2, 11, "lobby", { trim = frame, panel = frame, frame = frame, trimMat = M.Metal })
	end
	local style = rng:pick({ "ribbon", "punched", "deco" })
	if mat == M.Brick then
		style = rng:pick({ "sash", "steel" })
	end
	facade(k, rng, style, w, d, 14, h - 3, look(rng, wall:Lerp(WHITE, 0.3), { trimMat = if mat == M.Brick then M.Limestone else mat, extra = rgb(74, 76, 80) }), 16, "fblr", if style == "deco" then 12 else nil)
	k:deco(0, 11.6, 0, w + 1.6, 0.5, d + 1.6, accent, M.Metal)
	k:deco(0, 12.1, 0, w + 1.1, 1.2, d + 1.1, frame, M.Metal)
	cornice(k, h - 1.6, w, d, wall:Lerp(WHITE, 0.2), 1.3, if mat == M.Brick then M.Limestone else mat)
	k:sign(0, h + 2.6, -d / 2 + 1, math.min(w * 0.6, 40), 5, rng:pick(OFFICE_NAMES), { color = WHITE, back = accent:Lerp(BLACK, 0.25), glow = true, depth = 0.8 })
	rooftop(k, rng, w, d, h, wall, mat)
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
		local uh = h * rng:range(0.8, 1.1)
		local mat = rng:pick({ M.Brick, M.Plaster, M.Plaster, M.Limestone })
		local wall = if mat == M.Brick then rng:pick(BRICK) else rng:pick({ rgb(222, 204, 176), rgb(196, 148, 116), rgb(116, 134, 142), rgb(226, 222, 212), rgb(204, 166, 112), rgb(138, 152, 126), rgb(196, 146, 138) })
		local trim = if mat == M.Brick then rng:pick(STONE) else wall:Lerp(WHITE, 0.55)
		local accent = rng:pick(BRIGHT)
		k:box(x, 0, 0, uw, uh, d, wall, mat)
		local u = k:at(CFrame.new(x, 0, 0))
		for _, s in clearOf(b, x - uw / 2 + 0.6, x + uw / 2 - 0.6) do
			storefront(k, rng, s[1], s[2], -d / 2, 10.6, "shop", { trim = trim, panel = accent:Lerp(BLACK, 0.35), frame = rng:pick(FRAME) })
			if rng:chance(0.7) then
				awning(k, (s[1] + s[2]) / 2, 8.3, -d / 2 - 0.55, s[2] - s[1] - 1.6, accent)
			end
		end
		-- El recibidor de reparto ocupa el centro: rótulos por encima
		u:deco(0, 11.4, -d / 2 - 0.3, uw - 1.2, 3.6, 0.6, accent:Lerp(BLACK, 0.35), M.Wood)
		u:sign(0, 11.8, -d / 2 - 0.7, uw - 5, 2.8, rng:pick(SHOP_NAMES), { color = rgb(255, 250, 238), back = accent, glow = true })
		if uh > 26 then
			local l = look(rng, trim, { extra = rng:pick({ rgb(54, 84, 72), rgb(74, 92, 112), rgb(112, 52, 44), rgb(94, 74, 56) }) })
			facade(u, rng, rng:pick({ "sash", "french" }), uw, d, 15.4, uh - 1, l, 4, "f", 9.4)
			facade(u, rng, "sash", uw, d, 15.4, uh - 1, l, 2, "b", 10)
		end
		cornice(u, uh - 1, uw - 0.9, d, trim, 1.2)
		if rng:chance(0.7) then
			roofUnit(u, rng, rng:range(-6, 6), uh + 0.4, rng:range(-8, 14), 0.8)
		end
	end
end

function Buildings.mall(k, b, rng)
	local w, d, h = b.w, b.d, b.h
	k:box(0, 0, 0, w, h * 0.72, d, rgb(218, 214, 206), M.Limestone)
	k:box(0, h * 0.72, 6, w * 0.86, h * 0.28, d * 0.8, rgb(168, 174, 180), M.Metal)
	k:deco(0, 0, 0, w + 0.6, 1.4, d + 0.6, rgb(92, 90, 88), M.Granite)
	cornice(k, h * 0.72 - 1.5, w, d, rgb(196, 192, 184), 1.8)
	for i = -3, 3 do
		if i ~= 0 then
			local x = i * w / 7.4
			storefront(k, rng, x - w / 18, x + w / 18, -d / 2, h * 0.38, "lobby", { trim = rgb(70, 74, 80), panel = WHITE, frame = rgb(70, 74, 80), trimMat = M.Metal })
			local brand = rng:pick(BRIGHT)
			k:sign(x, h * 0.44, -d / 2 - 0.7, w / 9, 5, rng:pick(SHOP_NAMES), { back = brand, glow = true })
			k:box(x, 0, d / 2 + 0.6, w / 12, 12, 1, rgb(88, 92, 98), M.Metal)
		end
	end
	-- Atrio de vidrio
	k:cyl(0, 14, -d / 2 + 4, 26, h - 4, rgb(96, 134, 150), M.Glass, { Reflectance = 0.28, Transparency = 0.15, CanCollide = false })
	local f, model = group(k:at(CFrame.new(0, 14, -d / 2 + 4)), "Atrium")
	for y = 4, h - 10, 9 do
		f:cyl(0, y, 0, 26.6, 0.9, rgb(214, 218, 222), M.Metal, DECO)
	end
	f:mesh("drum_4/frame", CFrame.new(), rgb(206, 210, 214), M.Metal, { MeshScale = Vector3.new(26 / 30, (h - 4) / 48, 26 / 30) })
	Kit.detailed(model)
	k:cyl(0, h + 10, -d / 2 + 4, 29, 1.2, rgb(206, 210, 214), M.Metal, DECO)
	k:cyl(0, h + 11.2, -d / 2 + 4, 28, 1.2, rgb(196, 58, 70), M.Metal, DECO)
	k:sign(0, h + 14, -d / 2 + 2, 64, 13, "GALERÍAS RUSH", { color = WHITE, back = rgb(196, 48, 70), glow = true, depth = 2 })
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
	local red = rgb(190, 44, 38)
	local wall = rgb(222, 218, 210)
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
	-- Montantes de las lunas
	for x = -w / 2 + 6, w / 2 - 4, 8 do
		if math.abs(x) > 9 and math.abs(x - gx) > 7.4 then
			k:deco(x, 0, z - 0.1, 0.4, 12, 0.9, rgb(70, 74, 80), M.Metal)
		end
	end
	k:deco(0, h - 0.4, z - 0.4, w + 1.4, 0.8, 1.6, rgb(206, 202, 194), M.Metal)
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
local function balconies(k: K, b: Building, rng: R, base: Color3, accent: Color3, d: number, style: string, front: string)
	local w, h = b.w, b.h
	k:box(0, 0, 0, w, h, d, base, M.Plaster)
	k:deco(0, 0, 0, w + 0.5, 1.4, d + 0.5, base:Lerp(rgb(110, 100, 90), 0.6), M.Limestone)
	local frame = rng:pick(FRAME)
	for _, s in clearOf(b, -w / 2 + 2, w / 2 - 2) do
		storefront(k, rng, s[1], s[2], -d / 2, 10.6, front, { trim = base:Lerp(WHITE, 0.35), panel = accent:Lerp(BLACK, 0.4), frame = frame })
	end
	local l = look(rng, base:Lerp(WHITE, 0.4), { extra = accent, trimMat = M.Concrete, frame = frame })
	facade(k, rng, style, w, d, 13, h - 1.5, l, 12, "f", 11)
	facade(k, rng, style, w, d, 13, h - 1.5, l, 4, "b", 11)
	facade(k, rng, "sash", w, d, 13, h - 1.5, l, 5, "lr", 13)
	cornice(k, h - 1, w, d, base:Lerp(WHITE, 0.4), 1, M.Plaster)
	rooftop(k, rng, w, d, h, base, M.Plaster)
end

function Buildings.hotel(k, b, rng)
	local base = rng:pick({ rgb(238, 232, 220), rgb(232, 206, 178), rgb(204, 218, 220), rgb(230, 194, 180) })
	local accent = rng:pick({ rgb(96, 160, 170), rgb(214, 134, 92), rgb(196, 98, 112), rgb(212, 172, 84) })
	balconies(k, b, rng, base, accent, b.d, "balcony", "lobby")
	k:sign(0, b.h + 3, -b.d / 2 + 2, math.min(b.w * 0.86, 64), 9, rng:pick(HOTELS), { color = WHITE, back = accent:Lerp(BLACK, 0.2), glow = true, depth = 1.4 })
	-- Marquesina de entrada
	k:box(0, 11, -b.d / 2 - 7, b.w * 0.5, 0.8, 15, rgb(226, 222, 212), M.Concrete, { CanCollide = false })
	k:deco(0, 11.8, -b.d / 2 - 7, b.w * 0.5 + 0.6, 0.4, 15.6, accent, M.Metal)
	for _, sx in { -1, 1 } do
		k:cyl(sx * b.w * 0.235, 0, -b.d / 2 - 13, 0.55, 11, rgb(226, 222, 212), M.Marble)
		Props.tree(k:at(CFrame.new(sx * (b.w / 2 - 6), 0, -b.d / 2 - 9)), rng, "palm")
	end
end

function Buildings.apartments(k, b, rng)
	local base = rng:pick({ rgb(222, 214, 202), rgb(202, 158, 126), rgb(164, 176, 180), rgb(218, 190, 142), rgb(172, 108, 90) })
	balconies(k, b, rng, base, rng:pick({ rgb(120, 144, 154), rgb(222, 222, 216), rgb(92, 122, 108) }), b.d, if rng:chance(0.65) then "iron" else "balcony", "shop")
	k:deco(-b.w / 2 - 0.3, 0, 0, 0.8, b.h + 4, 9, rng:pick(BRICK), M.Brick)
end

local RESTAURANTS = { "CHIRINGUITO PEPE", "LA GAMBA LOCA", "SUNSET GRILL", "EL PESCAÍTO", "TIKI BAR", "ARROCES MAR", "COCO LOUNGE" }
-- Pabellón abierto con terraza: se puede entrar.
function Buildings.restaurant(k, b, rng)
	local w, d, h = b.w, b.d, b.h
	local accent = rng:pick(BRIGHT)
	k:box(0, -0.1, 0, w, 0.7, d, rgb(150, 110, 74), M.WoodPlanks)
	k:box(0, 0.6, d / 2 - 0.5, w, h - 3, 1, rgb(232, 224, 208), M.Plaster)
	for _, sx in { -1, 1 } do
		k:box(sx * (w / 2 - 0.5), 0.6, d / 4, 1, h - 3, d / 2, rgb(232, 224, 208), M.Plaster)
		k:deco(sx * (w / 2 - 0.5), 0.6, d / 4, 1.3, 1.2, d / 2, rgb(150, 138, 122), M.Cobblestone)
		for _, x in { w / 2 - 1.4, w * 0.2 } do
			k:cyl(sx * x, 0.6, -d / 2 + 1.4, 0.55, h - 3, rgb(112, 76, 48), M.Wood)
			k:deco(sx * x, 0.6, -d / 2 + 1.4, 1.5, 0.6, 1.5, rgb(150, 138, 122), M.Concrete)
			k:deco(sx * x, h - 3.2, -d / 2 + 1.4, 1.5, 0.7, 1.5, rgb(96, 64, 42), M.Wood)
		end
	end
	k:gable(h - 2.4, w + 5, d + 6, 6, rng:pick({ rgb(170, 132, 78), rgb(150, 78, 58), rgb(92, 102, 104) }), rng:pick({ M.RoofShingles, M.ClayRoofTiles }))
	for _, sz in { -1, 1 } do -- viga de alero y vigas vistas
		k:deco(0, h - 2.9, sz * (d / 2 + 2.6), w + 5, 0.7, 0.5, rgb(96, 64, 42), M.Wood)
	end
	for i = -4, 4 do
		k:deco(i * w / 9, h - 3.1, 0, 0.6, 0.7, d + 5, rgb(108, 74, 48), M.Wood)
	end
	k:sign(0, h - 5.8, -d / 2 - 0.4, w * 0.6, 2.8, rng:pick(RESTAURANTS), { back = accent, glow = true })
	k:box(0, 0.6, d / 2 - 8, w * 0.6, 3.6, 2.4, rgb(98, 66, 44), M.WoodPlanks)
	k:box(0, 4.2, d / 2 - 8, w * 0.62, 0.4, 3.2, rgb(222, 214, 202), M.Marble)
	k:deco(0, 5.7, d / 2 - 1.5, w * 0.56, 0.25, 1.4, rgb(98, 66, 44), M.Wood)
	for i = -7, 7 do -- botellas del bar
		local bh = rng:range(1, 1.7)
		local c = rng:pick({ rgb(58, 92, 54), rgb(120, 70, 34), rgb(170, 196, 200), rgb(130, 40, 36) })
		k:cyl(i * w * 0.036, 5.95, d / 2 - 1.5, 0.22, bh, c, M.Glass, DECO)
		k:cyl(i * w * 0.036, 5.95 + bh, d / 2 - 1.5, 0.09, 0.5, c, M.Glass, DECO)
	end
	for _, x in { -0.3, 0, 0.3 } do
		local lamp = k:ball(x * w, h - 5.2, -2, 0.55, rgb(255, 220, 160), M.Neon, DECO)
		k:deco(x * w, h - 4.8, -2, 0.08, 3.4, 0.08, rgb(40, 40, 42))
		k:light(lamp, 22, 1.1, rgb(255, 208, 140), "InteriorLight")
		Props.cafeTable(k:at(CFrame.new(x * w, 0.6, -d / 4)), rng, false)
		if not b.address or x ~= 0 then
			Props.cafeTable(k:at(CFrame.new(x * w, 0, -d / 2 - 6)), rng, true)
		end
	end
end

------------------------------------------------------------------ INDUSTRIA
-- Chapa grecada sobre las cuatro caras
local function cladding(k: K, w: number, d: number, y0: number, y1: number, color: Color3)
	local f, model = group(k, "Cladding")
	for _, face in { "f", "b", "l", "r" } do
		local cf, len = side(face, w, d)
		f:mesh(`clad_{math.round(len / 16) * 10}/body`, cf * CFrame.new(0, y0, 0), color, M.Metal, { MeshScale = Vector3.new(len / 10, (y1 - y0) / 10, 1), MeshShadow = false })
	end
	Kit.detailed(model)
end
function Buildings.warehouse(k, b, rng)
	local w, d, h = b.w, b.d, b.h
	local c = rng:pick({ rgb(140, 146, 150), rgb(92, 112, 126), rgb(150, 86, 64), rgb(172, 162, 142), rgb(100, 118, 100) })
	k:box(0, 0, 0, w, h, d, c, M.Metal)
	k:deco(0, 0, 0, w + 1, 4, d + 1, rgb(134, 130, 124), M.Concrete)
	cladding(k, w, d, 4, h, c)
	k:gable(h, w + 3, d + 3, 7, c:Lerp(BLACK, 0.3), M.Metal)
	for _, sz in { -1, 1 } do -- canalón y bajantes
		k:deco(0, h - 0.5, sz * (d / 2 + 1.5), w + 3, 0.8, 0.8, rgb(196, 198, 200), M.Metal)
		for _, sx in { -1, 1 } do
			k:cyl(sx * (w / 2 - 1.4), 0, sz * (d / 2 + 0.8), 0.3, h, rgb(196, 198, 200), M.Metal, DECO)
		end
	end
	local n = math.floor(w / 26)
	for i = 1, n do
		local x = -w / 2 + w * (i - 0.5) / n
		if math.abs(x) > 14 or not b.address then
			local tone = rng:pick({ rgb(198, 200, 202), rgb(206, 154, 58), rgb(84, 90, 100) })
			local f, model = group(k:at(CFrame.new(x, 0, -d / 2 - 0.36)), "DockDoor")
			local s = Vector3.new(1.35, 1.4, 1.3)
			local door = f:deco(0, 0, 0, 14, 14, 0.5, tone, M.Metal)
			door.Name = "Dock"
			Kit.wear(door, "front_dock/panel", f.cf, s)
			f:mesh("front_dock/frame", CFrame.new(), rgb(212, 168, 44), M.Metal, { MeshScale = s })
			f:mesh("front_dock/dark", CFrame.new(), rgb(34, 34, 36), M.Rubber, { MeshScale = s })
			Kit.detailed(model)
			local lamp = k:deco(x, 16.2, -d / 2 - 1.4, 2, 0.4, 1, rgb(255, 236, 200), M.Neon)
			k:deco(x, 16.6, -d / 2 - 1, 2.6, 0.4, 2, rgb(50, 52, 56), M.Metal)
			k:light(lamp, 24, 1, rgb(255, 224, 176), "NightLight")
		end
	end
	for x = -w / 2 + 10, w / 2 - 10, 20 do
		k:deco(x, h - 7, 0, 8, 3.4, d + 1, rgb(92, 112, 122), M.Glass)
		k:deco(x, h - 7.4, 0, 8.8, 0.4, d + 1.2, rgb(196, 198, 200), M.Metal)
		k:deco(x, h - 3.6, 0, 8.8, 0.4, d + 1.2, rgb(196, 198, 200), M.Metal)
	end
	k:sign(-w * 0.3, h - 13.5, -d / 2 - 0.9, w * 0.26, 5, rng:pick({ "LOGÍSTICA 24H", "ALMACENES RUIZ", "TRANS-CARGO", "FRÍO NORTE", "PALETS VEGA" }), { back = rgb(28, 34, 46), color = rgb(255, 206, 70) })
end

function Buildings.factory(k, b, rng)
	local w, d, h = b.w, b.d, b.h * 0.7
	local brick = rng:pick(BRICK)
	local stone = rgb(188, 176, 158)
	k:box(0, 0, 0, w, h, d, brick, M.Brick)
	k:deco(0, 0, 0, w + 0.8, 2, d + 0.8, stone, M.Limestone)
	local teeth = math.floor(w / 24)
	for i = 1, teeth do
		local x = -w / 2 + w * (i - 0.5) / teeth
		k:wedge(x, h, 0, d, 9, w / teeth, 90, rgb(100, 104, 110), M.Metal)
	end
	local bays = math.floor(w / 15)
	for i = 0, bays do -- contrafuertes
		k:deco(-w / 2 + w * i / bays, 0, 0, 2, h - 1, d + 2, brick:Lerp(BLACK, 0.1), M.Brick)
	end
	facade(k, rng, "steel", w, d, 6, h - 4, look(rng, stone, { frame = rgb(48, 58, 56), glass = rgb(92, 112, 116) }), 12, "fb", w / bays)
	facade(k, rng, "steel", w, d, 6, h - 4, look(rng, stone, { frame = rgb(48, 58, 56), glass = rgb(92, 112, 116) }), 4, "lr", 15)
	cornice(k, h - 2, w, d, stone, 1.4)
	for i, x in { -0.34, 0.34 } do
		local ch = 62 + i * 14
		k:cyl(x * w, 0, d / 2 + 7, 5.4, 8, brick:Lerp(BLACK, 0.12), M.Brick)
		k:cyl(x * w, 8, d / 2 + 7, 4.4, ch - 8, rgb(150, 86, 68), M.Brick)
		for _, y in { ch - 12, ch - 1.4 } do
			k:cyl(x * w, y, d / 2 + 7, 4.8, 1.6, rgb(206, 202, 194), M.Concrete, DECO)
		end
		for y = 14, ch - 16, 12 do
			k:cyl(x * w, y, d / 2 + 7, 4.5, 0.4, rgb(70, 66, 64), M.Metal, DECO)
		end
		local mouth = k:cyl(x * w, ch, d / 2 + 7, 3.8, 1, rgb(40, 38, 38), M.Slate, DECO)
		mouth:AddTag("Smoke")
	end
	for y = 0, 1 do
		local tone = rng:pick(METAL)
		k:rod(CFrame.new(0, h * 0.45 + y * 5, d / 2 + 3), 1.4, w * 0.8, tone, M.Metal, DECO)
		for x = -0.36, 0.36, 0.12 do
			k:rod(CFrame.new(x * w, h * 0.45 + y * 5, d / 2 + 3), 1.7, 0.7, tone:Lerp(BLACK, 0.25), M.Metal, DECO)
		end
	end
	k:sign(0, h + 1.4, -d / 2 - 0.6, w * 0.4, 6, rng:pick({ "FUNDICIÓN SUR", "ACEROS VOLTA", "MOTORES TITÁN", "FÁBRICA 57" }), { back = rgb(36, 38, 44), color = rgb(255, 176, 60), glow = true })
end

function Buildings.tanks(k, b, rng)
	local r = math.min(b.w, b.d) * 0.2
	for _, o in { { -1, -1 }, { 1, -1 }, { -1, 1 }, { 1, 1 } } do
		local x, z, h = o[1] * b.w * 0.24, o[2] * b.d * 0.24, rng:range(24, 42)
		local c = rng:pick({ rgb(222, 222, 216), rgb(196, 200, 202), rgb(206, 184, 146) })
		k:cyl(x, 0, z, r, h, c, M.Metal)
		for y = 7, h - 3, 7 do -- soldaduras entre anillos
			k:cyl(x, y, z, r + 0.08, 0.25, c:Lerp(BLACK, 0.22), M.Metal, DECO)
		end
		k:cyl(x, h, z, r * 0.98, 0.8, c:Lerp(BLACK, 0.15), M.Metal, DECO)
		k:cyl(x, h + 0.8, z, r * 0.6, 0.8, c:Lerp(BLACK, 0.2), M.Metal, DECO)
		k:cyl(x, h * 0.6, z, r + 0.14, 2.4, rng:pick(BRIGHT), M.Metal, DECO)
		k:cyl(x, 0, z, r + 1, 1.4, rgb(140, 138, 134), M.Concrete, DECO)
		for i = 0, 11 do -- barandilla de la coronación
			local a = i / 12 * math.pi * 2
			k:deco(x + math.cos(a) * (r - 0.3), h, z + math.sin(a) * (r - 0.3), 0.18, 3, 0.18, rgb(212, 168, 44), M.Metal)
		end
		-- Escalera con peldaños
		for _, sx in { -0.8, 0.8 } do
			k:deco(x + sx, 0, z - r - 0.8, 0.2, h + 3, 0.2, rgb(212, 168, 44), M.Metal)
		end
		for y = 1, h, 2 do
			k:deco(x, y, z - r - 0.8, 1.6, 0.14, 0.14, rgb(212, 168, 44), M.Metal)
		end
	end
	k:rod(CFrame.new(0, 7, 0), 1.2, b.w * 0.5, rgb(178, 82, 58), M.Metal, DECO)
	k:rod(CFrame.new(0, 10, 0) * CFrame.Angles(0, math.pi / 2, 0), 1.2, b.d * 0.5, rgb(84, 116, 138), M.Metal, DECO)
end

------------------------------------------------------------------ VIVIENDA
local ROOFS = { rgb(142, 78, 58), rgb(84, 86, 92), rgb(108, 82, 64), rgb(76, 88, 92), rgb(160, 102, 70) }
local WALLS = { rgb(230, 218, 198), rgb(200, 208, 212), rgb(216, 188, 162), rgb(190, 202, 180), rgb(236, 230, 218), rgb(208, 168, 144), rgb(176, 188, 196) }

type Trim = { trim: Color3, shutter: Color3?, flower: Color3?, glass: Color3 }
-- Ventana de casa: (x, y, z) es el centro del alféizar
local function windowAt(k: K, x: number, y: number, z: number, w: number, h: number, yaw: number, t: Trim, lit: boolean)
	local s, model = group(k:at(CFrame.new(x, y, z) * CFrame.Angles(0, math.rad(yaw), 0)), "Window")
	local zoom = Vector3.new(w / 5, h / 5.2, 1)
	s:deco(0, -0.3, 0, w + 0.9, h + 0.7, 0.3, t.trim)
	local pane = s:deco(0, 0.2, -0.06, w - 0.4, h - 0.3, 0.14, t.glass, M.Glass)
	pane.Reflectance = 0.25
	pane:SetAttribute("MeshKeep", true)
	s:meshSet("home_window", CFrame.new(0, 0, -0.1), { trim = { t.trim, M.Wood }, frame = { t.trim, M.SmoothPlastic }, shade = { rgb(232, 226, 212), M.Fabric } }, zoom)
	if t.shutter then
		s:meshSet("home_shutters", CFrame.new(), { shutter = { t.shutter, M.Wood } }, zoom)
	end
	if t.flower then
		s:meshSet("home_flowers", CFrame.new(), { pot = { rgb(150, 92, 66), M.Wood, { shadow = true } }, plant = { rgb(76, 124, 56), M.Grass, { thin = true } }, flower = { t.flower, M.SmoothPlastic } }, zoom)
	end
	if lit then
		pane:AddTag("NightWindow")
	end
	Kit.detailed(model)
end

-- Tejado a dos aguas con faldón de tejas, cumbrera, tabicas y canalones. La cumbrera va a lo largo de X.
local function roofing(k: K, y: number, w: number, d: number, h: number, color: Color3, material: Enum.Material, trim: Color3)
	k:gable(y, w, d, h, color, material)
	k:deco(0, y + h - 0.35, 0, w + 0.3, 0.7, 1.1, color:Lerp(BLACK, 0.25), material)
	local slope = math.atan2(h, d / 2)
	local len = math.sqrt(h * h + d * d / 4)
	for _, sz in { -1, 1 } do
		k:deco(0, y - 0.55, sz * (d / 2 - 0.1), w + 0.2, 0.75, 0.3, trim, M.Wood)
		k:rod(CFrame.new(0, y + 0.05, sz * (d / 2 + 0.25)), 0.32, w + 0.4, trim:Lerp(BLACK, 0.12), M.Metal, DECO)
		for _, sx in { -1, 1 } do
			-- Tabla de borde siguiendo la pendiente
			k:boxAt(CFrame.new(sx * (w / 2 + 0.05), y + h / 2 - 0.25, sz * d / 4) * CFrame.Angles(sz * slope, 0, 0), Vector3.new(0.3, 0.9, len), trim, M.Wood, DECO)
		end
	end
	k:deco(0, y - 0.3, 0, w - 0.6, 0.3, d - 0.6, trim, M.WoodPlanks)
end

local function lantern(k: K, x: number, y: number, z: number)
	local s, model = group(k:at(CFrame.new(x, y, z)), "WallLamp")
	local lens = s:deco(0, -0.3, -0.5, 0.5, 0.8, 0.5, rgb(255, 232, 196), M.Glass)
	Kit.wear(lens, "home_lantern/lens", s.cf)
	lens:SetAttribute("MeshLive", true)
	lens:AddTag("NightWindow")
	s:mesh("home_lantern/metal", CFrame.new(), rgb(34, 36, 38), M.Metal)
	Kit.detailed(model)
end

function Buildings.house(k, b, rng)
	local w, d = b.w, b.d
	local wall, roof, trim = rng:pick(WALLS), rng:pick(ROOFS), rgb(240, 236, 226)
	local mat = rng:pick({ M.Plaster, M.WoodPlanks, M.Brick })
	if mat == M.Brick then
		wall = rng:pick(BRICK)
	end
	local tiles = rng:pick({ M.RoofShingles, M.ClayRoofTiles, M.RoofShingles })
	local two = rng:chance(0.6)
	local floors = if two then 21 else 12
	local variant = rng:int(1, 3)
	k:box(0, 0, 0, w, floors, d, wall, mat)
	k:deco(0, 0, 0, w + 0.6, 1.4, d + 0.6, rgb(142, 134, 124), M.Cobblestone)
	if mat ~= M.Plaster then -- esquineras
		for _, sx in { -1, 1 } do
			for _, sz in { -1, 1 } do
				k:deco(sx * w / 2, 1.4, sz * d / 2, 0.9, floors - 1.4, 0.9, trim, if mat == M.Brick then M.Limestone else M.Wood)
			end
		end
	end
	if two then
		k:deco(0, 11.1, 0, w + 0.4, 0.6, d + 0.4, trim, M.Wood)
	end
	if variant == 1 then
		roofing(k, floors, w + 4, d + 5, 9, roof, tiles, trim)
	elseif variant == 2 then
		-- Cumbrera perpendicular a la calle
		roofing(k:at(CFrame.Angles(0, math.pi / 2, 0)), floors, d + 5, w + 4, 11, roof, tiles, trim)
	else
		k:box(0, floors, 0, w + 2, 0.7, d + 2, trim, M.Concrete)
		k:box(0, floors + 0.7, 0, w + 1, 0.9, d + 1, rgb(120, 116, 112), M.Pebble)
		k:box(w * 0.18, floors + 1.6, 2, w * 0.4, 8, d * 0.6, wall:Lerp(rgb(60, 60, 70), 0.3), M.WoodPlanks)
		k:box(w * 0.18, floors + 9.6, 2, w * 0.4 + 2, 0.8, d * 0.6 + 2, trim, M.Concrete)
	end
	local t: Trim = {
		trim = trim, glass = rng:pick(PANE),
		shutter = if rng:chance(0.7) then rng:pick({ rgb(58, 82, 70), rgb(62, 82, 104), rgb(110, 48, 42), rgb(88, 68, 52), rgb(52, 56, 60) }) else nil,
		flower = if rng:chance(0.6) then rng:pick({ rgb(206, 64, 74), rgb(232, 170, 64), rgb(176, 104, 186), rgb(240, 232, 224) }) else nil,
	}
	local plain: Trim = { trim = trim, glass = t.glass }
	if not b.address then
		local e, model = group(k:at(CFrame.new(0, 0, -d / 2)), "FrontDoor")
		local tone = rng:pick({ rgb(120, 38, 34), rgb(44, 74, 96), rgb(48, 84, 66), rgb(92, 62, 42), rgb(44, 46, 50) })
		e:deco(0, 0.35, -0.1, 4.2, 7.9, 0.3, tone, M.Wood)
		e:deco(0, 0, -1.6, 6, 0.35, 3.2, rgb(164, 158, 148), M.Concrete)
		e:meshSet("home_door", CFrame.new(), {
			door = { tone, M.Wood }, trim = { trim, M.Wood, { shadow = true } }, glass = { t.glass, M.Glass, { reflect = 0.25 } }, metal = { rgb(190, 156, 88), M.Metal },
			roof = { roof, tiles, { shadow = true } }, step = { rgb(164, 158, 148), M.Concrete },
		})
		Kit.detailed(model)
		lantern(k, 3.6, 6.2, -d / 2)
	end
	for _, sx in { -1, 1 } do
		-- Junto al recibidor de reparto solo cabe la ventana sin contraventanas
		local wx = sx * (if b.address then w / 2 - 4 else w * 0.29)
		if not b.address or w / 2 - 4 > 12 then
			windowAt(k, wx, 3.4, -d / 2, 5, 5, 0, if b.address then { trim = trim, glass = t.glass, flower = t.flower } else t, rng:chance(0.6))
		end
		windowAt(k, sx * w / 2, 3.6, 2, 5, 4.6, if sx > 0 then -90 else 90, plain, rng:chance(0.5))
		if two then
			windowAt(k, sx * w * 0.27, 13.6, -d / 2, 5, 4.6, 0, t, rng:chance(0.6))
			windowAt(k, sx * w * 0.27, 13.6, d / 2, 5, 4.6, 180, plain, false)
		end
	end
	if variant < 3 and rng:chance(0.7) then
		local brick = rng:pick(BRICK)
		k:box(w * 0.3, floors + 1, d * 0.2, 3, 12, 3, brick, M.Brick, { CanCollide = false })
		k:deco(w * 0.3, floors + 12.2, d * 0.2, 3.7, 0.5, 3.7, rgb(170, 164, 154), M.Concrete)
		k:cyl(w * 0.3, floors + 12.7, d * 0.2, 0.6, 1.5, rgb(158, 88, 62), M.Concrete, DECO)
	end
	-- Bajante de agua
	k:cyl(w / 2 - 0.7, 0, -d / 2 - 0.35, 0.22, floors, trim:Lerp(BLACK, 0.12), M.Metal, DECO)
	-- Garaje y rampa de coche
	local gs = if rng:chance(0.5) then 1 else -1
	local gx = gs * (w / 2 + 6)
	if w < 40 then
		k:box(gx, 0, 3, 12, 10, d * 0.7, wall, mat)
		k:box(gx, 10, 3, 13, 0.5, d * 0.7 + 1.4, trim, M.Wood)
		k:box(gx, 10.5, 3, 12.6, 0.6, d * 0.7 + 1, roof, tiles)
		local g, model = group(k:at(CFrame.new(gx, 0.2, 3 - d * 0.35)), "Garage")
		g:deco(0, 0.1, -0.1, 9, 8, 0.4, rgb(226, 224, 216), M.Metal)
		g:meshSet("home_garage", CFrame.new(), {
			panel = { rgb(226, 224, 216), M.Metal }, trim = { trim, M.Wood }, glass = { t.glass, M.Glass, { reflect = 0.25 } }, metal = { rgb(70, 72, 76), M.Metal },
		})
		Kit.detailed(model)
		lantern(k, gx - 5.4, 6.4, 3 - d * 0.35)
		k:deco(gx, 0.02, -d / 2 - 11, 10, 0.12, 22, rgb(164, 160, 154), M.Concrete)
	end
	-- Jardín: sendero, valla, buzón y vegetación
	k:deco(0, 0.02, -d / 2 - 20, 5, 0.14, 17, rgb(176, 168, 154), M.Cobblestone)
	local hedge = rng:chance(0.35)
	local fence = rng:pick({ rgb(240, 236, 228), rgb(134, 98, 68), rgb(92, 70, 52) })
	for _, sx in { -1, 1 } do
		local len = w / 2 - 8
		if hedge then
			local f, model = group(k:at(CFrame.new(sx * (w / 2 - 1), 0, -d / 2 - 26)), "Hedge")
			f:box(0, 0, 0, len, 2.6, 1.4, rgb(66, 106, 50), M.Grass, { CastShadow = false })
			local n = math.max(2, math.round(len / 3))
			for i = 1, n do
				local cf = CFrame.new(-len / 2 + len * (i - 0.5) / n, 1.3, 0) * CFrame.Angles(0, i * 1.3, 0)
				f:meshSet("tree_bush", cf, Props.bushSlots(rgb(70, 112, 50)), Vector3.new(1.9, 1.65, 1.9))
			end
			Kit.detailed(model)
		else
			local f, model = group(k:at(CFrame.new(sx * (w / 2 - 1), 0, -d / 2 - 26)), "Fence")
			f:box(0, 0, 0, len, 2.6, 0.4, fence, M.Wood, { CastShadow = false })
			local n = math.max(1, math.round(len / 8))
			for i = 1, n do
				f:mesh("home_fence/wood", CFrame.new(-len / 2 + len * (i - 0.5) / n, 0, 0), fence, M.Wood, { MeshScale = Vector3.new(len / n / 8, 1, 1) })
			end
			Kit.detailed(model)
		end
	end
	local post, model = group(k:at(CFrame.new(3.8, 0, -d / 2 - 28) * CFrame.Angles(0, math.pi, 0)), "Mailbox")
	Kit.wear(post:deco(0, 0, 0, 0.4, 3.2, 0.4, rgb(112, 84, 60), M.Wood), "home_mailbox/wood", post.cf)
	Kit.wear(post:deco(0, 3.2, 0, 1.2, 1.2, 1.8, rng:pick({ rgb(60, 66, 74), rgb(206, 204, 196), rgb(44, 78, 108) }), M.Metal), "home_mailbox/body", post.cf)
	post:mesh("home_mailbox/red", CFrame.new(), rgb(196, 44, 36), M.Metal)
	Kit.detailed(model)
	Props.tree(k:at(CFrame.new(-gs * (w / 2 - 4), 0, -d / 2 - 17)), rng, rng:pick({ "round", "round", "cypress", "blossom" }))
	if rng:chance(0.6) then
		Props.tree(k:at(CFrame.new(rng:range(-12, 12), 0, d / 2 + 9)), rng, "round")
	end
	for i = 1, 3 do
		Props.bush(k, -gs * (w / 2 - 5 - i * 3), 0.8, -d / 2 - 1.8, 1.3, rng:pick({ rgb(84, 126, 60), rgb(98, 134, 70), rgb(70, 112, 58), rgb(170, 92, 110) }))
	end
end

function Buildings.villa(k, b, rng)
	local w, d = b.w, b.d
	local white, accent = rng:pick({ rgb(238, 234, 226), rgb(226, 218, 204) }), rng:pick({ rgb(140, 98, 66), rgb(74, 76, 80), rgb(112, 84, 62) })
	local dark = rgb(46, 48, 52)
	k:box(0, 0, 0, w * 0.9, 11, d * 0.8, white, M.Plaster)
	k:deco(0, 0, 0, w * 0.9 + 0.4, 1, d * 0.8 + 0.4, rgb(150, 142, 130), M.Slate)
	k:box(w * 0.12, 11, 2, w * 0.6, 10, d * 0.7, white, M.Plaster)
	k:deco(-w * 0.26, 11.9, 2 - d * 0.35 + 0.3, w * 0.12, 9, 0.8, accent, M.WoodPlanks)
	k:box(w * 0.12, 21, 0, w * 0.68, 0.5, d * 0.86, accent, M.WoodPlanks, { CanCollide = false })
	k:box(w * 0.12, 21.5, 0, w * 0.7, 0.8, d * 0.88, rgb(214, 210, 202), M.Concrete, { CanCollide = false })
	k:box(0, 11, -d * 0.1, w * 0.96, 0.3, d * 0.9, accent, M.WoodPlanks, { CanCollide = false })
	k:box(0, 11.3, -d * 0.1, w * 0.98, 0.7, d * 0.92, rgb(214, 210, 202), M.Concrete, { CanCollide = false })
	-- Correderas de suelo a techo
	local front: Front = { trim = dark, panel = dark, frame = dark, trimMat = M.Metal }
	for _, sx in { -1, 1 } do
		storefront(k, rng, sx * w * 0.32 - w * 0.11, sx * w * 0.32 + w * 0.11, -d * 0.4, 10, "lobby", front)
	end
	local up = group(k:at(CFrame.new(0, 11.9, 0)), "Upper")
	storefront(up, rng, w * 0.12 - w * 0.27, w * 0.12 + w * 0.27, 2 - d * 0.35, 8.6, "lobby", front)
	-- Barandilla de cristal de la terraza
	local rail = k:deco(w * 0.12, 12, -d * 0.52, w * 0.7, 2.4, 0.16, rgb(170, 200, 206), M.Glass)
	rail.Transparency = 0.5
	k:deco(w * 0.12, 14.4, -d * 0.52, w * 0.7, 0.18, 0.3, rgb(206, 208, 210), M.Metal)
	for i = -3, 3 do
		k:deco(w * (0.12 + i * 0.115), 12, -d * 0.52, 0.16, 2.4, 0.3, rgb(206, 208, 210), M.Metal)
	end
	lantern(k, -w * 0.18, 6.6, -d * 0.4)
	-- Piscina trasera con borde de piedra, escalera y tumbonas
	k:box(0, -0.1, d / 2 + 13, 26, 0.8, 15, rgb(214, 204, 186), M.Limestone)
	local pool = k:deco(0, 0.35, d / 2 + 13, 22, 0.5, 11, rgb(58, 168, 190), M.Glass)
	pool.Transparency = 0.15
	pool.Reflectance = 0.2
	for _, sx in { -0.6, 0.6 } do
		k:rod(CFrame.new(10 + sx, 1.5, d / 2 + 8) * CFrame.Angles(0, 0, math.pi / 2), 0.1, 2.4, rgb(206, 208, 210), M.Metal, DECO)
	end
	for _, x in { -7, -2 } do
		k:deco(x, 1.1, d / 2 + 19, 2.2, 0.25, 4.6, rgb(150, 108, 72), M.WoodPlanks)
		k:deco(x, 1.35, d / 2 + 19, 2, 0.3, 4.4, rgb(236, 230, 218), M.Fabric)
		k:boxAt(CFrame.new(x, 2, d / 2 + 21.8) * CFrame.Angles(-0.7, 0, 0), Vector3.new(2, 0.3, 2.2), rgb(236, 230, 218), M.Fabric, DECO)
	end
	for i = -3, 3 do
		if math.abs(i) > 1 then
			Props.bush(k, i * w * 0.13, 0.7, -d * 0.4 - 1.8, 1.2, rgb(84, 124, 62))
		end
	end
	Props.tree(k:at(CFrame.new(-w * 0.42, 0, -d / 2 - 8)), rng, "palm")
	if rng:chance(0.6) then
		Props.tree(k:at(CFrame.new(w * 0.42, 0, -d / 2 - 10)), rng, "palm")
	end
end

function Buildings.chalet(k, b, rng)
	local w, d = b.w, b.d
	local log = rng:pick({ rgb(116, 78, 50), rgb(98, 68, 46), rgb(134, 96, 62) })
	k:box(0, -14, 0, w + 2, 15, d + 2, rgb(124, 118, 112), M.Cobblestone)
	k:box(0, 1, 0, w, 11, d, log, M.WoodPlanks)
	-- Troncos vistos que se cruzan en las esquinas
	for i = 0, 5 do
		local y = 1.9 + i * 1.8
		local tone = log:Lerp(BLACK, 0.05 + (i % 2) * 0.1)
		for _, s in { -1, 1 } do
			k:rod(CFrame.new(0, y, s * d / 2), 0.9, w + 3, tone, M.Wood, DECO)
			k:rod(CFrame.new(s * w / 2, y + 0.9, 0) * CFrame.Angles(0, math.pi / 2, 0), 0.9, d + 3, tone, M.Wood, DECO)
		end
	end
	roofing(k, 12, w + 7, d + 9, 17, rng:pick({ rgb(92, 70, 56), rgb(78, 82, 86) }), M.RoofShingles, rgb(98, 68, 46))
	k:box(w * 0.3, 14, d * 0.12, 4, 18, 4, rgb(136, 130, 124), M.Cobblestone, { CanCollide = false }):AddTag("Smoke")
	k:deco(w * 0.3, 32, d * 0.12, 4.8, 0.6, 4.8, rgb(150, 146, 138), M.Slate)
	local t: Trim = { trim = rgb(222, 208, 182), glass = rng:pick(PANE), shutter = rng:pick({ rgb(110, 48, 42), rgb(58, 82, 70) }), flower = rgb(206, 64, 74) }
	for _, sx in { -1, 1 } do
		windowAt(k, sx * (w / 2 - 5.4), 4, -d / 2 - 0.95, 5, 5, 0, t, true)
	end
	Props.tree(k:at(CFrame.new(-w / 2 - 6, 0, -d / 2 - 2)), rng, "pine")
	Props.tree(k:at(CFrame.new(w / 2 + 7, 0, 4)), rng, "pine")
end

return Buildings
