--!strict
-- Muebles y acabados para construir la casa: 12 categorías, cada una con sus tipos.
-- Cada mueble sabe dibujarse con un Kit: frente = -Z, y = 0 en el suelo, espalda en +Z.
local Kit = require(script.Parent.Parent.Util.Kit)

local HomeCatalog = {}
local M = Enum.Material
local rgb = Color3.fromRGB
type K = Kit.Kit

-- mount: floor (suelo) | rug (alfombra) | wall (pared, a la altura `y`) | ceiling (techo) | top (sobre una mesa o en el suelo)
export type Item = {
	id: string, name: string, cat: string, kind: string, price: number, w: number, d: number, h: number, mount: string,
	y: number?, surface: number?, colors: { Color3 }, tags: string, solid: boolean, sleep: boolean?, seat: number?, build: (K, Color3) -> (),
}
export type Category = { id: string, name: string, icon: string, kinds: { string } }

HomeCatalog.CATEGORIES = {
	{ id = "dormitorio", name = "Dormitorio", icon = "🛏️", kinds = {} }, { id = "cocina", name = "Cocina", icon = "🍳", kinds = {} },
	{ id = "bano", name = "Baño", icon = "🛁", kinds = {} }, { id = "salon", name = "Salón", icon = "🛋️", kinds = {} },
	{ id = "comedor", name = "Comedor", icon = "🍽️", kinds = {} }, { id = "estudio", name = "Despacho", icon = "💻", kinds = {} },
	{ id = "juegos", name = "Juegos y ocio", icon = "🎮", kinds = {} }, { id = "infantil", name = "Infantil", icon = "🧸", kinds = {} },
	{ id = "jardin", name = "Jardín y terraza", icon = "🌿", kinds = {} }, { id = "luces", name = "Iluminación", icon = "💡", kinds = {} },
	{ id = "deco", name = "Decoración", icon = "🖼️", kinds = {} }, { id = "obra", name = "Paredes y puertas", icon = "🧱", kinds = {} },
} :: { Category }

HomeCatalog.LEVEL_HEIGHT = 12
HomeCatalog.ITEMS = {} :: { Item }
local byId: { [string]: Item } = {}
HomeCatalog.itemById = byId
local catById: { [string]: Category } = {}
for _, c in HomeCatalog.CATEGORIES do
	catById[c.id] = c
end
HomeCatalog.categoryById = catById

------------------------------------------------------------------ paletas
local OAK, WALNUT, WHITE, BLACK, GREY = rgb(190, 146, 98), rgb(104, 68, 44), rgb(244, 242, 236), rgb(34, 34, 38), rgb(132, 136, 142)
local RED, BLUE, GREEN, YELLOW, PINK, TEAL, VIOLET, ORANGE = rgb(196, 48, 42), rgb(46, 92, 160), rgb(70, 124, 82), rgb(240, 192, 70), rgb(240, 150, 176), rgb(48, 146, 146), rgb(118, 80, 176), rgb(232, 124, 52)
local BEIGE, STEEL, GOLD = rgb(222, 206, 180), rgb(196, 200, 206), rgb(226, 178, 84)
local WOODS = { OAK, WALNUT, WHITE, BLACK }
local CLOTH = { BEIGE, GREY, BLUE, RED, GREEN, YELLOW, PINK, VIOLET, BLACK }
local PAINT = { WHITE, RED, BLUE, GREEN, YELLOW, BLACK, PINK, TEAL }
local METALS = { STEEL, BLACK, GOLD, WHITE }
local DECO = Kit.DECO

local function dark(c: Color3, t: number): Color3
	return c:Lerp(rgb(0, 0, 0), t)
end
local function light(c: Color3, t: number): Color3
	return c:Lerp(rgb(255, 255, 255), t)
end

local current = ""
local function item(kind: string, id: string, name: string, price: number, w: number, d: number, h: number, colors: { Color3 }, build: (K, Color3) -> (), extra: { [string]: any }?)
	local it: any = { id = id, name = name, cat = current, kind = kind, price = price, w = w, d = d, h = h, mount = "floor", colors = colors, tags = "", solid = true, build = build }
	for key, v in extra or {} do
		it[key] = v
	end
	local kinds = catById[current].kinds
	if not table.find(kinds, kind) then
		table.insert(kinds, kind)
	end
	assert(not byId[id], id)
	byId[id] = it
	table.insert(HomeCatalog.ITEMS, it)
end
local TOP, RUG, CEILING = { mount = "top", solid = false }, { mount = "rug", solid = false }, { mount = "ceiling", solid = false }
local function wall(y: number, more: { [string]: any }?): { [string]: any }
	local o: { [string]: any } = { mount = "wall", y = y, solid = false }
	for key, v in more or {} do
		o[key] = v
	end
	return o
end

------------------------------------------------------------------ piezas que se repiten
local function legs(k: K, w: number, d: number, h: number, t: number, c: Color3, m: Enum.Material?)
	for _, sx in { -1, 1 } do
		for _, sz in { -1, 1 } do
			k:deco(sx * (w / 2 - t), 0, sz * (d / 2 - t), t, h, t, c, m or M.Wood)
		end
	end
end
local function lamp(k: K, p: BasePart, range: number, power: number, c: Color3)
	k:light(p, range, power, c)
end
local function bed(w: number, l: number, head: number): (K, Color3) -> ()
	return function(k, c)
		k:box(0, 0.5, 0, w, 0.9, l, WALNUT, M.Wood)
		k:box(0, 1.4, -0.1, w - 0.4, 0.9, l - 0.5, WHITE, M.Fabric)
		k:box(0, 1.6, -l * 0.16, w - 0.1, 0.9, l * 0.66, c, M.Fabric)
		k:deco(0, 2.5, l * 0.13, w - 0.1, 0.12, 1.2, light(c, 0.5), M.Fabric)
		k:box(0, 0, l / 2 - 0.25, w + 0.2, head, 0.5, WALNUT, M.WoodPlanks)
		local n = if w > 5 then 2 else 1
		for i = 1, n do
			k:deco((i - (n + 1) / 2) * w * 0.46, 2.3, l / 2 - 1.5, w * 0.4, 0.6, 1.5, WHITE, M.Fabric)
		end
		legs(k, w, l, 0.5, 0.4, BLACK)
	end
end
local function cabinet(w: number, h: number, d: number, cols: number, rows: number, base: number?): (K, Color3) -> ()
	return function(k, c)
		local y0 = base or 0.3
		if y0 > 0 then
			k:deco(0, 0, 0, w - 0.4, y0, d - 0.4, BLACK, M.Wood)
		end
		k:box(0, y0, 0, w, h - y0, d, c, M.Wood)
		local cw, rh = w / cols, (h - y0) / rows
		for i = 1, cols do
			for j = 1, rows do
				local x, y = -w / 2 + (i - 0.5) * cw, y0 + (j - 1) * rh
				k:deco(x, y + 0.1, -d / 2 - 0.05, cw - 0.16, rh - 0.2, 0.12, light(c, 0.07), M.Wood)
				k:deco(x + (if cols > 1 and i % 2 == 1 then cw * 0.36 else 0) * 1, y + rh * 0.5, -d / 2 - 0.18, 0.16, math.min(0.9, rh * 0.4), 0.16, STEEL, M.Metal)
			end
		end
	end
