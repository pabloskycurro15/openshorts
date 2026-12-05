-- THE CURRO CATS - Generador de la ciudad (Fase 2: primer barrio y casa + ampliaciones)
-- ModuleScript en ServerScriptService. Construye todo con piezas (no necesita assets).
--
-- Mapa (vista aerea, +Z hacia el mar):
--   Calles en x/z = -480, -240, 0, 240, 480
--   (-x,-z) Centro con rascacielos + Plaza de Milica (spawn) + Banco + Hospital
--   (+x,-z) Barrio residencial con la Casa Curro
--   (-x,+z) Barrio comercial: Supermercado, Boutique, Taller, Concesionario
--   (+x,+z) Parque, Callejon de los rivales, Zoo y Feria con noria
--   z > 492 Paseo maritimo, playa con chiringuito y el mar (agua nadable)

local Lighting = game:GetService("Lighting")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local CollectionService = game:GetService("CollectionService")

local CatBuilder = require(ReplicatedStorage:WaitForChild("CatBuilder"))
local AnimalBuilder = require(ReplicatedStorage:WaitForChild("AnimalBuilder"))
local Config = require(ReplicatedStorage:WaitForChild("CurroConfig"))

local World = {}
local C = Color3.fromRGB
local M = Enum.Material
local rng = Random.new(2026)

local root

local function P(size, cf, color, material, parent)
	local p = Instance.new("Part")
	p.Anchored = true
	p.Size = size
	if typeof(cf) == "Vector3" then
		cf = CFrame.new(cf)
	end
	p.CFrame = cf
	p.Color = color
	p.Material = material or M.SmoothPlastic
	p.TopSurface = Enum.SurfaceType.Smooth
	p.BottomSurface = Enum.SurfaceType.Smooth
	p.Parent = parent or root
	return p
end

local function deco(p)
	p.CanCollide = false
	p.CanQuery = false
	p.CanTouch = false
	return p
end

local function wedge(size, cf, color, material, parent)
	local p = Instance.new("WedgePart")
	p.Anchored = true
	p.Size = size
	p.CFrame = cf
	p.Color = color
	p.Material = material or M.SmoothPlastic
	p.TopSurface = Enum.SurfaceType.Smooth
	p.BottomSurface = Enum.SurfaceType.Smooth
	p.Parent = parent or root
	return p
end

local function folder(name, parent)
	local f = Instance.new("Folder")
	f.Name = name
	f.Parent = parent or root
	return f
end

local function sign(text, cf, size, bg, fg, parent)
	local p = P(size, cf, bg, M.SmoothPlastic, parent)
	local gui = Instance.new("SurfaceGui")
	gui.Face = Enum.NormalId.Front
	gui.SizingMode = Enum.SurfaceGuiSizingMode.PixelsPerStud
	gui.PixelsPerStud = 30
	gui.Parent = p
	local t = Instance.new("TextLabel")
	t.Size = UDim2.fromScale(1, 1)
	t.BackgroundTransparency = 1
	t.Text = text
	t.TextScaled = true
	t.Font = Enum.Font.FredokaOne
	t.TextColor3 = fg or Color3.new(1, 1, 1)
	t.Parent = gui
	local back = gui:Clone()
	back.Face = Enum.NormalId.Back
	back.Parent = p
	return p
end

local function prompt(parent, action, object, act, hold, dist)
	local pr = Instance.new("ProximityPrompt")
	pr.ActionText = action
	pr.ObjectText = object or ""
	pr.HoldDuration = hold or 0
	pr.MaxActivationDistance = dist or 10
	pr.RequiresLineOfSight = false
	pr:SetAttribute("Act", act)
	pr.Parent = parent
	return pr
end

local function yaw(a)
	return CFrame.Angles(0, a, 0)
end

----------------------------------------------------------------------
-- Elementos reutilizables
----------------------------------------------------------------------
local lampLights = {}

local function lamp(pos, parent)
	P(Vector3.new(0.7, 14, 0.7), pos + Vector3.new(0, 7, 0), C(40, 44, 50), M.Metal, parent)
	P(Vector3.new(3, 0.6, 1.4), pos + Vector3.new(0, 14.2, 0), C(40, 44, 50), M.Metal, parent)
	local bulb = deco(P(Vector3.new(2.2, 0.4, 1), pos + Vector3.new(0, 13.8, 0), C(255, 236, 180), M.Neon, parent))
	local light = Instance.new("PointLight")
	light.Range = 32
	light.Brightness = 1.4
	light.Color = C(255, 220, 160)
	light.Shadows = false
	light.Enabled = false
	light.Parent = bulb
	table.insert(lampLights, { light = light, bulb = bulb })
end

local function tree(x, z, s, parent)
	s = s or 1
	P(Vector3.new(1.4 * s, 9 * s, 1.4 * s), Vector3.new(x, 4.5 * s, z), C(110, 78, 50), M.Wood, parent)
	local leaf = deco(P(Vector3.new(8 * s, 8 * s, 8 * s), Vector3.new(x, 10 * s, z), C(70, 150, 60), M.Grass, parent))
	leaf.Shape = Enum.PartType.Ball
	local leaf2 = deco(P(Vector3.new(6 * s, 6 * s, 6 * s), Vector3.new(x + 2 * s, 12.5 * s, z - 1 * s), C(90, 170, 70), M.Grass, parent))
	leaf2.Shape = Enum.PartType.Ball
end

local function palm(x, z, parent)
	local h = 16
	P(Vector3.new(1.2, h, 1.2), CFrame.new(x, h / 2, z) * CFrame.Angles(0.08, 0, 0.05), C(150, 115, 75), M.Wood, parent)
	for i = 0, 5 do
		local a = i / 6 * math.pi * 2
		deco(P(Vector3.new(1.6, 0.3, 8), CFrame.new(x, h, z) * CFrame.Angles(0, a, 0) * CFrame.new(0, -0.8, -3.6) * CFrame.Angles(-0.35, 0, 0), C(60, 150, 60), M.Grass, parent))
	end
end

