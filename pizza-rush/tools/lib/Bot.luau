-- Repartidor automático: usa los mismos mandos y remotos que una persona.
local roblox = require("@lune/roblox")
local V = roblox.Vector3
local Bot = {}

function Bot.new(emu, client)
	local ctx = client.context
	local Route = emu.require(emu.modules.World.Route, ctx)
	local RN = emu.require(emu.modules.World.RoadNetwork, ctx)
	local State = emu.require(emu.modules.Game.State, ctx)
	local net = RN.get()
	local touch = client.require("InputController").touch
	local Bikes = client.require("BikeController")
	local bot = { recovers = 0, topSpeed = 0 }

	function bot.root()
		return client.player.Character and client.player.Character:FindFirstChild("HumanoidRootPart")
	end
	-- Caminar: se desplaza a velocidad de paseo (el emulador no simula humanoides)
	function bot.walk(target, reach)
		return emu.waitFor(function()
			local root = bot.root()
			local d = (target - root.Position) * V.new(1, 0, 1)
			if d.Magnitude <= (reach or 3) then
				return true
			end
			local p = root.Position + d.Unit * math.min(d.Magnitude, 22 / 60)
			root.CFrame = emu.CFrame.lookAlong(V.new(p.X, target.Y + (reach and 0 or 0), p.Z), d.Unit)
			return false
		end, 25)
	end
	function bot.mount()
		local bike = Bikes.myBike()
		local p = bike.PrimaryPart.Position
		if (bot.root().Position - p).Magnitude > 11 then
			bot.walk(V.new(p.X, bot.root().Position.Y, p.Z), 6)
		end
		client.fire("Mount")
		return emu.waitFor(function()
			return Bikes.ride ~= nil
		end, 3)
	end
	-- Conduce por carretera hasta `radius` studs de `goal`
	function bot.drive(goal, radius, limit, accept)
		local to = RN.nearest(net, goal, 300, accept)
		local start = emu.now
		local at, route, lastPos, still, arrived = 1, nil, nil, 0, false
		local function plan()
			local p = Bikes.ride.chassis.Position
			local blocks = { closed = Route.parseList(State.get("Closed")), jams = Route.parseList(State.get("Jams")) }
			route = Route.find(net, RN.nearest(net, p, 400), to, blocks, Bikes.ride.chassis.CFrame.LookVector)
			at, arrived = 1, false
		end
		plan()
		if not route then
			return false, "sin ruta"
		end
		local ok = emu.waitFor(function()
			local ride = Bikes.ride
			if not ride then
				return true
			end
			local cf, speed = ride.chassis.CFrame, ride.state.speed
			local p = cf.Position
			bot.topSpeed = math.max(bot.topSpeed, speed)
			if (goal - p).Magnitude < radius and speed < 14 then
				return true
			end
			-- Punto a seguir por delante en la ruta
			while at < #route.points and (route.points[at] - p).Magnitude < 9 + math.abs(speed) * 0.24 do
				at += 1
			end
			local target = route.points[at]
			if at == #route.points and (target - p).Magnitude < 14 then
				arrived = true
			end
			if arrived then -- desde el final de la calle, derecho a la meta sin volver atrás
				target = goal
			end
			local d = target - p
			local look = cf.LookVector
			local turn = math.atan2(look.X * d.Z - look.Z * d.X, look.X * d.X + look.Z * d.Z)
			-- Curva venidera: frena según el ángulo a 40 studs
			local ahead = route.points[math.min(at + 3, #route.points)] - p
			local bend = math.abs(math.atan2(look.X * ahead.Z - look.Z * ahead.X, look.X * ahead.X + look.Z * ahead.Z))
			local left = route.length - (route.cum[at] or 0)
			local want = math.min(86 / (1 + bend * 3 + math.abs(turn) * 2), 13 + left * 0.45 + (target - p).Magnitude * 0.3)
			if (goal - p).Magnitude < radius + 6 then
				want = if (goal - p).Magnitude < radius then 0 else 5
			end
			touch.steer = math.clamp(turn * 2.4, -1, 1)
			touch.throttle = math.clamp((want - speed) / 10, -1, 1)
			if lastPos and (p - lastPos).Magnitude < 0.03 then
				still += 1
			else
				still = 0
			end
			lastPos = p
			if still > 60 * 3 then
				still = 0
				bot.recovers += 1
				if bot.log then
					print("   atasco en", p, "meta", goal, "punto", at, "/", #route.points, route.points[at], "vel", speed, "want", want, emu.lastHit)
				end
				client.fire("Recover")
				emu.run(0.3, 1 / 60)
				plan()
			end
			return false
		end, limit or 150)
		touch.steer, touch.throttle = 0, 0
		if not ok then
			local p = Bikes.ride and Bikes.ride.chassis.Position
			return false, `tiempo agotado a {p and (goal - p).Magnitude} studs, en {p}`
		end
		return true, emu.now - start
	end
	function bot.stop()
		touch.steer = 0
		emu.waitFor(function()
			if Bikes.ride then
				touch.throttle = if Bikes.ride.state.speed > 1.5 then -1 else 0
				return Bikes.ride.state.speed <= 1.5
			end
			return true
		end, 4)
		touch.throttle = 0
		client.fire("Dismount")
		return emu.waitFor(function()
			return Bikes.ride == nil
		end, 3)
	end
	return bot
end

return Bot
