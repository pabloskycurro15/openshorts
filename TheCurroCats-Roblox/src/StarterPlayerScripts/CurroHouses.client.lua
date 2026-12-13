-- THE CURRO CATS - Casas y decoracion (cliente)
-- LocalScript en StarterPlayer > StarterPlayerScripts.
-- Boton CASAS (catalogo de 15 casas con vista 3D, comprar/equipar, color, cerradura,
-- invitar/visitar), editor DECORAR (colocar, mover, girar, guardar muebles; tactil y PC)
-- y los gatos de la casa que usan los muebles. Todo lo valida el servidor (HouseRequest).

local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local RunService = game:GetService("RunService")
local UserInputService = game:GetService("UserInputService")
local CollectionService = game:GetService("CollectionService")
local TweenService = game:GetService("TweenService")
local HttpService = game:GetService("HttpService")

local player = Players.LocalPlayer
local camera = workspace.CurrentCamera

if shared.CurroHousesRunning then
	warn("[THE CURRO CATS] Hay DOS scripts CurroHouses en StarterPlayerScripts. Borra el antiguo.")
	return
end
shared.CurroHousesRunning = true

local Config = require(ReplicatedStorage:WaitForChild("CurroConfig"))
local HouseConfig = require(ReplicatedStorage:WaitForChild("HouseConfig"))
local HouseBuilder = require(ReplicatedStorage:WaitForChild("HouseBuilder"))
local FurnitureBuilder = require(ReplicatedStorage:WaitForChild("FurnitureBuilder"))
local CatBuilder = require(ReplicatedStorage:WaitForChild("CatBuilder"))
local remotes = ReplicatedStorage:WaitForChild("CurroRemotes")
local Notify = remotes:WaitForChild("Notify")
local HouseRequest = remotes:WaitForChild("HouseRequest")

local C = Color3.fromRGB
local FONT = Enum.Font.FredokaOne
local F = HouseConfig.Furniture

----------------------------------------------------------------------
-- Utilidades de interfaz (mismo estilo que el HUD principal)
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
	return o
end

local function stroke(o, color, t)
	new("UIStroke", { Color = color or C(0, 0, 0), Thickness = t or 2, ApplyStrokeMode = Enum.ApplyStrokeMode.Border }, o)
	return o
end

local function label(parent, props)
	local l = new("TextLabel", { BackgroundTransparency = 1, Font = FONT, TextScaled = true, TextColor3 = C(255, 255, 255) }, parent)
	for k, v in pairs(props or {}) do
		l[k] = v
	end
	return l
end

local function button(parent, text, props, onClick)
	local b = new("TextButton", { Font = FONT, Text = text, TextScaled = true, TextColor3 = C(255, 255, 255), BackgroundColor3 = C(255, 120, 60), AutoButtonColor = true }, parent)
	for k, v in pairs(props or {}) do
		b[k] = v
	end
	corner(b, 10)
	new("UIPadding", { PaddingLeft = UDim.new(0, 6), PaddingRight = UDim.new(0, 6), PaddingTop = UDim.new(0, 3), PaddingBottom = UDim.new(0, 3) }, b)
	if onClick then
		b.Activated:Connect(onClick)
	end
	return b
end

local function csv(attr, who)
	local s = (who or player):GetAttribute(attr) or ""
	local out = {}
	for _, x in ipairs(string.split(s, ",")) do
		if x ~= "" then
			table.insert(out, x)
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

local function decodeJSON(attr)
	local raw = player:GetAttribute(attr)
	if type(raw) ~= "string" or raw == "" then
		return {}
	end
	local ok, t = pcall(function()
		return HttpService:JSONDecode(raw)
	end)
	return (ok and type(t) == "table") and t or {}
end

local function clear(body)
	for _, c in ipairs(body:GetChildren()) do
		if not c:IsA("UIGridLayout") and not c:IsA("UIListLayout") and not c:IsA("UIPadding") then
			c:Destroy()
		end
	end
end

----------------------------------------------------------------------
-- Raiz: usamos el mismo ScreenGui del HUD (misma escala para movil/tablet)
----------------------------------------------------------------------
local gui = player:WaitForChild("PlayerGui"):WaitForChild("CurroHUD")
local side = gui:WaitForChild("SideButtons")

-- Aviso propio (debajo del aviso principal, sin taparlo)
local toastFrame = new("Frame", { Size = UDim2.fromOffset(520, 40), Position = UDim2.new(0.5, 0, 0, 60), AnchorPoint = Vector2.new(0.5, 0), BackgroundColor3 = C(255, 120, 60), Visible = false, ZIndex = 20 }, gui)
corner(toastFrame, 14)
stroke(toastFrame, C(255, 255, 255), 2)
local toastLabel = label(toastFrame, { Size = UDim2.new(1, -16, 1, -8), Position = UDim2.fromOffset(8, 4), ZIndex = 21 })
local toastToken = 0
local function toast(text)
	if not text or text == "" then
		return
	end
	toastToken += 1
	local my = toastToken
	toastLabel.Text = text
	toastFrame.Visible = true
	toastFrame.Size = UDim2.fromOffset(470, 36)
	TweenService:Create(toastFrame, TweenInfo.new(0.2, Enum.EasingStyle.Back), { Size = UDim2.fromOffset(520, 40) }):Play()
	task.delay(3, function()
		if toastToken == my then
			toastFrame.Visible = false
		end
	end)
end

-- Peticion al servidor (siempre devuelve una tabla con ok y msg)
local function request(action, ...)
	local args = { ... }
	local ok, res = pcall(function()
		return HouseRequest:InvokeServer(action, table.unpack(args))
	end)
	if not ok or type(res) ~= "table" then
		return { ok = false, msg = "Sin conexion con el servidor" }
	end
	return res
end

-- Cierra todos los paneles del HUD para no solaparlos
local function closeAllPanels()
	for _, p in ipairs(gui:GetChildren()) do
		if p:GetAttribute("CurroPanel") then
			p.Visible = false
		end
	end
end

local function makePanel(name, titleText)
	local f = new("Frame", { Name = name, Size = UDim2.fromOffset(760, 480), Position = UDim2.fromScale(0.5, 0.5), AnchorPoint = Vector2.new(0.5, 0.5), BackgroundColor3 = C(25, 28, 45), Visible = false }, gui)
	f:SetAttribute("CurroPanel", true)
	corner(f, 20)
	stroke(f, C(255, 200, 80), 3)
	local title = label(f, { Text = titleText, Size = UDim2.new(1, -330, 0, 44), Position = UDim2.fromOffset(20, 10), TextXAlignment = Enum.TextXAlignment.Left, TextColor3 = C(255, 220, 90) })
	button(f, "X", { Size = UDim2.fromOffset(48, 48), Position = UDim2.new(1, -60, 0, 10), BackgroundColor3 = C(220, 60, 60) }, function()
		f.Visible = false
	end)
	local body = new("ScrollingFrame", { Size = UDim2.new(1, -30, 1, -76), Position = UDim2.fromOffset(15, 64), BackgroundTransparency = 1, BorderSizePixel = 0, ScrollBarThickness = 8, AutomaticCanvasSize = Enum.AutomaticSize.Y, CanvasSize = UDim2.new() }, f)
	return f, body, title
end

