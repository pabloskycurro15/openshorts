--!strict
-- Aspecto en movimiento de todas las motos: inclinación, dirección, ruedas, suspensión, luces,
-- humo, llamas y sonido del motor.
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local RunService = game:GetService("RunService")
local SoundService = game:GetService("SoundService")
local Modules = ReplicatedStorage:WaitForChild("Modules")
local BikeCatalog = require(Modules.Bike.BikeCatalog)
local BikeFactory = require(Modules.Bike.BikeFactory)
local RigAnimator = require(Modules.Character.RigAnimator)
local Net = require(Modules.Game.Net)
local BikeController = require(script.Parent.BikeController)
local SoundController = require(script.Parent.SoundController)

local BikeVisuals = {}
BikeVisuals.night = false -- lo cambia AmbienceController

type View = {
	model: Model,
	chassis: BasePart,
	joints: { [string]: Motor6D },
	radius: number,
	spin: number,
	lean: number,
	steer: number,
	yaw: number,
	speed: number,
	engine: Sound?,
	pitch: number,
	skid: Sound?,
	smoke: ParticleEmitter?,
	flames: { ParticleEmitter },
	head: SpotLight?,
	tail: BasePart?,
	leds: { BasePart },
	ledLight: PointLight?,
	turboUntil: number,
	trail: Trail?,
	sirens: { BasePart },
	wheelie: number,
	rear: CFrame, -- eje trasero visto desde el chasis: el caballito gira en torno a él
	info: any,
}
local views: { [Model]: View } = {}

local function emitter(parent: Instance, props: { [string]: any }): ParticleEmitter
	local e = Instance.new("ParticleEmitter")
	e.Enabled = false
	for k, v in props do
		(e :: any)[k] = v
	end
	e.Parent = parent
	return e
end

local function add(model: Instance)
	if not model:IsA("Model") or views[model] then
		return
	end
	local chassis = model:WaitForChild("Chassis", 10)
	if not chassis or not chassis:IsA("BasePart") or not model.Parent then
		return
	end
	local joints: { [string]: Motor6D } = {}
	local flames, leds, sirens = {}, {}, {}
	local trail: Trail? = nil
	local head: SpotLight?, tail: BasePart?, ledLight: PointLight? = nil, nil, nil
	local rearTire: BasePart? = nil
	for _, d in model:GetDescendants() do
		if d:IsA("Motor6D") then
			joints[d.Name] = d
		elseif d.Name == "TailLight" and d:IsA("BasePart") then
			tail = d
		elseif d.Name == "HeadLight" then
			head = d:FindFirstChildOfClass("SpotLight")
		elseif d.Name == "LedLight" and d:IsA("PointLight") then
			ledLight = d
		elseif d.Name == "BikeTrail" and d:IsA("Trail") then
			trail = d
		elseif d.Name == "Siren" and d:IsA("BasePart") then
			table.insert(sirens, d)
		elseif d.Name == "LedStrip" and d:IsA("BasePart") and d:GetAttribute("Rainbow") then
			table.insert(leds, d)
		elseif d.Name == "ExhaustTip" and d:GetAttribute("Flame") then
			table.insert(flames, emitter(d, {
				Rate = 60, Lifetime = NumberRange.new(0.12, 0.25), Speed = NumberRange.new(8, 14), LightEmission = 1,
				EmissionDirection = Enum.NormalId.Left, SpreadAngle = Vector2.new(8, 8), Size = NumberSequence.new(0.6, 0),
				Color = ColorSequence.new(Color3.fromRGB(255, 220, 120), Color3.fromRGB(255, 80, 20)),
			}))
		end
	end
	local rear = model:FindFirstChild("RearWheel")
	local rt = rear and rear:FindFirstChild("Tire")
	if rt and rt:IsA("BasePart") then
		rearTire = rt
	end
	local bikeId = (model:GetAttribute("BikeId") or "scooter_classic") :: string
	local bike = BikeCatalog.bikeById[bikeId]
	local engineName = "engine_" .. bike.engine
	local _, yaw = chassis.CFrame:ToOrientation()
	local view: View = {
		model = model, chassis = chassis, joints = joints, radius = (BikeFactory.SHAPES :: any)[bike.body].r, spin = 0, lean = 0, steer = 0, yaw = yaw,
		speed = 0, engine = SoundController.create(engineName, chassis), pitch = SoundController.basePitch(engineName),
		skid = SoundController.create("skid", chassis),
		smoke = if rearTire then emitter(rearTire, {
			Rate = 50, Lifetime = NumberRange.new(0.5, 1), Speed = NumberRange.new(1, 3), SpreadAngle = Vector2.new(60, 60),
			Size = NumberSequence.new({ NumberSequenceKeypoint.new(0, 0.8), NumberSequenceKeypoint.new(1, 4) }),
			Transparency = NumberSequence.new({ NumberSequenceKeypoint.new(0, 0.5), NumberSequenceKeypoint.new(1, 1) }),
			Color = ColorSequence.new(Color3.fromRGB(230, 230, 232)), LightInfluence = 1, RotSpeed = NumberRange.new(-60, 60),
		}) else nil,
		flames = flames, head = head, tail = tail, leds = leds, ledLight = ledLight, turboUntil = 0,
		trail = trail, sirens = sirens, wheelie = 0, rear = CFrame.new(0, (BikeFactory.SHAPES :: any)[bike.body].r - BikeFactory.CHASSIS_Y, (BikeFactory.SHAPES :: any)[bike.body].rear), info = nil,
	}
	views[model] = view
	RigAnimator.bikeInfo[model] = { lean = 0, speed = 0, steer = 0 }
