local T = require("./T")
local Project = require("../tools/lib/Project")
local roblox = require("@lune/roblox")
local V = roblox.Vector3
local emu = Project.emulator()
local CF = emu.CFrame
local B = emu.modules.Bike
local Dyn, Catalog, Factory = emu.require(B.BikeDynamics), emu.require(B.BikeCatalog), emu.require(B.BikeFactory)
local stats = Catalog.tuned("scooter_classic", Catalog.defaultLoadout("scooter_classic"))

-- Integrador: chasis puntual con orientación que sigue al objetivo como AlignOrientation
local function sim(ray, start, yaw)
	local s = { pos = start, vel = V.zero, rot = CF.Angles(0, yaw, 0), state = Dyn.newState(yaw), landings = {}, minGround = 99, tilt = 0 }
	function s.run(t, input, opts)
		opts = opts or {}
		local dt = 1 / 60
		for _ = 1, math.round(t / dt) do
			local function contact(z)
				local o = s.pos + s.rot * V.new(0, Dyn.RAY_UP, z)
				-- en el aire se mide hacia abajo del mundo: una moto boca abajo también encuentra el suelo
				local dir = -(s.state.grounded and s.rot.UpVector or V.yAxis) * Dyn.RAY_LENGTH
				if not s.state.grounded then
					o = s.pos + V.new(0, Dyn.RAY_UP, 0) + (s.rot.LookVector * V.new(1, 0, 1)) * -z
				end
				local h = ray(o, dir)
				return h and { dist = h.dist - Dyn.RAY_UP, normal = h.normal, grip = opts.grip or 1, boost = h.boost }
			end
			local inp = type(input) == "function" and input(s) or input
			local out = Dyn.step(s.state, inp, s.vel, contact(-Dyn.AXLE), contact(Dyn.AXLE), opts.stats or stats, opts.weather or 1, dt)
			if out.setVelocity then
				s.vel = out.setVelocity
			end
			if out.landed then
				table.insert(s.landings, out.landed)
			end
			s.vel += (out.accel - V.yAxis * Dyn.GRAVITY) * dt
			s.pos += s.vel * dt
			s.rot = s.rot:Lerp(out.target, 0.5)
			if opts.watch then
				opts.watch(s)
			end
		end
		return s
	end
	return s
end
local function flat(o, dir)
	if dir.Y >= 0 then return nil end
	local t = -o.Y / dir.Y
	return t >= 0 and t <= 1 and { dist = dir.Magnitude * t, normal = V.yAxis } or nil
end

T.test("en reposo se asienta a la altura de marcha y no oscila", function()
	local s = sim(flat, V.new(0, 5, 0), 0).run(3, { throttle = 0, steer = 0, drift = false })
	T.near(s.pos.Y, Dyn.RIDE_HEIGHT, 0.05, "altura")
	T.near(s.vel.Magnitude, 0, 0.2, "velocidad residual")
end)

T.test("aceleración progresiva hasta la punta sin pasarse", function()
	local s = sim(flat, V.new(0, 2.1, 0), 0)
	s.run(1, { throttle = 1, steer = 0, drift = false })
	local v1 = s.vel.Magnitude
	T.ok(v1 > 28 and v1 < 60, `a 1 s va a {v1}`)
	s.run(9, { throttle = 1, steer = 0, drift = false })
	T.near(s.vel.Magnitude, stats.topSpeed, 4, "punta")
	T.ok(s.pos.Z < -400, "avanza hacia -Z")
end)

T.test("frena de punta a parado en una distancia razonable y luego da marcha atrás", function()
	local s = sim(flat, V.new(0, 2.1, 0), 0)
	s.run(8, { throttle = 1, steer = 0, drift = false })
	local z = s.pos.Z
	s.run(1.05, { throttle = -1, steer = 0, drift = false })
	T.ok(math.abs(s.pos.Z - z) < 60, `frenó en {math.abs(s.pos.Z - z)}`)
	s.run(2, { throttle = -1, steer = 0, drift = false })
	T.near(s.state.speed, -Dyn.REVERSE, 2, "marcha atrás")
end)

T.test("gira a la derecha con entrada derecha, se inclina hacia dentro y no derrapa sin querer", function()
	local s = sim(flat, V.new(0, 2.1, 0), 0)
	s.run(1.2, { throttle = 1, steer = 0, drift = false })
	s.run(0.7, { throttle = 0.4, steer = 1, drift = false })
	T.ok(s.vel.X > 5, "debería ir hacia +X")
	T.ok(s.state.lean < -0.15, `inclinación {s.state.lean}`)
	local f = s.rot.LookVector
	T.ok(s.vel.Unit:Dot(f) > 0.96, "la moto desliza en exceso")
end)