local function openPanel(f)
	local was = f.Visible
	closeAllPanels()
	f.Visible = not was
	if f.Visible then
		f.Size = UDim2.fromOffset(700, 440)
		TweenService:Create(f, TweenInfo.new(0.22, Enum.EasingStyle.Back), { Size = UDim2.fromOffset(760, 480) }):Play()
	end
	return f.Visible
end

----------------------------------------------------------------------
-- Vistas 3D (se construyen una vez y se reutilizan)
----------------------------------------------------------------------
local function houseViewport(parent, styleId, colorIdx)
	local def = HouseConfig.Houses[styleId]
	local vf = new("ViewportFrame", { Size = UDim2.fromScale(1, 1), BackgroundColor3 = C(180, 225, 255), Ambient = C(200, 200, 205), LightColor = C(255, 250, 235), LightDirection = Vector3.new(-0.5, -1, 0.4) }, parent)
	corner(vf, 12)
	local holder = new("Model", { Name = "Preview" }, vf)
	local ok = pcall(function()
		HouseBuilder.exterior(styleId, CFrame.new(), def.colors[colorIdx or 1] or def.colors[1], holder)
	end)
	local grass = new("Part", { Anchored = true, Size = Vector3.new(90, 0.4, 90), Position = Vector3.new(0, -0.2, 0), Color = C(120, 205, 95), Material = Enum.Material.SmoothPlastic }, holder)
	grass.TopSurface = Enum.SurfaceType.Smooth
	local cam = new("Camera", { FieldOfView = 40 }, vf)
	vf.CurrentCamera = cam
	local e = def.ext
	local span = math.max(e.w, e.d, 24)
	cam.CFrame = CFrame.lookAt(Vector3.new(span * 0.95, e.h * 0.9 + span * 0.35, -span * 1.35), Vector3.new(0, e.h * 0.45, 0))
	if not ok then
		label(vf, { Text = "🏠", Size = UDim2.fromScale(1, 1) })
	end
	return vf
end

local function furnitureViewport(parent, itemId)
	local item = F[itemId]
	local vf = new("ViewportFrame", { Size = UDim2.fromScale(1, 1), BackgroundColor3 = C(250, 240, 225), Ambient = C(210, 205, 200), LightColor = C(255, 250, 240), LightDirection = Vector3.new(-0.5, -1, 0.5) }, parent)
	corner(vf, 10)
	local ok, model = pcall(FurnitureBuilder.build, itemId)
	if ok and model then
		FurnitureBuilder.place(model, CFrame.new())
		model.Parent = vf
	end
	local cam = new("Camera", { FieldOfView = 40 }, vf)
	vf.CurrentCamera = cam
	local sx, sz, h = item.size[1], item.size[2], item.size[3]
	local span = math.max(sx, sz, h, 2)
	if item.wall then
		cam.CFrame = CFrame.lookAt(Vector3.new(0, h / 2, -span * 2.1), Vector3.new(0, h / 2, 0))
	else
		cam.CFrame = CFrame.lookAt(Vector3.new(span * 1.1, h * 0.6 + span * 0.75, -span * 1.5), Vector3.new(0, h * 0.4, 0))
	end
	return vf
end

----------------------------------------------------------------------
-- VER POR DENTRO: visor 3D del interior (arrastra para girar)
----------------------------------------------------------------------
local insideFrame = new("Frame", { Name = "VerPorDentro", Size = UDim2.fromOffset(700, 470), Position = UDim2.fromScale(0.5, 0.5), AnchorPoint = Vector2.new(0.5, 0.5), BackgroundColor3 = C(25, 28, 45), Visible = false, ZIndex = 20 }, gui)
corner(insideFrame, 20)
stroke(insideFrame, C(255, 200, 80), 3)
local insideTitle = label(insideFrame, { Text = "", Size = UDim2.new(1, -120, 0, 40), Position = UDim2.fromOffset(20, 10), TextXAlignment = Enum.TextXAlignment.Left, TextColor3 = C(255, 220, 90), ZIndex = 21 })
local insideVF = new("ViewportFrame", { Size = UDim2.new(1, -30, 1, -110), Position = UDim2.fromOffset(15, 58), BackgroundColor3 = C(200, 225, 250), Ambient = C(215, 210, 205), LightColor = C(255, 250, 240), LightDirection = Vector3.new(-0.3, -1, 0.2), ZIndex = 21 }, insideFrame)
corner(insideVF, 12)
label(insideFrame, { Text = "Arrastra para girar · rueda para acercar", Size = UDim2.new(1, -30, 0, 26), Position = UDim2.new(0, 15, 1, -44), TextColor3 = C(200, 200, 215), ZIndex = 21 })
local insideCam = new("Camera", { FieldOfView = 60 }, insideVF)
insideVF.CurrentCamera = insideCam
local inside = { yaw = 0.6, pitch = 0.5, dist = 30, center = Vector3.new(), drag = false }
local function updateInsideCam()
	local cf = CFrame.new(inside.center) * CFrame.Angles(0, inside.yaw, 0) * CFrame.Angles(-inside.pitch, 0, 0)
	insideCam.CFrame = CFrame.lookAt((cf * CFrame.new(0, 0, inside.dist)).Position, inside.center)
end
button(insideFrame, "X", { Size = UDim2.fromOffset(48, 48), Position = UDim2.new(1, -60, 0, 8), BackgroundColor3 = C(220, 60, 60), ZIndex = 22 }, function()
	insideFrame.Visible = false
end)
insideVF.InputBegan:Connect(function(input)
	if input.UserInputType == Enum.UserInputType.MouseButton1 or input.UserInputType == Enum.UserInputType.Touch then
		inside.drag = true
		inside.last = input.Position
	end
end)
insideVF.InputEnded:Connect(function(input)
	if input.UserInputType == Enum.UserInputType.MouseButton1 or input.UserInputType == Enum.UserInputType.Touch then
		inside.drag = false
	end
end)
insideVF.InputChanged:Connect(function(input)
	if input.UserInputType == Enum.UserInputType.MouseWheel then
		inside.dist = math.clamp(inside.dist - input.Position.Z * 3, 8, 70)
		updateInsideCam()
	elseif inside.drag and (input.UserInputType == Enum.UserInputType.MouseMovement or input.UserInputType == Enum.UserInputType.Touch) then
		local delta = input.Position - inside.last
		inside.last = input.Position
		inside.yaw -= delta.X * 0.01
		inside.pitch = math.clamp(inside.pitch + delta.Y * 0.008, 0.15, 1.35)
		updateInsideCam()
	end
end)
local function showInside(styleId)
	local def = HouseConfig.Houses[styleId]
	if not def then
		return
	end
	for _, c in ipairs(insideVF:GetChildren()) do
		if not c:IsA("Camera") and not c:IsA("UICorner") then
			c:Destroy()
		end
	end
	insideTitle.Text = "🔍 POR DENTRO: " .. def.name
	local holder = new("Model", { Name = "Interior" }, insideVF)
	local ok, info = pcall(HouseBuilder.interior, styleId, Vector3.new(), def.colors[1], holder)
	if ok and type(info) == "table" then
		-- Quita techos y paredes del lado de la camara para ver bien (solo en la vista previa)
		local cf, size = holder:GetBoundingBox()
		for _, b in ipairs(holder:GetDescendants()) do
			if b:IsA("BasePart") and b.Position.Y > cf.Position.Y + size.Y / 2 - 1.5 and b.Size.X * b.Size.Z > 60 then
				b.Transparency = 1
			end
		end
		inside.center = cf.Position - Vector3.new(0, size.Y * 0.25, 0)
		inside.dist = math.max(size.X, size.Z) * 0.9
	else
		label(insideVF, { Text = "No se pudo cargar la vista", Size = UDim2.fromScale(1, 1), ZIndex = 22 })
	end
	inside.yaw, inside.pitch = 0.6, 0.75
	updateInsideCam()
	insideFrame.Visible = true