end
local function shelf(w: number, h: number, d: number, rows: number, books: boolean): (K, Color3) -> ()
	return function(k, c)
		k:box(0, 0, d / 2 - 0.1, w, h, 0.2, dark(c, 0.2), M.Wood)
		for _, sx in { -1, 1 } do
			k:box(sx * (w / 2 - 0.12), 0, 0, 0.24, h, d, c, M.Wood)
		end
		for i = 0, rows do
			k:deco(0, i * (h - 0.2) / rows, 0, w, 0.2, d, c, M.Wood)
			if books and i < rows then
				local palette = { RED, BLUE, GREEN, YELLOW, VIOLET, TEAL, ORANGE }
				for b = 0, math.floor(w / 1.1) - 1 do
					if (b + i) % 4 ~= 3 then
						k:deco(-w / 2 + 0.75 + b * 1.08, i * (h - 0.2) / rows + 0.2, 0.1, 0.9, (h / rows) * (0.55 + ((b * 7 + i * 3) % 4) * 0.08), d * 0.6, palette[(b * 3 + i * 5) % #palette + 1], M.Fabric)
					end
				end
			end
		end
	end
end
local function tableOf(w: number, d: number, h: number, round: boolean?): (K, Color3) -> ()
	return function(k, c)
		if round then
			k:cyl(0, h - 0.3, 0, w / 2, 0.3, c, M.Wood)
			k:cyl(0, 0, 0, 0.35, h - 0.3, dark(c, 0.3), M.Metal)
			k:cyl(0, 0, 0, w * 0.28, 0.2, dark(c, 0.3), M.Metal, DECO)
		else
			k:box(0, h - 0.35, 0, w, 0.35, d, c, M.Wood)
			legs(k, w, d, h - 0.35, 0.4, dark(c, 0.25))
		end
	end
end
local function chair(padded: boolean, tall: number): (K, Color3) -> ()
	return function(k, c)
		legs(k, 1.9, 1.9, 1.7, 0.22, dark(c, 0.35))
		k:box(0, 1.7, 0, 1.9, 0.3, 1.9, c, if padded then M.Fabric else M.Wood)
		k:deco(0, 2, 0.85, 1.9, tall, 0.22, c, if padded then M.Fabric else M.WoodPlanks)
	end
end
local function sofa(w: number, seats: number, corner: boolean?): (K, Color3) -> ()
	return function(k, c)
		local d = 3.6
		k:box(0, 0.4, 0, w, 1.1, d, dark(c, 0.12), M.Fabric)
		k:box(0, 0.4, d / 2 - 0.45, w, 3, 0.9, c, M.Fabric)
		for _, sx in { -1, 1 } do
			k:box(sx * (w / 2 - 0.4), 0.4, 0, 0.8, 2, d, c, M.Fabric)
		end
		local cw = (w - 1.7) / seats
		for i = 1, seats do
			local x = -w / 2 + 0.85 + (i - 0.5) * cw
			k:deco(x, 1.5, -0.4, cw - 0.1, 0.5, d - 1, light(c, 0.08), M.Fabric)
			k:boxAt(CFrame.new(x, 2.7, d / 2 - 1.15) * CFrame.Angles(math.rad(12), 0, 0), Vector3.new(cw - 0.15, 1.7, 0.6), light(c, 0.05), M.Fabric, DECO)
		end
		if corner then
			k:box(w / 2 - 1.6, 0.4, -d / 2 - 1.5, 3.2, 1.5, 3, dark(c, 0.05), M.Fabric)
		end
		legs(k, w, d, 0.4, 0.3, BLACK)
	end
end
local function rug(round: boolean?): (number, number) -> (K, Color3) -> ()
	return function(w, d)
		return function(k, c)
			if round then
				k:cyl(0, 0, 0, w / 2, 0.08, c, M.Fabric, DECO)
				k:cyl(0, 0.03, 0, w / 2 - 0.7, 0.07, light(c, 0.35), M.Fabric, DECO)
				k:cyl(0, 0.05, 0, w / 2 - 1.3, 0.07, c, M.Fabric, DECO)
			else
				k:deco(0, 0, 0, w, 0.08, d, c, M.Fabric)
				k:deco(0, 0.03, 0, w - 1, 0.07, d - 1, light(c, 0.35), M.Fabric)
				k:deco(0, 0.05, 0, w - 1.8, 0.07, d - 1.8, c, M.Fabric)
			end
		end
	end
end
local function plant(pot: number, h: number, kind: string): (K, Color3) -> ()
	return function(k, c)
		k:cyl(0, 0, 0, pot, pot * 1.5, c, M.Pebble)
		k:cyl(0, pot * 1.45, 0, pot * 0.85, 0.12, rgb(70, 48, 34), M.Ground, DECO)
		local leaf = rgb(74, 128, 62)
		if kind == "cactus" then
			k:cyl(0, pot * 1.5, 0, pot * 0.45, h, leaf, M.Fabric, DECO)
			k:cyl(pot * 0.7, pot * 1.5 + h * 0.4, 0, pot * 0.25, h * 0.35, leaf, M.Fabric, DECO)
		elseif kind == "palm" then
			k:cyl(0, pot * 1.5, 0, 0.16, h * 0.6, rgb(130, 98, 66), M.Wood, DECO)
			for i = 1, 7 do
				k:boxAt(CFrame.new(0, pot * 1.5 + h * 0.6, 0) * CFrame.Angles(0, i * 0.9, 0) * CFrame.Angles(math.rad(-30 + i % 3 * 18), 0, 0) * CFrame.new(0, 0, -h * 0.24), Vector3.new(0.7, 0.08, h * 0.5), light(leaf, i % 2 * 0.12), M.Grass, DECO)
			end
		else
			for i = 1, 5 do
				local a = i * 1.257
				k:ball(math.cos(a) * pot * 0.6, pot * 1.5 + h * (0.3 + i % 3 * 0.2), math.sin(a) * pot * 0.6, h * 0.24, light(leaf, i % 3 * 0.1), M.Grass, DECO)
			end
			if kind == "flower" then
				for i = 1, 5 do
					local a = i * 1.257 + 0.6
					k:ball(math.cos(a) * pot * 0.8, pot * 1.5 + h * 0.8, math.sin(a) * pot * 0.8, 0.22, i % 2 == 0 and PINK or YELLOW, M.Fabric, DECO)
				end
			end
		end
	end
end
local function picture(w: number, h: number, paint: (K, Color3) -> ()): (K, Color3) -> ()
	return function(k, c)
		k:deco(0, 0, 0.1, w, h, 0.2, c, M.Wood)
		k:deco(0, 0.2, -0.02, w - 0.4, h - 0.4, 0.1, WHITE, M.SmoothPlastic)
		paint(k, c)
	end
end
local function screenOf(k: K, x: number, y: number, z: number, w: number, h: number, glow: Color3?)
	k:deco(x, y, z, w, h, 0.25, BLACK, M.SmoothPlastic)
	k:deco(x, y + 0.12, z - 0.14, w - 0.24, h - 0.24, 0.05, glow or rgb(60, 130, 190), M.Neon)
end

------------------------------------------------------------------ 1. dormitorio
current = "dormitorio"
item("Camas", "cama_individual", "Cama individual", 250, 4, 8, 4, CLOTH, bed(4, 8, 3.6), { sleep = true, tags = "dormir" })
item("Camas", "cama_doble", "Cama doble", 480, 6, 8, 4, CLOTH, bed(6, 8, 4), { sleep = true, tags = "dormir matrimonio" })
item("Camas", "cama_rey", "Cama rey acolchada", 1200, 8, 9, 6, CLOTH, function(k, c)
	bed(7.6, 9, 3)(k, c)
	for i = -2, 2 do
		k:deco(i * 1.55, 1, 4.1, 1.5, 4.8, 0.7, dark(c, 0.1), M.Fabric)
	end
end, { sleep = true, tags = "dormir lujo" })
item("Camas", "litera", "Litera", 700, 4, 8, 9, CLOTH, function(k, c)
	legs(k, 4, 8, 9, 0.4, WALNUT)
	for _, y in { 1, 5.4 } do
		k:box(0, y, 0, 4, 0.5, 8, WALNUT, M.Wood)
		k:box(0, y + 0.5, 0, 3.6, 0.7, 7.6, c, M.Fabric)
		k:deco(0, y + 1.2, 3, 2.4, 0.4, 1.3, WHITE, M.Fabric)
	end
	for i = 1, 6 do
		k:deco(2.1, i * 1.1, -2.6, 0.2, 0.2, 1.6, OAK, M.Wood)
	end
end, { sleep = true, tags = "dormir niños" })
item("Camas", "cama_dosel", "Cama con dosel", 2200, 7, 9, 9, CLOTH, function(k, c)
	bed(6.6, 8.6, 4)(k, c)
	legs(k, 7, 9, 9, 0.35, GOLD, M.Metal)
	k:deco(0, 8.8, 0, 7, 0.3, 9, light(c, 0.3), M.Fabric)
	for _, sx in { -1, 1 } do
		k:deco(sx * 3.4, 3, 3.4, 0.2, 5.8, 1.8, light(c, 0.4), M.Fabric)
	end
end, { sleep = true, tags = "dormir princesa lujo" })
item("Armarios", "armario", "Armario de dos puertas", 380, 5, 2, 8, WOODS, cabinet(5, 8, 2, 2, 1), { tags = "ropa" })
item("Armarios", "armario_grande", "Armario de cuatro puertas", 760, 10, 2, 8, WOODS, cabinet(10, 8.4, 2, 4, 1), { tags = "ropa vestidor" })
item("Armarios", "comoda", "Cómoda", 260, 5, 2, 3, WOODS, cabinet(5, 3.4, 2, 2, 3), { surface = 3.4, tags = "cajones" })
item("Armarios", "perchero", "Perchero de ropa", 150, 5, 2, 6, METALS, function(k, c)
	for _, sx in { -1, 1 } do
		k:cyl(sx * 2.3, 0, 0, 0.12, 6, c, M.Metal)
		k:deco(sx * 2.3, 0, 0, 0.3, 0.2, 2, c, M.Metal)
	end
	k:deco(0, 5.9, 0, 4.7, 0.2, 0.2, c, M.Metal)
	for i = -3, 3 do
		k:deco(i * 0.6, 2.8, 0, 0.35, 3, 1.4, CLOTH[(i + 3) % #CLOTH + 1], M.Fabric)
	end
end, { tags = "ropa" })
item("Mesillas", "mesilla", "Mesilla de noche", 120, 2, 2, 2, WOODS, cabinet(2, 2.4, 2, 1, 2), { surface = 2.4 })
item("Mesillas", "tocador", "Tocador con espejo", 540, 5, 2, 7, { WHITE, WALNUT, PINK, BLACK }, function(k, c)
	k:box(0, 2.6, 0, 5, 0.3, 2, c, M.Wood)
	legs(k, 5, 2, 2.6, 0.3, dark(c, 0.2))
	k:deco(0, 1.8, 0, 4.4, 0.8, 1.7, light(c, 0.06), M.Wood)
	k:cyl(0, 0, 0, 0.01, 0.01, c)
	k:rod(CFrame.new(0, 5, 0.8) * CFrame.Angles(0, math.pi / 2, 0), 1.8, 0.15, c, M.Metal, DECO)
	k:rod(CFrame.new(0, 5, 0.7) * CFrame.Angles(0, math.pi / 2, 0), 1.6, 0.12, rgb(206, 224, 232), M.Glass, { CanCollide = false, CanQuery = false, CastShadow = false, Reflectance = 0.5 })
	for i = 1, 8 do
		local a = i / 8 * 6.28
		k:ball(math.cos(a) * 1.75, 5 + math.sin(a) * 1.75, 0.6, 0.14, rgb(255, 236, 190), M.Neon, DECO)
	end
end, { surface = 2.9, tags = "maquillaje espejo" })
item("Mesillas", "banco_cama", "Banco acolchado", 200, 5, 2, 2, CLOTH, function(k, c)
	legs(k, 5, 2, 1.3, 0.25, GOLD, M.Metal)
	k:box(0, 1.3, 0, 5, 0.6, 2, c, M.Fabric)
end)
item("Alfombras", "alfombra_dormitorio", "Alfombra suave", 160, 8, 6, 0, CLOTH, rug()(8, 6), RUG)

------------------------------------------------------------------ 2. cocina
current = "cocina"
local function counter(w: number, extra: ((K, Color3) -> ())?): (K, Color3) -> ()
	return function(k, c)
		cabinet(w, 3, 2.6, math.max(1, math.floor(w / 2)), 1)(k, c)
		k:box(0, 3, -0.05, w, 0.25, 2.8, rgb(214, 210, 202), M.Marble)
		if extra then
			extra(k, c)
		end
	end
end
item("Muebles bajos", "encimera", "Encimera 4", 220, 4, 3, 3, PAINT, counter(4), { surface = 3.25, tags = "mueble bajo" })
item("Muebles bajos", "encimera_larga", "Encimera 8", 420, 8, 3, 3, PAINT, counter(8), { surface = 3.25, tags = "mueble bajo" })
item("Muebles bajos", "isla", "Isla de cocina", 900, 8, 4, 3, PAINT, function(k, c)
	k:box(0, 0, 0, 7.6, 3, 3.4, c, M.Wood)
	k:box(0, 3, 0, 8, 0.3, 4, WHITE, M.Marble)
	for i = -1, 1 do
		k:deco(i * 2.4, 0.3, -1.75, 2.2, 2.4, 0.12, light(c, 0.08), M.Wood)
	end
end, { surface = 3.3, tags = "barra americana" })
item("Muebles bajos", "fregadero", "Fregadero", 350, 4, 3, 5, PAINT, counter(4, function(k)
	k:deco(0, 3.1, -0.1, 2.6, 0.18, 1.7, STEEL, M.Metal)
	k:deco(0, 3.2, -0.1, 2.2, 0.1, 1.3, GREY, M.Metal)
	k:cyl(0, 3.2, 0.9, 0.12, 1.5, STEEL, M.Metal, DECO)
	k:deco(0, 4.6, 0.4, 0.2, 0.2, 1.2, STEEL, M.Metal)
end), { tags = "agua grifo" })
item("Muebles altos", "alto_cocina", "Mueble alto", 200, 4, 1, 3, PAINT, function(k, c)
	k:deco(0, 0, 0, 4, 3, 1, c, M.Wood)
	for _, sx in { -1, 1 } do
		k:deco(sx, 0.1, -0.55, 1.9, 2.8, 0.1, light(c, 0.08), M.Wood)
		k:deco(sx * 0.25, 0.3, -0.68, 0.12, 0.8, 0.12, STEEL, M.Metal)
	end
end, wall(6.4))
item("Muebles altos", "estante_especias", "Estante de especias", 90, 4, 1, 2, WOODS, function(k, c)
	k:deco(0, 0, 0, 4, 0.2, 0.9, c, M.Wood)
	for i = -3, 3 do
		k:cyl(i * 0.52, 0.2, 0, 0.18, 0.7, ({ RED, GREEN, YELLOW, ORANGE })[(i + 3) % 4 + 1], M.Glass, DECO)
	end
end, wall(5.6, { tags = "especias" }))
item("Electrodomésticos", "nevera", "Nevera", 650, 3, 3, 8, METALS, function(k, c)
	k:box(0, 0, 0, 3, 7.6, 2.8, c, M.Metal)
	k:deco(0, 2.6, -1.44, 2.9, 0.08, 0.08, BLACK, M.Metal)
	k:deco(1.1, 3.2, -1.55, 0.16, 2.4, 0.2, dark(c, 0.3), M.Metal)
	k:deco(1.1, 0.8, -1.55, 0.16, 1.4, 0.2, dark(c, 0.3), M.Metal)
end, { tags = "frigorífico frío" })
item("Electrodomésticos", "nevera_doble", "Nevera americana", 1500, 5, 3, 8, METALS, function(k, c)
	k:box(0, 0, 0, 5, 7.8, 2.8, c, M.Metal)
	k:deco(0, 0, -1.44, 0.08, 7.8, 0.08, BLACK, M.Metal)
	for _, sx in { -1, 1 } do
		k:deco(sx * 0.35, 2.4, -1.55, 0.16, 3.4, 0.2, dark(c, 0.3), M.Metal)
	end
	screenOf(k, -1.4, 4.6, -1.4, 1.2, 1.4)
end, { tags = "frigorífico frío" })
item("Electrodomésticos", "horno", "Horno y placa", 600, 4, 3, 3, METALS, function(k, c)
	k:box(0, 0, 0, 4, 3.1, 2.6, c, M.Metal)
	k:deco(0, 0.6, -1.36, 3.2, 1.5, 0.1, BLACK, M.Glass)
	k:deco(0, 0.9, -1.4, 2.6, 0.8, 0.06, rgb(255, 130, 50), M.Neon)
	k:deco(0, 3.1, 0, 3.9, 0.12, 2.5, BLACK, M.Glass)
	for _, sx in { -1, 1 } do
		for _, sz in { -0.6, 0.6 } do
			k:cyl(sx, 3.2, sz, 0.5, 0.06, rgb(150, 40, 30), M.Neon, DECO)
		end
	end
end, { surface = 3.25, tags = "vitrocerámica cocinar" })
item("Electrodomésticos", "horno_lena", "Horno de leña para pizza", 3200, 6, 5, 9, { rgb(178, 92, 66), BEIGE, GREY }, function(k, c)
	k:box(0, 0, 0, 6, 3, 5, c, M.Brick)
	k:ball(0, 3.2, 0.2, 2.6, light(c, 0.1), M.Brick, { CanQuery = false })
	k:deco(0, 3, -2.35, 2.6, 1.9, 0.9, BLACK, M.Slate)
	local fire = k:deco(0, 3.1, -2.7, 1.8, 1, 0.3, rgb(255, 140, 40), M.Neon)
	lamp(k, fire, 16, 1.4, rgb(255, 150, 70))
	k:cyl(0, 5, 0.6, 0.7, 6, dark(c, 0.2), M.Brick, DECO)
end, { tags = "pizza fuego" })
item("Electrodomésticos", "campana", "Campana extractora", 320, 4, 2, 4, METALS, function(k, c)
	k:deco(0, 0, 0, 4, 0.8, 2, c, M.Metal)
	k:deco(0, 0.8, 0.4, 1.4, 3.2, 1.2, c, M.Metal)
	local l = k:deco(0, -0.05, 0, 2, 0.08, 0.5, rgb(255, 240, 210), M.Neon)
	lamp(k, l, 8, 0.8, rgb(255, 236, 200))
end, wall(7))
item("Electrodomésticos", "lavavajillas", "Lavavajillas", 420, 3, 3, 3, METALS, function(k, c)
	k:box(0, 0, 0, 3, 3.1, 2.6, c, M.Metal)
	k:deco(0, 2.5, -1.35, 2.7, 0.35, 0.1, BLACK, M.SmoothPlastic)
	k:deco(0, 2.2, -1.45, 2, 0.12, 0.2, dark(c, 0.3), M.Metal)
end, { surface = 3.1 })
item("Pequeños", "microondas", "Microondas", 150, 2, 1.5, 1.2, METALS, function(k, c)
	k:deco(0, 0, 0, 2, 1.2, 1.4, c, M.Metal)
	k:deco(-0.3, 0.15, -0.72, 1.2, 0.9, 0.06, BLACK, M.Glass)
	k:deco(0.7, 0.7, -0.72, 0.35, 0.2, 0.06, rgb(90, 255, 160), M.Neon)
end, TOP)
item("Pequeños", "cafetera", "Cafetera italiana", 110, 1, 1, 1.4, METALS, function(k, c)
	k:cyl(0, 0, 0, 0.4, 0.7, c, M.Metal, DECO)
	k:cyl(0, 0.7, 0, 0.34, 0.6, c, M.Metal, DECO)
	k:deco(0.5, 0.5, 0, 0.3, 0.7, 0.14, BLACK, M.SmoothPlastic)
end, TOP)
item("Pequeños", "tostadora", "Tostadora", 70, 1.5, 1, 1, PAINT, function(k, c)
	k:deco(0, 0, 0, 1.3, 0.8, 0.8, c, M.Metal)
	for _, z in { -0.18, 0.18 } do
		k:deco(0, 0.7, z, 0.8, 0.35, 0.14, rgb(214, 160, 96), M.Fabric)
	end
end, TOP)
item("Pequeños", "frutero", "Frutero", 60, 1.5, 1.5, 1, { WHITE, BLUE, OAK }, function(k, c)
	k:cyl(0, 0, 0, 0.7, 0.3, c, M.Marble, DECO)
	for i, f in { RED, GREEN, YELLOW, ORANGE } do
		k:ball(math.cos(i * 1.57) * 0.32, 0.5, math.sin(i * 1.57) * 0.32, 0.3, f, M.SmoothPlastic, DECO)
	end
end, TOP)
item("Taburetes", "taburete", "Taburete de barra", 90, 1.6, 1.6, 3, CLOTH, function(k, c)
	k:cyl(0, 0, 0, 0.7, 0.15, STEEL, M.Metal, DECO)
	k:cyl(0, 0, 0, 0.12, 2.4, STEEL, M.Metal, DECO)
	k:cyl(0, 2.4, 0, 0.8, 0.4, c, M.Fabric)
end, { seat = 2.8 })

------------------------------------------------------------------ 3. baño
current = "bano"
item("Sanitarios", "vater", "Váter", 180, 2, 3, 3, { WHITE, BLACK, PINK, TEAL }, function(k, c)
	k:box(0, 0, -0.3, 1.1, 1.2, 1.7, c, M.Marble)
	k:cyl(0, 1.2, -0.5, 0.85, 0.35, c, M.Marble, DECO)
	k:cyl(0, 1.55, -0.5, 0.88, 0.1, light(c, 0.3), M.SmoothPlastic, DECO)
	k:box(0, 1.3, 0.95, 1.8, 1.6, 0.7, c, M.Marble)
end, { tags = "wc inodoro" })
item("Sanitarios", "lavabo", "Lavabo con pie", 160, 2, 2, 3, { WHITE, BLACK, PINK, TEAL }, function(k, c)
	k:cyl(0, 0, 0.2, 0.4, 2.4, c, M.Marble)
	k:box(0, 2.4, 0, 2, 0.6, 1.7, c, M.Marble)
	k:deco(0, 2.95, -0.1, 1.4, 0.08, 1, rgb(190, 220, 232), M.Glass)
	k:cyl(0, 3, 0.6, 0.08, 0.7, STEEL, M.Metal, DECO)
	k:deco(0, 3.6, 0.35, 0.14, 0.14, 0.6, STEEL, M.Metal)
end, { tags = "agua" })
item("Sanitarios", "lavabo_doble", "Mueble con dos lavabos", 620, 6, 2, 3, WOODS, function(k, c)
	cabinet(6, 2.8, 2, 4, 1)(k, c)
	k:deco(0, 2.8, 0, 6, 0.2, 2.1, WHITE, M.Marble)
	for _, sx in { -1.5, 1.5 } do
		k:cyl(sx, 2.95, -0.1, 0.75, 0.3, WHITE, M.Marble, DECO)
		k:cyl(sx, 3, 0.75, 0.08, 0.9, GOLD, M.Metal, DECO)
	end
end)
item("Bañeras y duchas", "banera", "Bañera", 700, 7, 3.5, 2.6, { WHITE, BLACK, PINK, TEAL }, function(k, c)
	k:box(0, 0, 0, 7, 0.5, 3.5, c, M.Marble)
	for _, s in { -1, 1 } do
		k:box(0, 0.5, s * 1.55, 7, 1.9, 0.4, c, M.Marble)
		k:box(s * 3.3, 0.5, 0, 0.4, 1.9, 2.8, c, M.Marble)
	end
	k:deco(0, 1.5, 0, 6.2, 0.2, 2.8, rgb(150, 206, 226), M.Glass)
	for i = 1, 6 do
		k:ball(-2.4 + i * 0.5, 1.8, (i % 3 - 1) * 0.7, 0.35, WHITE, M.SmoothPlastic, DECO)
	end
	k:cyl(3, 2.4, 0, 0.1, 0.7, STEEL, M.Metal, DECO)
end, { tags = "agua" })
item("Bañeras y duchas", "ducha", "Ducha de cristal", 850, 4, 4, 8, METALS, function(k, c)
	k:box(0, 0, 0, 4, 0.3, 4, WHITE, M.Marble)
	k:box(-1.95, 0.3, 0, 0.1, 7.2, 4, rgb(200, 226, 236), M.Glass, { Transparency = 0.6 })
	k:box(1.95, 0.3, 0, 0.1, 7.2, 4, rgb(200, 226, 236), M.Glass, { Transparency = 0.6 })
	k:cyl(0, 0.3, 1.8, 0.1, 7, c, M.Metal, DECO)
	k:cyl(0, 7, 1, 0.8, 0.12, c, M.Metal, DECO)
	k:deco(0, 7.1, 1.4, 0.16, 0.16, 0.9, c, M.Metal)
end, { tags = "agua" })
item("Bañeras y duchas", "jacuzzi", "Jacuzzi", 3500, 8, 8, 3, { WHITE, OAK, BLACK }, function(k, c)
	k:cyl(0, 0, 0, 4, 2.6, c, if c == OAK then M.WoodPlanks else M.Marble)
	k:cyl(0, 2.4, 0, 3.4, 0.3, rgb(80, 180, 214), M.Glass, DECO)
	local glow = k:cyl(0, 2.3, 0, 2, 0.35, rgb(120, 220, 255), M.Neon, { CanCollide = false, CanQuery = false, CastShadow = false, Transparency = 0.5 })
	lamp(k, glow, 14, 1, rgb(120, 210, 255))
	for i = 1, 9 do
		k:ball(math.cos(i * 0.7) * 2.4, 2.75, math.sin(i * 0.7) * 2.4, 0.22, WHITE, M.SmoothPlastic, DECO)
	end
end, { tags = "agua lujo spa" })
item("Muebles de baño", "espejo_bano", "Espejo con luz", 180, 3, 0.5, 4, METALS, function(k, c)
	k:deco(0, 0, 0.1, 3, 4, 0.2, c, M.Metal)
	k:boxAt(CFrame.new(0, 2, -0.02), Vector3.new(2.7, 3.7, 0.1), rgb(206, 224, 232), M.Glass, { CanCollide = false, CanQuery = false, CastShadow = false, Reflectance = 0.5 })
	local l = k:deco(0, 4, -0.1, 2.6, 0.2, 0.3, rgb(255, 246, 226), M.Neon)
	lamp(k, l, 10, 0.9, rgb(255, 240, 214))
end, wall(3.8, { tags = "cristal" }))
item("Muebles de baño", "toallero", "Toallero", 70, 3, 1, 3, CLOTH, function(k, c)
	k:deco(0, 2.6, 0.1, 3, 0.14, 0.14, STEEL, M.Metal)
	k:deco(0, 0.4, 0, 2.2, 2.3, 0.25, c, M.Fabric)
end, wall(3))
item("Muebles de baño", "armario_bano", "Columna de baño", 260, 2, 2, 7, WOODS, cabinet(2, 7, 1.6, 1, 3))
item("Muebles de baño", "lavadora", "Lavadora", 480, 3, 3, 3.4, METALS, function(k, c)
	k:box(0, 0, 0, 3, 3.3, 2.7, c, M.Metal)
	k:rod(CFrame.new(0, 1.5, -1.38) * CFrame.Angles(0, math.pi / 2, 0), 1, 0.12, STEEL, M.Metal, DECO)
	k:rod(CFrame.new(0, 1.5, -1.42) * CFrame.Angles(0, math.pi / 2, 0), 0.78, 0.12, rgb(70, 110, 140), M.Glass, DECO)
	k:deco(0, 2.8, -1.38, 2.7, 0.35, 0.08, BLACK, M.SmoothPlastic)
end, { surface = 3.3, tags = "ropa" })
item("Muebles de baño", "alfombra_bano", "Alfombrilla", 40, 3, 2, 0, CLOTH, rug()(3, 2), RUG)
item("Muebles de baño", "patito", "Patito de goma", 25, 1, 1, 1, { YELLOW, PINK, BLUE }, function(k, c)
	k:ball(0, 0.4, 0, 0.42, c, M.SmoothPlastic, DECO)
	k:ball(0, 0.9, -0.24, 0.28, c, M.SmoothPlastic, DECO)
	k:deco(0, 0.8, -0.56, 0.22, 0.1, 0.2, ORANGE, M.SmoothPlastic)
end, TOP)

------------------------------------------------------------------ 4. salón
current = "salon"
item("Sofás", "sofa2", "Sofá de dos plazas", 380, 6, 3.6, 3.4, CLOTH, sofa(6, 2), { seat = 2 })
item("Sofás", "sofa3", "Sofá de tres plazas", 560, 8.4, 3.6, 3.4, CLOTH, sofa(8.4, 3), { seat = 2 })
item("Sofás", "sofa_esquina", "Sofá con chaise longue", 1300, 10, 6.6, 3.4, CLOTH, function(k, c)
	sofa(10, 3, true)(k:at(CFrame.new(0, 0, 1.5)), c)
end, { seat = 2, tags = "rinconera grande" })
item("Sofás", "sillon", "Sillón", 220, 3.6, 3.6, 3.4, CLOTH, sofa(3.6, 1), { seat = 2, tags = "butaca" })
item("Sofás", "puf", "Puf", 80, 2.4, 2.4, 1.6, CLOTH, function(k, c)
	k:cyl(0, 0, 0, 1.2, 1.4, c, M.Fabric)
	k:cyl(0, 1.4, 0, 1.05, 0.2, light(c, 0.15), M.Fabric, DECO)
end, { seat = 1.6 })
item("Tele y sonido", "tele", "Tele de pared", 700, 6, 0.6, 3.6, { BLACK }, function(k)
	screenOf(k, 0, 0, 0.1, 6, 3.6)
end, wall(4.4, { tags = "televisión pantalla" }))
item("Tele y sonido", "tele_gigante", "Tele gigante", 2600, 11, 0.6, 6, { BLACK }, function(k)
	screenOf(k, 0, 0, 0.1, 11, 6, rgb(70, 90, 200))
end, wall(3.4, { tags = "televisión pantalla cine" }))
item("Tele y sonido", "mueble_tele", "Mueble de la tele", 280, 8, 2, 2, WOODS, cabinet(8, 1.9, 2, 4, 1), { surface = 1.9 })
item("Tele y sonido", "altavoz", "Altavoz de torre", 260, 1.5, 1.6, 5, { BLACK, WALNUT, WHITE }, function(k, c)
	k:box(0, 0, 0, 1.5, 5, 1.5, c, M.Wood)
	for i, y in { 1.2, 2.6, 3.9 } do
		k:rod(CFrame.new(0, y, -0.78) * CFrame.Angles(0, math.pi / 2, 0), 0.6 - i * 0.1, 0.1, rgb(58, 58, 62), M.Fabric, DECO)
	end
end, { tags = "música" })
item("Tele y sonido", "tocadiscos", "Tocadiscos", 340, 2, 2, 0.8, WOODS, function(k, c)
	k:deco(0, 0, 0, 2, 0.4, 1.7, c, M.Wood)
	k:cyl(-0.2, 0.4, 0, 0.7, 0.08, BLACK, M.SmoothPlastic, DECO)
	k:cyl(-0.2, 0.45, 0, 0.2, 0.08, RED, M.SmoothPlastic, DECO)
	k:deco(0.7, 0.5, 0.1, 0.1, 0.1, 1, STEEL, M.Metal)
end, { mount = "top", solid = false, tags = "música" })
item("Mesas de centro", "mesa_centro", "Mesa de centro", 160, 5, 3, 1.6, WOODS, tableOf(5, 3, 1.6), { surface = 1.6 })
item("Mesas de centro", "mesa_cristal", "Mesa de cristal", 340, 5, 3, 1.6, METALS, function(k, c)
	legs(k, 5, 3, 1.4, 0.25, c, M.Metal)
	k:box(0, 1.4, 0, 5, 0.2, 3, rgb(186, 220, 228), M.Glass, { Transparency = 0.35 })
end, { surface = 1.6 })
item("Mesas de centro", "mesa_auxiliar", "Mesa auxiliar redonda", 110, 2.4, 2.4, 2, WOODS, tableOf(2.4, 2.4, 2, true), { surface = 2 })
item("Estanterías", "estanteria", "Librería", 320, 5, 1.6, 8, WOODS, shelf(5, 8, 1.6, 4, true), { tags = "libros" })
item("Estanterías", "estanteria_baja", "Estantería baja", 180, 6, 1.6, 3.2, WOODS, shelf(6, 3.2, 1.6, 2, true), { surface = 3.2, tags = "libros" })
item("Estanterías", "estante_pared", "Balda de pared", 60, 4, 1, 1.4, WOODS, function(k, c)
	k:deco(0, 0, 0, 4, 0.2, 1, c, M.Wood)
	for i, col in { RED, BLUE, YELLOW, GREEN } do
		k:deco(-1.6 + i * 0.36, 0.2, 0.1, 0.3, 1 + i % 2 * 0.2, 0.7, col, M.Fabric)
	end
	k:cyl(1.2, 0.2, 0, 0.3, 0.6, WHITE, M.Marble, DECO)
end, wall(5.4, { tags = "libros" }))
item("Chimeneas", "chimenea", "Chimenea de piedra", 1800, 6, 2.4, 12, { GREY, BEIGE, rgb(170, 90, 70) }, function(k, c)
	k:box(0, 0, 0, 6, 1, 2.4, c, M.Cobblestone)
	for _, sx in { -1, 1 } do
		k:box(sx * 2.4, 1, 0, 1.2, 3.2, 2.2, c, M.Cobblestone)
	end
	k:box(0, 1, 0.9, 3.8, 3.2, 0.4, BLACK, M.Slate)
	k:box(0, 4.2, 0, 6.4, 0.6, 2.4, WALNUT, M.Wood)
	k:box(0, 4.8, 0.5, 3.6, 7, 1.4, c, M.Cobblestone)
	for i = -1, 1 do
		k:rod(CFrame.new(i * 0.6, 1.3, 0) * CFrame.Angles(0, 0.5 + i, 0), 0.3, 2, WALNUT, M.Wood, DECO)
	end
	local fire = k:deco(0, 1.5, 0.2, 2, 1.4, 0.6, rgb(255, 130, 40), M.Neon)
	lamp(k, fire, 20, 1.6, rgb(255, 150, 80))
end, { tags = "fuego calor" })
item("Alfombras", "alfombra_salon", "Alfombra grande", 260, 12, 8, 0, CLOTH, rug()(12, 8), RUG)
item("Alfombras", "alfombra_redonda", "Alfombra redonda", 200, 8, 8, 0, CLOTH, rug(true)(8, 8), RUG)

------------------------------------------------------------------ 5. comedor
current = "comedor"
item("Mesas", "mesa_comedor", "Mesa para seis", 380, 8, 4, 3, WOODS, tableOf(8, 4, 3), { surface = 3 })
item("Mesas", "mesa_cuatro", "Mesa para cuatro", 240, 5, 4, 3, WOODS, tableOf(5, 4, 3), { surface = 3 })
item("Mesas", "mesa_redonda", "Mesa redonda", 320, 5, 5, 3, WOODS, tableOf(5, 5, 3, true), { surface = 3 })
item("Mesas", "mesa_banquete", "Mesa de banquete", 1600, 14, 5, 3, WOODS, function(k, c)
	tableOf(14, 5, 3)(k, c)
	k:deco(0, 3, 0, 13, 0.06, 1.4, RED, M.Fabric)
	k:deco(0, 0.6, 0, 11, 0.4, 0.4, dark(c, 0.3), M.Wood)
end, { surface = 3, tags = "grande lujo" })
item("Sillas", "silla", "Silla de madera", 60, 2, 2, 4, WOODS, chair(false, 2.2), { seat = 2 })
item("Sillas", "silla_tapizada", "Silla tapizada", 110, 2, 2, 4.4, CLOTH, chair(true, 2.6), { seat = 2 })
item("Sillas", "silla_colores", "Silla de colores", 80, 2, 2, 4, PAINT, function(k, c)
	legs(k, 1.8, 1.8, 1.7, 0.18, OAK)
	k:box(0, 1.7, 0, 1.9, 0.25, 1.8, c, M.SmoothPlastic)
	k:boxAt(CFrame.new(0, 2.9, 0.9) * CFrame.Angles(math.rad(-8), 0, 0), Vector3.new(1.9, 1.9, 0.2), c, M.SmoothPlastic, DECO)
end, { seat = 2 })
item("Sillas", "banco", "Banco corrido", 150, 7, 1.8, 2, WOODS, tableOf(7, 1.8, 1.9), { seat = 1.9 })
item("Aparadores", "aparador", "Aparador", 420, 7, 2, 3.4, WOODS, cabinet(7, 3.4, 2, 4, 1), { surface = 3.4 })
item("Aparadores", "vitrina", "Vitrina con vajilla", 780, 4.5, 1.8, 8, WOODS, function(k, c)
	shelf(4.5, 8, 1.8, 4, false)(k, c)
	for i = 0, 3 do
		for j = -1, 1 do
			k:cyl(j * 1.2, i * 1.95 + 0.2, 0.1, 0.35, 0.8, j == 0 and BLUE or WHITE, M.Marble, DECO)
		end
	end
	k:deco(0, 0.1, -0.86, 4.2, 7.8, 0.08, rgb(200, 226, 236), M.Glass).Transparency = 0.7
end, { tags = "platos" })
item("Aparadores", "botellero", "Botellero", 260, 3, 1.6, 5, WOODS, function(k, c)
	shelf(3, 5, 1.6, 5, false)(k, c)
	for i = 0, 4 do
		for j = -1, 1 do
			k:rod(CFrame.new(j * 0.8, i * 0.96 + 0.55, -0.1) * CFrame.Angles(0, math.pi / 2, 0), 0.26, 1.4, (i + j) % 2 == 0 and rgb(40, 84, 52) or rgb(96, 30, 40), M.Glass, DECO)
		end
	end
end)
item("Para la mesa", "servicio", "Pizza servida", 40, 2, 2, 0.4, { WHITE, BLUE, BLACK }, function(k, c)
	k:cyl(0, 0, 0, 0.95, 0.1, c, M.Marble, DECO)
	k:cyl(0, 0.1, 0, 0.8, 0.14, rgb(224, 166, 86), M.Fabric, DECO)
	k:cyl(0, 0.2, 0, 0.68, 0.08, rgb(250, 212, 110), M.Fabric, DECO)
	for i = 1, 5 do
		k:cyl(math.cos(i * 1.26) * 0.4, 0.26, math.sin(i * 1.26) * 0.4, 0.13, 0.05, RED, M.Fabric, DECO)
	end
end, TOP)
item("Para la mesa", "velas", "Candelabro", 90, 1.5, 1, 1.8, { GOLD, STEEL, BLACK }, function(k, c)
	k:cyl(0, 0, 0, 0.4, 0.14, c, M.Metal, DECO)
	k:cyl(0, 0, 0, 0.08, 1.1, c, M.Metal, DECO)
	k:deco(0, 1, 0, 1.3, 0.1, 0.1, c, M.Metal)
	for i = -1, 1 do
		k:cyl(i * 0.6, 1.1, 0, 0.1, 0.5, WHITE, M.SmoothPlastic, DECO)
		local f = k:ball(i * 0.6, 1.75, 0, 0.12, rgb(255, 190, 90), M.Neon, DECO)
		if i == 0 then
			lamp(k, f, 9, 0.8, rgb(255, 190, 110))
		end
	end
end, { mount = "top", solid = false, tags = "luz" })
item("Para la mesa", "jarron", "Jarrón con flores", 55, 1, 1, 2, PAINT, function(k, c)
	k:cyl(0, 0, 0, 0.32, 0.9, c, M.Marble, DECO)
	for i = 1, 5 do
		k:ball(math.cos(i * 1.26) * 0.34, 1.3 + i % 2 * 0.3, math.sin(i * 1.26) * 0.34, 0.24, i % 2 == 0 and PINK or YELLOW, M.Fabric, DECO)
	end
end, TOP)

------------------------------------------------------------------ 6. despacho
current = "estudio"
item("Escritorios", "escritorio", "Escritorio", 260, 6, 3, 3, WOODS, function(k, c)
	tableOf(6, 3, 3)(k, c)
	k:box(2, 0.6, 0, 1.6, 2, 2.6, light(c, 0.05), M.Wood)
end, { surface = 3 })
item("Escritorios", "escritorio_esquina", "Escritorio en L", 620, 8, 7, 3, WOODS, function(k, c)
	k:box(0, 2.7, 2, 8, 0.3, 3, c, M.Wood)
	k:box(2.5, 2.7, -1.5, 3, 0.3, 4, c, M.Wood)
	legs(k, 8, 7, 2.7, 0.3, BLACK, M.Metal)
end, { surface = 3 })
item("Escritorios", "escritorio_gamer", "Mesa gamer con luces", 1100, 7, 3, 3, { BLACK, WHITE, RED }, function(k, c)
	k:box(0, 2.7, 0, 7, 0.3, 3, c, M.Metal)
	legs(k, 7, 3, 2.7, 0.4, dark(c, 0.3), M.Metal)
	local s = k:deco(0, 2.6, -1.5, 7, 0.12, 0.12, rgb(255, 60, 220), M.Neon)
	k:deco(0, 2.6, 1.5, 7, 0.12, 0.12, rgb(60, 220, 255), M.Neon)
	lamp(k, s, 10, 0.9, rgb(220, 90, 255))
end, { surface = 3, tags = "luces led ordenador" })
item("Sillas de trabajo", "silla_oficina", "Silla de oficina", 180, 2.4, 2.4, 5, CLOTH, function(k, c)
	for i = 0, 4 do
		k:boxAt(CFrame.Angles(0, i * 1.257, 0) * CFrame.new(0, 0.25, -0.6), Vector3.new(0.2, 0.2, 1.2), BLACK, M.Metal, DECO)
	end
	k:cyl(0, 0.2, 0, 0.14, 1.5, STEEL, M.Metal, DECO)
	k:box(0, 1.7, 0, 2.1, 0.4, 2, c, M.Fabric)
	k:deco(0, 2.3, 1, 1.9, 2.6, 0.3, c, M.Fabric)
end, { seat = 2.1 })
item("Sillas de trabajo", "silla_gamer", "Silla gamer", 460, 2.6, 2.6, 6, { RED, BLUE, GREEN, PINK, YELLOW }, function(k, c)
	for i = 0, 4 do
		k:boxAt(CFrame.Angles(0, i * 1.257, 0) * CFrame.new(0, 0.25, -0.7), Vector3.new(0.24, 0.2, 1.3), BLACK, M.Metal, DECO)
	end
	k:cyl(0, 0.2, 0, 0.16, 1.5, STEEL, M.Metal, DECO)
	k:box(0, 1.7, 0, 2.3, 0.5, 2.2, BLACK, M.Fabric)
	k:deco(0, 2.2, 1.05, 2.2, 3.6, 0.45, BLACK, M.Fabric)
	for _, sx in { -1, 1 } do
		k:deco(sx * 0.95, 2.3, 0.85, 0.3, 3.4, 0.3, c, M.Fabric)
		k:deco(sx * 1.15, 2.6, -0.1, 0.25, 0.2, 1.4, c, M.SmoothPlastic)
	end
end, { seat = 2.2 })
item("Ordenadores", "ordenador", "Ordenador", 500, 3, 1.8, 2, { BLACK, WHITE }, function(k, c)
	screenOf(k, 0, 0.5, 0.4, 2.6, 1.6)
	k:deco(0, 0, 0.4, 0.9, 0.1, 0.7, c, M.SmoothPlastic)
	k:deco(0, 0, -0.5, 1.8, 0.1, 0.6, c, M.SmoothPlastic)
	k:deco(1.2, 0, -0.5, 0.3, 0.14, 0.4, c, M.SmoothPlastic)
end, { mount = "top", solid = false, tags = "pc pantalla" })
item("Ordenadores", "torre_pc", "Torre con luces", 750, 1.2, 2, 2.6, { BLACK, WHITE }, function(k, c)
	k:box(0, 0, 0, 1.2, 2.5, 2, c, M.Metal)
	for i, y in { 0.7, 1.7 } do
		k:rod(CFrame.new(0, y, -1.02) * CFrame.Angles(0, math.pi / 2, 0), 0.42, 0.08, i == 1 and rgb(255, 60, 200) or rgb(60, 200, 255), M.Neon, DECO)
	end
end, { mount = "top", tags = "pc gamer" })
item("Ordenadores", "portatil", "Portátil", 320, 1.6, 1.2, 1, METALS, function(k, c)
	k:deco(0, 0, 0, 1.5, 0.08, 1, c, M.Metal)
	k:boxAt(CFrame.new(0, 0.5, 0.55) * CFrame.Angles(math.rad(-14), 0, 0), Vector3.new(1.5, 0.95, 0.07), c, M.Metal, DECO)
	k:boxAt(CFrame.new(0, 0.5, 0.5) * CFrame.Angles(math.rad(-14), 0, 0), Vector3.new(1.36, 0.82, 0.05), rgb(80, 160, 220), M.Neon, DECO)
end, { mount = "top", solid = false, tags = "pc ordenador" })
item("Archivo", "archivador", "Archivador", 160, 2, 2, 4, METALS, cabinet(2, 4, 2, 1, 3, 0), { surface = 4 })
item("Archivo", "pizarra", "Pizarra de planes", 140, 6, 0.4, 4, { WHITE, rgb(40, 72, 56), BLACK }, function(k, c)
	k:deco(0, 0, 0.1, 6, 4, 0.2, OAK, M.Wood)
	k:deco(0, 0.2, 0, 5.6, 3.6, 0.1, c, M.SmoothPlastic)
	for i = 1, 4 do
		k:deco(-1.2 + i * 0.3, 0.6 + i * 0.6, -0.06, 2.4 - i * 0.3, 0.1, 0.03, i % 2 == 0 and RED or BLUE, M.SmoothPlastic)
	end
end, wall(4))
item("Archivo", "globo", "Globo terráqueo", 130, 1.4, 1.4, 1.8, { BLUE, GOLD }, function(k, c)
	k:cyl(0, 0, 0, 0.5, 0.14, WALNUT, M.Wood, DECO)
	k:cyl(0, 0.1, 0, 0.08, 0.4, GOLD, M.Metal, DECO)
	k:ball(0, 1.1, 0, 0.65, c, M.SmoothPlastic, DECO)
	k:ball(0.2, 1.25, -0.2, 0.5, GREEN, M.Grass, DECO)
end, TOP)
item("Archivo", "trofeo", "Trofeo de reparto", 220, 1, 1, 2, { GOLD, STEEL, rgb(180, 110, 60) }, function(k, c)
	k:deco(0, 0, 0, 0.8, 0.4, 0.8, BLACK, M.Marble)
	k:cyl(0, 0.4, 0, 0.12, 0.5, c, M.Metal, DECO)
	k:cyl(0, 0.9, 0, 0.42, 0.7, c, M.Metal, DECO)
	k:deco(0, 1, 0, 1.3, 0.4, 0.12, c, M.Metal)
end, { mount = "top", solid = false, tags = "premio copa" })

------------------------------------------------------------------ 7. juegos
current = "juegos"
item("Recreativas", "arcade", "Recreativa Pizza Rush", 1400, 3, 3, 7, { RED, BLUE, VIOLET, BLACK }, function(k, c)
	k:box(0, 0, 0.3, 3, 7, 2.2, c, M.SmoothPlastic)
	k:box(0, 2.6, -1, 2.8, 0.5, 1, BLACK, M.SmoothPlastic)
	k:boxAt(CFrame.new(0, 4.6, -0.85) * CFrame.Angles(math.rad(-10), 0, 0), Vector3.new(2.5, 2, 0.1), rgb(90, 220, 160), M.Neon, DECO)
	local sign = k:deco(0, 6, -0.9, 2.9, 0.9, 0.3, rgb(255, 200, 60), M.Neon)
	lamp(k, sign, 10, 0.8, rgb(255, 200, 120))
	k:ball(-0.7, 3.4, -1.1, 0.18, RED, M.SmoothPlastic, DECO)
	for i = 0, 2 do
		k:cyl(0.2 + i * 0.4, 3.1, -1.1, 0.13, 0.1, ({ YELLOW, GREEN, BLUE })[i + 1], M.Neon, DECO)
	end
end, { tags = "máquina videojuego" })
item("Recreativas", "pinball", "Pinball", 1900, 3, 6, 6, { RED, BLUE, BLACK }, function(k, c)
	legs(k, 2.8, 5.6, 2.4, 0.25, STEEL, M.Metal)
	k:boxAt(CFrame.new(0, 3, -0.2) * CFrame.Angles(math.rad(-6), 0, 0), Vector3.new(2.8, 1, 5.4), c, M.SmoothPlastic)
	k:boxAt(CFrame.new(0, 3.52, -0.2) * CFrame.Angles(math.rad(-6), 0, 0), Vector3.new(2.5, 0.06, 5), rgb(60, 170, 220), M.Neon, DECO)
	k:box(0, 3.4, 2.6, 2.8, 2.6, 0.5, c, M.SmoothPlastic)
	k:deco(0, 3.8, 2.3, 2.4, 1.8, 0.1, rgb(255, 180, 60), M.Neon)
end, { tags = "máquina" })
item("Mesas de juego", "billar", "Mesa de billar", 1600, 10, 6, 3, { GREEN, BLUE, RED }, function(k, c)
	legs(k, 9.6, 5.6, 2.2, 0.8, WALNUT)
	k:box(0, 2, 0, 10, 0.8, 6, WALNUT, M.Wood)
	k:deco(0, 2.8, 0, 9, 0.08, 5, c, M.Fabric)
	for i = 1, 8 do
		k:ball(1.6 + (i % 3) * 0.42, 3, (i % 4 - 1.5) * 0.42, 0.18, CLOTH[i], M.SmoothPlastic, DECO)
	end
	k:ball(-2.6, 3, 0, 0.18, WHITE, M.SmoothPlastic, DECO)
	k:rod(CFrame.new(-3.4, 3.1, 0.3) * CFrame.Angles(0, 0.1, 0), 0.06, 4, OAK, M.Wood, DECO)
end)
item("Mesas de juego", "pingpong", "Mesa de ping-pong", 700, 9, 5, 3, { BLUE, GREEN }, function(k, c)
	k:box(0, 2.6, 0, 9, 0.25, 5, c, M.SmoothPlastic)
	k:deco(0, 2.84, 0, 9, 0.03, 0.1, WHITE)
	k:deco(0, 2.85, 0, 0.1, 0.6, 5.4, WHITE, M.Fabric)
	legs(k, 7, 4.4, 2.6, 0.3, BLACK, M.Metal)
end)
item("Mesas de juego", "futbolin", "Futbolín", 850, 6, 5, 3.4, { WALNUT, RED, BLUE }, function(k, c)
	legs(k, 5, 3.2, 2, 0.5, c)
	k:box(0, 2, 0, 5.4, 1.1, 3.4, c, M.Wood)
	k:deco(0, 3.1, 0, 4.8, 0.05, 2.8, GREEN, M.Fabric)
	for i = -2, 2 do
		k:rod(CFrame.new(i, 3.3, 0) * CFrame.Angles(0, math.pi / 2, 0), 0.06, 5, STEEL, M.Metal, DECO)
		for j = -1, 1 do
			k:deco(i, 3, j * 0.8, 0.2, 0.6, 0.2, i % 2 == 0 and RED or BLUE, M.SmoothPlastic)
		end
	end
end)
item("Deporte", "canasta", "Canasta", 300, 4, 1.6, 4, { ORANGE, RED, BLACK }, function(k, c)
	k:deco(0, 0.6, 0.6, 4, 3, 0.2, WHITE, M.SmoothPlastic)
	k:deco(0, 1.2, 0.48, 1.4, 1, 0.06, c, M.SmoothPlastic)
	for i = 1, 10 do
		local a = i / 10 * 6.28
		k:boxAt(CFrame.new(math.cos(a) * 0.7, 1, -0.2 + math.sin(a) * 0.7) * CFrame.Angles(0, -a, 0), Vector3.new(0.1, 0.1, 0.5), c, M.Metal, DECO)
	end
end, wall(6.6, { tags = "baloncesto" }))
item("Deporte", "saco", "Saco de boxeo", 260, 2, 2, 9, { RED, BLACK, BLUE }, function(k, c)
	k:cyl(0, 3, 0, 0.9, 5, c, M.Fabric)
	k:cyl(0, 8, 0, 0.06, 4, STEEL, M.Metal, DECO)
end)
item("Deporte", "cinta", "Cinta de correr", 680, 3, 6, 5, { BLACK, WHITE }, function(k, c)
	k:box(0, 0, 0, 3, 0.6, 6, c, M.SmoothPlastic)
	k:deco(0, 0.6, -0.2, 2.2, 0.06, 5, rgb(50, 50, 54), M.Fabric)
	for _, sx in { -1, 1 } do
		k:deco(sx * 1.3, 0.6, 2.4, 0.2, 3.6, 0.2, STEEL, M.Metal)
	end
	screenOf(k, 0, 3.8, 2.4, 2.4, 1)
end, { tags = "gimnasio" })
item("Deporte", "pesas", "Banco de pesas", 420, 6, 5, 4, { BLACK, RED, BLUE }, function(k, c)
	k:box(0, 1.2, -0.4, 1.6, 0.4, 4.2, c, M.Fabric)
	legs(k, 1.8, 4, 1.2, 0.25, STEEL, M.Metal)
	for _, sx in { -1, 1 } do
		k:deco(sx * 1.2, 0, 1.6, 0.25, 3.4, 0.25, STEEL, M.Metal)
		k:rod(CFrame.new(sx * 2.4, 3.4, 1.6), 0.9, 0.4, BLACK, M.Metal, DECO)
	end
	k:rod(CFrame.new(0, 3.4, 1.6), 0.09, 6, STEEL, M.Metal, DECO)
end, { tags = "gimnasio" })
item("Música", "piano", "Piano de cola", 4200, 7, 8, 5, { BLACK, WHITE, WALNUT }, function(k, c)
	legs(k, 6, 6.6, 2.4, 0.5, c)
	k:box(0, 2.4, 0.6, 6.4, 1, 6.2, c, M.SmoothPlastic, { Reflectance = 0.1 })
	k:deco(0, 2.7, -2.9, 6.2, 0.3, 1, WHITE, M.SmoothPlastic)
	for i = -9, 9 do
		if i % 3 ~= 0 then
			k:deco(i * 0.32, 3, -2.7, 0.16, 0.1, 0.6, BLACK)
		end
	end
	k:boxAt(CFrame.new(-1, 5, 0.8) * CFrame.Angles(0, 0, math.rad(-38)), Vector3.new(6, 0.16, 5.8), c, M.SmoothPlastic, DECO)
end, { tags = "instrumento lujo" })
item("Música", "guitarra", "Guitarra eléctrica", 380, 2, 1, 4.4, { RED, BLUE, BLACK, YELLOW }, function(k, c)
	k:deco(0, 0, 0.3, 1.4, 0.2, 0.8, BLACK, M.Metal)
	k:boxAt(CFrame.new(0, 1.1, 0) * CFrame.Angles(math.rad(-8), 0, 0), Vector3.new(1.4, 1.7, 0.3), c, M.SmoothPlastic, DECO)
	k:boxAt(CFrame.new(0, 3, 0.25) * CFrame.Angles(math.rad(-8), 0, 0), Vector3.new(0.28, 2.4, 0.2), WALNUT, M.Wood, DECO)
end, { tags = "instrumento" })
item("Música", "bateria", "Batería", 900, 6, 5, 4, { RED, BLUE, BLACK, GOLD }, function(k, c)
	k:rod(CFrame.new(0, 1.3, -0.6) * CFrame.Angles(0, math.pi / 2, 0), 1.3, 1.6, c, M.SmoothPlastic)
	k:rod(CFrame.new(0, 1.3, -1.42) * CFrame.Angles(0, math.pi / 2, 0), 1.2, 0.06, WHITE, M.SmoothPlastic, DECO)
	for _, sx in { -1, 1 } do
		k:cyl(sx * 1, 2.7, 0, 0.65, 0.7, c, M.SmoothPlastic, DECO)
		k:cyl(sx * 2.4, 0, 0.6, 0.06, 3.6, STEEL, M.Metal, DECO)
		k:cyl(sx * 2.4, 3.6, 0.6, 0.9, 0.06, GOLD, M.Metal, DECO)
	end
	k:cyl(0, 1.4, 1.6, 0.6, 0.3, BLACK, M.Fabric)
end, { tags = "instrumento" })

------------------------------------------------------------------ 8. infantil
current = "infantil"
item("Camas infantiles", "cuna", "Cuna", 240, 3, 5, 4, { WHITE, OAK, PINK, BLUE }, function(k, c)
	k:box(0, 1, 0, 2.6, 0.6, 4.6, WHITE, M.Fabric)
	for _, sx in { -1, 1 } do
		k:deco(sx * 1.4, 3.4, 0, 0.2, 0.2, 5, c, M.Wood)
		for i = -4, 4 do
			k:deco(sx * 1.4, 0, i * 0.56, 0.14, 3.4, 0.14, c, M.Wood)
		end
	end
	for _, sz in { -1, 1 } do
		k:box(0, 0, sz * 2.4, 3, 3.8, 0.2, c, M.Wood)
	end
end, { tags = "bebé dormir" })
item("Camas infantiles", "cama_coche", "Cama coche de carreras", 1100, 5, 9, 4, { RED, BLUE, YELLOW, GREEN }, function(k, c)
	k:box(0, 0.6, 0, 5, 1.4, 9, c, M.SmoothPlastic)
	k:box(0, 1.6, 0.3, 4, 0.8, 7.4, WHITE, M.Fabric)
	k:deco(0, 2.2, -0.8, 4, 0.4, 5, light(c, 0.5), M.Fabric)
	k:deco(0, 2, 4.2, 5, 1.8, 0.4, c, M.SmoothPlastic)
	for _, sx in { -1, 1 } do
		for _, z in { -2.8, 2.8 } do
			k:rod(CFrame.new(sx * 2.5, 0.9, z), 0.9, 0.5, BLACK, M.Rubber, DECO)
			k:rod(CFrame.new(sx * 2.7, 0.9, z), 0.5, 0.2, STEEL, M.Metal, DECO)
		end
		k:ball(sx * 1.6, 1.4, -4.5, 0.4, rgb(255, 240, 190), M.Neon, DECO)
	end
end, { sleep = true, tags = "dormir" })
item("Juguetes", "oso", "Oso de peluche gigante", 300, 3, 3, 5, { rgb(170, 116, 70), PINK, WHITE }, function(k, c)
	k:ball(0, 1.4, 0, 1.4, c, M.Fabric)
	k:ball(0, 3.4, -0.1, 1, c, M.Fabric, DECO)
	k:ball(0, 3.2, -0.9, 0.4, light(c, 0.4), M.Fabric, DECO)
	for _, sx in { -1, 1 } do
		k:ball(sx * 0.75, 4.2, 0, 0.36, c, M.Fabric, DECO)
		k:ball(sx * 0.36, 3.6, -0.95, 0.12, BLACK, M.SmoothPlastic, DECO)
		k:ball(sx * 1.1, 0.6, -1.1, 0.6, c, M.Fabric, DECO)
		k:ball(sx * 1.4, 2, -0.5, 0.5, c, M.Fabric, DECO)
	end
end, { tags = "muñeco" })
item("Juguetes", "bloques", "Torre de bloques", 60, 2, 2, 3, { RED }, function(k)
	for i, c in { RED, BLUE, YELLOW, GREEN, PINK } do
		k:boxAt(CFrame.new((i % 2) * 0.3 - 0.15 + (i <= 2 and (i * 1.2 - 1.8) or 0), i <= 2 and 0.45 or (i - 2) * 0.9 + 0.45, 0) * CFrame.Angles(0, i * 0.4, 0), Vector3.new(0.9, 0.9, 0.9), c, M.SmoothPlastic, DECO)
	end
end)
item("Juguetes", "caballito", "Caballito balancín", 220, 2, 4, 4, { OAK, WHITE, PINK }, function(k, c)
	for _, sx in { -1, 1 } do
		k:boxAt(CFrame.new(sx * 0.7, 0.2, 0), Vector3.new(0.2, 0.3, 4), RED, M.Wood, DECO)
	end
	legs(k, 1.6, 2.4, 1.6, 0.25, c)
	k:box(0, 1.5, 0, 1, 1, 2.6, c, M.Wood)
	k:boxAt(CFrame.new(0, 3, -1.4) * CFrame.Angles(math.rad(24), 0, 0), Vector3.new(0.6, 1.8, 0.7), c, M.Wood, DECO)
	k:deco(0, 3.4, -1.8, 0.6, 0.6, 1.2, c, M.Wood)
end)
item("Juguetes", "tren", "Trenecito", 180, 5, 1.6, 1.4, { RED, BLUE, GREEN }, function(k, c)
	for i, col in { c, YELLOW, BLUE } do
		k:deco(-3.2 + i * 1.6, 0.3, 0, 1.3, 0.8, 0.9, col, M.SmoothPlastic)
		for _, sx in { -0.4, 0.4 } do
			k:rod(CFrame.new(-3.2 + i * 1.6 + sx, 0.25, 0) * CFrame.Angles(0, math.pi / 2, 0), 0.25, 1.1, BLACK, M.Rubber, DECO)
		end
	end
	k:cyl(-1.9, 1.1, 0, 0.16, 0.5, BLACK, M.Metal, DECO)
end)
item("Juegos grandes", "tobogan", "Tobogán", 480, 3, 8, 5, { RED, YELLOW, BLUE, PINK }, function(k, c)
	k:boxAt(CFrame.new(0, 2.2, -1.2) * CFrame.Angles(math.atan2(4, 5.4), 0, 0), Vector3.new(2, 0.3, 6.8), c, M.SmoothPlastic)
	for _, sx in { -1, 1 } do
		k:boxAt(CFrame.new(sx, 2.5, -1.2) * CFrame.Angles(math.atan2(4, 5.4), 0, 0), Vector3.new(0.2, 0.8, 6.8), dark(c, 0.15), M.SmoothPlastic, DECO)
		k:box(sx, 0, 2.4, 0.3, 5, 0.3, BLUE, M.Metal)
	end
	for i = 1, 4 do
		k:deco(0, i, 2.8 - i * 0.1, 2, 0.16, 0.3, YELLOW, M.Metal)
	end
end)
item("Juegos grandes", "tienda_india", "Tienda de campaña", 280, 5, 5, 7, { BEIGE, PINK, BLUE, GREEN }, function(k, c)
	k:cyl(0, 0, 0, 2.4, 0.1, light(c, 0.4), M.Fabric, DECO)
	for i = 0, 3 do
		k:boxAt(CFrame.Angles(0, i * math.pi / 2, 0) * CFrame.new(0, 3, 1.25) * CFrame.Angles(math.rad(-22), 0, 0), Vector3.new(if i == 2 then 0.8 else 2.6, 6.2, 0.1), if i % 2 == 0 then c else light(c, 0.25), M.Fabric, DECO)
	end
end)
item("Muebles infantiles", "mesa_dibujo", "Mesa de dibujo", 120, 4, 3, 1.8, PAINT, tableOf(4, 3, 1.8), { surface = 1.8 })
item("Muebles infantiles", "baul", "Baúl de juguetes", 150, 4, 2, 2, PAINT, function(k, c)
	k:box(0, 0, 0, 4, 1.6, 2, c, M.Wood)
	k:deco(0, 1.6, 0, 4.1, 0.3, 2.1, light(c, 0.2), M.Wood)
	k:deco(0, 1.2, -1.05, 0.5, 0.5, 0.1, GOLD, M.Metal)
end, { surface = 1.9 })
item("Muebles infantiles", "alfombra_ciudad", "Alfombra de carreteras", 140, 8, 6, 0, { GREEN, BLUE }, function(k, c)
	k:deco(0, 0, 0, 8, 0.08, 6, c, M.Fabric)
	k:deco(0, 0.04, 0, 8, 0.07, 1.2, rgb(70, 70, 74), M.Fabric)
	k:deco(1.6, 0.05, 0, 1.2, 0.07, 6, rgb(70, 70, 74), M.Fabric)
	for i = -3, 3 do
		k:deco(i * 1.1, 0.09, 0, 0.5, 0.05, 0.1, WHITE, M.Fabric)
	end
end, RUG)

------------------------------------------------------------------ 9. jardín
current = "jardin"
item("Plantas", "planta", "Planta de hoja grande", 80, 2, 2, 5, PAINT, plant(0.8, 3.6, "palm"), { tags = "maceta" })
item("Plantas", "arbusto", "Arbusto en maceta", 70, 2.4, 2.4, 4, PAINT, plant(0.9, 2.6, "bush"), { tags = "maceta" })
item("Plantas", "flores", "Maceta de flores", 50, 1.6, 1.6, 2.4, PAINT, plant(0.6, 1.6, "flower"), { mount = "top", tags = "maceta" })
item("Plantas", "cactus", "Cactus", 60, 1.6, 1.6, 3, PAINT, plant(0.6, 2.2, "cactus"), { mount = "top", tags = "maceta" })
item("Plantas", "limonero", "Limonero", 260, 4, 4, 9, { rgb(178, 98, 70), WHITE, GREY }, function(k, c)
	k:cyl(0, 0, 0, 1.4, 1.8, c, M.Pebble)
	k:cyl(0, 1.8, 0, 0.25, 3, WALNUT, M.Wood, DECO)
	for i = 1, 5 do
		local a = i * 1.257
		k:ball(math.cos(a) * 0.9, 5.6 + i % 2 * 0.8, math.sin(a) * 0.9, 1.3, rgb(76, 128, 58), M.Grass, DECO)
		k:ball(math.cos(a) * 1.9, 5.2 + i % 3 * 0.5, math.sin(a) * 1.9, 0.24, YELLOW, M.SmoothPlastic, DECO)
	end
end, { tags = "árbol fruta" })
item("Plantas", "jardinera", "Jardinera larga", 140, 6, 1.8, 3, { OAK, WHITE, GREY }, function(k, c)
	k:box(0, 0, 0, 6, 1.5, 1.8, c, M.WoodPlanks)
	for i = -3, 3 do
		k:ball(i * 0.8, 1.8, 0, 0.6, rgb(80, 134, 66), M.Grass, DECO)
		k:ball(i * 0.8 + 0.2, 2.35, -0.3, 0.2, i % 2 == 0 and PINK or WHITE, M.Fabric, DECO)
	end
end)
item("Agua", "piscina", "Piscina", 5200, 16, 10, 2, { WHITE, BEIGE, GREY }, function(k, c)
	for _, s in { -1, 1 } do
		k:box(0, 0, s * 4.5, 16, 1.6, 1, c, M.Marble)
		k:box(s * 7.5, 0, 0, 1, 1.6, 8, c, M.Marble)
	end
	k:deco(0, 0, 0, 14, 0.2, 8, rgb(90, 190, 220), M.CeramicTiles)
	k:deco(0, 1.1, 0, 14, 0.2, 8, rgb(70, 180, 220), M.Glass).Transparency = 0.3
	k:cyl(3, 1.3, 1.6, 1.2, 0.35, PINK, M.SmoothPlastic, DECO)
end, { tags = "agua nadar lujo" })
item("Agua", "fuente", "Fuente de jardín", 900, 6, 6, 5, { rgb(200, 192, 178), WHITE, GREY }, function(k, c)
	k:cyl(0, 0, 0, 3, 1.2, c, M.Marble)
	k:cyl(0, 1.1, 0, 2.6, 0.15, rgb(90, 180, 210), M.Glass, DECO)
	k:cyl(0, 0, 0, 0.5, 3.6, c, M.Marble, DECO)
	k:cyl(0, 3.4, 0, 1.4, 0.4, c, M.Marble, DECO)
	k:ball(0, 4.2, 0, 0.5, rgb(150, 214, 236), M.Glass, DECO)
end, { tags = "agua" })
item("Exterior", "barbacoa_j", "Barbacoa", 420, 4, 2.6, 4, { BLACK, RED, STEEL }, function(k, c)
	legs(k, 3, 2, 2.2, 0.2, STEEL, M.Metal)
	k:box(0, 2.2, 0, 3, 0.9, 2.2, c, M.Metal)
	local f = k:deco(0, 3.05, 0, 2.6, 0.08, 1.8, rgb(255, 110, 40), M.Neon)
	lamp(k, f, 9, 0.8, rgb(255, 140, 70))
	k:rod(CFrame.new(0, 3.3, 0), 0.2, 1.6, rgb(150, 60, 40), M.Fabric, DECO)
	k:deco(1.9, 2.9, 0, 0.9, 0.14, 2, OAK, M.Wood)
end, { tags = "cocinar fuego" })
item("Exterior", "tumbona", "Tumbona", 160, 3, 7, 2.6, CLOTH, function(k, c)
	legs(k, 2.6, 6.4, 1, 0.25, OAK)
	k:box(0, 1, -0.9, 2.6, 0.4, 4.6, c, M.Fabric)
	k:boxAt(CFrame.new(0, 1.9, 2.3) * CFrame.Angles(math.rad(-38), 0, 0), Vector3.new(2.6, 0.4, 2.8), c, M.Fabric)
end, { tags = "sol" })
item("Exterior", "sombrilla", "Sombrilla", 180, 6, 6, 8, CLOTH, function(k, c)
	k:cyl(0, 0, 0, 0.8, 0.4, GREY, M.Concrete)
	k:cyl(0, 0, 0, 0.12, 8, OAK, M.Wood, DECO)
	k:cyl(0, 7, 0, 3, 0.3, c, M.Fabric, DECO)
	k:cyl(0, 7.3, 0, 1.8, 0.4, light(c, 0.3), M.Fabric, DECO)
end, { solid = false, tags = "sol" })
item("Exterior", "columpio", "Columpio de jardín", 360, 7, 4, 7, CLOTH, function(k, c)
	for _, sx in { -1, 1 } do
		for _, sz in { -1, 1 } do
			k:boxAt(CFrame.new(sx * 3.2, 3.4, sz * 0.9) * CFrame.Angles(sz * math.rad(-14), 0, 0), Vector3.new(0.25, 7, 0.25), WHITE, M.Metal, DECO)
		end
		k:deco(sx * 2.3, 2, 0, 0.08, 4.8, 0.08, STEEL, M.Metal)
	end
	k:deco(0, 6.7, 0, 6.8, 0.25, 0.25, WHITE, M.Metal)
	k:box(0, 1.8, 0, 4.8, 0.4, 1.8, c, M.Fabric)
	k:deco(0, 2.2, 0.9, 4.8, 1.8, 0.3, c, M.Fabric)
end, { seat = 2.2 })
item("Exterior", "enanito", "Enanito de jardín", 60, 1.2, 1.2, 2.4, { RED, BLUE, GREEN }, function(k, c)
	k:cyl(0, 0, 0, 0.45, 0.9, BLUE, M.SmoothPlastic, DECO)
	k:ball(0, 1.2, 0, 0.42, rgb(240, 196, 160), M.SmoothPlastic, DECO)
	k:ball(0, 1, -0.28, 0.34, WHITE, M.SmoothPlastic, DECO)
	k:cyl(0, 1.45, 0, 0.42, 0.3, c, M.SmoothPlastic, DECO)
	k:cyl(0, 1.75, 0, 0.24, 0.6, c, M.SmoothPlastic, DECO)
end)
item("Exterior", "seto", "Seto recortado", 90, 6, 2, 3.6, { rgb(66, 112, 54) }, function(k, c)
	k:box(0, 0, 0, 6, 3.4, 1.8, c, M.Grass)
	k:deco(0, 3.4, 0, 5.7, 0.2, 1.5, light(c, 0.12), M.Grass)
end)

------------------------------------------------------------------ 10. iluminación
current = "luces"
local WARM = rgb(255, 226, 176)
local GLOW = { WARM, rgb(255, 250, 240), rgb(255, 90, 80), rgb(80, 150, 255), rgb(90, 255, 140), rgb(255, 90, 210), rgb(255, 190, 60), rgb(80, 240, 240) }
item("De techo", "bombilla", "Bombilla colgante", 60, 1.4, 1.4, 3, GLOW, function(k, c)
	k:cyl(0, -2, 0, 0.05, 2, BLACK, M.Metal, DECO)
	lamp(k, k:ball(0, -2.3, 0, 0.4, c, M.Neon, DECO), 24, 1.3, c)
end, CEILING)
item("De techo", "plafon", "Plafón redondo", 90, 3, 3, 0.6, GLOW, function(k, c)
	k:cyl(0, -0.2, 0, 1.5, 0.2, WHITE, M.Metal, DECO)
	lamp(k, k:cyl(0, -0.45, 0, 1.3, 0.25, c, M.Neon, DECO), 30, 1.5, c)
end, CEILING)
item("De techo", "arana", "Lámpara de araña", 1400, 5, 5, 4, { WARM, rgb(255, 250, 240), rgb(255, 190, 60) }, function(k, c)
	k:cyl(0, -2, 0, 0.1, 2, GOLD, M.Metal, DECO)
	k:ball(0, -2.4, 0, 0.6, GOLD, M.Metal, DECO)
	for i = 1, 8 do
		local a = i / 8 * 6.28
		k:boxAt(CFrame.new(0, -2.6, 0) * CFrame.Angles(0, a, 0) * CFrame.new(0, 0, -1), Vector3.new(0.12, 0.12, 2), GOLD, M.Metal, DECO)
		k:ball(math.sin(a) * -2, -2.3, math.cos(a) * -2, 0.24, c, M.Neon, DECO)
		k:ball(math.sin(a) * -1.4, -3.1, math.cos(a) * -1.4, 0.16, rgb(224, 240, 250), M.Glass, DECO)
	end
	lamp(k, k:ball(0, -3.1, 0, 0.3, c, M.Neon, DECO), 40, 2, c)
end, { mount = "ceiling", solid = false, tags = "lujo cristal" })
item("De techo", "disco", "Bola de discoteca", 700, 2, 2, 3, { STEEL, GOLD, PINK }, function(k, c)
	k:cyl(0, -1.4, 0, 0.05, 1.4, BLACK, M.Metal, DECO)
	k:ball(0, -2.3, 0, 0.95, c, M.Foil, { CanCollide = false, CanQuery = false, CastShadow = false, Reflectance = 0.6 })
	for i = 1, 6 do
		k:ball(math.cos(i * 1.05) * 0.95, -2.3 + (i % 3 - 1) * 0.5, math.sin(i * 1.05) * 0.95, 0.12, GLOW[i + 2] or WHITE, M.Neon, DECO)
	end
	lamp(k, k:ball(0, -3.3, 0, 0.1, rgb(255, 90, 210), M.Neon, DECO), 34, 1.6, rgb(255, 110, 220))
end, { mount = "ceiling", solid = false, tags = "fiesta música" })
item("De techo", "foco_riel", "Riel de focos", 220, 6, 1, 1, GLOW, function(k, c)
	k:deco(0, -0.2, 0, 6, 0.2, 0.3, BLACK, M.Metal)
	for i = -1, 1 do
		k:cyl(i * 2.2, -1, 0, 0.3, 0.8, BLACK, M.Metal, DECO)
		k:cyl(i * 2.2, -1.06, 0, 0.24, 0.08, c, M.Neon, DECO)
	end
	lamp(k, k:deco(0, -1.1, 0, 0.1, 0.1, 0.1, c, M.Neon), 30, 1.6, c)
end, CEILING)
item("De pie", "lampara_pie", "Lámpara de pie", 130, 2, 2, 7, GLOW, function(k, c)
	k:cyl(0, 0, 0, 0.8, 0.2, BLACK, M.Metal, DECO)
	k:cyl(0, 0, 0, 0.08, 5.4, BLACK, M.Metal, DECO)
	k:cyl(0, 5.2, 0, 0.95, 1.4, c:Lerp(WHITE, 0.4), M.Fabric, DECO)
	lamp(k, k:cyl(0, 5.1, 0, 0.7, 0.1, c, M.Neon, DECO), 22, 1.3, c)
end)
item("De pie", "lampara_arco", "Lámpara de arco", 340, 6, 2, 8, GLOW, function(k, c)
	k:cyl(2.4, 0, 0, 0.8, 0.4, BLACK, M.Marble)
	k:cyl(2.4, 0.4, 0, 0.09, 6, STEEL, M.Metal, DECO)
	k:boxAt(CFrame.new(0.4, 7.1, 0) * CFrame.Angles(0, 0, math.rad(-20)), Vector3.new(4.4, 0.16, 0.16), STEEL, M.Metal, DECO)
	k:cyl(-1.8, 6.6, 0, 0.8, 0.7, STEEL, M.Metal, DECO)
	lamp(k, k:cyl(-1.8, 6.5, 0, 0.6, 0.1, c, M.Neon, DECO), 26, 1.4, c)
end)
item("De mesa", "flexo", "Flexo", 70, 1.4, 1.4, 2.4, GLOW, function(k, c)
	k:cyl(0, 0, 0, 0.45, 0.12, BLACK, M.Metal, DECO)
	k:boxAt(CFrame.new(0, 0.8, 0.2) * CFrame.Angles(math.rad(16), 0, 0), Vector3.new(0.1, 1.5, 0.1), BLACK, M.Metal, DECO)
	k:cyl(0, 1.5, -0.2, 0.4, 0.4, BLACK, M.Metal, DECO)
	lamp(k, k:cyl(0, 1.45, -0.2, 0.32, 0.06, c, M.Neon, DECO), 12, 1, c)
end, TOP)
item("De mesa", "lampara_mesa", "Lámpara de mesilla", 60, 1.4, 1.4, 2, GLOW, function(k, c)
	k:cyl(0, 0, 0, 0.36, 0.7, WHITE, M.Marble, DECO)
	k:cyl(0, 0.8, 0, 0.62, 0.8, c:Lerp(WHITE, 0.4), M.Fabric, DECO)
	lamp(k, k:cyl(0, 0.75, 0, 0.4, 0.06, c, M.Neon, DECO), 14, 1, c)
end, TOP)
item("De mesa", "lava", "Lámpara de lava", 160, 1, 1, 2.6, { rgb(255, 80, 60), rgb(90, 255, 140), rgb(255, 90, 210), rgb(80, 150, 255) }, function(k, c)
	k:cyl(0, 0, 0, 0.4, 0.6, STEEL, M.Metal, DECO)
	k:cyl(0, 0.6, 0, 0.32, 1.5, c:Lerp(BLACK, 0.4), M.Glass, DECO)
	for i = 1, 3 do
		k:ball(0, 0.6 + i * 0.4, 0, 0.2, c, M.Neon, DECO)
	end
	lamp(k, k:cyl(0, 2.1, 0, 0.2, 0.3, STEEL, M.Metal, DECO), 12, 1, c)
end, TOP)
item("De pared", "aplique", "Aplique", 70, 1, 1, 1.6, GLOW, function(k, c)
	k:deco(0, 0, 0.3, 0.6, 1, 0.2, GOLD, M.Metal)
	lamp(k, k:cyl(0, 0.2, -0.1, 0.32, 1.1, c, M.Neon, DECO), 16, 1.1, c)
end, wall(6))
item("De pared", "neon_pizza", "Neón «PIZZA»", 420, 6, 0.5, 2.4, { rgb(255, 70, 60), rgb(255, 90, 210), rgb(80, 240, 240), rgb(255, 200, 60) }, function(k, c)
	local s = k:sign(0, 0, 0.1, 6, 2.4, "PIZZA", { back = rgb(20, 18, 26), color = c, glow = true, depth = 0.2, font = Enum.Font.FredokaOne })
	lamp(k, s, 16, 1.4, c)
end, wall(5.4, { tags = "cartel letrero" }))
item("De pared", "tira_led", "Tira LED", 180, 8, 0.4, 0.4, GLOW, function(k, c)
	lamp(k, k:deco(0, 0, 0.05, 8, 0.2, 0.15, c, M.Neon), 24, 1.3, c)
end, wall(10.6, { tags = "color" }))

------------------------------------------------------------------ 11. decoración
current = "deco"
item("Cuadros", "cuadro_ciudad", "Cuadro de la ciudad", 120, 4, 0.4, 3, WOODS, picture(4, 3, function(k)
	k:deco(0, 0.2, -0.08, 3.6, 2.6, 0.03, rgb(250, 160, 110), M.SmoothPlastic)
	for i = -3, 3 do
		k:deco(i * 0.5, 0.2, -0.1, 0.4, 0.8 + (i * 5 % 4) * 0.4, 0.03, rgb(60, 50, 90), M.SmoothPlastic)
	end
end), wall(4.6))
item("Cuadros", "cuadro_moto", "Póster de moto", 90, 3, 0.4, 4, { BLACK, WHITE, RED }, picture(3, 4, function(k)
	k:deco(0, 0.2, -0.08, 2.6, 3.6, 0.03, rgb(40, 60, 110), M.SmoothPlastic)
	for _, sx in { -0.65, 0.65 } do
		k:rod(CFrame.new(sx, 1.2, -0.1) * CFrame.Angles(0, math.pi / 2, 0), 0.4, 0.04, BLACK, M.SmoothPlastic, DECO)
	end
	k:deco(0, 1.3, -0.11, 1.5, 0.5, 0.03, RED, M.SmoothPlastic)
	k:deco(0, 3, -0.11, 2, 0.35, 0.03, YELLOW, M.SmoothPlastic)
end), wall(4))
item("Cuadros", "cuadro_abstracto", "Cuadro abstracto", 160, 6, 0.4, 4, WOODS, picture(6, 4, function(k)
	for i, c in { RED, YELLOW, BLUE, TEAL, BLACK } do
		k:deco(-2.6 + i * 0.86, 0.5 + (i * 3 % 4) * 0.4, -0.08 - i * 0.01, 1.1 + i % 2 * 0.6, 1 + (i * 7 % 3) * 0.6, 0.03, c, M.SmoothPlastic)
	end
end), wall(4))
item("Cuadros", "marcos", "Pared de fotos", 110, 6, 0.4, 4, WOODS, function(k, c)
	for i, r in { { -2, 0.4, 1.4, 1.8 }, { -0.4, 0, 1.4, 1.4 }, { -0.4, 1.8, 1.4, 1.8 }, { 1.6, 0.6, 1.8, 1.4 }, { 1.4, 2.4, 1.4, 1.2 }, { -2, 2.6, 1.2, 1.2 } } do
		k:deco(r[1], r[2], 0.1, r[3], r[4], 0.16, c, M.Wood)
		k:deco(r[1], r[2] + 0.14, 0, r[3] - 0.28, r[4] - 0.28, 0.06, CLOTH[i], M.SmoothPlastic)
	end
end, wall(4, { tags = "recuerdos familia" }))
item("Espejos y relojes", "espejo", "Espejo de cuerpo entero", 180, 3, 0.5, 7, WOODS, function(k, c)
	k:deco(0, 0, 0.1, 3, 7, 0.2, c, M.Wood)
	k:boxAt(CFrame.new(0, 3.5, -0.03), Vector3.new(2.6, 6.6, 0.1), rgb(206, 224, 232), M.Glass, { CanCollide = false, CanQuery = false, CastShadow = false, Reflectance = 0.5 })
end, wall(0.8))
item("Espejos y relojes", "reloj", "Reloj de pared", 60, 2, 0.4, 2, PAINT, function(k, c)
	k:rod(CFrame.new(0, 1, 0.05) * CFrame.Angles(0, math.pi / 2, 0), 1, 0.25, c, M.SmoothPlastic, DECO)
	k:rod(CFrame.new(0, 1, -0.06) * CFrame.Angles(0, math.pi / 2, 0), 0.84, 0.06, WHITE, M.SmoothPlastic, DECO)
	k:deco(0, 1, -0.12, 0.08, 0.6, 0.04, BLACK)
	k:deco(0.2, 0.96, -0.12, 0.45, 0.08, 0.04, BLACK)
end, wall(7, { tags = "hora" }))
item("Espejos y relojes", "reloj_pie", "Reloj de pie antiguo", 650, 2, 1.6, 8, { WALNUT, OAK, BLACK }, function(k, c)
	k:box(0, 0, 0, 2, 8, 1.4, c, M.Wood)
	k:rod(CFrame.new(0, 6.6, -0.72) * CFrame.Angles(0, math.pi / 2, 0), 0.75, 0.1, rgb(246, 236, 206), M.SmoothPlastic, DECO)
	k:deco(0, 1.4, -0.72, 1.2, 3.8, 0.06, rgb(60, 50, 44), M.Glass)
	k:deco(0, 2.6, -0.78, 0.1, 2.4, 0.05, GOLD, M.Metal)
	k:ball(0, 2.4, -0.8, 0.3, GOLD, M.Metal, DECO)
end, { tags = "hora" })
item("Telas", "cortinas", "Cortinas", 140, 7, 0.6, 9, CLOTH, function(k, c)
	k:deco(0, 8.8, 0, 7, 0.16, 0.2, GOLD, M.Metal)
	for _, sx in { -1, 1 } do
		for i = 0, 3 do
			k:deco(sx * (1.6 + i * 0.52), 0, (i % 2) * 0.12, 0.5, 8.8, 0.24, if i % 2 == 0 then c else dark(c, 0.08), M.Fabric)
		end
	end
end, wall(1.2, { tags = "ventana" }))
item("Telas", "bandera", "Bandera de carreras", 60, 4, 0.4, 3, { BLACK, RED, BLUE }, function(k, c)
	for i = 0, 5 do
		for j = 0, 3 do
			k:deco(-1.67 + i * 0.67, j * 0.7, 0.1, 0.67, 0.7, 0.08, if (i + j) % 2 == 0 then c else WHITE, M.Fabric)
		end
	end
end, wall(5))
item("Telas", "alfombra_pizza", "Alfombra de pizza", 320, 7, 7, 0, { rgb(250, 206, 96) }, function(k, c)
	k:cyl(0, 0, 0, 3.5, 0.08, rgb(204, 146, 78), M.Fabric, DECO)
	k:cyl(0, 0.03, 0, 3, 0.08, c, M.Fabric, DECO)
	for i = 1, 8 do
		k:cyl(math.cos(i * 0.9) * (1.2 + i % 3 * 0.6), 0.06, math.sin(i * 0.9) * (1.2 + i % 3 * 0.6), 0.45, 0.07, RED, M.Fabric, DECO)
	end
end, RUG)
item("Esculturas", "estatua", "Estatua clásica", 900, 2.4, 2.4, 8, { WHITE, GOLD, BLACK }, function(k, c)
	k:box(0, 0, 0, 2.4, 2, 2.4, GREY, M.Marble)
	k:cyl(0, 2, 0, 0.7, 3.4, c, M.Marble)
	k:deco(0, 4.6, 0, 1.9, 1, 0.9, c, M.Marble)
	k:ball(0, 6.2, 0, 0.6, c, M.Marble, DECO)
	k:deco(1, 3.2, 0, 0.4, 1.8, 0.5, c, M.Marble)
	k:boxAt(CFrame.new(-1.2, 5.8, 0) * CFrame.Angles(0, 0, 0.5), Vector3.new(0.4, 1.8, 0.4), c, M.Marble, DECO)
	k:cyl(-1.6, 6.7, 0, 0.8, 0.14, rgb(250, 206, 96), M.Marble, DECO)
end, { tags = "lujo arte" })
item("Esculturas", "escultura_moderna", "Escultura moderna", 480, 2, 2, 5, PAINT, function(k, c)
	k:box(0, 0, 0, 2, 1, 2, BLACK, M.Marble)
	for i = 0, 3 do
		k:boxAt(CFrame.new(0, 1.6 + i * 0.95, 0) * CFrame.Angles(0.3, i * 0.6, 0.3), Vector3.new(1.4 - i * 0.2, 0.9, 1.4 - i * 0.2), if i % 2 == 0 then c else light(c, 0.3), M.Metal, DECO)
	end
end, { tags = "arte" })
item("Esculturas", "acuario", "Acuario", 1200, 6, 2.4, 6, { BLACK, OAK, WHITE }, function(k, c)
	k:box(0, 0, 0, 6, 2.4, 2.4, c, M.Wood)
	k:box(0, 2.4, 0, 6, 3, 2.4, rgb(90, 180, 220), M.Glass, { Transparency = 0.45 })
	k:deco(0, 2.42, 0, 5.8, 0.3, 2.2, BEIGE, M.Sand)
	for i, f in { ORANGE, YELLOW, RED, WHITE, ORANGE } do
		k:deco(-2.4 + i * 0.8, 3 + (i * 3 % 4) * 0.5, (i % 3 - 1) * 0.6, 0.5, 0.3, 0.14, f, M.SmoothPlastic)
	end
	for i = -2, 2 do
		k:deco(i * 1.1, 2.7, 0.7, 0.2, 1.2 + i % 2 * 0.5, 0.2, GREEN, M.Grass)
	end
	lamp(k, k:deco(0, 5.4, 0, 6, 0.2, 2.4, BLACK, M.Metal), 14, 1.1, rgb(130, 210, 255))
end, { tags = "peces agua" })

------------------------------------------------------------------ 12. paredes y puertas
current = "obra"
local WALLC = { WHITE, BEIGE, GREY, rgb(196, 214, 206), rgb(226, 190, 176), rgb(178, 92, 66), rgb(90, 104, 128), BLACK }
local H = HomeCatalog.LEVEL_HEIGHT - 0.6
item("Tabiques", "tabique4", "Tabique 4", 60, 4, 0.6, H, WALLC, function(k, c)
	k:box(0, 0, 0, 4, H, 0.5, c, M.Plaster)
end, { tags = "pared muro" })
item("Tabiques", "tabique8", "Tabique 8", 110, 8, 0.6, H, WALLC, function(k, c)
	k:box(0, 0, 0, 8, H, 0.5, c, M.Plaster)
end, { tags = "pared muro" })
item("Tabiques", "tabique12", "Tabique 12", 150, 12, 0.6, H, WALLC, function(k, c)
	k:box(0, 0, 0, 12, H, 0.5, c, M.Plaster)
end, { tags = "pared muro" })
item("Tabiques", "tabique_ladrillo", "Tabique de ladrillo 8", 180, 8, 0.8, H, { rgb(178, 92, 66), GREY, WHITE }, function(k, c)
	k:box(0, 0, 0, 8, H, 0.7, c, M.Brick)
end, { tags = "pared muro" })
item("Tabiques", "murete", "Media pared 6", 70, 6, 0.8, 3.4, WALLC, function(k, c)
	k:box(0, 0, 0, 6, 3.2, 0.6, c, M.Plaster)
	k:deco(0, 3.2, 0, 6.2, 0.25, 0.9, OAK, M.Wood)
end, { surface = 3.45, tags = "pared muro barra" })
item("Tabiques", "pared_cristal", "Pared de cristal 8", 320, 8, 0.6, H, METALS, function(k, c)
	for _, x in { -3.9, 0, 3.9 } do
		k:box(x, 0, 0, 0.25, H, 0.3, c, M.Metal)
	end
	k:deco(0, H - 0.25, 0, 8, 0.25, 0.3, c, M.Metal)
	k:box(0, 0, 0, 7.8, H - 0.2, 0.12, rgb(196, 224, 234), M.Glass, { Transparency = 0.6 })
end, { tags = "muro ventana" })
item("Puertas", "puerta", "Pared con puerta", 160, 6, 0.6, H, WALLC, function(k, c)
	for _, sx in { -1, 1 } do
		k:box(sx * 2.45, 0, 0, 1.1, H, 0.5, c, M.Plaster)
		k:deco(sx * 1.85, 0, 0, 0.2, 7.6, 0.7, WALNUT, M.Wood)
	end
	k:box(0, 7.6, 0, 3.8, H - 7.6, 0.5, c, M.Plaster)
	k:deco(0, 7.4, 0, 3.8, 0.2, 0.7, WALNUT, M.Wood)
	k:boxAt(CFrame.new(-1.75, 3.7, -1.7), Vector3.new(0.2, 7.3, 3.4), WALNUT, M.WoodPlanks, DECO)
end, { tags = "paso" })
item("Puertas", "arco", "Pared con arco", 190, 8, 0.8, H, WALLC, function(k, c)
	for _, sx in { -1, 1 } do
		k:box(sx * 3.2, 0, 0, 1.6, H, 0.7, c, M.Plaster)
		k:boxAt(CFrame.new(sx * 1.9, 7.6, 0) * CFrame.Angles(0, 0, sx * math.rad(-45)), Vector3.new(0.9, 2, 0.7), c, M.Plaster, DECO)
	end
	k:box(0, 8.2, 0, 4.8, H - 8.2, 0.7, c, M.Plaster)
end, { tags = "paso" })
item("Puertas", "corredera", "Puerta corredera de cristal", 340, 8, 0.6, H, METALS, function(k, c)
	k:box(0, 8, 0, 8, H - 8, 0.5, WHITE, M.Plaster)
	k:box(-2, 0, 0, 3.9, 8, 0.12, rgb(196, 224, 234), M.Glass, { Transparency = 0.55 })
	for _, x in { -3.9, -0.1, 3.9 } do
		k:box(x, 0, 0, 0.2, 8, 0.3, c, M.Metal)
	end
end, { tags = "paso" })
item("Columnas", "columna", "Columna clásica", 220, 2, 2, H, { WHITE, BEIGE, GREY, GOLD }, function(k, c)
	k:box(0, 0, 0, 2, 0.6, 2, c, M.Marble)
	k:cyl(0, 0.6, 0, 0.75, H - 1.2, c, M.Marble)
	k:box(0, H - 0.6, 0, 2, 0.6, 2, c, M.Marble)
end, { tags = "pilar" })
item("Columnas", "viga", "Columna de madera", 90, 1, 1, H, WOODS, function(k, c)
	k:box(0, 0, 0, 0.9, H, 0.9, c, M.Wood)
end, { tags = "pilar" })
item("Columnas", "biombo", "Biombo", 160, 6, 1.4, 6.4, { WHITE, WALNUT, PINK, TEAL }, function(k, c)
	for i = -1, 1 do
		k:boxAt(CFrame.new(i * 1.95, 3.2, 0) * CFrame.Angles(0, (if i % 2 == 0 then 1 else -1) * 0.3, 0), Vector3.new(1.95, 6.2, 0.15), c, M.Fabric)
	end
end, { tags = "separador" })
item("Barandillas", "barandilla", "Barandilla 6", 80, 6, 0.4, 3.2, METALS, function(k, c)
	k:deco(0, 3, 0, 6, 0.2, 0.3, c, M.Metal)
	k:box(0, 0, 0, 6, 3, 0.1, c, M.Metal, { Transparency = 1 })
	for i = -5, 5 do
		k:deco(i * 0.58, 0, 0, 0.12, 3, 0.12, c, M.Metal)
	end
end)

------------------------------------------------------------------ acabados por planta
export type Finish = { id: string, name: string, price: number, color: Color3, material: Enum.Material }
local function finish(id: string, name: string, price: number, color: Color3, material: Enum.Material): Finish
	return { id = id, name = name, price = price, color = color, material = material }
end
HomeCatalog.FINISHES = {
	wall = {
		finish("blanco", "Yeso blanco", 0, rgb(240, 236, 228), M.Plaster), finish("crema", "Crema", 0, rgb(236, 220, 190), M.Plaster),
		finish("gris", "Gris moderno", 150, rgb(160, 164, 170), M.Plaster), finish("azul", "Azul noche", 200, rgb(54, 76, 116), M.Plaster),
		finish("verde", "Verde salvia", 200, rgb(150, 172, 146), M.Plaster), finish("rosa", "Rosa palo", 200, rgb(232, 186, 186), M.Plaster),
		finish("pepperoni", "Rojo Pepperoni", 250, rgb(170, 48, 40), M.Plaster), finish("ladrillo", "Ladrillo visto", 400, rgb(170, 92, 68), M.Brick),
		finish("piedra", "Piedra rústica", 500, rgb(152, 146, 136), M.Cobblestone), finish("madera", "Panel de madera", 600, rgb(168, 122, 80), M.WoodPlanks),
		finish("hormigon", "Hormigón industrial", 450, rgb(146, 146, 144), M.Concrete), finish("azulejo", "Azulejo blanco", 550, rgb(226, 236, 238), M.CeramicTiles),
		finish("negro", "Negro elegante", 700, rgb(38, 38, 44), M.Plaster), finish("marmol", "Mármol", 1500, rgb(236, 232, 226), M.Marble),
	},
	floor = {
		finish("roble", "Parqué de roble", 0, rgb(182, 138, 92), M.WoodPlanks), finish("baldosa", "Baldosa clara", 0, rgb(218, 212, 200), M.CeramicTiles),
		finish("nogal", "Tarima de nogal", 300, rgb(110, 74, 50), M.WoodPlanks), finish("gris", "Tarima gris", 300, rgb(150, 146, 140), M.WoodPlanks),
		finish("hormigon", "Hormigón pulido", 250, rgb(150, 150, 148), M.Concrete), finish("moqueta", "Moqueta azul", 350, rgb(70, 92, 130), M.Fabric),
		finish("moqueta_roja", "Moqueta roja", 350, rgb(150, 44, 44), M.Fabric), finish("barro", "Barro cocido", 400, rgb(184, 108, 74), M.CeramicTiles),
		finish("marmol", "Mármol blanco", 1200, rgb(238, 236, 230), M.Marble), finish("marmol_negro", "Mármol negro", 1400, rgb(44, 44, 50), M.Marble),
		finish("cesped", "Césped", 200, rgb(92, 134, 66), M.Grass), finish("oro", "Suelo de oro", 6000, rgb(236, 186, 80), M.Foil),
	},
	window = {
		finish("normal", "Ventanas clásicas", 0, WHITE, M.Wood), finish("grande", "Ventanales", 800, BLACK, M.Metal),
		finish("ninguna", "Sin ventanas", 0, WHITE, M.Plaster), finish("cristal", "Paredes de cristal", 2500, STEEL, M.Metal),
	},
} :: { [string]: { Finish } }
local finishById: { [string]: { [string]: Finish } } = {}
for slot, list in HomeCatalog.FINISHES do
	finishById[slot] = {}
	for _, f in list do
		finishById[slot][f.id] = f
	end
end
HomeCatalog.finishById = finishById

------------------------------------------------------------------ buscador
local ACCENTS = { ["á"] = "a", ["é"] = "e", ["í"] = "i", ["ó"] = "o", ["ú"] = "u", ["ü"] = "u", ["ñ"] = "n", ["Á"] = "a", ["É"] = "e", ["Í"] = "i", ["Ó"] = "o", ["Ú"] = "u", ["Ñ"] = "n" }
local function plain(text: string): string
	return string.lower((string.gsub(text, "[\195][\128-\191]", ACCENTS)))
end
HomeCatalog.plain = plain

-- Por fases: categoría (dormitorio, cocina…), después tipo (camas…) y, si se quiere, texto
function HomeCatalog.search(cat: string?, kind: string?, text: string?): { Item }
	local words = string.split(plain(text or ""), " ")
	local out = {}
	for _, it in HomeCatalog.ITEMS do
		if (not cat or it.cat == cat) and (not kind or it.kind == kind) then
			local hay = plain(`{it.name} {it.kind} {it.tags} {catById[it.cat].name}`)
			local all = true
			for _, w in words do
				-- «camas» también encuentra «cama»
				local stem = if #w > 3 then (string.gsub(w, "e?s$", "")) else w
				all = all and string.find(hay, stem, 1, true) ~= nil
			end
			if all then
				table.insert(out, it)
			end
		end
	end
	return out
end

return HomeCatalog
