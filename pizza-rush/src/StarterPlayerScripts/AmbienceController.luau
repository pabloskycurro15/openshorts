--!strict
-- Hora del día, cielo, clima y luces de la ciudad. Todo sale del estado público de la partida,
-- así que los 12 jugadores ven la misma hora y la misma lluvia.
local CollectionService = game:GetService("CollectionService")
local Lighting = game:GetService("Lighting")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local RunService = game:GetService("RunService")
local Modules = ReplicatedStorage:WaitForChild("Modules")
local State = require(Modules.Game.State)
local BikeVisuals = require(script.Parent.BikeVisuals)
local ClientState = require(script.Parent.ClientState)
local SceneController = require(script.Parent.SceneController)
local QualityController = require(script.Parent.QualityController)
local SoundController = require(script.Parent.SoundController)
local TrafficController = require(script.Parent.TrafficController)

local CityLayout = require(ReplicatedStorage.Modules.World.CityLayout)

local AmbienceController = {}
local rgb = Color3.fromRGB

type Key = { h: number, ambient: Color3, outdoor: Color3, brightness: number, tint: Color3, air: Color3, decay: Color3, density: number, haze: number, glare: number, exposure: number, shift: Color3 }
local KEYS: { Key } = {
	{ h = 0, ambient = rgb(98, 106, 142), outdoor = rgb(126, 138, 186), brightness = 2, tint = rgb(214, 224, 255), air = rgb(60, 74, 122), decay = rgb(24, 28, 56), density = 0.3, haze = 1.2, glare = 0, exposure = 0.45, shift = rgb(140, 160, 230) },
	{ h = 5.2, ambient = rgb(94, 92, 124), outdoor = rgb(120, 120, 160), brightness = 1.8, tint = rgb(226, 222, 250), air = rgb(110, 104, 150), decay = rgb(70, 50, 80), density = 0.34, haze = 1.8, glare = 0.1, exposure = 0.32, shift = rgb(180, 150, 200) },
	{ h = 6.6, ambient = rgb(96, 84, 92), outdoor = rgb(140, 120, 124), brightness = 2, tint = rgb(255, 238, 222), air = rgb(255, 196, 158), decay = rgb(214, 120, 96), density = 0.36, haze = 2.2, glare = 0.5, exposure = 0.05, shift = rgb(255, 190, 130) },
	{ h = 9, ambient = rgb(98, 100, 112), outdoor = rgb(138, 144, 160), brightness = 2.8, tint = rgb(255, 252, 246), air = rgb(200, 220, 240), decay = rgb(110, 140, 176), density = 0.28, haze = 1, glare = 0.15, exposure = 0, shift = rgb(255, 240, 214) },
	{ h = 14, ambient = rgb(104, 106, 116), outdoor = rgb(146, 152, 166), brightness = 3, tint = rgb(255, 254, 250), air = rgb(196, 222, 246), decay = rgb(106, 140, 180), density = 0.26, haze = 0.8, glare = 0.1, exposure = 0, shift = rgb(255, 246, 226) },
	{ h = 18, ambient = rgb(104, 86, 88), outdoor = rgb(150, 122, 118), brightness = 2.4, tint = rgb(255, 234, 212), air = rgb(255, 186, 132), decay = rgb(226, 104, 78), density = 0.34, haze = 2, glare = 0.7, exposure = 0.03, shift = rgb(255, 168, 96) },
	{ h = 19.6, ambient = rgb(98, 88, 120), outdoor = rgb(128, 114, 156), brightness = 1.9, tint = rgb(244, 222, 244), air = rgb(170, 110, 150), decay = rgb(96, 52, 92), density = 0.35, haze = 1.9, glare = 0.2, exposure = 0.25, shift = rgb(230, 130, 150) },
	{ h = 21, ambient = rgb(98, 106, 142), outdoor = rgb(126, 138, 186), brightness = 2, tint = rgb(216, 224, 255), air = rgb(64, 78, 128), decay = rgb(28, 30, 60), density = 0.3, haze = 1.3, glare = 0, exposure = 0.45, shift = rgb(140, 160, 230) },
}

