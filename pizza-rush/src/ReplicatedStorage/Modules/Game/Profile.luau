--!strict
-- Forma de los datos guardados y su reparación al cargar.
local BikeCatalog = require(script.Parent.Parent.Bike.BikeCatalog)
local CharacterCatalog = require(script.Parent.Parent.Character.CharacterCatalog)

local HomeCatalog = require(script.Parent.Parent.Home.HomeCatalog)
local HomeRules = require(script.Parent.Parent.Home.HomeRules)
local Chefs = require(script.Parent.Chefs)
local Economy = require(script.Parent.Economy)
local Estate = require(script.Parent.Estate)

local Profile = {}
Profile.VERSION = 2

Profile.SETTINGS = { music = 0.5, effects = 0.8, quality = "auto", sensitivity = 0.5, invertY = false, shake = true, units = "kmh" }

function Profile.new(): any
	return {
		version = Profile.VERSION,
		coins = 0,
		character = nil,
		chef = Chefs.DEFAULT,
		home = Estate.DEFAULT_HOUSE,
		homes = { [Estate.DEFAULT_HOUSE] = HomeRules.new(Estate.DEFAULT_HOUSE) },
		furniture = {}, -- trastero: mueble → cuántos
		rested = false,
		owned = {},
		selectedBike = "scooter_classic",
		bikes = { scooter_classic = BikeCatalog.defaultLoadout("scooter_classic") },
		presets = {},
		stats = {},
		visited = {},
		missions = { day = 0, list = {} },
		claimed = {},
		daily = { day = 0, streak = 0 },
		settings = table.clone(Profile.SETTINGS),
		txn = {},
	}
end

local function number(v: any, fallback: number): number
	return if type(v) == "number" and v == v and v >= 0 and v < 1e12 then v else fallback
end

-- Completa campos nuevos y descarta lo que ya no exista en los catálogos
function Profile.reconcile(raw: any): any
	local base = Profile.new()
	if type(raw) ~= "table" then
		return base
	end
	for key, value in base do
		if type(raw[key]) ~= type(value) then
			raw[key] = value
		end
	end
	raw.coins = math.floor(number(raw.coins, 0))
	raw.xp = nil -- la versión 1 tenía niveles
	raw.version = Profile.VERSION
	for stat, v in raw.stats do
		raw.stats[stat] = number(v, 0)
	end
	for key, value in Profile.SETTINGS :: any do
		if type(raw.settings[key]) ~= type(value) then
			raw.settings[key] = value
		end
	end
	local function fixLoadout(bikeId: string, l: any): any
		local out = BikeCatalog.defaultLoadout(bikeId)
		if type(l) == "table" then
			for slot in out do
				if BikeCatalog.partById[slot][l[slot]] then
					out[slot] = l[slot]
				end
			end
		end
		return out
	end
	for id, l in raw.bikes do
		raw.bikes[id] = if BikeCatalog.bikeById[id] then fixLoadout(id, l) else nil
	end
	if not raw.bikes[raw.selectedBike] and not BikeCatalog.bikeById[raw.selectedBike] then
		raw.selectedBike = "scooter_classic"
	end
	if type(raw.character) == "table" then
		local out = CharacterCatalog.starter(raw.character.gender)
		for slot in out do
			if slot ~= "gender" and CharacterCatalog.valid(slot, raw.character[slot]) then
				out[slot] = raw.character[slot]
			end
		end
		raw.character = out
	else
		raw.character = nil
	end
	-- Casas, chef y trastero
	for id, home in raw.homes do
		raw.homes[id] = if Estate.houseById[id] then HomeRules.reconcile(id, home) else nil
	end
	raw.homes[Estate.DEFAULT_HOUSE] = raw.homes[Estate.DEFAULT_HOUSE] or HomeRules.new(Estate.DEFAULT_HOUSE)
	for id, count in raw.furniture do
		local n = math.floor(number(count, 0))
		raw.furniture[id] = if HomeCatalog.itemById[id] and n > 0 then math.min(n, 999) else nil
	end
	if not Economy.owns(raw, "house", "", raw.home) then
		raw.home = Estate.DEFAULT_HOUSE
	end
	if not Economy.owns(raw, "chef", "", raw.chef) then
		raw.chef = Chefs.DEFAULT
	end
	-- Quien ya tenía más motos que plazas recibe los garajes que le hagan falta
	for _, garage in Estate.GARAGES do
		local used, total = Economy.parking(raw)
		if used <= total then
			break
		end
		raw.owned[`garage:{garage.id}`] = true
	end
	return raw
end

return Profile
