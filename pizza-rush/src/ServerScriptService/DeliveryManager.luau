--!strict
-- El corazón del juego: un turno de pizzas. Con cada una: recoger → conducir → timbre → entregar →
-- volver a la pizzería a por la siguiente.
-- Cada pedido vive solo en el servidor; el cliente recibe una copia para pintarla.
local CollectionService = game:GetService("CollectionService")
local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local ServerScriptService = game:GetService("ServerScriptService")
local Modules = ReplicatedStorage:WaitForChild("Modules")
local CityLayout = require(Modules.World.CityLayout)
local CityPlan = require(Modules.World.CityPlan)
local Config = require(Modules.Game.Config)
local Chefs = require(Modules.Game.Chefs)
local Economy = require(Modules.Game.Economy)
local Pizzas = require(Modules.Game.Pizzas)
local Modes = require(Modules.Game.Modes)
local Net = require(Modules.Game.Net)
local PizzaBox = require(Modules.Character.PizzaBox)
local RoadNetwork = require(Modules.World.RoadNetwork)
local Route = require(Modules.World.Route)
local State = require(Modules.Game.State)
local BikeManager = require(ServerScriptService.BikeManager)
local CustomerManager = require(ServerScriptService.CustomerManager)
local DataManager = require(ServerScriptService.DataManager)
local EconomyManager = require(ServerScriptService.EconomyManager)
local SecurityManager = require(ServerScriptService.SecurityManager)

local DeliveryManager = {}

export type Order = {
	id: string, stage: string, kind: string, urgent: boolean, golden: boolean, address: CityPlan.Address, distance: number, pizza: string,
	pickedAt: number, deadline: number, total: number, scene: CustomerManager.Scene?, stunt: number, n: number,
}
-- Un renglón de «Tus pedidos». state: wait | done | late
export type Ticket = { pizza: string, golden: boolean, urgent: boolean, address: CityPlan.Address, kind: string, distance: number, state: string, coins: number }
type Record = {
	order: Order?, list: { Ticket }, index: number, count: number, streak: number, busy: boolean, stuntAt: number, last: Vector3?,
	cookFrom: number, readyAt: number, startedAt: number, lives: number, finished: boolean, position: number, stuntPaid: number,
}

local records: { [Player]: Record } = {}
local serial = 0
local finishers = 0
local rng = Random.new()
local pickupPoint: Vector3

local function record(player: Player): Record
	local existing = records[player]
	if existing then
		return existing
	end
	local r: Record = {
		order = nil, list = {}, index = 1, count = 0, streak = 0, busy = false, stuntAt = 0, last = nil,
		cookFrom = 0, readyAt = 0, startedAt = 0, lives = 0, finished = false, position = 0, stuntPaid = 0,
	}
	records[player] = r
	return r
end
DeliveryManager.record = record

function DeliveryManager.order(player: Player): Order?
	return records[player] and records[player].order
end

local function currentMode(): Modes.Mode
	return Modes.byId[State.get("Mode") or "clasico"] or Modes.LIST[1]
end

local function chefOf(player: Player): Chefs.Chef
	local profile = DataManager.get(player)
	return Chefs.byId[if profile then profile.chef else ""] or Chefs.LIST[1]
end

local function districtName(a: CityPlan.Address): string
	return (CityLayout.districtById[a.district] or { name = "" }).name
end

local function rootOf(player: Player): BasePart?
	local character = player.Character
	local root = character and character:FindFirstChild("HumanoidRootPart")
	return if root and root:IsA("BasePart") then root else nil
end

local function send(player: Player)
	local o = record(player).order
	if not o then
		Net.event("Order"):FireClient(player, nil)
		return
	end
	local a = o.address
	Net.event("Order"):FireClient(player, {
		id = o.id, stage = o.stage, kind = o.kind, urgent = o.urgent, golden = o.golden, addressId = a.id, address = a.name, pizza = o.pizza, n = o.n,
		district = districtName(a), distance = math.floor(o.distance), deadline = o.deadline, total = o.total,
	})
