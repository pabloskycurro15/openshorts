--!strict
-- Único lugar del servidor que mueve monedas y experiencia. Todo ingreso lleva un identificador
-- de transacción, así que ningún mensaje repetido puede cobrar dos veces.
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local ServerScriptService = game:GetService("ServerScriptService")
local Modules = ReplicatedStorage:WaitForChild("Modules")
local Economy = require(Modules.Game.Economy)
local Net = require(Modules.Game.Net)
local Profile = require(Modules.Game.Profile)
local Progress = require(Modules.Game.Progress)
local DataManager = require(ServerScriptService.DataManager)
local SecurityManager = require(ServerScriptService.SecurityManager)

local EconomyManager = {}

function EconomyManager.toast(player: Player, text: string, kind: string?)
	Net.event("Toast"):FireClient(player, text, kind or "info")
end

function EconomyManager.pay(player: Player, txn: string, coins: number, xp: number): boolean
	local profile = DataManager.get(player)
	if not profile then
		return false
	end
	local before = Economy.level(profile.xp)
	if not Economy.grant(profile, txn, coins, xp) then
		return false
	end
	local after = Economy.level(profile.xp)
	player:SetAttribute("Level", after)
	if after > before then
		EconomyManager.toast(player, `¡Subes al nivel {after}! Hay artículos nuevos en las tiendas`, "level")
	end
	DataManager.touch(player)
	return true
end

-- Avanza estadísticas, misiones y logros
function EconomyManager.track(player: Player, stat: string, amount: number)
	local profile = DataManager.get(player)
	if not profile then
		return
	end
	Progress.refreshMissions(profile, Progress.day(os.time()), player.UserId)
	for _, goal in Progress.bump(profile, stat, amount) do
		EconomyManager.toast(player, `¡Completado! {goal.name}: recoge tu premio en Progreso`, "goal")
	end
	DataManager.touch(player)
end

function EconomyManager.claim(player: Player, what: string, id: string): (boolean, string?)
	local profile = DataManager.get(player)
	if not profile then
		return false, "Datos sin cargar"
	end
	local day = Progress.day(os.time())
	if what == "daily" then
		local available, streak, coins = Progress.dailyAvailable(profile, day)
		if not available then
			return false, "Vuelve mañana a por la siguiente"
		end
		profile.daily = { day = day, streak = streak }
		EconomyManager.pay(player, `daily:{day}`, coins, 25)
		return true, `+{coins} monedas (día {streak})`
	elseif what == "mission" then
		Progress.refreshMissions(profile, day, player.UserId)
		for _, m in profile.missions.list do
			local goal = Progress.missionById[m.id]
			if m.id == id and goal and not m.claimed and m.value >= goal.goal then
				m.claimed = true
				EconomyManager.pay(player, `mission:{day}:{id}`, goal.coins, goal.xp)
				return true, `+{goal.coins} monedas`
			end
		end
	elseif what == "achievement" then
		local goal = Progress.achievementById[id]
		if goal and not profile.claimed[id] and Progress.achieved(profile, id) then
			profile.claimed[id] = true
			EconomyManager.pay(player, `logro:{id}`, goal.coins, goal.xp)
			return true, `+{goal.coins} monedas`
		end
	end
	return false, "Ese premio no está disponible"
end

function EconomyManager.start()
	SecurityManager.serve("Claim", { "id", "id" }, 3, 6, EconomyManager.claim)
	SecurityManager.serve("GetProfile", {}, 1, 4, function(player: Player): any
		local limit = os.clock() + 60
		while player.Parent and not DataManager.get(player) and os.clock() < limit do
			task.wait(0.1)
		end
		local profile = DataManager.get(player)
		if not profile then
			return nil
		end
		Progress.refreshMissions(profile, Progress.day(os.time()), player.UserId)
		player:SetAttribute("Ready", true)
		return DataManager.view(player)
	end)
	SecurityManager.on("SaveSettings", { "table" }, 2, 6, function(player, settings: any)
		local profile = DataManager.get(player)
		if not profile then
			return
		end
		for key, default in Profile.SETTINGS :: any do
			local v = settings[key]
			if type(v) == type(default) then
				if type(v) == "number" then
					profile.settings[key] = math.clamp(if v == v then v else 0, 0, 1)
				elseif type(v) == "string" then
					profile.settings[key] = string.sub(v, 1, 12)
				else
					profile.settings[key] = v
				end
			end
		end
		DataManager.touch(player)
	end)
end

return EconomyManager
