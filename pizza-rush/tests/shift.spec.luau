-- El turno entero: diez pizzas, cronómetro, puesto, «ya has hecho tu trabajo» y las reglas de cada modo
local T = require("./T")
local Harness = require("../tools/lib/Harness")
local V = require("@lune/roblox").Vector3
local emu = Harness.boot()
local State, Modes, Config = emu.mod("Game", "State"), emu.mod("Game", "Modes"), emu.mod("Game", "Config")
local Delivery, Data, Security, Customers = emu.srv("DeliveryManager"), emu.srv("DataManager"), emu.srv("SecurityManager"), emu.srv("CustomerManager")
local pickup = emu.service("CollectionService"):GetTagged("PickupPoint")[1].Position
local clients, done, results = {}, {}, {}
emu.onFireClient = function(remote, player, payload)
	if remote.Name == "ShiftDone" then done[player] = payload elseif remote.Name == "Reward" then results[player] = payload end
end
for i, name in { "Ana", "Beto" } do
	local c = emu.join(name, 800 + i, { light = true })
	emu.run(0.3)
	c.invoke("Character", "create", "todo", {})
	c.fire("Play")
	Data.get(c.player).chef = "leyenda" -- el más rápido: la prueba no espera al horno
	clients[i] = c
end
local ana, beto = clients[1], clients[2]
local function go(c, p) Security.allowTeleport(c.player, emu.CFrame.new(p)) c.player.Character.HumanoidRootPart.CFrame = emu.CFrame.new(p) end
local function deliver(c, wait)
	local r = Delivery.record(c.player)
	go(c, pickup)
	emu.waitFor(function() return emu.service("Workspace"):GetServerTimeNow() >= r.readyAt end, 60, 1 / 5)
	c.fire("Pickup") emu.run(0.2)
	local o = Delivery.order(c.player)
	T.ok(o, "sin pizza")
	emu.run(wait or 45, 1 / 4)
	go(c, Customers.address(o.address.id).PlayerSpot.Position + V.new(0, 3, 0))
	c.fire("RingBell", o.id)
	T.ok(emu.waitFor(function() return o.stage == "door" end, 8, 1 / 20), "nadie abre")
	c.fire("HandOver", o.id) emu.run(0.3)
	T.eq(Delivery.order(c.player), nil)
	return o
end

T.test("la lista del turno: diez pizzas, casas distintas y dos minutos por casa", function()
	T.ok(emu.waitFor(function() return State.get("Phase") == "playing" end, 40, 1 / 10))
	emu.run(1)
	local seen = {}
	for _, c in clients do
		T.eq(#Delivery.record(c.player).list, 10)
		for _, t in Delivery.record(c.player).list do
			T.ok(not seen[t.address.id], "dos repartos en la misma casa")
			seen[t.address.id] = true
		end
	end
end)

T.test("llegar tarde se paga menos y no rompe el turno", function()
	local o = deliver(ana, 122)
	T.eq(o.total, 120)
	T.eq(results[ana.player].onTime, false)
	T.eq(Delivery.record(ana.player).list[1].state, "late")
end)

T.test("con la décima termina el turno: puesto, bonificación y ni una pizza más", function()
	Modes.byId.clasico.seconds = 900
	for i = 2, 9 do
		State.set("PhaseEnds", emu.service("Workspace"):GetServerTimeNow() + 600)
		deliver(ana)
		T.eq(done[ana.player], nil, "termina antes de tiempo")
	end
	State.set("PhaseEnds", emu.service("Workspace"):GetServerTimeNow() + 600)
	local before = Data.get(ana.player).coins
	deliver(ana)
	local d = done[ana.player]
	T.ok(d, "sin aviso de fin de turno")
	T.eq(d.position, 1) T.eq(d.pizzas, 10) T.ok(d.bonus > 0)
	T.eq(Data.get(ana.player).coins - before, results[ana.player].coins + d.bonus)
	T.eq(ana.player:GetAttribute("Finished"), true)
	go(ana, pickup) emu.run(30, 1 / 4) ana.fire("Pickup") emu.run(0.3)
	T.eq(Delivery.order(ana.player), nil, "sigue repartiendo con el turno acabado")
	T.eq(State.get("Phase"), "playing", "echa a quien no ha acabado")
end)

T.test("con el turno hecho se va a casa directo; quien no ha acabado, no", function()
	T.ok(not beto.invoke("Home", "enter", "estudio"), "se salta el turno")
	T.eq(beto.player:GetAttribute("Activity"), "city")
	T.ok(ana.invoke("Home", "enter", "estudio"))
	T.eq(ana.player:GetAttribute("Activity"), "home")
	emu.run(1)
	T.ok(ana.invoke("Home", "leave"))
	T.eq(ana.player:GetAttribute("Activity"), "city", "no vuelve a la ciudad")
	T.ok(ana.player:GetAttribute("Finished"), "volver de casa reinicia el turno")
end)

T.test("los 15 modos arman un turno con sus reglas", function()
	T.eq(#Modes.LIST, 15)
	local pays = {}
	for _, m in Modes.LIST do
		State.set("Mode", m.id)
		for _, c in clients do Delivery.startShift(c.player) end
		local a, b = Delivery.record(ana.player).list, Delivery.record(beto.player).list
		T.eq(#a, m.pizzas, m.name)
		for i, t in a do
			if m.districts then T.ok(table.find(m.districts, t.address.district), `{m.name}: {t.address.district}`) end
			if m.same then T.eq(t.address.id, b[i].address.id, m.name) T.eq(t.pizza, b[i].pizza) end
			if m.id == "expres" then T.ok(t.kind ~= "far", "exprés con pedido lejano") end
		end
		T.eq(ana.player:GetAttribute("Lives"), m.lives, m.name)
		T.ok(m.rule ~= "" and m.description ~= "" and not pays[m.name]) pays[m.name] = true
	end
end)

T.test("sin fallos: a la tercera tarde se acaba y no hay bonificación", function()
	State.set("Mode", "vidas") done[beto.player] = nil
	Delivery.startShift(beto.player)
	for i = 1, 3 do
		State.set("PhaseEnds", emu.service("Workspace"):GetServerTimeNow() + 600)
		T.eq(done[beto.player], nil)
		deliver(beto, 92)
	end
	T.ok(done[beto.player] and done[beto.player].out, "sigue sin vidas")
	T.eq(done[beto.player].bonus, 0)
end)

T.test("sin errores en ningún hilo", function() T.eq(#emu.errors, 0, emu.errors[1]) end)
