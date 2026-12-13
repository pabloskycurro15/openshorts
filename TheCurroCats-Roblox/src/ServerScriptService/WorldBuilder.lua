-- THE CURRO CATS - Generador de la ciudad cartoon (barrios, parcelas de casas, parques y zonas)
-- ModuleScript en ServerScriptService. Construye todo con piezas (no necesita assets).
--
-- Mapa (vista aerea, +Z hacia el mar):
--   Calles en x/z = -480, -240, 0, 240, 480
--   (-x,-z) Centro con rascacielos + Plaza de Milica (spawn) + Banco + Hospital
--   (+x,-z) Barrios residenciales: 20 parcelas de casas + Casa Curro publica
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

local function ball(size, pos, color, parent)
	local p = deco(P(size, pos, color, M.SmoothPlastic, parent))
	p.Shape = Enum.PartType.Ball
	return p
end

local function cyl(size, cf, color, parent, material)
	local p = P(size, cf, color, material or M.SmoothPlastic, parent)
	p.Shape = Enum.PartType.Cylinder
	return p
end

-- Farola cartoon: poste redondo, brazo curvo y farol esferico
local function lamp(pos, parent)
	local pole = C(70, 80, 130)
	cyl(Vector3.new(14, 0.8, 0.8), CFrame.new(pos + Vector3.new(0, 7, 0)) * CFrame.Angles(0, 0, math.pi / 2), pole, parent)
	cyl(Vector3.new(1, 1.8, 1.8), CFrame.new(pos + Vector3.new(0, 0.5, 0)) * CFrame.Angles(0, 0, math.pi / 2), pole, parent)
	deco(P(Vector3.new(2.6, 0.5, 0.5), pos + Vector3.new(1, 14, 0), pole, M.SmoothPlastic, parent))
	local bulb = ball(Vector3.new(2.4, 2.4, 2.4), pos + Vector3.new(2.2, 13.2, 0), C(255, 236, 180), parent)
	ball(Vector3.new(1.2, 1.2, 1.2), pos + Vector3.new(0, 14.6, 0), C(255, 200, 80), parent)
	local light = Instance.new("PointLight")
	light.Range = 34
	light.Brightness = 1.5
	light.Color = C(255, 220, 160)
	light.Shadows = false
	light.Enabled = false
	light.Parent = bulb
	table.insert(lampLights, { light = light, bulb = bulb })
end

local leafColors = { C(110, 200, 80), C(90, 190, 90), C(140, 215, 90), C(80, 175, 110) }
local blossom = { C(255, 170, 200), C(255, 220, 120), C(255, 255, 255), C(200, 160, 255) }