end

----------------------------------------------------------------------
-- PANEL CASAS
----------------------------------------------------------------------
local housePanel, houseBody, houseTitle = makePanel("Casas", "🏠 CASAS DE CURRO CITY")
local tabCatalog, tabMine
local houseTab = "catalogo"
local buildHouses

local function tabButton(text, x, onClick)
	return button(housePanel, text, { Size = UDim2.fromOffset(120, 40), Position = UDim2.new(1, x, 0, 14), BackgroundColor3 = C(80, 90, 140) }, onClick)
end
tabCatalog = tabButton("CATALOGO", -330, function()
	houseTab = "catalogo"
	buildHouses()
end)
tabMine = tabButton("MI CASA", -200, function()
	houseTab = "micasa"
	buildHouses()
end)

local function catalog()
	local owned = csv("Houses")
	local home = player:GetAttribute("HomeHouse") or "clasica"
	local money = player:GetAttribute("Money") or 0
	local grid = new("UIGridLayout", { CellSize = UDim2.fromOffset(228, 318), CellPadding = UDim2.fromOffset(10, 10), SortOrder = Enum.SortOrder.LayoutOrder }, houseBody)
	grid.Name = "Grid"
	for i, id in ipairs(HouseConfig.Order) do
		local def = HouseConfig.Houses[id]
		local isOwned = has(owned, id)
		local isHome = id == home
		local card = new("Frame", { LayoutOrder = i, BackgroundColor3 = isHome and C(60, 90, 70) or C(45, 50, 78) }, houseBody)
		corner(card, 16)
		stroke(card, isHome and C(120, 240, 140) or (isOwned and C(120, 200, 255) or C(255, 200, 80)), 3)
		local holder = new("Frame", { Size = UDim2.new(1, -12, 0, 130), Position = UDim2.fromOffset(6, 6), BackgroundTransparency = 1 }, card)
		houseViewport(holder, id)
		button(card, "🔍 VER POR DENTRO", { Size = UDim2.fromOffset(150, 28), Position = UDim2.new(1, -160, 0, 104), BackgroundColor3 = C(60, 120, 220), ZIndex = 3 }, function()
			showInside(id)
		end)
		if isHome then
			local tag = label(card, { Text = "🏠 TU HOGAR", Size = UDim2.fromOffset(120, 26), Position = UDim2.fromOffset(10, 10), BackgroundTransparency = 0, BackgroundColor3 = C(60, 180, 90) })
			corner(tag, 8)
		elseif isOwned then
			local tag = label(card, { Text = "✅ TUYA", Size = UDim2.fromOffset(90, 26), Position = UDim2.fromOffset(10, 10), BackgroundTransparency = 0, BackgroundColor3 = C(60, 120, 220) })
			corner(tag, 8)
		end
		label(card, { Text = def.name, Size = UDim2.new(1, -12, 0, 26), Position = UDim2.fromOffset(6, 140), TextColor3 = C(255, 220, 90) })
		label(card, { Text = def.desc, Size = UDim2.new(1, -16, 0, 40), Position = UDim2.fromOffset(8, 168), TextWrapped = true, Font = Enum.Font.GothamMedium, TextScaled = true })
		label(card, { Text = def.price == 0 and "GRATIS" or (def.price .. " MILICASH"), Size = UDim2.new(1, -12, 0, 24), Position = UDim2.fromOffset(6, 212), TextColor3 = (isOwned or money >= def.price) and C(140, 255, 150) or C(255, 120, 120) })
		local txt, col, act = "COMPRAR", C(255, 120, 60), "BuyHouse"
		if isHome then
			txt, col, act = "VIVES AQUI", C(90, 90, 100), nil
		elseif isOwned then
			txt, col, act = "EQUIPAR", C(60, 170, 90), "EquipHouse"
		elseif money < def.price then
			col = C(150, 80, 80)
		end
		button(card, txt, { Size = UDim2.new(1, -16, 0, 56), Position = UDim2.new(0, 8, 1, -64), BackgroundColor3 = col }, function()
			if not act then
				return
			end
			local r = request(act, id)
			toast(r.msg)
			task.wait(0.25)
			if housePanel.Visible then
				buildHouses()
			end
		end)
	end
end

local function rowFrame(order, h)
	local r = new("Frame", { LayoutOrder = order, Size = UDim2.new(1, -12, 0, h or 56), BackgroundColor3 = C(40, 44, 66) }, houseBody)
	corner(r, 12)
	return r
end

