-- THE CURRO CATS - CurroExtra (LocalScript en StarterPlayerScripts)
-- Menu por categorias, interfaz del Modo Historia, mascotas (con boton COGER),
-- huevos, garajes, robo de coches y presentacion de gatos nuevos.
-- Todo es visual: el servidor valida cada accion (Action) y nunca se confia en el cliente.

if shared.CurroExtraRunning then
	return
end
shared.CurroExtraRunning = true

local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local RunService = game:GetService("RunService")
local TweenService = game:GetService("TweenService")
local UserInputService = game:GetService("UserInputService")
local HttpService = game:GetService("HttpService")

local player = Players.LocalPlayer
local camera = workspace.CurrentCamera

local Config = require(ReplicatedStorage:WaitForChild("CurroConfig"))
local CatBuilder = require(ReplicatedStorage:WaitForChild("CatBuilder"))
local CarBuilder = require(ReplicatedStorage:WaitForChild("CarBuilder"))
local AnimalBuilder = require(ReplicatedStorage:WaitForChild("AnimalBuilder"))
local StoryConfig = require(ReplicatedStorage:WaitForChild("StoryConfig"))
local remotes = ReplicatedStorage:WaitForChild("CurroRemotes")
local Action = remotes:WaitForChild("Action")
local Notify = remotes:WaitForChild("Notify")

local C = Color3.fromRGB
local FONT = Enum.Font.FredokaOne

----------------------------------------------------------------------
-- Utilidades de interfaz
----------------------------------------------------------------------
local function new(class, props, parent)
	local o = Instance.new(class)
	for k, v in pairs(props or {}) do
		o[k] = v
	end
	if parent then
		o.Parent = parent
	end
	return o
end
local function corner(o, r)
	new("UICorner", { CornerRadius = UDim.new(0, r or 12) }, o)
end
local function stroke(o, color, t)
	new("UIStroke", { Color = color or C(255, 255, 255), Thickness = t or 2, ApplyStrokeMode = Enum.ApplyStrokeMode.Border }, o)
end
local function label(parent, props)
	local l = new("TextLabel", {
		BackgroundTransparency = 1,
		Font = FONT,
		TextScaled = true,
		TextColor3 = C(255, 255, 255),
		Text = "",
	}, parent)
	for k, v in pairs(props or {}) do
		l[k] = v
	end
	return l
end
local function button(parent, text, props, onClick)
	local b = new("TextButton", {
		Font = FONT,
		TextScaled = true,
		Text = text,
		TextColor3 = C(255, 255, 255),
		BackgroundColor3 = C(60, 170, 90),
		AutoButtonColor = true,
	}, parent)
	for k, v in pairs(props or {}) do
		b[k] = v
	end
	corner(b, 12)
	if onClick then
		b.Activated:Connect(onClick)
	end
	return b
end
local function clear(o)
	for _, c in ipairs(o:GetChildren()) do
		if not c:IsA("UIListLayout") and not c:IsA("UIGridLayout") and not c:IsA("UIPadding") then
			c:Destroy()
		end
	end
end
local function decode(attr)
	local s = player:GetAttribute(attr)
	if type(s) ~= "string" or s == "" then
		return nil
	end
	local ok, v = pcall(function()
		return HttpService:JSONDecode(s)
	end)
	return ok and v or nil
end
local function csv(attr)
	local out = {}
	local s = player:GetAttribute(attr)
	if type(s) == "string" then
		for _, x in ipairs(string.split(s, ",")) do
			if x ~= "" then
				table.insert(out, x)
			end
		end
	end
	return out
end
local function has(list, v)
	for _, x in ipairs(list) do
		if x == v then
			return true
		end
	end
	return false
end
local function isOnline()
	return player:GetAttribute("Mode") == "Online"
end
local function rarityOf(id)
	return Config.Rarity and Config.Rarity[id] or { name = id or "", color = C(200, 200, 200) }
end

local gui = player:WaitForChild("PlayerGui"):WaitForChild("CurroHUD")
local side = gui:WaitForChild("SideButtons")
local openBus = gui:WaitForChild("CurroOpen")
local waypointBus = gui:WaitForChild("CurroWaypoint")

local function closePanels()
	for _, p in ipairs(gui:GetChildren()) do
		if p:GetAttribute("CurroPanel") then
			p.Visible = false
		end
	end
end

local panels = {}
local function makePanel(name, titleText)
	local f = new("Frame", {
		Name = name,
		Size = UDim2.fromOffset(720, 460),
		Position = UDim2.fromScale(0.5, 0.5),
		AnchorPoint = Vector2.new(0.5, 0.5),
		BackgroundColor3 = C(25, 28, 45),
		Visible = false,
		ZIndex = 2,
	}, gui)
	f:SetAttribute("CurroPanel", true)
	corner(f, 20)
	stroke(f, C(255, 200, 80), 3)
	local t = label(f, { Text = titleText, Size = UDim2.new(1, -120, 0, 44), Position = UDim2.fromOffset(20, 10), TextXAlignment = Enum.TextXAlignment.Left, TextColor3 = C(255, 220, 90) })
	button(f, "X", { Size = UDim2.fromOffset(48, 48), Position = UDim2.new(1, -60, 0, 10), BackgroundColor3 = C(220, 60, 60) }, function()
		f.Visible = false
	end)
	local body = new("ScrollingFrame", {
		Size = UDim2.new(1, -30, 1, -76),
		Position = UDim2.fromOffset(15, 64),
		BackgroundTransparency = 1,
		BorderSizePixel = 0,
		ScrollBarThickness = 8,
		AutomaticCanvasSize = Enum.AutomaticSize.Y,
		CanvasSize = UDim2.new(),
	}, f)
	panels[name] = { frame = f, body = body, title = t }
	return f, body
end
local function show(name)
	closePanels()
	panels[name].frame.Visible = true
end

-- Rotulo grande temporal (avisos importantes)
local bannerGui = new("ScreenGui", { Name = "CurroAvisos", ResetOnSpawn = false, IgnoreGuiInset = true, DisplayOrder = 6 }, player.PlayerGui)
local function bigBanner(title, sub, color, secs)
	local f = new("Frame", { Size = UDim2.fromOffset(640, 130), Position = UDim2.fromScale(0.5, 0.3), AnchorPoint = Vector2.new(0.5, 0.5), BackgroundTransparency = 1 }, bannerGui)
	local t = label(f, { Text = title, Size = UDim2.new(1, 0, 0, 80), TextColor3 = color or C(255, 220, 90), TextStrokeTransparency = 0, TextStrokeColor3 = C(40, 20, 10) })
	local s = label(f, { Text = sub or "", Size = UDim2.new(1, 0, 0, 40), Position = UDim2.fromOffset(0, 84), TextStrokeTransparency = 0.2 })
	local sc = new("UIScale", { Scale = 0.4 }, f)
	TweenService:Create(sc, TweenInfo.new(0.35, Enum.EasingStyle.Back), { Scale = 1 }):Play()
	task.delay(secs or 2.2, function()
		TweenService:Create(t, TweenInfo.new(0.4), { TextTransparency = 1, TextStrokeTransparency = 1 }):Play()
		TweenService:Create(s, TweenInfo.new(0.4), { TextTransparency = 1, TextStrokeTransparency = 1 }):Play()
		task.wait(0.45)
		f:Destroy()
	end)
end