end

local function remove(model: Instance)
	views[model :: Model] = nil
	RigAnimator.bikeInfo[model :: Model] = nil
end

local function setPlaying(s: Sound?, on: boolean)
	if s and s.IsPlaying ~= on then
		if on then
			s:Play()
		else
			s:Stop()
		end
	end
end

function BikeVisuals.step(dt: number)
	local now = os.clock()
	local camera = workspace.CurrentCamera
	local eye = if camera then camera.CFrame.Position else Vector3.zero
	local own = BikeController.ride
	for model, v in views do
		local cf = v.chassis.CFrame
		if (cf.Position - eye).Magnitude < 420 then
			local mounted = not v.chassis.Anchored
			local compression, drifting, braking = 0, false, false
			if own and own.model == model then
				local s = own.state
				v.lean, v.steer, v.speed, v.wheelie = s.lean, s.steer, s.speed, s.wheelie
				compression = (s.compressionF + s.compressionR) / 2
				drifting = s.drifting
				local along = own.thrust.Force:Dot(cf.LookVector)
				braking = s.speed > 3 and along < -20 * v.chassis.AssemblyMass
			else
				-- Motos de otros: se deduce de su movimiento
				local _, yaw = cf:ToOrientation()
				local rate = ((yaw - v.yaw + math.pi) % (2 * math.pi) - math.pi) / math.max(dt, 1e-3)
				local velocity = v.chassis.AssemblyLinearVelocity
				local speed = velocity:Dot(cf.LookVector)
				braking = speed < v.speed - 30 * dt and speed > 3
				v.speed = speed
				local a = 1 - math.exp(-9 * dt)
				v.lean += (math.clamp(math.atan2(speed * rate, 105), -0.86, 0.86) - v.lean) * a
				v.steer += (math.clamp(-rate / 2, -1, 1) - v.steer) * a
				drifting = math.abs(velocity:Dot(cf.RightVector)) > 14
				v.wheelie += ((if model:GetAttribute("Wheelie") then 0.72 else 0) - v.wheelie) * a
			end
			if not mounted then
				v.lean += (0.14 - v.lean) * math.min(dt * 6, 1) -- apoyada en la pata de cabra
				v.steer += (0.5 - v.steer) * math.min(dt * 6, 1)
				v.speed, v.wheelie = 0, 0
			end
			v.spin = (v.spin + v.speed * dt / v.radius) % (2 * math.pi)
			local _, yaw = cf:ToOrientation()
			v.yaw = yaw
			local j = v.joints
			if j.Lean then
				j.Lean.Transform = CFrame.new(0, math.clamp(-compression * 0.35, -0.4, 0.3), 0) * v.rear * CFrame.Angles(v.wheelie, 0, 0) * v.rear:Inverse() * CFrame.Angles(0, 0, v.lean)
			end
			if j.Steer then
				j.Steer.Transform = CFrame.Angles(0, -v.steer * 0.55 / (1 + math.abs(v.speed) / 34), 0)
			end
			-- Las ruedas siguen en el suelo cuando la suspensión comprime la carrocería
			local wheel = CFrame.new(0, math.clamp(compression * 0.35, -0.3, 0.4), 0) * CFrame.Angles(-v.spin, 0, 0)
			if j.FrontAxle then
				j.FrontAxle.Transform = wheel
			end
			if j.RearAxle then
				j.RearAxle.Transform = wheel
			end
			local info = RigAnimator.bikeInfo[model]
			if info then
				info.lean, info.speed, info.steer = v.lean, v.speed, v.steer
			end

			-- Efectos
			local speed = math.abs(v.speed)
			setPlaying(v.engine, mounted)
			if v.engine and mounted then
				local gear = 0.75 + (speed % 34) / 34 * 0.35 + speed / 110 * 0.55
				v.engine.PlaybackSpeed = v.pitch * gear
			end
			local skidding = mounted and speed > 14 and (drifting or (braking and speed > 40))
			setPlaying(v.skid, skidding)
			if v.smoke then
				v.smoke.Enabled = skidding
			end
			for _, f in v.flames do
				f.Enabled = mounted and (now < v.turboUntil or (speed > 30 and math.sin(now * 5) > 0.93) or v.wheelie > 0.3)
			end
			if v.trail then
				v.trail.Enabled = mounted and speed > 18
			end
			for _, p in v.sirens do
				local on = mounted and math.floor(now * 5) % 2 + 1 == p:GetAttribute("Side")
				p.Material = if on then Enum.Material.Neon else Enum.Material.Glass
				local l = p:FindFirstChildOfClass("PointLight")
				if l then
					l.Enabled = on
				end
			end
			if v.head then
				local on = mounted and BikeVisuals.night
				v.head.Enabled = on
				-- Halo alrededor de la moto propia: de noche siempre se ve por dónde se pisa
				if own and own.model == model then
					local halo = v.chassis:FindFirstChild("NightHalo") :: PointLight?
					if not halo then
						halo = Instance.new("PointLight")
						assert(halo)
						halo.Name = "NightHalo"
						halo.Range = 34
						halo.Brightness = 1.3
						halo.Color = v.head.Color
						halo.Parent = v.chassis
					end
					(halo :: PointLight).Enabled = on
				end
			end
			if v.tail then
				v.tail.Material = if braking and mounted then Enum.Material.Neon else Enum.Material.Glass
				v.tail.Color = if braking and mounted then Color3.fromRGB(255, 40, 30) else Color3.fromRGB(150, 18, 16)
			end
			if #v.leds > 0 then
				local c = Color3.fromHSV(now * 0.2 % 1, 0.8, 1)
				for _, p in v.leds do
					p.Color = c
				end
				if v.ledLight then
					v.ledLight.Color = c
				end
			end
		else
			setPlaying(v.engine, false)
			setPlaying(v.skid, false)
		end
	end