-- Banco de madera con patas de hierro (como el de la foto de Milica)
local function bench(cf, parent)
	local wood = C(92, 62, 46)
	local iron = C(30, 30, 34)
	for i = 0, 2 do
		P(Vector3.new(7, 0.25, 0.55), cf * CFrame.new(0, 2, -0.7 + i * 0.6), wood, M.WoodPlanks, parent)
	end
	for i = 0, 1 do
		P(Vector3.new(7, 0.55, 0.22), cf * CFrame.new(0, 3.1 + i * 0.75, 0.95) * CFrame.Angles(-0.2, 0, 0), wood, M.WoodPlanks, parent)
	end
	for _, x in ipairs({ -3, 3 }) do
		P(Vector3.new(0.25, 2, 1.8), cf * CFrame.new(x, 1, 0), iron, M.Metal, parent)
		P(Vector3.new(0.25, 1.4, 0.25), cf * CFrame.new(x, 3.2, 0.95), iron, M.Metal, parent)
	end
	local seat = Instance.new("Seat")
	seat.Anchored = true
	seat.Size = Vector3.new(3, 0.4, 1.6)
	seat.CFrame = cf * CFrame.new(0, 2.1, -0.1) * yaw(0)
	seat.Transparency = 1
	seat.Parent = parent or root
end

-- Habitacion / edificio con puerta. Mira hacia su -Z local.
local function room(parent, cf, w, d, h, opt)
	opt = opt or {}
	local t = 1
	local wallC = opt.wall or C(235, 225, 205)
	local mat = opt.material or M.SmoothPlastic
	local dw = opt.doorW or 7
	local dh = opt.doorH or 9
	local f = folder(opt.name or "Edificio", parent)

	local floorPart = deco(P(Vector3.new(w, 0.2, d), cf * CFrame.new(0, 0.06, 0), opt.floor or C(200, 170, 130), opt.floorMat or M.WoodPlanks, f))
	floorPart.CanQuery = true
	P(Vector3.new(w, h, t), cf * CFrame.new(0, h / 2, d / 2 - t / 2), wallC, mat, f)
	P(Vector3.new(t, h, d), cf * CFrame.new(-w / 2 + t / 2, h / 2, 0), wallC, mat, f)
	P(Vector3.new(t, h, d), cf * CFrame.new(w / 2 - t / 2, h / 2, 0), wallC, mat, f)
	local segW = (w - dw) / 2
	P(Vector3.new(segW, h, t), cf * CFrame.new(-(dw / 2 + segW / 2), h / 2, -d / 2 + t / 2), wallC, mat, f)
	P(Vector3.new(segW, h, t), cf * CFrame.new(dw / 2 + segW / 2, h / 2, -d / 2 + t / 2), wallC, mat, f)
	P(Vector3.new(dw, h - dh, t), cf * CFrame.new(0, dh + (h - dh) / 2, -d / 2 + t / 2), wallC, mat, f)

	if opt.closedDoor then
		P(Vector3.new(dw - 0.2, dh, 0.5), cf * CFrame.new(0, dh / 2, -d / 2 + t / 2), opt.doorColor or C(120, 80, 50), M.Wood, f)
		deco(P(Vector3.new(0.4, 0.4, 0.4), cf * CFrame.new(dw / 2 - 1, dh / 2, -d / 2 - 0.1), C(230, 200, 60), M.Metal, f))
	end

	-- Ventanas
	if opt.windows ~= false and segW > 4 then
		for _, sx in ipairs({ -1, 1 }) do
			local win = P(Vector3.new(math.min(6, segW - 2), 4, t + 0.3), cf * CFrame.new(sx * (dw / 2 + segW / 2), h * 0.55, -d / 2 + t / 2), C(160, 210, 240), M.Glass, f)
			win.Transparency = 0.35
		end
		for _, sx in ipairs({ -1, 1 }) do
			local win = P(Vector3.new(t + 0.3, 4, math.min(8, d - 6)), cf * CFrame.new(sx * (w / 2 - t / 2), h * 0.55, 0), C(160, 210, 240), M.Glass, f)
			win.Transparency = 0.35
		end
	end

	-- Techo
	local ceiling = P(Vector3.new(w, 0.6, d), cf * CFrame.new(0, h + 0.3, 0), opt.ceiling or wallC, mat, f)
	if opt.roof == "gable" then
		local rh = opt.roofH or 7
		local rc = opt.roofColor or C(170, 70, 50)
		wedge(Vector3.new(w + 2, rh, d / 2 + 1), cf * CFrame.new(0, h + 0.6 + rh / 2, -(d / 2 + 1) / 2), rc, M.Slate, f)
		wedge(Vector3.new(w + 2, rh, d / 2 + 1), cf * CFrame.new(0, h + 0.6 + rh / 2, (d / 2 + 1) / 2) * yaw(math.pi), rc, M.Slate, f)
	else
		P(Vector3.new(w + 1.5, 1, d + 1.5), cf * CFrame.new(0, h + 1, 0), opt.roofColor or C(90, 90, 95), M.Concrete, f)
	end

	local light = Instance.new("PointLight")
	light.Range = math.max(w, d)
	light.Brightness = 1.2
	light.Color = C(255, 235, 200)
	light.Parent = ceiling

	if opt.sign then
		sign(opt.sign, cf * CFrame.new(0, dh + 2.2, -d / 2 - 0.4), Vector3.new(math.min(w - 4, 34), 3.2, 0.5), opt.signBg or C(30, 30, 40), opt.signFg, f)
	end

	return {
		folder = f,
		doorOutside = (cf * CFrame.new(0, 0, -d / 2 - 5)).Position,
		local_ = function(x, y, z)
			return cf * CFrame.new(x, y, z)
		end,
	}
end

