--!strict
-- Reglas de la casa: medidas, escalera, qué cabe y dónde. Las usan el servidor (para validar)
-- y el cliente (para pintar el fantasma en verde o en rojo).
local Estate = require(script.Parent.Parent.Game.Estate)
local HomeCatalog = require(script.Parent.HomeCatalog)

local HomeRules = {}

-- p: planta (0 es el jardín de la entrada); x, z: centro en studs desde el centro de la casa; y: altura si va sobre un mueble; r: cuartos de vuelta; c: color
export type Placement = { n: number?, i: string, p: number, x: number, z: number, y: number?, r: number, c: number }
export type Home = { floors: number, next: number, wall: { [string]: string }, floor: { [string]: string }, window: { [string]: string }, items: { Placement } }

HomeRules.MAX_ITEMS = 150
HomeRules.STAIR_W = 6
HomeRules.STAIR_L = 16
HomeRules.GARDEN = 28 -- fondo del jardín, delante de la fachada; mismo ancho que la casa

-- Lugar de la casa de cada jugador, lejos de la ciudad
function HomeRules.origin(slot: number): CFrame
	return CFrame.new(slot * 320 - 2080, 900, -8200)
end

function HomeRules.new(houseId: string): Home
	local home: Home = { floors = 1, next = 1, wall = {}, floor = {}, window = {}, items = {} }
	-- La primera casa trae lo justo para dormir
	if houseId == Estate.DEFAULT_HOUSE then
		for _, v in {
			{ i = "cama_individual", x = -13, z = 9.5, r = 0, c = 4 }, { i = "alfombra_dormitorio", x = -6, z = 4, r = 0, c = 6 },
			{ i = "sofa2", x = 7, z = 11.5, r = 0, c = 3 }, { i = "lampara_pie", x = 13, z = 11.5, r = 0, c = 1 }, { i = "plafon", x = 0, z = 0, r = 0, c = 1 },
			{ i = "encimera", x = 13.5, z = -4, r = 3, c = 1 }, { i = "planta", x = -14, z = -11.5, r = 0, c = 2 },
			{ i = "arbusto", x = 5, z = 12, r = 0, c = 1, p = 0 }, { i = "arbusto", x = -5, z = 12, r = 0, c = 1, p = 0 },
		} :: { any } do
			table.insert(home.items, { n = home.next, i = v.i, p = v.p or 1, x = v.x, z = v.z, r = v.r, c = v.c })
			home.next += 1
		end
	end
	return home
end

export type Rect = { x0: number, z0: number, x1: number, z1: number }

-- Hueco de la escalera (junto a la pared derecha). Sube hacia +Z.
function HomeRules.stair(house: Estate.House): Rect
	return { x0 = house.w / 2 - 1 - HomeRules.STAIR_W, z0 = -house.d / 2 + 6, x1 = house.w / 2 - 1, z1 = -house.d / 2 + 6 + HomeRules.STAIR_L }
end

function HomeRules.rect(item: HomeCatalog.Item, x: number, z: number, r: number): Rect
	local w, d = item.w, item.d
	if r % 2 == 1 then
		w, d = d, w
	end
	return { x0 = x - w / 2, z0 = z - d / 2, x1 = x + w / 2, z1 = z + d / 2 }
end

local function overlap(a: Rect, b: Rect, slack: number): boolean
	return a.x0 < b.x1 - slack and a.x1 > b.x0 + slack and a.z0 < b.z1 - slack and a.z1 > b.z0 + slack
end

