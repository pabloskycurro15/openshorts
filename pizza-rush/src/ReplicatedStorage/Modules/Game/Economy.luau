--!strict
-- Reglas de monedas, niveles, recompensas y compras. Puro: recibe un perfil y lo modifica.
-- Solo el servidor lo ejecuta sobre perfiles reales; el cliente lo usa para pintar precios.
local BikeCatalog = require(script.Parent.Parent.Bike.BikeCatalog)
local CharacterCatalog = require(script.Parent.Parent.Character.CharacterCatalog)
local Config = require(script.Parent.Config)
local Progress = require(script.Parent.Progress)

local Economy = {}

Economy.MAX_LEVEL = 60
Economy.PRESETS = 3

function Economy.xpFor(level: number): number
	return 120 + (level - 1) * 70
end

-- nivel, experiencia dentro del nivel, experiencia necesaria para el siguiente
function Economy.level(xp: number): (number, number, number)
	local level = 1
	while level < Economy.MAX_LEVEL and xp >= Economy.xpFor(level) do
		xp -= Economy.xpFor(level)
		level += 1
	end
	return level, xp, Economy.xpFor(level)
end

-- Toda entrada de monedas lleva un identificador único: repetirlo no paga dos veces
function Economy.grant(profile: any, txn: string, coins: number, xp: number): boolean
	assert(coins >= 0 and xp >= 0 and coins == coins and coins < 1e6, "recompensa no válida")
	if table.find(profile.txn, txn) then
		return false
	end
	table.insert(profile.txn, txn)
	while #profile.txn > 60 do
		table.remove(profile.txn, 1)
	end
	profile.coins += math.floor(coins)
	profile.xp += math.floor(xp)
	profile.stats.coinsEarned = (profile.stats.coinsEarned or 0) + math.floor(coins)
	return true
end

export type RewardInput = { kind: string, urgent: boolean, golden: boolean, onTime: boolean, timeLeft: number, timeTotal: number, streak: number, double: boolean, stunt: number }
export type Reward = { coins: number, points: number, xp: number, lines: { { string | number } } }

function Economy.deliveryReward(r: RewardInput): Reward
	local base = Config.ORDERS[r.kind]
	local lines: { { string | number } } = {}
	local coins, points = base.coins, base.points
	if r.kind == "special" and not r.onTime then
		coins, points = Config.ORDERS.normal.coins, Config.ORDERS.normal.points
		table.insert(lines, { "Especial fuera de tiempo", coins })
	else
		table.insert(lines, { `Pedido {string.lower(base.label)}`, coins })
	end
	local function add(name: string, extra: number)
		extra = math.floor(extra)
		if extra > 0 then
			coins += extra
			table.insert(lines, { name, extra })
		end
	end
	if r.urgent and r.onTime then
		add("Urgente a tiempo", base.coins * Config.URGENT_BONUS)
		points += 60
	end
	if r.golden then
		add("¡Pizza dorada!", coins * (Config.GOLDEN_MULT - 1))
		points += 100
	end
	local streak = math.min(math.max(r.streak - 1, 0) * Config.STREAK_STEP, Config.STREAK_MAX)
	add(`Racha x{r.streak}`, coins * streak)
	points += math.floor(points * streak)
	if r.timeTotal > 0 and r.onTime then
		points += math.floor(40 * math.clamp(r.timeLeft / r.timeTotal, 0, 1))
	end
	if r.double then
		add("Doble recompensa", coins)
	end
	points += math.min(math.floor(r.stunt), Config.STUNT_POINTS_CAP)
	return { coins = coins, points = points, xp = math.floor(points / 2), lines = lines }
end

function Economy.matchReward(position: number, pizzas: number, players: number): (number, number)
	if pizzas == 0 then
		return 0, 10
	end
	local prize = if players < 2 then 60 else ({ 300, 200, 120 })[position] or 60
	return prize + pizzas * 10, 50 + pizzas * 20
end

------------------------------------------------------------------ propiedad y compras
local function entry(kind: string, slot: string, id: string): any
	if kind == "bike" then
		return BikeCatalog.bikeById[id]
	elseif kind == "part" then
		return BikeCatalog.partById[slot] and BikeCatalog.partById[slot][id]
	elseif kind == "item" then
		return CharacterCatalog.itemById[slot] and CharacterCatalog.itemById[slot][id]
	end
	return nil
end
Economy.entry = entry

local function key(kind: string, slot: string, id: string): string
	return if kind == "bike" then `bike:{id}` else `{kind}:{slot}:{id}`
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
	if Economy.level(profile.xp) < e.level then
		return `Necesitas nivel {e.level}`
	end
	if profile.coins < e.price then
		return `Te faltan {e.price - profile.coins} monedas`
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
	end
	return true, nil
end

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

return Economy
