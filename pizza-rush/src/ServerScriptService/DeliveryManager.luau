--!strict
-- El corazón del juego: recoger → conducir → timbre → entregar → volver a la pizzería.
-- Cada pedido vive solo en el servidor; el cliente recibe una copia para pintarla.
local CollectionService = game:GetService("CollectionService")
local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local ServerScriptService = game:GetService("ServerScriptService")
local Modules = ReplicatedStorage:WaitForChild("Modules")
local CityLayout = require(Modules.World.CityLayout)
local CityPlan = require(Modules.World.CityPlan)
local Config = require(Modules.Game.Config)
local Economy = require(Modules.Game.Economy)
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
	id: string, stage: string, kind: string, urgent: boolean, golden: boolean, address: CityPlan.Address, distance: number,
	pickedAt: number, deadline: number, total: number, scene: CustomerManager.Scene?, stunt: number,
}
type Record = { order: Order?, recent: { number }, count: number, streak: number, busy: boolean, stuntAt: number, last: Vector3? }

local records: { [Player]: Record } = {}
local serial = 0
local rng = Random.new()
local pickupPoint: Vector3

local function record(player: Player): Record
	local existing = records[player]
	if existing then
		return existing
	end
	local r: Record = { order = nil, recent = {}, count = 0, streak = 0, busy = false, stuntAt = 0, last = nil }
	records[player] = r
	return r
end
DeliveryManager.record = record

function DeliveryManager.order(player: Player): Order?
	return records[player] and records[player].order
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
		id = o.id, stage = o.stage, kind = o.kind, urgent = o.urgent, golden = o.golden, addressId = a.id, address = a.name,
		district = (CityLayout.districtById[a.district] or { name = "" }).name, distance = math.floor(o.distance), coins = Config.ORDERS[o.kind].coins,
		deadline = o.deadline, total = o.total,
	})
end
DeliveryManager.send = send

function DeliveryManager.blocks(): Route.Blocks
	return { closed = Route.parseList(State.get("Closed")), jams = Route.parseList(State.get("Jams")) }
end