----------------------------------------------------------------------
-- MENU POR CATEGORIAS (arriba a la izquierda)
----------------------------------------------------------------------
local CATS = {
	{ id = "MIGATO", icon = "🐱", text = "MI GATO", color = C(255, 120, 60) },
	{ id = "CASA", icon = "🏠", text = "CASA", color = C(255, 90, 140) },
	{ id = "VEHICULOS", icon = "🚗", text = "VEHICULOS", color = C(60, 120, 220) },
	{ id = "CIUDAD", icon = "🗺️", text = "CIUDAD", color = C(40, 170, 170) },
	{ id = "TIENDA", icon = "🛍️", text = "TIENDA", color = C(255, 170, 40) },
	{ id = "MODO", icon = "🎬", text = "MODO", color = C(150, 90, 220) },
	{ id = "AJUSTES", icon = "⚙️", text = "AJUSTES", color = C(90, 90, 120) },
	{ id = "MAS", icon = "➕", text = "MAS", color = C(70, 170, 100) },
}
local catBar = new("Frame", { Name = "Categorias", Size = UDim2.fromOffset(#CATS * 78, 72), Position = UDim2.fromOffset(320, 10), BackgroundTransparency = 1 }, gui)
new("UIListLayout", { FillDirection = Enum.FillDirection.Horizontal, Padding = UDim.new(0, 6), SortOrder = Enum.SortOrder.LayoutOrder }, catBar)
local drops = {}
local catButtons = {}
local function closeDrops()
	for id, d in pairs(drops) do
		d.Visible = false
		catButtons[id].BackgroundTransparency = 0
	end
end
for i, cat in ipairs(CATS) do
	local b = button(catBar, "", { Size = UDim2.fromOffset(72, 72), LayoutOrder = i, BackgroundColor3 = cat.color })
	stroke(b, C(255, 255, 255), 2)
	label(b, { Text = cat.icon, Size = UDim2.new(1, 0, 0, 38), Position = UDim2.fromOffset(0, 4) })
	label(b, { Text = cat.text, Size = UDim2.new(1, -6, 0, 18), Position = UDim2.new(0, 3, 1, -22) })
	catButtons[cat.id] = b
	local d = new("Frame", { Name = "Menu_" .. cat.id, Size = UDim2.fromOffset(6 * 82, 170), Position = UDim2.fromOffset(320, 90), BackgroundColor3 = C(20, 22, 35), BackgroundTransparency = 0.2, Visible = false, AutomaticSize = Enum.AutomaticSize.Y }, gui)
	corner(d, 14)
	stroke(d, cat.color, 3)
	new("UIPadding", { PaddingTop = UDim.new(0, 8), PaddingLeft = UDim.new(0, 8), PaddingRight = UDim.new(0, 8), PaddingBottom = UDim.new(0, 8) }, d)
	new("UIGridLayout", { CellSize = UDim2.fromOffset(76, 74), CellPadding = UDim2.fromOffset(6, 6), SortOrder = Enum.SortOrder.LayoutOrder }, d)
	drops[cat.id] = d
	b.Activated:Connect(function()
		local was = d.Visible
		closeDrops()
		if not was then
			d.Visible = true
			b.BackgroundTransparency = 0.35
		end
	end)
end

-- Mueve los botones laterales antiguos a su categoria
local function adopt(btn)
	if not btn:IsA("GuiButton") then
		return
	end
	local menu = btn:GetAttribute("Menu")
	if not menu or not drops[menu] then
		menu = "MAS"
	end
	btn.Parent = drops[menu]
	btn.Activated:Connect(closeDrops)
end
for _, c in ipairs(side:GetChildren()) do
	adopt(c)
end
side.ChildAdded:Connect(function(c)
	task.defer(adopt, c)
end)
side.Visible = false
local function refreshMas()
	local n = 0
	for _, c in ipairs(drops.MAS:GetChildren()) do
		if c:IsA("GuiButton") then
			n += 1
		end
	end
	catButtons.MAS.Visible = n > 0
end
refreshMas()
drops.MAS.ChildAdded:Connect(function()
	task.defer(refreshMas)
end)

local extraOrder = 100
local function menuButton(menu, icon, caption, color, onClick)
	extraOrder += 1
	local b = button(drops[menu], "", { Size = UDim2.fromOffset(76, 74), BackgroundColor3 = color, LayoutOrder = extraOrder }, function()
		closeDrops()
		onClick()
	end)
	stroke(b, C(255, 255, 255), 2)
	label(b, { Text = icon, Size = UDim2.new(1, 0, 0, 40), Position = UDim2.fromOffset(0, 2) })
	local cap = label(b, { Text = caption, Size = UDim2.new(1, -4, 0, 20), Position = UDim2.new(0, 2, 1, -24) })
	return b, cap
end

----------------------------------------------------------------------
-- GPS (CIUDAD)
----------------------------------------------------------------------
local PLACES = {
	{ "Plaza Curro", Vector3.new(-120, 0, -120) }, { "Casa Curro", Vector3.new(95, 0, -64) },
	{ "Banco", Vector3.new(-120, 0, -192) }, { "Hospital", Vector3.new(-360, 0, -60) },
	{ "Supermercado", Vector3.new(-120, 0, 70) }, { "Boutique", Vector3.new(-410, 0, 70) },
	{ "Taller de coches", Vector3.new(-120, 0, 300) }, { "Concesionario", Vector3.new(-360, 0, 300) },
	{ "Parque", Vector3.new(120, 0, 120) }, { "Zoo", Vector3.new(120, 0, 360) },
	{ "Feria", Vector3.new(360, 0, 360) }, { "Playa", Vector3.new(-250, 0, 570) },
	{ "Torre Bigote", Vector3.new(-650, 0, -420) }, { "Gran Banco", Vector3.new(-580, 0, -290) },
	{ "Calle de restaurantes", Vector3.new(-640, 0, -60) }, { "Peluqueria", Vector3.new(-650, 0, 70) },
	{ "Taller de motos", Vector3.new(-545, 0, 70) }, { "Concesionario de motos", Vector3.new(-600, 0, 190) },
	{ "Garajes en venta", Vector3.new(-600, 0, 290) }, { "Comisaria", Vector3.new(-820, 0, -300) },
	{ "Desguace (coches robados)", Vector3.new(-880, 0, -420) }, { "Carrusel", Vector3.new(-900, 0, 80) },
	{ "Almacen del puerto", Vector3.new(-860, 0, 380) }, { "Puerto", Vector3.new(-1000, 0, 600) },
}
for _, t in ipairs(Config.Territories or {}) do
	local pos = ({ t1 = Vector3.new(-860, 0, -140), t2 = Vector3.new(-820, 0, 60), t3 = Vector3.new(-860, 0, 190), t4 = Vector3.new(-760, 0, 560) })[t.id]
	if pos then
		table.insert(PLACES, { "Territorio: " .. t.name, pos })
	end
end
local gpsPanel, gpsBody = makePanel("GPS", "GPS - ¿A DONDE VAMOS?")
new("UIGridLayout", { CellSize = UDim2.fromOffset(220, 48), CellPadding = UDim2.fromOffset(8, 8) }, gpsBody)
for _, pl in ipairs(PLACES) do
	button(gpsBody, pl[1], { BackgroundColor3 = C(40, 120, 170) }, function()
		waypointBus:Fire(pl[2], pl[1])
		gpsPanel.Visible = false
	end)
end
button(gpsBody, "Quitar destino", { BackgroundColor3 = C(170, 60, 60) }, function()
	waypointBus:Fire(nil)
	gpsPanel.Visible = false
end)
menuButton("CIUDAD", "📍", "GPS", C(40, 120, 170), function()
	show("GPS")
end)

----------------------------------------------------------------------
-- VEHICULOS
----------------------------------------------------------------------
menuButton("VEHICULOS", "📲", "Llamar", C(60, 120, 220), function()
	Action:FireServer("CallCar")
end)
local garPanel, garBody = makePanel("MisVehiculos", "MIS VEHICULOS")
new("UIGridLayout", { CellSize = UDim2.fromOffset(160, 190), CellPadding = UDim2.fromOffset(10, 10) }, garBody)
local function vehicleCard(parent, carId, btnText, onClick)
	local spec = Config.Cars[carId]
	if not spec then
		return
	end
	local card = new("Frame", { BackgroundColor3 = C(40, 44, 66) }, parent)
	corner(card, 12)
	local holder = new("Frame", { Size = UDim2.new(1, -10, 0, 100), Position = UDim2.fromOffset(5, 5), BackgroundColor3 = C(235, 245, 255) }, card)
	corner(holder, 10)
	pcall(function()
		local vf = new("ViewportFrame", { Size = UDim2.fromScale(1, 1), BackgroundTransparency = 1, Ambient = C(200, 200, 210), LightColor = C(255, 250, 240), LightDirection = Vector3.new(-0.4, -1, 0.6) }, holder)
		local m = CarBuilder.build(spec, CFrame.new(), { drivable = false })
		m.Parent = vf
		local cam = new("Camera", { FieldOfView = 40 }, vf)
		vf.CurrentCamera = cam
		local _, size = m:GetBoundingBox()
		local dist = math.max(size.X, size.Z) * 1.5 + 4
		cam.CFrame = CFrame.lookAt(Vector3.new(dist * 0.7, dist * 0.45, dist * 0.7), Vector3.new(0, 1.5, 0))
	end)
	label(card, { Text = spec.name or carId, Size = UDim2.new(1, -10, 0, 26), Position = UDim2.fromOffset(5, 108) })
	button(card, btnText, { Size = UDim2.new(1, -16, 0, 40), Position = UDim2.new(0, 8, 1, -46), BackgroundColor3 = C(60, 170, 90) }, onClick)
end
menuButton("VEHICULOS", "🔑", "Mis coches", C(80, 100, 200), function()
	clear(garBody)
	local active = player:GetAttribute("ActiveCar")
	for _, id in ipairs(csv("Cars")) do
		vehicleCard(garBody, id, id == active and "ACTIVO" or "ELEGIR", function()
			Action:FireServer("SetActiveCar", id)
			garPanel.Visible = false
		end)
	end
	show("MisVehiculos")
end)
menuButton("VEHICULOS", "🏍️", "Motos", C(220, 80, 60), function()
	waypointBus:Fire(Vector3.new(-600, 0, 190), "Concesionario de motos")
end)
menuButton("VEHICULOS", "🅿️", "Garajes", C(110, 110, 130), function()
	waypointBus:Fire(Vector3.new(-600, 0, 290), "Garajes en venta")
end)
menuButton("VEHICULOS", "♻️", "Desguace", C(140, 100, 60), function()
	waypointBus:Fire(Vector3.new(-880, 0, -420), "Desguace")
end)

-- Panel del garaje propio (lo abre el servidor al entrar en tu garaje)
local function openGarage(gid)
	clear(garBody)
	panels.MisVehiculos.title.Text = "TU GARAJE: ELIGE UN VEHICULO"
	for _, id in ipairs(csv("Cars")) do
		vehicleCard(garBody, id, "SACAR", function()
			Action:FireServer("GarageSpawn", gid, id)
			garPanel.Visible = false
		end)
	end
	show("MisVehiculos")
	garPanel:GetPropertyChangedSignal("Visible"):Once(function()
		panels.MisVehiculos.title.Text = "MIS VEHICULOS"
	end)
end

----------------------------------------------------------------------
-- TIENDA
----------------------------------------------------------------------
menuButton("TIENDA", "🐱", "Gatos", C(255, 120, 60), function()
	openBus:Fire("Gatos")
end)
menuButton("TIENDA", "🥚", "Huevos", C(255, 200, 60), function()
	openBus:Fire("Huevos")
end)
menuButton("TIENDA", "🚗", "Coches", C(60, 120, 220), function()
	openBus:Fire("Shop:coches")
end)
menuButton("TIENDA", "🏍️", "Motos", C(220, 80, 60), function()
	openBus:Fire("Shop:motos")
end)
menuButton("TIENDA", "💇", "Peluqueria", C(255, 110, 180), function()
	openBus:Fire("Shop:peluqueria")
end)

----------------------------------------------------------------------
-- AJUSTES
----------------------------------------------------------------------
local _, passiveCap = menuButton("AJUSTES", "🕊️", "Pasivo", C(90, 160, 200), function()
	Action:FireServer("Passive", not player:GetAttribute("Passive"))
end)
local function refreshPassive()
	passiveCap.Text = player:GetAttribute("Passive") and "Pasivo ON" or "Pasivo OFF"
end
refreshPassive()
player:GetAttributeChangedSignal("Passive"):Connect(refreshPassive)
menuButton("AJUSTES", "🏠", "A la plaza", C(200, 80, 80), function()
	Action:FireServer("Respawn")
end)

----------------------------------------------------------------------
-- MODO: historia / online
----------------------------------------------------------------------
local storyPanel, storyBody = makePanel("Historia", "MODO HISTORIA: " .. StoryConfig.Title)
new("UIListLayout", { Padding = UDim.new(0, 8), SortOrder = Enum.SortOrder.LayoutOrder }, storyBody)
local function buildStory()
	clear(storyBody)
	local step = player:GetAttribute("StoryStep") or 1
	local stars = decode("StoryStars") or {}
	local online = isOnline()
	if online then
		local r = new("Frame", { LayoutOrder = 0, Size = UDim2.new(1, -12, 0, 54), BackgroundColor3 = C(120, 60, 60) }, storyBody)
		corner(r, 10)
		label(r, { Text = "Estas en MODO ONLINE. Cambia a historia para jugar:", Size = UDim2.new(1, -230, 1, -12), Position = UDim2.fromOffset(12, 6), TextXAlignment = Enum.TextXAlignment.Left })
		button(r, "IR A HISTORIA", { Size = UDim2.fromOffset(200, 42), Position = UDim2.new(1, -210, 0, 6), BackgroundColor3 = C(150, 90, 220) }, function()
			Action:FireServer("SetMode", "Historia")
			task.delay(0.6, buildStory)
		end)
	end
	if player:GetAttribute("StoryActive") then
		local r = new("Frame", { LayoutOrder = 1, Size = UDim2.new(1, -12, 0, 54), BackgroundColor3 = C(60, 50, 90) }, storyBody)
		corner(r, 10)
		label(r, { Text = "Mision en curso: " .. tostring(player:GetAttribute("StoryObjective") or ""), Size = UDim2.new(1, -230, 1, -12), Position = UDim2.fromOffset(12, 6), TextXAlignment = Enum.TextXAlignment.Left, TextWrapped = true })
		button(r, "ABANDONAR", { Size = UDim2.fromOffset(200, 42), Position = UDim2.new(1, -210, 0, 6), BackgroundColor3 = C(200, 60, 60) }, function()
			Action:FireServer("StoryAbort")
			storyPanel.Visible = false
		end)
	end
	for i, m in ipairs(StoryConfig.Missions) do
		local unlocked = i <= step
		local done = i < step
		local r = new("Frame", { LayoutOrder = 10 + i, Size = UDim2.new(1, -12, 0, 92), BackgroundColor3 = unlocked and C(40, 44, 66) or C(30, 30, 40) }, storyBody)
		corner(r, 12)
		if i == step then
			stroke(r, C(255, 200, 80), 3)
		end
		label(r, { Text = (unlocked and "" or "🔒 ") .. "MISION " .. i .. ": " .. m.title, Size = UDim2.new(1, -230, 0, 30), Position = UDim2.fromOffset(12, 6), TextXAlignment = Enum.TextXAlignment.Left, TextColor3 = unlocked and C(255, 220, 90) or C(140, 140, 150) })
		label(r, { Text = unlocked and m.desc or "Completa la mision anterior para desbloquearla.", Size = UDim2.new(1, -230, 0, 34), Position = UDim2.fromOffset(12, 38), TextXAlignment = Enum.TextXAlignment.Left, TextWrapped = true, Font = Enum.Font.GothamMedium, TextColor3 = C(220, 220, 230) })
		local st = stars[tostring(i)] or 0
		label(r, { Text = string.rep("⭐", st) .. string.rep("☆", 3 - st) .. "   +" .. m.reward .. " MC" .. (m.time and ("   ⏱ " .. m.time .. "s") or ""), Size = UDim2.new(1, -230, 0, 18), Position = UDim2.fromOffset(12, 72), TextXAlignment = Enum.TextXAlignment.Left })
		if unlocked and not online and not player:GetAttribute("StoryActive") then
			button(r, done and "REPETIR" or "JUGAR", { Size = UDim2.fromOffset(200, 56), Position = UDim2.new(1, -210, 0.5, -28), BackgroundColor3 = done and C(80, 110, 200) or C(60, 170, 90) }, function()
				Action:FireServer("StoryStart", i)
				storyPanel.Visible = false
			end)
		end
	end
end
local function openStory()
	buildStory()
	show("Historia")
end
menuButton("MODO", "🎬", "Historia", C(150, 90, 220), openStory)
local _, modeCap = menuButton("MODO", "🌐", "Online", C(40, 160, 120), function()
	Action:FireServer("SetMode", isOnline() and "Historia" or "Online")
end)
local function refreshMode()
	modeCap.Text = isOnline() and "Ir a Historia" or "Ir a Online"
	if storyPanel.Visible then
		buildStory()
	end
end
refreshMode()
player:GetAttributeChangedSignal("Mode"):Connect(refreshMode)
player:GetAttributeChangedSignal("StoryActive"):Connect(function()
	if storyPanel.Visible then
		buildStory()
	end
end)

----------------------------------------------------------------------
-- MODO HISTORIA: cinematicas, checkpoints, seguimiento y resultados
----------------------------------------------------------------------
local cine = new("ScreenGui", { Name = "Cinematica", ResetOnSpawn = false, IgnoreGuiInset = true, DisplayOrder = 4 }, player.PlayerGui)
local barTop = new("Frame", { Size = UDim2.new(1, 0, 0, 0), BackgroundColor3 = C(0, 0, 0), BorderSizePixel = 0 }, cine)
local barBot = new("Frame", { Size = UDim2.new(1, 0, 0, 0), Position = UDim2.fromScale(0, 1), AnchorPoint = Vector2.new(0, 1), BackgroundColor3 = C(0, 0, 0), BorderSizePixel = 0 }, cine)
local talkFrame = new("Frame", { Size = UDim2.fromOffset(760, 110), Position = UDim2.new(0.5, 0, 1, -16), AnchorPoint = Vector2.new(0.5, 1), BackgroundTransparency = 1, Visible = false }, cine)
local talkName = label(talkFrame, { Size = UDim2.new(1, 0, 0, 34), TextColor3 = C(255, 200, 80), TextStrokeTransparency = 0.3 })
local talkText = label(talkFrame, { Size = UDim2.new(1, 0, 0, 70), Position = UDim2.fromOffset(0, 38), TextWrapped = true, Font = Enum.Font.GothamBold, TextStrokeTransparency = 0.4 })
local SPEAKER_COLORS = {
	Milica = C(255, 170, 80), Nene = C(180, 210, 255), ["Abuelo Bigotes"] = C(220, 220, 200),
	["Inspectora Pelusa"] = C(120, 170, 255), ["La Rayas"] = C(255, 120, 200), ["Capitan Raspa"] = C(120, 230, 200),
	["Rey Rata"] = C(255, 90, 90), ["Alcaldesa Ronroneo"] = C(255, 220, 90),
}
local dialogToken = 0
local function setBars(on)
	local h = on and 70 or 0
	TweenService:Create(barTop, TweenInfo.new(0.4), { Size = UDim2.new(1, 0, 0, h) }):Play()
	TweenService:Create(barBot, TweenInfo.new(0.4), { Size = UDim2.new(1, 0, 0, h) }):Play()
end
local function restoreCamera()
	camera.CameraType = Enum.CameraType.Custom
	local hum = player.Character and player.Character:FindFirstChildOfClass("Humanoid")
	if hum then
		camera.CameraSubject = hum
	end
end
local function storyDialog(lines, focus)
	if type(lines) ~= "table" then
		return
	end
	dialogToken += 1
	local my = dialogToken
	setBars(true)
	talkFrame.Visible = true
	local hrp = player.Character and player.Character:FindFirstChild("HumanoidRootPart")
	if typeof(focus) == "Vector3" and hrp then
		camera.CameraType = Enum.CameraType.Scriptable
		local from = hrp.Position + (hrp.Position - focus).Unit * 6 + Vector3.new(0, 7, 0)
		TweenService:Create(camera, TweenInfo.new(1.2, Enum.EasingStyle.Sine), { CFrame = CFrame.lookAt(from, focus) }):Play()
	end
	task.spawn(function()
		for _, line in ipairs(lines) do
			if dialogToken ~= my then
				return
			end
			local who, text = tostring(line[1] or ""), tostring(line[2] or "")
			talkName.Text = who
			talkName.TextColor3 = SPEAKER_COLORS[who] or C(255, 200, 80)
			talkText.Text = ""
			for n = 1, #text, 2 do
				if dialogToken ~= my then
					return
				end
				talkText.Text = string.sub(text, 1, n + 1)
				task.wait(0.02)
			end
			task.wait(math.max(0.8, 3.4 - #text * 0.01))
		end
		if dialogToken == my then
			talkFrame.Visible = false
			setBars(false)
			if camera.CameraType == Enum.CameraType.Scriptable then
				restoreCamera()
			end
		end
	end)
end

-- Anillos de checkpoint (solo los ve el jugador)
local cpFolder = new("Folder", { Name = "HistoriaLocal" }, workspace)
local function ring(pos, size, color, transp)
	local p = new("Part", {
		Anchored = true, CanCollide = false, CanTouch = false, CanQuery = false, CastShadow = false,
		Shape = Enum.PartType.Cylinder, Size = Vector3.new(0.6, size, size),
		CFrame = CFrame.new(pos + Vector3.new(0, 0.4, 0)) * CFrame.Angles(0, 0, math.rad(90)),
		Color = color, Material = Enum.Material.Neon, Transparency = transp or 0.35,
	}, cpFolder)
	local beam = new("Part", {
		Anchored = true, CanCollide = false, CanTouch = false, CanQuery = false, CastShadow = false,
		Size = Vector3.new(1.2, 60, 1.2), CFrame = CFrame.new(pos + Vector3.new(0, 30, 0)),
		Color = color, Material = Enum.Material.Neon, Transparency = 0.6,
	}, cpFolder)
	return p, beam
end
local function storyCheckpoints(list, idx)
	cpFolder:ClearAllChildren()
	if type(list) ~= "table" or not idx then
		return
	end
	local cur = list[idx]
	if typeof(cur) == "Vector3" then
		local r = ring(cur, 18, C(255, 220, 60), 0.3)
		label(new("BillboardGui", { Size = UDim2.fromOffset(160, 50), StudsOffset = Vector3.new(0, 12, 0), AlwaysOnTop = true, Adornee = r }, r), {
			Text = idx .. " / " .. #list, Size = UDim2.fromScale(1, 1), TextStrokeTransparency = 0,
		})
	end
	local nxt = list[idx + 1]
	if typeof(nxt) == "Vector3" then
		ring(nxt, 12, C(255, 255, 255), 0.6)
	end
end
local trackHL
local function storyTrack(part)
	if trackHL then
		trackHL:Destroy()
		trackHL = nil
	end
	if typeof(part) == "Instance" and part:IsA("BasePart") then
		local target = part:FindFirstAncestorOfClass("Model") or part
		trackHL = new("Highlight", { FillColor = C(255, 60, 60), OutlineColor = C(255, 255, 255), FillTransparency = 0.6, DepthMode = Enum.HighlightDepthMode.AlwaysOnTop }, target)
	end
end

-- Resultado de la mision
local endFrame = new("Frame", { Size = UDim2.fromOffset(560, 330), Position = UDim2.fromScale(0.5, 0.5), AnchorPoint = Vector2.new(0.5, 0.5), BackgroundColor3 = C(25, 28, 45), Visible = false }, bannerGui)
corner(endFrame, 22)
stroke(endFrame, C(255, 200, 80), 4)
local endTitle = label(endFrame, { Size = UDim2.new(1, -30, 0, 60), Position = UDim2.fromOffset(15, 14), TextColor3 = C(255, 220, 90) })
local endSub = label(endFrame, { Size = UDim2.new(1, -30, 0, 30), Position = UDim2.fromOffset(15, 76) })
local endStars = label(endFrame, { Size = UDim2.new(1, -30, 0, 70), Position = UDim2.fromOffset(15, 110) })
local endInfo = label(endFrame, { Size = UDim2.new(1, -30, 0, 50), Position = UDim2.fromOffset(15, 184), TextWrapped = true, Font = Enum.Font.GothamBold })
local endA = button(endFrame, "CONTINUAR", { Size = UDim2.fromOffset(250, 56), Position = UDim2.new(0, 20, 1, -72), BackgroundColor3 = C(60, 170, 90) })
local endB = button(endFrame, "CERRAR", { Size = UDim2.fromOffset(250, 56), Position = UDim2.new(1, -270, 1, -72), BackgroundColor3 = C(90, 90, 120) })
local endAction
endA.Activated:Connect(function()
	endFrame.Visible = false
	if endAction then
		endAction()
	end
end)
endB.Activated:Connect(function()
	endFrame.Visible = false
end)
local function storyEnd(ok, title, stars, reward, extra)
	dialogToken += 1
	talkFrame.Visible = false
	setBars(false)
	restoreCamera()
	storyCheckpoints(nil)
	storyTrack(nil)
	local idx = player:GetAttribute("StoryMission") or 1
	endFrame.Visible = true
	if ok then
		endTitle.Text = "¡MISION SUPERADA!"
		endTitle.TextColor3 = C(255, 220, 90)
		endSub.Text = tostring(title or "")
		stars = tonumber(stars) or 1
		endStars.Text = string.rep("⭐", stars) .. string.rep("☆", 3 - stars)
		endInfo.Text = "+" .. tostring(reward or 0) .. " MILICASH" .. (extra and ("\n" .. extra) or "")
		local nextIdx = (player:GetAttribute("StoryStep") or idx + 1)
		if nextIdx <= #StoryConfig.Missions then
			endA.Text = "SIGUIENTE MISION"
			endAction = function()
				Action:FireServer("StoryStart", nextIdx)
			end
		else
			endA.Text = "¡A JUGAR ONLINE!"
			endAction = function()
				Action:FireServer("SetMode", "Online")
			end
		end
		local s = Instance.new("Sound")
		s.SoundId = "rbxasset://sounds/victory.wav"
		s.Volume = 0.7
		s.Parent = bannerGui
		s:Play()
		s.Ended:Connect(function()
			s:Destroy()
		end)
	else
		endTitle.Text = "MISION FALLIDA"
		endTitle.TextColor3 = C(255, 100, 90)
		endSub.Text = tostring(title or "")
		endStars.Text = "☆☆☆"
		endInfo.Text = tostring(extra or "")
		endA.Text = "REINTENTAR"
		endAction = function()
			Action:FireServer("StoryStart", idx)
		end
	end
end

----------------------------------------------------------------------
-- MASCOTAS: se ven en todos los jugadores (dibujadas en local)
----------------------------------------------------------------------
local petFolder = new("Folder", { Name = "MascotasLocal" }, workspace)
local petState = {} -- [player] = { model, kind, scale, pos, fxAt }
local function buildPetModel(kind, scale)
	local def = Config.Pets[kind]
	if not def then
		return nil
	end
	local m
	if def.cat and Config.Cats[def.cat] then
		m = CatBuilder.build(Config.Cats[def.cat].look, { name = "Mascota", scale = 0.55 * scale, noEffects = false })
	else
		m = AnimalBuilder.quadruped(def.animal or "Perrito", CFrame.new(), 0.9 * scale)
	end
	for _, d in ipairs(m:GetDescendants()) do
		if d:IsA("BasePart") then
			d.Anchored = true
			d.CanCollide = false
			d.CanTouch = false
			d.CanQuery = false
			d.Massless = true
		elseif d:IsA("Motor6D") or d:IsA("Weld") or d:IsA("WeldConstraint") then
			-- se mueve todo junto con PivotTo
		elseif d:IsA("Humanoid") then
			d:Destroy()
		end
	end
	local _, size = m:GetBoundingBox()
	m:SetAttribute("Half", size.Y / 2)
	local rar = rarityOf(def.rarity)
	local bb = new("BillboardGui", { Size = UDim2.fromOffset(150, 26), StudsOffset = Vector3.new(0, size.Y / 2 + 1.2, 0), AlwaysOnTop = false, MaxDistance = 60 }, m)
	bb.Adornee = m.PrimaryPart or m:FindFirstChildWhichIsA("BasePart")
	label(bb, { Name = "Name", Text = def.name, Size = UDim2.fromScale(1, 1), TextColor3 = rar.color, TextStrokeTransparency = 0.2 })
	return m
end
local rayParams = RaycastParams.new()
rayParams.FilterType = Enum.RaycastFilterType.Exclude
local function petFx(st, kind)
	local m = st.model
	if not m or not m.PrimaryPart then
		return
	end
	local bb = new("BillboardGui", { Size = UDim2.fromOffset(60, 60), StudsOffset = Vector3.new(0, 2, 0), AlwaysOnTop = true }, m)
	bb.Adornee = m.PrimaryPart
	local l = label(bb, { Text = kind == "food" and "🍗" or "❤️", Size = UDim2.fromScale(1, 1) })
	TweenService:Create(bb, TweenInfo.new(1.4), { StudsOffset = Vector3.new(0, 5, 0) }):Play()
	TweenService:Create(l, TweenInfo.new(1.4), { TextTransparency = 1 }):Play()
	task.delay(1.5, function()
		bb:Destroy()
	end)
end
local function syncPet(p)
	local st = petState[p]
	if not st then
		st = {}
		petState[p] = st
	end
	local kind = p:GetAttribute("PetKind") or ""
	local scale = p:GetAttribute("PetScale") or 1
	if kind == st.kind and scale == st.scale then
		return
	end
	if st.model then
		st.model:Destroy()
		st.model = nil
	end
	st.kind, st.scale = kind, scale
	if kind ~= "" then
		local ok, m = pcall(buildPetModel, kind, scale)
		if ok and m then
			m.Name = "Mascota_" .. p.UserId
			m.Parent = petFolder
			st.model = m
			st.pos = nil
		end
	end
end
local function watchPlayer(p)
	syncPet(p)
	p:GetAttributeChangedSignal("PetKind"):Connect(function()
		syncPet(p)
	end)
	p:GetAttributeChangedSignal("PetScale"):Connect(function()
		syncPet(p)
	end)
	p:GetAttributeChangedSignal("PetFx"):Connect(function()
		local fx = p:GetAttribute("PetFx")
		local st = petState[p]
		if type(fx) == "string" and st then
			petFx(st, string.split(fx, ":")[1])
		end
	end)
end
for _, p in ipairs(Players:GetPlayers()) do
	watchPlayer(p)
end
Players.PlayerAdded:Connect(watchPlayer)
Players.PlayerRemoving:Connect(function(p)
	local st = petState[p]
	if st and st.model then
		st.model:Destroy()
	end
	petState[p] = nil
end)

RunService.RenderStepped:Connect(function(dt)
	local t = os.clock()
	for p, st in pairs(petState) do
		local m = st.model
		local char = p.Character
		local hrp = char and char:FindFirstChild("HumanoidRootPart")
		if m and m.Parent and hrp then
			local half = m:GetAttribute("Half") or 1
			local target
			if p:GetAttribute("PetHold") then
				-- En brazos: delante del pecho del gato
				target = hrp.CFrame * CFrame.new(0, 0.6 + half * 0.3, -1.6 - half * 0.4)
				st.pos = target.Position
				m:PivotTo(target * CFrame.Angles(0, math.pi, 0))
			else
				local behind = hrp.CFrame * CFrame.new(2.6, 0, 3.2)
				local goal = behind.Position
				if not st.pos or (st.pos - goal).Magnitude > 60 then
					st.pos = goal
				end
				local delta = goal - st.pos
				local moving = delta.Magnitude > 0.6
				st.pos = st.pos + delta * math.min(1, dt * 6)
				rayParams.FilterDescendantsInstances = { petFolder, char, cpFolder }
				local hit = workspace:Raycast(st.pos + Vector3.new(0, 6, 0), Vector3.new(0, -20, 0), rayParams)
				local groundY = hit and hit.Position.Y or (hrp.Position.Y - 2.5)
				local hop = moving and math.abs(math.sin(t * 12)) * 0.6 or math.sin(t * 2) * 0.05
				local look = hrp.CFrame.LookVector
				if moving then
					look = Vector3.new(delta.X, 0, delta.Z).Unit
				end
				local pos = Vector3.new(st.pos.X, groundY + half + hop, st.pos.Z)
				local cf = CFrame.lookAt(pos, pos - look)
				m:PivotTo(cf)
			end
		end
	end
end)

-- Barra de acciones de la mascota (derecha): COGER, COMER, MIMOS
local petBar = new("Frame", { Name = "MascotaBar", Size = UDim2.fromOffset(96, 270), Position = UDim2.new(1, -10, 0.42, 0), AnchorPoint = Vector2.new(1, 0.5), BackgroundTransparency = 1, Visible = false }, gui)
new("UIListLayout", { Padding = UDim.new(0, 8), SortOrder = Enum.SortOrder.LayoutOrder, HorizontalAlignment = Enum.HorizontalAlignment.Right }, petBar)
local petName = label(petBar, { LayoutOrder = 0, Size = UDim2.fromOffset(96, 24), TextStrokeTransparency = 0.2, Text = "" })
local function petAction(icon, text, color, order, onClick)
	local b = button(petBar, "", { LayoutOrder = order, Size = UDim2.fromOffset(90, 70), BackgroundColor3 = color }, onClick)
	stroke(b, C(255, 255, 255), 2)
	label(b, { Text = icon, Size = UDim2.new(1, 0, 0, 38), Position = UDim2.fromOffset(0, 3) })
	return b, label(b, { Text = text, Size = UDim2.new(1, -4, 0, 20), Position = UDim2.new(0, 2, 1, -24) })
end
local function toggleHold()
	if (player:GetAttribute("PetKind") or "") ~= "" then
		Action:FireServer("PetHold", not player:GetAttribute("PetHold"))
	end
end
local _, holdCap = petAction("🤲", "COGER (G)", C(255, 140, 60), 1, toggleHold)
petAction("🍗", "Comer", C(90, 170, 90), 2, function()
	Action:FireServer("PetFeed")
end)
petAction("❤️", "Mimos", C(255, 90, 140), 3, function()
	Action:FireServer("PetPet")
end)
local function refreshPetBar()
	local kind = player:GetAttribute("PetKind") or ""
	petBar.Visible = kind ~= ""
	petName.Text = player:GetAttribute("PetName") or ""
	holdCap.Text = player:GetAttribute("PetHold") and "SOLTAR (G)" or "COGER (G)"
end
refreshPetBar()
for _, a in ipairs({ "PetKind", "PetName", "PetHold" }) do
	player:GetAttributeChangedSignal(a):Connect(refreshPetBar)
end
UserInputService.InputBegan:Connect(function(input, processed)
	if processed then
		return
	end
	if input.KeyCode == Enum.KeyCode.G then
		toggleHold()
	end
end)

-- Panel de mascotas (equipar / guardar)
local function petViewport(parent, kind)
	local vf = new("ViewportFrame", { Size = UDim2.fromScale(1, 1), BackgroundTransparency = 1, Ambient = C(200, 190, 185), LightColor = C(255, 250, 240), LightDirection = Vector3.new(-0.5, -1, -0.8) }, parent)
	local ok, m = pcall(buildPetModel, kind, 1)
	if ok and m then
		for _, b in ipairs(m:GetDescendants()) do
			if b:IsA("BillboardGui") then
				b:Destroy()
			end
		end
		m:PivotTo(CFrame.Angles(0, math.pi * 0.85, 0))
		m.Parent = vf
		local cf, size = m:GetBoundingBox()
		local cam = new("Camera", { FieldOfView = 40 }, vf)
		vf.CurrentCamera = cam
		local d = math.max(size.X, size.Y, size.Z) * 1.7 + 1
		cam.CFrame = CFrame.lookAt(cf.Position + Vector3.new(0, size.Y * 0.25, -d), cf.Position)
	end
	return vf
end
local petsPanel, petsBody = makePanel("Mascotas", "MIS MASCOTAS")
new("UIGridLayout", { CellSize = UDim2.fromOffset(160, 200), CellPadding = UDim2.fromOffset(10, 10) }, petsBody)
local function ageName(xp)
	local name = Config.PetAges[1].name
	for _, a in ipairs(Config.PetAges) do
		if xp >= a.xp then
			name = a.name
		end
	end
	return name
end
local function buildPets()
	clear(petsBody)
	local list = decode("Pets") or {}
	local outKind = player:GetAttribute("PetKind") or ""
	if #list == 0 then
		local f = new("Frame", { BackgroundColor3 = C(40, 44, 66) }, petsBody)
		corner(f, 12)
		label(f, { Text = "Aun no tienes mascotas.\nCompra un huevo en TIENDA > Huevos", Size = UDim2.new(1, -10, 1, -60), Position = UDim2.fromOffset(5, 5), TextWrapped = true })
		button(f, "HUEVOS", { Size = UDim2.new(1, -16, 0, 44), Position = UDim2.new(0, 8, 1, -50), BackgroundColor3 = C(255, 170, 40) }, function()
			openBus:Fire("Huevos")
		end)
		return
	end
	for _, pet in ipairs(list) do
		local def = Config.Pets[pet.kind]
		if def then
			local rar = rarityOf(def.rarity)
			local card = new("Frame", { BackgroundColor3 = C(40, 44, 66) }, petsBody)
			corner(card, 12)
			stroke(card, rar.color, 2)
			local holder = new("Frame", { Size = UDim2.new(1, -10, 0, 96), Position = UDim2.fromOffset(5, 5), BackgroundColor3 = C(235, 240, 250) }, card)
			corner(holder, 10)
			petViewport(holder, pet.kind)
			label(card, { Text = def.name, Size = UDim2.new(1, -10, 0, 22), Position = UDim2.fromOffset(5, 104) })
			label(card, { Text = rar.name .. " - " .. ageName(pet.xp or 0), Size = UDim2.new(1, -10, 0, 18), Position = UDim2.fromOffset(5, 126), TextColor3 = rar.color })
			local isOut = outKind ~= "" and player:GetAttribute("PetUid") == pet.uid
			button(card, isOut and "GUARDAR" or "SACAR", { Size = UDim2.new(1, -16, 0, 40), Position = UDim2.new(0, 8, 1, -46), BackgroundColor3 = isOut and C(200, 80, 80) or C(60, 170, 90) }, function()
				Action:FireServer("PetEquip", isOut and "" or pet.uid)
				task.delay(0.5, buildPets)
			end)
		end
	end
end
menuButton("MIGATO", "🐶", "Mascotas", C(255, 150, 90), function()
	buildPets()
	show("Mascotas")
end)
player:GetAttributeChangedSignal("Pets"):Connect(function()
	if petsPanel.Visible then
		buildPets()
	end
end)

-- Panel de huevos
local eggPanel, eggBody = makePanel("Huevos", "TIENDA DE HUEVOS - ¿QUE MASCOTA SALDRA?")
new("UIGridLayout", { CellSize = UDim2.fromOffset(215, 360), CellPadding = UDim2.fromOffset(10, 10) }, eggBody)
local function eggModel(parent, color)
	local vf = new("ViewportFrame", { Size = UDim2.fromScale(1, 1), BackgroundTransparency = 1, Ambient = C(200, 200, 200), LightColor = C(255, 250, 240) }, parent)
	local egg = new("Part", { Shape = Enum.PartType.Ball, Size = Vector3.new(3, 3, 3), Color = color, Material = Enum.Material.SmoothPlastic, Anchored = true }, vf)
	new("SpecialMesh", { MeshType = Enum.MeshType.Sphere, Scale = Vector3.new(1, 1.3, 1) }, egg)
	for i = 0, 5 do
		local a = i / 6 * math.pi * 2
		new("Part", { Shape = Enum.PartType.Ball, Size = Vector3.new(0.6, 0.6, 0.6), Color = C(255, 255, 255), Anchored = true, CFrame = CFrame.new(math.cos(a) * 1.4, math.sin(i) * 0.8, math.sin(a) * 1.4) }, vf)
	end
	local cam = new("Camera", { FieldOfView = 40 }, vf)
	vf.CurrentCamera = cam
	cam.CFrame = CFrame.lookAt(Vector3.new(0, 1, -9), Vector3.new())
	return vf, egg
end
local function buildEggs()
	clear(eggBody)
	for _, id in ipairs(Config.EggOrder) do
		local egg = Config.Eggs[id]
		local card = new("Frame", { BackgroundColor3 = C(40, 44, 66) }, eggBody)
		corner(card, 14)
		stroke(card, egg.color, 3)
		local holder = new("Frame", { Size = UDim2.new(1, -10, 0, 130), Position = UDim2.fromOffset(5, 5), BackgroundColor3 = C(250, 245, 230) }, card)
		corner(holder, 12)
		eggModel(holder, egg.color)
		label(card, { Text = egg.name, Size = UDim2.new(1, -10, 0, 28), Position = UDim2.fromOffset(5, 140), TextColor3 = egg.color })
		local y = 172
		for _, r in ipairs({ "Comun", "Raro", "Epico", "Legendario" }) do
			local pct = egg.odds[r]
			if pct then
				local rar = rarityOf(r)
				label(card, { Text = rar.name .. ": " .. pct .. "%", Size = UDim2.new(1, -20, 0, 20), Position = UDim2.fromOffset(10, y), TextColor3 = rar.color, TextXAlignment = Enum.TextXAlignment.Left })
				y += 22
			end
		end
		local online = isOnline()
		button(card, online and ("COMPRAR " .. egg.price .. " MC") or "SOLO ONLINE", { Size = UDim2.new(1, -16, 0, 48), Position = UDim2.new(0, 8, 1, -56), BackgroundColor3 = online and C(255, 140, 40) or C(90, 90, 110) }, function()
			if isOnline() then
				Action:FireServer("BuyEgg", id)
			else
				bigBanner("MODO ONLINE", "Los huevos se compran en el modo online (MODO > Online)", C(255, 160, 80))
			end
		end)
	end
end

-- Animacion de eclosion
local hatchGui = new("ScreenGui", { Name = "Eclosion", ResetOnSpawn = false, IgnoreGuiInset = true, DisplayOrder = 8, Enabled = false }, player.PlayerGui)
local hatchBg = new("Frame", { Size = UDim2.fromScale(1, 1), BackgroundColor3 = C(0, 0, 0), BackgroundTransparency = 0.35 }, hatchGui)
local hatchHolder = new("Frame", { Size = UDim2.fromOffset(360, 360), Position = UDim2.fromScale(0.5, 0.45), AnchorPoint = Vector2.new(0.5, 0.5), BackgroundTransparency = 1 }, hatchBg)
local hatchText = label(hatchBg, { Size = UDim2.fromOffset(600, 60), Position = UDim2.new(0.5, 0, 0.45, 200), AnchorPoint = Vector2.new(0.5, 0), TextStrokeTransparency = 0 })
local hatchOk = button(hatchBg, "¡GENIAL!", { Size = UDim2.fromOffset(240, 60), Position = UDim2.new(0.5, 0, 0.45, 270), AnchorPoint = Vector2.new(0.5, 0), BackgroundColor3 = C(60, 170, 90), Visible = false }, function()
	hatchGui.Enabled = false
end)
local function hatch(petKind, eggId)
	local def = Config.Pets[petKind]
	local egg = Config.Eggs[eggId] or Config.Eggs.Comun
	if not def then
		return
	end
	closePanels()
	clear(hatchHolder)
	hatchOk.Visible = false
	hatchText.Text = "¡El huevo se mueve!"
	hatchText.TextColor3 = C(255, 255, 255)
	hatchGui.Enabled = true
	local vf, eggPart = eggModel(hatchHolder, egg.color)
	task.spawn(function()
		for i = 1, 14 do
			local a = math.rad((i % 2 == 0 and 1 or -1) * (8 + i * 1.5))
			eggPart.CFrame = CFrame.Angles(0, 0, a)
			task.wait(0.09 + (14 - i) * 0.008)
		end
		local flash = new("Frame", { Size = UDim2.fromScale(1, 1), BackgroundColor3 = C(255, 255, 255) }, hatchBg)
		TweenService:Create(flash, TweenInfo.new(0.8), { BackgroundTransparency = 1 }):Play()
		task.delay(0.85, function()
			flash:Destroy()
		end)
		vf:Destroy()
		petViewport(hatchHolder, petKind)
		local rar = rarityOf(def.rarity)
		hatchText.Text = "¡" .. def.name .. "! (" .. rar.name .. ")"
		hatchText.TextColor3 = rar.color
		hatchOk.Visible = true
		local s = Instance.new("Sound")
		s.SoundId = "rbxasset://sounds/electronicpingshort.wav"
		s.Volume = 1
		s.Parent = hatchGui
		s:Play()
	end)
end

----------------------------------------------------------------------
-- Presentacion de gato nuevo (al comprarlo)
----------------------------------------------------------------------
local catGui = new("ScreenGui", { Name = "GatoNuevo", ResetOnSpawn = false, IgnoreGuiInset = true, DisplayOrder = 8, Enabled = false }, player.PlayerGui)
local catBg = new("Frame", { Size = UDim2.fromScale(1, 1), BackgroundColor3 = C(20, 10, 30), BackgroundTransparency = 0.2 }, catGui)
new("UIGradient", { Rotation = 90, Color = ColorSequence.new(C(255, 160, 90), C(80, 60, 160)) }, catBg)
local catHolder = new("Frame", { Size = UDim2.fromOffset(420, 420), Position = UDim2.fromScale(0.5, 0.42), AnchorPoint = Vector2.new(0.5, 0.5), BackgroundTransparency = 1 }, catBg)
local catTitle = label(catBg, { Size = UDim2.fromOffset(700, 60), Position = UDim2.new(0.5, 0, 0.42, 215), AnchorPoint = Vector2.new(0.5, 0), TextStrokeTransparency = 0 })
local catInfo = label(catBg, { Size = UDim2.fromOffset(700, 60), Position = UDim2.new(0.5, 0, 0.42, 275), AnchorPoint = Vector2.new(0.5, 0), TextWrapped = true, Font = Enum.Font.GothamBold, TextStrokeTransparency = 0.4 })
local catSpin
button(catBg, "¡JUGAR CON EL!", { Size = UDim2.fromOffset(260, 60), Position = UDim2.new(0.5, -270, 1, -90), BackgroundColor3 = C(60, 170, 90) }, function()
	local id = catGui:GetAttribute("CatId")
	if id then
		Action:FireServer("SwitchCat", id)
	end
	catGui.Enabled = false
end)
button(catBg, "CERRAR", { Size = UDim2.fromOffset(260, 60), Position = UDim2.new(0.5, 10, 1, -90), BackgroundColor3 = C(90, 90, 120) }, function()
	catGui.Enabled = false
end)
local function presentCat(id)
	local cat = Config.Cats[id]
	if not cat then
		return
	end
	closePanels()
	clear(catHolder)
	catGui:SetAttribute("CatId", id)
	local vf = new("ViewportFrame", { Size = UDim2.fromScale(1, 1), BackgroundTransparency = 1, Ambient = C(200, 190, 185), LightColor = C(255, 250, 240), LightDirection = Vector3.new(-0.5, -1, -0.8) }, catHolder)
	local m = CatBuilder.build(cat.look, { name = "Nuevo" })
	CatBuilder.place(m, CFrame.new())
	m.Parent = vf
	local cam = new("Camera", { FieldOfView = 38 }, vf)
	vf.CurrentCamera = cam
	cam.CFrame = CFrame.lookAt(Vector3.new(0, 3.8, -11), Vector3.new(0, 3, 0))
	local rar = rarityOf(cat.rarity)
	catTitle.Text = "¡NUEVO GATO: " .. string.upper(cat.display or id) .. "!"
	catTitle.TextColor3 = rar.color
	catInfo.Text = rar.name .. "  ·  " .. (cat.personality or "") .. "\n" .. (cat.ability or "")
	catGui.Enabled = true
	if catSpin then
		catSpin:Disconnect()
	end
	local a = 0
	catSpin = RunService.RenderStepped:Connect(function(dt)
		if not catGui.Enabled or not m.Parent then
			catSpin:Disconnect()
			catSpin = nil
			return
		end
		a += dt * 1.2
		m:PivotTo(CFrame.new(0, m:GetAttribute("HrpHeight") or 2.7, 0) * CFrame.Angles(0, a, 0))
	end)
end

----------------------------------------------------------------------
-- ROBO DE COCHES: oculta el aviso cuando no se puede robar
----------------------------------------------------------------------
local stealPrompts = {}
local function trackPrompt(o)
	if o:IsA("ProximityPrompt") and o:GetAttribute("Act") == "Steal" then
		stealPrompts[o] = true
	end
end
for _, o in ipairs(workspace:GetDescendants()) do
	trackPrompt(o)
end
workspace.DescendantAdded:Connect(function(o)
	task.defer(trackPrompt, o)
end)
workspace.DescendantRemoving:Connect(function(o)
	stealPrompts[o] = nil
end)
task.spawn(function()
	while true do
		local allowed = isOnline() and not player:GetAttribute("Passive") and not player:GetAttribute("StoryActive")
		for pr in pairs(stealPrompts) do
			if pr.Parent then
				pr.Enabled = allowed and pr:GetAttribute("Owner") ~= player.UserId
			else
				stealPrompts[pr] = nil
			end
		end
		task.wait(0.5)
	end
end)

----------------------------------------------------------------------
-- Bus de apertura y mensajes del servidor
----------------------------------------------------------------------
openBus.Event:Connect(function(name)
	if name == "Historia" then
		openStory()
	elseif name == "Tienda" then
		closeDrops()
		drops.TIENDA.Visible = true
		catButtons.TIENDA.BackgroundTransparency = 0.35
	elseif name == "Huevos" then
		buildEggs()
		show("Huevos")
	elseif name == "Mascotas" then
		buildPets()
		show("Mascotas")
	elseif name == "GPS" then
		show("GPS")
	end
end)
player:GetAttributeChangedSignal("Mode"):Connect(function()
	if eggPanel.Visible then
		buildEggs()
	end
end)

Notify.OnClientEvent:Connect(function(kind, a, b, c, d, e)
	if kind == "story_dialog" then
		storyDialog(a, b)
	elseif kind == "story_banner" then
		bigBanner(tostring(a or ""), tostring(b or ""), C(255, 220, 90), 2)
	elseif kind == "story_cp" then
		storyCheckpoints(a, b)
	elseif kind == "story_track" then
		storyTrack(a)
	elseif kind == "story_end" then
		storyEnd(a, b, c, d, e)
	elseif kind == "pet_hatch" then
		hatch(a, b)
	elseif kind == "newcat" then
		presentCat(a)
	elseif kind == "garage" then
		openGarage(a)
	elseif kind == "steal_alert" then
		bigBanner("¡TE ESTAN ROBANDO EL COCHE!", tostring(a or "Alguien") .. " esta forzando la puerta", C(255, 80, 80), 3)
	end
end)

player.CharacterAdded:Connect(function()
	dialogToken += 1
	talkFrame.Visible = false
	setBars(false)
	task.defer(restoreCamera)
end)

print("[CurroCats] Menu, historia y mascotas listos")
