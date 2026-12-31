--!strict
-- Escenas 3D locales: la portada delante de la pizzería, el garaje privado y la tienda.
-- Solo existen en este cliente; mostrar una moto o una prenda aquí no cambia nada en el servidor.
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local RunService = game:GetService("RunService")
local Modules = ReplicatedStorage:WaitForChild("Modules")
local BikeCatalog = require(Modules.Bike.BikeCatalog)
local BikeFactory = require(Modules.Bike.BikeFactory)
local CharacterCatalog = require(Modules.Character.CharacterCatalog)
local CharacterFactory = require(Modules.Character.CharacterFactory)
local CityPlan = require(Modules.World.CityPlan)
local Economy = require(Modules.Game.Economy)
local Estate = require(Modules.Game.Estate)
local HomeBuilder = require(Modules.Home.HomeBuilder)
local HomeRules = require(Modules.Home.HomeRules)
local Pizzas = require(Modules.Game.Pizzas)
local Kit = require(Modules.Util.Kit)
local CameraController = require(script.Parent.CameraController)
local ClientState = require(script.Parent.ClientState)

local SceneController = {}
local M = Enum.Material
local rgb = Color3.fromRGB

-- Tres decorados lejos de la ciudad: ni se ven ni se cruzan
local GARAGE = CFrame.new(0, 900, -5200)
local SHOP = CFrame.new(0, 900, -5700)
local HOUSE = CFrame.new(0, 900, -6300)
local PLATFORM = CFrame.new(0, 1.2, 0)

local folder: Folder
local garage: Model?, shop: Model?, house: Model? = nil, nil, nil
local menuSet: Model?, menuBike: Model?, menuRider: Model?, showBike: Model?, showRider: Model? = nil, nil, nil, nil, nil
local bays: { Model } = {}
local baysKey, houseKey = "", ""
local houseSize = 60
local spin = 0.7
local look = "bike" -- bike | bays (garaje) · character | house (tienda)

local function freeze(model: Model)
	for _, p in model:GetDescendants() do
		if p:IsA("BasePart") then
			p.CanCollide = false
			p.CanQuery = false
			p.CanTouch = false
		end
	end
end

local function person(appearance: any, cf: CFrame, anim: string): Model
	local m = CharacterFactory.build(appearance, { name = "Display" })
	freeze(m)
	m:SetAttribute("Anim", anim)
	m:PivotTo(cf * CFrame.new(0, 3, 0))
	m.Parent = folder
	return m
end

local function bikeAt(bikeId: string, loadout: any, cf: CFrame, parent: Instance): Model
	local m = BikeFactory.build(bikeId, loadout)
	freeze(m)
	m:PivotTo(cf * CFrame.new(0, 2.1, 0))
	m.Parent = parent
	return m
end

