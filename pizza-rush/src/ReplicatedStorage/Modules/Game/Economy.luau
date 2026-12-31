--!strict
-- Reglas de los pepperones: recompensas, compras y propiedad. Puro: recibe un perfil y lo modifica.
-- Solo el servidor lo ejecuta sobre perfiles reales; el cliente lo usa para pintar precios.
local BikeCatalog = require(script.Parent.Parent.Bike.BikeCatalog)
local CharacterCatalog = require(script.Parent.Parent.Character.CharacterCatalog)
local HomeCatalog = require(script.Parent.Parent.Home.HomeCatalog)
local HomeRules = require(script.Parent.Parent.Home.HomeRules)
local Chefs = require(script.Parent.Chefs)
local Config = require(script.Parent.Config)
local Estate = require(script.Parent.Estate)
local Modes = require(script.Parent.Modes)
local Pizzas = require(script.Parent.Pizzas)
local Progress = require(script.Parent.Progress)

local Economy = {}

Economy.PRESETS = 3

-- «1.250 pepperones»
function Economy.number(n: number): string
	local text = tostring(math.floor(n))
	local out = string.reverse((string.gsub(string.reverse(text), "(%d%d%d)", "%1.")))
	return (string.gsub(out, "^%.", ""))
end
function Economy.money(n: number): string
	return `{Economy.number(n)} {if n == 1 then Config.COIN.one else Config.COIN.many}`
end

-- Toda entrada de monedas lleva un identificador único: repetirlo no paga dos veces
function Economy.grant(profile: any, txn: string, coins: number): boolean
	assert(coins >= 0 and coins == coins and coins < 1e6, "recompensa no válida")
	if table.find(profile.txn, txn) then
		return false
	end
	table.insert(profile.txn, txn)
	while #profile.txn > 60 do
		table.remove(profile.txn, 1)
	end
	profile.coins += math.floor(coins)
	profile.stats.coinsEarned = (profile.stats.coinsEarned or 0) + math.floor(coins)
	return true
end

------------------------------------------------------------------ cobrar una entrega
export type RewardInput = {
	kind: string, pizza: string, chef: string, mode: string, urgent: boolean, golden: boolean, onTime: boolean,
	timeLeft: number, timeTotal: number, streak: number, double: boolean, stunt: number, tip: number,
}
export type Reward = { coins: number, points: number, tip: number, lines: { { string | number } } }

function Economy.deliveryReward(r: RewardInput): Reward
	local mode = Modes.byId[r.mode] or Modes.LIST[1]
	local pizza = Pizzas.byId[r.pizza]
	local price = Chefs.price(Chefs.byId[r.chef] or Chefs.LIST[1], pizza)
	local lines: { { string | number } } = {}
	local coins = 0
	local function add(name: string, extra: number)
		extra = math.floor(extra + 0.001)
		if extra > 0 then
			coins += extra
			table.insert(lines, { name, extra })
		end
	end
	local left = if r.timeTotal > 0 then math.clamp(r.timeLeft / r.timeTotal, 0, 1) else 0
	add(`{pizza.icon} {pizza.name}`, price)
	if r.golden then
		add("¡Pizza dorada!", price * (Config.GOLDEN_MULT - 1))
	end
	local base = Config.ORDERS[if r.kind == "special" and not r.onTime then "normal" else r.kind]
	local points = base.points
	local travel = base.coins * mode.pay * (if mode.hot then 1 + 2 * left else 1) * (if r.onTime then 1 else Config.LATE_PAY)
	add(if r.onTime then `Viaje {string.lower(base.label)}` else "Viaje (llegas tarde)", travel)
	if not r.onTime then
		points = math.floor(points * Config.LATE_PAY)
	end
	if r.urgent and r.onTime and left >= Config.URGENT_LEFT then
		add("¡Con prisa y a tiempo!", base.coins * mode.pay * Config.URGENT_BONUS)
		points += 60
	end
	if r.golden then
		points += 100
	end
	local streak = math.min(math.max(r.streak - 1, 0) * Config.STREAK_STEP, Config.STREAK_MAX)
	add(`Racha x{r.streak}`, coins * streak)
	points += math.floor(points * streak)
	if r.onTime then
		points += math.floor(60 * left)
	end
	if r.double then
		add("Doble recompensa", coins)
	end
	add("Propina del cliente", r.tip)
	points += math.min(math.floor(r.stunt), Config.STUNT_POINTS_CAP)
	return { coins = coins, points = points, tip = math.floor(r.tip), lines = lines }