end

-- La silueta estorba en primera persona: se oculta la propia cabeza, no la moto
function BikeVisuals.start()
	task.spawn(function()
		local folder = workspace:WaitForChild("PlayerBikes")
		folder.ChildAdded:Connect(add)
		folder.ChildRemoved:Connect(remove)
		for _, m in folder:GetChildren() do
			task.spawn(add, m)
		end
	end)
	-- Antes que RigAnimator (se conecta primero): el piloto se coloca sobre la moto ya movida
	RunService.PreSimulation:Connect(BikeVisuals.step)
	BikeController.turbo:connect(function(power: number)
		local ride = BikeController.ride
		local v = ride and views[ride.model]
		if v then
			v.turboUntil = os.clock() + 0.6 + power * 0.4
			SoundController.play("turbo", v.chassis)
		end
	end)
	BikeController.landed:connect(function(info: any)
		local ride = BikeController.ride
		if ride and info.impact > 14 then
			SoundController.play("land", ride.chassis, 1.2 - math.min(info.impact, 60) / 120)
		end
	end)
	BikeController.launched:connect(function()
		local ride = BikeController.ride
		if ride then
			SoundController.play("jump", ride.chassis)
		end
	end)
	BikeController.splashed:connect(function()
		SoundController.play("splash")
	end)
	-- El viento crece con la velocidad propia
	local wind = SoundController.create("wind", SoundService)
	if wind then
		RunService.Heartbeat:Connect(function()
			local ride = BikeController.ride
			local speed = if ride then math.abs(ride.state.speed) else 0
			setPlaying(wind, speed > 25)
			wind.Volume = math.clamp((speed - 25) / 90, 0, 1) * 0.35
		end)
	end
	BikeController.jolt:connect(function()
		local ride = BikeController.ride
		if ride then
			SoundController.play("bump", ride.chassis)
		end
	end)
	Net.event("HornFx").OnClientEvent:Connect(function(model: Model?)
		local v = model and views[model]
		if v then
			SoundController.play("horn", v.chassis)
		end
	end)
end

BikeVisuals.views = views
return BikeVisuals
