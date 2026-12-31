--!strict
-- Reloj de la ciudad, tiempo atmosférico y eventos aleatorios (obras, cortes, atascos, urgentes,
-- doble recompensa). El cliente pinta luz, lluvia y niebla a partir de este estado.
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local ServerStorage = game:GetService("ServerStorage")
local Modules = ReplicatedStorage:WaitForChild("Modules")
local CityPlan = require(Modules.World.CityPlan)
local Config = require(Modules.Game.Config)
local Kit = require(Modules.Util.Kit)
local Modes = require(Modules.Game.Modes)
local Net = require(Modules.Game.Net)
local RoadNetwork = require(Modules.World.RoadNetwork)
local Route = require(Modules.World.Route)
local State = require(Modules.Game.State)
local Props = require(ServerStorage:WaitForChild("WorldBuilder").Props)

local WeatherManager = {}
local rng = Random.new()

-- Hora actual: ClockBase + segundos transcurridos * ClockRate
function WeatherManager.setHour(hour: number)
	State.set("ClockBase", hour)
	State.set("ClockAt", workspace:GetServerTimeNow())
	State.set("ClockRate", 24 / Config.DAY_SECONDS)
end

local NEXT = {
	clear = { "clear", "cloudy", "cloudy" },
	cloudy = { "clear", "rain", "fog", "rain" },
	rain = { "cloudy", "storm", "clear" },
	storm = { "rain" },
	fog = { "clear", "cloudy" },
}
local forced: string? = nil
local nextWeatherAt = 0

function WeatherManager.setWeather(weather: string)
	State.set("Weather", weather)
end

function WeatherManager.setMode(mode: Modes.Mode)
	forced = mode.weather
	WeatherManager.setHour(mode.hour)
	WeatherManager.setWeather(mode.weather or (if rng:NextNumber() < 0.7 then "clear" else "cloudy"))
	nextWeatherAt = os.clock() + rng:NextNumber(90, 170)
end

------------------------------------------------------------------ eventos
type Closure = { edge: number, model: Model?, untilTime: number, jam: boolean }
local closures: { Closure } = {}
local roadworks: Folder

local function publish()
	local closed, jams = {}, {}
	for _, c in closures do
		table.insert(if c.jam then jams else closed, tostring(c.edge))
	end
	State.set("Closed", table.concat(closed, ","))
	State.set("Jams", table.concat(jams, ","))
end

-- ¿Se sigue llegando a todas las direcciones con estas calles cortadas?
function WeatherManager.allReachable(closed: { [number]: boolean }): boolean
	local net, plan = RoadNetwork.get(), CityPlan.get()
	local home = RoadNetwork.nearest(net, plan.pizzeria * Vector3.new(0, 0, -60), 200) :: RoadNetwork.Location
	local dist = Route.distances(net, home, { closed = closed, jams = {} })
	for _, a in plan.addresses do
		if closed[a.edge] or Route.distanceTo(net, dist, a.edge, a.s) == math.huge then
			return false
		end
	end
	return true
end

-- Calles que pueden cortarse: sin direcciones, sin puentes ni la salida de la pizzería
function WeatherManager.closable(): { RoadNetwork.Edge }
	local net, plan = RoadNetwork.get(), CityPlan.get()
	local used: { [number]: boolean } = {}
	for _, a in plan.addresses do
		used[a.edge] = true
	end
	local home = plan.pizzeria.Position
	local out = {}
	for _, e in net.edges do
		if e.straight and not used[e.id] and (e.class == "street" or e.class == "avenue") and e.length - e.trimA - e.trimB > 90 then
			local mid = RoadNetwork.sample(e, e.length / 2)
			if (mid - home).Magnitude > 260 and (mid.X > -480 or mid.X < -720) then
				table.insert(out, e)
			end
		end
	end
	return out
end