end

-- Propina: unos clientes dan y otros no. Las tiradas (0–1) las hace el servidor.
function Economy.tip(mood: string, pizza: string, chef: string, rested: boolean, roll: number, amount: number): number
	local c = Chefs.byId[chef] or Chefs.LIST[1]
	local chance = (Config.TIP_CHANCE[mood] or 0) + c.tip + (if rested then Config.REST_TIP else 0)
	if roll >= chance then
		return 0
	end
	local value = Pizzas.byId[pizza].price * (0.15 + 0.5 * amount) * (if mood == "golden" then 2 else 1)
	return math.max(5, math.floor(value / 5 + 0.5) * 5)
end

-- Bonificación por acabar el turno: según el puesto o, si se juega solo, según el ritmo
function Economy.finishReward(position: number, players: number, secondsPerPizza: number): (number, number)
	local rank = position
	if players < 2 then
		rank = if secondsPerPizza <= 70 then 1 elseif secondsPerPizza <= 90 then 2 elseif secondsPerPizza <= 115 then 3 elseif secondsPerPizza <= 150 then 4 else 5
	end
	return Config.FINISH_BONUS[rank] or Config.FINISH_REST, rank
end

-- Al cerrar la partida. `team`: "win" | "lose" | "tie" | nil
function Economy.matchReward(mode: Modes.Mode, position: number, players: number, pizzas: number, finished: boolean, team: string?): number
	if pizzas == 0 then
		return 0
	end
	local coins = pizzas * 20
	if mode.endless then
		coins += if players > 1 then (Config.FINISH_BONUS[position] or Config.FINISH_REST) else math.min(1000, pizzas * 70)
	elseif not finished then
		coins += 100
	end
	if team then
		coins += if team == "win" then 600 elseif team == "tie" then 300 else 150
	end
	return coins
end

------------------------------------------------------------------ propiedad y compras
local function entry(kind: string, slot: string, id: string): any
	if kind == "bike" then
		return BikeCatalog.bikeById[id]
	elseif kind == "part" then
		return BikeCatalog.partById[slot] and BikeCatalog.partById[slot][id]
	elseif kind == "item" then
		return CharacterCatalog.itemById[slot] and CharacterCatalog.itemById[slot][id]
	elseif kind == "chef" then
		return Chefs.byId[id]
	elseif kind == "house" then
		return Estate.houseById[id]
	elseif kind == "garage" then
		return Estate.garageById[id]
	elseif kind == "finish" then
		return HomeCatalog.finishById[slot] and HomeCatalog.finishById[slot][id]
	end
	return nil
end
Economy.entry = entry

local SLOTTED = { part = true, item = true, finish = true }
local function key(kind: string, slot: string, id: string): string
	return if (SLOTTED :: any)[kind] then `{kind}:{slot}:{id}` else `{kind}:{id}`
end

function Economy.owns(profile: any, kind: string, slot: string, id: string): boolean
	local e = entry(kind, slot, id)
	if not e then
		return false
	end
	if e.achievement then
		return Progress.achieved(profile, e.achievement)
	end
	return e.price == 0 or profile.owned[key(kind, slot, id)] == true
end

function Economy.count(profile: any, kind: string): number
	local n = 0
	for _, e in (if kind == "bike" then BikeCatalog.BIKES elseif kind == "garage" then Estate.GARAGES elseif kind == "house" then Estate.HOUSES else Chefs.LIST) :: { any } do
		if Economy.owns(profile, kind, "", e.id) then
			n += 1
		end
	end
	return n
end

-- Plazas de moto que suman los garajes. La de logro no ocupa plaza.
function Economy.parking(profile: any): (number, number)
	local used = 0
	for _, b in BikeCatalog.BIKES do
		if not b.achievement and Economy.owns(profile, "bike", "", b.id) then
			used += 1
		end
	end
	return used, Economy.count(profile, "garage") * Estate.CAPACITY
end