function SceneController.buildGarage(): Model
	local k, model = Kit.model("PrivateGarage", GARAGE, folder)
	local W, D, H = 84, 62, 22
	k:box(0, -1, 0, W, 1, D, rgb(46, 48, 56), M.Concrete, { Reflectance = 0.12 })
	k:box(0, H, 0, W, 1, D, rgb(30, 31, 36), M.Metal)
	k:box(0, 0, D / 2, W, H, 1, rgb(58, 54, 62), M.Brick)
	k:box(0, 0, -D / 2, W, H, 1, rgb(48, 46, 54), M.Concrete)
	for _, sx in { -1, 1 } do
		k:box(sx * W / 2, 0, 0, 1, H, D, rgb(58, 54, 62), M.Brick)
		k:deco(sx * (W / 2 - 0.6), H - 3, 0, 0.3, 0.5, D - 6, rgb(255, 60, 50), M.Neon)
	end
	k:deco(0, H - 3, D / 2 - 0.6, W - 6, 0.5, 0.3, rgb(255, 176, 50), M.Neon)
	k:sign(0, 13, D / 2 - 0.8, 34, 6, "PIZZA RUSH GARAGE", { back = rgb(24, 22, 28), color = rgb(255, 80, 60), glow = true, font = Enum.Font.LuckiestGuy })
	-- Plataforma giratoria con aro luminoso
	k:cyl(0, 0, 0, 9, 1.1, rgb(34, 35, 42), M.Metal)
	k:cyl(0, 1.1, 0, 8.4, 0.12, rgb(70, 72, 82), M.DiamondPlate, Kit.DECO)
	k:cyl(0, 0.3, 0, 9.3, 0.3, rgb(255, 170, 50), M.Neon, Kit.DECO)
	-- Focos
	for _, p in { { -9, -7 }, { 9, -7 }, { 0, 9 }, { -16, 18 }, { 16, 18 }, { 32, 2 } } do
		local lamp = k:deco(p[1], H - 1.6, p[2], 3.4, 0.6, 3.4, rgb(255, 244, 224), M.Neon)
		local s = Instance.new("SpotLight")
		s.Face = Enum.NormalId.Bottom
		s.Angle = 88
		s.Range = 42
		s.Brightness = 3.4
		s.Color = rgb(255, 240, 216)
		s.Shadows = true
		s.Parent = lamp
	end
	-- Elevador de taller
	for _, sx in { -5, 5 } do
		k:box(33 + sx, 0, 6, 1.4, 13, 1.8, rgb(220, 160, 30), M.Metal)
	end
	k:deco(33, 5, 6, 9, 0.6, 7, rgb(80, 84, 92), M.DiamondPlate)
	bikeAt("trail_king", BikeCatalog.defaultLoadout("trail_king"), GARAGE * CFrame.new(33, 5.6, 6) * CFrame.Angles(0, math.rad(80), 0), model)
	-- Herramientas, neumáticos y banco
	k:box(37, 0, -12, 5, 4, 18, rgb(150, 34, 30), M.Metal)
	k:deco(37, 4, -12, 5.4, 0.4, 18.4, rgb(120, 84, 52), M.WoodPlanks)
	k:deco(41.2, 7, -12, 0.3, 7, 18, rgb(70, 72, 80), M.DiamondPlate)
	for i = 0, 8 do
		k:deco(40.9, 8 + i % 3 * 1.8, -19 + i * 1.8, 0.3, 1.4, 0.4, rgb(200, 204, 210), M.Metal)
	end
	for i = 0, 3 do
		k:cyl(37, i * 1.1, 20, 2.1, 1, rgb(26, 26, 28), M.Rubber, Kit.DECO)
		k:cyl(32, i * 1.1, 24, 2.1, 1, rgb(26, 26, 28), M.Rubber, Kit.DECO)
	end
	-- Pared de piezas: llantas y escapes colgados
	k:deco(-41.2, 3, 0, 0.3, 14, 40, rgb(62, 64, 74), M.DiamondPlate)
	for row = 0, 1 do
		for i = 0, 5 do
			local at = GARAGE * CFrame.new(-40.6, 6.4 + row * 6, -15 + i * 6)
			k:rod(at, 2.1, 0.7, rgb(24, 24, 26), M.Rubber, Kit.DECO)
			k:rod(at, 1.4, 0.8, Color3.fromHSV((row * 6 + i) / 12, 0.6, 0.95), M.Metal, Kit.DECO)
		end
	end
	-- Las cinco plazas
	for i = 1, Estate.CAPACITY do
		local x = (3 - i) * 10.5 -- la 1, a la izquierda
		k:cyl(x, 0, 24, 3.6, 0.7, rgb(36, 37, 44), M.Metal)
		k:cyl(x, 0.1, 24, 3.8, 0.25, rgb(80, 200, 255), M.Neon, Kit.DECO)
		k:sign(x, 9.5, D / 2 - 0.8, 4, 2.4, tostring(i), { back = rgb(24, 22, 28), color = rgb(255, 200, 80), glow = true })
	end
	-- Mecánico trabajando
	person({ gender = "chico", skin = "s4", hair = "buzz", hairColor = "black", topColor = rgb(52, 84, 132), trimColor = rgb(250, 180, 50), pattern = "buttons", pantsColor = rgb(52, 84, 132), shoeColor = rgb(36, 32, 32), beard = true, helmet = "cap" }, GARAGE * CFrame.new(28, 0, 0) * CFrame.Angles(0, math.rad(-146), 0), "mechanic").Name = "Mechanic"
	return model
end

function SceneController.setBike(bikeId: string, loadout: any)
	if showBike then
		showBike:Destroy()
	end
	showBike = bikeAt(bikeId, loadout, GARAGE * PLATFORM * CFrame.Angles(0, spin, 0), folder)
end

