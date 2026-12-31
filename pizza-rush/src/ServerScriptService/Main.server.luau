--!strict
-- Arranque del servidor. El orden importa: primero remotos y mundo, luego los gestores.
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local ServerScriptService = game:GetService("ServerScriptService")
local ServerStorage = game:GetService("ServerStorage")
local Modules = ReplicatedStorage:WaitForChild("Modules")
local Boot = require(Modules.Util.Boot)
local Net = require(Modules.Game.Net)
local State = require(Modules.Game.State)

Net.init()
State.set("WorldReady", false)

local WorldBuilder = ServerStorage:WaitForChild("WorldBuilder")
local CityBuilder = require(WorldBuilder.CityBuilder)
-- La ciudad viene horneada en el lugar; si falta (sincronizando con Rojo) se genera aquí
if workspace:GetAttribute("CityVersion") ~= CityBuilder.VERSION then
	warn("[Mundo] Ciudad no horneada: generando ahora")
	CityBuilder.build(workspace)
end

-- Un gestor que falle no debe impedir que arranquen los demás
for _, name in { "DataManager", "EconomyManager", "BikeManager", "CustomerManager", "GarageManager", "DeliveryManager", "WeatherManager", "PlayerManager", "MatchManager", "HomeManager", "TrafficManager" } do
	Boot.step(name, function()
		(require :: any)(ServerScriptService:WaitForChild(name)).start()
	end)
end

-- El relieve tarda unos segundos: se escribe con el servidor ya atendiendo
task.spawn(function()
	Boot.step("TerrainBuilder", function()
		require(WorldBuilder.TerrainBuilder).build()
	end)
	State.set("WorldReady", true)
end)