T.test("a velocidad urbana puede doblar una esquina de calle (radio < 30)", function()
	local v = 42
	local r = v / Dyn.maxYawRate(v, 1)
	T.ok(r < 30, `radio {r}`)
	T.ok(90 / Dyn.maxYawRate(90, 1) > 70, "a 90 no debe girar como a 40")
end)

T.test("el derrape desliza más que la conducción normal y premia con turbo", function()
	local s = sim(flat, V.new(0, 2.1, 0), 0)
	s.run(5, { throttle = 1, steer = 0, drift = false })
	s.run(1.2, { throttle = 1, steer = 1, drift = true })
	local slip = 1 - s.vel.Unit:Dot(s.rot.LookVector)
	T.ok(slip > 0.02, `deslizamiento {slip}`)
	T.ok(s.state.drifting)
	s.run(0.05, { throttle = 1, steer = 0, drift = false })
	T.ok(s.state.turbo > 0.3, "sin turbo al soltar")
	T.ok(s.vel.Magnitude > 40, "el derrape no debe frenar en seco")
end)

T.test("con lluvia hay menos agarre", function()
	local function lateral(w)
		local s = sim(flat, V.new(0, 2.1, 0), 0)
		s.run(6, { throttle = 1, steer = 0, drift = false }, { weather = w })
		s.run(0.6, { throttle = 1, steer = 1, drift = false }, { weather = w })
		return 1 - s.vel.Unit:Dot(s.rot.LookVector)
	end
	T.ok(lateral(0.5) > lateral(1), "la lluvia no cambia nada")
end)

-- Rampa grande de la ciudad (34 de largo, 9 de alto) en z ∈ [-134, -100]
local function rampRay(o, dir)
	if dir.Y >= 0 then return nil end
	local best = flat(o, dir)
	local n = V.new(0, 34, 9).Unit
	local p0 = V.new(0, 0, -100)
	local dn = dir:Dot(n)
	if dn < 0 then
		local t = (p0 - o):Dot(n) / dn
		local h = o + dir * t
		if t >= 0 and t <= 1 and h.Z <= -100 and h.Z >= -134 and (not best or dir.Magnitude * t < best.dist) then
			best = { dist = dir.Magnitude * t, normal = n }
		end
	end
	return best
end