-- Tienda: cocina con horno de leña y perchero, para enseñar chefs y ropa
function SceneController.buildShop(): Model
	local k, model = Kit.model("ShopSet", SHOP, folder)
	local W, D, H = 64, 40, 20
	k:box(0, -1, 0, W, 1, D, rgb(150, 100, 62), M.WoodPlanks)
	k:box(0, H, 0, W, 1, D, rgb(70, 46, 36), M.WoodPlanks)
	k:box(0, 0, D / 2, W, H, 1, rgb(236, 222, 196), M.Brick)
	k:deco(0, 0, D / 2 - 0.6, W, 5, 0.4, rgb(196, 40, 34), M.SmoothPlastic)
	for _, sx in { -1, 1 } do
		k:box(sx * W / 2, 0, 0, 1, H, D, rgb(196, 60, 46), M.Brick)
	end
	k:sign(-3, 13.4, D / 2 - 0.9, 22, 4.6, "PIZZA RUSH", { back = rgb(30, 22, 26), color = rgb(255, 90, 60), glow = true, font = Enum.Font.LuckiestGuy })
	-- Horno de leña encendido
	k:box(11, 0, 13, 14, 4, 11, rgb(120, 92, 74), M.Brick)
	k:ball(11, 5.2, 13, 6.2, rgb(176, 96, 66), M.Brick, Kit.DECO)
	k:deco(11, 4.2, 6.9, 5, 3, 0.8, rgb(30, 20, 18), M.Slate)
	k:deco(11, 4.5, 6.6, 4, 1.8, 0.4, rgb(255, 130, 30), M.Neon)
	k:cyl(11, 10, 13, 1.3, 10, rgb(110, 60, 48), M.Brick, Kit.DECO)
	k:light(k:deco(11, 5, 5, 0.4, 0.4, 0.4, rgb(255, 150, 60), M.Neon), 26, 2.4, rgb(255, 150, 70))
	-- Mostrador con pizzas
	k:box(-14, 0, 12, 16, 3.6, 4, rgb(196, 40, 34), M.SmoothPlastic)
	k:deco(-14, 3.6, 12, 16.6, 0.4, 4.6, rgb(240, 236, 226), M.Marble)
	for i, p in { Pizzas.LIST[2], Pizzas.LIST[7], Pizzas.LIST[5], Pizzas.LIST[14] } do
		k:cyl(-23 + i * 3.6, 4, 12, 1.5, 0.25, rgb(214, 150, 80), M.SmoothPlastic, Kit.DECO)
		k:cyl(-23 + i * 3.6, 4.2, 12, 1.25, 0.15, p.top, M.SmoothPlastic, Kit.DECO)
	end
	-- Perchero y cascos
	k:rod(SHOP * CFrame.new(-25, 9, 4) * CFrame.Angles(0, math.pi / 2, 0), 0.15, 14, rgb(200, 200, 206), M.Metal, Kit.DECO)
	for i = 0, 6 do
		k:deco(-25, 4.8, -2 + i * 2, 2.6, 4, 0.7, Color3.fromHSV(i / 7, 0.62, 0.88), M.Fabric)
	end
	for i = 0, 4 do
		k:ball(-30.2, 13.4, -6 + i * 3.4, 1, Color3.fromHSV(i / 5, 0.7, 0.92), M.SmoothPlastic, Kit.DECO)
	end
	k:deco(-30.4, 12, 1, 2.2, 0.4, 18, rgb(110, 76, 48), M.WoodPlanks)
	-- Tarima
	k:cyl(0, 0, 0, 4.4, 0.5, rgb(40, 34, 36), M.Metal)
	k:cyl(0, 0.1, 0, 4.7, 0.25, rgb(255, 176, 50), M.Neon, Kit.DECO)
	for _, p in { { 0, -8 }, { -14, 2 }, { 14, 0 } } do
		local lamp = k:deco(p[1], H - 1.2, p[2], 3, 0.5, 3, rgb(255, 244, 224), M.Neon)
		local s = Instance.new("SpotLight")
		s.Face = Enum.NormalId.Bottom
		s.Angle = 100
		s.Range = 38
		s.Brightness = 3.2
		s.Color = rgb(255, 236, 208)
		s.Shadows = true
		s.Parent = lamp
	end
	return model
end

function SceneController.setCharacter(appearance: any)
	if showRider then
		showRider:Destroy()
	end
	showRider = person(appearance, SHOP * CFrame.new(0, 0.5, 0) * CFrame.Angles(0, math.rad(-12), 0), "idle")
end