local function myHouse()
	new("UIListLayout", { Padding = UDim.new(0, 8), SortOrder = Enum.SortOrder.LayoutOrder }, houseBody)
	local home = player:GetAttribute("HomeHouse") or "clasica"
	local def = HouseConfig.Houses[home]
	local o = 0
	local function n()
		o += 1
		return o
	end
	-- Ir a casa
	local r1 = rowFrame(n(), 60)
	label(r1, { Text = "🏠 " .. def.name, Size = UDim2.new(1, -230, 1, -12), Position = UDim2.fromOffset(12, 6), TextXAlignment = Enum.TextXAlignment.Left })
	button(r1, "IR A MI CASA", { Size = UDim2.fromOffset(200, 48), Position = UDim2.new(1, -210, 0, 6), BackgroundColor3 = C(60, 170, 90) }, function()
		local r = request("GoHome")
		toast(r.msg)
		if r.ok then
			housePanel.Visible = false
		end
	end)
	-- Color
	local r2 = rowFrame(n(), 66)
	label(r2, { Text = "🎨 Color", Size = UDim2.fromOffset(140, 40), Position = UDim2.fromOffset(12, 13), TextXAlignment = Enum.TextXAlignment.Left })
	local colors = decodeJSON("HouseColors")
	for i, col in ipairs(def.colors) do
		local b = button(r2, "", { Size = UDim2.fromOffset(52, 52), Position = UDim2.fromOffset(160 + (i - 1) * 62, 7), BackgroundColor3 = col }, function()
			local r = request("SetHouseColor", home, i)
			toast(r.msg)
			task.wait(0.25)
			buildHouses()
		end)
		stroke(b, ((colors[home] or 1) == i) and C(255, 255, 255) or C(30, 30, 40), 4)
	end
	-- Cerradura
	local r3 = rowFrame(n(), 66)
	label(r3, { Text = "🔐 Acceso", Size = UDim2.fromOffset(140, 40), Position = UDim2.fromOffset(12, 13), TextXAlignment = Enum.TextXAlignment.Left })
	local lock = player:GetAttribute("HouseLock") or "amigos"
	local lockText = { abierta = "🔓 ABIERTA", amigos = "👥 AMIGOS", cerrada = "🔒 CERRADA" }
	for i, mode in ipairs(HouseConfig.LockModes) do
		button(r3, lockText[mode], { Size = UDim2.fromOffset(150, 52), Position = UDim2.fromOffset(160 + (i - 1) * 160, 7), BackgroundColor3 = lock == mode and C(255, 120, 60) or C(80, 90, 140) }, function()
			local r = request("SetLock", mode)
			toast(r.msg)
			task.wait(0.25)
			buildHouses()
		end)
	end
	local r4 = rowFrame(n(), 60)
	label(r4, { Text = "Amigos: solo entran tus amigos de Roblox y quien invites.", Size = UDim2.new(1, -230, 1, -12), Position = UDim2.fromOffset(12, 6), TextXAlignment = Enum.TextXAlignment.Left, Font = Enum.Font.GothamMedium })
	button(r4, "ECHAR VISITAS", { Size = UDim2.fromOffset(200, 48), Position = UDim2.new(1, -210, 0, 6), BackgroundColor3 = C(200, 70, 70) }, function()
		toast(request("KickGuests").msg)
	end)
	-- Jugadores del servidor
	label(houseBody, { LayoutOrder = n(), Text = "JUGADORES EN ESTE SERVIDOR", Size = UDim2.new(1, -12, 0, 30), TextXAlignment = Enum.TextXAlignment.Left, TextColor3 = C(255, 200, 80) })
	local res = request("Players")
	local list = res.players or {}
	if #list == 0 then
		local r = rowFrame(n(), 50)
		label(r, { Text = "Estas solo/a. Cuando entren mas jugadores podras invitarles y visitarles.", Size = UDim2.new(1, -20, 1, -10), Position = UDim2.fromOffset(10, 5), Font = Enum.Font.GothamMedium })
	end
	local lockIcon = { abierta = "🔓", amigos = "👥", cerrada = "🔒" }
	for _, info in ipairs(list) do
		local r = rowFrame(n(), 60)
		label(r, { Text = (lockIcon[info.lock] or "") .. " " .. info.name .. "  -  " .. info.house, Size = UDim2.new(1, -350, 1, -12), Position = UDim2.fromOffset(12, 6), TextXAlignment = Enum.TextXAlignment.Left })
		button(r, "INVITAR", { Size = UDim2.fromOffset(150, 48), Position = UDim2.new(1, -330, 0, 6), BackgroundColor3 = C(150, 90, 220) }, function()
			toast(request("Invite", info.userId).msg)
		end)
		button(r, "VISITAR", { Size = UDim2.fromOffset(150, 48), Position = UDim2.new(1, -170, 0, 6), BackgroundColor3 = C(60, 120, 220) }, function()
			local rr = request("Visit", info.userId)
			toast(rr.msg)
			if rr.ok then
				housePanel.Visible = false
			end
		end)
	end
end

buildHouses = function()
	clear(houseBody)
	for _, c in ipairs(houseBody:GetChildren()) do
		if c:IsA("UIGridLayout") or c:IsA("UIListLayout") then
			c:Destroy()
		end
	end
	houseBody.CanvasPosition = Vector2.new()
	tabCatalog.BackgroundColor3 = houseTab == "catalogo" and C(255, 120, 60) or C(80, 90, 140)
	tabMine.BackgroundColor3 = houseTab == "micasa" and C(255, 120, 60) or C(80, 90, 140)
	houseTitle.Text = "🏠 CASAS   (" .. (player:GetAttribute("Money") or 0) .. " MC)"
	if houseTab == "catalogo" then
		catalog()
	else
		myHouse()
	end
end

-- Boton lateral CASAS (entre Mochila y Bailes)
local casasBtn = button(side, "", { Size = UDim2.fromOffset(76, 74), BackgroundColor3 = C(255, 90, 140), LayoutOrder = 35 }, function()
	if openPanel(housePanel) then
		buildHouses()
	end
end)
stroke(casasBtn, C(255, 255, 255), 2)
casasBtn:SetAttribute("Menu", "CASA")
label(casasBtn, { Text = "🏠", Size = UDim2.new(1, 0, 0, 40), Position = UDim2.fromOffset(0, 2) })
label(casasBtn, { Text = "Casas", Size = UDim2.new(1, 0, 0, 20), Position = UDim2.new(0, 0, 1, -24) })

player:GetAttributeChangedSignal("Money"):Connect(function()
	if housePanel.Visible then
		houseTitle.Text = "🏠 CASAS   (" .. (player:GetAttribute("Money") or 0) .. " MC)"
	end
end)

----------------------------------------------------------------------
-- Invitaciones
----------------------------------------------------------------------
local invite = new("Frame", { Size = UDim2.fromOffset(460, 150), Position = UDim2.new(0.5, 0, 0, 110), AnchorPoint = Vector2.new(0.5, 0), BackgroundColor3 = C(255, 250, 240), Visible = false, ZIndex = 30 }, gui)
corner(invite, 18)
stroke(invite, C(255, 120, 60), 4)
local inviteText = label(invite, { Size = UDim2.new(1, -24, 0, 60), Position = UDim2.fromOffset(12, 10), TextColor3 = C(60, 40, 40), TextWrapped = true, ZIndex = 31 })
local inviteOwner
button(invite, "ACEPTAR", { Size = UDim2.fromOffset(200, 54), Position = UDim2.new(0, 16, 1, -66), BackgroundColor3 = C(60, 170, 90), ZIndex = 31 }, function()
	invite.Visible = false
	if inviteOwner then
		toast(request("AcceptInvite", inviteOwner).msg)
	end
end)
button(invite, "AHORA NO", { Size = UDim2.fromOffset(200, 54), Position = UDim2.new(1, -216, 1, -66), BackgroundColor3 = C(200, 80, 80), ZIndex = 31 }, function()
	invite.Visible = false
end)
Notify.OnClientEvent:Connect(function(kind, a, b)
	if kind == "invite" then
		inviteOwner = b
		inviteText.Text = "🏠 " .. tostring(a) .. " te invita a su casa!"
		invite.Visible = true
		task.delay(25, function()
			if inviteOwner == b then
				invite.Visible = false
			end
		end)
	end
end)

----------------------------------------------------------------------
-- EDITOR DECORAR
----------------------------------------------------------------------
local function myInterior()
	local plot = player:GetAttribute("Plot")
	if not plot or player:GetAttribute("InHouse") ~= plot then
		return nil
	end
	local folder = workspace:FindFirstChild("Interiores")
	return folder and folder:FindFirstChild("Interior" .. plot)
end

local decorBtn = button(gui, "🛋️ DECORAR", { Size = UDim2.fromOffset(190, 66), Position = UDim2.new(0, 14, 1, -230), BackgroundColor3 = C(255, 90, 140), Visible = false })
stroke(decorBtn, C(255, 255, 255), 3)