-- Arbol cartoon: tronco redondo y copa de nubes de hojas
local function tree(x, z, s, parent)
	s = s or 1
	cyl(Vector3.new(9 * s, 1.8 * s, 1.8 * s), CFrame.new(x, 4.5 * s, z) * CFrame.Angles(0, 0, math.pi / 2), C(150, 100, 60), parent)
	local col = leafColors[rng:NextInteger(1, #leafColors)]
	ball(Vector3.new(9 * s, 8 * s, 9 * s), Vector3.new(x, 10.5 * s, z), col, parent)
	ball(Vector3.new(6 * s, 6 * s, 6 * s), Vector3.new(x + 3 * s, 12.5 * s, z - 1 * s), col:Lerp(C(255, 255, 255), 0.12), parent)
	ball(Vector3.new(6 * s, 5.5 * s, 6 * s), Vector3.new(x - 2.6 * s, 12 * s, z + 1.6 * s), col:Lerp(C(0, 60, 0), 0.1), parent)
	ball(Vector3.new(5 * s, 5 * s, 5 * s), Vector3.new(x, 14.5 * s, z), col:Lerp(C(255, 255, 255), 0.2), parent)
	if rng:NextNumber() < 0.4 then
		local bc = blossom[rng:NextInteger(1, #blossom)]
		for i = 1, 5 do
			local a = i / 5 * math.pi * 2
			ball(Vector3.new(1.2 * s, 1.2 * s, 1.2 * s), Vector3.new(x + math.cos(a) * 4.2 * s, 11 * s + (i % 2) * 2 * s, z + math.sin(a) * 4.2 * s), bc, parent)
		end
	end
end

local flowerColors = { C(255, 90, 120), C(255, 200, 40), C(255, 255, 255), C(170, 110, 255), C(255, 140, 60), C(80, 170, 255) }
local function flowers(x, z, w, d, parent)
	deco(P(Vector3.new(w, 0.5, d), Vector3.new(x, 0.25, z), C(120, 80, 55), M.SmoothPlastic, parent))
	for _ = 1, math.floor(w * d / 6) do
		local px = x + rng:NextNumber(-w / 2 + 0.5, w / 2 - 0.5)
		local pz = z + rng:NextNumber(-d / 2 + 0.5, d / 2 - 0.5)
		deco(P(Vector3.new(0.2, 1, 0.2), Vector3.new(px, 0.9, pz), C(70, 160, 60), M.SmoothPlastic, parent))
		ball(Vector3.new(0.9, 0.9, 0.9), Vector3.new(px, 1.5, pz), flowerColors[rng:NextInteger(1, #flowerColors)], parent)
	end
end

local function bush(x, z, s, parent)
	s = s or 1
	local col = leafColors[rng:NextInteger(1, #leafColors)]
	ball(Vector3.new(4 * s, 3.2 * s, 4 * s), Vector3.new(x, 1.4 * s, z), col, parent)
	ball(Vector3.new(3 * s, 2.6 * s, 3 * s), Vector3.new(x + 1.8 * s, 1.2 * s, z + 0.6 * s), col:Lerp(C(255, 255, 255), 0.15), parent)
end

-- Cartel de zona sobre dos postes (no bloquea calles: va en la acera)
local function zoneSign(text, pos, faceTo, bg, parent)
	local cf = CFrame.lookAt(pos, Vector3.new(faceTo.X, pos.Y, faceTo.Z))
	for _, sx in ipairs({ -7, 7 }) do
		cyl(Vector3.new(12, 1, 1), cf * CFrame.new(sx, 6, 0) * CFrame.Angles(0, 0, math.pi / 2), C(255, 255, 255), parent)
		ball(Vector3.new(1.8, 1.8, 1.8), (cf * CFrame.new(sx, 12.4, 0)).Position, bg, parent)
	end
	local board = sign(text, cf * CFrame.new(0, 10, 0) * CFrame.Angles(0, math.pi, 0), Vector3.new(16, 4, 0.6), bg, C(255, 255, 255), parent)
	board.CanCollide = false
	local cr = deco(P(Vector3.new(17, 4.8, 0.4), cf * CFrame.new(0, 10, 0.1), C(255, 255, 255), M.SmoothPlastic, parent))
	cr.Name = "Marco"
	return board
end

-- Fuente cartoon redonda con chorro (se puede beber)
local function fountain(pos, r, parent)
	cyl(Vector3.new(1.6, r * 2, r * 2), CFrame.new(pos + Vector3.new(0, 0.8, 0)) * CFrame.Angles(0, 0, math.pi / 2), C(235, 230, 245), parent)
	local water = cyl(Vector3.new(0.3, r * 2 - 1.4, r * 2 - 1.4), CFrame.new(pos + Vector3.new(0, 1.55, 0)) * CFrame.Angles(0, 0, math.pi / 2), C(90, 190, 255), parent, M.Glass)
	water.Transparency = 0.2
	deco(water)
	local column = cyl(Vector3.new(4, 1.6, 1.6), CFrame.new(pos + Vector3.new(0, 3, 0)) * CFrame.Angles(0, 0, math.pi / 2), C(235, 230, 245), parent)
	cyl(Vector3.new(0.6, r, r), CFrame.new(pos + Vector3.new(0, 5, 0)) * CFrame.Angles(0, 0, math.pi / 2), C(235, 230, 245), parent)
	local jet = ball(Vector3.new(2, 3, 2), pos + Vector3.new(0, 6.6, 0), C(140, 215, 255), parent)
	jet.Material = M.Glass
	jet.Transparency = 0.3
	local pe = Instance.new("ParticleEmitter")
	pe.Rate = 30
	pe.Lifetime = NumberRange.new(0.8, 1.2)
	pe.Speed = NumberRange.new(8, 11)
	pe.SpreadAngle = Vector2.new(25, 25)
	pe.Acceleration = Vector3.new(0, -25, 0)
	pe.Size = NumberSequence.new(0.5, 0.1)
	pe.Color = ColorSequence.new(C(200, 240, 255))
	pe.Parent = jet
	return column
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
	Lighting.Ambient = C(125, 115, 130)
	Lighting.OutdoorAmbient = C(170, 160, 175)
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
	cc.Saturation = 0.3
	cc.Contrast = 0.08
	cc.Brightness = 0.03
	cc.Parent = Lighting
	local rays = Instance.new("SunRaysEffect")
	rays.Intensity = 0.06
	rays.Parent = Lighting

	------------------------------------------------ Suelo, mar y limites
	local ground = folder("Suelo")
	P(Vector3.new(1120, 4, 1060), CFrame.new(0, -2, -30), C(120, 205, 95), M.SmoothPlastic, ground)
	P(Vector3.new(1120, 4, 140), CFrame.new(0, -2, 570), C(236, 216, 160), M.Sand, ground)
	local terrain = workspace.Terrain
	terrain:FillBlock(CFrame.new(0, -20, 800), Vector3.new(1120, 8, 320), M.Sand)
	terrain:FillBlock(CFrame.new(0, -8, 800), Vector3.new(1120, 16, 320), M.Water)
	terrain.WaterColor = C(40, 140, 170)
	terrain.WaterTransparency = 0.6
	terrain.WaterWaveSize = 0.2
	-- Barrio Nuevo (ampliacion hacia el oeste: x de -560 a -1120)
	P(Vector3.new(560, 4, 1060), CFrame.new(-840, -2, -30), C(120, 205, 95), M.SmoothPlastic, ground)
	P(Vector3.new(560, 4, 140), CFrame.new(-840, -2, 570), C(236, 216, 160), M.Sand, ground)
	terrain:FillBlock(CFrame.new(-840, -20, 800), Vector3.new(560, 8, 320), M.Sand)
	terrain:FillBlock(CFrame.new(-840, -8, 800), Vector3.new(560, 16, 320), M.Water)
	for _, b in ipairs({
		{ Vector3.new(4, 300, 1600), Vector3.new(-1122, 150, 200) },
		{ Vector3.new(4, 300, 1600), Vector3.new(562, 150, 200) },
		{ Vector3.new(1690, 300, 4), Vector3.new(-280, 150, -562) },
		{ Vector3.new(1690, 300, 4), Vector3.new(-280, 150, 962) },
	}) do
		local wall = P(b[1], b[2], C(255, 255, 255), M.ForceField, ground)
		wall.Transparency = 1
	end

	------------------------------------------------ Calles
	local streets = folder("Calles")
	local roads = { -480, -240, 0, 240, 480 }
	for _, c in ipairs(roads) do
		deco(P(Vector3.new(1000, 0.1, 24), CFrame.new(0, 0, c), C(78, 80, 96), M.SmoothPlastic, streets))
		deco(P(Vector3.new(24, 0.1, 1000), CFrame.new(c, 0.002, 0), C(78, 80, 96), M.SmoothPlastic, streets))
		-- Linea central discontinua
		for t = -495, 495, 12 do
			if math.abs(((t + 480) % 240) - 120) < 108 then
				deco(P(Vector3.new(6, 0.12, 0.6), CFrame.new(t, 0, c), C(255, 215, 70), M.SmoothPlastic, streets))
				deco(P(Vector3.new(0.6, 0.12, 6), CFrame.new(c, 0, t), C(255, 215, 70), M.SmoothPlastic, streets))
			end
		end
	end
	-- Pasos de cebra en todos los cruces
	for _, cx in ipairs(roads) do
		for _, cz in ipairs(roads) do
			for _, dir in ipairs({ { 1, 0 }, { -1, 0 }, { 0, 1 }, { 0, -1 } }) do
				for k = -4, 4 do
					local off = Vector3.new(dir[1] * 15, 0, dir[2] * 15)
					local along = Vector3.new(dir[2] * k * 2.4, 0, dir[1] * k * 2.4)
					local size = dir[1] ~= 0 and Vector3.new(4, 0.13, 1.2) or Vector3.new(1.2, 0.13, 4)
					deco(P(size, CFrame.new(Vector3.new(cx, 0, cz) + off + along), C(255, 255, 255), M.SmoothPlastic, streets))
				end
			end
		end
	end
	L.roads = roads

	------------------------------------------------ Manzanas (aceras + farolas)
	local blocks = { -360, -120, 120, 360 }
	local lotColor = {}
	for _, bx in ipairs(blocks) do
		for _, bz in ipairs(blocks) do
			deco(P(Vector3.new(216, 0.12, 216), CFrame.new(bx, 0, bz), C(240, 228, 212), M.SmoothPlastic, streets))
			local lc = C(125, 210, 100)
			local lm = M.SmoothPlastic
			if bx < 0 and bz < 0 then
				lc = C(215, 205, 225)
			elseif bx < 0 and bz > 0 then
				lc = C(235, 215, 195)
			end
			if bx == -120 and bz == -120 then
				lc = C(250, 220, 190)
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
	local plazaFountain = fountain(Vector3.new(-120, 0, -150), 7, plaza)
	prompt(plazaFountain, "Beber agua", "Fuente de la plaza", "Drink", 0, 11)
	for _, fx in ipairs({ -142, -98 }) do
		for _, fz in ipairs({ -142, -98 }) do
			flowers(fx, fz, 8, 4, plaza)
		end
	end
	zoneSign("PLAZA DE MILICA", Vector3.new(-80, 0, -16), Vector3.new(-80, 0, 20), C(255, 110, 90), plaza)
	zoneSign("CENTRO", Vector3.new(-256, 0, -150), Vector3.new(-200, 0, -150), C(120, 130, 220), plaza)
	zoneSign("ZONA DE TIENDAS", Vector3.new(-80, 0, 16), Vector3.new(-80, 0, -20), C(240, 150, 40), plaza)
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
	local palette = { C(255, 190, 200), C(170, 215, 255), C(200, 235, 180), C(255, 225, 150), C(215, 190, 255), C(255, 200, 160) }
	for _, b in ipairs({ { -360, -360 }, { -120, -360 }, { -360, -120 } }) do
		for _, o in ipairs({ { -50, -50 }, { 50, -50 }, { -50, 50 }, { 50, 50 } }) do
			local x, z = b[1] + o[1], b[2] + o[2]
			if not (b[1] == -360 and b[2] == -120 and o[2] > 0) then
				local w = rng:NextInteger(50, 70)
				local d = rng:NextInteger(50, 70)
				local h = rng:NextInteger(70, 210)
				local col = palette[rng:NextInteger(1, #palette)]
				P(Vector3.new(w, h, d), Vector3.new(x, h / 2, z), col, M.SmoothPlastic, centro)
				for y = 12, h - 6, 14 do
					deco(P(Vector3.new(w + 0.6, 1.4, d + 0.6), Vector3.new(x, y, z), C(255, 255, 255), M.SmoothPlastic, centro))
					deco(P(Vector3.new(w + 0.3, 5, d + 0.3), Vector3.new(x, y + 5, z), C(150, 205, 245), M.Glass, centro)).Transparency = 0.15
				end
				P(Vector3.new(w - 6, 4, d - 6), Vector3.new(x, h + 2, z), col:Lerp(C(255, 255, 255), 0.4), M.SmoothPlastic, centro)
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
	-- La Casa Curro (publica) y las casas de los jugadores las construye HouseService.
	-- Aqui solo se definen las parcelas: cf mira hacia la calle (su -Z local).
	L.curroCF = CFrame.new(95, 0, -64) * yaw(math.pi)
	L.plots = {}
	for _, b in ipairs({ { 360, -120 }, { 120, -360 }, { 360, -360 } }) do
		for _, row in ipairs({ -48, 48 }) do
			for _, col in ipairs({ -64, 0, 64 }) do
				local face = row < 0 and 0 or math.pi
				table.insert(L.plots, { cf = CFrame.new(b[1] + col, 0, b[2] + row) * yaw(face) })
			end
		end
	end
	table.insert(L.plots, { cf = CFrame.new(50, 0, -168) })
	table.insert(L.plots, { cf = CFrame.new(190, 0, -168) })
	-- Setos y arbolitos entre parcelas
	for _, b in ipairs({ { 360, -120 }, { 120, -360 }, { 360, -360 } }) do
		for _, col in ipairs({ -32, 32 }) do
			for _, row in ipairs({ -48, 48 }) do
				bush(b[1] + col, b[2] + row - 20, 1, resi)
				bush(b[1] + col, b[2] + row + 20, 1, resi)
			end
		end
		zoneSign("BARRIO DE LOS BIGOTES", Vector3.new(b[1] - 96, 0, b[2] - 104), Vector3.new(b[1] - 96, 0, b[2] - 140), C(255, 130, 170), resi)
	end
	zoneSign("CASA CURRO", Vector3.new(60, 0, -16), Vector3.new(60, 0, 20), C(255, 150, 60), resi)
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
	sign("PRUEBA GRATIS - TODOS LOS MODELOS", CFrame.new(-360, 7, 330) * yaw(math.pi), Vector3.new(30, 3, 0.5), C(20, 40, 90), C(255, 255, 255), com)
	for i, id in ipairs(Config.CarOrder) do
		local col = (i - 1) % 7
		local row = math.floor((i - 1) / 7)
		table.insert(L.publicCars, { spec = id, cf = CFrame.new(-450 + col * 30, 0, 346 + row * 38) * yaw(math.pi) })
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
	local tap = P(Vector3.new(3, 4, 3), CFrame.new(150, 2, 90), C(200, 200, 210), M.Marble, park)
	deco(P(Vector3.new(1, 0.6, 1), CFrame.new(150, 4.3, 90), C(80, 170, 255), M.Neon, park))
	prompt(tap, "Beber agua", "Fuente", "Drink")
	L.parkCenter = Vector3.new(120, 0, 120)
	local bigFountain = fountain(Vector3.new(60, 0, 60), 9, park)
	prompt(bigFountain, "Beber agua", "Fuente del parque", "Drink", 0, 12)
	flowers(40, 140, 14, 6, park)
	flowers(180, 60, 14, 6, park)
	flowers(70, 190, 10, 5, park)
	for i = 1, 10 do
		bush(30 + i * 16, 30, 0.9, park)
	end
	zoneSign("PARQUE DE LOS GATOS", Vector3.new(30, 0, 16), Vector3.new(30, 0, -20), C(90, 190, 90), park)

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

	------------------------------------------------ BARRIO NUEVO (oeste)
	-- Calles nuevas: se unen a las cinco calles horizontales de siempre
	local nb = folder("BarrioNuevo")
	for _, c in ipairs(roads) do
		deco(P(Vector3.new(620, 0.1, 24), CFrame.new(-800, 0, c), C(78, 80, 96), M.SmoothPlastic, nb))
		for t = -1090, -500, 12 do
			deco(P(Vector3.new(6, 0.12, 0.6), CFrame.new(t, 0, c), C(255, 215, 70), M.SmoothPlastic, nb))
		end
	end
	for _, cx in ipairs({ -720, -960 }) do
		deco(P(Vector3.new(24, 0.1, 1000), CFrame.new(cx, 0.002, 0), C(78, 80, 96), M.SmoothPlastic, nb))
		for t = -495, 495, 12 do
			deco(P(Vector3.new(0.6, 0.12, 6), CFrame.new(cx, 0, t), C(255, 215, 70), M.SmoothPlastic, nb))
		end
	end
	for _, bx in ipairs({ -600, -840 }) do
		for _, bz in ipairs({ -360, -120, 120, 360 }) do
			deco(P(Vector3.new(216, 0.12, 216), CFrame.new(bx, 0, bz), C(240, 228, 212), M.SmoothPlastic, nb))
			for _, k in ipairs({ -1, 1 }) do
				lamp(Vector3.new(bx + k * 100, 0, bz - 104), nb)
				lamp(Vector3.new(bx + k * 100, 0, bz + 104), nb)
			end
		end
	end
	zoneSign("BARRIO NUEVO", Vector3.new(-492, 0, -20), Vector3.new(-440, 0, -20), C(255, 120, 200), nb)

	-- Tienda con mostrador: devuelve la sala
	local function shopRoom(cf, w, d, h, opt, shopId, action)
		local r = room(nb, cf, w, d, h, opt)
		local desk = P(Vector3.new(10, 4, 3), r.local_(0, 2, d / 2 - 8), opt.desk or C(250, 250, 250), M.SmoothPlastic, r.folder)
		prompt(desk, action, opt.sign, "Shop:" .. shopId)
		L.shops[shopId] = r.local_(0, 0, 0).Position
		return r
	end

	-- DISTRITO FINANCIERO: rascacielos, la Torre Bigote y el Banco
	local fin = folder("DistritoFinanciero", nb)
	local glass = { C(120, 170, 230), C(150, 130, 220), C(110, 200, 210), C(230, 150, 190) }
	for i, t in ipairs({ { -530, -440, 26, 90 }, { -560, -400, 22, 120 }, { -680, -300, 24, 100 }, { -530, -330, 20, 70 } }) do
		local col = glass[i]
		P(Vector3.new(t[3], t[4], t[3]), CFrame.new(t[1], t[4] / 2, t[2]), col, M.Glass, fin)
		for y = 8, t[4] - 6, 9 do
			deco(P(Vector3.new(t[3] + 0.4, 0.8, t[3] + 0.4), CFrame.new(t[1], y, t[2]), C(255, 240, 180), M.Neon, fin))
		end
		P(Vector3.new(t[3] + 2, 2, t[3] + 2), CFrame.new(t[1], t[4] + 1, t[2]), C(250, 250, 255), M.SmoothPlastic, fin)
	end
	-- Torre Bigote (la mas alta: ascensor al tejado)
	local towerPos = Vector3.new(-650, 0, -420)
	P(Vector3.new(40, 160, 40), CFrame.new(towerPos + Vector3.new(0, 80, 0)), C(60, 70, 100), M.Glass, fin)
	for y = 10, 150, 10 do
		deco(P(Vector3.new(40.4, 1, 40.4), CFrame.new(towerPos + Vector3.new(0, y, 0)), C(255, 200, 90), M.Neon, fin))
	end
	P(Vector3.new(44, 2, 44), CFrame.new(towerPos + Vector3.new(0, 161, 0)), C(240, 240, 250), M.SmoothPlastic, fin)
	for _, k in ipairs({ { 1, 0 }, { -1, 0 }, { 0, 1 }, { 0, -1 } }) do
		local wall = P(Vector3.new(k[1] ~= 0 and 1 or 44, 4, k[2] ~= 0 and 1 or 44), CFrame.new(towerPos + Vector3.new(k[1] * 21.5, 164, k[2] * 21.5)), C(255, 255, 255), M.SmoothPlastic, fin)
		wall.Transparency = 0.6
	end
	deco(P(Vector3.new(16, 0.2, 16), CFrame.new(towerPos + Vector3.new(0, 162.1, 0)), C(255, 210, 60), M.SmoothPlastic, fin))
	sign("TORRE BIGOTE", CFrame.new(towerPos + Vector3.new(0, 14, 20.6)), Vector3.new(24, 4, 0.5), C(30, 30, 60), C(255, 220, 90), fin)
	local liftDown = P(Vector3.new(6, 0.4, 6), CFrame.new(towerPos + Vector3.new(0, 0.2, 24)), C(255, 200, 60), M.Neon, fin)
	prompt(liftDown, "Subir al tejado", "Ascensor", "Lift:up")
	local liftUp = P(Vector3.new(6, 0.4, 6), CFrame.new(towerPos + Vector3.new(-14, 162.2, -14)), C(255, 200, 60), M.Neon, fin)
	prompt(liftUp, "Bajar a la calle", "Ascensor", "Lift:down")
	L.towerBase = towerPos + Vector3.new(0, 0.2, 30)
	L.towerRoof = towerPos + Vector3.new(0, 162.2, 0)
	-- Banco MILICASH
	local bank = room(fin, CFrame.new(-580, 0, -290) * yaw(math.pi), 44, 30, 18, {
		name = "Banco", wall = C(245, 240, 225), material = M.Marble, sign = "BANCO MILICASH", signBg = C(40, 120, 70),
		floor = C(240, 236, 228), floorMat = M.Marble, doorW = 10, roof = "flat", roofColor = C(220, 200, 140),
	})
	for _, x in ipairs({ -16, -8, 8, 16 }) do
		cyl(Vector3.new(18, 2, 2), bank.local_(x, 9, -16.5) * CFrame.Angles(0, 0, math.pi / 2), C(250, 248, 240), fin)
	end
	local vault = P(Vector3.new(10, 10, 1), bank.local_(0, 5, 13.5), C(150, 150, 160), M.DiamondPlate, bank.folder)
	local _ = vault
	local bankAtm = P(Vector3.new(3, 5, 2), bank.local_(12, 2.5, 10), C(60, 140, 90), M.Metal, bank.folder)
	prompt(bankAtm, "Consultar saldo", "Cajero", "ATM")
	L.bank = bank.doorOutside

	-- CALLE DE LA COMIDA
	local food = folder("CalleComida", nb)
	local foodDefs = {
		{ "pizzeria", "PIZZERIA BIGOTONI", C(220, 60, 50), C(255, 240, 220), "Pedir pizza", "🍕" },
		{ "sushi", "SUSHI NEKO", C(40, 40, 50), C(255, 245, 235), "Pedir sushi", "🍣" },
		{ "burger", "MIAUBURGER", C(250, 170, 30), C(255, 250, 230), "Pedir hamburguesa", "🍔" },
		{ "heladeria", "COPO DE NATA", C(255, 130, 190), C(240, 250, 255), "Pedir helado", "🍦" },
	}
	for i, fd in ipairs(foodDefs) do
		local x = -700 + (i - 1) * 44
		local r = shopRoom(CFrame.new(x, 0, -60) * yaw(math.pi), 38, 26, 13, {
			name = fd[2], wall = fd[4], sign = fd[2], signBg = fd[3], floor = C(240, 230, 220), floorMat = M.SmoothPlastic, doorW = 9, desk = fd[3],
		}, fd[1], fd[5])
		-- Toldo de rayas y mesitas en la terraza
		for k = -3, 3 do
			deco(P(Vector3.new(4.8, 0.4, 4), r.local_(k * 5, 10.5, -15), (k % 2 == 0) and fd[3] or C(255, 255, 255), M.SmoothPlastic, food))
		end
		for _, tx in ipairs({ -10, 10 }) do
			cyl(Vector3.new(3, 4, 4), r.local_(tx, 1.5, -22) * CFrame.Angles(0, 0, math.pi / 2), C(255, 255, 255), food)
			ball(Vector3.new(4.5, 0.8, 4.5), (r.local_(tx, 3.2, -22)).Position, fd[3], food)
		end
		local icon = P(Vector3.new(6, 6, 0.5), r.local_(0, 16, -13.5), C(255, 255, 255), M.SmoothPlastic, food)
		deco(icon)
		local g = Instance.new("SurfaceGui")
		g.Face = Enum.NormalId.Back
		g.CanvasSize = Vector2.new(100, 100)
		g.Parent = icon
		local t = Instance.new("TextLabel")
		t.Size = UDim2.fromScale(1, 1)
		t.BackgroundTransparency = 1
		t.Text = fd[6]
		t.TextScaled = true
		t.Parent = g
	end
	zoneSign("CALLE DE LA COMIDA", Vector3.new(-600, 0, -16), Vector3.new(-600, 0, 20), C(250, 150, 40), food)

	-- BARRIO GLAMOUR: peluqueria, taller de motos y concesionario de motos
	local glam = folder("BarrioGlamour", nb)
	local pelu = shopRoom(CFrame.new(-650, 0, 70), 40, 28, 14, {
		name = "Peluqueria", wall = C(255, 220, 240), sign = "PELUQUERIA GLAMOUR", signBg = C(230, 80, 170), floor = C(250, 240, 245), floorMat = M.Marble, desk = C(255, 150, 210),
	}, "peluqueria", "Cambiar de look")
	for _, x in ipairs({ -12, 0, 12 }) do
		P(Vector3.new(4, 6, 0.4), pelu.local_(x, 6, 13), C(200, 230, 255), M.Glass, pelu.folder)
		P(Vector3.new(3, 3, 3), pelu.local_(x, 1.5, 9), C(240, 90, 150), M.Fabric, pelu.folder)
	end
	local tm = shopRoom(CFrame.new(-545, 0, 70), 40, 30, 15, {
		name = "TallerMotos", wall = C(150, 150, 160), material = M.CorrodedMetal, sign = "TALLER LA BUJIA", signBg = C(40, 40, 50), signFg = C(255, 200, 40),
		floor = C(110, 110, 115), floorMat = M.Concrete, doorW = 18, doorH = 12, windows = false, desk = C(60, 60, 70),
	}, "tallermotos", "Tunear moto")
	local _ = tm
	local md = shopRoom(CFrame.new(-600, 0, 190) * yaw(math.pi), 56, 30, 14, {
		name = "MotosZarpa", wall = C(230, 240, 250), sign = "MOTOS ZARPA", signBg = C(230, 60, 40), floor = C(235, 235, 240), floorMat = M.Marble, doorW = 18, desk = C(30, 30, 40),
	}, "motos", "Comprar moto")
	local _ = md
	for i, id in ipairs(Config.MotoOrder) do
		table.insert(L.publicCars, { spec = id, cf = CFrame.new(-690 + (i - 1) * 22, 0, 132) * yaw(math.pi) })
	end
	sign("MOTOS - PRUEBA GRATIS", CFrame.new(-580, 4, 120), Vector3.new(20, 3, 0.5), C(230, 60, 40), C(255, 255, 255), glam)
	for i = 0, 5 do
		tree(-700 + i * 30, 105, 0.8, glam)
	end
	zoneSign("BARRIO GLAMOUR", Vector3.new(-700, 0, 16), Vector3.new(-700, 0, -20), C(230, 80, 170), glam)

	-- GARAJES EN VENTA
	local gar = folder("Garajes", nb)
	L.garages = {}
	for i, gdef in ipairs(Config.Garages) do
		local x = -680 + (i - 1) * 75
		local r = room(gar, CFrame.new(x, 0, 290), 50, 30, 14, {
			name = gdef.name, wall = ({ C(250, 230, 200), C(200, 220, 250), C(240, 220, 160) })[i], sign = string.upper(gdef.name) .. " - " .. gdef.price .. " MC",
			signBg = C(60, 60, 80), floor = C(120, 120, 125), floorMat = M.Concrete, doorW = 22, doorH = 11, windows = false,
		})
		local post = P(Vector3.new(2, 4, 2), r.local_(-18, 2, -12), C(255, 200, 40), M.Metal, r.folder)
		prompt(post, "Garaje", gdef.name, "Garage:" .. gdef.id)
		L.garages[gdef.id] = { door = r.doorOutside, spot = CFrame.lookAt(r.local_(0, 0, 2).Position, r.doorOutside) }
	end
	zoneSign("GARAJES", Vector3.new(-760, 0, 248), Vector3.new(-760, 0, 200), C(60, 60, 80), gar)

	-- COMISARIA y DESGUACE
	local pol = folder("Comisaria", nb)
	local comi = room(pol, CFrame.new(-800, 0, -290) * yaw(math.pi), 50, 30, 15, {
		name = "Comisaria", wall = C(220, 230, 250), sign = "COMISARIA BIGOTES", signBg = C(40, 80, 200), floor = C(230, 230, 235), floorMat = M.SmoothPlastic,
	})
	local _ = comi
	for i = 0, 1 do
		table.insert(L.publicCars, { spec = "Patrulla", cf = CFrame.new(-830 + i * 26, 0, -252 + 6) * yaw(math.pi / 2) })
	end
	local scrap = folder("Desguace", nb)
	L.scrapyard = Vector3.new(-880, 0, -420)
	deco(P(Vector3.new(80, 0.15, 60), CFrame.new(L.scrapyard), C(120, 105, 90), M.Concrete, scrap))
	for i = 1, 14 do
		local px = L.scrapyard.X + rng:NextNumber(-34, 34)
		local pz = L.scrapyard.Z + rng:NextNumber(-26, 26)
		if math.abs(px - L.scrapyard.X) > 10 or math.abs(pz - L.scrapyard.Z) > 10 then
			P(Vector3.new(8, rng:NextNumber(2, 5), 5), CFrame.new(px, 2, pz) * yaw(rng:NextNumber(0, 3)), glass[(i % 4) + 1]:Lerp(C(80, 70, 60), 0.5), M.CorrodedMetal, scrap)
		end
	end
	sign("DESGUACE: TRAE COCHES ROBADOS", CFrame.new(L.scrapyard + Vector3.new(0, 8, 31)), Vector3.new(30, 3, 0.5), C(80, 60, 40), C(255, 220, 90), scrap)
	local scrapPad = deco(P(Vector3.new(18, 0.3, 18), CFrame.new(L.scrapyard + Vector3.new(0, 0.2, 0)), C(255, 200, 40), M.Neon, scrap))
	scrapPad.Transparency = 0.4

	-- TERRITORIOS (se conquistan quedandose dentro)
	local terr = folder("Territorios", nb)
	L.territories = {}
	local tPos = { t1 = Vector3.new(-860, 0, -140), t2 = Vector3.new(-820, 0, 60), t3 = Vector3.new(-860, 0, 190), t4 = Vector3.new(-760, 0, 560) }
	for _, tdef in ipairs(Config.Territories) do
		local pos = tPos[tdef.id]
		local circle = cyl(Vector3.new(0.3, 44, 44), CFrame.new(pos + Vector3.new(0, 0.15, 0)) * CFrame.Angles(0, 0, math.pi / 2), tdef.color, terr)
		deco(circle)
		circle.Transparency = 0.45
		circle.Name = "Zona_" .. tdef.id
		cyl(Vector3.new(16, 0.6, 0.6), CFrame.new(pos + Vector3.new(0, 8, 0)) * CFrame.Angles(0, 0, math.pi / 2), C(240, 240, 240), terr)
		local flag = P(Vector3.new(6, 4, 0.3), CFrame.new(pos + Vector3.new(3.2, 13.6, 0)), tdef.color, M.Fabric, terr)
		deco(flag)
		flag.Name = "Bandera_" .. tdef.id
		local bb = Instance.new("BillboardGui")
		bb.Name = "Dueno"
		bb.Size = UDim2.fromOffset(260, 70)
		bb.StudsOffset = Vector3.new(0, 6, 0)
		bb.MaxDistance = 160
		bb.Parent = flag
		local t = Instance.new("TextLabel")
		t.Name = "Texto"
		t.Size = UDim2.fromScale(1, 1)
		t.BackgroundTransparency = 1
		t.TextScaled = true
		t.Font = Enum.Font.FredokaOne
		t.TextColor3 = C(255, 255, 255)
		t.TextStrokeTransparency = 0.2
		t.Text = tdef.name .. "\nLibre"
		t.Parent = bb
		L.territories[tdef.id] = { pos = pos, radius = 22, flag = flag, label = t }
	end

	-- PARQUE DE ATRACCIONES MINI
	local fun = folder("Atracciones", nb)
	local carCenter = Vector3.new(-900, 0, 80)
	cyl(Vector3.new(1, 26, 26), CFrame.new(carCenter + Vector3.new(0, 0.5, 0)) * CFrame.Angles(0, 0, math.pi / 2), C(255, 200, 220), fun)
	cyl(Vector3.new(12, 2, 2), CFrame.new(carCenter + Vector3.new(0, 6, 0)) * CFrame.Angles(0, 0, math.pi / 2), C(255, 220, 80), fun)
	local cone = cyl(Vector3.new(2, 30, 30), CFrame.new(carCenter + Vector3.new(0, 13, 0)) * CFrame.Angles(0, 0, math.pi / 2), C(255, 90, 140), fun)
	deco(cone)
	for i = 1, 8 do
		local a = i / 8 * math.pi * 2
		local hp = carCenter + Vector3.new(math.cos(a) * 9, 0, math.sin(a) * 9)
		deco(P(Vector3.new(0.4, 11, 0.4), CFrame.new(hp + Vector3.new(0, 6.5, 0)), C(250, 250, 250), M.Metal, fun))
		ball(Vector3.new(2.6, 2.6, 2.6), hp + Vector3.new(0, 3.4, 0), glass[(i % 4) + 1], fun)
	end
	zoneSign("ATRACCIONES", Vector3.new(-930, 0, 120), Vector3.new(-930, 0, 160), C(255, 90, 140), fun)

	-- PUERTO y ALMACEN DE PESCADO
	local port = folder("Puerto", nb)
	local wh = room(port, CFrame.new(-860, 0, 380) * yaw(math.pi), 64, 44, 18, {
		name = "Almacen", wall = C(140, 120, 110), material = M.CorrodedMetal, sign = "ALMACEN DE PESCADO", signBg = C(60, 80, 100),
		floor = C(110, 110, 115), floorMat = M.Concrete, doorW = 14, doorH = 12, windows = false,
	})
	for i = 0, 5 do
		P(Vector3.new(6, 4, 6), wh.local_(-22 + i * 9, 2, 10), C(170, 130, 80), M.WoodPlanks, wh.folder)
		P(Vector3.new(6, 4, 6), wh.local_(-22 + i * 9, 6, 10), C(180, 140, 90), M.WoodPlanks, wh.folder)
	end
	L.warehouse = wh.local_(0, 0, 0).Position
	L.warehouseDoor = wh.doorOutside
	for i = 0, 3 do
		P(Vector3.new(14, 1, 50), CFrame.new(-1060 + i * 40, 0.8, 640), C(160, 120, 80), M.WoodPlanks, port)
		for _, z in ipairs({ 620, 660 }) do
			cyl(Vector3.new(8, 1.6, 1.6), CFrame.new(-1060 + i * 40 + 6, -2, z) * CFrame.Angles(0, 0, math.pi / 2), C(110, 80, 50), port)
		end
	end
	for i = 0, 2 do
		local bx = -1040 + i * 40
		P(Vector3.new(8, 3, 20), CFrame.new(bx + 14, 0.2, 690), ({ C(240, 240, 250), C(255, 120, 80), C(90, 170, 255) })[i + 1], M.SmoothPlastic, port)
		P(Vector3.new(6, 4, 7), CFrame.new(bx + 14, 3.6, 694), C(250, 250, 250), M.SmoothPlastic, port)
	end
	L.port = Vector3.new(-1000, 0, 600)
	L.ferry = Vector3.new(-1026, 1.4, 655)
	zoneSign("PUERTO RASPA", Vector3.new(-700, 0, 500), Vector3.new(-700, 0, 460), C(60, 120, 200), port)

	-- MONTE BIGOTE (colinas y rampas para motos)
	local hill = folder("MonteBigote", nb)
	for i, hdef in ipairs({ { -1050, -380, 30 }, { -1060, -150, 44 }, { -1040, 80, 36 }, { -1060, 300, 50 } }) do
		local hx, hz, hh = hdef[1], hdef[2], hdef[3]
		P(Vector3.new(70, hh, 60), CFrame.new(hx - 10, hh / 2, hz), C(100, 180, 80):Lerp(C(80, 140, 70), i * 0.1), M.Grass, hill)
		wedge(Vector3.new(30, hh, 60), CFrame.new(hx + 40, hh / 2, hz) * yaw(-math.pi / 2), C(110, 190, 85), M.Grass, hill)
		tree(hx - 20, hz - 15, 1, hill)
		tree(hx - 5, hz + 18, 0.9, hill)
		ball(Vector3.new(20, 14, 20), Vector3.new(hx - 30, hh + 4, hz), C(250, 250, 255), hill)
	end
	zoneSign("MONTE BIGOTE", Vector3.new(-980, 0, -260), Vector3.new(-940, 0, -260), C(90, 160, 80), hill)
	L.newDistrict = Vector3.new(-840, 0, 0)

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