end
DeliveryManager.send = send

-- «Tus pedidos»: lo entregado, lo que toca y lo que viene después
local function sendShift(player: Player)
	local r = record(player)
	local mode = currentMode()
	if #r.list == 0 then
		Net.event("Shift"):FireClient(player, nil)
		return
	end
	local rows = {}
	local from = if mode.endless then math.max(1, r.index - 2) else 1
	for i = from, math.min(#r.list, from + 11) do
		local t = r.list[i]
		table.insert(rows, { n = i, pizza = t.pizza, golden = t.golden, urgent = t.urgent, address = t.address.name, addressId = t.address.id, district = districtName(t.address), state = t.state, coins = t.coins })
	end
	Net.event("Shift"):FireClient(player, {
		list = rows, index = r.index, total = #r.list, endless = mode.endless == true, chef = chefOf(player).id, cookFrom = r.cookFrom, readyAt = r.readyAt,
		lives = if mode.lives then r.lives else nil, finished = r.finished, position = r.position,
	})
end
DeliveryManager.sendShift = sendShift

function DeliveryManager.blocks(): Route.Blocks
	return { closed = Route.parseList(State.get("Closed")), jams = Route.parseList(State.get("Jams")) }
end

type Stop = { address: CityPlan.Address, kind: string, distance: number }

-- Elige destinos: tipo de pedido por peso y direcciones accesibles, sin repetir las de `avoid`
-- mientras queden otras.
function DeliveryManager.plan(count: number, gen: Random, avoid: { [number]: boolean }): { Stop }
	local mode = currentMode()
	local net, plan = RoadNetwork.get(), CityPlan.get()
	local home = RoadNetwork.nearest(net, plan.pizzeria * Vector3.new(0, 0, -60), 200) :: RoadNetwork.Location
	local dist = Route.distances(net, home, DeliveryManager.blocks())
	local pools: { [string]: { Stop } } = { near = {}, normal = {}, far = {}, special = {} }
	for _, a in plan.addresses do
		if not mode.districts or table.find(mode.districts, a.district) ~= nil then
			local d = Route.distanceTo(net, dist, a.edge, a.s)
			for kind, info in Config.ORDERS do
				if d >= info.min and d < info.max then
					table.insert(pools[kind], { address = a, kind = kind, distance = d })
				end
			end
		end
	end
	local weights: { [string]: number } = mode.weights or {}
	local used: { [number]: boolean } = {}
	local out: { Stop } = {}
	local function take(kind: string, strict: boolean): boolean
		local list = {}
		for _, c in pools[kind] do
			if not used[c.address.id] and not (strict and avoid[c.address.id]) then
				table.insert(list, c)
			end
		end
		if #list == 0 then
			return false
		end
		local pick = list[gen:NextInteger(1, #list)]
		used[pick.address.id] = true
		table.insert(out, pick)
		return true
	end
	local ORDER = { "near", "normal", "far", "special" }
	for _ = 1, count do
		local total = 0
		for _, k in ORDER do
			total += if #pools[k] > 0 then weights[k] or Config.ORDERS[k].weight else 0
		end
		local at = gen:NextNumber(0, math.max(total, 0.001))
		local kind = "normal"
		for _, k in ORDER do
			local w = if #pools[k] > 0 then weights[k] or Config.ORDERS[k].weight else 0
			at -= w
			if w > 0 and at <= 0 then
				kind = k
				break
			end
		end
		local done = take(kind, true)
		for _, strict in { true, false } do
			for _, k in { "normal", "near", "far" } do
				done = done or take(k, strict)
			end
		end
		if not done then
			used = {} -- zona pequeña y turno largo: se vuelve a las primeras casas
			if #out > 0 then
				used[out[#out].address.id] = true
			end
			if not (take("normal", false) or take("near", false) or take("far", false)) then
				break
			end
		end
	end
	return out
end

-- Turno nuevo: la lista completa de pizzas se decide aquí, en el servidor
function DeliveryManager.startShift(player: Player)
	DeliveryManager.resetMatch(player)
	local r = record(player)
	local mode = currentMode()
	local gen = rng
	local avoid: { [number]: boolean } = {}
	if mode.same then
		-- La misma semilla da las mismas casas y las mismas pizzas a todos
		local seed = 0
		for _, byte in { string.byte(State.get("MatchId") or "0", 1, -1) } do
			seed = (seed * 31 + byte) % 2147483647
		end
		gen = Random.new(seed)
	else
		for other, o in records do
			if other ~= player then
				for i = o.index, #o.list do
					avoid[o.list[i].address.id] = true
				end
			end
		end
	end
	for _, stop in DeliveryManager.plan(mode.pizzas, gen, avoid) do
		table.insert(r.list, {
			pizza = Pizzas.pick(gen:NextNumber()).id, golden = gen:NextNumber() < mode.golden, urgent = stop.kind ~= "special" and gen:NextNumber() < mode.urgent,
			address = stop.address, kind = stop.kind, distance = stop.distance, state = "wait", coins = 0,
		})
	end
	local now = workspace:GetServerTimeNow()
	r.startedAt = now
	r.lives = mode.lives or 0
	r.cookFrom = now
	r.readyAt = now + math.min(chefOf(player).seconds, Config.FIRST_COOK)
	player:SetAttribute("ShiftTotal", #r.list)
	player:SetAttribute("ShiftMatch", State.get("MatchId"))
	player:SetAttribute("Lives", if mode.lives then mode.lives else nil)
	sendShift(player)
end

function DeliveryManager.beginMatch()
	finishers = 0
end

-- Fin del turno: todo entregado (o sin vidas). El premio depende del puesto.
local function finishShift(player: Player, out: boolean)
	local r = record(player)
	r.finished = true
	local seconds = workspace:GetServerTimeNow() - r.startedAt
	local bonus, rank = 0, 0
	if not out then
		finishers += 1
		local playing = 0
		for other in records do
			if other:GetAttribute("Activity") == "city" then
				playing += 1
			end
		end
		bonus, rank = Economy.finishReward(finishers, playing, seconds / math.max(#r.list, 1))
		r.position = finishers
		player:SetAttribute("FinishTime", seconds)
		if EconomyManager.pay(player, `turno:{State.get("MatchId") or 0}`, bonus) then
			player:SetAttribute("MatchCoins", ((player:GetAttribute("MatchCoins") or 0) :: number) + bonus)
		end
		EconomyManager.track(player, "shifts", 1)
	end
	player:SetAttribute("Finished", true)
	local profile = DataManager.get(player)
	if profile then
		profile.rested = false
	end
	sendShift(player)
	Net.event("ShiftDone"):FireClient(player, { position = r.position, rank = rank, bonus = bonus, seconds = seconds, out = out, pizzas = r.count })
end

local function fail(player: Player, text: string)
	EconomyManager.toast(player, text, "warn")
end

function DeliveryManager.pickup(player: Player): boolean
	local r = record(player)
	local root = rootOf(player)
	if not root or State.get("Phase") ~= "playing" or player:GetAttribute("Activity") ~= "city" then
		return false
	end
	if r.order then
		return false
	end
	if BikeManager.isMounted(player) or (root.Position - pickupPoint).Magnitude > Config.PICKUP_DISTANCE then
		return false
	end
	local ticket = r.list[r.index]
	if not ticket or r.finished then
		return false
	end
	local now = workspace:GetServerTimeNow()
	if now < r.readyAt then
		fail(player, `{chefOf(player).name} la hornea: {math.ceil(r.readyAt - now)} s`)
		return false
	end
	local mode = currentMode()
	serial += 1
	ticket.urgent = ticket.urgent or (ticket.kind ~= "special" and (State.get("UrgentUntil") or 0) > now)
	r.order = {
		id = `{State.get("MatchId") or 0}-{player.UserId}-{serial}`, stage = "carrying", kind = ticket.kind, urgent = ticket.urgent, golden = ticket.golden, address = ticket.address,
		distance = ticket.distance, pizza = ticket.pizza, pickedAt = now, deadline = now + mode.orderSeconds, total = mode.orderSeconds, scene = nil, stunt = 0, n = r.index,
	}
	local character = player.Character :: Model
	PizzaBox.give(character, ticket.golden)
	character:SetAttribute("Anim", "pickup")
	task.delay(0.85, function()
		if character:GetAttribute("Anim") == "pickup" then
			character:SetAttribute("Anim", "")
		end
	end)
	CustomerManager.counterServe()
	send(player)
	sendShift(player)
	return true
end

-- Tiempo mínimo creíble hasta la puerta, en línea recta
local function tooSoon(o: Order): boolean
	local straight = (o.address.door.Position - pickupPoint).Magnitude
	return workspace:GetServerTimeNow() - o.pickedAt < straight / Config.MAX_TRAVEL_SPEED
end

local function near(player: Player, position: Vector3, limit: number): boolean
	local root = rootOf(player)
	return root ~= nil and (root.Position - position).Magnitude <= limit
end

function DeliveryManager.ring(player: Player, id: string): boolean
	local r = record(player)
	local o = r.order
	if not o or o.id ~= id or o.stage ~= "carrying" or r.busy then
		return false
	end
	if State.get("Phase") ~= "playing" or BikeManager.isMounted(player) then
		return false
	end
	local model = CustomerManager.address(o.address.id)
	local bell = model and model:FindFirstChild("Bell")
	if not bell or not bell:IsA("BasePart") or not near(player, bell.Position, Config.BELL_DISTANCE) then
		return false
	end
	if tooSoon(o) then
		SecurityManager.strike(player, 10, "llegada imposible")
		return false
	end
	r.busy = true
	o.stage = "ringing"
	send(player)
	local character = player.Character :: Model
	character:SetAttribute("Anim", "ring")
	task.delay(0.9, function()
		if character:GetAttribute("Anim") == "ring" then
			character:SetAttribute("Anim", "")
		end
	end)
	local scene = CustomerManager.answer(o.address.id, serial * 7919 + o.address.seed % 1000, function()
		return r.order == o and player.Parent ~= nil
	end)
	r.busy = false
	if r.order ~= o then
		if scene then
			CustomerManager.close(scene)
		end
		return false
	end
	if not scene then
		o.stage = "carrying"
		send(player)
		return false
	end
	o.scene = scene
	o.stage = "door"
	send(player)
	return true
end

function DeliveryManager.handOver(player: Player, id: string): boolean
	local r = record(player)
	local o = r.order
	if not o or o.id ~= id or o.stage ~= "door" or not o.scene then
		return false
	end
	if State.get("Phase") ~= "playing" or BikeManager.isMounted(player) or not near(player, o.address.door.Position, Config.DOOR_DISTANCE) then
		return false
	end
	-- A partir de aquí el pedido deja de existir: una segunda petición no encuentra nada que cobrar
	r.order = nil
	o.stage = "done"
	local now = workspace:GetServerTimeNow()
	local onTime = now <= o.deadline
	local mode = currentMode()
	local profile = DataManager.get(player)
	local chef = chefOf(player).id
	r.count += 1
	r.streak = if onTime then r.streak + 1 else 0
	local quick = (now - o.pickedAt) < math.min(o.distance / 52 + 14, o.total * 0.6)
	local mood = if o.golden then "golden" elseif not onTime then "late" elseif quick then "fast" else "normal"
	local tip = Economy.tip(mood, o.pizza, chef, profile ~= nil and profile.rested, rng:NextNumber(), rng:NextNumber())
	local reward = Economy.deliveryReward({
		kind = o.kind, pizza = o.pizza, chef = chef, mode = mode.id, urgent = o.urgent, golden = o.golden, onTime = onTime, timeLeft = math.max(0, o.deadline - now), timeTotal = o.total,
		streak = math.max(r.streak, 1), double = (State.get("DoubleUntil") or 0) > now, stunt = o.stunt, tip = tip,
	})
	EconomyManager.pay(player, o.id, reward.coins)
	player:SetAttribute("Pizzas", r.count)
	player:SetAttribute("Points", ((player:GetAttribute("Points") or 0) :: number) + reward.points)
	player:SetAttribute("Streak", r.streak)
	player:SetAttribute("MatchCoins", ((player:GetAttribute("MatchCoins") or 0) :: number) + reward.coins)
	local ticket = r.list[r.index]
	ticket.state = if onTime then "done" else "late"
	ticket.coins = reward.coins
	r.index += 1
	-- El chef empieza la siguiente en cuanto se entrega esta
	r.cookFrom, r.readyAt = now, now + chefOf(player).seconds
	if tip > 0 then
		EconomyManager.track(player, "tips", 1)
	end

	EconomyManager.track(player, "deliveries", 1)
	if r.streak > 0 then
		EconomyManager.track(player, "bestStreak", r.streak)
	end
	if o.kind == "far" then
		EconomyManager.track(player, "far", 1)
	elseif o.kind == "special" and onTime then
		EconomyManager.track(player, "special", 1)
	end
	if o.urgent and onTime then
		EconomyManager.track(player, "urgent", 1)
	end
	if o.golden then
		EconomyManager.track(player, "golden", 1)
	end
	if profile then
		profile.visited[o.address.district] = true
		local n = 0
		for _ in profile.visited do
			n += 1
		end
		EconomyManager.track(player, "districts", n)
	end

	local character = player.Character :: Model
	character:SetAttribute("Anim", "deliver")
	task.delay(0.5, function()
		PizzaBox.remove(character)
	end)
	task.delay(1.4, function()
		if character:GetAttribute("Anim") == "deliver" then
			character:SetAttribute("Anim", "")
		end
	end)
	CustomerManager.receive(o.scene, mood, tip)
	Net.event("Reward"):FireClient(player, { coins = reward.coins, points = reward.points, lines = reward.lines, onTime = onTime, streak = r.streak, golden = o.golden, tip = tip, pizza = o.pizza })
	send(player)
	if mode.lives and not onTime then
		r.lives -= 1
		player:SetAttribute("Lives", r.lives)
	end
	if mode.lives and r.lives <= 0 then
		finishShift(player, true)
	elseif r.index > #r.list then
		finishShift(player, false)
	else
		sendShift(player)
	end
	return true
end

-- Deja al jugador sin pedido (fin de partida, salida al menú)
function DeliveryManager.cancel(player: Player)
	local r = records[player]
	if r and r.order then
		local o = r.order
		r.order = nil
		if o.scene then
			CustomerManager.close(o.scene)
		end
		if player.Character then
			PizzaBox.remove(player.Character)
		end
		if player.Parent then
			send(player)
		end
	end
end

function DeliveryManager.resetMatch(player: Player)
	DeliveryManager.cancel(player)
	local r = record(player)
	r.count, r.streak, r.last, r.list, r.index = 0, 0, nil, {}, 1
	r.finished, r.position, r.lives, r.stuntPaid = false, 0, 0, 0
	sendShift(player)
	player:SetAttribute("Finished", false)
	player:SetAttribute("FinishTime", nil)
	player:SetAttribute("Lives", nil)
	player:SetAttribute("Pizzas", 0)
	player:SetAttribute("Points", 0)
	player:SetAttribute("Streak", 0)
	player:SetAttribute("MatchCoins", 0)
end

-- Acrobacias: el servidor limita lo que se puede declarar y el premio está topado por reparto
function DeliveryManager.stunt(player: Player, kind: string, amount: number, flips: number, spins: number)
	local r = record(player)
	local now = os.clock()
	if not BikeManager.isMounted(player) or now < r.stuntAt then
		return
	end
	local mode = currentMode()
	local points = 0
	if kind == "air" then
		-- Giros: medias vueltas; el botón del aire da como mucho dos vueltas y cuarto por segundo
		if amount < 0.5 or amount > 9 or flips < 0 or spins < 0 or flips > amount * 1.9 + 0.5 or spins > amount * 4.6 + 0.6 then
			return
		end
		r.stuntAt = now + amount * 0.6
		points = amount * 6 + flips * 15 + spins * 5
		EconomyManager.track(player, "airTime", amount)
		local tricks = flips + math.floor(spins / 2)
		if tricks > 0 then
			EconomyManager.track(player, "flips", tricks)
		end
	elseif kind == "drift" then
		if amount < 0.6 or amount > 2.1 then
			return
		end
		r.stuntAt = now + 0.6
		points = amount * 4
		EconomyManager.track(player, "drifts", 1)
	elseif kind == "wheelie" then
		if amount < 1 or amount > 30 then
			return
		end
		r.stuntAt = now + amount * 0.8
		points = math.min(amount, 10) * 4
		EconomyManager.track(player, "wheelie", amount)
	end
	if points > 0 and State.get("Phase") == "playing" and #r.list > 0 and not r.finished then
		if r.order then
			r.order.stunt += points * mode.stunt
		end
		local coins = math.min(math.floor(points * (mode.stuntCoins or 0)), Config.STUNT_COINS_CAP - r.stuntPaid)
		if coins > 0 then
			r.stuntPaid += coins
			serial += 1
			EconomyManager.pay(player, `truco:{State.get("MatchId") or 0}:{serial}`, coins)
			player:SetAttribute("MatchCoins", ((player:GetAttribute("MatchCoins") or 0) :: number) + coins)
			Net.event("StuntPay"):FireClient(player, coins)
		end
	end
end

function DeliveryManager.start()
	local point = CollectionService:GetTagged("PickupPoint")[1]
	assert(point and point:IsA("BasePart"), "falta el punto de recogida de la pizzería")
	pickupPoint = point.Position
	SecurityManager.on("Pickup", {}, 3, 4, function(player)
		DeliveryManager.pickup(player)
	end)
	SecurityManager.on("RingBell", { "id" }, 3, 4, function(player, id: string)
		DeliveryManager.ring(player, id)
	end)
	SecurityManager.on("HandOver", { "id" }, 3, 4, function(player, id: string)
		DeliveryManager.handOver(player, id)
	end)
	SecurityManager.on("Stunt", { "id", "number", "int", "int" }, 3, 6, DeliveryManager.stunt)
	Players.PlayerRemoving:Connect(function(player)
		DeliveryManager.cancel(player)
		records[player] = nil
	end)
	-- Distancia recorrida y puertas abandonadas
	task.spawn(function()
		while true do
			task.wait(1)
			for player, r in records do
				local root = rootOf(player)
				if root then
					local p = root.Position
					if r.last and BikeManager.isMounted(player) then
						local d = (p - r.last).Magnitude
						if d > 1 and d < 200 then
							EconomyManager.track(player, "distance", d)
						end
					end
					r.last = p
					local o = r.order
					if o and o.stage == "door" and o.scene and (p - o.address.door.Position).Magnitude > 160 then
						CustomerManager.close(o.scene)
						o.scene = nil
						o.stage = "carrying"
						send(player)
					end
				end
			end
		end
	end)
end

return DeliveryManager
