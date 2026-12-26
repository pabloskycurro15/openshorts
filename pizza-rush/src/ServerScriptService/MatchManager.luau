--!strict
-- Ciclo de partida: espera → cuenta atrás → salida → 8 minutos → resultados → votación → vuelta
local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local ServerScriptService = game:GetService("ServerScriptService")
local Modules = ReplicatedStorage:WaitForChild("Modules")
local BikeCatalog = require(Modules.Bike.BikeCatalog)
local Config = require(Modules.Game.Config)
local Economy = require(Modules.Game.Economy)
local Modes = require(Modules.Game.Modes)
local Net = require(Modules.Game.Net)
local State = require(Modules.Game.State)
local BikeManager = require(ServerScriptService.BikeManager)
local DataManager = require(ServerScriptService.DataManager)
local DeliveryManager = require(ServerScriptService.DeliveryManager)
local EconomyManager = require(ServerScriptService.EconomyManager)
local PlayerManager = require(ServerScriptService.PlayerManager)
local SecurityManager = require(ServerScriptService.SecurityManager)
local WeatherManager = require(ServerScriptService.WeatherManager)

local MatchManager = {}
local rng = Random.new()
local votes: { [Player]: number } = {}
local options: { string } = {}

local function setPhase(phase: string, seconds: number)
	State.set("PhaseEnds", workspace:GetServerTimeNow() + seconds)
	State.set("PhaseLength", seconds)
	State.set("Phase", phase)
end

-- Espera cediendo; termina antes si la ciudad se queda vacía
local function hold(seconds: number): boolean
	local limit = os.clock() + seconds
	while os.clock() < limit do
		if #PlayerManager.cityPlayers() == 0 then
			return false
		end
		task.wait(0.2)
	end
	return true
end

-- Clasificación: pizzas, luego puntos, luego quien llegó antes a esa cifra (orden estable por id)
function MatchManager.ranking(): { Player }
	local list = PlayerManager.cityPlayers()
	table.sort(list, function(a: Player, b: Player): boolean
		local pa, pb = (a:GetAttribute("Pizzas") or 0) :: number, (b:GetAttribute("Pizzas") or 0) :: number
		if pa ~= pb then
			return pa > pb
		end
		local qa, qb = (a:GetAttribute("Points") or 0) :: number, (b:GetAttribute("Points") or 0) :: number
		if qa ~= qb then
			return qa > qb
		end
		return a.UserId < b.UserId
	end)
	return list
end

