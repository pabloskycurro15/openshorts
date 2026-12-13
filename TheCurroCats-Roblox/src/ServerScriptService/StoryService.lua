-- THE CURRO CATS - Modo Historia (servidor)
-- ModuleScript en ServerScriptService. Lo inicia GameServer con StoryService.init(ctx).
-- Cada mision corre en su propia tarea por jugador. Todo se comprueba en el servidor
-- (posiciones reales del personaje): el cliente solo dibuja dialogos, balizas y camara.

local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local Debris = game:GetService("Debris")

local StoryConfig = require(ReplicatedStorage:WaitForChild("StoryConfig"))

local Story = {}
local ctx
local runs = {} -- [player] = estado de la mision en curso

local C = Color3.fromRGB
local M = Enum.Material

----------------------------------------------------------------------
-- Utilidades
----------------------------------------------------------------------
local function flat(v)
	return Vector3.new(v.X, 0, v.Z)
end

local function hrpOf(p)
	local char = p.Character
	local hum = char and char:FindFirstChildOfClass("Humanoid")
	local hrp = char and char:FindFirstChild("HumanoidRootPart")
	if hum and hrp and hum.Health > 0 then
		return hrp, hum
	end
	return nil
end

local function newPart(parent, size, cf, color, mat, sphere)
	local p = Instance.new("Part")
	p.Anchored = true
	p.CanCollide = false
	p.CanQuery = false
	p.CanTouch = false
	p.Size = size
	p.CFrame = cf
	p.Color = color
	p.Material = mat or M.SmoothPlastic
	p.TopSurface = Enum.SurfaceType.Smooth
	p.BottomSurface = Enum.SurfaceType.Smooth
	if sphere then
		local m = Instance.new("SpecialMesh")
		m.MeshType = Enum.MeshType.Sphere
		m.Parent = p
	end
	p.Parent = parent
	return p
end

-- Rata cartoon (villanos): antifaz de bandido, orejas grandes y cola rosa.
-- opts: scale, crown, cape, color
local function makeRat(parent, opts)
	opts = opts or {}
	local s = opts.scale or 1
	local fur = opts.color or C(140, 140, 150)
	local pink = C(255, 170, 190)
	local m = Instance.new("Model")
	m.Name = opts.name or "RataBandida"
	local function at(x, y, z)
		return CFrame.new(x * s, y * s, z * s)
	end
	local body = newPart(m, Vector3.new(2.2, 2.4, 2.6) * s, at(0, 1.6, 0), fur, M.SmoothPlastic, true)
	m.PrimaryPart = body
	newPart(m, Vector3.new(1.5, 1.6, 0.8) * s, at(0, 1.4, -1.05), C(220, 220, 228), M.SmoothPlastic, true)
	local head = newPart(m, Vector3.new(1.8, 1.6, 2) * s, at(0, 3.2, -0.5), fur, M.SmoothPlastic, true)
	head.Name = "Head"
	newPart(m, Vector3.new(0.8, 0.7, 1.1) * s, at(0, 3, -1.5), fur, M.SmoothPlastic, true)
	newPart(m, Vector3.new(0.4, 0.4, 0.4) * s, at(0, 3.1, -2.05), pink, M.SmoothPlastic, true)
	for _, x in ipairs({ -1, 1 }) do
		newPart(m, Vector3.new(1.4, 1.4, 0.3) * s, at(x * 0.85, 4.1, -0.2), fur, M.SmoothPlastic, true)
		newPart(m, Vector3.new(1, 1, 0.32) * s, at(x * 0.85, 4.1, -0.25), pink, M.SmoothPlastic, true)
		newPart(m, Vector3.new(0.38, 0.45, 0.2) * s, at(x * 0.38, 3.45, -1.4), C(20, 20, 24), M.SmoothPlastic, true)
		newPart(m, Vector3.new(0.12, 0.14, 0.1) * s, at(x * 0.34, 3.55, -1.5), C(255, 255, 255), M.SmoothPlastic, true)
		newPart(m, Vector3.new(0.6, 0.7, 0.9) * s, at(x * 0.7, 0.35, -0.5), pink, M.SmoothPlastic, true)
	end
	-- Antifaz de bandido
	newPart(m, Vector3.new(1.9, 0.45, 0.3) * s, at(0, 3.45, -1.3), C(30, 30, 40), M.SmoothPlastic)
	-- Cola
	local tail = newPart(m, Vector3.new(0.25, 0.25, 3.2) * s, at(0, 1, 2.6) * CFrame.Angles(0.35, 0, 0), pink, M.SmoothPlastic)
	tail.Name = "Tail"
	if opts.crown then
		newPart(m, Vector3.new(1.4, 0.7, 1.4) * s, at(0, 4.3, -0.5), C(255, 205, 50), M.Metal)
		for i = 0, 4 do
			local a = i / 5 * math.pi * 2
			newPart(m, Vector3.new(0.3, 0.6, 0.3) * s, at(math.cos(a) * 0.55, 4.9, -0.5 + math.sin(a) * 0.55), C(255, 205, 50), M.Metal)
		end
	end
	if opts.cape then
		newPart(m, Vector3.new(2.6, 2.8, 0.2) * s, at(0, 1.9, 1.3), C(200, 30, 60), M.Fabric)
	end
	if opts.sack then
		newPart(m, Vector3.new(1.4, 1.6, 1.4) * s, at(1.4, 2.4, 0.6), C(200, 170, 110), M.Fabric, true)
		local sign = newPart(m, Vector3.new(0.9, 0.9, 0.1) * s, at(1.4, 2.4, -0.11), C(90, 170, 90), M.SmoothPlastic)
		local _ = sign
	end
	m.Parent = parent
	return m
