--!strict
-- La casa del jugador: entrar, salir, decorar y dormir. El interior lo dibuja cada cliente a partir
-- del perfil; aquí se comprueba todo lo que se compra y dónde se pone.
local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local ServerScriptService = game:GetService("ServerScriptService")
local Modules = ReplicatedStorage:WaitForChild("Modules")
local CityPlan = require(Modules.World.CityPlan)
local Config = require(Modules.Game.Config)
local Economy = require(Modules.Game.Economy)
local Estate = require(Modules.Game.Estate)
local HomeCatalog = require(Modules.Home.HomeCatalog)
local HomeRules = require(Modules.Home.HomeRules)
local State = require(Modules.Game.State)
local BikeManager = require(ServerScriptService.BikeManager)
local DataManager = require(ServerScriptService.DataManager)
local DeliveryManager = require(ServerScriptService.DeliveryManager)
local EconomyManager = require(ServerScriptService.EconomyManager)
local MatchManager = require(ServerScriptService.MatchManager)
local PlayerManager = require(ServerScriptService.PlayerManager)
local SecurityManager = require(ServerScriptService.SecurityManager)

local HomeManager = {}

local pads: { [Player]: { slot: number, part: BasePart } } = {}

-- Suelo invisible del servidor: el personaje nunca cae mientras el cliente dibuja la casa
local function pad(player: Player): { slot: number, part: BasePart }
	local existing = pads[player]
	if existing then
		return existing
	end
	local used: { [number]: boolean } = {}
	for _, p in pads do
		used[p.slot] = true
	end
	local slot = 1
	while used[slot] do
		slot += 1
	end
	local part = Instance.new("Part")
	part.Name = "HomePad"
	part.Anchored = true
	part.Transparency = 1
	part.CanQuery = false
	part.Size = Vector3.new(120, 1, 140)
	part.CFrame = HomeRules.origin(slot) * CFrame.new(0, -0.6, 0)
	part.Parent = workspace
	pads[player] = { slot = slot, part = part }
	return pads[player]
end

function HomeManager.enter(player: Player, houseId: string): (boolean, string?)
	local profile = DataManager.get(player)
	local activity = player:GetAttribute("Activity")
	if not profile or not profile.character or (activity ~= "menu" and activity ~= "city") then
		return false, "Ahora no se puede entrar"
	end
	local home, house = Economy.home(profile, houseId), Estate.houseById[houseId]
	if not home or not house then
		return false, "Esa casa no es tuya"
	end
	if activity == "city" then
		if DeliveryManager.order(player) then
			return false, "Primero entrega la pizza que llevas"
		end
		local place = CityPlan.get().estates[houseId]
		local character = player.Character
		local root = character and character:FindFirstChild("HumanoidRootPart")
		local near = root ~= nil and root:IsA("BasePart") and (root.Position - place.door.Position).Magnitude <= Config.HOUSE_DISTANCE
		-- En pleno turno hay que ir hasta la puerta; con el trabajo hecho se puede ir directo
		if not near and State.get("Phase") == "playing" and not player:GetAttribute("Finished") then
			return false, "Tienes pizzas pendientes: ve hasta tu puerta o acaba el turno"
		end
		if BikeManager.isMounted(player) then
			BikeManager.dismount(player)
		end
		if not near then
			BikeManager.place(player, place.park)
		end
		player:SetAttribute("FromCity", true)
	end
	local origin = HomeRules.origin(pad(player).slot)
	player:SetAttribute("HomeId", houseId)
	player:SetAttribute("HomeSlot", pad(player).slot)
	player:SetAttribute("Activity", "home")
	DataManager.touch(player)
	-- En la cancela del jardín, mirando a la puerta (la fachada da a -Z)
	PlayerManager.spawnCharacter(player, origin * CFrame.new(0, 3.2, -house.d / 2 - HomeRules.GARDEN + 4) * CFrame.Angles(0, math.pi, 0))
	return true, nil
end

