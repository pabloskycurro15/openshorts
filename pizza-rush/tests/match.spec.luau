-- Ciclo de partida con varios jugadores
local T = require("./T")
local Harness = require("../tools/lib/Harness")
local emu = Harness.boot()
local State, Config, Modes = emu.mod("Game", "State"), emu.mod("Game", "Config"), emu.mod("Game", "Modes")
local Delivery, Data = emu.srv("DeliveryManager"), emu.srv("DataManager")
local pickup = emu.service("CollectionService"):GetTagged("PickupPoint")[1].Position
local clients = {}
for i, name in { "Ana", "Beto", "Carla" } do
	local c = emu.join(name, 100 + i)
	emu.run(0.5)
	c.invoke("Character", "create", "todo", {})
	c.fire("Play")
	table.insert(clients, c)
end
emu.run(0.5)
local ana, beto, carla = clients[1], clients[2], clients[3]
local function pizza(c)
	c.player.Character.HumanoidRootPart.CFrame = emu.CFrame.new(pickup)
	emu.srv("SecurityManager").allowTeleport(c.player, emu.CFrame.new(pickup))
	c.fire("Pickup")
	emu.run(0.2)
	return Delivery.order(c.player)
end

T.test("diez pizzas por turno, dos minutos por casa y 12 jugadores", function()
	T.eq(Modes.byId.clasico.pizzas, 10)
	T.eq(Modes.byId.clasico.orderSeconds, 120)
	T.eq(Config.MAX_PLAYERS, 12)
	for _, m in Modes.LIST do m.seconds = 30 end -- el resto de la prueba, en corto
	T.ok(emu.waitFor(function() return State.get("Phase") == "playing" end, 40, 1 / 20))
	T.eq(#Delivery.record(ana.player).list, 10)
	emu.run(Config.FIRST_COOK + 1)
end)

T.test("cada jugador tiene su moto, su plaza y un pedido con destino distinto", function()
	local seen = {}
	for _, c in clients do
		local bike = c.require("BikeController").myBike()
		T.eq(bike:GetAttribute("Owner"), c.player.UserId)
		local o = pizza(c)
		T.ok(o and not seen[o.address.id], "destino repetido")
		seen[o.address.id] = true
		T.eq(c.require("ClientState").order.id, o.id)
	end
end)

T.test("no se puede entregar el pedido de otro", function()
	beto.fire("RingBell", Delivery.order(ana.player).id)
	beto.fire("HandOver", Delivery.order(ana.player).id)
	emu.run(0.2)
	T.eq(Delivery.order(ana.player).stage, "carrying")
end)

T.test("clasificación por pizzas y después por puntos", function()
	ana.player:SetAttribute("Pizzas", 2)
	ana.player:SetAttribute("Points", 300)
	beto.player:SetAttribute("Pizzas", 2)
	beto.player:SetAttribute("Points", 500)
	carla.player:SetAttribute("Pizzas", 1)
	carla.player:SetAttribute("Points", 900)
	local r = emu.srv("MatchManager").ranking()
	T.eq(r[1], beto.player)
	T.eq(r[2], ana.player)
	T.eq(r[3], carla.player)
end)

local results
T.test("resultados con ganador y premio único por partida", function()
	emu.onFireClient = function(remote, player, payload)
		if remote.Name == "Results" and player == beto.player then
			results = payload
		end
	end
	local before = Data.get(beto.player).coins
	T.ok(emu.waitFor(function() return State.get("Phase") == "results" end, 40, 1 / 10))
	emu.run(0.3)
	T.eq(results.winner, "Beto")
	T.eq(results.position, 1)
	T.eq(#results.rows, 3)
	T.eq(Data.get(beto.player).coins - before, results.coins)
	T.eq(Data.get(beto.player).stats.wins, 1)
	T.eq(Delivery.order(ana.player), nil, "sigue con pedido")
	emu.srv("EconomyManager").pay(beto.player, `match:{State.get("MatchId")}`, 500)
	T.eq(Data.get(beto.player).coins - before, results.coins, "premio duplicado")
end)

T.test("votación: 4 opciones, un voto por jugador, gana la más votada", function()
	T.ok(emu.waitFor(function() return State.get("Phase") == "voting" end, 20, 1 / 10))
	local options = string.split(State.get("VoteOptions"), ",")
	T.eq(#options, 4)
	ana.fire("Vote", 3)
	beto.fire("Vote", 2)
	carla.fire("Vote", 2)
	emu.run(0.2)
	T.eq(State.get("Votes"), "0,2,1,0")
	ana.fire("Vote", 1)
	ana.fire("Vote", 9)
	emu.run(0.2)
	T.eq(State.get("Votes"), "1,2,0,0")
	T.ok(emu.waitFor(function() return State.get("Phase") == "countdown" end, 20, 1 / 10))
	T.eq(State.get("Mode"), options[2])
end)

T.test("los empates se sortean solo entre las empatadas", function()
	local seen = {}
	for i = 0, 9 do
		seen[Modes.winner({ "a", "b", "c", "d" }, { 2, 0, 2, 1 }, function() return i / 10 end)] = true
	end
	T.ok(seen.a and seen.c and not seen.b and not seen.d)
end)

T.test("quien entra tarde se une a la partida en marcha y quien sale libera su plaza", function()
	T.ok(emu.waitFor(function() return State.get("Phase") == "playing" end, 40, 1 / 20))
	local dani = emu.join("Dani", 200)
	emu.run(0.5)
	dani.invoke("Character", "create", "todo", {})
	dani.fire("Play")
	emu.run(0.5)
	T.ok(#Delivery.record(dani.player).list > 0, "sin turno")
	emu.run(Config.FIRST_COOK + 1)
	T.ok(pizza(dani), "no recibe pedido")
	emu.removePlayer(ana.player)
	emu.run(1)
	T.eq(#emu.srv("PlayerManager").cityPlayers(), 3)
	T.eq(#emu.service("Workspace").PlayerBikes:GetChildren(), 3)
	T.eq(State.get("Phase"), "playing")
end)

T.test("sin errores en ningún hilo", function()
	T.eq(#emu.errors, 0, emu.errors[1])
end)