local drawer = new("Frame", { Name = "Decorar", Size = UDim2.new(1, -40, 0, 250), Position = UDim2.new(0.5, 0, 1, -10), AnchorPoint = Vector2.new(0.5, 1), BackgroundColor3 = C(25, 28, 45), Visible = false }, gui)
drawer:SetAttribute("CurroPanel", true)
corner(drawer, 18)
stroke(drawer, C(255, 200, 80), 3)
local drawerTitle = label(drawer, { Text = "DECORAR", Size = UDim2.new(1, -480, 0, 34), Position = UDim2.fromOffset(16, 6), TextXAlignment = Enum.TextXAlignment.Left, TextColor3 = C(255, 220, 90) })
local saveBtn = button(drawer, "💾 GUARDAR CAMBIOS", { Size = UDim2.fromOffset(250, 40), Position = UDim2.new(1, -330, 0, 6), BackgroundColor3 = C(60, 170, 90) })
button(drawer, "X", { Size = UDim2.fromOffset(52, 40), Position = UDim2.new(1, -64, 0, 6), BackgroundColor3 = C(220, 60, 60) }, function()
	drawer.Visible = false
end)
local catStrip = new("ScrollingFrame", { Size = UDim2.new(1, -24, 0, 50), Position = UDim2.fromOffset(12, 46), BackgroundTransparency = 1, BorderSizePixel = 0, ScrollBarThickness = 5, ScrollingDirection = Enum.ScrollingDirection.X, AutomaticCanvasSize = Enum.AutomaticSize.X, CanvasSize = UDim2.new() }, drawer)
new("UIListLayout", { FillDirection = Enum.FillDirection.Horizontal, Padding = UDim.new(0, 6), SortOrder = Enum.SortOrder.LayoutOrder }, catStrip)
local itemStrip = new("ScrollingFrame", { Size = UDim2.new(1, -24, 0, 146), Position = UDim2.fromOffset(12, 100), BackgroundTransparency = 1, BorderSizePixel = 0, ScrollBarThickness = 6, ScrollingDirection = Enum.ScrollingDirection.X, AutomaticCanvasSize = Enum.AutomaticSize.X, CanvasSize = UDim2.new() }, drawer)
new("UIListLayout", { FillDirection = Enum.FillDirection.Horizontal, Padding = UDim.new(0, 8), SortOrder = Enum.SortOrder.LayoutOrder }, itemStrip)

local itemsByCat = {}
for id, item in pairs(F) do
	itemsByCat[item.cat] = itemsByCat[item.cat] or {}
	table.insert(itemsByCat[item.cat], id)
end
for _, list in pairs(itemsByCat) do
	table.sort(list, function(a, b)
		return F[a].price < F[b].price
	end)
end

local currentCat = HouseConfig.Categories[1].id
local inventory = { owned = {}, available = {} }
local catButtons = {}
local buildItems
local startPlacing

local function refreshInventory()
	local r = request("Inventory")
	if r.ok then
		inventory.owned = r.owned or {}
		inventory.available = r.available or {}
	end
end

for i, cat in ipairs(HouseConfig.Categories) do
	catButtons[cat.id] = button(catStrip, cat.icon .. " " .. cat.name, { LayoutOrder = i, Size = UDim2.fromOffset(150, 44), BackgroundColor3 = C(80, 90, 140), TextScaled = true }, function()
		currentCat = cat.id
		buildItems()
	end)
end

buildItems = function()
	for id, b in pairs(catButtons) do
		b.BackgroundColor3 = id == currentCat and C(255, 120, 60) or C(80, 90, 140)
	end
	clear(itemStrip)
	itemStrip.CanvasPosition = Vector2.new()
	drawerTitle.Text = "DECORAR   (" .. (player:GetAttribute("Money") or 0) .. " MC)   Toca un mueble de la casa para moverlo"
	for i, id in ipairs(itemsByCat[currentCat] or {}) do
		local item = F[id]
		local avail = inventory.available[id] or 0
		local card = new("Frame", { LayoutOrder = i, Size = UDim2.fromOffset(150, 140), BackgroundColor3 = C(45, 50, 78) }, itemStrip)
		corner(card, 12)
		stroke(card, avail > 0 and C(120, 240, 140) or C(255, 200, 80), 2)
		local holder = new("Frame", { Size = UDim2.new(1, -10, 0, 64), Position = UDim2.fromOffset(5, 5), BackgroundTransparency = 1 }, card)
		furnitureViewport(holder, id)
		label(card, { Text = item.name, Size = UDim2.new(1, -8, 0, 20), Position = UDim2.fromOffset(4, 70) })
		if avail > 0 then
			label(card, { Text = "Tienes " .. avail, Size = UDim2.fromOffset(70, 18), Position = UDim2.fromOffset(6, 8), BackgroundTransparency = 0, BackgroundColor3 = C(60, 180, 90) })
			button(card, "COLOCAR", { Size = UDim2.new(1, -10, 0, 40), Position = UDim2.new(0, 5, 1, -45), BackgroundColor3 = C(60, 170, 90) }, function()
				startPlacing(id, nil)
			end)
		else
			button(card, "COMPRAR " .. item.price, { Size = UDim2.new(1, -10, 0, 40), Position = UDim2.new(0, 5, 1, -45), BackgroundColor3 = C(255, 120, 60) }, function()
				local r = request("BuyFurniture", id)
				toast(r.msg)
				if r.ok then
					refreshInventory()
					buildItems()
					startPlacing(id, nil)
				end
			end)
		end
	end
end

saveBtn.Activated:Connect(function()
	local r = request("Save")
	toast(r.msg)
end)

decorBtn.Activated:Connect(function()
	if drawer.Visible then
		drawer.Visible = false
		return
	end
	closeAllPanels()
	refreshInventory()
	buildItems()
	drawer.Visible = true
end)

----------------------------------------------------------------------
-- Colocacion con fantasma (raton o toque) + barra de acciones
----------------------------------------------------------------------
local edit = { mode = nil, itemId = nil, uid = nil, x = 0, z = 0, r = 0, f = 1, ghost = nil, highlight = nil, selected = nil, selBox = nil }

local actionBar = new("Frame", { Size = UDim2.fromOffset(300, 300), Position = UDim2.new(1, -110, 1, -140), AnchorPoint = Vector2.new(1, 1), BackgroundTransparency = 1, Visible = false }, gui)
local actionLabel = label(actionBar, { Text = "", Size = UDim2.new(1, 0, 0, 30), Position = UDim2.fromOffset(0, 0), TextStrokeTransparency = 0 })
local function smallBtn(text, x, y, col, cb)
	local b = button(actionBar, text, { Size = UDim2.fromOffset(66, 60), Position = UDim2.fromOffset(x, y), BackgroundColor3 = col or C(80, 90, 140) }, cb)
	stroke(b, C(255, 255, 255), 2)
	return b
end

local function origin(interior)
	return interior and interior:GetAttribute("Origin") or Vector3.new()
end

local function floorParts(interior)
	local list = {}
	for _, d in ipairs(interior:GetDescendants()) do
		if d:IsA("BasePart") and d:GetAttribute("PlaceFloor") then
			table.insert(list, d)
		end
	end
	return list
end

local function floorBounds(interior, f)
	local o = origin(interior)
	for _, part in ipairs(floorParts(interior)) do
		if part:GetAttribute("PlaceFloor") == f then
			local c = part.Position - o
			return { x0 = c.X - part.Size.X / 2 + 0.2, x1 = c.X + part.Size.X / 2 - 0.2, z0 = c.Z - part.Size.Z / 2 + 0.2, z1 = c.Z + part.Size.Z / 2 - 0.2, y = part.Position.Y + part.Size.Y / 2 }
		end
	end
	return nil
end

