--!strict
-- Arranque del cliente. Los controladores se conectan antes de pedir el perfil para no perder avisos.
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local Modules = ReplicatedStorage:WaitForChild("Modules")
ReplicatedStorage:WaitForChild("Remotes")
ReplicatedStorage:WaitForChild("GameState")
local Net = require(Modules.Game.Net)
local RigAnimator = require(Modules.Character.RigAnimator)
local ClientState = require(script.Parent.ClientState)

Net.event("Profile").OnClientEvent:Connect(function(profile)
	ClientState.profile = profile
	ClientState.profileChanged:fire(profile)
end)
Net.event("Order").OnClientEvent:Connect(function(order)
	ClientState.order = order
	ClientState.orderChanged:fire(order)
end)
Net.event("Toast").OnClientEvent:Connect(function(text: string, kind: string)
	ClientState.toast:fire(text, kind)
end)

require(script.Parent.SoundController).start()
require(script.Parent.InputController).start()
require(script.Parent.BikeController).start()
require(script.Parent.BikeVisuals).start()
RigAnimator.start()
require(script.Parent.CameraController).start()
require(script.Parent.MobileControls).start()

local profile = Net.func("GetProfile"):InvokeServer()
ClientState.profile = profile
ClientState.profileChanged:fire(profile)
