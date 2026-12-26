--!strict
-- Arranque del cliente. Los controladores se conectan antes de pedir el perfil para no perder avisos.
local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local StarterGui = game:GetService("StarterGui")
local Modules = ReplicatedStorage:WaitForChild("Modules")
ReplicatedStorage:WaitForChild("Remotes")
ReplicatedStorage:WaitForChild("GameState")
local Net = require(Modules.Game.Net)
local RigAnimator = require(Modules.Character.RigAnimator)
local Ui = require(Modules.UI.Ui)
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

local player = Players.LocalPlayer
-- La interfaz propia sustituye a la lista de jugadores, la vida y la mochila de Roblox
for _, item in { Enum.CoreGuiType.PlayerList, Enum.CoreGuiType.Health, Enum.CoreGuiType.Backpack, Enum.CoreGuiType.EmotesMenu } do
	pcall(function()
		StarterGui:SetCoreGuiEnabled(item, false)
	end)
end

local S = script.Parent
require(S.SoundController).start()
require(S.QualityController).start()
require(S.InputController).start()
require(S.BikeController).start()
require(S.BikeVisuals).start() -- antes que RigAnimator: el piloto se coloca sobre la moto ya movida
RigAnimator.start()
require(S.CameraController).start()
require(S.SceneController).start()
require(S.NpcController).start()
require(S.TrafficController).start()
require(S.AmbienceController).start()
require(S.GPSController).start()
require(S.ActionController).start()
require(S.MobileControls).start()
Ui.sound = function(name)
	require(S.SoundController).play(name)
end

for _, name in { "Minimap", "MainHUD", "ProgressUI", "PauseMenu", "GarageUI", "CharacterCreator", "MainMenu", "ResultsUI", "MapVotingUI" } do
	(require :: any)(StarterGui:WaitForChild(name)).start()
end

-- Qué pantalla toca según lo que diga el servidor
local music = { menu = "music_menu", creator = "music_menu", garage = "music_garage", city = "music_city", loading = "" }
ClientState.screenChanged:connect(function(name)
	require(S.SoundController).music(music[name] or "")
end)
local tested = false
local function activity()
	local a = player:GetAttribute("Activity")
	if a == "city" or a == "test" then
		tested = a == "test"
		ClientState.setScreen("city")
	elseif a == "menu" and ClientState.profile then
		if not ClientState.profile.character then
			ClientState.setScreen("creator")
		elseif tested then
			tested = false
			(require :: any)(StarterGui:WaitForChild("GarageUI")).open("motos")
		else
			ClientState.setScreen("menu")
		end
	end
end
player:GetAttributeChangedSignal("Activity"):Connect(activity)

local profile = Net.func("GetProfile"):InvokeServer()
ClientState.profile = profile
ClientState.profileChanged:fire(profile)
activity()
