--!strict
-- Botón de acción contextual: recoger, tocar el timbre, entregar, moto, puertas de tu casa y tus garajes.
-- Solo propone; el servidor comprueba distancia, estado y turno antes de aceptar.
local CollectionService = game:GetService("CollectionService")
local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local RunService = game:GetService("RunService")
local Modules = ReplicatedStorage:WaitForChild("Modules")
local CityPlan = require(Modules.World.CityPlan)
local Config = require(Modules.Game.Config)
local Economy = require(Modules.Game.Economy)
local Net = require(Modules.Game.Net)
local State = require(Modules.Game.State)
local BikeController = require(script.Parent.BikeController)
local ClientState = require(script.Parent.ClientState)
local HomeController = require(script.Parent.HomeController)
local InputController = require(script.Parent.InputController)

local ActionController = {}
local player = Players.LocalPlayer

export type Action = { id: string, label: string, hint: string?, target: string? }

-- Acciones que resuelve una pantalla (abrir el garaje, dormir con fundido)
ActionController.handlers = {} :: { [string]: (Action) -> () }

-- Puerta de una casa o un garaje propios
local function ownDoor(p: Vector3): Action?
	local profile = ClientState.profile
	for id, place in if profile then CityPlan.get().estates else {} do
		if (place.door.Position - p).Magnitude < Config.HOUSE_DISTANCE - 2 and Economy.owns(profile, place.kind, "", id) then
			if place.kind == "house" then
				return { id = "enterhome", label = "ENTRAR EN CASA", hint = place.name, target = id }
			end
			return { id = "garagedoor", label = "ABRIR GARAJE", hint = place.name, target = id }
		end
	end
	return nil
end

function ActionController.find(): Action?
	if ClientState.screen == "home" and not ClientState.modal then
		local at = player.Character and player.Character:FindFirstChild("HumanoidRootPart")
		return if at and at:IsA("BasePart") then (HomeController.action(at.Position) :: any) else nil
	end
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
	if not order and player:GetAttribute("Activity") == "city" then
		local door = ownDoor(p)
		if door then
			return door
		end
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
	local handler = ActionController.handlers[action.id]
	if handler then
		handler(action)
	elseif action.id == "enterhome" then
		HomeController.enter(action.target)
	elseif action.id == "leavehome" then
		HomeController.leave()
	elseif action.id == "mount" or action.id == "dismount" then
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