end

-- Confeti de colores (para celebrar y para "atrapar" ratas sin violencia)
local function confetti(pos, n)
	local holder = newPart(workspace, Vector3.new(0.2, 0.2, 0.2), CFrame.new(pos), C(255, 255, 255))
	holder.Transparency = 1
	local pe = Instance.new("ParticleEmitter")
	pe.Color = ColorSequence.new({
		ColorSequenceKeypoint.new(0, C(255, 90, 140)),
		ColorSequenceKeypoint.new(0.33, C(255, 220, 60)),
		ColorSequenceKeypoint.new(0.66, C(90, 200, 255)),
		ColorSequenceKeypoint.new(1, C(140, 255, 120)),
	})
	pe.Size = NumberSequence.new(0.5, 0.2)
	pe.Speed = NumberRange.new(14, 26)
	pe.SpreadAngle = Vector2.new(180, 180)
	pe.Lifetime = NumberRange.new(1, 1.8)
	pe.Acceleration = Vector3.new(0, -25, 0)
	pe.RotSpeed = NumberRange.new(-200, 200)
	pe.Rate = 0
	pe.LightEmission = 0.3
	pe.Parent = holder
	pe:Emit(n or 60)
	Debris:AddItem(holder, 3)
end

-- Mueve un modelo por una ruta de puntos (suelo y = 0 salvo que el punto diga otra cosa)
local function mover(model, path, speed, yOffset)
	local self = { model = model, path = path, speed = speed, i = 1, pos = path[1], done = false, y = yOffset or 0 }
	function self.step(dt)
		if self.done then
			return true
		end
		local target = self.path[self.i + 1]
		if not target then
			self.done = true
			return true
		end
		local dir = target - self.pos
		local dist = dir.Magnitude
		local stepLen = self.speed * dt
		if dist <= stepLen then
			self.pos = target
			self.i += 1
		else
			self.pos = self.pos + dir.Unit * stepLen
		end
		local ahead = self.path[self.i + 1] or target
		local look = flat(ahead - self.pos)
		if look.Magnitude < 0.05 then
			look = Vector3.new(0, 0, -1)
		end
		self.model:PivotTo(CFrame.lookAt(self.pos, self.pos + look) + Vector3.new(0, self.y, 0))
		return false
	end
	model:PivotTo(CFrame.new(path[1]) + Vector3.new(0, self.y, 0))
	return self
end

-- Vehiculo "de atrezo" anclado (furgoneta de ratas, moto de la Rayas)
local function propVehicle(parent, specId, cf, color)
	local spec = ctx.Config.Cars[specId]
	local car = ctx.CarBuilder.build(spec, cf, { drivable = false, color = color })
	for _, d in ipairs(car:GetDescendants()) do
		if d:IsA("BasePart") then
			d.Anchored = true
			d.CanCollide = false
			d.CanTouch = false
		elseif d:IsA("ProximityPrompt") or d:IsA("Seat") or d:IsA("VehicleSeat") then
			if d:IsA("ProximityPrompt") then
				d:Destroy()
			end
		end
	end
	for _, d in ipairs(car:GetDescendants()) do
		if d:IsA("Seat") or d:IsA("VehicleSeat") then
			d.Disabled = true
		end
	end
	car.Parent = parent
	return car
end

----------------------------------------------------------------------
-- Estado de mision
----------------------------------------------------------------------
local Abort = {}

local function setObjective(p, text)
	p:SetAttribute("StoryObjective", text)
end

