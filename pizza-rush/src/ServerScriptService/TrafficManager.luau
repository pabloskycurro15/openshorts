--!strict
-- Ejecuta el tráfico en el servidor y envía a cada jugador solo los coches que tiene cerca.
local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local RunService = game:GetService("RunService")
local ServerScriptService = game:GetService("ServerScriptService")
local Modules = ReplicatedStorage:WaitForChild("Modules")
local Config = require(Modules.Game.Config)
local Modes = require(Modules.Game.Modes)
local Net = require(Modules.Game.Net)
local RoadNetwork = require(Modules.World.RoadNetwork)
local Route = require(Modules.World.Route)
local State = require(Modules.Game.State)
local TrafficCodec = require(Modules.Traffic.TrafficCodec)
local TrafficSim = require(Modules.Traffic.TrafficSim)
local BikeManager = require(ServerScriptService.BikeManager)
local PlayerManager = require(ServerScriptService.PlayerManager)

local TrafficManager = {}
TrafficManager.STEP = 1 / 15
TrafficManager.SEND = 1 / 10
TrafficManager.RADIUS = 650
TrafficManager.sim = nil :: TrafficSim.Sim?

local function focusOf(player: Player): (Vector3?, Vector3)
	local r = BikeManager.record(player)
	if r and r.mounted then
		return r.chassis.Position, r.chassis.AssemblyLinearVelocity
	end
	local root = player.Character and player.Character:FindFirstChild("HumanoidRootPart")
	if root and root:IsA("BasePart") then
		return root.Position, root.AssemblyLinearVelocity
	end
	return nil, Vector3.zero
end

function TrafficManager.start()
	-- Margen para el modo con más tráfico
	local sim = TrafficSim.new(RoadNetwork.get(), math.floor(Config.TRAFFIC_CARS * 1.35), 7)
	TrafficManager.sim = sim
	local function blocks()
		sim:setBlocks({ closed = Route.parseList(State.get("Closed")), jams = Route.parseList(State.get("Jams")) })
	end
	State.watch("Closed", blocks)
	State.watch("Jams", blocks)
	State.watch("Mode", function(id)
		local mode = Modes.byId[id or "clasico"] or Modes.LIST[1]
		sim.target = math.floor(Config.TRAFFIC_CARS * mode.traffic)
	end)

	local filled = false
	local stepAt, sendAt = 0, 0
	RunService.Heartbeat:Connect(function(dt)
		stepAt += dt
		sendAt += dt
		if stepAt < TrafficManager.STEP then
			return
		end
		local elapsed = math.min(stepAt, 0.2)
		stepAt = 0
		local city = PlayerManager.cityPlayers()
		if #city == 0 then
			filled = false
			return -- nadie mirando: no se gasta CPU
		end
		local eyes: { Vector3 }, obstacles: { TrafficSim.Obstacle } = {}, {}
		for _, player in city do
			local p, v = focusOf(player)
			if p then
				table.insert(eyes, p)
				table.insert(obstacles, { pos = p, vel = v })
			end
			-- La moto aparcada también ocupa sitio
			local r = BikeManager.record(player)
			if r and not r.mounted then
				table.insert(obstacles, { pos = r.chassis.Position, vel = Vector3.zero })
			end
		end
		if #eyes > 0 and not filled then
			filled = true
			sim:index()
			sim:populate(eyes, #sim.cars, true)
		else
			sim:populate(eyes, 5)
		end
		local now = workspace:GetServerTimeNow()
		sim:step(elapsed, now, obstacles)
		if sendAt >= TrafficManager.SEND then
			sendAt = 0
			for _, player in city do
				local p = focusOf(player)
				if p then
					Net.unreliable("Traffic"):FireClient(player, TrafficCodec.encode(now, sim:visible(p, TrafficManager.RADIUS)))
				end
			end
		end
	end)
	Players.PlayerRemoving:Connect(function()
		if #PlayerManager.cityPlayers() == 0 then
			filled = false
		end
	end)
end

return TrafficManager