function HomeManager.leave(player: Player): (boolean, string?)
	if player:GetAttribute("Activity") ~= "home" then
		return false, "No estás en casa"
	end
	local houseId = player:GetAttribute("HomeId") :: string
	if not player:GetAttribute("FromCity") then
		PlayerManager.toMenu(player)
		return true, nil
	end
	local place = CityPlan.get().estates[houseId]
	player:SetAttribute("HomeId", nil)
	player:SetAttribute("FromCity", nil)
	pcall(function()
		player:RequestStreamAroundAsync(place.door.Position, 4)
	end)
	if not player.Parent then
		return false, nil
	end
	PlayerManager.spawnCharacter(player, place.door * CFrame.new(0, 3.2, 0))
	if not BikeManager.record(player) then
		BikeManager.spawn(player, place.park)
	end
	player:SetAttribute("Activity", "city")
	-- Si mientras descansaba empezó otra partida, se incorpora a ella
	if #DeliveryManager.record(player).list == 0 or player:GetAttribute("ShiftMatch") ~= State.get("MatchId") then
		MatchManager.join(player)
	end
	return true, nil
end

-- Un punto recibido del cliente: solo números finitos y en su rejilla
local function placement(v: any): HomeRules.Placement?
	if type(v) ~= "table" then
		return nil
	end
	for _, key in { "p", "x", "z", "r", "c" } do
		local n = v[key]
		if type(n) ~= "number" or n ~= n or math.abs(n) > 1000 then
			return nil
		end
	end
	local y = v.y
	if y ~= nil and (type(y) ~= "number" or y ~= y or math.abs(y) > 100) then
		return nil
	end
	return ({ i = if type(v.i) == "string" then v.i else "", p = v.p, x = v.x, z = v.z, y = y, r = v.r, c = v.c } :: any) :: HomeRules.Placement
end

local BAD = "Petición no válida"
local edit: { [string]: (Player, any, string, any, any, any) -> (boolean, string?) } = {
	place = function(player, profile, houseId, v)
		local at = placement(v)
		if not at then
			return false, BAD
		end
		local ok, reason = Economy.placeItem(profile, houseId, at)
		if ok then
			EconomyManager.track(player, "furniture", 1)
		end
		return ok, reason
	end,
	move = function(_, profile, houseId, n, v)
		local at = placement(v)
		if not at or type(n) ~= "number" then
			return false, BAD
		end
		return Economy.moveItem(profile, houseId, n, at)
	end,
	store = function(_, profile, houseId, n)
		return Economy.storeItem(profile, houseId, if type(n) == "number" then n else -1)
	end,
	finish = function(_, profile, houseId, slot, p, id)
		if type(slot) ~= "string" or not HomeCatalog.FINISHES[slot] or type(p) ~= "number" or type(id) ~= "string" then
			return false, BAD
		end
		return Economy.setFinish(profile, houseId, slot, p, id)
	end,
	floor = function(_, profile, houseId)
		return Economy.addFloor(profile, houseId)
	end,
	sleep = function(_, profile, houseId)
		local home = Economy.home(profile, houseId) :: HomeRules.Home
		for _, v in home.items do
			if HomeCatalog.itemById[v.i].sleep then
				profile.rested = true
				return true, "Has descansado: en tu próximo turno te darán más propinas"
			end
		end
		return false, "Necesitas una cama"
	end,
}

function HomeManager.start()
	SecurityManager.serve("Home", { "id", "any", "any", "any" }, 8, 20, function(player, action: string, a: any, b: any, c: any)
		if action == "enter" then
			return HomeManager.enter(player, if type(a) == "string" then a else "")
		elseif action == "leave" then
			return HomeManager.leave(player)
		end
		local profile, houseId = DataManager.get(player), player:GetAttribute("HomeId")
		local handler = edit[action]
		if not profile or not handler or player:GetAttribute("Activity") ~= "home" or type(houseId) ~= "string" then
			return false, BAD
		end
		local ok, reason = handler(player, profile, houseId, a, b, c)
		if ok then
			DataManager.touch(player)
		end
		return ok, reason
	end)
	Players.PlayerRemoving:Connect(function(player)
		local p = pads[player]
		if p then
			p.part:Destroy()
			pads[player] = nil
		end
	end)
end

return HomeManager