-- Comprobacion local (aproximada, para pintar verde/rojo). El servidor decide.
local function localFits(interior, itemId, x, z, r, f, ignoreUid)
	local item = F[itemId]
	local b = floorBounds(interior, f)
	if not b then
		return false
	end
	local hx, hz = FurnitureBuilder.halfSize(itemId, r)
	if x - hx < b.x0 - 0.01 or x + hx > b.x1 + 0.01 or z - hz < b.z0 - 0.01 or z + hz > b.z1 + 0.01 then
		return false
	end
	if item.flat then
		return true
	end
	local mf = interior:FindFirstChild("Muebles")
	local o = origin(interior)
	for _, m in ipairs(mf and mf:GetChildren() or {}) do
		local oid = m:GetAttribute("ItemId")
		local other = oid and F[oid]
		if other and not other.flat and m:GetAttribute("FurnitureUid") ~= ignoreUid and (other.wall == true) == (item.wall == true) and m.PrimaryPart then
			local p = m.PrimaryPart.Position - o
			local sameFloor = math.abs(m.PrimaryPart.Position.Y - m.PrimaryPart.Size.Y / 2 - b.y - (other.wall and 4 or 0)) < 2
			if sameFloor then
				local ry = math.deg(select(2, m.PrimaryPart.CFrame:ToOrientation()))
				local ohx, ohz = FurnitureBuilder.halfSize(oid, ry)
				if x - hx < p.X + ohx - 0.05 and x + hx > p.X - ohx + 0.05 and z - hz < p.Z + ohz - 0.05 and z + hz > p.Z - ohz + 0.05 then
					return false
				end
			end
		end
	end
	return true
end

local function snapWallLocal(interior, itemId, f, x, z)
	local b = floorBounds(interior, f)
	if not b then
		return x, z, 0
	end
	local half = F[itemId].size[1] / 2
	local dN, dS, dE, dW = math.abs(z - b.z1), math.abs(z - b.z0), math.abs(x - b.x1), math.abs(x - b.x0)
	if f == 2 then
		dS = math.huge
	end
	local m = math.min(dN, dS, dE, dW)
	if m == dN then
		return math.clamp(x, b.x0 + half, b.x1 - half), b.z1 - 0.2, 0
	elseif m == dS then
		return math.clamp(x, b.x0 + half, b.x1 - half), b.z0 + 0.2, 180
	elseif m == dE then
		return b.x1 - 0.2, math.clamp(z, b.z0 + half, b.z1 - half), 90
	end
	return b.x0 + 0.2, math.clamp(z, b.z0 + half, b.z1 - half), 270
end

local function updateGhost()
	local interior = myInterior()
	if not edit.ghost or not interior then
		return
	end
	local item = F[edit.itemId]
	local b = floorBounds(interior, edit.f) or floorBounds(interior, 1)
	if not b then
		return
	end
	local x, z, r = edit.x, edit.z, edit.r
	if item.wall then
		x, z, r = snapWallLocal(interior, edit.itemId, edit.f, x, z)
	end
	local o = origin(interior)
	FurnitureBuilder.place(edit.ghost, CFrame.new(o.X + x, b.y + (item.wall and 4 or 0), o.Z + z) * CFrame.Angles(0, math.rad(r), 0))
	local ok = localFits(interior, edit.itemId, x, z, r, edit.f, edit.uid)
	edit.highlight.FillColor = ok and C(80, 255, 120) or C(255, 70, 70)
	edit.highlight.OutlineColor = ok and C(255, 255, 255) or C(255, 200, 200)
end

local function clearSelection()
	if edit.selBox then
		edit.selBox:Destroy()
		edit.selBox = nil
	end
	edit.selected = nil
end

local function stopEditing()
	if edit.ghost then
		edit.ghost:Destroy()
	end
	edit.ghost = nil
	edit.highlight = nil
	edit.mode = nil
	edit.itemId = nil
	edit.uid = nil
	clearSelection()
	actionBar.Visible = false
	if myInterior() then
		drawer.Visible = true
	end
end

local placeButtons, selectButtons = {}, {}

local function showBar(kind)
	actionBar.Visible = true
	for _, b in ipairs(placeButtons) do
		b.Visible = kind == "place"
	end
	for _, b in ipairs(selectButtons) do
		b.Visible = kind == "select"
	end
end

local function makeGhost(itemId)
	local ok, model = pcall(FurnitureBuilder.build, itemId)
	if not ok or not model then
		return nil
	end
	for _, d in ipairs(model:GetDescendants()) do
		if d:IsA("BasePart") then
			d.CanCollide = false
			d.CanQuery = false
			d.CanTouch = false
			if d.Transparency < 1 then
				d.Transparency = math.max(d.Transparency, 0.35)
			end
		elseif d:IsA("ProximityPrompt") or d:IsA("Light") then
			d:Destroy()
		end
	end
	model.Name = "FantasmaMueble"
	local h = new("Highlight", { FillTransparency = 0.55, OutlineTransparency = 0, DepthMode = Enum.HighlightDepthMode.AlwaysOnTop }, model)
	model.Parent = workspace
	return model, h
end

startPlacing = function(itemId, uid)
	local interior = myInterior()
	if not interior then
		toast("Entra en tu casa para decorar")
		return
	end
	stopEditing()
	edit.mode = uid and "move" or "place"
	edit.itemId = itemId
	edit.uid = uid
	edit.ghost, edit.highlight = makeGhost(itemId)
	if not edit.ghost then
		return
	end
	-- Posicion inicial: delante de la camara, en el suelo de la planta 1
	local b = floorBounds(interior, 1)
	local o = origin(interior)
	local char = player.Character
	local hrp = char and char:FindFirstChild("HumanoidRootPart")
	local start = hrp and (hrp.Position + hrp.CFrame.LookVector * 6) or (o + Vector3.new(0, 0, 0))
	edit.f = 1
	if hrp and b and hrp.Position.Y > b.y + 8 and floorBounds(interior, 2) then
		edit.f = 2
	end
	edit.x = math.floor((start.X - o.X) * 2 + 0.5) / 2
	edit.z = math.floor((start.Z - o.Z) * 2 + 0.5) / 2
	if uid and edit.selectedEntry then
		edit.x, edit.z, edit.r, edit.f = edit.selectedEntry.x, edit.selectedEntry.z, edit.selectedEntry.r, edit.selectedEntry.f
	else
		edit.r = 0
	end
	drawer.Visible = false
	actionLabel.Text = (uid and "MOVER: " or "COLOCAR: ") .. F[itemId].name
	showBar("place")
	updateGhost()
end

local function confirmPlace()
	if not edit.ghost then
		return
	end
	local interior = myInterior()
	if not interior then
		stopEditing()
		return
	end
	local r
	if edit.mode == "move" then
		r = request("Move", edit.uid, edit.x, edit.z, edit.r, edit.f)
	else
		r = request("Place", edit.itemId, edit.x, edit.z, edit.r, edit.f)
	end
	toast(r.msg)
	if r.ok then
		local placedId = edit.itemId
		local wasPlace = edit.mode == "place"
		refreshInventory()
		stopEditing()
		-- Si quedan mas unidades, sigue colocando la misma pieza (comodo en movil)
		if wasPlace and (inventory.available[placedId] or 0) > 0 then
			startPlacing(placedId, nil)
		else
			buildItems()
		end
	end
end

local function rotate()
	if edit.ghost then
		edit.r = (edit.r + 90) % 360
		updateGhost()
	end
end

