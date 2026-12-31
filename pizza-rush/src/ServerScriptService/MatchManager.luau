--!strict
-- Ciclo de partida: espera → cuenta atrás → salida → turno → resultados → votación → vuelta.
-- El turno acaba al agotarse el tiempo o, un minuto después, cuando ya han terminado todos.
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

local function value(player: Player, name: string): number
	return (player:GetAttribute(name) or 0) :: number
end

-- Clasificación: quien termina antes el turno; luego pizzas, puntos y, al final, id (orden estable)
function MatchManager.ranking(): { Player }
	local list = PlayerManager.present()
	table.sort(list, function(a: Player, b: Player): boolean
		local fa, fb = (a:GetAttribute("FinishTime") or math.huge) :: number, (b:GetAttribute("FinishTime") or math.huge) :: number
		if fa ~= fb then
			return fa < fb
		end
		for _, name in { "Pizzas", "Points" } do
			if value(a, name) ~= value(b, name) then
				return value(a, name) > value(b, name)
			end
		end
		return a.UserId < b.UserId
	end)
	return list
end

------------------------------------------------------------------ equipos
local TEAMS = { "rojo", "verde" }
function MatchManager.assignTeam(player: Player)
	local mode = Modes.byId[State.get("Mode")] or Modes.LIST[1]
	if not mode.teams then
		player:SetAttribute("Team", nil)
		return
	end
	local count = { rojo = 0, verde = 0 }
	for _, p in PlayerManager.present() do
		local t = p:GetAttribute("Team")
		if p ~= player and t then
			(count :: any)[t] += 1
		end
	end
	player:SetAttribute("Team", if count.rojo <= count.verde then TEAMS[1] else TEAMS[2])
end

local function teamScores(): (number, number)
	local red, green = 0, 0
	for _, p in PlayerManager.present() do
		if p:GetAttribute("Team") == "rojo" then
			red += value(p, "Pizzas")
		elseif p:GetAttribute("Team") == "verde" then
			green += value(p, "Pizzas")
		end
	end
	return red, green
end

function MatchManager.finish()
	local matchId = State.get("MatchId")
	local mode = Modes.byId[State.get("Mode")] or Modes.LIST[1]
	local ranking = MatchManager.ranking()
	local red, green = teamScores()
	local rows: { { [string]: any } } = {}
	for i, player in ranking do
		table.insert(rows, ({
			userId = player.UserId, name = player.DisplayName, pizzas = value(player, "Pizzas"), points = value(player, "Points"), time = player:GetAttribute("FinishTime"),
			team = player:GetAttribute("Team"), position = i,
		} :: { [string]: any }))
	end
	for i, player in ranking do
		DeliveryManager.cancel(player)
		local pizzas, points = value(player, "Pizzas"), value(player, "Points")
		local finished = player:GetAttribute("FinishTime") ~= nil
		local team: string? = nil
		if mode.teams then
			local mine, theirs = if player:GetAttribute("Team") == "rojo" then red else green, if player:GetAttribute("Team") == "rojo" then green else red
			team = if mine > theirs then "win" elseif mine == theirs then "tie" else "lose"
		end
		local coins = Economy.matchReward(mode, i, #ranking, pizzas, finished, team)
		EconomyManager.pay(player, `match:{matchId}`, coins)
		EconomyManager.track(player, "matches", 1)
		local won = if mode.teams then team == "win" else i == 1
		if won and #ranking > 1 and pizzas > 0 then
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
			rows = rows, position = i, coins = coins, earned = value(player, "MatchCoins"), record = record, streak = value(player, "Streak"), mode = mode.id,
			team = team, red = red, green = green, winner = if mode.teams then nil elseif rows[1] and rows[1].pizzas > 0 then rows[1].name else nil,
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
	State.set("Free", false)
	WeatherManager.beginMatch(mode)
	setPhase("countdown", Config.COUNTDOWN_SECONDS)
	if not hold(Config.COUNTDOWN_SECONDS) then
		return
	end
	State.set("MatchId", `{math.floor(workspace:GetServerTimeNow())}-{rng:NextInteger(1, 1e6)}`)
	setPhase("ready", Config.READY_SECONDS)
	for _, player in Players:GetPlayers() do
		player:SetAttribute("Team", nil)
	end
	for _, player in PlayerManager.cityPlayers() do
		DeliveryManager.resetMatch(player)
		MatchManager.assignTeam(player)
		BikeManager.dismount(player)
		PlayerManager.toPizzeria(player)
	end
	if not hold(Config.READY_SECONDS) then
		return
	end
	setPhase("playing", mode.seconds)
	DeliveryManager.beginMatch()
	for _, player in PlayerManager.cityPlayers() do
		DeliveryManager.startShift(player)
	end
	-- Hasta agotar el tiempo; cuando todos han acabado queda un minuto de paseo
	local free = false
	while workspace:GetServerTimeNow() < State.get("PhaseEnds") do
		local present, busy = PlayerManager.present(), 0
		for _, player in present do
			if not player:GetAttribute("Finished") then
				busy += 1
			end
		end
		if #PlayerManager.cityPlayers() == 0 then
			-- Se han ido o están descansando en casa: se cobra lo hecho y la ciudad espera
			if #present > 0 then
				MatchManager.finish()
			end
			return
		end
		if busy == 0 and not free then
			free = true
			if State.get("PhaseEnds") - workspace:GetServerTimeNow() > Config.FREE_SECONDS then
				setPhase("playing", Config.FREE_SECONDS)
			end
			State.set("Free", true)
		end
		task.wait(0.2)
	end
	setPhase("results", Config.RESULTS_SECONDS)
	MatchManager.finish()
	if not hold(Config.RESULTS_SECONDS) then
		return
	end
	votes = {}
	options = Modes.options(mode.id, 4, function()
		return rng:NextNumber()
	end, #PlayerManager.cityPlayers())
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

-- Entra en la partida en curso: si ya se está jugando recibe su turno al momento
function MatchManager.join(player: Player)
	MatchManager.assignTeam(player)
	if State.get("Phase") == "playing" and not State.get("Free") then
		DeliveryManager.startShift(player)
	else
		DeliveryManager.resetMatch(player)
	end
end

function MatchManager.start()
	State.set("Mode", "clasico")
	State.set("Free", false)
	State.set("Phase", "waiting")
	State.set("PhaseEnds", 0)
	State.set("PhaseLength", 0)
	SecurityManager.on("Play", {}, 1, 3, function(player)
		local profile = DataManager.get(player)
		if player:GetAttribute("Activity") ~= "menu" or not profile or not profile.character then
			return
		end
		player:SetAttribute("Activity", "city")
		PlayerManager.toPizzeria(player)
		MatchManager.join(player)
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