-- ¿Se puede poner ahí? Devuelve el motivo si no.
function HomeRules.fits(house: Estate.House, home: Home, v: Placement): (boolean, string?)
	local item = HomeCatalog.itemById[v.i]
	if not item then
		return false, "Ese mueble no existe"
	end
	if v.p < 0 or v.p > home.floors or v.p % 1 ~= 0 then
		return false, "Esa planta no está construida"
	end
	local garden = v.p == 0
	if garden and (item.mount == "wall" or item.mount == "ceiling") then
		return false, "En el jardín no hay paredes ni techo"
	end
	local depth = if garden then HomeRules.GARDEN else house.d
	if v.r % 1 ~= 0 or v.r < 0 or v.r > 3 or not item.colors[v.c] or v.x * 2 % 1 ~= 0 or v.z * 2 % 1 ~= 0 then
		return false, "Posición no válida"
	end
	local y = v.y or 0
	if y ~= 0 and (item.mount ~= "top" or y < 0 or y > 8) then
		return false, "Eso va en el suelo"
	end
	local r = HomeRules.rect(item, v.x, v.z, v.r)
	if r.x0 < -house.w / 2 - 0.01 or r.x1 > house.w / 2 + 0.01 or r.z0 < -depth / 2 - 0.01 or r.z1 > depth / 2 + 0.01 then
		return false, if garden then "Se sale del jardín" else "Se sale de la casa"
	end
	if home.floors > 1 and not garden and item.mount ~= "wall" then
		local s = HomeRules.stair(house)
		-- En la planta de arriba solo estorba el hueco; en la de abajo, los peldaños y su arranque
		if (item.mount ~= "ceiling" or v.p < home.floors) and overlap(r, { x0 = s.x0, z0 = s.z0 - 3, x1 = s.x1, z1 = s.z1 + 3 }, 0.01) then
			return false, "Tapa la escalera"
		end
	end
	if v.p == 1 and item.solid and overlap(r, { x0 = -3, z0 = -house.d / 2, x1 = 3, z1 = -house.d / 2 + 5 }, 0.01) then
		return false, "Tapa la puerta"
	end
	if garden and item.solid and overlap(r, { x0 = -2.5, z0 = -depth, x1 = 2.5, z1 = depth }, 0.01) then
		return false, "Tapa el camino de entrada"
	end
	if item.solid and item.mount == "floor" then
		for _, other in home.items do
			local o = HomeCatalog.itemById[other.i]
			if o and other.n ~= v.n and other.p == v.p and o.solid and o.mount == "floor" and not (item.seat and o.surface) and not (item.surface and o.seat) then
				if overlap(r, HomeRules.rect(o, other.x, other.z, other.r), 0.55) then
					return false, `Choca con {o.name}`
				end
			end
		end
	end
	return true, nil
end

-- Altura del mueble con tablero que haya justo debajo (para lámparas, jarrones…)
function HomeRules.surfaceAt(home: Home, p: number, x: number, z: number, ignore: number?): number
	local best = 0
	for _, other in home.items do
		local o = HomeCatalog.itemById[other.i]
		if o and o.surface and other.p == p and other.n ~= ignore then
			local r = HomeRules.rect(o, other.x, other.z, other.r)
			if x >= r.x0 and x <= r.x1 and z >= r.z0 and z <= r.z1 then
				best = math.max(best, o.surface)
			end
		end
	end
	return best
end

-- Arregla una casa guardada: descarta lo que ya no exista
function HomeRules.reconcile(houseId: string, raw: any): Home
	local house = Estate.houseById[houseId]
	local base = HomeRules.new(houseId)
	if type(raw) ~= "table" or type(raw.items) ~= "table" then
		return base
	end
	local out: Home = { floors = math.clamp(math.floor(tonumber(raw.floors) or 1), 1, house.floors), next = 1, wall = {}, floor = {}, window = {}, items = {} }
	for _, slot in { "wall", "floor", "window" } do
		if type(raw[slot]) == "table" then
			for key, id in raw[slot] do
				if type(key) == "string" and HomeCatalog.finishById[slot][id] then
					(out :: any)[slot][key] = id
				end
			end
		end
	end
	for _, v in raw.items do
		if type(v) == "table" and HomeCatalog.itemById[v.i] and #out.items < HomeRules.MAX_ITEMS then
			local item = HomeCatalog.itemById[v.i]
			local x, z, p = tonumber(v.x), tonumber(v.z), tonumber(v.p)
			if x and z and p and p >= 0 and p <= out.floors then
				table.insert(out.items, { n = out.next, i = v.i, p = p, x = x, z = z, y = tonumber(v.y), r = (tonumber(v.r) or 0) % 4, c = if item.colors[v.c] then v.c else 1 })
				out.next += 1
			end
		end
	end
	return out
end

function HomeRules.finish(home: Home, slot: string, p: number): HomeCatalog.Finish
	local list = HomeCatalog.finishById[slot]
	return list[(home :: any)[slot][`p{p}`] or ""] or HomeCatalog.FINISHES[slot][1]
end

return HomeRules