local function say(p, lines, focus)
	if not lines or #lines == 0 then
		return
	end
	ctx.Notify:FireClient(p, "story_dialog", lines, focus)
	task.wait(#lines * 3.4 + 0.4)
end

-- Comprueba que la mision sigue viva; si no, lanza Abort
local function alive(p, run)
	if runs[p] ~= run or not p.Parent or run.aborted then
		error(Abort)
	end
	local hrp, hum = hrpOf(p)
	if not hrp then
		run.failText = "Tu gato necesita descansar. Intentalo otra vez!"
		error(Abort)
	end
	return hrp, hum
end

local function fail(run, text)
	run.failText = text
	error(Abort)
end

local function checkpoints(p, run, list)
	ctx.Notify:FireClient(p, "story_cp", list, 1)
end

local function waypoint(p, pos, name)
	ctx.Notify:FireClient(p, "waypoint", pos, name)
end

-- Espera a que el jugador llegue a pos (radio r). Con timeLimit falla al acabarse.
local function reach(p, run, pos, r, opts)
	opts = opts or {}
	while true do
		local hrp = alive(p, run)
		if opts.tick then
			opts.tick(task.wait())
		else
			task.wait(0.15)
		end
		if run.deadline and os.clock() > run.deadline then
			fail(run, opts.timeText or "Se acabo el tiempo!")
		end
		hrp = alive(p, run)
		if (flat(hrp.Position) - flat(pos)).Magnitude <= r and (not opts.y or math.abs(hrp.Position.Y - pos.Y) < 12) then
			return
		end
	end
end

local function startTimer(p, run, secs)
	run.timeTotal = secs
	run.deadline = os.clock() + secs
	ctx.Notify:FireClient(p, "timer", secs)
end

local function timeLeft(run)
	if not run.deadline then
		return nil
	end
	return math.max(0, run.deadline - os.clock())
end

-- Vehiculo de mision: el jugador se sube con una baliza encima
local function missionVehicle(p, run, specId, cf, color)
	local spec = ctx.Config.Cars[specId]
	local car = ctx.CarBuilder.build(spec, cf, { name = spec.name .. " (mision)", color = color })
	car:SetAttribute("Owner", p.UserId)
	car:SetAttribute("Mission", true)
	ctx.setupCar(car, spec, false)
	table.insert(run.cleanup, car)
	return car
end

local function waitInVehicle(p, run, car, text)
	setObjective(p, text or "Sube al vehiculo")
	local seat = car:FindFirstChild("DriverSeat")
	waypoint(p, seat and seat.Position or car:GetPivot().Position, "Sube aqui")
	while true do
		local _, hum = alive(p, run)
		if not car.Parent then
			fail(run, "El vehiculo de la mision ha desaparecido")
		end
		if hum.SeatPart and hum.SeatPart:IsDescendantOf(car) then
			waypoint(p, nil)
			return
		end
		task.wait(0.2)
	end
end

----------------------------------------------------------------------
-- MISIONES
----------------------------------------------------------------------
local L
local missions = {}

-- 1. Bienvenidos a Curro City
missions[1] = function(p, run)
	local plaza = Vector3.new(-120, 0, -128)
	local abuelo = ctx.CatBuilder.build({
		fur = C(200, 200, 205), belly = C(240, 240, 240), muzzle = C(250, 250, 250), ears = C(190, 190, 195),
		earInner = C(230, 170, 170), paws = C(240, 240, 240), tail = C(200, 200, 205), eyes = C(120, 180, 220),
		eyeOpen = 0.6, nose = C(220, 140, 140), collar = C(150, 90, 50), headScale = 1, bodyScale = 1.1, size = 1,
	}, { name = "Abuelo Bigotes", anchorRoot = true, accessories = { "Gafas" } })
	ctx.CatBuilder.anchorAll(abuelo)
	ctx.CatBuilder.place(abuelo, CFrame.lookAt(plaza, plaza + Vector3.new(0, 0, 10)))
	abuelo.Parent = run.folder
	setObjective(p, "Ve a la fuente de la Plaza de Milica y habla con el Abuelo Bigotes")
	waypoint(p, plaza, "Abuelo Bigotes")
	reach(p, run, plaza, 9)
	waypoint(p, nil)
	say(p, StoryConfig.Missions[1].outro, plaza + Vector3.new(0, 3, 0))
	-- Monedas brillantes alrededor de la plaza
	local coins = {}
	for i = 1, 5 do
		local a = i / 5 * math.pi * 2
		local pos = plaza + Vector3.new(math.cos(a) * 30, 2.5, math.sin(a) * 30 + 20)
		local c = newPart(run.folder, Vector3.new(0.6, 3.4, 3.4), CFrame.new(pos) * CFrame.Angles(0, a, 0), C(255, 215, 60), M.Neon)
		c.Shape = Enum.PartType.Cylinder
		table.insert(coins, c)
	end
	local got = 0
	setObjective(p, "Recoge las 5 monedas brillantes (0/5)")
	checkpoints(p, run, nil)
	while got < 5 do
		local hrp = alive(p, run)
		for _, c in ipairs(coins) do
			if c.Parent and (hrp.Position - c.Position).Magnitude < 6 then
				confetti(c.Position, 25)
				c:Destroy()
				got += 1
				setObjective(p, "Recoge las 5 monedas brillantes (" .. got .. "/5)")
				ctx.Notify:FireClient(p, "coin", 0)
			elseif c.Parent then
				c.CFrame = c.CFrame * CFrame.Angles(0.06, 0, 0)
			end
		end
		task.wait(0.05)
	end
end

-- 2. Ruedas prestadas (contrarreloj hasta el banco)
missions[2] = function(p, run)
	local hrp = alive(p, run)
	local pos = hrp.Position + hrp.CFrame.RightVector * 10
	pos = Vector3.new(pos.X, ctx.findGround(pos), pos.Z)
	local car = missionVehicle(p, run, "Zarpa", CFrame.lookAt(pos, pos + flat(hrp.CFrame.LookVector)), C(200, 40, 40))
	waitInVehicle(p, run, car, "Sube al Zarpa Clasico del Abuelo")
	local route = {
		Vector3.new(-120, 0, 0), Vector3.new(-300, 0, 0), Vector3.new(-480, 0, 0), Vector3.new(-480, 0, -120),
		Vector3.new(-480, 0, -240), Vector3.new(-560, 0, -240), L.bank,
	}
	startTimer(p, run, StoryConfig.Missions[2].time)
	for i, cp in ipairs(route) do
		setObjective(p, "Llega al Banco MILICASH  (baliza " .. i .. "/" .. #route .. ")")
		ctx.Notify:FireClient(p, "story_cp", route, i)
		waypoint(p, cp, i == #route and "Banco MILICASH" or "Baliza " .. i)
		reach(p, run, cp, i == #route and 14 or 18, { timeText = "El banco ha cerrado! Intentalo otra vez." })
	end
	run.left = timeLeft(run)
	ctx.Notify:FireClient(p, "timer", 0)
	ctx.Notify:FireClient(p, "story_cp", nil)
	waypoint(p, nil)
	run.timeTotal, run.deadline = run.timeTotal, nil
end

-- 3. Persecucion (no pierdas la furgoneta)
missions[3] = function(p, run)
	local hrp = alive(p, run)
	local _, hum = alive(p, run)
	if not hum.SeatPart then
		local pos = hrp.Position + hrp.CFrame.RightVector * 10
		pos = Vector3.new(pos.X, ctx.findGround(pos), pos.Z)
		local car = missionVehicle(p, run, "Rugido", CFrame.lookAt(pos, pos + flat(hrp.CFrame.LookVector)))
		waitInVehicle(p, run, car, "Sube al Rugido V8 de la Inspectora")
	end
	local path = {
		Vector3.new(-560, 0, -234), Vector3.new(-720, 0, -234), Vector3.new(-954, 0, -234), Vector3.new(-954, 0, 0),
		Vector3.new(-954, 0, 234), Vector3.new(-726, 0, 234), Vector3.new(-726, 0, 474), Vector3.new(-486, 0, 474),
		Vector3.new(-486, 0, 246), Vector3.new(-300, 0, 246),
	}
	local van = propVehicle(run.folder, "Furgo", CFrame.new(path[1]), C(110, 110, 120))
	local rat = makeRat(van, { scale = 0.7 })
	rat:PivotTo(van:GetPivot() * CFrame.new(-1.2, 3.2, -1))
	local mv = mover(van, path, 42, 0)
	local far = 0
	setObjective(p, "Sigue a la furgoneta de las ratas! No te alejes")
	ctx.Notify:FireClient(p, "story_track", van.PrimaryPart or van:FindFirstChildWhichIsA("BasePart"))
	while true do
		local dt = task.wait()
		hrp = alive(p, run)
		local done = mv.step(dt)
		local d = (flat(hrp.Position) - flat(mv.pos)).Magnitude
		if d > 110 then
			far += dt
			setObjective(p, "Te estas quedando atras! Acercate (" .. math.ceil(6 - far) .. ")")
			if far > 6 then
				fail(run, "La furgoneta se ha escapado!")
			end
		else
			if far > 0 then
				setObjective(p, "Sigue a la furgoneta de las ratas! No te alejes")
			end
			far = 0
		end
		if done then
			break
		end
	end
	confetti(mv.pos + Vector3.new(0, 4, 0), 120)
	ctx.Notify:FireClient(p, "story_track", nil)
	-- La furgoneta "choca" contra unas balas de paja y se para
	for i = 1, 3 do
		newPart(run.folder, Vector3.new(4, 3, 4), CFrame.new(mv.pos + Vector3.new(-8 - i * 4, 1.5, (i % 2) * 3)), C(230, 200, 90), M.Fabric)
	end
	setObjective(p, "Acercate a la furgoneta")
	waypoint(p, mv.pos, "Furgoneta")
	reach(p, run, mv.pos, 22)
	waypoint(p, nil)
end

-- 4. El almacen (sigilo)
missions[4] = function(p, run)
	setObjective(p, "Ve al Almacen de Pescado del puerto")
	waypoint(p, L.warehouseDoor, "Almacen de pescado")
	reach(p, run, L.warehouseDoor, 12)
	waypoint(p, nil)
	local _, hum = alive(p, run)
	if hum.SeatPart then
		hum.Sit = false
	end
	-- Interior: el almacen mira a +Z (yaw pi); local -Z del edificio = +Z mundial
	local W = L.warehouse
	local function wpos(x, z)
		return Vector3.new(W.X - x, 0, W.Z - z)
	end
	local crates = {}
	for _, c in ipairs({ { -24, 14 }, { 24, 14 }, { -20, -10 }, { 22, -12 } }) do
		local pos = wpos(c[1], c[2]) + Vector3.new(0, 1.5, 0)
		local box = newPart(run.folder, Vector3.new(3, 3, 3), CFrame.new(pos), C(255, 205, 60), M.Neon)
		local l = Instance.new("PointLight")
		l.Color = C(255, 210, 90)
		l.Range = 10
		l.Parent = box
		table.insert(crates, box)
	end
	local guards = {}
	for _, g in ipairs({
		{ { -26, 4 }, { 26, 4 } },
		{ { 0, 16 }, { 0, -14 } },
		{ { 26, -4 }, { -26, -4 }, },
	}) do
		local rat = makeRat(run.folder, { scale = 1.1, name = "Guardia" })
		local cone = newPart(rat, Vector3.new(10, 0.2, 16), CFrame.new(), C(255, 250, 170), M.Neon)
		cone.Transparency = 0.6
		cone.Name = "Linterna"
		local path = { wpos(g[1][1], g[1][2]), wpos(g[2][1], g[2][2]), wpos(g[1][1], g[1][2]) }
		local mv = mover(rat, path, 7, 0)
		table.insert(guards, { model = rat, mv = mv, cone = cone, path = path })
	end
	startTimer(p, run, StoryConfig.Missions[4].time)
	local got = 0
	setObjective(p, "Recoge las cajas doradas sin que te vean (0/4)")
	while got < 4 do
		local dt = task.wait()
		local hrp = alive(p, run)
		if os.clock() > run.deadline then
			fail(run, "Se acabo el tiempo! Los guardias han cambiado el turno.")
		end
		for _, g in ipairs(guards) do
			if g.mv.step(dt) then
				g.mv = mover(g.model, g.path, 7, 0)
			end
			local cf = g.model:GetPivot()
			g.cone.CFrame = cf * CFrame.new(0, 0.3, -9)
			local to = flat(hrp.Position - cf.Position)
			local dist = to.Magnitude
			if dist < 3.5 or (dist < 17 and to.Unit:Dot(flat(cf.LookVector).Unit) > 0.62) then
				fail(run, "Te ha visto un guardia! Muevete por detras de ellos.")
			end
		end
		for _, b in ipairs(crates) do
			if b.Parent and (hrp.Position - b.Position).Magnitude < 5 then
				confetti(b.Position, 30)
				b:Destroy()
				got += 1
				setObjective(p, "Recoge las cajas doradas sin que te vean (" .. got .. "/4)")
			end
		end
	end
	setObjective(p, "Sal del almacen sin que te vean!")
	waypoint(p, L.warehouseDoor, "Salida")
	reach(p, run, L.warehouseDoor, 8, {
		tick = function(dt)
			local hrp = alive(p, run)
			for _, g in ipairs(guards) do
				if g.mv.step(dt) then
					g.mv = mover(g.model, g.path, 7, 0)
				end
				local cf = g.model:GetPivot()
				g.cone.CFrame = cf * CFrame.new(0, 0.3, -9)
				local to = flat(hrp.Position - cf.Position)
				if to.Magnitude < 3.5 or (to.Magnitude < 17 and to.Unit:Dot(flat(cf.LookVector).Unit) > 0.62) then
					fail(run, "Te ha visto un guardia justo en la salida!")
				end
			end
		end,
	})
	run.left = timeLeft(run)
	ctx.Notify:FireClient(p, "timer", 0)
	waypoint(p, nil)
end

-- 5. Carrera de motos contra La Rayas
missions[5] = function(p, run)
	local start = Vector3.new(-960, 0, -470)
	setObjective(p, "Ve a la salida de la carrera (Monte Bigote)")
	waypoint(p, start, "Salida de la carrera")
	reach(p, run, start, 30)
	local _, hum = alive(p, run)
	if hum.SeatPart then
		hum.Sit = false
		task.wait(0.4)
	end
	local moto = missionVehicle(p, run, "Motocross", CFrame.lookAt(start + Vector3.new(-6, 0, 0), start + Vector3.new(-6, 0, 40)))
	waitInVehicle(p, run, moto, "Sube a la Motocross")
	local route = {
		Vector3.new(-960, 0, -300), Vector3.new(-960, 0, 0), Vector3.new(-960, 0, 240), Vector3.new(-960, 0, 480),
		Vector3.new(-720, 0, 560), Vector3.new(-560, 0, 560), Vector3.new(-480, 0, 480), Vector3.new(-480, 0, 240),
		Vector3.new(-480, 0, 0), Vector3.new(-620, 0, 0),
	}
	local rivalPath = { start + Vector3.new(6, 0, 0) }
	for _, cp in ipairs(route) do
		table.insert(rivalPath, cp + Vector3.new(5, 0, 5))
	end
	local rmoto = propVehicle(run.folder, "Motocross", CFrame.new(rivalPath[1]), C(120, 40, 160))
	local rayas = ctx.CatBuilder.build(ctx.Config.Enemies.Rayas.look, { name = "La Rayas", anchorRoot = true, scale = 0.8 })
	ctx.CatBuilder.anchorAll(rayas)
	rayas.Parent = rmoto
	ctx.CatBuilder.place(rayas, rmoto:GetPivot() * CFrame.new(0, 1.2, 0.6))
	for i = 3, 1, -1 do
		ctx.Notify:FireClient(p, "story_banner", tostring(i), "")
		task.wait(1)
	end
	ctx.Notify:FireClient(p, "story_banner", "YA!", "")
	local mv = mover(rmoto, rivalPath, 56, 0)
	local idx = 1
	ctx.Notify:FireClient(p, "story_cp", route, 1)
	waypoint(p, route[1], "Baliza 1")
	setObjective(p, "Gana a La Rayas! Baliza 1/" .. #route)
	while idx <= #route do
		local dt = task.wait()
		local hrp = alive(p, run)
		if mv.step(dt) then
			fail(run, "La Rayas ha ganado la carrera! Prueba otra vez.")
		end
		if (flat(hrp.Position) - flat(route[idx])).Magnitude < 22 then
			idx += 1
			if route[idx] then
				ctx.Notify:FireClient(p, "story_cp", route, idx)
				waypoint(p, route[idx], "Baliza " .. idx)
				setObjective(p, "Gana a La Rayas! Baliza " .. idx .. "/" .. #route)
			end
		end
	end
	ctx.Notify:FireClient(p, "story_cp", nil)
	waypoint(p, nil)
	confetti(route[#route] + Vector3.new(0, 4, 0), 120)
	-- estrellas segun ventaja sobre la Rayas
	local remaining = 0
	for k = mv.i, #rivalPath - 1 do
		remaining += (rivalPath[k + 1] - (k == mv.i and mv.pos or rivalPath[k])).Magnitude
	end
	run.left, run.timeTotal = remaining, 400
end

-- 6. Huida al puerto (coches de ratas persiguiendo)
missions[6] = function(p, run)
	local hrp, hum = alive(p, run)
	if not (hum.SeatPart and hum.SeatPart:IsA("VehicleSeat")) then
		if hum.SeatPart then
			hum.Sit = false
			task.wait(0.4)
		end
		local pos = hrp.Position + hrp.CFrame.RightVector * 10
		pos = Vector3.new(pos.X, ctx.findGround(pos), pos.Z)
		local car = missionVehicle(p, run, "Garra", CFrame.lookAt(pos, pos + flat(hrp.CFrame.LookVector)))
		waitInVehicle(p, run, car, "Sube al Garra RS y prepárate para huir")
	end
	local trail = {}
	local chasers = {}
	for i = 1, 3 do
		hrp = alive(p, run)
		local cf = hrp.CFrame * CFrame.new((i - 2) * 8, 0, 60 + i * 12)
		local car = propVehicle(run.folder, "Familia", CFrame.new(Vector3.new(cf.Position.X, 0, cf.Position.Z)), C(120, 120, 130))
		local rat = makeRat(car, { scale = 0.6 })
		rat:PivotTo(car:GetPivot() * CFrame.new(-1.2, 3, -1))
		table.insert(chasers, { model = car, delay = 3.2 + i * 0.7, pos = car:GetPivot().Position })
	end
	startTimer(p, run, StoryConfig.Missions[6].time)
	setObjective(p, "Huye al Puerto Raspa! Que no te alcancen")
	waypoint(p, L.port, "Puerto - barco")
	local t0 = os.clock()
	while true do
		local dt = task.wait()
		hrp = alive(p, run)
		local now = os.clock()
		if now > run.deadline then
			fail(run, "Las ratas te han rodeado! Se acabo el tiempo.")
		end
		table.insert(trail, { t = now, pos = Vector3.new(hrp.Position.X, 0, hrp.Position.Z) })
		while #trail > 600 do
			table.remove(trail, 1)
		end
		local elapsed = now - t0
		for _, ch in ipairs(chasers) do
			-- Cada vez estan mas cerca (el retraso baja con el tiempo)
			local delay = math.max(1.1, ch.delay - elapsed * 0.025)
			local target
			for k = #trail, 1, -1 do
				if trail[k].t <= now - delay then
					target = trail[k].pos
					break
				end
			end
			if target then
				local dir = target - ch.pos
				local maxStep = 95 * dt
				if dir.Magnitude > maxStep then
					dir = dir.Unit * maxStep
				end
				ch.pos += dir
				local look = flat(target - ch.pos)
				if look.Magnitude < 0.1 then
					look = flat(ch.model:GetPivot().LookVector)
				end
				ch.model:PivotTo(CFrame.lookAt(ch.pos, ch.pos + look))
			end
			if (flat(hrp.Position) - ch.pos).Magnitude < 9 then
				fail(run, "Te ha alcanzado un coche de ratas!")
			end
		end
		if (flat(hrp.Position) - flat(L.port)).Magnitude < 30 then
			break
		end
	end
	run.left = timeLeft(run)
	ctx.Notify:FireClient(p, "timer", 0)
	waypoint(p, nil)
	for _, ch in ipairs(chasers) do
		confetti(ch.pos + Vector3.new(0, 3, 0), 50)
		ch.model:Destroy()
	end
end

-- 7. Fiesta en la plaza (atrapa 8 ratas)
missions[7] = function(p, run)
	local center = Vector3.new(-120, 0, -110)
	setObjective(p, "Vuelve a la Plaza de Milica")
	waypoint(p, center, "Plaza de Milica")
	reach(p, run, center, 60)
	waypoint(p, nil)
	local _, hum = alive(p, run)
	if hum.SeatPart then
		hum.Sit = false
	end
	local rng = Random.new()
	local rats = {}
	for i = 1, 8 do
		local r = makeRat(run.folder, { scale = 0.8, sack = true })
		local pos = center + Vector3.new(rng:NextNumber(-40, 40), 0, rng:NextNumber(-40, 40))
		r:PivotTo(CFrame.new(pos))
		table.insert(rats, { model = r, pos = pos, target = pos, speed = 9 + i * 0.6 })
	end
	startTimer(p, run, StoryConfig.Missions[7].time)
	local got = 0
	setObjective(p, "Atrapa a las ratas ladronas (0/8)")
	while got < 8 do
		local dt = task.wait()
		local hrp = alive(p, run)
		if os.clock() > run.deadline then
			fail(run, "Las ratas se han escapado con los sacos!")
		end
		for _, r in ipairs(rats) do
			if r.model.Parent then
				local away = flat(r.pos - hrp.Position)
				-- Huyen si te acercas, si no pasean
				if away.Magnitude < 16 and away.Magnitude > 0.1 then
					r.target = r.pos + away.Unit * 12
				elseif (r.target - r.pos).Magnitude < 1 then
					r.target = center + Vector3.new(rng:NextNumber(-45, 45), 0, rng:NextNumber(-45, 45))
				end
				local off = r.target - center
				if off.Magnitude > 55 then
					r.target = center + off.Unit * 50
				end
				local dir = r.target - r.pos
				local st = math.min(dir.Magnitude, r.speed * dt)
				if dir.Magnitude > 0.05 then
					r.pos += dir.Unit * st
					r.model:PivotTo(CFrame.lookAt(r.pos, r.pos + dir.Unit) + Vector3.new(0, math.abs(math.sin(os.clock() * 12)) * 0.4, 0))
				end
				if (flat(hrp.Position) - r.pos).Magnitude < 5 then
					confetti(r.pos + Vector3.new(0, 2, 0), 40)
					r.model:Destroy()
					got += 1
					setObjective(p, "Atrapa a las ratas ladronas (" .. got .. "/8)")
					ctx.Notify:FireClient(p, "coin", 0)
				end
			end
		end
	end
	run.left = timeLeft(run)
	ctx.Notify:FireClient(p, "timer", 0)
end

-- 8. El Rey Rata en el tejado de la Torre Bigote
missions[8] = function(p, run)
	setObjective(p, "Ve a la Torre Bigote y sube en el ascensor al tejado")
	waypoint(p, L.towerBase, "Torre Bigote")
	while true do
		local hrp = alive(p, run)
		if hrp.Position.Y > L.towerRoof.Y - 10 then
			break
		end
		task.wait(0.2)
	end
	waypoint(p, nil)
	local roof = L.towerRoof
	local corners = {
		roof + Vector3.new(15, 0, 15), roof + Vector3.new(-15, 0, 15), roof + Vector3.new(-15, 0, -15),
		roof + Vector3.new(15, 0, -15), roof + Vector3.new(0, 0, 0),
	}
	local king = makeRat(run.folder, { scale = 1.6, crown = true, cape = true, name = "Rey Rata", color = C(120, 110, 130) })
	king:PivotTo(CFrame.new(corners[1]))
	say(p, StoryConfig.Missions[8].intro, corners[1] + Vector3.new(0, 4, 0))
	startTimer(p, run, StoryConfig.Missions[8].time)
	local hits = 0
	local pos = corners[1]
	local target = corners[3]
	local speed = 10
	setObjective(p, "Atrapa al Rey Rata! (0/3)")
	local rng = Random.new()
	while hits < 3 do
		local dt = task.wait()
		local hrp = alive(p, run)
		if os.clock() > run.deadline then
			fail(run, "El Rey Rata ha escapado en su globo!")
		end
		if hrp.Position.Y < roof.Y - 20 then
			fail(run, "Te has caido de la torre! Vuelve a subir.")
		end
		local away = flat(pos - hrp.Position)
		if away.Magnitude < 14 then
			target = pos + away.Unit * 10
		elseif (flat(target) - flat(pos)).Magnitude < 1 then
			target = corners[rng:NextInteger(1, #corners)]
		end
		local off = flat(target - roof)
		if math.abs(off.X) > 19 or math.abs(off.Z) > 19 then
			target = Vector3.new(roof.X + math.clamp(off.X, -18, 18), roof.Y, roof.Z + math.clamp(off.Z, -18, 18))
		end
		local dir = flat(target - pos)
		if dir.Magnitude > 0.05 then
			pos += dir.Unit * math.min(dir.Magnitude, speed * dt)
			king:PivotTo(CFrame.lookAt(pos, pos + dir.Unit) + Vector3.new(0, math.abs(math.sin(os.clock() * 8)) * 0.6, 0))
		end
		if (flat(hrp.Position) - flat(pos)).Magnitude < 6.5 then
			hits += 1
			confetti(pos + Vector3.new(0, 4, 0), 80)
			setObjective(p, "Atrapa al Rey Rata! (" .. hits .. "/3)")
			if hits < 3 then
				ctx.Notify:FireClient(p, "story_banner", "TOCADO! " .. hits .. "/3", "El Rey Rata salta a otra esquina")
				local far = corners[1]
				local best = -1
				for _, c in ipairs(corners) do
					local dd = (flat(c) - flat(hrp.Position)).Magnitude
					if dd > best then
						best, far = dd, c
					end
				end
				pos = far
				target = far
				speed += 2.5
				king:PivotTo(CFrame.new(pos))
			end
		end
	end
	run.left = timeLeft(run)
	ctx.Notify:FireClient(p, "timer", 0)
	for i = 1, 4 do
		confetti(roof + Vector3.new(math.random(-12, 12), 6, math.random(-12, 12)), 100)
		task.wait(0.3)
		local _ = i
	end
end

----------------------------------------------------------------------
-- Arranque, final y recompensas
----------------------------------------------------------------------
local function cleanup(p, run)
	for _, o in ipairs(run.cleanup) do
		if o and o.Parent then
			o:Destroy()
		end
	end
	if run.folder then
		run.folder:Destroy()
	end
	if p.Parent then
		p:SetAttribute("StoryActive", false)
		p:SetAttribute("StoryObjective", nil)
		ctx.Notify:FireClient(p, "timer", 0)
		ctx.Notify:FireClient(p, "story_cp", nil)
		ctx.Notify:FireClient(p, "story_track", nil)
		ctx.Notify:FireClient(p, "waypoint", nil)
	end
end

local function finish(p, d, idx)
	local m = StoryConfig.Missions[idx]
	local run = runs[p]
	local stars = 3
	if run and run.timeTotal and run.left then
		stars = StoryConfig.stars(run.left, run.timeTotal)
	end
	d.story = d.story or { step = 1, stars = {} }
	d.story.stars = d.story.stars or {}
	local prev = d.story.stars[tostring(idx)] or 0
	local firstTime = d.story.step == idx
	local reward = firstTime and (m.reward + (stars - 1) * math.floor(m.reward * 0.25)) or math.floor(m.reward * 0.2)
	if stars > prev then
		d.story.stars[tostring(idx)] = stars
	end
	if firstTime then
		d.story.step = idx + 1
	end
	ctx.addMoney(p, reward)
	ctx.addXP(p, firstTime and m.xp or math.floor(m.xp * 0.2))
	local extra
	if idx == #StoryConfig.Missions and firstTime then
		-- Premio final: gato Curro Dorado y el Tigre Hyper dorado
		if not ctx.has(d.unlocked, "Dorado") then
			table.insert(d.unlocked, "Dorado")
		end
		if not ctx.has(d.cars, "Tigre") then
			table.insert(d.cars, "Tigre")
		end
		d.carMods.Tigre = d.carMods.Tigre or {}
		d.carMods.Tigre.paint = "Oro"
		extra = "Has desbloqueado el gato CURRO DORADO y el TIGRE HYPER dorado!"
	end
	ctx.sync(p)
	ctx.requestSave(p)
	ctx.Notify:FireClient(p, "story_end", true, m.title, stars, reward, extra)
end

function Story.start(p, idx)
	local d = ctx.sessions[p]
	if not d or runs[p] then
		return
	end
	d.story = d.story or { step = 1, stars = {} }
	idx = tonumber(idx) or d.story.step
	if idx < 1 or idx > #StoryConfig.Missions or idx > d.story.step then
		return
	end
	local m = StoryConfig.Missions[idx]
	local run = { idx = idx, cleanup = {}, folder = Instance.new("Folder") }
	run.folder.Name = "Historia_" .. p.UserId
	run.folder.Parent = workspace
	runs[p] = run
	p:SetAttribute("StoryActive", true)
	p:SetAttribute("StoryMission", idx)
	task.spawn(function()
		local ok, err = pcall(function()
			ctx.Notify:FireClient(p, "story_banner", "MISION " .. idx, m.title)
			task.wait(2.2)
			if runs[p] ~= run then
				error(Abort)
			end
			if idx ~= 8 then
				say(p, m.intro, nil)
			end
			missions[idx](p, run)
			if idx ~= 1 then
				say(p, m.outro, nil)
			end
		end)
		if runs[p] ~= run then
			return
		end
		if ok then
			finish(p, d, idx)
		elseif err == Abort then
			if not run.aborted and p.Parent then
				ctx.Notify:FireClient(p, "story_end", false, m.title, 0, 0, run.failText or "Mision cancelada")
			end
		else
			warn("[CurroCats] Error en la mision " .. idx .. ": " .. tostring(err))
			if p.Parent then
				ctx.Notify:FireClient(p, "story_end", false, m.title, 0, 0, "Algo ha fallado. Prueba otra vez.")
			end
		end
		runs[p] = nil
		cleanup(p, run)
	end)
end

function Story.abort(p)
	local run = runs[p]
	if run then
		run.aborted = true
		runs[p] = nil
		cleanup(p, run)
	end
end

function Story.isActive(p)
	return runs[p] ~= nil
end

function Story.init(c)
	ctx = c
	L = c.L
	Players.PlayerRemoving:Connect(function(p)
		Story.abort(p)
	end)
end

return Story
