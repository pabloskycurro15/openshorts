--!strict
-- Garaje y tiendas en el servidor: comprar, equipar, elegir moto y guardar configuraciones.
-- El cliente solo pide; aquí se comprueba propiedad, plazas y saldo.
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local ServerScriptService = game:GetService("ServerScriptService")
local Modules = ReplicatedStorage:WaitForChild("Modules")
local CharacterCatalog = require(Modules.Character.CharacterCatalog)
local CityPlan = require(Modules.World.CityPlan)
local Config = require(Modules.Game.Config)
local Economy = require(Modules.Game.Economy)
local BikeManager = require(ServerScriptService.BikeManager)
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

local character: { [string]: (any, string, any) -> (boolean, string?) } = {
	-- Primera vez: el jugador confirma lo que ha montado. Solo cuentan los rasgos gratuitos y una vez.
	create = function(profile, _, wanted: any)
		if profile.character then
			return true, nil
		end
		local new = CharacterCatalog.starter()
		for _, slot in { "skin", "hair", "hairColor", "gender" } do
			local id = if type(wanted) == "table" then wanted[slot] else nil
			local item = if type(id) == "string" then CharacterCatalog.itemById[slot][id] else nil
			if item and item.price == 0 then
				new[slot] = id
			end
		end
		profile.character = new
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
	equip = function(profile, slot, id)
		profile.character = profile.character or CharacterCatalog.starter()
		return Economy.equipItem(profile, slot, id)
	end,
}

local SHOP = { chef = true, house = true, garage = true }
local shop: { [string]: (any, string, string) -> (boolean, string?) } = {
	buy = function(profile, kind, id)
		if not (SHOP :: any)[kind] then
			return false, "Eso no se vende aquí"
		end
		return Economy.buy(profile, kind, "", id)
	end,
	hire = function(profile, _, id)
		return Economy.hire(profile, id)
	end,
	-- Casa principal: la que se abre desde el menú y a la que se vuelve al acabar el turno
	setHome = function(profile, _, id)
		if not Economy.owns(profile, "house", "", id) then
			return false, "Esa casa no es tuya"
		end
		profile.home = id
		return true, nil
	end,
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
	SecurityManager.serve("Shop", { "id", "id", "id" }, 4, 8, function(player, action: string, kind: string, id: string)
		return run(player, shop[action], kind, id)
	end)
	-- Puerta de un garaje propio en la ciudad: sacar otra moto
	SecurityManager.on("UseGarage", { "id", "id" }, 1, 3, function(player, garageId: string, bikeId: string)
		local profile = DataManager.get(player)
		local place = CityPlan.get().estates[garageId]
		local character = player.Character
		local root = character and character:FindFirstChild("HumanoidRootPart")
		if not profile or not place or not root or not root:IsA("BasePart") or player:GetAttribute("Activity") ~= "city" then
			return
		end
		if BikeManager.isMounted(player) or (root.Position - place.door.Position).Magnitude > Config.HOUSE_DISTANCE then
			return
		end
		if not Economy.owns(profile, "garage", "", garageId) or not Economy.owns(profile, "bike", "", bikeId) then
			return
		end
		profile.selectedBike = bikeId
		profile.bikes[bikeId] = Economy.loadout(profile, bikeId)
		DataManager.touch(player)
		BikeManager.spawn(player, place.park)
	end)
	SecurityManager.serve("Character", { "id", "id", "any" }, 6, 12, function(player, action: string, a: string, b: any)
		b = if b == nil then "" else b
		if type(b) ~= "string" and action ~= "create" then
			return false, "Petición no válida"
		end
		return run(player, character[action], a, b)
	end)
end

return GarageManager