local function nudge(dx, dz)
	if not edit.ghost then
		return
	end
	-- Flechas relativas a la camara para que sea intuitivo en movil
	local look = camera.CFrame.LookVector
	local flat = Vector3.new(look.X, 0, look.Z)
	if flat.Magnitude < 0.1 then
		flat = Vector3.new(0, 0, -1)
	end
	flat = flat.Unit
	local right = Vector3.new(-flat.Z, 0, flat.X)
	local move = right * dx + flat * dz
	local function snap(v)
		return math.floor(v * 2 + 0.5) / 2
	end
	if math.abs(move.X) > math.abs(move.Z) then
		edit.x = snap(edit.x + math.sign(move.X) * 0.5)
	else
		edit.z = snap(edit.z + math.sign(move.Z) * 0.5)
	end
	updateGhost()
end

-- Botones de colocacion (flechas tactiles, girar, confirmar, cancelar)
table.insert(placeButtons, smallBtn("▲", 77, 40, nil, function()
	nudge(0, 1)
end))
table.insert(placeButtons, smallBtn("◀", 5, 106, nil, function()
	nudge(-1, 0)
end))
table.insert(placeButtons, smallBtn("▼", 77, 106, nil, function()
	nudge(0, -1)
end))
table.insert(placeButtons, smallBtn("▶", 149, 106, nil, function()
	nudge(1, 0)
end))
table.insert(placeButtons, smallBtn("⟳", 221, 40, C(150, 90, 220), rotate))
table.insert(placeButtons, smallBtn("✔", 221, 106, C(60, 170, 90), confirmPlace))
table.insert(placeButtons, smallBtn("✖", 221, 172, C(200, 70, 70), stopEditing))
local floorBtn = smallBtn("1/2", 149, 40, C(60, 120, 220), function()
	local interior = myInterior()
	if interior and floorBounds(interior, 2) then
		edit.f = edit.f == 1 and 2 or 1
		updateGhost()
		toast("Planta " .. edit.f)
	end
end)
table.insert(placeButtons, floorBtn)
local hint = label(actionBar, { Text = "PC: raton para mover, clic para colocar, R gira", Size = UDim2.new(1, 0, 0, 22), Position = UDim2.fromOffset(0, 240), TextStrokeTransparency = 0, Font = Enum.Font.GothamMedium })
table.insert(placeButtons, hint)

-- Botones de seleccion (mover, girar, guardar)
local function selectedUid()
	return edit.selected and edit.selected:GetAttribute("FurnitureUid")
end
table.insert(selectButtons, smallBtn("✥", 5, 106, C(60, 120, 220), function()
	local m = edit.selected
	if m then
		local id = m:GetAttribute("ItemId")
		local uid = m:GetAttribute("FurnitureUid")
		local o = origin(myInterior())
		local p = m.PrimaryPart.Position - o
		local ry = math.deg(select(2, m.PrimaryPart.CFrame:ToOrientation()))
		local interior = myInterior()
		local f = 1
		local b2 = interior and floorBounds(interior, 2)
		if b2 and m.PrimaryPart.Position.Y > b2.y - 1 then
			f = 2
		end
		edit.selectedEntry = { x = math.floor(p.X * 2 + 0.5) / 2, z = math.floor(p.Z * 2 + 0.5) / 2, r = (math.floor(ry / 90 + 0.5) * 90) % 360, f = f }
		startPlacing(id, uid)
		edit.selectedEntry = nil
	end
end))
table.insert(selectButtons, smallBtn("⟳", 77, 106, C(150, 90, 220), function()
	local uid = selectedUid()
	if uid then
		toast(request("Rotate", uid).msg)
	end
end))
table.insert(selectButtons, smallBtn("📦", 149, 106, C(255, 150, 40), function()
	local uid = selectedUid()
	if uid then
		local r = request("Remove", uid)
		toast(r.msg)
		if r.ok then
			refreshInventory()
			stopEditing()
			buildItems()
		end
	end
end))
table.insert(selectButtons, smallBtn("✖", 221, 106, C(200, 70, 70), stopEditing))
local selHint = label(actionBar, { Text = "✥ mover   ⟳ girar   📦 guardar en inventario", Size = UDim2.new(1, 0, 0, 22), Position = UDim2.fromOffset(0, 176), TextStrokeTransparency = 0, Font = Enum.Font.GothamMedium })
table.insert(selectButtons, selHint)

local function selectFurniture(model)
	stopEditing()
	edit.selected = model
	edit.selBox = new("SelectionBox", { Adornee = model, LineThickness = 0.08, Color3 = C(255, 220, 60), SurfaceTransparency = 0.85, SurfaceColor3 = C(255, 220, 60) }, model)
	drawer.Visible = false
	actionLabel.Text = F[model:GetAttribute("ItemId")] and F[model:GetAttribute("ItemId")].name or "Mueble"
	showBar("select")
end

-- Raycast desde la pantalla
local function screenRay(pos, include)
	local ray = camera:ViewportPointToRay(pos.X, pos.Y)
	local params = RaycastParams.new()
	params.FilterType = Enum.RaycastFilterType.Include
	params.FilterDescendantsInstances = include
	return workspace:Raycast(ray.Origin, ray.Direction * 300, params)
end

local function moveGhostTo(screenPos)
	local interior = myInterior()
	if not interior or not edit.ghost then
		return
	end
	local hit = screenRay(screenPos, floorParts(interior))
	if hit then
		local o = origin(interior)
		edit.f = hit.Instance:GetAttribute("PlaceFloor") or 1
		edit.x = math.floor((hit.Position.X - o.X) * 2 + 0.5) / 2
		edit.z = math.floor((hit.Position.Z - o.Z) * 2 + 0.5) / 2
		updateGhost()
	end
end

local function tryPick(screenPos)
	local interior = myInterior()
	local mf = interior and interior:FindFirstChild("Muebles")
	if not mf then
		return false
	end
	local hit = screenRay(screenPos, { mf })
	if hit then
		local m = hit.Instance
		while m and m.Parent ~= mf do
			m = m.Parent
		end
		if m and m:GetAttribute("FurnitureUid") then
			selectFurniture(m)
			return true
		end
	end
	return false
end

local lastMouse
RunService.RenderStepped:Connect(function()
	if edit.ghost and UserInputService.MouseEnabled and not UserInputService.TouchEnabled then
		local mp = UserInputService:GetMouseLocation()
		local inset = game:GetService("GuiService"):GetGuiInset()
		local pos = Vector2.new(mp.X, mp.Y - inset.Y)
		if not lastMouse or (pos - lastMouse).Magnitude > 0.5 then
			lastMouse = pos
			moveGhostTo(pos)
		end
	end
end)

UserInputService.InputBegan:Connect(function(input, processed)
	if processed or not myInterior() then
		return
	end
	if input.KeyCode == Enum.KeyCode.R then
		rotate()
		return
	end
	if input.KeyCode == Enum.KeyCode.Escape then
		stopEditing()
		return
	end
	local isClick = input.UserInputType == Enum.UserInputType.MouseButton1
	local isTouch = input.UserInputType == Enum.UserInputType.Touch
	if not (isClick or isTouch) then
		return
	end
	local pos = Vector2.new(input.Position.X, input.Position.Y)
	if edit.ghost then
		if isTouch then
			moveGhostTo(pos)
		else
			confirmPlace()
		end
	elseif drawer.Visible or actionBar.Visible then
		tryPick(pos)
	end
end)