T.test("el salto de rampa vuela, aterriza de pie y la suspensión absorbe sin rebotar", function()
	local s = sim(rampRay, V.new(0, 2.1, 160), 0)
	local peak, minY = 0, 99
	s.run(9, { throttle = 1, steer = 0, drift = false }, { watch = function(x)
		peak = math.max(peak, x.pos.Y)
		if #x.landings > 0 then minY = math.min(minY, x.pos.Y) end
	end })
	T.ok(#s.landings >= 1, "no ha aterrizado")
	T.ok(s.landings[1].airTime > 0.5, `vuelo de {s.landings[1].airTime} s`)
	T.ok(peak > 13, `altura máxima {peak}`)
	T.ok(minY > 0.75, `el chasis toca el suelo ({minY})`)
	T.ok(s.rot.UpVector.Y > 0.98, "ha quedado torcida")
	T.near(s.pos.Y, Dyn.RIDE_HEIGHT, 0.15, "altura final")
	T.ok(#s.landings <= 2, `{#s.landings} rebotes`)
end)

T.test("truco + freno en el aire completa un mortal y queda contado", function()
	local tall = function(o, dir) return flat(o, dir) end
	local s = sim(tall, V.new(0, 90, 0), 0)
	s.vel = V.new(0, 30, -80)
	s.run(1.05, { throttle = -1, steer = 0, drift = true })
	s.run(3, { throttle = 0, steer = 0, drift = false })
	T.ok(#s.landings >= 1)
	T.ok(s.landings[1].flips >= 1, `mortales {s.landings[1].flips}`)
	T.ok(s.rot.UpVector.Y > 0.98)
end)

T.test("en una cuesta de montaña parada no se va hacia atrás y puede arrancar", function()
	local n = V.new(0, 1, 0.22).Unit
	local function hill(o, dir)
		local dn = dir:Dot(n)
		if dn >= 0 then return nil end
		local t = -o:Dot(n) / dn
		return t >= 0 and t <= 1 and { dist = dir.Magnitude * t, normal = n } or nil
	end
	local s = sim(hill, V.new(0, 2.6, 0), 0)
	s.run(2, { throttle = 0, steer = 0, drift = false })
	T.near(s.pos.Z, 0, 1.5, "deriva")
	s.run(6, { throttle = 1, steer = 0, drift = false })
	T.ok(s.state.speed > 60, `sube a {s.state.speed}`)
end)

T.test("las motos están equilibradas: diferencias pequeñas y mejoras con tope", function()
	local lo, hi = math.huge, 0
	for _, bike in Catalog.BIKES do
		local best = Catalog.defaultLoadout(bike.id)
		best.engine, best.exhaust, best.tires, best.brakes, best.suspension, best.handlebar = "stage2", "titanium", "sport", "ceramic", "race", "wide"
		local base, tuned = Catalog.tuned(bike.id, Catalog.defaultLoadout(bike.id)), Catalog.tuned(bike.id, best)
		lo, hi = math.min(lo, base.topSpeed), math.max(hi, tuned.topSpeed)
		for stat, cap in Catalog.CAPS do
			T.ok(tuned[stat] <= base[stat] * cap + 1e-6, `{bike.id}.{stat} supera el tope`)
		end
	end
	T.ok(hi / lo < 1.16, `la mejor moto es {hi / lo} veces la peor`)
end)

T.test("todas las motos y todas las piezas se construyen, cuelgan del chasis y se ven distintas", function()
	for _, bike in Catalog.BIKES do
		local base = Factory.build(bike.id, Catalog.defaultLoadout(bike.id))
		local welded = {}
		for _, d in base:GetDescendants() do
			if d:IsA("WeldConstraint") or d:IsA("Motor6D") then
				welded[d.Part1] = true
			end
		end
		for _, d in base:GetDescendants() do
			if d:IsA("BasePart") and d ~= base.PrimaryPart then
				T.ok(welded[d], `{bike.id}: {d.Name} está suelta`)
			end
		end
		for _, name in { "RiderSeat", "GripL", "GripR", "HeadLight", "TailLight" } do
			T.ok(base:FindFirstChild(name, true), `{bike.id} sin {name}`)
		end
	end
	local function signature(l)
		local out = {}
		for _, d in Factory.build("street_racer", l):GetDescendants() do
			if d:IsA("BasePart") then
				table.insert(out, `{d.Size}{d.Color}{d.CFrame}{tostring(d.Material)}{d:GetAttribute("Flame")}{d:GetAttribute("Rainbow")}`)
			elseif d:IsA("TextLabel") then
				table.insert(out, d.Text)
			elseif d:IsA("Trail") then
				table.insert(out, tostring(d.Color))
			end
		end
		return table.concat(out)
	end
	for _, slot in Catalog.SLOTS do
		do
			local seen = {}
			for _, p in slot.parts do
				local l = Catalog.defaultLoadout("street_racer")
				l[slot.id] = p.id
				local sig = signature(l)
				T.ok(not seen[sig], `{slot.id}/{p.id} no cambia el aspecto (igual que {seen[sig]})`)
				seen[sig] = p.id
			end
		end
	end
end)

T.test("un modelo definitivo en BikeAssets sustituye a las piezas provisionales y sigue pintándose", function()
	local new = emu.create
	local m = new("Model")
	m.Name = "street_racer_Body"
	local p = new("Part")
	p.Name, p.Size = "Mesh", V.new(1, 1, 3)
	p:SetAttribute("Paint", true)
	p.Parent = m
	m.PrimaryPart = p
	m.Parent = emu.service("ReplicatedStorage").BikeAssets
	local l = Catalog.defaultLoadout("street_racer")
	l.paint = "azul"
	if not Catalog.partById.paint.azul then l.paint = Catalog.SLOTS[1].parts[2].id end
	local bike = Factory.build("street_racer", l)
	local mesh = bike.Body:FindFirstChild("Mesh", true)
	T.ok(mesh, "no usa el modelo")
	T.eq(tostring(mesh.Color), tostring(Catalog.partById.paint[l.paint].look.color))
	T.ok(mesh.Massless and not mesh.CanCollide and mesh:FindFirstChildOfClass("WeldConstraint"))
	T.eq(bike.Body.Core.Transparency, 1)
	T.ok(bike:FindFirstChild("RiderSeat", true))
	T.eq(Factory.build("scooter_classic", Catalog.defaultLoadout("scooter_classic")).Body:FindFirstChild("Mesh", true), nil)
	m:Destroy()
end)

T.test("a 10, 15 y 30 fotogramas por segundo no rebota ni se hunde (móviles lentos)", function()
	for _, fps in { 10, 15, 30, 60 } do
		local state = Dyn.newState(0)
		local pos, vel, dt = V.new(0, 3.5, 0), V.zero, 1 / fps
		local low, high = 99, 0
		for i = 1, fps * 8 do
			local function hit()
				local d = pos.Y
				return d > 0 and d < Dyn.RAY_LENGTH - Dyn.RAY_UP and { dist = d, normal = V.yAxis, grip = 1 } or nil
			end
			local out = Dyn.step(state, { throttle = 1, steer = 0, drift = false }, vel, hit(), hit(), stats, 1, dt)
			if out.setVelocity then vel = out.setVelocity end
			-- El motor de Roblox integra a 240 Hz con la fuerza fija durante el fotograma
			for _ = 1, 240 / fps do
				vel += (out.accel - V.yAxis * Dyn.GRAVITY) / 240
				pos += vel / 240
			end
			if i > fps * 3 then low, high = math.min(low, pos.Y), math.max(high, pos.Y) end
		end
		T.ok(high - low < 0.5 and math.abs(pos.Y - Dyn.RIDE_HEIGHT) < 0.5, `{fps} fps: altura entre {low} y {high}`)
		T.ok(vel.Magnitude > stats.topSpeed * 0.85 and vel.Magnitude < stats.topSpeed * 1.1, `{fps} fps: punta {vel.Magnitude}`)
	end
end)

local IDLE = { throttle = 0.5, steer = 0, drift = false }
T.test("el botón de salto despega, y en el aire da un giro completo y cae recta", function()
	local s = sim(flat, V.new(0, 2.1, 0), 0).run(2, { throttle = 1, steer = 0, drift = false })
	local peak = 0
	local yaw = s.state.yaw
	s.run(0.05, { throttle = 1, steer = 0, drift = false, jump = true })
	s.run(0.35, IDLE, { watch = function(x) peak = math.max(peak, x.pos.Y) end })
	T.ok(not s.state.grounded and peak > 9, `altura {peak}`)
	s.run(0.05, { throttle = 0.5, steer = 0, drift = false, jump = true })
	s.run(2.5, IDLE, { watch = function(x) peak = math.max(peak, x.pos.Y) end })
	T.eq(#s.landings, 1, "aterrizajes")
	T.ok(s.landings[1].spins >= 2, `medias vueltas {s.landings[1].spins}`)
	T.ok(s.landings[1].airTime > 0.9 and s.landings[1].airTime < 2.6, `vuelo {s.landings[1].airTime}`)
	T.near(math.cos(s.state.yaw - yaw), 1, 0.01, "rumbo tras el giro")
	T.ok(s.rot.UpVector.Y > 0.98)
end)
T.test("mantener el salto pulsado no salta sin parar", function()
	local s = sim(flat, V.new(0, 2.1, 0), 0)
	s.run(6, { throttle = 1, steer = 0, drift = false, jump = true })
	T.eq(#s.landings, 1)
end)
T.test("con freno y el botón, mortal hacia atrás completo y premiado", function()
	local s = sim(flat, V.new(0, 60, 0), 0)
	s.vel = V.new(0, 20, -60)
	s.run(0.2, IDLE)
	s.run(0.05, { throttle = -1, steer = 0, drift = false, jump = true })
	s.run(3, { throttle = 0, steer = 0, drift = false })
	T.ok(s.landings[1].flips >= 1, `mortales {s.landings[1].flips}`)
	T.ok(s.rot.UpVector.Y > 0.98)
end)
T.test("caballito: sube, se mantiene, se cuenta al bajar y no se hace parado", function()
	local s = sim(flat, V.new(0, 2.1, 0), 0)
	s.run(0.5, { throttle = 0, steer = 0, drift = false, wheelie = true })
	T.near(s.state.wheelie, 0, 0.01)
	s.run(2, { throttle = 1, steer = 0, drift = false })
	s.run(2, { throttle = 1, steer = 0, drift = false, wheelie = true })
	T.ok(s.state.wheelie > 0.6 and s.state.wheelieTime > 1.8)
	local out = Dyn.step(s.state, IDLE, s.vel, { dist = 2, normal = V.yAxis, grip = 1 }, { dist = 2, normal = V.yAxis, grip = 1 }, stats, 1, 1 / 60)
	T.near(out.wheelieEnd, 2, 0.1)
	s.run(1, { throttle = 1, steer = 0, drift = false })
	T.near(s.state.wheelie, 0, 0.02)
end)
T.test("hay 12 motos, todas con su equipamiento de serie válido", function()
	T.eq(#Catalog.BIKES, 12)
	for _, b in Catalog.BIKES do
		for slot, id in b.kit or {} do
			T.ok(Catalog.partById[slot] and Catalog.partById[slot][id], `{b.id}: {slot}/{id}`)
		end
	end
end)
