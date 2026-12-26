--!strict
-- Garaje y tiendas en el servidor: comprar, equipar, elegir moto y guardar configuraciones.
-- El cliente solo pide; aquí se comprueba propiedad, nivel y saldo.
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local ServerScriptService = game:GetService("ServerScriptService")
local Modules = ReplicatedStorage:WaitForChild("Modules")
local CharacterCatalog = require(Modules.Character.CharacterCatalog)
local Economy = require(Modules.Game.Economy)
local DataManager = require(ServerScriptService.DataManager)
local SecurityManager = require(ServerScriptService.SecurityManager)

local GarageManager = {}

local garage: { [string]: (any, string, string, string) -> (boolean, string?) } = {
	buyBike = function(profile, bikeId)
		return Economy.buy(profile, "bike", "", bikeId)
	end,
	selectBike = function(profile, bikeId)
		if not Economy.owns(profile, "bike", "", bikeId) then
			return false, "Esa moto no es tuya"
		end
		profile.selectedBike = bikeId
		profile.bikes[bikeId] = Economy.loadout(profile, bikeId)
		return true, nil
	end,
	buyPart = function(profile, bikeId, slot, id)
		local ok, reason = Economy.buy(profile, "part", slot, id)
		if ok then
			Economy.equipPart(profile, bikeId, slot, id)
		end
		return ok, reason
	end,
	equipPart = Economy.equipPart,
	savePreset = function(profile, bikeId, index)
		return Economy.savePreset(profile, bikeId, tonumber(index) or 0)
	end,
	loadPreset = function(profile, bikeId, index)
		return Economy.loadPreset(profile, bikeId, tonumber(index) or 0)
	end,
}

local character: { [string]: (any, string, string) -> (boolean, string?) } = {
	-- «¿Eres chico o chica?»: fija el modelo inicial; las prendas compradas no se pierden
	create = function(profile, gender)
		if gender ~= "chico" and gender ~= "chica" then
			return false, "Elige chico o chica"
		end
		if profile.character then
			profile.character.gender = gender
			profile.character.hair = CharacterCatalog.starter(gender).hair
		else
			profile.character = CharacterCatalog.starter(gender)
		end
		return true, nil
	end,
	buy = function(profile, slot, id)
		if not CharacterCatalog.slotById[slot] then
			return false, "Esa prenda no existe"
		end
		local ok, reason = Economy.buy(profile, "item", slot, id)
		if ok then
			Economy.equipItem(profile, slot, id)
		end
		return ok, reason
	end,
	equip = Economy.equipItem,
}

local function run(player: Player, handler: any, ...: any): (boolean, string?)
	local profile = DataManager.get(player)
	if not profile or not handler then
		return false, "Petición no válida"
	end
	local call = handler :: (...any) -> (boolean, string?)
	local ok, reason = call(profile, ...)
	if ok then
		DataManager.touch(player)
	end
	return ok, reason
end

function GarageManager.start()
	SecurityManager.serve("Garage", { "id", "id", "any", "any" }, 6, 12, function(player, action: string, bikeId: string, slot: any, id: any)
		slot = if slot == nil then "" else slot
		id = if id == nil then "" else id
		if type(slot) ~= "string" or type(id) ~= "string" then
			return false, "Petición no válida"
		end
		return run(player, garage[action], bikeId, slot, id)
	end)
	SecurityManager.serve("Character", { "id", "id", "any" }, 6, 12, function(player, action: string, a: string, b: any)
		b = if b == nil then "" else b
		if type(b) ~= "string" then
			return false, "Petición no válida"
		end
		return run(player, character[action], a, b)
	end)
end

return GarageManager