function MatchManager.finish()
	local matchId = State.get("MatchId")
	local ranking = MatchManager.ranking()
	local rows: { { userId: number, name: string, pizzas: any, points: any, level: any, position: number } } = {}
	for i, player in ranking do
		table.insert(rows, { userId = player.UserId, name = player.DisplayName, pizzas = player:GetAttribute("Pizzas") or 0, points = player:GetAttribute("Points") or 0, level = player:GetAttribute("Level") or 1, position = i })
	end
	for i, player in ranking do
		DeliveryManager.cancel(player)
		local pizzas = (player:GetAttribute("Pizzas") or 0) :: number
		local points = (player:GetAttribute("Points") or 0) :: number
		local coins, xp = Economy.matchReward(i, pizzas, #ranking)
		EconomyManager.pay(player, `match:{matchId}`, coins, xp)
		EconomyManager.track(player, "matches", 1)
		if i == 1 and #ranking > 1 and pizzas > 0 then
			EconomyManager.track(player, "wins", 1)
		end
		local record = false
		local profile = DataManager.get(player)
		if profile then
			if pizzas > (profile.stats.bestPizzas or 0) then
				profile.stats.bestPizzas = pizzas
				record = true
			end
			if points > (profile.stats.bestPoints or 0) then
				profile.stats.bestPoints = points
			end
			DataManager.touch(player)
			task.spawn(function()
				DataManager.save(player)
			end)
		end
		Net.event("Results"):FireClient(player, {
			rows = rows, position = i, coins = coins, xp = xp, earned = player:GetAttribute("MatchCoins") or 0, record = record, streak = player:GetAttribute("Streak") or 0,
			winner = if rows[1] and rows[1].pizzas > 0 then rows[1].name else nil,
		})
	end
end

local function publishVotes()
	local counts = table.create(#options, 0)
	for _, v in votes do
		counts[v] += 1
	end
	State.set("Votes", table.concat(counts, ","))
	return counts
end

function MatchManager.vote(player: Player, index: number)
	if State.get("Phase") == "voting" and options[index] and PlayerManager.inCity(player) then
		votes[player] = index
		publishVotes()
	end
end

function MatchManager.runOnce()
	local mode = Modes.byId[State.get("Mode")] or Modes.LIST[1]
	WeatherManager.beginMatch(mode)
	setPhase("countdown", Config.COUNTDOWN_SECONDS)
	if not hold(Config.COUNTDOWN_SECONDS) then
		return
	end
	State.set("MatchId", `{math.floor(workspace:GetServerTimeNow())}-{rng:NextInteger(1, 1e6)}`)
	setPhase("ready", Config.READY_SECONDS)
	for _, player in PlayerManager.cityPlayers() do
		DeliveryManager.resetMatch(player)
		BikeManager.dismount(player)
		PlayerManager.toPizzeria(player)
	end
	if not hold(Config.READY_SECONDS) then
		return
	end
	setPhase("playing", Config.MATCH_SECONDS)
	if not hold(Config.MATCH_SECONDS) then
		return
	end
	setPhase("results", Config.RESULTS_SECONDS)
	MatchManager.finish()
	if not hold(Config.RESULTS_SECONDS) then
		return
	end
	votes = {}
	options = Modes.options(mode.id, 4, function()
		return rng:NextNumber()
	end)
	State.set("VoteOptions", table.concat(options, ","))
	publishVotes()
	setPhase("voting", Config.VOTING_SECONDS)
	hold(Config.VOTING_SECONDS)
	local winner = Modes.winner(options, publishVotes(), function()
		return rng:NextNumber()
	end)
	State.set("Mode", winner)
	Net.event("Toast"):FireAllClients(`{Modes.byId[winner].icon} Próxima partida: {Modes.byId[winner].name}`, "event")
end

function MatchManager.start()
	State.set("Mode", "clasico")
	State.set("Phase", "waiting")
	State.set("PhaseEnds", 0)
	State.set("PhaseLength", 0)
	SecurityManager.on("Play", {}, 1, 3, function(player)
		local profile = DataManager.get(player)
		if player:GetAttribute("Activity") ~= "menu" or not profile or not profile.character then
			return
		end
		player:SetAttribute("Activity", "city")
		DeliveryManager.resetMatch(player)
		PlayerManager.toPizzeria(player)
	end)
	-- Prueba de moto: un minuto por la ciudad, fuera de la partida y sin pedidos
	local tests: { [Player]: number } = {}
	SecurityManager.on("TestRide", { "id" }, 1, 3, function(player, bikeId: string)
		local profile = DataManager.get(player)
		if player:GetAttribute("Activity") ~= "menu" or not profile or not profile.character or not BikeCatalog.bikeById[bikeId] then
			return
		end
		local token = os.clock()
		tests[player] = token
		player:SetAttribute("Activity", "test")
		player:SetAttribute("TestEnds", workspace:GetServerTimeNow() + Config.TEST_SECONDS)
		PlayerManager.toPizzeria(player, bikeId)
		task.delay(Config.TEST_SECONDS, function()
			if tests[player] == token and player.Parent and player:GetAttribute("Activity") == "test" then
				PlayerManager.toMenu(player)
			end
		end)
	end)
	SecurityManager.on("LeaveToMenu", {}, 1, 3, function(player)
		if player:GetAttribute("Activity") == "test" then
			tests[player] = nil
			PlayerManager.toMenu(player)
		elseif PlayerManager.inCity(player) then
			DeliveryManager.cancel(player)
			votes[player] = nil
			PlayerManager.toMenu(player)
		end
	end)
	SecurityManager.on("Vote", { "int" }, 3, 6, MatchManager.vote)
	Players.PlayerRemoving:Connect(function(player)
		votes[player] = nil
		tests[player] = nil
	end)
	task.spawn(function()
		while true do
			if #PlayerManager.cityPlayers() == 0 then
				State.set("Phase", "waiting")
				task.wait(0.3)
			else
				local ok, err = pcall(MatchManager.runOnce)
				if not ok then
					warn("[Partida] " .. tostring(err))
					task.wait(2)
				end
			end
		end
	end)
end

return MatchManager
