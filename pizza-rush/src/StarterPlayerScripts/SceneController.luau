--!strict
-- Escenas 3D locales: la portada delante de la pizzería y el garaje privado.
-- Solo existen en este cliente; mostrar una moto o una prenda aquí no cambia nada en el servidor.
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local RunService = game:GetService("RunService")
local Modules = ReplicatedStorage:WaitForChild("Modules")
local BikeCatalog = require(Modules.Bike.BikeCatalog)
local BikeFactory = require(Modules.Bike.BikeFactory)
local CharacterCatalog = require(Modules.Character.CharacterCatalog)
local CharacterFactory = require(Modules.Character.CharacterFactory)
local CityPlan = require(Modules.World.CityPlan)
local Kit = require(Modules.Util.Kit)
local CameraController = require(script.Parent.CameraController)
local ClientState = require(script.Parent.ClientState)

local SceneController = {}
local M = Enum.Material
local rgb = Color3.fromRGB

local GARAGE = CFrame.new(0, 900, -5200) -- lejos de la ciudad: ni se ve ni se cruza
local PLATFORM = CFrame.new(0, 1.2, 0)
local WARDROBE = CFrame.new(-25, 0.5, 4) * CFrame.Angles(0, math.rad(-35), 0)

local folder: Folder
local garage: Model? = nil
local menuBike: Model?, menuRider: Model?, showBike: Model?, showRider: Model? = nil, nil, nil, nil
local spin = 0.7
local look = "bike"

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
	for _, p in { { -9, -7 }, { 9, -7 }, { 0, 9 }, { -25, -3 }, { 24, 0 } } do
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
		k:box(20 + sx, 0, 13, 1.4, 13, 1.8, rgb(220, 160, 30), M.Metal)
	end
	k:deco(20, 5, 13, 9, 0.6, 7, rgb(80, 84, 92), M.DiamondPlate)
	bikeAt("trail_king", BikeCatalog.defaultLoadout("trail_king"), GARAGE * CFrame.new(20, 5.6, 13) * CFrame.Angles(0, math.rad(80), 0), model)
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
	-- Vestuario: espejo, tarima y estanterías con cascos
	k:cyl(-25, 0, 4, 4.6, 0.5, rgb(60, 50, 48), M.Wood)
	k:deco(-25, 1, 13, 12, 13, 0.4, rgb(190, 206, 216), M.Glass).Reflectance = 0.4
	k:deco(-25, 0.4, 13.2, 13, 14.4, 0.3, rgb(214, 178, 104), M.Metal)
	for row = 0, 2 do
		k:deco(-40, 4 + row * 4, 2, 3, 0.4, 20, rgb(110, 76, 48), M.WoodPlanks)
		for i = 0, 5 do
			k:ball(-39.6, 5.3 + row * 4, -6 + i * 3.2, 0.95, Color3.fromHSV((row * 6 + i) / 18, 0.7, 0.9), M.SmoothPlastic, Kit.DECO)
		end
	end
	-- Mostrador de la tienda y catálogo de motos al fondo
	k:box(-33, 0, -22, 12, 4, 4, rgb(206, 40, 34), M.SmoothPlastic)
	k:sign(-33, 9, -29.8, 14, 3.4, "TIENDA", { yaw = 180, back = rgb(24, 22, 28), color = rgb(255, 200, 80), glow = true })
	for i, b in BikeCatalog.BIKES do
		local x = (i - 4) * 9.4
		k:cyl(x, 0, 24, 3.4, 0.7, rgb(36, 37, 44), M.Metal)
		k:cyl(x, 0.1, 24, 3.6, 0.25, rgb(80, 200, 255), M.Neon, Kit.DECO)
		bikeAt(b.id, BikeCatalog.defaultLoadout(b.id), GARAGE * CFrame.new(x, 0.75, 24) * CFrame.Angles(0, math.rad(-35), 0), model)
	end
	-- Mecánico trabajando
	person({ gender = "chico", skin = "s4", hair = "buzz", hairColor = "black", topColor = rgb(52, 84, 132), trimColor = rgb(250, 180, 50), pattern = "buttons", pantsColor = rgb(52, 84, 132), shoeColor = rgb(36, 32, 32), beard = true, helmet = "cap" }, GARAGE * CFrame.new(16, 0, 7) * CFrame.Angles(0, math.rad(-146), 0), "mechanic").Name = "Mechanic"
	return model