-- Maqueta de una casa: la tuya como la tienes o, si no es tuya, con todas sus plantas
function SceneController.setHouse(id: string)
	local h = Estate.houseById[id]
	local profile = ClientState.profile
	local mine = profile and profile.homes and profile.homes[id]
	local home = mine
	if not home then
		home = HomeRules.new(id)
		home.floors = h.floors
	end
	local finish = {}
	for p = 1, home.floors do
		for _, slot in { "wall", "floor", "window" } do
			table.insert(finish, HomeRules.finish(home, slot, p).id)
		end
	end
	local key = `{id}/{home.floors}/{table.concat(finish, "/")}`
	if key ~= houseKey or not house then
		if house then
			house:Destroy()
		end
		house, houseKey = HomeBuilder.shell(HOUSE, h, home, folder), key
	end
	houseSize = math.max(h.w, h.d) + home.floors * 6
end

-- Las motos que duermen en este garaje, cada una en su plaza
function SceneController.setGarage(garageId: string)
	local profile = ClientState.profile
	local list = Economy.garages(profile)[garageId] or {}
	local parts = { garageId }
	for _, id in list do
		local l = Economy.loadout(profile, id)
		table.insert(parts, id)
		for _, slot in BikeCatalog.SLOTS do
			table.insert(parts, l[slot.id] or "")
		end
	end
	local key = table.concat(parts, "/")
	if key == baysKey then
		return
	end
	baysKey = key
	for _, m in bays do
		m:Destroy()
	end
	table.clear(bays)
	for i, id in list do
		if i <= Estate.CAPACITY then
			table.insert(bays, bikeAt(id, Economy.loadout(profile, id), GARAGE * CFrame.new((3 - i) * 10.5, 0.75, 24) * CFrame.Angles(0, math.rad(-35), 0), folder))
		end
	end
end

-- ¿Se está viendo un decorado cerrado?
function SceneController.indoor(): boolean
	local s = ClientState.screen
	return s == "garage" or s == "creator" or (s == "shop" and look ~= "house")
end

function SceneController.focus(what: string)
	look = what
	if what == "bays" and showBike then
		showBike:Destroy() -- la plataforma vacía no tapa las plazas
		showBike = nil
	end
end

local function menuSpot(): CFrame
	return CityPlan.get().pizzeria * CFrame.new(16, 0, -64)
end

local function clearMenu()
	for _, m in { menuSet or false, menuBike or false, menuRider or false } :: { any } do
		if m then
			m:Destroy()
		end
	end
	menuSet, menuBike, menuRider = nil, nil, nil
end

-- Portada: la moto de lado, el personaje apoyado en ella y un aro de neón con chispas
function SceneController.refreshMenu()
	local profile = ClientState.profile
	clearMenu()
	if not profile then
		return
	end
	local spot = menuSpot() * CFrame.new(-1.5, 0, 0)
	local k, set = Kit.model("MenuSet", spot, folder)
	k:cyl(0, 0.02, 0, 7.4, 0.08, rgb(34, 32, 40), M.SmoothPlastic, { CanCollide = false, CastShadow = false, Reflectance = 0.25 })
	for i, r in { 7.7, 6.9 } do
		-- Aros: tramos cortos, para que se vea el suelo por dentro
		for n = 0, 31 do
			local a = n / 32 * 2 * math.pi
			local p = k:deco(0, 0, 0, 2 * math.pi * r / 32 * (if i == 1 then 1.02 else 0.5), 0.1, 0.16, if i == 1 then rgb(255, 90, 40) else rgb(255, 200, 70), M.Neon)
			p.CFrame = spot * CFrame.Angles(0, a, 0) * CFrame.new(0, 0.12, r)
		end
	end
	local glow = k:deco(0, 0.1, -3, 0.2, 0.2, 0.2, rgb(255, 150, 60), M.Neon)
	k:light(glow, 24, 2.2, rgb(255, 150, 80))
	local sparks = Instance.new("ParticleEmitter")
	sparks.Color = ColorSequence.new(rgb(255, 210, 90), rgb(255, 70, 30))
	sparks.LightEmission = 1
	sparks.Size = NumberSequence.new({ NumberSequenceKeypoint.new(0, 0.22), NumberSequenceKeypoint.new(1, 0) })
	sparks.Lifetime = NumberRange.new(1.6, 3.2)
	sparks.Rate = 26
	sparks.Speed = NumberRange.new(2, 6)
	sparks.SpreadAngle = Vector2.new(60, 60)
	sparks.EmissionDirection = Enum.NormalId.Top
	sparks.Parent = k:deco(0, 0.1, 0, 12, 0.1, 12, rgb(255, 150, 60), M.Neon)
	;(sparks.Parent :: BasePart).Transparency = 1
	menuSet = set
	local bikeId = profile.selectedBike
	menuBike = bikeAt(bikeId, Economy.loadout(profile, bikeId), spot * CFrame.new(0, 0, 1) * CFrame.Angles(0, math.rad(78), 0), folder)
	menuRider = person(profile.character or CharacterCatalog.starter(), spot * CFrame.new(1, 0, -0.9) * CFrame.Angles(0, math.rad(-6), 0), "lean")