-- Mostrar el boton DECORAR solo dentro de mi casa
local function onHouseChanged()
	local inside = myInterior() ~= nil
	decorBtn.Visible = inside
	if not inside then
		stopEditing()
		drawer.Visible = false
	end
end
player:GetAttributeChangedSignal("InHouse"):Connect(onHouseChanged)
player:GetAttributeChangedSignal("Plot"):Connect(onHouseChanged)
player:GetAttributeChangedSignal("Money"):Connect(function()
	if drawer.Visible then
		drawerTitle.Text = "DECORAR   (" .. (player:GetAttribute("Money") or 0) .. " MC)   Toca un mueble de la casa para moverlo"
	end
end)
onHouseChanged()

----------------------------------------------------------------------
-- GATOS DE LA CASA (solo en este cliente): pasean y usan los muebles
----------------------------------------------------------------------
local houseCats = {}
local catFolder = new("Folder", { Name = "GatosDeCasa" }, workspace)
local EMOTE_FOR = { Sleep = "Sleep", Eat = "Eat", Drink = "Eat", Scratch = "Scratch", Play = "Play" }

local function clearHouseCats()
	for _, c in ipairs(houseCats) do
		c.model:Destroy()
	end
	houseCats = {}
end

local function currentInterior()
	local idx = player:GetAttribute("InHouse")
	if idx == nil then
		return nil
	end
	local folder = workspace:FindFirstChild("Interiores")
	return folder and folder:FindFirstChild("Interior" .. idx)
end

local function spawnHouseCats()
	clearHouseCats()
	local interior = currentInterior()
	if not interior then
		return
	end
	local ownerId = interior:GetAttribute("Owner") or 0
	local cats
	if ownerId == 0 then
		cats = Config.CatOrder
	else
		local owner = Players:GetPlayerByUserId(ownerId)
		cats = owner and csv("Unlocked", owner) or {}
		local playing = owner and owner:GetAttribute("Cat")
		for i = #cats, 1, -1 do
			if cats[i] == playing then
				table.remove(cats, i)
			end
		end
	end
	local o = origin(interior)
	local b = floorBounds(interior, 1)
	if not b then
		return
	end
	for i, id in ipairs(cats) do
		local def = Config.Cats[id]
		if def then
			local m = CatBuilder.build(def.look, { name = def.display, scale = 0.8, anchorRoot = true })
			local x = math.clamp(b.x0 + 4 + i * 3, b.x0 + 2, b.x1 - 2)
			local pos = Vector3.new(o.X + x, b.y, o.Z + (b.z0 + b.z1) / 2)
			CatBuilder.place(m, CFrame.new(pos))
			CollectionService:AddTag(m, "CurroCat")
			local bb = new("BillboardGui", { Size = UDim2.fromOffset(100, 22), StudsOffset = Vector3.new(0, 3.4, 0), MaxDistance = 40 }, m.PrimaryPart)
			label(bb, { Size = UDim2.fromScale(1, 1), Text = def.display, TextStrokeTransparency = 0.3 })
			m.Parent = catFolder
			table.insert(houseCats, { model = m, pos = pos, target = nil, wait = math.random() * 3, emoteT = 0, y = b.y })
		end
	end
end

local function pickTarget(cat, interior)
	local mf = interior:FindFirstChild("Muebles")
	local options = {}
	local b = floorBounds(interior, 1)
	for _, m in ipairs(mf and mf:GetChildren() or {}) do
		local act = m:GetAttribute("Interact")
		local base = m.PrimaryPart
		if base and b and math.abs(base.Position.Y - base.Size.Y / 2 - b.y) < 1.5 then
			local hasSeat = m:FindFirstChildWhichIsA("Seat", true) ~= nil
			if act or hasSeat then
				table.insert(options, { model = m, act = act or "Sit" })
			end
		end
	end
	if #options > 0 and math.random() < 0.75 then
		local pick = options[math.random(#options)]
		local base = pick.model.PrimaryPart
		local spot
		if pick.act == "Sleep" or pick.act == "Sit" then
			spot = base.Position
		else
			local half = base.Size.Z / 2 + 1.4
			spot = base.Position + base.CFrame.LookVector * half
		end
		cat.target = Vector3.new(spot.X, cat.y, spot.Z)
		cat.act = pick.act
		cat.face = base.Position
		cat.lift = (pick.act == "Sleep" or pick.act == "Sit") and math.min(base.Size.Y + 0.4, 3) or 0
	elseif b then
		local o = origin(interior)
		cat.target = Vector3.new(o.X + math.random() * (b.x1 - b.x0 - 4) + b.x0 + 2, cat.y, o.Z + math.random() * (b.z1 - b.z0 - 4) + b.z0 + 2)
		cat.act = nil
		cat.lift = 0
	end
end

RunService.Heartbeat:Connect(function(dt)
	if #houseCats == 0 then
		return
	end
	local interior = currentInterior()
	if not interior then
		clearHouseCats()
		return
	end
	for _, cat in ipairs(houseCats) do
		local m = cat.model
		if cat.emoteT > 0 then
			cat.emoteT -= dt
			if cat.emoteT <= 0 then
				m:SetAttribute("Emote", nil)
				cat.wait = 1 + math.random() * 2
				cat.target = nil
			end
		elseif cat.wait > 0 then
			cat.wait -= dt
			m:SetAttribute("FakeSpeed", 0)
		elseif not cat.target then
			pickTarget(cat, interior)
		else
			local to = Vector3.new(cat.target.X - cat.pos.X, 0, cat.target.Z - cat.pos.Z)
			if to.Magnitude < 0.4 then
				m:SetAttribute("FakeSpeed", 0)
				if cat.act then
					local look = Vector3.new(cat.face.X - cat.pos.X, 0, cat.face.Z - cat.pos.Z)
					local yawCF = look.Magnitude > 0.2 and CFrame.lookAt(Vector3.new(), look) or CFrame.new()
					CatBuilder.place(m, CFrame.new(cat.pos + Vector3.new(0, cat.lift or 0, 0)) * yawCF.Rotation)
					local emote = EMOTE_FOR[cat.act] or "Sit"
					m:SetAttribute("Emote", emote)
					cat.emoteT = emote == "Sleep" and (8 + math.random() * 8) or (4 + math.random() * 3)
				else
					cat.wait = 1 + math.random() * 3
					cat.target = nil
				end
			else
				local step = math.min(to.Magnitude, 7 * dt)
				local dir = to.Unit
				cat.pos += dir * step
				m:SetAttribute("FakeSpeed", 7)
				CatBuilder.place(m, CFrame.lookAt(cat.pos, cat.pos + dir))
			end
		end
	end
end)

player:GetAttributeChangedSignal("InHouse"):Connect(function()
	task.wait(0.5)
	spawnHouseCats()
end)
-- Si el dueno cambia la casa (equipar/colores) el interior se reconstruye: recolocamos los gatos
local interiores = workspace:WaitForChild("Interiores", 30)
if interiores then
	interiores.ChildAdded:Connect(function(child)
		task.wait(0.5)
		if child == currentInterior() then
			spawnHouseCats()
		end
	end)
end

print("[THE CURRO CATS] Casas y decoracion listas")
