--!strict
-- Arranque del servidor. El orden importa: primero remotos y mundo, luego los gestores.
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local ServerScriptService = game:GetService("ServerScriptService")
local ServerStorage = game:GetService("ServerStorage")
local Modules = ReplicatedStorage:WaitForChild("Modules")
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

require(ServerScriptService.DataManager).start()
require(ServerScriptService.EconomyManager).start()
require(ServerScriptService.BikeManager).start()
require(ServerScriptService.CustomerManager).start()
require(ServerScriptService.GarageManager).start()
require(ServerScriptService.DeliveryManager).start()
require(ServerScriptService.WeatherManager).start()
require(ServerScriptService.PlayerManager).start(function() end)
require(ServerScriptService.MatchManager).start()
require(ServerScriptService.TrafficManager).start()

-- El relieve tarda unos segundos: se escribe con el servidor ya atendiendo
task.spawn(function()
	require(WorldBuilder.TerrainBuilder).build()
	State.set("WorldReady", true)
end)
