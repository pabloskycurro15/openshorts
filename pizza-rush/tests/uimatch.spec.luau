-- Una partida entera jugada desde la interfaz
local T = require("./T")
local Harness = require("../tools/lib/Harness")
local V = require("@lune/roblox").Vector3
local emu = Harness.boot()
local Data, State = emu.srv("DataManager"), emu.mod("Game", "State")
local ana = emu.join("Ana", 32)
emu.run(1)
local me = ana.player
local CS = ana.require("ClientState")
local function click(t) T.ok(ana.click(t)) end
local function key(name)
	local prev = emu.context
	emu.context = ana.context
	ana.require("InputController").action:fire(name)
	emu.context = prev
	emu.run(0.3)
end

click("CHICA")
click("¡LISTO!")

T.test("EMPEZAR entra en la partida; mapa y pausa funcionan", function()
	click("EMPEZAR")
	T.eq(CS.screen, "city")
	T.ok(emu.waitFor(function() return State.get("Phase") == "playing" end, 40, 1 / 20))
	key("map")
	T.ok(ana.texts("FullMap"):find("MOUNTAIN ROAD", 1, true))
	click("CERRAR")
	key("pause") click("CONTINUAR")
	T.eq(CS.modal, nil)
end)

T.test("botón de acción: recoger → timbre → entregar, con GPS y recompensa", function()
	local GPS = ana.require("GPSController")
	local pickup = emu.service("CollectionService"):GetTagged("PickupPoint")[1].Position
	local function go(p)
		emu.srv("SecurityManager").allowTeleport(me, emu.CFrame.new(p))
		me.Character.HumanoidRootPart.CFrame = emu.CFrame.new(p)
		emu.run(0.5)
	end
	go(pickup)
	click("RECOGER PIZZA")
	T.ok(CS.order, "sin pedido")
	T.ok(me.Character:FindFirstChild("PizzaBox"), "sin caja en las manos")
	emu.run(0.4)
	T.eq(GPS.target.kind, "customer")
	T.ok(GPS.route and GPS.remaining > 100, "sin ruta")
	T.ok(ana.texts("MainHUD"):find(CS.order.address, 1, true), "la ficha no muestra la dirección")
	emu.run(40, 1 / 20)
	local house = emu.srv("CustomerManager").address(CS.order.addressId)
	local closed = house.Door.Hinge.CFrame
	go(house.PlayerSpot.Position + V.new(0, 3, 0))
	T.ok(ana.button("TOCAR TIMBRE"), "sin botón de timbre")
	key("interact")
	T.ok(ana.button("YA VAN A ABRIR"))
	T.ok(emu.waitFor(function() return CS.order.stage == "door" end, 8, 1 / 30))
	emu.run(1.2)
	T.ok(math.abs(house.Door.Hinge.CFrame.LookVector:Dot(closed.LookVector)) < 0.5, "la puerta no gira")
	local npc = emu.service("Workspace").Npcs:FindFirstChild("Customer")
	T.ok(npc and npc.Head:FindFirstChild("Speech"), "el cliente no saluda")
	local coins = Data.get(me).coins
	click("ENTREGAR PIZZA")
	T.ok(ana.texts("MainHUD"):find("PIZZA ENTREGADA", 1, true) or ana.texts("MainHUD"):find("DORADA", 1, true) or ana.texts("MainHUD"):find("TARDE", 1, true), "sin aviso de recompensa")
	T.ok(Data.get(me).coins > coins)
	emu.run(0.5)
	T.eq(GPS.target.kind, "pizzeria", "el GPS no manda de vuelta")
	emu.run(7)
	T.near((house.Door.Hinge.Position - closed.Position).Magnitude, 0, 0.05, "la puerta no vuelve")
end)

T.test("un corte recalcula la ruta", function()
	local GPS, W, Route = ana.require("GPSController"), emu.srv("WeatherManager"), emu.mod("World", "Route")
	local hit
	for _, id in GPS.route and GPS.route.edges or {} do
		local e = emu.mod("World", "RoadNetwork").get().edges[id]
		if table.find(W.closable(), e) and W.close(e, 60, "OBRAS") then hit = id break end
	end
	emu.run(0.5)
	if hit then T.ok(not table.find(GPS.route.edges, hit), "la ruta pasa por el corte") else print("   (la ruta de vuelta no tenía calles cortables)") end
end)

T.test("resultados y votación al acabar", function()
	T.ok(emu.waitFor(function() return State.get("Phase") == "results" end, 500, 1 / 4))
	emu.run(0.5)
	T.ok(ana.texts("ResultsUI"):find("GANA ANA", 1, true))
	T.ok(emu.waitFor(function() return State.get("Phase") == "voting" end, 30, 1 / 10))
	emu.run(0.3)
	local first = State.get("VoteOptions"):split(",")[1]
	click(emu.mod("Game", "Modes").byId[first].name)
	T.eq(State.get("Votes"), "1,0,0,0")
	T.ok(ana.texts("MapVotingUI"):find("1 voto", 1, true))
	T.ok(emu.waitFor(function() return State.get("Phase") == "playing" end, 60, 1 / 10))
	T.eq(State.get("Mode"), first)
	key("pause") click("SALIR AL MENÚ")
	T.eq(CS.screen, "menu")
end)

T.test("ningún botón visible sin función en todo el recorrido", function()
	for _, g in me.PlayerGui:GetDescendants() do
		if g:IsA("TextButton") and g.Text ~= "" then T.ok(#g.Activated.handlers > 0 or #g.InputBegan.handlers > 0, "botón muerto: " .. g:GetFullName()) end
	end
end)

T.test("sin errores en ningún hilo", function() T.eq(#emu.errors, 0, emu.errors[1]) end)