end

local blend, began = 0, 0
function SceneController.apply(screen: string)
	if screen == "menu" or screen == "loading" then
		SceneController.refreshMenu()
		began = os.clock()
		CameraController.setScene(function(t: number)
			local spot = menuSpot()
			-- Vaivén lento: piloto y moto a la derecha y la pizzería iluminada detrás
			local a = math.sin(t * 0.11) * 0.16
			local eye = spot * CFrame.Angles(0, a, 0) * Vector3.new(3.4, 3.7 + math.sin(t * 0.17) * 0.35, -14.5)
			local view = CFrame.lookAt(eye, spot * Vector3.new(3.5, 3.9, 0))
			-- Entrada: la cámara baja desde el cartel hasta el piloto
			local e = math.clamp((os.clock() - began) / 2.6, 0, 1)
			if e < 1 then
				local s = 1 - (1 - e) ^ 3
				view = CFrame.lookAt(spot * Vector3.new(-26, 34, -46), spot * Vector3.new(0, 16, 40)):Lerp(view, s)
			end
			return view, 58
		end)
	elseif screen == "garage" then
		clearMenu()
		if not garage then
			garage = SceneController.buildGarage()
		end
		blend = if look == "bays" then 1 else 0
		CameraController.setScene(function(t: number)
			local goal = if look == "bays" then 1 else 0
			blend += (goal - blend) * 0.07
			local s = blend * blend * (3 - 2 * blend)
			-- Dos encuadres: plataforma y plazas; el sujeto queda en la mitad izquierda
			local a = math.sin(t * 0.2) * 0.05
			local bike = GARAGE * CFrame.Angles(0, a, 0) * CFrame.lookAt(Vector3.new(-5, 7, -19), Vector3.new(-5.6, 3.6, 0))
			local all = GARAGE * CFrame.lookAt(Vector3.new(-18 + a * 30, 12, -24), Vector3.new(-19, 3, 24))
			return bike:Lerp(all, s), 58
		end)
	elseif screen == "shop" or screen == "creator" then
		clearMenu()
		if not shop then
			shop = SceneController.buildShop()
		end
		if screen == "creator" then
			look = "character"
		end
		CameraController.setScene(function(t: number)
			if look == "house" then
				-- Vuelta lenta por delante de la fachada; la casa, a la izquierda del panel
				local a = math.sin(t * 0.16) * 0.55 + 0.35
				local focus = HOUSE * Vector3.new(0, houseSize * 0.12, -8)
				local eye = focus + HOUSE:VectorToWorldSpace(CFrame.Angles(0, a, 0) * Vector3.new(0, houseSize * 0.8, -houseSize * 1.75 - 14))
				return CFrame.lookAt(eye, focus) * CFrame.new(houseSize * 0.52, -houseSize * 0.12, 0), 50
			end
			local a = math.sin(t * 0.2) * 0.08
			return SHOP * CFrame.Angles(0, a, 0) * CFrame.lookAt(Vector3.new(-3, 5, -11.5), Vector3.new(-3.2, 2.9, 0)), 52
		end)
	else
		clearMenu()
		for _, m in { showBike or false, showRider or false, house or false } :: { any } do
			if m then
				m:Destroy()
			end
		end
		showBike, showRider, house = nil, nil, nil
		for _, m in bays do
			m:Destroy()
		end
		table.clear(bays)
		baysKey = ""
		CameraController.setScene(nil)
	end
end

function SceneController.start()
	folder = Instance.new("Folder")
	folder.Name = "ClientScenes"
	folder.Parent = workspace
	ClientState.screenChanged:connect(SceneController.apply)
	RunService.PreRender:Connect(function(dt)
		if showBike and ClientState.screen == "garage" then
			spin += dt * 0.35
			showBike:PivotTo(GARAGE * PLATFORM * CFrame.Angles(0, spin, 0) * CFrame.new(0, 2.1, 0))
		end
	end)
	SceneController.apply(ClientState.screen)
end

return SceneController
