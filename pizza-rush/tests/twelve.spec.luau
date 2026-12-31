-- 12 jugadores a la vez en el servidor real: pedidos únicos, premios correctos, tráfico y coste por fotograma
local T = require("./T")
local Harness = require("../tools/lib/Harness")
local V = require("@lune/roblox").Vector3
local emu = Harness.boot()
local State = emu.mod("Game", "State")
local Delivery, Data, Security, Customers = emu.srv("DeliveryManager"), emu.srv("DataManager"), emu.srv("SecurityManager"), emu.srv("CustomerManager")
local pickup = emu.service("CollectionService"):GetTagged("PickupPoint")[1].Position
local clients = {}
for i = 1, 12 do
	local c = emu.join("Jugador" .. i, 500 + i, { light = true })
	emu.run(0.3)
	c.invoke("GetProfile")
	c.invoke("Character", "create", "todo", { gender = i % 2 == 0 and "chico" or "chica" })
	c.fire("Play")
	table.insert(clients, c)
end
local function go(c, p)
	Security.allowTeleport(c.player, emu.CFrame.new(p))
	c.player.Character.HumanoidRootPart.CFrame = emu.CFrame.new(p)
end

T.test("los 12 entran, cada uno con su plaza y su moto", function()
	emu.run(1)
	local bikes = emu.service("Workspace").PlayerBikes:GetChildren()
	T.eq(#bikes, 12)
	for i, a in bikes do
		for j = i + 1, 12 do T.ok((a.PrimaryPart.Position - bikes[j].PrimaryPart.Position).Magnitude > 4, "motos encimadas") end
	end
	T.ok(emu.waitFor(function() return State.get("Phase") == "playing" end, 40, 1 / 20))
end)

local worst, total, frames = 0, 0, 0
T.test("tres vueltas completas de los 12 a la vez", function()
	emu.traffic.toClient, emu.traffic.toServer = 0, 0
	local start = emu.now
	for _ = 1, 3 do
		local used = {}
		emu.run(43, 1 / 5) -- el chef más lento
		for _, c in clients do go(c, pickup) c.fire("Pickup") end
		emu.run(0.3)
		for i, c in clients do
			local o = Delivery.order(c.player)
			T.ok(o, "sin pedido el " .. i)
			T.ok(not used[o.address.id], "dos pedidos en la misma puerta")
			used[o.address.id] = c
		end
		for _ = 1, 40 * 20 do -- trayecto: 40 s de servidor con 150 coches
			local t = os.clock()
			emu.step(1 / 20)
			t = os.clock() - t
			worst, total, frames = math.max(worst, t), total + t, frames + 1
		end
		for _, c in clients do
			local o = Delivery.order(c.player)
			go(c, Customers.address(o.address.id).PlayerSpot.Position + V.new(0, 3, 0))
			c.fire("RingBell", o.id)
		end
		emu.run(6, 1 / 20)
		for _, c in clients do c.fire("HandOver", Delivery.order(c.player).id) c.fire("HandOver", Delivery.order(c.player) and Delivery.order(c.player).id or "x") end
		emu.run(0.5)
		for _, c in clients do T.eq(Delivery.order(c.player), nil, "entrega sin cerrar") end
	end
	for _, c in clients do
		T.eq(c.player:GetAttribute("Pizzas"), 3)
		T.ok(Data.get(c.player).coins >= 150)
		T.eq(Data.get(c.player).stats.deliveries, 3)
	end
	print(string.format("   servidor emulado: %.1f ms de media por paso, peor %.0f ms; %.0f mensajes/s hacia cada cliente", total / frames * 1000, worst * 1000, emu.traffic.toClient / (emu.now - start) / 12))
end)

T.test("un cliente que satura los remotos no afecta a los demás", function()
	local bad = clients[12]
	for _ = 1, 400 do bad.fire("Pickup") bad.fire("RingBell", "x") end
	emu.run(1)
	emu.run(43, 1 / 5)
	go(clients[1], pickup) clients[1].fire("Pickup")
	emu.run(0.3)
	T.ok(Delivery.order(clients[1].player))
end)

T.test("si todos se van, no queda nada suyo en el mundo", function()
	for _, c in clients do if c.player.Parent then emu.removePlayer(c.player) end end
	emu.run(12, 1 / 20)
	T.eq(#emu.service("Workspace").PlayerBikes:GetChildren(), 0)
	T.eq(State.get("Phase"), "waiting")
	for _, n in emu.service("Workspace").Npcs:GetChildren() do T.ok(n.Name ~= "Customer", "cliente huérfano") end
end)

T.test("sin errores en ningún hilo", function() T.eq(#emu.errors, 0, emu.errors[1]) end)
