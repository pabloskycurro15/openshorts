--!strict
-- Vida del jugador en el servidor: entrada, menú, aparición en la ciudad y salida.
local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local ServerScriptService = game:GetService("ServerScriptService")
local Modules = ReplicatedStorage:WaitForChild("Modules")
local CharacterFactory = require(Modules.Character.CharacterFactory)
local CharacterCatalog = require(Modules.Character.CharacterCatalog)
local CityPlan = require(Modules.World.CityPlan)
local BikeManager = require(ServerScriptService.BikeManager)
local DataManager = require(ServerScriptService.DataManager)
local SecurityManager = require(ServerScriptService.SecurityManager)

local PlayerManager = {}

local slots: { [Player]: number } = {}
local focus: BasePart
PlayerManager.left = Instance.new("BindableEvent") -- (player) antes de cerrar su perfil

function PlayerManager.inCity(player: Player): boolean
	return player:GetAttribute("Activity") == "city"
end

function PlayerManager.cityPlayers(): { Player }
	local out = {}
	for _, p in Players:GetPlayers() do
		if PlayerManager.inCity(p) then
			table.insert(out, p)
		end
	end
	return out
end

-- Siguen en la partida aunque hayan subido un rato a casa
function PlayerManager.present(): { Player }
	local out = {}
	for _, p in Players:GetPlayers() do
		if PlayerManager.inCity(p) or (p:GetAttribute("Activity") == "home" and p:GetAttribute("FromCity")) then
			table.insert(out, p)
		end
	end
	return out
end

-- Todos los que están en la calle, también quien prueba una moto
function PlayerManager.outside(): { Player }
	local out = {}
	for _, p in Players:GetPlayers() do
		local a = p:GetAttribute("Activity")
		if a == "city" or a == "test" then
			table.insert(out, p)
		end
	end
	return out
end

-- Plaza de aparcamiento fija mientras el jugador esté en la ciudad
function PlayerManager.slot(player: Player): CFrame
	local plan = CityPlan.get()
	if not slots[player] then
		local used: { [number]: boolean } = {}
		for _, s in slots do
			used[s] = true
		end
		local pick = 1
		while used[pick] and pick < #plan.bikeSlots do
			pick += 1
		end
		slots[player] = pick
	end
	return plan.bikeSlots[slots[player]]
end

local function nameTag(player: Player, head: Instance)
	local gui = Instance.new("BillboardGui")
	gui.Name = "NameTag"
	gui.Size = UDim2.fromOffset(180, 30)
	gui.StudsOffsetWorldSpace = Vector3.new(0, 2, 0)
	gui.MaxDistance = 120
	gui.PlayerToHideFrom = player
	local label = Instance.new("TextLabel")
	label.Size = UDim2.fromScale(1, 1)
	label.BackgroundTransparency = 1
	label.Text = player.DisplayName
	label.TextColor3 = Color3.fromRGB(255, 255, 255)
	label.TextStrokeTransparency = 0.4
	label.TextScaled = true
	label.FontFace = Font.fromEnum(Enum.Font.GothamBold)
	label.Parent = gui
	gui.Parent = head
end

function PlayerManager.spawnCharacter(player: Player, cf: CFrame)
	local profile = DataManager.get(player)
	if not profile then
		return
	end
	local old = player.Character
	local character = CharacterFactory.build(profile.character or CharacterCatalog.starter(), { humanoid = true, name = player.Name })
	for _, p in character:GetDescendants() do
		if p:IsA("BasePart") then
			p.CollisionGroup = "Riders"
		end
	end
	character:PivotTo(cf)
	character.ModelStreamingMode = Enum.ModelStreamingMode.Atomic
	player.Character = character
	character.Parent = workspace
	player.ReplicationFocus = nil
	nameTag(player, character:WaitForChild("Head"))
	if old and old ~= character then
		old:Destroy()
	end
	SecurityManager.allowTeleport(player, cf)
	local humanoid = character:FindFirstChildOfClass("Humanoid") :: Humanoid
	humanoid.Died:Connect(function()
		task.wait(2)
		if player.Parent and player.Character == character and (player:GetAttribute("Activity") == "city" or player:GetAttribute("Activity") == "test") then
			BikeManager.dismount(player)
			PlayerManager.toPizzeria(player)
		end
	end)
end

-- Jugador nuevo en la ciudad: de pie junto a su moto, en su plaza de la pizzería
function PlayerManager.toPizzeria(player: Player, demo: string?)
	local slot = PlayerManager.slot(player)
	PlayerManager.spawnCharacter(player, slot * CFrame.new(3.4, 3.2, 1))
	BikeManager.spawn(player, slot, demo)
end

function PlayerManager.toMenu(player: Player)
	player:SetAttribute("Activity", "menu")
	player:SetAttribute("HomeId", nil)
	player:SetAttribute("FromCity", nil)
	BikeManager.despawn(player)
	slots[player] = nil
	local character = player.Character
	player.ReplicationFocus = focus
	player.Character = nil
	if character then
		character:Destroy()
	end
end

function PlayerManager.start()
	focus = Instance.new("Part")
	focus.Name = "MenuFocus"
	focus.Anchored = true
	focus.CanCollide = false
	focus.CanQuery = false
	focus.CanTouch = false
	focus.Transparency = 1
	focus.Size = Vector3.one
	focus.CFrame = CityPlan.get().pizzeria * CFrame.new(0, 10, -60)
	focus.Parent = workspace

	local function added(player: Player)
		player.ReplicationFocus = focus
		player:SetAttribute("Activity", "loading")
		if DataManager.open(player) then
			player:SetAttribute("Activity", "menu")
		end
	end
	Players.PlayerAdded:Connect(added)
	for _, p in Players:GetPlayers() do
		task.spawn(added, p)
	end
	Players.PlayerRemoving:Connect(function(player)
		slots[player] = nil
		PlayerManager.left:Fire(player)
	end)
end

return PlayerManager
