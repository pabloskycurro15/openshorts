--!strict
-- Arranque del cliente. Los controladores se conectan antes de pedir el perfil para no perder avisos.
local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local StarterGui = game:GetService("StarterGui")
local LoadingScreen = require(script.Parent:WaitForChild("LoadingScreen"))
LoadingScreen.show()
local Modules = ReplicatedStorage:WaitForChild("Modules")
ReplicatedStorage:WaitForChild("Remotes")
ReplicatedStorage:WaitForChild("GameState")
local Boot = require(Modules.Util.Boot)
local Net = require(Modules.Game.Net)
local RigAnimator = require(Modules.Character.RigAnimator)
local Ui = require(Modules.UI.Ui)
local ClientState = require(script.Parent.ClientState)

local enter: () -> () = function() end -- sale de la pantalla de carga cuando ya se puede
Net.event("Profile").OnClientEvent:Connect(function(profile)
	ClientState.profile = profile
	ClientState.profileChanged:fire(profile)
	enter()
end)
Net.event("Order").OnClientEvent:Connect(function(order)
	ClientState.order = order
	ClientState.orderChanged:fire(order)
end)
Net.event("Shift").OnClientEvent:Connect(function(shift)
	ClientState.shift = shift
	ClientState.shiftChanged:fire(shift)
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
-- BikeVisuals va antes que RigAnimator: el piloto se coloca sobre la moto ya movida
for _, name in { "SoundController", "QualityController", "InputController", "MeshController", "BikeController", "BikeVisuals", "RigAnimator", "CameraController", "SceneController", "NpcController", "TrafficController", "AmbienceController", "GPSController", "HomeController", "ActionController", "MobileControls" } do
	Boot.step(name, function()
		if name == "RigAnimator" then
			RigAnimator.start()
		else
			(require :: any)(S:WaitForChild(name)).start()
		end
	end)
end
Ui.sound = function(name)
	require(S.SoundController).play(name)
end

for _, name in { "Minimap", "MainHUD", "ProgressUI", "PauseMenu", "GarageUI", "StoreUI", "HomeUI", "CharacterCreator", "MainMenu", "ResultsUI", "MapVotingUI" } do
	Boot.step(name, function()
		(require :: any)(StarterGui:WaitForChild(name)).start()
	end)
end

-- Qué pantalla toca según lo que diga el servidor
local music = { menu = "music_menu", creator = "music_menu", garage = "music_garage", shop = "music_garage", home = "music_menu", city = "music_city", loading = "" }
ClientState.screenChanged:connect(function(name)
	if name ~= "loading" then
		LoadingScreen.hide()
	end
	require(S.SoundController).music(music[name] or "")
end)
local tested = false
local function activity()
	local a = player:GetAttribute("Activity")
	if a == "city" or a == "test" then
		tested = a == "test"
		ClientState.setScreen("city")
	elseif a == "home" then
		ClientState.setScreen("home")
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

-- Da igual qué llegue antes, el perfil o el permiso para entrar: con el segundo se sale de la carga
enter = function()
	if ClientState.screen == "loading" then
		activity()
	end
end

LoadingScreen.say("Cargando tu partida")
while not ClientState.profile do
	local profile = Net.func("GetProfile"):InvokeServer()
	if type(profile) == "table" then
		ClientState.profile = profile
		ClientState.profileChanged:fire(profile)
	else
		task.wait(1.5) -- el servidor aún no lo tiene: se vuelve a pedir
	end
end
enter()