-- Qué motos hay en cada garaje: se reparten en orden, cinco por garaje
function Economy.garages(profile: any): { [string]: { string } }
	local out: { [string]: { string } } = {}
	local open: { { string } } = {}
	for _, g in Estate.GARAGES do
		if Economy.owns(profile, "garage", "", g.id) then
			out[g.id] = {}
			table.insert(open, out[g.id])
		end
	end
	local at = 1
	for _, b in BikeCatalog.BIKES do
		if Economy.owns(profile, "bike", "", b.id) then
			while at < #open and #open[at] >= Estate.CAPACITY do
				at += 1
			end
			table.insert(open[at], b.id)
		end
	end
	return out
end

-- Motivo por el que no se puede comprar, o nil si se puede
function Economy.blocked(profile: any, kind: string, slot: string, id: string): string?
	local e = entry(kind, slot, id)
	if not e then
		return "Ese artículo no existe"
	end
	if Economy.owns(profile, kind, slot, id) then
		return "Ya es tuyo"
	end
	if e.achievement then
		return "Se desbloquea con un logro"
	end
	if kind == "bike" then
		local used, total = Economy.parking(profile)
		if used >= total then
			return `Garaje lleno ({used}/{total}): compra otro garaje`
		end
	end
	if profile.coins < e.price then
		return `Te faltan {Economy.money(e.price - profile.coins)}`
	end
	return nil
end

function Economy.buy(profile: any, kind: string, slot: string, id: string): (boolean, string?)
	local reason = Economy.blocked(profile, kind, slot, id)
	if reason then
		return false, reason
	end
	profile.coins -= entry(kind, slot, id).price
	profile.owned[key(kind, slot, id)] = true
	if kind == "bike" and not profile.bikes[id] then
		profile.bikes[id] = BikeCatalog.defaultLoadout(id)
	elseif kind == "house" then
		profile.home = id
		profile.homes[id] = profile.homes[id] or HomeRules.new(id)
	elseif kind == "chef" then
		profile.chef = id
	end
	return true, nil
end

function Economy.hire(profile: any, id: string): (boolean, string?)
	if not Economy.owns(profile, "chef", "", id) then
		return false, "Primero tienes que contratarlo"
	end
	profile.chef = id
	return true, nil
end

------------------------------------------------------------------ motos y ropa
function Economy.loadout(profile: any, bikeId: string): BikeCatalog.Loadout
	return profile.bikes[bikeId] or BikeCatalog.defaultLoadout(bikeId)
end

function Economy.equipPart(profile: any, bikeId: string, slot: string, id: string): (boolean, string?)
	if not Economy.owns(profile, "bike", "", bikeId) then
		return false, "Esa moto no es tuya"
	end
	-- La pintura de serie de cada moto siempre está disponible
	local stock = BikeCatalog.defaultLoadout(bikeId)[slot] == id
	if not stock and not Economy.owns(profile, "part", slot, id) then
		return false, "Esa pieza no es tuya"
	end
	profile.bikes[bikeId] = Economy.loadout(profile, bikeId)
	profile.bikes[bikeId][slot] = id
	return true, nil
end

function Economy.equipItem(profile: any, slot: string, id: string): (boolean, string?)
	if not profile.character then
		return false, "Primero crea tu personaje"
	end
	if not Economy.owns(profile, "item", slot, id) then
		return false, "Esa prenda no es tuya"
	end
	profile.character[slot] = id
	return true, nil
end

function Economy.savePreset(profile: any, bikeId: string, index: number): (boolean, string?)
	if not Economy.owns(profile, "bike", "", bikeId) or index < 1 or index > Economy.PRESETS or index % 1 ~= 0 then
		return false, "Configuración no válida"
	end
	profile.presets[bikeId] = profile.presets[bikeId] or {}
	profile.presets[bikeId][`p{index}`] = table.clone(Economy.loadout(profile, bikeId))
	return true, nil
end

function Economy.loadPreset(profile: any, bikeId: string, index: number): (boolean, string?)
	local saved = profile.presets[bikeId] and profile.presets[bikeId][`p{index}`]
	if not saved or not Economy.owns(profile, "bike", "", bikeId) then
		return false, "Esa configuración está vacía"
	end
	for slot, id in saved do
		Economy.equipPart(profile, bikeId, slot, id)
	end
	return true, nil
end

------------------------------------------------------------------ la casa
function Economy.home(profile: any, houseId: string): HomeRules.Home?
	if not Economy.owns(profile, "house", "", houseId) then
		return nil
	end
	profile.homes[houseId] = profile.homes[houseId] or HomeRules.new(houseId)
	return profile.homes[houseId]
