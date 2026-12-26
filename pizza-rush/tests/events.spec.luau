-- Clima, hora y eventos: siempre queda una ruta a todos los clientes
local T = require("./T")
local Harness = require("../tools/lib/Harness")
local emu = Harness.boot()
local W, State, Modes = emu.srv("WeatherManager"), emu.mod("Game", "State"), emu.mod("Game", "Modes")
local Route, RN, Plan = emu.mod("World", "Route"), emu.mod("World", "RoadNetwork"), emu.mod("World", "CityPlan")
local net, plan = RN.get(), Plan.get()
local home = RN.nearest(net, plan.pizzeria * require("@lune/roblox").Vector3.new(0, 0, -60), 200)
local function closed() return Route.parseList(State.get("Closed")) end

T.test("300 eventos al azar: nunca se aísla a un cliente ni hay más de 3 cortes", function()
	local kinds = {}
	for i = 1, 300 do
		local kind = W.randomEvent(((i * 0.6180339) % 1))
		kinds[kind] = (kinds[kind] or 0) + 1
		local n = 0
		for _ in closed() do n += 1 end
		T.ok(n <= 3, `{n} cortes`)
		if kind == "closure" then T.ok(W.allReachable(closed()), "cliente aislado") end
		emu.run(6, 1 / 2)
	end
	for _, k in { "jam", "closure", "urgent", "double" } do T.ok((kinds[k] or 0) > 10, `pocos {k}: {kinds[k]}`) end
end)

T.test("la ruta del GPS esquiva los cortes y vuelve a la normal al reabrir", function()
	W.reopen(true)
	local tried, avoided = 0, 0
	for _, a in plan.addresses do
		local to = RN.nearest(net, a.curb, 300, function(e) return e.id == a.edge end)
		local free = Route.find(net, home, to, { closed = {}, jams = {} })
		for _, id in free.edges do
			local e = net.edges[id]
			if tried < 25 and table.find(W.closable(), e) then
				tried += 1
				if W.close(e, 100, "OBRAS") then
					local r = Route.find(net, home, to, { closed = closed(), jams = {} })
					T.ok(r, "sin desvío")
					T.ok(not table.find(r.edges, id), "pasa por la calle cortada")
					T.ok(r.cost >= free.cost - 0.01, "la ruta libre no era la mejor")
					avoided += 1
					W.reopen(true)
				end
				break
			end
		end
	end
	T.ok(avoided >= 10, `solo {avoided} de {tried} probadas`)
	T.eq(State.get("Closed"), "")
	T.eq(#emu.service("Workspace").Obstacles.Roadworks:GetChildren(), 0, "quedan vallas")
end)

T.test("el reloj avanza un día en 12 minutos y pasa por la noche", function()
	W.setHour(12)
	local Workspace = emu.service("Workspace")
	local at = State.get("ClockAt")
	T.near((State.get("ClockBase") + 360 * State.get("ClockRate")) % 24, 0, 0.01)
	T.ok(at <= Workspace:GetServerTimeNow())
end)

T.test("cada modo fija su hora y su clima", function()
	for _, m in Modes.LIST do
		W.beginMatch(m)
		T.near(State.get("ClockBase"), m.hour, 0.01)
		if m.weather then T.eq(State.get("Weather"), m.weather) end
	end
	T.ok(#Modes.LIST >= 8)
end)

T.test("el clima cambia solo", function()
	W.beginMatch(Modes.LIST[1])
	local seen = {}
	for _ = 1, 120 do
		emu.run(15, 1 / 2)
		seen[State.get("Weather")] = true
	end
	T.ok(seen.rain or seen.storm, "nunca llueve")
	T.ok(seen.clear or seen.cloudy)
end)

T.test("sin errores en ningún hilo", function() T.eq(#emu.errors, 0, emu.errors[1]) end)