-- Elige destino: tipo de pedido por peso y dirección libre, no repetida y accesible
function DeliveryManager.choose(player: Player, random: Random?): (CityPlan.Address?, string, number)
	local r = record(player)
	local gen = random or rng
	local mode = Modes.byId[State.get("Mode") or "clasico"] or Modes.LIST[1]
	local net, plan = RoadNetwork.get(), CityPlan.get()
	local home = RoadNetwork.nearest(net, plan.pizzeria * Vector3.new(0, 0, -60), 200) :: RoadNetwork.Location
	local dist = Route.distances(net, home, DeliveryManager.blocks())
	local taken: { [number]: boolean } = {}
	for _, other in records do
		if other.order then
			taken[other.order.address.id] = true
		end
	end
	for _, id in r.recent do
		taken[id] = true
	end
	local function candidates(kind: string, anyDistance: boolean): { { any } }
		local info = Config.ORDERS[kind]
		local districts = mode.districts
		local out = {}
		for _, a in plan.addresses do
			if not taken[a.id] and (not districts or table.find(districts, a.district) ~= nil) then
				local d = Route.distanceTo(net, dist, a.edge, a.s)
				if d < math.huge and (anyDistance or (d >= info.min and d < info.max)) then
					table.insert(out, { a, d })
				end
			end
		end
		return out
	end
	local weights: { [string]: number } = mode.weights or {}
	local total = 0
	for kind, info in Config.ORDERS do
		total += weights[kind] or info.weight
	end
	local at = gen:NextNumber(0, total)
	local kind = "normal"
	for _, k in { "near", "normal", "far", "special" } do
		at -= weights[k] or Config.ORDERS[k].weight
		if at <= 0 then
			kind = k
			break
		end
	end
	local list = candidates(kind, false)
	if #list == 0 then
		for _, k in { "normal", "near", "far" } do
			list = candidates(k, false)
			if #list > 0 then
				kind = k
				break
			end
		end
	end
	if #list == 0 then
		return nil, kind, 0
	end
	local pick = list[gen:NextInteger(1, #list)]
	return pick[1], kind, pick[2]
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
	local address, kind, distance = DeliveryManager.choose(player)
	if not address then
		fail(player, "Ahora mismo no hay pedidos. Prueba en unos segundos.")
		return false
	end
	local mode = Modes.byId[State.get("Mode") or "clasico"] or Modes.LIST[1]
	serial += 1
	local urgent = kind ~= "special" and (rng:NextNumber() < mode.urgent or (State.get("UrgentUntil") or 0) > workspace:GetServerTimeNow())
	local golden = rng:NextNumber() < mode.golden
	local now = workspace:GetServerTimeNow()
	local total = if urgent or kind == "special" then math.floor(distance / Config.TIMED_SPEED + Config.TIMED_EXTRA) else 0
	r.order = {
		id = `{State.get("MatchId") or 0}-{player.UserId}-{serial}`, stage = "carrying", kind = kind, urgent = urgent, golden = golden, address = address,
		distance = distance, pickedAt = now, deadline = if total > 0 then now + total else 0, total = total, scene = nil, stunt = 0,
	}
	table.insert(r.recent, address.id)
	while #r.recent > 8 do
		table.remove(r.recent, 1)
	end
	local character = player.Character :: Model
	PizzaBox.give(character, golden)
	character:SetAttribute("Anim", "pickup")
	task.delay(0.85, function()
		if character:GetAttribute("Anim") == "pickup" then
			character:SetAttribute("Anim", "")
		end
	end)
	CustomerManager.counterServe()
	send(player)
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
	local onTime = o.deadline == 0 or now <= o.deadline
	r.count += 1
	r.streak = if onTime then r.streak + 1 else 1
	local reward = Economy.deliveryReward({
		kind = o.kind, urgent = o.urgent, golden = o.golden, onTime = onTime, timeLeft = math.max(0, o.deadline - now), timeTotal = o.total,
		streak = r.streak, double = (State.get("DoubleUntil") or 0) > now, stunt = o.stunt,
	})
	EconomyManager.pay(player, o.id, reward.coins, reward.xp)
	player:SetAttribute("Pizzas", r.count)
	player:SetAttribute("Points", ((player:GetAttribute("Points") or 0) :: number) + reward.points)
	player:SetAttribute("Streak", r.streak)
	player:SetAttribute("MatchCoins", ((player:GetAttribute("MatchCoins") or 0) :: number) + reward.coins)

	EconomyManager.track(player, "deliveries", 1)
	EconomyManager.track(player, "bestStreak", r.streak)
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
	local profile = DataManager.get(player)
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
	local quick = (now - o.pickedAt) < o.distance / 52 + 14
	CustomerManager.receive(o.scene, if o.golden then "golden" elseif not onTime then "late" elseif quick then "fast" else "normal")
	Net.event("Reward"):FireClient(player, { coins = reward.coins, points = reward.points, xp = reward.xp, lines = reward.lines, onTime = onTime, streak = r.streak, golden = o.golden })
	send(player)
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
	r.count, r.streak, r.recent, r.last = 0, 0, {}, nil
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
	local mode = Modes.byId[State.get("Mode") or "clasico"] or Modes.LIST[1]
	local points = 0
	if kind == "air" then
		if amount < 0.5 or amount > 6 or flips < 0 or spins < 0 or flips > amount * 1.6 + 0.5 or spins > amount * 2.4 + 0.5 then
			return
		end
		r.stuntAt = now + amount * 0.6
		points = amount * 6 + flips * 15 + spins * 5
		EconomyManager.track(player, "airTime", amount)
		if flips > 0 then
			EconomyManager.track(player, "flips", flips)
		end
	elseif kind == "drift" then
		if amount < 0.6 or amount > 2.1 then
			return
		end
		r.stuntAt = now + 0.6
		points = amount * 4
		EconomyManager.track(player, "drifts", 1)
	end
	if r.order and points > 0 and State.get("Phase") == "playing" then
		r.order.stunt += points * mode.stunt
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