end

local NOT_YOURS = "Esa casa no es tuya"

local function find(home: HomeRules.Home, n: number): (HomeRules.Placement?, number)
	for index, v in home.items do
		if v.n == n then
			return v, index
		end
	end
	return nil, 0
end

-- Coloca un mueble: usa uno guardado o, si no hay, lo compra
function Economy.placeItem(profile: any, houseId: string, v: HomeRules.Placement): (boolean, string?)
	local home = Economy.home(profile, houseId)
	if not home then
		return false, NOT_YOURS
	end
	if #home.items >= HomeRules.MAX_ITEMS then
		return false, `Máximo {HomeRules.MAX_ITEMS} muebles por casa`
	end
	local ok, reason = HomeRules.fits(Estate.houseById[houseId], home, v)
	if not ok then
		return false, reason
	end
	local stock = profile.furniture[v.i] or 0
	if stock > 0 then
		profile.furniture[v.i] = if stock > 1 then stock - 1 else nil
	else
		local price = HomeCatalog.itemById[v.i].price
		if profile.coins < price then
			return false, `Te faltan {Economy.money(price - profile.coins)}`
		end
		profile.coins -= price
	end
	table.insert(home.items, { n = home.next, i = v.i, p = v.p, x = v.x, z = v.z, y = v.y, r = v.r, c = v.c })
	home.next += 1
	return true, nil
end

function Economy.moveItem(profile: any, houseId: string, n: number, v: HomeRules.Placement): (boolean, string?)
	local home = Economy.home(profile, houseId)
	local old = home and find(home, n)
	if not home or not old then
		return false, "Ese mueble ya no está"
	end
	local new: HomeRules.Placement = { n = n, i = old.i, p = v.p, x = v.x, z = v.z, y = v.y, r = v.r, c = v.c }
	local ok, reason = HomeRules.fits(Estate.houseById[houseId], home, new)
	if not ok then
		return false, reason
	end
	old.p, old.x, old.z, old.y, old.r, old.c = new.p, new.x, new.z, new.y, new.r, new.c
	return true, nil
end

-- Guardado en el trastero: se puede volver a poner gratis en cualquier casa
function Economy.storeItem(profile: any, houseId: string, n: number): (boolean, string?)
	local home = Economy.home(profile, houseId)
	if not home then
		return false, NOT_YOURS
	end
	local old, index = find(home, n)
	if not old then
		return false, "Ese mueble ya no está"
	end
	table.remove(home.items, index)
	profile.furniture[old.i] = (profile.furniture[old.i] or 0) + 1
	return true, nil
end

function Economy.setFinish(profile: any, houseId: string, slot: string, p: number, id: string): (boolean, string?)
	local home = Economy.home(profile, houseId)
	if not home then
		return false, NOT_YOURS
	end
	if p < 1 or p > home.floors or p % 1 ~= 0 then
		return false, "Esa planta no está construida"
	end
	if not Economy.owns(profile, "finish", slot, id) then
		local ok, reason = Economy.buy(profile, "finish", slot, id)
		if not ok then
			return false, reason
		end
	end
	(home :: any)[slot][`p{p}`] = id
	return true, nil
end

function Economy.floorPrice(profile: any, houseId: string): number?
	local home, house = Economy.home(profile, houseId), Estate.houseById[houseId]
	if not home or home.floors >= house.floors then
		return nil
	end
	return Estate.FLOOR_PRICE * home.floors
end

-- Planta nueva. Lo que estorbe a la escalera pasa al trastero.
function Economy.addFloor(profile: any, houseId: string): (boolean, string?)
	local home = Economy.home(profile, houseId)
	local price = Economy.floorPrice(profile, houseId)
	if not home or not price then
		return false, "Esta casa ya no admite más plantas"
	end
	if profile.coins < price then
		return false, `Te faltan {Economy.money(price - profile.coins)}`
	end
	profile.coins -= price
	home.floors += 1
	for i = #home.items, 1, -1 do
		local v = home.items[i]
		local probe: HomeRules.Home = { floors = home.floors, next = 1, wall = {}, floor = {}, window = {}, items = {} }
		if not HomeRules.fits(Estate.houseById[houseId], probe, v) then
			Economy.storeItem(profile, houseId, v.n :: number)
		end
	end
	return true, nil
end

return Economy