export type Look = { ambient: Color3, outdoor: Color3, brightness: number, tint: Color3, air: Color3, decay: Color3, density: number, haze: number, glare: number, exposure: number, shift: Color3 }
function AmbienceController.look(hour: number): Look
	hour %= 24
	local a, b = KEYS[#KEYS], KEYS[1]
	for i, k in KEYS do
		if k.h <= hour then
			a, b = k, KEYS[i % #KEYS + 1]
		end
	end
	local span = (b.h - a.h) % 24
	local t = ((hour - a.h) % 24) / span
	local out: any = {}
	for name, v in a :: any do
		if name ~= "h" then
			local w = (b :: any)[name]
			out[name] = if type(v) == "number" then v + (w - v) * t else v:Lerp(w, t)
		end
	end
	return out
end

-- cloud, rain, fog, wet
local WEATHER = {
	clear = { cloud = 0.45, density = 0.25, rain = 0, fog = 0, wet = 0, dim = 1 },
	cloudy = { cloud = 0.78, density = 0.6, rain = 0, fog = 0.05, wet = 0, dim = 0.82 },
	rain = { cloud = 0.92, density = 0.85, rain = 0.7, fog = 0.14, wet = 0.85, dim = 0.62 },
	storm = { cloud = 1, density = 1, rain = 1, fog = 0.18, wet = 1, dim = 0.45 },
	fog = { cloud = 0.7, density = 0.6, rain = 0, fog = 0.42, wet = 0.15, dim = 0.8 },
}

function AmbienceController.hour(): number
	local at = State.get("ClockAt")
	if not at then
		return 9
	end
	return (State.get("ClockBase") + (workspace:GetServerTimeNow() - at) * State.get("ClockRate")) % 24
end

function AmbienceController.isNight(hour: number): boolean
	return hour > 18.9 or hour < 6.3
end

local function effect(class: string, props: { [string]: any }, parent: Instance): any
	local e = Instance.new(class :: any) :: any
	for k, v in props do
		e[k] = v
	end
	e.Parent = parent
	return e
end

------------------------------------------------------------------ luces nocturnas
local originals: { [Instance]: { Color3 | Enum.Material } } = {}
local WINDOW_ON = { rgb(255, 214, 140), rgb(255, 226, 176), rgb(255, 196, 110), rgb(214, 230, 255) }
local function hash(p: Vector3): number
	return math.floor(math.abs(p.X * 12.9 + p.Y * 78.2 + p.Z * 37.7)) % 97
end

-- Cambia una pieza a su aspecto de día o de noche
function AmbienceController.setNight(p: Instance, tag: string, night: boolean)
	if not p:IsA("BasePart") then
		return
	end
	if tag == "NightWindow" or tag == "NightAccent" or tag == "StreetLight" then
		local o = originals[p]
		if not o then
			o = { p.Color, p.Material }
			originals[p] = o
		end
		-- No todas las ventanas tienen a alguien en casa
		local h = hash(p.Position)
		if night and (tag ~= "NightWindow" or h % 10 < 7) then
			p.Material = Enum.Material.Neon
			p.Color = if tag == "NightWindow" then WINDOW_ON[h % #WINDOW_ON + 1]:Lerp(rgb(60, 44, 26), 0.28) elseif tag == "StreetLight" then rgb(255, 224, 170) else o[1] :: Color3
		else
			p.Color, p.Material = o[1] :: Color3, o[2] :: Enum.Material
		end
	end
	if tag == "NightLight" then
		local l = p:FindFirstChildOfClass("PointLight")
		if l then
			l.Enabled = night
		end
	end
end

-- Las farolas cercanas a la cámara iluminan de verdad; las demás solo brillan
local lit: { [BasePart]: Light } = {}
local function streetLights(night: boolean)
	local q = QualityController.level()
	local eye = workspace.CurrentCamera.CFrame.Position
	local near = {}
	if night then
		for _, p in CollectionService:GetTagged("StreetLight") do
			local d = ((p :: BasePart).Position - eye).Magnitude
			if d < q.lightRange then
				table.insert(near, { p, d } :: { any })
			end
		end
		table.sort(near, function(a: any, b: any): boolean
			return a[2] < b[2]
		end)
	end
	local keep: { [BasePart]: boolean } = {}
	for i = 1, math.min(#near, q.lights) do
		local p: BasePart = near[i][1]
		keep[p] = true
		if not lit[p] then
			lit[p] = effect("SpotLight", { Face = Enum.NormalId.Bottom, Angle = 140, Range = 60, Brightness = 5, Color = rgb(255, 214, 158), Shadows = false }, p)
		end
	end
	for p, l in lit do
		if not keep[p] then
			l:Destroy()
			lit[p] = nil
		end
	end
end

------------------------------------------------------------------ asfalto mojado y charcos
local wetness = 0
local function setWet(p: Instance, wet: number)
	if not p:IsA("BasePart") then
		return
	end
	if p:HasTag("Puddle") then
		p.Transparency = 1 - math.min(wet * 0.75, 0.72)
		p.Reflectance = wet * 0.45
	else
		local o = originals[p]
		if not o then
			o = { p.Color, p.Material }
			originals[p] = o
		end
		p.Color = (o[1] :: Color3):Lerp(rgb(18, 20, 26), wet * 0.45)
		p.Reflectance = if QualityController.level().reflections then wet * 0.2 else 0
	end
end

-- Recorre etiquetas a trozos para no provocar tirones
local NIGHT_TAGS = { "NightWindow", "NightAccent", "StreetLight", "NightLight" }
local function sweep(tags: { string }, fn: (Instance, string) -> ())
	local n = 0
	for _, tag in tags do
		for _, p in CollectionService:GetTagged(tag) do
			fn(p, tag)
			n += 1
			if n % 220 == 0 then
				task.wait()
			end
		end
	end
end

function AmbienceController.start()
	Lighting.EnvironmentDiffuseScale = 1
	Lighting.EnvironmentSpecularScale = 1
	local atmosphere: Atmosphere = effect("Atmosphere", { Offset = 0.1 }, Lighting)
	local bloom: BloomEffect = effect("BloomEffect", { Intensity = 0.4, Size = 28, Threshold = 1.7 }, Lighting)
	local rays: SunRaysEffect = effect("SunRaysEffect", { Intensity = 0.07, Spread = 0.6 }, Lighting)
	local grade: ColorCorrectionEffect = effect("ColorCorrectionEffect", { Contrast = 0.1, Saturation = 0.04 }, Lighting)
	local clouds: Clouds = effect("Clouds", { Cover = 0.45, Density = 0.25 }, workspace.Terrain)

	-- Lluvia: un emisor plano que sigue a la cámara
	local effects = Instance.new("Folder")
	effects.Name = "ClientEffects"
	effects.Parent = workspace
	local sky = Instance.new("Part")
	sky.Name = "RainEmitter"
	sky.Anchored = true
	sky.CanCollide = false
	sky.CanQuery = false
	sky.CanTouch = false
	sky.Transparency = 1
	sky.Size = Vector3.new(110, 1, 110)
	sky.Parent = effects
	local drops: ParticleEmitter = effect("ParticleEmitter", {
		Texture = "rbxasset://textures/particles/sparkles_main.dds", EmissionDirection = Enum.NormalId.Bottom, Speed = NumberRange.new(110, 130), Lifetime = NumberRange.new(0.5, 0.6),
		Rate = 0, Size = NumberSequence.new(0.5), Squash = NumberSequence.new(3), Orientation = Enum.ParticleOrientation.VelocityParallel, Transparency = NumberSequence.new(0.45),
		Color = ColorSequence.new(rgb(190, 210, 235)), LightInfluence = 0.6, LockedToPart = false,
	}, sky)
	local rainSound = SoundController.create("rain", effects)
	local citySound = SoundController.create("city", effects)
	if citySound then
		citySound:Play()
	end
	local seaSound = SoundController.create("sea", effects)
	if seaSound then
		seaSound:Play()
	end

	-- Decorado vivo
	local function smoke(p: Instance)
		effect("ParticleEmitter", { Rate = 5, Lifetime = NumberRange.new(5, 8), Speed = NumberRange.new(4, 7), SpreadAngle = Vector2.new(10, 10), Size = NumberSequence.new({ NumberSequenceKeypoint.new(0, 3), NumberSequenceKeypoint.new(1, 13) }), Transparency = NumberSequence.new({ NumberSequenceKeypoint.new(0, 0.6), NumberSequenceKeypoint.new(1, 1) }), Color = ColorSequence.new(rgb(206, 206, 210)), EmissionDirection = Enum.NormalId.Top, LightInfluence = 1, Acceleration = Vector3.new(1.5, 1, 0) }, p)
	end
	local function fire(p: Instance)
		effect("ParticleEmitter", { Rate = 26, Lifetime = NumberRange.new(0.4, 0.8), Speed = NumberRange.new(2, 4), Size = NumberSequence.new(1.3, 0), Color = ColorSequence.new(rgb(255, 200, 90), rgb(255, 70, 20)), LightEmission = 1, EmissionDirection = Enum.NormalId.Top, SpreadAngle = Vector2.new(16, 16) }, p)
		local s = SoundController.create("oven", p)
		if s then
			s:Play()
		end
	end
	local function water(p: Instance)
		-- La pieza es un cilindro tumbado: su eje X apunta hacia arriba
		effect("ParticleEmitter", { Rate = 60, Lifetime = NumberRange.new(0.9, 1.2), Speed = NumberRange.new(17, 21), Acceleration = Vector3.new(0, -34, 0), Size = NumberSequence.new(0.7, 1.4), Transparency = NumberSequence.new(0.35, 0.9), Color = ColorSequence.new(rgb(220, 240, 255)), EmissionDirection = Enum.NormalId.Right, SpreadAngle = Vector2.new(11, 11) }, p)
	end
	local function kitchen(p: Instance)
		local s = SoundController.create("kitchen", p)
		if s then
			s:Play()
		end
	end
	local dressed: { [Instance]: boolean } = setmetatable({} :: any, { __mode = "k" }) :: any
	for tag, fn in { Smoke = smoke, OvenFire = fire, Fountain = water, PickupPoint = kitchen } :: { [string]: (Instance) -> () } do
		local function dress(p: Instance)
			if not dressed[p] then
				dressed[p] = true
				fn(p)
			end
		end
		CollectionService:GetInstanceAddedSignal(tag):Connect(dress)
		for _, p in CollectionService:GetTagged(tag) do
			dress(p)
		end
	end

	-- Con StreamingEnabled las piezas llegan después: se visten al entrar
	local night = false
	local appliedNight: boolean? = nil
	for _, tag in NIGHT_TAGS do
		CollectionService:GetInstanceAddedSignal(tag):Connect(function(p)
			AmbienceController.setNight(p, tag, appliedNight == true)
		end)
		CollectionService:GetInstanceRemovedSignal(tag):Connect(function(p)
			originals[p] = nil
			lit[p :: BasePart] = nil
		end)
	end
	for _, tag in { "Road", "Puddle" } do
		CollectionService:GetInstanceAddedSignal(tag):Connect(function(p)
			setWet(p, wetness)
		end)
		CollectionService:GetInstanceRemovedSignal(tag):Connect(function(p)
			originals[p] = nil
		end)
	end

	local current: any = table.clone(WEATHER.clear)
	local appliedWet = -1
	local flashAt, busy = 0, false

	AmbienceController.update = function(dt: number)
		local target = (WEATHER :: any)[State.get("Weather") or "clear"] or WEATHER.clear
		local k = 1 - math.exp(-0.35 * dt)
		for name, v in target do
			current[name] += (v - current[name]) * k
		end
		local hour = if SceneController.indoor() then 21 else AmbienceController.hour()
		local look = AmbienceController.look(hour)
		Lighting.ClockTime = hour
		Lighting.Ambient = look.ambient
		Lighting.OutdoorAmbient = look.outdoor:Lerp(rgb(96, 104, 118), current.rain * 0.4)
		Lighting.Brightness = look.brightness * current.dim
		Lighting.ExposureCompensation = look.exposure
		Lighting.ColorShift_Top = look.shift
		atmosphere.Color = look.air:Lerp(rgb(150, 160, 174), math.max(current.rain, current.fog) * 0.7)
		atmosphere.Decay = look.decay
		atmosphere.Density = math.min(0.62, look.density + current.fog * 0.75)
		atmosphere.Haze = look.haze + current.fog * 5
		atmosphere.Glare = look.glare * current.dim
		grade.TintColor = look.tint
		grade.Saturation = 0.04 - current.rain * 0.12
		clouds.Cover, clouds.Density = current.cloud, current.density
		local q = QualityController.level()
		bloom.Enabled, rays.Enabled = q.effects, q.effects
		bloom.Intensity = if night then 0.9 else 0.45

		-- Lluvia solo a cielo abierto
		local cameraCf = workspace.CurrentCamera.CFrame
		sky.CFrame = CFrame.new(cameraCf.Position + cameraCf.LookVector * Vector3.new(24, 0, 24) + Vector3.new(0, 34, 0))
		local outdoors = not SceneController.indoor()
		if outdoors and current.rain > 0.05 then
			local params = RaycastParams.new()
			params.FilterDescendantsInstances = { effects }
			outdoors = workspace:Raycast(cameraCf.Position, Vector3.new(0, 60, 0), params) == nil
		end
		drops.Rate = if outdoors then q.rain * current.rain else 0
		if rainSound then
			rainSound.Volume = 0.5 * current.rain * (if outdoors then 1 else 0.35)
			if current.rain > 0.05 and not rainSound.IsPlaying then
				rainSound:Play()
			elseif current.rain <= 0.05 and rainSound.IsPlaying then
				rainSound:Stop()
			end
		end
		if citySound then
			citySound.Volume = if SceneController.indoor() or ClientState.screen == "home" then 0.05 else 0.35
		end
		if seaSound then
			local away = CityLayout.shoreX(cameraCf.Position.Z) - cameraCf.Position.X
			seaSound.Volume = if SceneController.indoor() or ClientState.screen == "home" then 0 else 0.5 * math.clamp(1 - away / 420, 0, 1)
		end
		-- Relámpagos
		if State.get("Weather") == "storm" and not SceneController.indoor() then
			local now = os.clock()
			if now > flashAt then
				flashAt = now + math.random(9, 22)
				grade.Brightness = 0.28
				task.delay(0.09, function()
					grade.Brightness = 0
				end)
				task.delay(math.random(8, 22) / 10, function()
					SoundController.play("thunder")
				end)
			end
		end

		night = AmbienceController.isNight(hour)
		BikeVisuals.night = night or current.rain > 0.4 or current.fog > 0.25
		TrafficController.night = BikeVisuals.night
		-- Las farolas se encienden también con tormenta o niebla
		local lampsOn = BikeVisuals.night
		if not busy and (lampsOn ~= appliedNight or math.abs(current.wet - appliedWet) > 0.08) then
			busy = true
			task.spawn(function()
				if lampsOn ~= appliedNight then
					appliedNight = lampsOn
					sweep(NIGHT_TAGS, function(p, tag)
						AmbienceController.setNight(p, tag, lampsOn)
					end)
				end
				if math.abs(current.wet - appliedWet) > 0.08 then
					appliedWet = current.wet
					wetness = appliedWet
					sweep({ "Road", "Puddle" }, function(p)
						setWet(p, wetness)
					end)
				end
				busy = false
			end)
		end
		streetLights(lampsOn)
		local t = os.clock()
		for _, p in CollectionService:GetTagged("Beacon") do
			local alpha = if t * 0.9 % 1 < 0.5 then 0 else 0.7
			if p:GetAttribute("MeshWorn") then
				p:SetAttribute("MeshAlpha", alpha)
			else
				(p :: BasePart).Transparency = alpha
			end
		end
		for i, p in CollectionService:GetTagged("NeonFlicker") do
			(p :: BasePart).Transparency = if math.noise(t * 3, i * 7.1) > 0.42 then 0.55 else 0
		end
	end

	local acc = 1
	RunService.PreRender:Connect(function(dt)
		acc += dt
		if acc >= 0.2 then
			AmbienceController.update(acc)
			acc = 0
		end
	end)
end

AmbienceController.update = function(_dt: number) end

return AmbienceController