end

function SceneController.setBike(bikeId: string, loadout: any)
	if showBike then
		showBike:Destroy()
	end
	showBike = bikeAt(bikeId, loadout, GARAGE * PLATFORM * CFrame.Angles(0, spin, 0), folder)
end

function SceneController.setCharacter(appearance: any)
	if showRider then
		showRider:Destroy()
	end
	showRider = person(appearance, GARAGE * WARDROBE, "idle")
end

-- "bike" o "character"
function SceneController.focus(what: string)
	look = what
end

local function menuSpot(): CFrame
	return CityPlan.get().pizzeria * CFrame.new(16, 0, -64)
end

function SceneController.refreshMenu()
	local profile = ClientState.profile
	if menuBike then
		menuBike:Destroy()
	end
	if menuRider then
		menuRider:Destroy()
	end
	menuBike, menuRider = nil, nil
	if not profile then
		return
	end
	local spot = menuSpot()
	local bikeId = profile.selectedBike
	menuBike = bikeAt(bikeId, profile.bikes[bikeId] or BikeCatalog.defaultLoadout(bikeId), spot * CFrame.new(-3.2, 0, 0.6) * CFrame.Angles(0, math.rad(62), 0), folder)
	menuRider = person(profile.character or CharacterCatalog.starter("chico"), spot * CFrame.new(1.5, 0, -1) * CFrame.Angles(0, math.rad(-8), 0), "lean")
end

local function clearMenu()
	if menuBike then
		menuBike:Destroy()
		menuBike = nil
	end
	if menuRider then
		menuRider:Destroy()
		menuRider = nil
	end
end

local blend = 0
function SceneController.apply(screen: string)
	if screen == "menu" or screen == "loading" then
		SceneController.refreshMenu()
		CameraController.setScene(function(t: number)
			local spot = menuSpot()
			-- Vaivén lento: piloto y moto a la derecha y la pizzería iluminada detrás
			local a = math.sin(t * 0.11) * 0.16
			local eye = spot * CFrame.Angles(0, a, 0) * Vector3.new(4.5, 4.2 + math.sin(t * 0.17) * 0.4, -19)
			return CFrame.lookAt(eye, spot * Vector3.new(4.6, 4.9, 0)), 58
		end)
	elseif screen == "garage" or screen == "creator" then
		clearMenu()
		if not garage then
			garage = SceneController.buildGarage()
		end
		if screen == "creator" then
			look = "character"
		end
		blend = if look == "bike" then 0 else 1
		CameraController.setScene(function(t: number)
			local goal = if look == "bike" then 0 else 1
			blend += (goal - blend) * 0.07
			local s = blend * blend * (3 - 2 * blend)
			-- Dos encuadres: plataforma y vestuario; el sujeto queda en el tercio izquierdo
			local a = math.sin(t * 0.2) * 0.05
			local bike = GARAGE * CFrame.Angles(0, a, 0) * CFrame.lookAt(Vector3.new(-5, 7, -19), Vector3.new(-5.6, 3.6, 0))
			local who = GARAGE * WARDROBE * CFrame.Angles(0, a, 0) * CFrame.lookAt(Vector3.new(-2.9, 4.6, -10.5), Vector3.new(-3.1, 3.3, 0))
			return bike:Lerp(who, s), 58 - s * 8
		end)
	else
		clearMenu()
		if showBike then
			showBike:Destroy()
			showBike = nil
		end
		if showRider then
			showRider:Destroy()
			showRider = nil
		end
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