local function buildRoadworks(e: RoadNetwork.Edge, title: string): Model
	local model = Instance.new("Model")
	model.Name = "Roadworks"
	model.Parent = roadworks
	for _, side in { 1, -1 } do
		local s = if side == 1 then e.trimA + 14 else e.length - e.trimB - 14
		local p, dir = RoadNetwork.sample(e, s)
		local cf = CFrame.lookAlong(p, -dir * side)
		local k = Kit.new(cf, model)
		-- Vallas de lado a lado de la calzada; por la acera se puede volver a pie o en moto
		local n = math.max(1, math.floor(e.width / 12))
		for i = 1, n do
			Props.barrier(k:at(CFrame.new((i - 0.5 - n / 2) * e.width / n, 0, 0)), e.width / n - 1)
		end
		k:sign(0, 5.4, 0, 11, 4, `{title}\nSIGUE EL DESVÍO`, { back = Color3.fromRGB(250, 176, 40), color = Color3.fromRGB(24, 22, 20), depth = 0.4 })
		k:cyl(-4, 0, 0.3, 0.2, 5.6, Color3.fromRGB(60, 60, 64), Enum.Material.Metal, Kit.DECO)
		k:cyl(4, 0, 0.3, 0.2, 5.6, Color3.fromRGB(60, 60, 64), Enum.Material.Metal, Kit.DECO)
		for i = 1, 4 do
			Props.cone(k:at(CFrame.new((i - 2.5) * e.width / 5, 0, 8 + (i % 2) * 5)))
		end
	end
	return model
end

function WeatherManager.close(e: RoadNetwork.Edge, seconds: number, title: string): boolean
	local closed = Route.parseList(State.get("Closed"))
	closed[e.id] = true
	if not WeatherManager.allReachable(closed) then
		return false
	end
	table.insert(closures, { edge = e.id, model = buildRoadworks(e, title), untilTime = os.clock() + seconds, jam = false })
	publish()
	return true
end

function WeatherManager.jam(e: RoadNetwork.Edge, seconds: number)
	table.insert(closures, { edge = e.id, model = nil, untilTime = os.clock() + seconds, jam = true })
	publish()
end

function WeatherManager.reopen(all: boolean)
	local now, changed = os.clock(), false
	for i = #closures, 1, -1 do
		local c = closures[i]
		if all or now >= c.untilTime then
			if c.model then
				c.model:Destroy()
			end
			table.remove(closures, i)
			changed = true
		end
	end
	if changed then
		publish()
	end
end

local function announce(text: string, icon: string)
	Net.event("Toast"):FireAllClients(`{icon} {text}`, "event")
end

function WeatherManager.randomEvent(roll: number?): string
	local now = workspace:GetServerTimeNow()
	local r = roll or rng:NextNumber()
	if r < 0.5 then
		if #closures < 3 then
			local list = WeatherManager.closable()
			for _ = 1, 6 do
				local e = list[rng:NextInteger(1, #list)]
				if r < 0.17 then
					WeatherManager.jam(e, rng:NextNumber(60, 100))
					announce(`Atasco en {e.name}`, "🚗")
					return "jam"
				end
				local works = r < 0.34
				if WeatherManager.close(e, rng:NextNumber(80, 130), if works then "OBRAS" else "CALLE CORTADA") then
					announce(if works then `Obras en {e.name}: hay desvío` else `{e.name} cortada: hay desvío`, "🚧")
					return "closure"
				end
			end
		end
		return "none"
	elseif r < 0.75 then
		State.set("UrgentUntil", now + 50)
		announce("¡Hora punta! Los pedidos del próximo minuto van con prisa y pagan más", "⏱️")
		return "urgent"
	end
	State.set("DoubleUntil", now + 45)
	announce("¡Doble recompensa durante 45 segundos!", "💰")
	return "double"
end

local nextEventAt = 0
function WeatherManager.beginMatch(mode: Modes.Mode)
	WeatherManager.reopen(true)
	State.set("UrgentUntil", 0)
	State.set("DoubleUntil", 0)
	WeatherManager.setMode(mode)
	nextEventAt = os.clock() + 40 / mode.events
end

function WeatherManager.start()
	local f = Instance.new("Folder")
	f.Name = "Roadworks"
	f.Parent = workspace:FindFirstChild("Obstacles") or workspace
	roadworks = f
	publish()
	State.set("UrgentUntil", 0)
	State.set("DoubleUntil", 0)
	WeatherManager.setMode(Modes.LIST[1])
	task.spawn(function()
		while true do
			task.wait(1)
			local now = os.clock()
			WeatherManager.reopen(false)
			if not forced and now >= nextWeatherAt then
				nextWeatherAt = now + rng:NextNumber(90, 170)
				local options = (NEXT :: any)[State.get("Weather")] or NEXT.clear
				WeatherManager.setWeather(options[rng:NextInteger(1, #options)])
			end
			if State.get("Phase") == "playing" and now >= nextEventAt then
				local mode = Modes.byId[State.get("Mode")] or Modes.LIST[1]
				nextEventAt = now + rng:NextNumber(45, 75) / mode.events
				WeatherManager.randomEvent()
			end
		end
	end)
end

return WeatherManager
