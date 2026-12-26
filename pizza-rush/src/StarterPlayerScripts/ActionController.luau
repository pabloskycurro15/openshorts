--!strict
-- Botón de acción contextual: recoger, tocar el timbre, entregar, subir y bajar de la moto.
-- Solo propone; el servidor comprueba distancia, estado y turno antes de aceptar.
local CollectionService = game:GetService("CollectionService")
local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local RunService = game:GetService("RunService")
local Modules = ReplicatedStorage:WaitForChild("Modules")
local CityPlan = require(Modules.World.CityPlan)
local Config = require(Modules.Game.Config)
local Net = require(Modules.Game.Net)
local State = require(Modules.Game.State)
local BikeController = require(script.Parent.BikeController)
local ClientState = require(script.Parent.ClientState)
local InputController = require(script.Parent.InputController)

local ActionController = {}
local player = Players.LocalPlayer

export type Action = { id: string, label: string, hint: string? }

function ActionController.find(): Action?
	if ClientState.screen ~= "city" or ClientState.modal then
		return nil
	end
	local plan = CityPlan.get()
	local pickup = CollectionService:GetTagged("PickupPoint")[1] :: BasePart?
	local order = ClientState.order
	local playing = State.get("Phase") == "playing" and player:GetAttribute("Activity") == "city"
	local ride = BikeController.ride
	if ride then
		if math.abs(ride.state.speed) > 16 then
			return nil
		end
		local p = ride.chassis.Position
		if order and (plan.addresses[order.addressId].door.Position - p).Magnitude < 46 then
			return { id = "dismount", label = "BAJAR DE LA MOTO", hint = "Has llegado: ve a la puerta" }
		elseif not order and playing and pickup and (pickup.Position - p).Magnitude < 75 then
			return { id = "dismount", label = "BAJAR DE LA MOTO", hint = "Entra a por la siguiente pizza" }
		end
		return nil
	end
	local root = player.Character and player.Character:FindFirstChild("HumanoidRootPart")
	if not root or not root:IsA("BasePart") then
		return nil
	end
	local p = root.Position
	if order then
		local a = plan.addresses[order.addressId]
		if order.stage == "door" and (a.door.Position - p).Magnitude < Config.DOOR_DISTANCE then
			return { id = "handover", label = "ENTREGAR PIZZA" }
		elseif order.stage == "carrying" and (a.door.Position - p).Magnitude < Config.BELL_DISTANCE - 2 then
			return { id = "ring", label = "TOCAR TIMBRE" }
		elseif order.stage == "ringing" then
			return { id = "wait", label = "YA VAN A ABRIR…" }
		end
	elseif playing and pickup and (pickup.Position - p).Magnitude < Config.PICKUP_DISTANCE - 1 then
		return { id = "pickup", label = "RECOGER PIZZA" }
	end
	if BikeController.nearBike() then
		return { id = "mount", label = "SUBIR A LA MOTO" }
	end
	return nil
end

function ActionController.run()
	local action = ClientState.action
	if not action then
		return
	end
	local order = ClientState.order
	if action.id == "mount" or action.id == "dismount" then
		BikeController.toggleMount()
	elseif action.id == "pickup" then
		Net.event("Pickup"):FireServer()
	elseif action.id == "ring" and order then
		Net.event("RingBell"):FireServer(order.id)
	elseif action.id == "handover" and order then
		Net.event("HandOver"):FireServer(order.id)
	end
end

function ActionController.start()
	local acc = 0
	RunService.Heartbeat:Connect(function(dt)
		acc += dt
		if acc < 0.1 then
			return
		end
		acc = 0
		local action = ActionController.find()
		local old = ClientState.action
		if (action and action.id) ~= (old and old.id) then
			ClientState.action = action
			ClientState.actionChanged:fire(action)
		end
	end)
	InputController.action:connect(function(name)
		if name == "interact" then
			ActionController.run()
		end
	end)
end

return ActionController