----------------------------------------------------------------------
-- Construccion
----------------------------------------------------------------------
function World.build()
	root = folder("Ciudad", workspace)
	local L = {
		deliveryTargets = {},
		shops = {},
		publicCars = {},
		npcs = {},
		lampLights = lampLights,
	}

	------------------------------------------------ Iluminacion
	Lighting.Brightness = 2.2
	Lighting.ClockTime = 9
	Lighting.GeographicLatitude = 36
	Lighting.Ambient = C(110, 100, 110)
	Lighting.OutdoorAmbient = C(150, 140, 150)
	Lighting.GlobalShadows = true
	Lighting.EnvironmentDiffuseScale = 0.5
	Lighting.EnvironmentSpecularScale = 0.5
	local atm = Instance.new("Atmosphere")
	atm.Density = 0.28
	atm.Offset = 0.1
	atm.Color = C(200, 215, 235)
	atm.Decay = C(110, 120, 150)
	atm.Glare = 0.2
	atm.Haze = 1.2
	atm.Parent = Lighting
	local bloom = Instance.new("BloomEffect")
	bloom.Intensity = 0.6
	bloom.Size = 30
	bloom.Threshold = 1.6
	bloom.Parent = Lighting
	local cc = Instance.new("ColorCorrectionEffect")
	cc.Name = "CurroColor"
	cc.Saturation = 0.18
	cc.Contrast = 0.06
	cc.Parent = Lighting
	local rays = Instance.new("SunRaysEffect")
	rays.Intensity = 0.06
	rays.Parent = Lighting

	------------------------------------------------ Suelo, mar y limites
	local ground = folder("Suelo")
	P(Vector3.new(1120, 4, 1060), CFrame.new(0, -2, -30), C(96, 168, 78), M.Grass, ground)
	P(Vector3.new(1120, 4, 140), CFrame.new(0, -2, 570), C(236, 216, 160), M.Sand, ground)
	local terrain = workspace.Terrain
	terrain:FillBlock(CFrame.new(0, -20, 800), Vector3.new(1120, 8, 320), M.Sand)
	terrain:FillBlock(CFrame.new(0, -8, 800), Vector3.new(1120, 16, 320), M.Water)
	terrain.WaterColor = C(40, 140, 170)
	terrain.WaterTransparency = 0.6
	terrain.WaterWaveSize = 0.2
	for _, b in ipairs({
		{ Vector3.new(4, 300, 1600), Vector3.new(-562, 150, 200) },
		{ Vector3.new(4, 300, 1600), Vector3.new(562, 150, 200) },
		{ Vector3.new(1130, 300, 4), Vector3.new(0, 150, -562) },
		{ Vector3.new(1130, 300, 4), Vector3.new(0, 150, 962) },
	}) do
		local wall = P(b[1], b[2], C(255, 255, 255), M.ForceField, ground)
		wall.Transparency = 1
	end

	------------------------------------------------ Calles
	local streets = folder("Calles")
	local roads = { -480, -240, 0, 240, 480 }
	for _, c in ipairs(roads) do
		deco(P(Vector3.new(1000, 0.1, 24), CFrame.new(0, 0, c), C(48, 48, 54), M.Asphalt, streets))
		deco(P(Vector3.new(24, 0.1, 1000), CFrame.new(c, 0.002, 0), C(48, 48, 54), M.Asphalt, streets))
		deco(P(Vector3.new(1000, 0.12, 0.5), CFrame.new(0, 0, c), C(250, 210, 60), M.SmoothPlastic, streets))
		deco(P(Vector3.new(0.5, 0.12, 1000), CFrame.new(c, 0, 0), C(250, 210, 60), M.SmoothPlastic, streets))
	end
	L.roads = roads

	------------------------------------------------ Manzanas (aceras + farolas)
	local blocks = { -360, -120, 120, 360 }
	local lotColor = {}
	for _, bx in ipairs(blocks) do
		for _, bz in ipairs(blocks) do
			deco(P(Vector3.new(216, 0.12, 216), CFrame.new(bx, 0, bz), C(196, 196, 200), M.Concrete, streets))
			local lc = C(96, 168, 78)
			local lm = M.Grass
			if bx < 0 and bz < 0 then
				lc, lm = C(170, 170, 176), M.Concrete
			elseif bx < 0 and bz > 0 then
				lc, lm = C(186, 180, 170), M.Concrete
			end
			if bx == -120 and bz == -120 then
				lc, lm = C(214, 196, 170), M.Slate
			end
			lotColor[bx .. "," .. bz] = lc
			deco(P(Vector3.new(196, 0.16, 196), CFrame.new(bx, 0, bz), lc, lm, streets))
			for _, ox in ipairs({ -102, 102 }) do
				for _, oz in ipairs({ -102, 102 }) do
					lamp(Vector3.new(bx + ox, 0, bz + oz), streets)
				end
			end
		end
	end
	-- Farolas extra en el paseo
	for x = -450, 450, 100 do
		lamp(Vector3.new(x, 0, 496), streets)
	end

	------------------------------------------------ PLAZA DE MILICA (spawn)
	local plaza = folder("PlazaMilica")
	P(Vector3.new(18, 4, 18), CFrame.new(-120, 2, -120), C(225, 220, 210), M.Marble, plaza)
	P(Vector3.new(14, 1, 14), CFrame.new(-120, 4.5, -120), C(200, 170, 90), M.Marble, plaza)
	local statue = CatBuilder.build(Config.Cats.Milica.look, { scale = 3.6, name = "EstatuaMilica", accessories = { "Corona" } })
	CatBuilder.anchorAll(statue)
	CatBuilder.place(statue, CFrame.new(-120, 5, -120) * yaw(math.pi))
	for _, d in ipairs(statue:GetDescendants()) do
		if d:IsA("BasePart") then
			d.CanCollide = true
		end
	end
	statue.Parent = plaza
	sign("MILICA - FUNDADORA DE CURRO CITY", CFrame.new(-120, 2.5, -110.9), Vector3.new(16, 2, 0.4), C(60, 50, 40), C(255, 220, 120), plaza)
	for i = 0, 7 do
		local a = i / 8 * math.pi * 2
		local p = Vector3.new(-120 + math.cos(a) * 45, 0, -120 + math.sin(a) * 45)
		if i % 2 == 0 then
			tree(p.X, p.Z, 1, plaza)
		else
			bench(CFrame.lookAt(p, Vector3.new(-120, 0, -120)), plaza)
		end
	end
	L.spawn = CFrame.lookAt(Vector3.new(-120, 0.2, -70), Vector3.new(-120, 0.2, -120))
	L.pigeonCenter = Vector3.new(-120, 0, -95)

	-- Banco MILICASH (interior visitable con cajero)
	local bank = room(plaza, CFrame.new(-120, 0, -192) * yaw(math.pi), 44, 26, 18, {
		name = "BancoMilicash", wall = C(240, 236, 220), material = M.Marble, sign = "BANCO MILICASH",
		signBg = C(30, 110, 60), signFg = C(255, 230, 120), floor = C(230, 225, 215), floorMat = M.Marble,
	})
	local atm = P(Vector3.new(3, 6, 2), bank.local_(-12, 3, 8), C(40, 120, 70), M.Metal, bank.folder)
	sign("CAJERO", bank.local_(-12, 5, 6.9) * yaw(math.pi), Vector3.new(2.6, 1, 0.2), C(20, 60, 30), C(255, 230, 120), bank.folder)
	prompt(atm, "Usar cajero", "Cajero MILICASH", "ATM")
	P(Vector3.new(20, 4, 3), bank.local_(6, 2, 4), C(180, 140, 90), M.Wood, bank.folder)
	-- Billete gigante decorativo
	sign("$ 100 MILICASH $", bank.local_(6, 11, 12.3) * yaw(math.pi), Vector3.new(16, 6, 0.3), C(70, 160, 90), C(255, 255, 220), bank.folder)

	-- Hospital (punto de reaparicion)
	local hosp = room(plaza, CFrame.new(-360, 0, -60) * yaw(math.pi), 50, 30, 18, {
		name = "Hospital", wall = C(245, 245, 250), sign = "HOSPITAL SAN BIGOTE", signBg = C(200, 40, 40),
		floor = C(220, 230, 235), floorMat = M.SmoothPlastic,
	})
	P(Vector3.new(16, 3, 3), hosp.local_(0, 1.5, 6), C(220, 220, 230), M.SmoothPlastic, hosp.folder)
	for i = -1, 1 do
		P(Vector3.new(4, 2, 8), hosp.local_(i * 12, 1, 10), C(240, 240, 255), M.Fabric, hosp.folder)
	end
	L.hospital = CFrame.lookAt(hosp.doorOutside + Vector3.new(0, 0.2, 2), hosp.doorOutside + Vector3.new(0, 0.2, 20))

	------------------------------------------------ CENTRO (rascacielos)
	local centro = folder("Centro")
	local palette = { C(90, 140, 190), C(120, 170, 200), C(70, 100, 140), C(160, 190, 210), C(110, 120, 150), C(200, 170, 120) }
	for _, b in ipairs({ { -360, -360 }, { -120, -360 }, { -360, -120 } }) do
		for _, o in ipairs({ { -50, -50 }, { 50, -50 }, { -50, 50 }, { 50, 50 } }) do
			local x, z = b[1] + o[1], b[2] + o[2]
			if not (b[1] == -360 and b[2] == -120 and o[2] > 0) then
				local w = rng:NextInteger(50, 70)
				local d = rng:NextInteger(50, 70)
				local h = rng:NextInteger(70, 210)
				local col = palette[rng:NextInteger(1, #palette)]
				local tw = P(Vector3.new(w, h, d), Vector3.new(x, h / 2, z), col, M.Glass, centro)
				tw.Reflectance = 0.12
				for y = 12, h - 6, 14 do
					deco(P(Vector3.new(w + 0.6, 1.4, d + 0.6), Vector3.new(x, y, z), C(225, 225, 230), M.Concrete, centro))
				end
				P(Vector3.new(w - 6, 4, d - 6), Vector3.new(x, h + 2, z), C(80, 80, 88), M.Concrete, centro)
				if h > 150 then
					P(Vector3.new(1, 30, 1), Vector3.new(x, h + 19, z), C(200, 200, 210), M.Metal, centro)
					deco(P(Vector3.new(1.6, 1.6, 1.6), Vector3.new(x, h + 34, z), C(255, 40, 40), M.Neon, centro))
				end
				-- Entrada (cerrada)
				local face = (o[2] < 0) and -1 or 1
				P(Vector3.new(10, 10, 1), Vector3.new(x, 5, z + face * (d / 2 + 0.4)), C(30, 40, 50), M.Glass, centro)
			end
		end
	end

	------------------------------------------------ RESIDENCIAL + CASA CURRO
	local resi = folder("Residencial")
	local house = room(resi, CFrame.new(95, 0, -64) * yaw(math.pi), 44, 32, 13, {
		name = "CasaCurro", wall = C(250, 225, 190), roof = "gable", roofColor = C(190, 80, 60),
		floor = C(190, 150, 110), doorW = 8,
	})
	sign("CASA CURRO", house.local_(0, 15.2, -16.6), Vector3.new(14, 2.4, 0.4), C(190, 80, 60), C(255, 250, 230), house.folder)
	-- Cama (dormir)
	local bedC = house.local_(-14, 0, 10)
	P(Vector3.new(10, 1.6, 13), bedC * CFrame.new(0, 0.8, 0), C(120, 80, 60), M.Wood, house.folder)
	local mattress = P(Vector3.new(9.4, 1, 12.4), bedC * CFrame.new(0, 2.1, 0), C(240, 240, 250), M.Fabric, house.folder)
	P(Vector3.new(9.4, 0.4, 7), bedC * CFrame.new(0, 2.7, -2.5), C(120, 160, 230), M.Fabric, house.folder)
	P(Vector3.new(6, 1, 2.5), bedC * CFrame.new(0, 3, 4.5), C(255, 255, 255), M.Fabric, house.folder)
	P(Vector3.new(10, 5, 1), bedC * CFrame.new(0, 2.5, 6.6), C(120, 80, 60), M.Wood, house.folder)
	prompt(mattress, "Dormir", "Cama", "Sleep", 0.5)
	L.bed = bedC.Position
	-- Nevera
	local fridge = P(Vector3.new(4, 8, 3.5), house.local_(18, 4, 13), C(235, 240, 245), M.Metal, house.folder)
	prompt(fridge, "Picar algo", "Nevera", "Fridge")
	P(Vector3.new(4, 3.5, 12), house.local_(18.5, 1.75, 3), C(230, 220, 200), M.Marble, house.folder)
	-- Sofa, tele y alfombra
	P(Vector3.new(12, 2, 4), house.local_(4, 1, -4), C(200, 60, 70), M.Fabric, house.folder)
	P(Vector3.new(12, 3, 1.2), house.local_(4, 2.5, -5.6), C(200, 60, 70), M.Fabric, house.folder)
	P(Vector3.new(10, 1.6, 2), house.local_(4, 0.8, 13.5), C(60, 50, 45), M.Wood, house.folder)
	local tv = P(Vector3.new(9, 5, 0.4), house.local_(4, 4.4, 14.3), C(20, 20, 25), M.SmoothPlastic, house.folder)
	local tvScreen = deco(P(Vector3.new(8.4, 4.4, 0.1), house.local_(4, 4.4, 14.05), C(90, 180, 255), M.Neon, house.folder))
	tvScreen.Name = "TV"
	deco(P(Vector3.new(14, 0.1, 10), house.local_(4, 0.18, 4), C(240, 200, 90), M.Fabric, house.folder)).Shape = Enum.PartType.Block
	tv.Name = "TVFrame"
	-- Camitas de los seis gatos (cada uno su rincon)
	for i, id in ipairs(Config.CatOrder) do
		local cushion = deco(P(Vector3.new(0.8, 4, 4), house.local_(-21 + i * 2.6, 0.4, -12) * CFrame.Angles(0, 0, math.rad(90)), C(150 + i * 15, 100, 200 - i * 20), M.Fabric, house.folder))
		cushion.Shape = Enum.PartType.Cylinder
		local tag = Instance.new("BillboardGui")
		tag.Size = UDim2.fromOffset(90, 22)
		tag.StudsOffset = Vector3.new(0, 1.5, 0)
		tag.MaxDistance = 40
		tag.Parent = cushion
		local tl = Instance.new("TextLabel")
		tl.Size = UDim2.fromScale(1, 1)
		tl.BackgroundTransparency = 1
		tl.Text = Config.Cats[id].display
		tl.TextScaled = true
		tl.Font = Enum.Font.FredokaOne
		tl.TextColor3 = Color3.new(1, 1, 1)
		tl.TextStrokeTransparency = 0.4
		tl.Parent = tag
	end
	L.home = house.doorOutside
	-- Garaje
	local gcf = CFrame.new(145, 0, -64) * yaw(math.pi)
	P(Vector3.new(1, 12, 22), gcf * CFrame.new(-9, 6, 0), C(220, 210, 190), M.Brick, resi)
	P(Vector3.new(1, 12, 22), gcf * CFrame.new(9, 6, 0), C(220, 210, 190), M.Brick, resi)
	P(Vector3.new(19, 12, 1), gcf * CFrame.new(0, 6, 10.5), C(220, 210, 190), M.Brick, resi)
	P(Vector3.new(20, 1, 23), gcf * CFrame.new(0, 12.5, 0), C(190, 80, 60), M.Slate, resi)
	sign("GARAJE", gcf * CFrame.new(0, 11, -11.2), Vector3.new(10, 1.8, 0.4), C(40, 40, 50), C(255, 255, 255), resi)
	local garagePanel = P(Vector3.new(2, 4, 1), gcf * CFrame.new(-7.5, 2, -10), C(60, 60, 70), M.Metal, resi)
	prompt(garagePanel, "Sacar mi coche", "Garaje", "Garage")
	L.garageSpot = CFrame.new(145, 0, -30) * yaw(math.pi)

	local houseColors = { C(250, 200, 200), C(200, 230, 250), C(210, 240, 200), C(250, 240, 190), C(230, 210, 250), C(250, 220, 180) }
	local roofColors = { C(170, 70, 50), C(80, 90, 120), C(90, 120, 80), C(140, 90, 60) }
	local function genericHouse(x, z, facePlusZ)
		local cf = CFrame.new(x, 0, z) * yaw(facePlusZ and math.pi or 0)
		local hh = room(resi, cf, 32, 26, 12, {
			name = "Casa", wall = houseColors[rng:NextInteger(1, #houseColors)], roof = "gable",
			roofColor = roofColors[rng:NextInteger(1, #roofColors)], closedDoor = true, doorW = 6,
		})
		table.insert(L.deliveryTargets, hh.doorOutside)
		tree(x + 22, z, 0.8, resi)
	end
	genericHouse(80, -180, false)
	genericHouse(160, -180, false)
	for _, b in ipairs({ { 360, -120 }, { 120, -360 }, { 360, -360 } }) do
		for _, o in ipairs({ { -48, -50 }, { 48, -50 }, { -48, 50 }, { 48, 50 } }) do
			genericHouse(b[1] + o[1], b[2] + o[2], o[2] > 0)
		end
	end

	------------------------------------------------ COMERCIAL
	local com = folder("Comercial")
	-- Supermercado
	local sup = room(com, CFrame.new(-120, 0, 70), 60, 42, 16, {
		name = "Supermercado", wall = C(240, 240, 235), sign = "SUPERMERCADO CURRO", signBg = C(220, 60, 50),
		floor = C(230, 230, 225), floorMat = M.SmoothPlastic, doorW = 12,
	})
	local prodColors = { C(240, 80, 80), C(80, 160, 240), C(250, 210, 60), C(120, 200, 90), C(250, 150, 50) }
	for row = -1, 1 do
		local shelfCF = sup.local_(row * 16, 0, 6)
		P(Vector3.new(4, 7, 22), shelfCF * CFrame.new(0, 3.5, 0), C(200, 200, 205), M.Metal, sup.folder)
		for k = -3, 3 do
			for _, sx in ipairs({ -1, 1 }) do
				deco(P(Vector3.new(0.8, 1.6, 2.2), shelfCF * CFrame.new(sx * 2.3, 2 + (k % 3) * 2, k * 3), prodColors[(k + row + 10) % #prodColors + 1], M.SmoothPlastic, sup.folder))
			end
		end
	end
	local counter = P(Vector3.new(12, 4, 3), sup.local_(20, 2, -12), C(180, 70, 60), M.Wood, sup.folder)
	prompt(counter, "Ver productos", "Supermercado", "Shop:super")
	local cashier = CatBuilder.build({
		fur = C(240, 150, 60), belly = C(250, 230, 200), muzzle = C(250, 235, 210), stripes = C(200, 100, 30), stripeCount = 4,
		ears = C(240, 150, 60), earInner = C(250, 180, 170), paws = C(250, 230, 200), tail = C(240, 150, 60),
		eyes = C(90, 180, 90), nose = C(240, 140, 140), collar = C(40, 120, 200), tailRings = true,
	}, { name = "Cajera", anchorRoot = true })
	CatBuilder.place(cashier, sup.local_(20, 0, -8))
	cashier.Parent = sup.folder
	CollectionService:AddTag(cashier, "CurroCat")
	local boxes = P(Vector3.new(6, 4, 6), sup.local_(-22, 2, 15), C(170, 130, 80), M.Cardboard, sup.folder)
	P(Vector3.new(4, 3, 4), sup.local_(-22, 5.5, 15), C(180, 140, 90), M.Cardboard, sup.folder)
	prompt(boxes, "Trabajo de repartidor", "Paquetes", "Job")
	L.shops.super = sup.local_(0, 0, 0).Position
	L.super = sup.doorOutside

	-- Boutique de accesorios
	local bou = room(com, CFrame.new(-410, 0, 70), 36, 28, 14, {
		name = "BoutiqueMiau", wall = C(250, 210, 230), sign = "BOUTIQUE MIAU", signBg = C(200, 60, 140),
		floor = C(240, 230, 235), floorMat = M.Marble,
	})
	local bcounter = P(Vector3.new(10, 4, 3), bou.local_(0, 2, 8), C(250, 250, 250), M.Marble, bou.folder)
	prompt(bcounter, "Ver accesorios", "Boutique", "Shop:accesorios")
	P(Vector3.new(4, 2, 4), bou.local_(-10, 1, 2), C(240, 240, 240), M.Marble, bou.folder)
	local model = CatBuilder.build(Config.Cats.Milica.look, { name = "Maniqui", accessories = { "Sombrero", "Gafas", "Pajarita" } })
	CatBuilder.anchorAll(model)
	CatBuilder.place(model, bou.local_(-10, 2, 2))
	model.Parent = bou.folder
	L.shops.accesorios = bou.local_(0, 0, 0).Position

	-- Taller mecanico
	local tal = room(com, CFrame.new(-120, 0, 300), 48, 34, 16, {
		name = "Taller", wall = C(160, 160, 170), material = M.CorrodedMetal, sign = "TALLER EL TORNILLO", signBg = C(250, 180, 30), signFg = C(30, 30, 30),
		floor = C(110, 110, 115), floorMat = M.Concrete, doorW = 30, doorH = 13, windows = false,
	})
	local tdesk = P(Vector3.new(8, 4, 3), tal.local_(-16, 2, 12), C(60, 60, 70), M.Metal, tal.folder)
	prompt(tdesk, "Personalizar coche", "Taller", "Shop:taller")
	for i = -1, 1, 2 do
		P(Vector3.new(1, 6, 1), tal.local_(i * 6, 3, 4), C(250, 200, 30), M.Metal, tal.folder)
	end
	P(Vector3.new(14, 0.4, 3), tal.local_(0, 6, 4), C(250, 200, 30), M.Metal, tal.folder)
	L.shops.taller = tal.local_(0, 0, 0).Position

	-- Concesionario
	local con = room(com, CFrame.new(-360, 0, 300), 60, 36, 14, {
		name = "Concesionario", wall = C(220, 230, 240), sign = "RUEDAS FELINAS", signBg = C(20, 40, 90),
		floor = C(235, 235, 240), floorMat = M.Marble, doorW = 22,
	})
	local cdesk = P(Vector3.new(10, 4, 3), con.local_(0, 2, 10), C(30, 30, 40), M.Marble, con.folder)
	prompt(cdesk, "Comprar coche", "Concesionario", "Shop:coches")
	sign("PRUEBA GRATIS", CFrame.new(-360, 6, 352) * yaw(math.pi), Vector3.new(20, 3, 0.5), C(20, 40, 90), C(255, 255, 255), com)
	for i, id in ipairs(Config.CarOrder) do
		table.insert(L.publicCars, { spec = id, cf = CFrame.new(-430 + (i - 1) * 34, 0, 400) * yaw(math.pi) })
	end
	L.shops.coches = con.local_(0, 0, 0).Position

	------------------------------------------------ PARQUE
	local park = folder("Parque")
	local pond = deco(P(Vector3.new(50, 0.3, 36), CFrame.new(100, 0.1, 150), C(60, 150, 200), M.Glass, park))
	pond.Transparency = 0.15
	L.pondCenter = Vector3.new(100, 0.3, 150)
	for i = 1, 16 do
		local a = i / 16 * math.pi * 2
		tree(120 + math.cos(a) * 72, 120 + math.sin(a) * 72, rng:NextNumber(0.8, 1.3), park)
	end
	-- Muro blanco con el banco de Milica (como en la foto)
	P(Vector3.new(40, 5, 3), CFrame.new(160, 2.5, 206), C(245, 245, 245), M.Concrete, park)
	bench(CFrame.new(168, 0, 202.5), park)
	bench(CFrame.new(150, 0, 202.5), park)
	sign("EL BANCO DE MILICA", CFrame.new(160, 6, 207.6), Vector3.new(14, 2, 0.4), C(92, 62, 46), C(255, 255, 255), park)
	bench(CFrame.new(70, 0, 110) * yaw(math.pi / 2), park)
	bench(CFrame.new(130, 0, 95), park)
	local fountain = P(Vector3.new(3, 4, 3), CFrame.new(150, 2, 90), C(200, 200, 210), M.Marble, park)
	deco(P(Vector3.new(1, 0.6, 1), CFrame.new(150, 4.3, 90), C(80, 170, 255), M.Neon, park))
	prompt(fountain, "Beber agua", "Fuente", "Drink")
	L.parkCenter = Vector3.new(120, 0, 120)

	-- Callejon de los rivales de Nene
	local alley = folder("Callejon")
	local grafColors = { C(240, 70, 160), C(60, 200, 240), C(250, 220, 40), C(120, 220, 80) }
	for i = 0, 5 do
		P(Vector3.new(30, 16, 2), CFrame.new(300 + (i % 3) * 30, 8, 60 + math.floor(i / 3) * 120), C(150, 90, 80), M.Brick, alley)
		deco(P(Vector3.new(18, 6, 0.3), CFrame.new(300 + (i % 3) * 30, 7, 61.2 + math.floor(i / 3) * 117.6), grafColors[i % 4 + 1], M.SmoothPlastic, alley))
	end
	wedge(Vector3.new(14, 4, 10), CFrame.new(330, 2, 140) * yaw(math.pi), C(150, 150, 160), M.Concrete, alley)
	wedge(Vector3.new(14, 4, 10), CFrame.new(330, 2, 120), C(150, 150, 160), M.Concrete, alley)
	sign("CALLEJON", CFrame.new(360, 18, 61) * yaw(math.pi), Vector3.new(16, 3, 0.5), C(30, 30, 30), C(250, 220, 40), alley)
	for _, b in ipairs({ { 300, 150 }, { 390, 150 } }) do
		P(Vector3.new(3, 4, 3), Vector3.new(b[1], 2, b[2]), C(60, 120, 70), M.Metal, alley)
	end

	------------------------------------------------ ZOO
	local zoo = folder("Zoo")
	for _, f in ipairs({
		{ Vector3.new(80, 4, 1), Vector3.new(70, 2, 270) }, { Vector3.new(80, 4, 1), Vector3.new(170, 2, 270) },
		{ Vector3.new(180, 4, 1), Vector3.new(120, 2, 450) },
		{ Vector3.new(1, 4, 180), Vector3.new(30, 2, 360) }, { Vector3.new(1, 4, 180), Vector3.new(210, 2, 360) },
		{ Vector3.new(1, 3, 160), Vector3.new(120, 1.5, 370) }, { Vector3.new(180, 3, 1), Vector3.new(120, 1.5, 360) },
	}) do
		P(f[1], f[2], C(130, 90, 60), M.Wood, zoo)
	end
	sign("ZOO CURRO", CFrame.new(120, 10, 268) * yaw(math.pi), Vector3.new(16, 3, 0.5), C(40, 110, 50), C(255, 255, 220), zoo)
	P(Vector3.new(1, 12, 1), Vector3.new(111, 6, 268), C(130, 90, 60), M.Wood, zoo)
	P(Vector3.new(1, 12, 1), Vector3.new(129, 6, 268), C(130, 90, 60), M.Wood, zoo)
	local animals = {
		{ "Elefante", Vector3.new(75, 0, 315), 1 },
		{ "Jirafa", Vector3.new(165, 0, 320), 1 },
		{ "Leon", Vector3.new(75, 0, 410), 1 },
		{ "Cebra", Vector3.new(160, 0, 400), 1 },
		{ "Cebra", Vector3.new(180, 0, 420), 1 },
	}
	for _, a in ipairs(animals) do
		local m = AnimalBuilder.quadruped(a[1], CFrame.new(a[2]) * yaw(rng:NextNumber(0, 6.28)), a[3])
		m:SetAttribute("Home", a[2])
		m:SetAttribute("Radius", 18)
		CollectionService:AddTag(m, "Wander")
		m.Parent = zoo
	end

	------------------------------------------------ FERIA (noria + tiovivo)
	local feria = folder("Feria")
	local nc = Vector3.new(390, 46, 390)
	for _, sx in ipairs({ -1, 1 }) do
		for _, sz in ipairs({ -1, 1 }) do
			local a = Vector3.new(nc.X + sx * 4, 0, nc.Z + sz * 16)
			local b = nc + Vector3.new(sx * 4, 0, 0)
			P(Vector3.new(2, 2, (b - a).Magnitude), CFrame.lookAt((a + b) / 2, b), C(240, 240, 250), M.Metal, feria)
		end
	end
	local wheel = Instance.new("Model")
	wheel.Name = "Noria"
	local hub = P(Vector3.new(10, 4, 4), CFrame.new(nc), C(240, 60, 80), M.Metal, wheel)
	hub.CanCollide = false
	wheel.PrimaryPart = hub
	local cabColors = { C(250, 80, 80), C(80, 180, 250), C(250, 220, 60), C(120, 220, 100) }
	for i = 0, 11 do
		local a = i / 12 * math.pi * 2
		local dir = Vector3.new(0, math.sin(a), math.cos(a))
		deco(P(Vector3.new(0.8, 0.8, 38), CFrame.lookAt(nc + dir * 19, nc + dir * 40), C(240, 240, 250), M.Metal, wheel))
		deco(P(Vector3.new(0.8, 0.8, 10.5), CFrame.lookAt(nc + dir * 38, nc + dir * 38 + Vector3.new(0, math.cos(a), -math.sin(a))), C(250, 220, 80), M.Neon, wheel))
		deco(P(Vector3.new(5, 5, 5), CFrame.new(nc + dir * 38 + Vector3.new(0, -3, 0)), cabColors[i % 4 + 1], M.SmoothPlastic, wheel))
	end
	wheel:SetAttribute("SpinAxis", "X")
	wheel:SetAttribute("SpinSpeed", 0.12)
	CollectionService:AddTag(wheel, "Spin")
	wheel.Parent = feria
	L.noria = Vector3.new(375, 0, 345)
	deco(P(Vector3.new(30, 0.3, 30), CFrame.new(375, 0.15, 345), C(250, 220, 80), M.Neon, feria)).Transparency = 0.6
	sign("META DE LA CARRERA", CFrame.new(375, 6, 330) * yaw(math.pi), Vector3.new(14, 2, 0.4), C(240, 60, 80), C(255, 255, 255), feria)

	local caro = Instance.new("Model")
	caro.Name = "Tiovivo"
	local base = P(Vector3.new(2, 30, 30), CFrame.new(310, 1, 320) * CFrame.Angles(0, 0, math.rad(90)), C(250, 200, 220), M.SmoothPlastic, caro)
	base.Shape = Enum.PartType.Cylinder
	caro.PrimaryPart = base
	local roofc = deco(P(Vector3.new(2, 32, 32), CFrame.new(310, 14, 320) * CFrame.Angles(0, 0, math.rad(90)), C(240, 80, 120), M.SmoothPlastic, caro))
	roofc.Shape = Enum.PartType.Cylinder
	for i = 0, 7 do
		local a = i / 8 * math.pi * 2
		local p = Vector3.new(310 + math.cos(a) * 11, 0, 320 + math.sin(a) * 11)
		deco(P(Vector3.new(0.5, 12, 0.5), p + Vector3.new(0, 8, 0), C(250, 220, 80), M.Metal, caro))
		deco(P(Vector3.new(1.5, 2.5, 4), CFrame.lookAt(p + Vector3.new(0, 4, 0), p + Vector3.new(0, 4, 0) + Vector3.new(-math.sin(a), 0, math.cos(a))), cabColors[i % 4 + 1], M.SmoothPlastic, caro))
	end
	caro:SetAttribute("SpinAxis", "Y")
	caro:SetAttribute("SpinSpeed", 0.5)
	CollectionService:AddTag(caro, "Spin")
	caro.Parent = feria
	for i = 0, 2 do
		local stand = room(feria, CFrame.new(280 + i * 30, 0, 430) * yaw(math.pi), 14, 10, 8, {
			name = "Puesto", wall = cabColors[i + 1], windows = false, doorW = 10, doorH = 6,
		})
		stand.folder.Name = "PuestoFeria"
	end

	------------------------------------------------ PASEO Y PLAYA
	local beach = folder("Playa")
	deco(P(Vector3.new(1000, 0.14, 8), CFrame.new(0, 0, 496), C(230, 200, 170), M.Slate, beach))
	for x = -470, 470, 60 do
		palm(x, 503, beach)
	end
	-- Bandera de la playa (mision 3)
	P(Vector3.new(0.6, 18, 0.6), Vector3.new(0, 9, 580), C(240, 240, 240), M.Metal, beach)
	deco(P(Vector3.new(0.2, 4, 7), Vector3.new(0, 15.5, 583.5), C(240, 60, 80), M.Fabric, beach))
	deco(P(Vector3.new(26, 0.3, 26), CFrame.new(0, 0.1, 580), C(240, 60, 80), M.Neon, beach)).Transparency = 0.7
	L.beachFlag = Vector3.new(0, 0, 580)
	-- Sombrillas y hamacas
	local umbC = { C(240, 80, 80), C(60, 160, 240), C(250, 210, 60), C(120, 220, 120) }
	for i = 1, 14 do
		local x = rng:NextInteger(-450, 450)
		local z = rng:NextInteger(530, 625)
		if math.abs(x) > 30 and math.abs(x - 150) > 30 then
			P(Vector3.new(0.4, 9, 0.4), Vector3.new(x, 4.5, z), C(240, 240, 240), M.Metal, beach)
			local top = deco(P(Vector3.new(1.4, 10, 10), CFrame.new(x, 9, z) * CFrame.Angles(0, 0, math.rad(90)), umbC[i % 4 + 1], M.Fabric, beach))
			top.Shape = Enum.PartType.Cylinder
			P(Vector3.new(3, 0.5, 7), CFrame.new(x + 3, 0.8, z) * CFrame.Angles(-0.15, 0, 0), C(250, 250, 250), M.Fabric, beach)
		end
	end
	-- Torre de socorrista
	for _, o in ipairs({ { -2, -2 }, { 2, -2 }, { -2, 2 }, { 2, 2 } }) do
		P(Vector3.new(0.6, 10, 0.6), Vector3.new(-150 + o[1], 5, 600 + o[2]), C(250, 250, 250), M.Wood, beach)
	end
	P(Vector3.new(6, 0.6, 6), Vector3.new(-150, 10, 600), C(240, 60, 60), M.Wood, beach)
	P(Vector3.new(6, 4, 0.5), Vector3.new(-150, 12, 602.8), C(240, 60, 60), M.Wood, beach)
	-- Chiringuito (restaurante de playa)
	local chir = folder("Chiringuito", beach)
	local ch = CFrame.new(150, 0, 560)
	deco(P(Vector3.new(36, 0.4, 26), ch * CFrame.new(0, 0.2, 0), C(170, 130, 90), M.WoodPlanks, chir)).CanQuery = true
	for _, o in ipairs({ { -17, -12 }, { 17, -12 }, { -17, 12 }, { 17, 12 } }) do
		P(Vector3.new(1, 12, 1), ch * CFrame.new(o[1], 6, o[2]), C(140, 100, 60), M.Wood, chir)
	end
	wedge(Vector3.new(38, 4, 14), ch * CFrame.new(0, 14, -7), C(230, 200, 120), M.Fabric, chir)
	wedge(Vector3.new(38, 4, 14), ch * CFrame.new(0, 14, 7) * yaw(math.pi), C(230, 200, 120), M.Fabric, chir)
	P(Vector3.new(38, 0.6, 28), ch * CFrame.new(0, 11.8, 0), C(140, 100, 60), M.Wood, chir)
	local bar = P(Vector3.new(20, 4, 3), ch * CFrame.new(0, 2, 6), C(60, 150, 200), M.Wood, chir)
	prompt(bar, "Ver menu", "Chiringuito La Raspa", "Shop:chiringuito")
	sign("CHIRINGUITO LA RASPA", ch * CFrame.new(0, 10, -13.6), Vector3.new(22, 2.6, 0.4), C(60, 150, 200), C(255, 255, 255), chir)
	for i = -2, 2 do
		local stool = Instance.new("Seat")
		stool.Anchored = true
		stool.Size = Vector3.new(2, 0.5, 2)
		stool.CFrame = ch * CFrame.new(i * 4, 2.2, 2.5) * yaw(math.pi)
		stool.Color = C(200, 60, 60)
		stool.Parent = chir
		P(Vector3.new(0.5, 2, 0.5), ch * CFrame.new(i * 4, 1, 2.5), C(80, 80, 80), M.Metal, chir)
	end
	for i = -1, 1 do
		P(Vector3.new(5, 0.4, 5), ch * CFrame.new(i * 10, 3, -6), C(250, 250, 250), M.Wood, chir)
		P(Vector3.new(0.6, 3, 0.6), ch * CFrame.new(i * 10, 1.5, -6), C(80, 80, 80), M.Metal, chir)
		for _, sx in ipairs({ -1, 1 }) do
			local s = Instance.new("Seat")
			s.Anchored = true
			s.Size = Vector3.new(2, 0.5, 2)
			s.CFrame = ch * CFrame.new(i * 10 + sx * 3.6, 1.8, -6) * yaw(sx * math.pi / 2)
			s.Color = C(240, 240, 240)
			s.Parent = chir
		end
	end
	L.shops.chiringuito = ch.Position
	L.seagullCenter = Vector3.new(0, 30, 640)

	------------------------------------------------ Coches publicos en la calle
	table.insert(L.publicCars, { spec = "Gatito", cf = CFrame.new(-70, 0, -6) * yaw(-math.pi / 2) })
	table.insert(L.publicCars, { spec = "Bigotes", cf = CFrame.new(-200, 0, -6) * yaw(-math.pi / 2) })
	table.insert(L.publicCars, { spec = "Zarpa", cf = CFrame.new(60, 0, 6) * yaw(math.pi / 2) })
	table.insert(L.publicCars, { spec = "Felino", cf = CFrame.new(-6, 0, 420) * yaw(math.pi) })

	------------------------------------------------ NPC enemigos
	L.npcs.Rayas = CFrame.new(185, 0, 190)
	L.npcs.Rubio = CFrame.new(345, 0, 105)
	L.npcs.Cabezon = CFrame.new(375, 0, 105)
	L.rivals = Vector3.new(360, 0, 100)
	L.rayas = Vector3.new(185, 0, 190)

	return L
end

return World
