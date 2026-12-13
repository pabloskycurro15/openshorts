-- THE CURRO CATS - Cliente
-- LocalScript en StarterPlayer > StarterPlayerScripts.
-- Portada, HUD movil, paneles (gatos, mapa, mochila, bailes, tiendas), animacion
-- procedural de los gatos, conduccion, correr, camara 1a/3a persona, trafico,
-- peatones, animales, clima y efectos.

local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local RunService = game:GetService("RunService")
local CollectionService = game:GetService("CollectionService")
local ContextActionService = game:GetService("ContextActionService")
local TweenService = game:GetService("TweenService")
local Lighting = game:GetService("Lighting")
local UserInputService = game:GetService("UserInputService")
local SoundService = game:GetService("SoundService")
local HttpService = game:GetService("HttpService")

local player = Players.LocalPlayer
local camera = workspace.CurrentCamera

-- Proteccion: si quedo una copia antigua de este LocalScript, solo corre una
if shared.CurroClientRunning then
	warn("[THE CURRO CATS] Hay DOS scripts CurroClient en StarterPlayerScripts. Borra el antiguo.")
	return
end
shared.CurroClientRunning = true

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
	return o
end

local function stroke(o, color, t)
	new("UIStroke", { Color = color or C(0, 0, 0), Thickness = t or 2, ApplyStrokeMode = Enum.ApplyStrokeMode.Border }, o)
	return o
end

local function label(parent, props)
	local l = new("TextLabel", {
		BackgroundTransparency = 1,
		Font = FONT,
		TextScaled = true,
		TextColor3 = C(255, 255, 255),
	}, parent)
	for k, v in pairs(props or {}) do
		l[k] = v
	end
	return l
end

local function button(parent, text, props, onClick)
	local b = new("TextButton", {
		Font = FONT,
		Text = text,
		TextScaled = true,
		TextColor3 = C(255, 255, 255),
		BackgroundColor3 = C(255, 120, 60),
		AutoButtonColor = true,
	}, parent)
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

local function csv(attr)
	local s = player:GetAttribute(attr) or ""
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

local function playSound(id, vol)
	local s = Instance.new("Sound")
	s.SoundId = id
	s.Volume = vol or 0.5
	s.Parent = SoundService
	s:Play()
	s.Ended:Connect(function()
		s:Destroy()
	end)
	task.delay(5, function()
		if s.Parent then
			s:Destroy()
		end
	end)
end

-- Vista 3D de un gato dentro de la interfaz
local function catViewport(parent, look, opts)
	opts = opts or {}
	local vf = new("ViewportFrame", {
		BackgroundTransparency = 1,
		Size = opts.size or UDim2.fromScale(1, 1),
		Position = opts.position or UDim2.new(),
		Ambient = C(190, 185, 180),
		LightColor = C(255, 250, 240),
		LightDirection = Vector3.new(-0.5, -1, -0.8),
	}, parent)
	local model = CatBuilder.build(look, { name = "Preview", accessories = opts.accessories })
	CatBuilder.place(model, CFrame.Angles(0, math.pi, 0))
	model.Parent = vf
	local cam = new("Camera", { FieldOfView = opts.fov or 40 }, vf)
	vf.CurrentCamera = cam
	if opts.headshot then
		local head = model:FindFirstChild("Head")
		local hp = head.Position
		cam.CFrame = CFrame.lookAt(hp + Vector3.new(0, 0.3, 4.2), hp)
	else
		cam.CFrame = CFrame.lookAt(Vector3.new(0, 3.6, 12), Vector3.new(0, 3.2, 0))
	end
	return vf, model
end

-- Vista 3D de un coche (concesionario y taller)
local function carViewport(parent, spec, mods, props)
	local vf = new("ViewportFrame", {
		BackgroundColor3 = C(235, 245, 255),
		Size = UDim2.fromScale(1, 1),
		Ambient = C(200, 200, 210),
		LightColor = C(255, 250, 240),
		LightDirection = Vector3.new(-0.4, -1, 0.6),
	}, parent)
	for k, v in pairs(props or {}) do
		vf[k] = v
	end
	corner(vf, 12)
	local car = CarBuilder.build(spec, CFrame.new(), { drivable = false, mods = mods })
	car.Parent = vf
	local cam = new("Camera", { FieldOfView = 38 }, vf)
	vf.CurrentCamera = cam
	local L = math.max(spec.length, 8)
	cam.CFrame = CFrame.lookAt(Vector3.new(L * 0.78, L * 0.38 + 2.5, -L * 0.82), Vector3.new(0, 1.8, 0))
	return vf, car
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

----------------------------------------------------------------------
-- Raiz de la interfaz (escala automatica para moviles y tablets)
----------------------------------------------------------------------
local gui = new("ScreenGui", { Name = "CurroHUD", ResetOnSpawn = false, ZIndexBehavior = Enum.ZIndexBehavior.Sibling, IgnoreGuiInset = false })
local uiScale = new("UIScale", {}, gui)
gui.Parent = player:WaitForChild("PlayerGui")

local function updateScale()
	local vp = camera.ViewportSize
	uiScale.Scale = math.clamp(math.min(vp.Y / 720, vp.X / 1100), 0.5, 1.25)
end
updateScale()
camera:GetPropertyChangedSignal("ViewportSize"):Connect(updateScale)

----------------------------------------------------------------------
-- PORTADA OFICIAL
----------------------------------------------------------------------
local cover = new("ScreenGui", { Name = "Portada", ResetOnSpawn = false, IgnoreGuiInset = true, DisplayOrder = 10 }, player.PlayerGui)
local sky = new("Frame", { Size = UDim2.fromScale(1, 1), BackgroundColor3 = C(255, 255, 255), BorderSizePixel = 0 }, cover)
new("UIGradient", {
	Rotation = 90,
	Color = ColorSequence.new({
		ColorSequenceKeypoint.new(0, C(255, 120, 80)),
		ColorSequenceKeypoint.new(0.45, C(255, 190, 110)),
		ColorSequenceKeypoint.new(1, C(120, 170, 230)),
	}),
}, sky)
local coverVF = new("ViewportFrame", {
	Size = UDim2.fromScale(1, 1),
	BackgroundTransparency = 1,
	Ambient = C(200, 180, 170),
	LightColor = C(255, 230, 200),
	LightDirection = Vector3.new(-0.6, -1, -0.7),
}, cover)
local coverCam = new("Camera", { FieldOfView = 45 }, coverVF)
coverVF.CurrentCamera = coverCam
do
	-- Ciudad de fondo
	local rng = Random.new(7)
	local function block(size, pos, color, mat)
		local p = new("Part", { Anchored = true, Size = size, CFrame = CFrame.new(pos), Color = color, Material = mat or Enum.Material.SmoothPlastic }, coverVF)
		return p
	end
	block(Vector3.new(400, 1, 60), Vector3.new(0, -0.5, -10), C(70, 70, 78))
	block(Vector3.new(400, 0.05, 0.6), Vector3.new(0, 0.02, -10), C(250, 210, 60))
	block(Vector3.new(400, 1, 30), Vector3.new(0, -0.45, 12), C(200, 196, 190))
	for i = 1, 30 do
		local x = rng:NextNumber(-120, 120)
		local z = rng:NextNumber(-140, -55)
		local h = rng:NextNumber(25, 110)
		local w = rng:NextNumber(10, 22)
		local cols = { C(80, 110, 160), C(110, 150, 190), C(60, 80, 120), C(150, 120, 170), C(90, 140, 170) }
		block(Vector3.new(w, h, w), Vector3.new(x, h / 2, z), cols[rng:NextInteger(1, #cols)], Enum.Material.Glass)
		for y = 6, h - 4, 7 do
			block(Vector3.new(w + 0.3, 0.6, w + 0.3), Vector3.new(x, y, z), C(255, 220, 150), Enum.Material.Neon)
		end
	end
	local car1 = CarBuilder.build(Config.Cars.Felino, CFrame.new(-11, 0, -14) * CFrame.Angles(0, math.rad(70), 0), { drivable = false })
	car1.Parent = coverVF
	local car2 = CarBuilder.build(Config.Cars.Pantera, CFrame.new(14, 0, -16) * CFrame.Angles(0, math.rad(-110), 0), { drivable = false, color = C(200, 30, 60) })
	car2.Parent = coverVF
	-- TODOS los gatos del juego posando; Milica y Nene en primer plano
	local spots = {
		Milica = { CFrame.new(-2.6, 0, 6), 1.4 },
		Nene = { CFrame.new(2.6, 0, 6), 1.3 },
	}
	local back = {}
	for _, id in ipairs(Config.CatOrder) do
		if id ~= "Milica" and id ~= "Nene" then
			table.insert(back, id)
		end
	end
	for i, id in ipairs(back) do
		local row = i <= 6 and 0 or 1
		local n = row == 0 and 6 or (#back - 6)
		local k = row == 0 and i or (i - 6)
		local x = (k - (n + 1) / 2) * (row == 0 and 5.2 or 5.6)
		local z = row == 0 and 0.5 or -5
		spots[id] = { CFrame.new(x, 0, z) * CFrame.Angles(0, math.rad(-x * 2.2), 0), row == 0 and 0.95 or 0.9 }
	end
	for id, sp in pairs(spots) do
		local m = CatBuilder.build(Config.Cats[id].look, { scale = sp[2], name = id, accessories = id == "Milica" and { "Gafas" } or nil })
		CatBuilder.place(m, sp[1] * CFrame.Angles(0, math.pi, 0))
		m.Parent = coverVF
	end
	coverCam.CFrame = CFrame.lookAt(Vector3.new(0, 5.5, 27), Vector3.new(0, 5.2, 0))
end
local title = label(cover, {
	Text = "THE CURRO CATS",
	Size = UDim2.fromScale(0.9, 0.2),
	Position = UDim2.fromScale(0.5, 0.03),
	AnchorPoint = Vector2.new(0.5, 0),
	TextColor3 = C(255, 255, 255),
})
new("UIStroke", { Color = C(60, 20, 10), Thickness = 5 }, title)
new("UIGradient", {
	Rotation = 90,
	Color = ColorSequence.new(C(255, 240, 120), C(255, 140, 40)),
}, title)
label(cover, {
	Text = "Milica  ·  Nene  ·  y " .. (#Config.CatOrder - 2) .. " gatos mas por descubrir",
	Size = UDim2.fromScale(0.8, 0.05),
	Position = UDim2.fromScale(0.5, 0.22),
	AnchorPoint = Vector2.new(0.5, 0),
	TextStrokeTransparency = 0.3,
})
-- Barra de carga
local loadBack = new("Frame", { Size = UDim2.fromScale(0.42, 0.035), Position = UDim2.fromScale(0.5, 0.86), AnchorPoint = Vector2.new(0.5, 0.5), BackgroundColor3 = C(40, 30, 60) }, cover)
corner(loadBack, 12)
stroke(loadBack, C(255, 255, 255), 3)
local loadFill = new("Frame", { Size = UDim2.fromScale(0, 1), BackgroundColor3 = C(255, 200, 60) }, loadBack)
corner(loadFill, 12)
local loadText = label(cover, { Text = "Cargando Curro City...", Size = UDim2.fromScale(0.5, 0.04), Position = UDim2.fromScale(0.5, 0.80), AnchorPoint = Vector2.new(0.5, 0.5), TextStrokeTransparency = 0.2 })
-- Botones EMPEZAR y TIENDA (aparecen al terminar de cargar)
local playBtn = button(cover, "EMPEZAR", {
	Size = UDim2.fromScale(0.24, 0.11),
	Position = UDim2.fromScale(0.36, 0.86),
	AnchorPoint = Vector2.new(0.5, 0.5),
	BackgroundColor3 = C(255, 90, 60),
	Visible = false,
})
stroke(playBtn, C(255, 255, 255), 4)
new("UISizeConstraint", { MinSize = Vector2.new(160, 50) }, playBtn)
local shopBtn = button(cover, "🛒 TIENDA", {
	Size = UDim2.fromScale(0.2, 0.11),
	Position = UDim2.fromScale(0.64, 0.86),
	AnchorPoint = Vector2.new(0.5, 0.5),
	BackgroundColor3 = C(80, 170, 255),
	Visible = false,
})
stroke(shopBtn, C(255, 255, 255), 4)
new("UISizeConstraint", { MinSize = Vector2.new(140, 50) }, shopBtn)
-- Elegir modo
local modeFrame = new("Frame", { Size = UDim2.fromScale(0.7, 0.34), Position = UDim2.fromScale(0.5, 0.7), AnchorPoint = Vector2.new(0.5, 0.5), BackgroundTransparency = 1, Visible = false }, cover)
local function modeCard(xs, title, desc, color)
	local b = button(modeFrame, "", { Size = UDim2.fromScale(0.47, 1), Position = UDim2.fromScale(xs, 0), BackgroundColor3 = color })
	stroke(b, C(255, 255, 255), 4)
	label(b, { Text = title, Size = UDim2.fromScale(0.92, 0.42), Position = UDim2.fromScale(0.04, 0.06), TextStrokeTransparency = 0 })
	label(b, { Text = desc, Size = UDim2.fromScale(0.92, 0.44), Position = UDim2.fromScale(0.04, 0.5), TextWrapped = true, Font = Enum.Font.GothamBold })
	return b
end
local storyCard = modeCard(0, "🎬 HISTORIA", "8 misiones de accion contra las Ratas Bandidas. Corta y emocionante!", C(255, 110, 70))
local onlineCard = modeCard(0.53, "🌍 ONLINE", "Compra gatos, mascotas, coches, motos, casas y garajes. Conquista territorios!", C(70, 150, 255))
local coverOpen = true
local coverT = 0
local coverConn = RunService.RenderStepped:Connect(function(dt)
	coverT += dt
	coverCam.CFrame = CFrame.lookAt(Vector3.new(math.sin(coverT * 0.3) * 3, 5.5 + math.sin(coverT * 0.5) * 0.4, 27), Vector3.new(0, 5.2, 0))
	playBtn.Rotation = math.sin(coverT * 3) * 2
end)
local openBus -- BindableEvent para abrir paneles (lo crea la botonera mas abajo)
local function closeCover(mode, panel)
	if not coverOpen then
		return
	end
	coverOpen = false
	coverConn:Disconnect()
	if mode then
		Action:FireServer("SetMode", mode)
	end
	TweenService:Create(sky, TweenInfo.new(0.5), { BackgroundTransparency = 1 }):Play()
	task.wait(0.15)
	cover:Destroy()
	if panel and openBus then
		task.wait(0.6)
		openBus:Fire(panel)
	end
end
playBtn.Activated:Connect(function()
	playBtn.Visible = false
	shopBtn.Visible = false
	modeFrame.Visible = true
end)
shopBtn.Activated:Connect(function()
	closeCover("Online", "Tienda")
end)
storyCard.Activated:Connect(function()
	closeCover("Historia", "Historia")
end)
onlineCard.Activated:Connect(function()
	closeCover("Online", nil)
end)
-- Carga: espera al mundo y al personaje mientras la barra avanza
task.spawn(function()
	local t0 = os.clock()
	local tips = { "Cargando Curro City...", "Despertando a los gatos...", "Llenando los cuencos...", "Abrillantando el MILICASH...", "Casi listo!" }
	while coverOpen do
		local ready = player.Character ~= nil and ReplicatedStorage:FindFirstChild("CurroRemotes") ~= nil
		local k = math.clamp((os.clock() - t0) / 2.5, 0, ready and 1 or 0.9)
		loadFill.Size = UDim2.fromScale(k, 1)
		loadText.Text = tips[math.clamp(math.floor(k * #tips) + 1, 1, #tips)]
		if k >= 1 then
			break
		end
		task.wait(0.05)
	end
	if coverOpen then
		loadBack.Visible = false
		loadText.Visible = false
		playBtn.Visible = true
		shopBtn.Visible = true
	end
end)

----------------------------------------------------------------------
-- HUD: MILICASH, nivel, supervivencia
----------------------------------------------------------------------
local statsPanel = new("Frame", {
	Size = UDim2.fromOffset(300, 236),
	Position = UDim2.fromOffset(10, 10),
	BackgroundColor3 = C(20, 22, 35),
	BackgroundTransparency = 0.25,
}, gui)
corner(statsPanel, 16)
stroke(statsPanel, C(255, 200, 80), 2)

-- Moneda MILICASH (dorada con una huella)
local bill = new("Frame", { Size = UDim2.fromOffset(84, 44), Position = UDim2.fromOffset(10, 10), BackgroundTransparency = 1 }, statsPanel)
local coinIcon = new("Frame", { Size = UDim2.fromOffset(42, 42), Position = UDim2.fromOffset(0, 1), BackgroundColor3 = C(255, 200, 50) }, bill)
corner(coinIcon, 21)
stroke(coinIcon, C(200, 130, 20), 3)
new("UIGradient", { Rotation = 45, Color = ColorSequence.new(C(255, 240, 150), C(240, 170, 30)) }, coinIcon)
label(coinIcon, { Text = "🐾", Size = UDim2.fromScale(0.8, 0.8), Position = UDim2.fromScale(0.1, 0.1) })
label(bill, { Text = "MC", Size = UDim2.fromOffset(38, 30), Position = UDim2.fromOffset(46, 7), TextColor3 = C(255, 220, 90) })
local moneyLabel = label(statsPanel, { Text = "0", Size = UDim2.fromOffset(190, 40), Position = UDim2.fromOffset(102, 12), TextXAlignment = Enum.TextXAlignment.Left, TextColor3 = C(255, 220, 90) })

local levelLabel = label(statsPanel, { Text = "Nivel 1", Size = UDim2.fromOffset(90, 22), Position = UDim2.fromOffset(10, 62), TextXAlignment = Enum.TextXAlignment.Left })
local xpBack = new("Frame", { Size = UDim2.fromOffset(186, 14), Position = UDim2.fromOffset(104, 66), BackgroundColor3 = C(60, 60, 80) }, statsPanel)
corner(xpBack, 7)
local xpFill = new("Frame", { Size = UDim2.fromScale(0, 1), BackgroundColor3 = C(120, 200, 255) }, xpBack)
corner(xpFill, 7)

local bars = {}
local barDefs = {
	{ "Health", "❤️ Salud", C(240, 70, 80) },
	{ "Hunger", "🍗 Hambre", C(250, 160, 60) },
	{ "Thirst", "💧 Sed", C(80, 170, 250) },
	{ "Energy", "⚡ Energia", C(250, 220, 60) },
	{ "Sleep", "💤 Sueno", C(170, 120, 240) },
}
for i, def in ipairs(barDefs) do
	local y = 92 + (i - 1) * 28
	label(statsPanel, { Text = def[2], Size = UDim2.fromOffset(96, 20), Position = UDim2.fromOffset(10, y), TextXAlignment = Enum.TextXAlignment.Left })
	local back = new("Frame", { Size = UDim2.fromOffset(186, 16), Position = UDim2.fromOffset(104, y + 2), BackgroundColor3 = C(60, 60, 80) }, statsPanel)
	corner(back, 8)
	local fill = new("Frame", { Size = UDim2.fromScale(1, 1), BackgroundColor3 = def[3] }, back)
	corner(fill, 8)
	bars[def[1]] = fill
end

-- Mision actual
local missionPanel = new("Frame", {
	Size = UDim2.fromOffset(300, 92),
	Position = UDim2.fromOffset(10, 254),
	BackgroundColor3 = C(20, 22, 35),
	BackgroundTransparency = 0.25,
}, gui)
corner(missionPanel, 16)
stroke(missionPanel, C(120, 200, 255), 2)
local missionTitle = label(missionPanel, { Text = "", Size = UDim2.new(1, -20, 0, 26), Position = UDim2.fromOffset(10, 6), TextXAlignment = Enum.TextXAlignment.Left, TextColor3 = C(255, 220, 90) })
local missionDesc = label(missionPanel, { Text = "", Size = UDim2.new(1, -20, 0, 52), Position = UDim2.fromOffset(10, 34), TextXAlignment = Enum.TextXAlignment.Left, TextYAlignment = Enum.TextYAlignment.Top, TextWrapped = true, Font = Enum.Font.GothamMedium })

-- Avisos, dialogos, temporizador, velocimetro
local toastFrame = new("Frame", { Size = UDim2.fromOffset(560, 44), Position = UDim2.new(0.5, 0, 0, 10), AnchorPoint = Vector2.new(0.5, 0), BackgroundColor3 = C(20, 22, 35), BackgroundTransparency = 0.15, Visible = false }, gui)
corner(toastFrame, 14)
local toastLabel = label(toastFrame, { Size = UDim2.new(1, -20, 1, -8), Position = UDim2.fromOffset(10, 4) })

local dialogFrame = new("TextButton", { Text = "", AutoButtonColor = false, Size = UDim2.fromOffset(660, 120), Position = UDim2.new(0.5, 0, 1, -150), AnchorPoint = Vector2.new(0.5, 1), BackgroundColor3 = C(255, 250, 240), Visible = false }, gui)
corner(dialogFrame, 16)
stroke(dialogFrame, C(60, 40, 30), 3)
local dialogName = label(dialogFrame, { Size = UDim2.new(1, -24, 0, 30), Position = UDim2.fromOffset(12, 6), TextXAlignment = Enum.TextXAlignment.Left, TextColor3 = C(220, 70, 60) })
local dialogText = label(dialogFrame, { Size = UDim2.new(1, -24, 0, 76), Position = UDim2.fromOffset(12, 38), TextXAlignment = Enum.TextXAlignment.Left, TextYAlignment = Enum.TextYAlignment.Top, TextWrapped = true, TextColor3 = C(40, 30, 30), Font = Enum.Font.GothamMedium })
dialogFrame.Activated:Connect(function()
	dialogFrame.Visible = false
end)

local timerLabel = label(gui, { Size = UDim2.fromOffset(140, 56), Position = UDim2.new(0.5, 0, 0, 62), AnchorPoint = Vector2.new(0.5, 0), Visible = false, TextColor3 = C(255, 90, 80), TextStrokeTransparency = 0 })
local speedLabel = label(gui, { Size = UDim2.fromOffset(200, 50), Position = UDim2.new(0.5, 0, 1, -12), AnchorPoint = Vector2.new(0.5, 1), Visible = false, TextStrokeTransparency = 0.2, Text = "0 km/h" })

local banner = label(gui, { Size = UDim2.fromOffset(760, 110), Position = UDim2.fromScale(0.5, 0.38), AnchorPoint = Vector2.new(0.5, 0.5), Visible = false, TextColor3 = C(255, 230, 90), TextStrokeTransparency = 0 })

local toastToken = 0
local function showToast(text, secs)
	toastToken += 1
	local my = toastToken
	toastLabel.Text = text
	toastFrame.Visible = true
	task.delay(secs or 4, function()
		if toastToken == my then
			toastFrame.Visible = false
		end
	end)
end

local bannerToken = 0
local function showBanner(text, color)
	bannerToken += 1
	local my = bannerToken
	banner.Text = text
	banner.TextColor3 = color or C(255, 230, 90)
	banner.Visible = true
	banner.TextTransparency = 0
	task.delay(3, function()
		if bannerToken == my then
			banner.Visible = false
		end
	end)
end

local dialogToken = 0
local function showDialog(name, text)
	dialogToken += 1
	local my = dialogToken
	dialogName.Text = name
	dialogText.Text = text
	dialogFrame.Visible = true
	task.delay(7, function()
		if dialogToken == my then
			dialogFrame.Visible = false
		end
	end)
end

local function refreshHUD()
	moneyLabel.Text = tostring(player:GetAttribute("Money") or 0)
	local lvl = player:GetAttribute("Level") or 1
	levelLabel.Text = "Nivel " .. lvl
	local need = Config.XPForLevel(lvl)
	xpFill.Size = UDim2.fromScale(math.clamp((player:GetAttribute("XP") or 0) / need, 0, 1), 1)
	for _, key in ipairs({ "Hunger", "Thirst", "Energy", "Sleep" }) do
		bars[key].Size = UDim2.fromScale(math.clamp((player:GetAttribute(key) or 100) / 100, 0, 1), 1)
	end
	local mi = player:GetAttribute("Mission") or 1
	local m = Config.Missions[mi]
	if player:GetAttribute("Mode") == "Historia" then
		local step = player:GetAttribute("StoryStep") or 1
		local sm = StoryConfig.Missions[math.min(step, #StoryConfig.Missions)]
		if player:GetAttribute("StoryActive") then
			local cur = StoryConfig.Missions[player:GetAttribute("StoryMission") or step]
			missionTitle.Text = "🎬 " .. (cur and cur.title or "")
			missionDesc.Text = player:GetAttribute("StoryObjective") or ""
		elseif step > #StoryConfig.Missions then
			missionTitle.Text = "🎬 HISTORIA COMPLETADA!"
			missionDesc.Text = "Eres el heroe de Curro City. Pasate al modo ONLINE (menu MODO)."
		else
			missionTitle.Text = "🎬 MISION " .. step .. ": " .. sm.title
			missionDesc.Text = "Abre MODO > Historia y pulsa JUGAR para empezar."
		end
	elseif m then
		missionTitle.Text = "MISION " .. mi .. ": " .. m.title
		local prog = ""
		if m.goal > 1 then
			prog = "  (" .. (player:GetAttribute("MissionProgress") or 0) .. "/" .. m.goal .. ")"
		end
		missionDesc.Text = m.desc .. prog
	else
		missionTitle.Text = "HISTORIA COMPLETADA"
		missionDesc.Text = "Explora Curro City, trabaja de repartidor y colecciona coches y accesorios."
	end
end
player.AttributeChanged:Connect(refreshHUD)
refreshHUD()

----------------------------------------------------------------------
-- Paneles
----------------------------------------------------------------------
local panels = {}
local function makePanel(name, titleText)
	local f = new("Frame", {
		Name = name,
		Size = UDim2.fromOffset(720, 460),
		Position = UDim2.fromScale(0.5, 0.5),
		AnchorPoint = Vector2.new(0.5, 0.5),
		BackgroundColor3 = C(25, 28, 45),
		Visible = false,
	}, gui)
	f:SetAttribute("CurroPanel", true)
	corner(f, 20)
	stroke(f, C(255, 200, 80), 3)
	label(f, { Text = titleText, Size = UDim2.new(1, -120, 0, 44), Position = UDim2.fromOffset(20, 10), TextXAlignment = Enum.TextXAlignment.Left, TextColor3 = C(255, 220, 90) })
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
	panels[name] = f
	return f, body
end

-- Cierra TODOS los paneles (tambien los de CurroHouses) para que nunca se solapen
local function closePanels()
	for _, p in ipairs(gui:GetChildren()) do
		if p:GetAttribute("CurroPanel") then
			p.Visible = false
		end
	end
end

local function openPanel(name)
	local p = panels[name]
	local was = p.Visible
	closePanels()
	p.Visible = not was
	return p.Visible
end

local function clear(body)
	for _, c in ipairs(body:GetChildren()) do
		if not c:IsA("UIGridLayout") and not c:IsA("UIListLayout") then
			c:Destroy()
		end
	end
end

------------------------------------------------ Panel de gatos
local catsPanel, catsBody = makePanel("Gatos", "LOS CURRO CATS")
new("UIGridLayout", { CellSize = UDim2.fromOffset(218, 330), CellPadding = UDim2.fromOffset(10, 10), SortOrder = Enum.SortOrder.LayoutOrder }, catsBody)
local function buildCats()
	clear(catsBody)
	local unlocked = csv("Unlocked")
	local current = player:GetAttribute("Cat")
	for i, id in ipairs(Config.CatOrder) do
		local cat = Config.Cats[id]
		local open = has(unlocked, id)
		local card = new("Frame", { LayoutOrder = i, BackgroundColor3 = id == current and C(70, 60, 30) or C(40, 44, 66) }, catsBody)
		corner(card, 14)
		local rar = Config.Rarity[cat.rarity or "Comun"]
		stroke(card, rar.color, 3)
		local vf = catViewport(card, cat.look, { size = UDim2.new(1, 0, 0, 150) })
		local _ = vf
		label(card, { Text = rar.name, Size = UDim2.fromOffset(110, 20), Position = UDim2.fromOffset(6, 4), TextColor3 = rar.color, TextXAlignment = Enum.TextXAlignment.Left, TextStrokeTransparency = 0.2 })
		if not open then
			label(card, { Text = "🔒", Size = UDim2.fromOffset(34, 34), Position = UDim2.new(1, -40, 0, 4) })
		end
		label(card, { Text = cat.display, Size = UDim2.new(1, -10, 0, 30), Position = UDim2.fromOffset(5, 150), TextColor3 = C(255, 220, 90) })
		label(card, { Text = cat.personality, Size = UDim2.new(1, -14, 0, 44), Position = UDim2.fromOffset(7, 182), TextWrapped = true, Font = Enum.Font.GothamMedium, TextColor3 = C(220, 220, 235) })
		label(card, { Text = cat.ability, Size = UDim2.new(1, -14, 0, 44), Position = UDim2.fromOffset(7, 228), TextWrapped = true, Font = Enum.Font.GothamBold, TextColor3 = C(140, 220, 255) })
		if id == current then
			label(card, { Text = "JUGANDO", Size = UDim2.new(1, -20, 0, 40), Position = UDim2.new(0, 10, 1, -48), TextColor3 = C(120, 255, 140) })
		elseif open then
			button(card, "Jugar con " .. cat.display, { Size = UDim2.new(1, -20, 0, 40), Position = UDim2.new(0, 10, 1, -48), BackgroundColor3 = C(60, 170, 90) }, function()
				Action:FireServer("SwitchCat", id)
				catsPanel.Visible = false
			end)
		elseif cat.price and not cat.storyReward and player:GetAttribute("Mode") == "Online" then
			button(card, "COMPRAR " .. cat.price .. " MC", { Size = UDim2.new(1, -20, 0, 40), Position = UDim2.new(0, 10, 1, -48), BackgroundColor3 = C(255, 120, 60) }, function()
				Action:FireServer("BuyCat", id)
				task.wait(0.6)
				if catsPanel.Visible then
					buildCats()
				end
			end)
		else
			local txt = cat.unlockText
			if cat.price and not cat.storyReward then
				txt = txt .. " o " .. cat.price .. " MC en modo Online"
			end
			label(card, { Text = txt, Size = UDim2.new(1, -20, 0, 40), Position = UDim2.new(0, 10, 1, -48), TextColor3 = C(255, 150, 120), TextWrapped = true })
		end
	end
end

------------------------------------------------ Mapa
local mapPanel, mapBody = makePanel("Mapa", "MAPA DE CURRO CITY")
mapBody.ScrollingEnabled = false
local MAP = { x0 = -1120, x1 = 560, z0 = -560, z1 = 760 }
local mapArea = new("Frame", { Size = UDim2.fromOffset(420, 330), Position = UDim2.new(0.5, -210, 0, 0), BackgroundColor3 = C(96, 168, 78), ClipsDescendants = true }, mapBody)
corner(mapArea, 10)
local function mapPos(v)
	return UDim2.fromScale((v.X - MAP.x0) / (MAP.x1 - MAP.x0), (v.Z - MAP.z0) / (MAP.z1 - MAP.z0))
end
local function mapRect(x0, z0, x1, z1, color)
	local a = mapPos(Vector3.new(x0, 0, z0))
	local b = mapPos(Vector3.new(x1, 0, z1))
	return new("Frame", { Position = a, Size = UDim2.fromScale(b.X.Scale - a.X.Scale, b.Y.Scale - a.Y.Scale), BackgroundColor3 = color, BorderSizePixel = 0 }, mapArea)
end
mapRect(-1120, 500, 560, 640, C(236, 216, 160))
mapRect(-1120, 640, 560, 760, C(40, 140, 190))
mapRect(-480, -480, -12, -12, C(215, 205, 225))
mapRect(12, -480, 468, -12, C(150, 215, 130))
mapRect(-480, 12, -12, 468, C(200, 190, 175))
mapRect(-1080, -480, -580, 468, C(190, 196, 210))
for _, c in ipairs({ -480, -240, 0, 240, 480 }) do
	mapRect(-1100, c - 8, 500, c + 8, C(60, 60, 66))
	mapRect(c - 8, -500, c + 8, 500, C(60, 60, 66))
end
for _, c in ipairs({ -720, -960 }) do
	mapRect(c - 8, -500, c + 8, 500, C(60, 60, 66))
end
local pois = {
	{ "Plaza", Vector3.new(-120, 0, -120) }, { "Centro", Vector3.new(-300, 0, -300) },
	{ "🐾 Casa Curro", Vector3.new(95, 0, -64) }, { "🏘️ Casas", Vector3.new(360, 0, -120) },
	{ "🏘️ Casas", Vector3.new(120, 0, -360) }, { "🏘️ Casas", Vector3.new(360, 0, -360) },
	{ "🏦 Banco", Vector3.new(-120, 0, -192) }, { "🏥 Hospital", Vector3.new(-360, 0, -60) },
	{ "🛒 Super", Vector3.new(-120, 0, 70) }, { "👗 Boutique", Vector3.new(-410, 0, 70) },
	{ "🔧 Taller", Vector3.new(-120, 0, 300) }, { "🚗 Coches", Vector3.new(-360, 0, 300) },
	{ "🌳 Parque", Vector3.new(120, 0, 120) }, { "Callejon", Vector3.new(360, 0, 120) },
	{ "🦁 Zoo", Vector3.new(120, 0, 360) }, { "🎡 Feria", Vector3.new(360, 0, 360) },
	{ "🍤 Chiringuito", Vector3.new(150, 0, 560) }, { "🏖️ Playa", Vector3.new(-250, 0, 570) },
	{ "🏙️ Torre Bigote", Vector3.new(-650, 0, -420) }, { "🏦 Gran Banco", Vector3.new(-580, 0, -290) },
	{ "🍕 Restaurantes", Vector3.new(-640, 0, -60) }, { "💇 Peluqueria", Vector3.new(-650, 0, 70) },
	{ "🏍️ Motos", Vector3.new(-600, 0, 190) }, { "🅿️ Garajes", Vector3.new(-600, 0, 290) },
	{ "🚔 Comisaria", Vector3.new(-820, 0, -300) }, { "♻️ Desguace", Vector3.new(-880, 0, -420) },
	{ "🎠 Carrusel", Vector3.new(-900, 0, 80) }, { "📦 Almacen", Vector3.new(-860, 0, 380) },
	{ "⚓ Puerto", Vector3.new(-1000, 0, 600) },

}
for _, poi in ipairs(pois) do
	local l = label(mapArea, { Text = poi[1], Size = UDim2.fromOffset(84, 16), AnchorPoint = Vector2.new(0.5, 0.5), Position = mapPos(poi[2]), TextStrokeTransparency = 0.2, ZIndex = 3 })
	l.TextColor3 = C(255, 255, 255)
end
local meDot = new("Frame", { Size = UDim2.fromOffset(12, 12), AnchorPoint = Vector2.new(0.5, 0.5), BackgroundColor3 = C(255, 40, 40), ZIndex = 5 }, mapArea)
corner(meDot, 6)
stroke(meDot, C(255, 255, 255), 2)
local wpDot = label(mapArea, { Text = "⭐", Size = UDim2.fromOffset(22, 22), AnchorPoint = Vector2.new(0.5, 0.5), Visible = false, ZIndex = 4 })

------------------------------------------------ Mochila / inventario
local invPanel, invBody = makePanel("Mochila", "MOCHILA, GARAJE Y VIVIENDA")
new("UIListLayout", { Padding = UDim.new(0, 8), SortOrder = Enum.SortOrder.LayoutOrder }, invBody)
local function row(parent, order, text, btnText, btnColor, onClick)
	local r = new("Frame", { LayoutOrder = order, Size = UDim2.new(1, -12, 0, 50), BackgroundColor3 = C(40, 44, 66) }, parent)
	corner(r, 10)
	label(r, { Text = text, Size = UDim2.new(1, -200, 1, -10), Position = UDim2.fromOffset(12, 5), TextXAlignment = Enum.TextXAlignment.Left })
	if btnText then
		button(r, btnText, { Size = UDim2.fromOffset(170, 40), Position = UDim2.new(1, -180, 0, 5), BackgroundColor3 = btnColor or C(60, 170, 90) }, onClick)
	end
	return r
end
local function header(parent, order, text)
	label(parent, { LayoutOrder = order, Text = text, Size = UDim2.new(1, -12, 0, 30), TextXAlignment = Enum.TextXAlignment.Left, TextColor3 = C(255, 200, 80) })
end
local function buildInventory()
	clear(invBody)
	local o = 0
	local function n()
		o += 1
		return o
	end
	header(invBody, n(), "ACCESORIOS")
	local accs = csv("Accessories")
	local eq = csv("Equipped")
	if #accs == 0 then
		row(invBody, n(), "Aun no tienes accesorios. Visita la Boutique Miau.")
	end
	for _, id in ipairs(accs) do
		local on = has(eq, id)
		row(invBody, n(), Config.Accessories[id].name, on and "Quitar" or "Ponerse", on and C(200, 80, 80) or C(60, 170, 90), function()
			Action:FireServer("Equip", id)
			task.wait(0.4)
			buildInventory()
		end)
	end
	header(invBody, n(), "MIS COCHES")
	local cars = csv("Cars")
	local active = player:GetAttribute("ActiveCar")
	if #cars == 0 then
		row(invBody, n(), "No tienes coche propio. Compra uno en Ruedas Felinas (los publicos son gratis).")
	end
	for _, id in ipairs(cars) do
		local spec = Config.Cars[id]
		if id == active then
			row(invBody, n(), "🚗 " .. spec.name .. " (en uso)" .. (player:GetAttribute("Turbo") and " TURBO" or ""), "Traer aqui", C(60, 120, 220), function()
				Action:FireServer("CallCar")
				invPanel.Visible = false
			end)
		else
			row(invBody, n(), "🚗 " .. spec.name, "Usar este", C(60, 170, 90), function()
				Action:FireServer("SetActiveCar", id)
				task.wait(0.4)
				buildInventory()
			end)
		end
	end
	header(invBody, n(), "VIVIENDA")
	row(invBody, n(), "🏠 Tu casa: " .. tostring(player:GetAttribute("HomeHouse") or "clasica") .. "  (abre el boton CASAS para comprar, equipar y decorar)")
	row(invBody, n(), "🐾 Casa Curro publica: visitala en el barrio residencial (mision 4).")
	header(invBody, n(), "ESTADISTICAS")
	row(invBody, n(), "Repartos completados: " .. (player:GetAttribute("Deliveries") or 0))
	row(invBody, n(), "Gatos desbloqueados: " .. #csv("Unlocked") .. " / 6")
	row(invBody, n(), "Volver a la Plaza de Milica", "Teletransporte", C(150, 90, 220), function()
		Action:FireServer("Respawn")
		invPanel.Visible = false
	end)
end

------------------------------------------------ Bailes / emociones
local emotePanel, emoteBody = makePanel("Bailes", "EMOCIONES")
new("UIGridLayout", { CellSize = UDim2.fromOffset(160, 90), CellPadding = UDim2.fromOffset(12, 12) }, emoteBody)
for _, e in ipairs({ { "💃 Bailar", "Dance" }, { "🪑 Sentarse", "Sit" }, { "😴 Dormir", "Sleep" }, { "👋 Saludar", "Wave" }, { "✋ Parar", false } }) do
	button(emoteBody, e[1], { BackgroundColor3 = C(120, 90, 220) }, function()
		Action:FireServer("Emote", e[2] or nil)
		emotePanel.Visible = false
	end)
end

------------------------------------------------ Tiendas
local shopPanel, shopBody = makePanel("Tienda", "TIENDA")
local shopTitle = shopPanel:FindFirstChildOfClass("TextLabel")
new("UIListLayout", { Padding = UDim.new(0, 8), SortOrder = Enum.SortOrder.LayoutOrder }, shopBody)
local currentShop
local function buildShop(id)
	currentShop = id
	clear(shopBody)
	local shop = Config.Shops[id]
	shopTitle.Text = shop.title .. "   (" .. (player:GetAttribute("Money") or 0) .. " MC)"
	local o = 0
	local function n()
		o += 1
		return o
	end
	local function buyBtn(itemId)
		return function()
			Action:FireServer("Buy", id, itemId)
			task.wait(0.5)
			if currentShop == id and shopPanel.Visible then
				buildShop(id)
			end
		end
	end
	if shop.kind and player:GetAttribute("Mode") ~= "Online" then
		row(shopBody, n(), "🔒 Esta tienda abre en el MODO ONLINE. Cambialo en el menu MODO (arriba).")
	end
	if id == "accesorios" then
		local owned = csv("Accessories")
		local eq = csv("Equipped")
		local lvl = player:GetAttribute("Level") or 1
		for _, aid in ipairs(Config.AccessoryOrder) do
			local a = Config.Accessories[aid]
			if has(owned, aid) then
				local on = has(eq, aid)
				row(shopBody, n(), a.name .. " (tuyo)", on and "Quitar" or "Ponerse", on and C(200, 80, 80) or C(60, 170, 90), function()
					Action:FireServer("Equip", aid)
					task.wait(0.5)
					buildShop(id)
				end)
			elseif lvl < a.level then
				row(shopBody, n(), a.name .. " - " .. a.price .. " MC  (nivel " .. a.level .. ")", "Bloqueado", C(90, 90, 100))
			else
				row(shopBody, n(), a.name .. " - " .. a.price .. " MC", "Comprar", nil, buyBtn(aid))
			end
		end
	elseif shop.kind == "car" then
		-- Concesionario (coches o motos): tarjetas con vista 3D
		local owned = csv("Cars")
		local active = player:GetAttribute("ActiveCar")
		row(shopBody, n(), "Todos los modelos del aparcamiento se pueden probar GRATIS.")
		local grid = new("Frame", { LayoutOrder = n(), Size = UDim2.new(1, -12, 0, 0), AutomaticSize = Enum.AutomaticSize.Y, BackgroundTransparency = 1 }, shopBody)
		new("UIGridLayout", { CellSize = UDim2.fromOffset(214, 262), CellPadding = UDim2.fromOffset(10, 10), SortOrder = Enum.SortOrder.LayoutOrder }, grid)
		for i, cid in ipairs(Config[shop.list or "CarOrder"]) do
			local sp = Config.Cars[cid]
			local card = new("Frame", { LayoutOrder = i, BackgroundColor3 = C(45, 50, 78) }, grid)
			corner(card, 14)
			stroke(card, has(owned, cid) and C(90, 220, 120) or C(255, 200, 80), 2)
			local holder = new("Frame", { Size = UDim2.new(1, -12, 0, 120), Position = UDim2.fromOffset(6, 6), BackgroundTransparency = 1 }, card)
			carViewport(holder, sp, nil)
			label(card, { Text = sp.name, Size = UDim2.new(1, -12, 0, 26), Position = UDim2.fromOffset(6, 130), TextColor3 = C(255, 220, 90) })
			label(card, { Text = sp.category .. "  |  Vel " .. sp.maxSpeed .. "  Acel " .. sp.accel, Size = UDim2.new(1, -12, 0, 18), Position = UDim2.fromOffset(6, 158), Font = Enum.Font.GothamMedium })
			local spdBack = new("Frame", { Size = UDim2.new(1, -24, 0, 10), Position = UDim2.fromOffset(12, 182), BackgroundColor3 = C(30, 30, 45) }, card)
			corner(spdBack, 5)
			corner(new("Frame", { Size = UDim2.fromScale(math.clamp(sp.maxSpeed / 145, 0.1, 1), 1), BackgroundColor3 = C(120, 200, 255) }, spdBack), 5)
			local txt, col = "COMPRAR  " .. sp.price .. " MC", C(255, 120, 60)
			if cid == active then
				txt, col = "EN USO", C(60, 120, 220)
			elseif has(owned, cid) then
				txt, col = "SELECCIONAR", C(60, 170, 90)
			end
			button(card, txt, { Size = UDim2.new(1, -16, 0, 50), Position = UDim2.new(0, 8, 1, -58), BackgroundColor3 = col }, buyBtn(cid))
		end
	elseif shop.kind == "salon" then
		-- Peluqueria: tintes y brillos con vista previa del gato
		local catId = player:GetAttribute("Cat") or "Milica"
		local cat = Config.Cats[catId]
		local dyes = decodeJSON("Dyes")
		local current = dyes[catId] or "Natural"
		local sparkles = has(csv("Sparkles"), catId)
		local top = new("Frame", { LayoutOrder = n(), Size = UDim2.new(1, -12, 0, 200), BackgroundColor3 = C(60, 40, 70) }, shopBody)
		corner(top, 14)
		local holder = new("Frame", { Size = UDim2.fromOffset(240, 190), Position = UDim2.fromOffset(6, 5), BackgroundTransparency = 1 }, top)
		local info = label(top, { Text = "", Size = UDim2.new(1, -262, 0, 110), Position = UDim2.fromOffset(256, 10), TextWrapped = true, TextXAlignment = Enum.TextXAlignment.Left, TextYAlignment = Enum.TextYAlignment.Top, Font = Enum.Font.GothamBold })
		local install = button(top, "Elige un color", { Size = UDim2.new(1, -268, 0, 60), Position = UDim2.new(0, 256, 1, -68), BackgroundColor3 = C(90, 90, 100) })
		local pick
		local function preview(dyeId)
			holder:ClearAllChildren()
			local color
			for _, dy in ipairs(Config.Dyes) do
				if dy.id == dyeId then
					color = dy.color
				end
			end
			catViewport(holder, CatBuilder.styled(cat.look, color, false), {})
			info.Text = cat.display .. "\nLook actual: " .. current .. (sparkles and " + brillos" or "")
			if pick and pick ~= current then
				local price = 0
				for _, dy in ipairs(Config.Dyes) do
					if dy.id == pick then
						price = dy.price
					end
				end
				install.Text = "TENIR: " .. pick .. (price > 0 and ("  (" .. price .. " MC)") or "  (gratis)")
				install.BackgroundColor3 = C(255, 90, 170)
			else
				install.Text = "Elige un color"
				install.BackgroundColor3 = C(90, 90, 100)
			end
		end
		install.Activated:Connect(function()
			if pick and pick ~= current then
				Action:FireServer("Buy", id, "Dye:" .. pick)
				task.wait(0.8)
				if currentShop == id and shopPanel.Visible then
					buildShop(id)
				end
			end
		end)
		header(shopBody, n(), "🎨 TINTES DE PELO (para el gato que llevas)")
		local strip = new("Frame", { LayoutOrder = n(), Size = UDim2.new(1, -12, 0, 0), AutomaticSize = Enum.AutomaticSize.Y, BackgroundTransparency = 1 }, shopBody)
		new("UIGridLayout", { CellSize = UDim2.fromOffset(120, 54), CellPadding = UDim2.fromOffset(8, 8), SortOrder = Enum.SortOrder.LayoutOrder }, strip)
		for oi, dy in ipairs(Config.Dyes) do
			local b = button(strip, dy.id .. (dy.price > 0 and ("\n" .. dy.price .. " MC") or ""), { LayoutOrder = oi, BackgroundColor3 = dy.color or C(150, 130, 110), TextStrokeTransparency = 0 }, function()
				pick = dy.id
				preview(dy.id)
			end)
			stroke(b, dy.id == current and C(90, 220, 120) or C(30, 30, 40), 3)
		end
		header(shopBody, n(), "✨ BRILLOS MAGICOS")
		row(shopBody, n(), sparkles and "Tu gato ya brilla" or ("Brillos para " .. cat.display .. " - " .. Config.SparklePrice .. " MC"), sparkles and "Quitar" or "Comprar", sparkles and C(200, 80, 80) or nil, function()
			Action:FireServer("Buy", id, "Sparkle")
			task.wait(0.8)
			if currentShop == id and shopPanel.Visible then
				buildShop(id)
			end
		end)
		preview(current)
	elseif shop.kind == "tuning" then
		-- Taller de tuneo: vista previa + categorias. Nada se cobra hasta pulsar INSTALAR.
		local active = player:GetAttribute("ActiveCar")
		local sp = active and Config.Cars[active]
		if not sp or not has(csv("Cars"), active) then
			row(shopBody, n(), "Necesitas un coche propio. Compra uno en el concesionario Ruedas Felinas.")
			return
		end
		local current = decodeJSON("CarMods")[active] or {}
		local preview = table.clone(current)
		local pending
		local top = new("Frame", { LayoutOrder = n(), Size = UDim2.new(1, -12, 0, 190), BackgroundColor3 = C(40, 44, 66) }, shopBody)
		corner(top, 14)
		local holder = new("Frame", { Size = UDim2.fromOffset(330, 176), Position = UDim2.fromOffset(7, 7), BackgroundTransparency = 1 }, top)
		local info = label(top, { Text = "", Size = UDim2.new(1, -356, 0, 90), Position = UDim2.fromOffset(346, 8), TextWrapped = true, TextXAlignment = Enum.TextXAlignment.Left, TextYAlignment = Enum.TextYAlignment.Top, Font = Enum.Font.GothamMedium })
		local install = button(top, "Elige una mejora", { Size = UDim2.new(1, -356, 0, 64), Position = UDim2.new(0, 346, 1, -72), BackgroundColor3 = C(90, 90, 100) })
		local optionButtons = {}
		local defaults = {}
		for _, m in ipairs(Config.CarMods) do
			defaults[m.key] = m.options[1]
		end
		local function refreshPreview()
			holder:ClearAllChildren()
			carViewport(holder, sp, preview)
			local parts = {}
			for _, m in ipairs(Config.CarMods) do
				local v = current[m.key] or m.options[1]
				if v ~= m.options[1] then
					table.insert(parts, m.icon .. " " .. v)
				end
			end
			info.Text = sp.name .. "\nTuneo actual: " .. (#parts > 0 and table.concat(parts, "  ") or "de serie")
			if pending then
				local price = (pending.value == pending.mod.options[1]) and 0 or pending.mod.price
				install.Text = "INSTALAR " .. pending.mod.name .. ": " .. pending.value .. (price > 0 and ("  (" .. price .. " MC)") or "  (gratis)")
				install.BackgroundColor3 = C(255, 120, 60)
			else
				install.Text = "Elige una mejora"
				install.BackgroundColor3 = C(90, 90, 100)
			end
			for key, list in pairs(optionButtons) do
				for value, b in pairs(list) do
					local isCur = (current[key] or defaults[key]) == value
					local sel = (preview[key] or defaults[key]) == value
					b.BackgroundTransparency = sel and 0 or 0.35
					local st = b:FindFirstChildOfClass("UIStroke")
					if st then
						st.Color = isCur and C(90, 220, 120) or (sel and C(255, 255, 255) or C(30, 30, 40))
					end
				end
			end
		end
		install.Activated:Connect(function()
			if not pending then
				return
			end
			Action:FireServer("Buy", "taller", "Mod:" .. pending.mod.key .. ":" .. pending.value)
			pending = nil
			task.wait(0.6)
			if currentShop == id and shopPanel.Visible then
				buildShop(id)
			end
		end)
		for _, m in ipairs(Config.CarMods) do
			header(shopBody, n(), m.icon .. " " .. string.upper(m.name) .. "   (" .. m.price .. " MC)")
			local strip = new("ScrollingFrame", { LayoutOrder = n(), Size = UDim2.new(1, -12, 0, 62), BackgroundTransparency = 1, BorderSizePixel = 0, ScrollBarThickness = 6, ScrollingDirection = Enum.ScrollingDirection.X, AutomaticCanvasSize = Enum.AutomaticSize.X, CanvasSize = UDim2.new() }, shopBody)
			new("UIListLayout", { FillDirection = Enum.FillDirection.Horizontal, Padding = UDim.new(0, 8), SortOrder = Enum.SortOrder.LayoutOrder }, strip)
			optionButtons[m.key] = {}
			for oi, opt in ipairs(m.options) do
				local bg = C(80, 90, 140)
				if m.key == "paint" then
					for _, pc in ipairs(Config.PaintColors) do
						if pc.id == opt then
							bg = pc.color
						end
					end
				elseif m.key == "neon" and Config.NeonColors[opt] then
					bg = Config.NeonColors[opt]
				end
				local b = button(strip, opt, { LayoutOrder = oi, Size = UDim2.fromOffset(118, 52), BackgroundColor3 = bg, TextStrokeTransparency = 0 }, function()
					preview = table.clone(current)
					preview[m.key] = opt
					if (current[m.key] or m.options[1]) == opt then
						pending = nil
					else
						pending = { mod = m, value = opt }
					end
					refreshPreview()
				end)
				stroke(b, C(30, 30, 40), 3)
				optionButtons[m.key][opt] = b
			end
		end
		refreshPreview()
	else
		for _, item in ipairs(shop.items) do
			row(shopBody, n(), item.label .. " (" .. item.desc .. ") - " .. item.price .. " MC", "Comprar", nil, buyBtn(item.id))
		end
	end
end
player:GetAttributeChangedSignal("Money"):Connect(function()
	if shopPanel.Visible and currentShop then
		shopTitle.Text = Config.Shops[currentShop].title .. "   (" .. (player:GetAttribute("Money") or 0) .. " MC)"
	end
end)

----------------------------------------------------------------------
-- Botonera lateral (pensada para el pulgar en movil)
----------------------------------------------------------------------
local firstPerson = false
local side = new("Frame", { Name = "SideButtons", Size = UDim2.fromOffset(76, 500), Position = UDim2.new(1, -10, 0, 10), AnchorPoint = Vector2.new(1, 0), BackgroundTransparency = 1 }, gui)
new("UIListLayout", { Padding = UDim.new(0, 8), SortOrder = Enum.SortOrder.LayoutOrder }, side)
local sideOrder = 0
local function sideButton(icon, caption, color, onClick, menu)
	sideOrder += 10
	local b = button(side, "", { Size = UDim2.fromOffset(76, 74), BackgroundColor3 = color, LayoutOrder = sideOrder }, onClick)
	b:SetAttribute("Menu", menu or "MAS")
	stroke(b, C(255, 255, 255), 2)
	label(b, { Text = icon, Size = UDim2.new(1, 0, 0, 40), Position = UDim2.fromOffset(0, 2) })
	local cap = label(b, { Text = caption, Size = UDim2.new(1, 0, 0, 20), Position = UDim2.new(0, 0, 1, -24) })
	return b, cap
end
sideButton("🐱", "Gatos", C(255, 120, 60), function()
	buildCats()
	openPanel("Gatos")
end, "MIGATO")
sideButton("🗺️", "Mapa", C(60, 150, 220), function()
	openPanel("Mapa")
end, "CIUDAD")
sideButton("🎒", "Mochila", C(70, 170, 100), function()
	buildInventory()
	openPanel("Mochila")
end, "MIGATO")
sideButton("💃", "Bailes", C(150, 90, 220), function()
	openPanel("Bailes")
end, "MIGATO")

-- Bus para que otros scripts (menu, tienda, historia) abran paneles de este
openBus = new("BindableEvent", { Name = "CurroOpen" }, gui)
openBus.Event:Connect(function(name)
	if name == "Gatos" then
		buildCats()
		closePanels()
		panels.Gatos.Visible = true
	elseif name == "Mapa" or name == "Bailes" then
		closePanels()
		panels[name].Visible = true
	elseif name == "Mochila" then
		buildInventory()
		closePanels()
		panels.Mochila.Visible = true
	elseif type(name) == "string" and string.sub(name, 1, 5) == "Shop:" then
		local sid = string.sub(name, 6)
		if Config.Shops[sid] then
			buildShop(sid)
			closePanels()
			shopPanel.Visible = true
		end
	end
end)
local waypointBus = new("BindableEvent", { Name = "CurroWaypoint" }, gui)
local camCaption
_, camCaption = sideButton("🎥", "3a pers.", C(80, 80, 110), function()
	firstPerson = not firstPerson
	if firstPerson then
		player.CameraMode = Enum.CameraMode.LockFirstPerson
	else
		player.CameraMode = Enum.CameraMode.Classic
		player.CameraMinZoomDistance = 6
		task.delay(0.3, function()
			player.CameraMinZoomDistance = 0.5
		end)
	end
	camCaption.Text = firstPerson and "1a pers." or "3a pers."
end, "AJUSTES")
player.CameraMaxZoomDistance = 60

----------------------------------------------------------------------
-- Correr (boton tactil + Shift)
----------------------------------------------------------------------
local running = false
local function runAction(_, state, input)
	if input and input.UserInputType == Enum.UserInputType.Touch then
		if state == Enum.UserInputState.Begin then
			running = not running
			ContextActionService:SetTitle("CurroRun", running and "ANDAR" or "CORRER")
		end
	else
		running = state == Enum.UserInputState.Begin
	end
	return Enum.ContextActionResult.Sink
end
ContextActionService:BindAction("CurroRun", runAction, true, Enum.KeyCode.LeftShift, Enum.KeyCode.ButtonL3)
ContextActionService:SetTitle("CurroRun", "CORRER")
ContextActionService:SetPosition("CurroRun", UDim2.new(1, -190, 1, -110))

----------------------------------------------------------------------
-- Animacion procedural de todos los gatos
----------------------------------------------------------------------
local animState = setmetatable({}, { __mode = "k" })
local localCats = {}

local function getMotors(model)
	local st = animState[model]
	if st then
		return st
	end
	local hrp = model:FindFirstChild("HumanoidRootPart")
	local body = model:FindFirstChild("Body")
	if not hrp or not body then
		return nil
	end
	st = {
		phase = math.random() * 6,
		Root = hrp:FindFirstChild("Root"),
		Neck = body:FindFirstChild("Neck"),
		HipL = body:FindFirstChild("HipL"),
		HipR = body:FindFirstChild("HipR"),
		ShoulderL = body:FindFirstChild("ShoulderL"),
		ShoulderR = body:FindFirstChild("ShoulderR"),
		TailJoint = body:FindFirstChild("TailJoint"),
		offset = math.random() * 10,
	}
	animState[model] = st
	return st
end

local A = CFrame.Angles
local function animateCat(model, dt, t)
	local st = getMotors(model)
	if not st or not st.Root then
		return
	end
	local hrp = model.PrimaryPart
	if not hrp then
		return
	end
	t = t + st.offset
	local S = model:GetAttribute("CatScale") or 1
	local hum = model:FindFirstChildOfClass("Humanoid")
	local speed = model:GetAttribute("FakeSpeed")
	if not speed then
		local v = hrp.AssemblyLinearVelocity
		speed = Vector3.new(v.X, 0, v.Z).Magnitude
	end
	local emote = model:GetAttribute("Emote")
	local sitting = hum and hum.Sit
	local airborne = hum and not sitting and hum.FloorMaterial == Enum.Material.Air
	if hum and hum.SeatPart then
		speed = 0
	end
	st.phase += dt * (3 + speed * 0.42)
	local s = math.min(speed / 16, 1.5)
	local sw = math.sin(st.phase)

	local root = CFrame.new(0, math.abs(math.cos(st.phase)) * 0.18 * s * S, 0) * A(-0.1 * s, 0, 0)
	local hipL, hipR = A(sw * 0.75 * s, 0, 0), A(-sw * 0.75 * s, 0, 0)
	local shL, shR = A(-sw * 0.6 * s, 0, 0.05), A(sw * 0.6 * s, 0, -0.05)
	local neck = A(0.05 * math.sin(t * 1.3), 0.15 * math.sin(t * 0.6), 0)
	local tail = A(0.15 * math.sin(t * 2.1), 0.4 * math.sin(t * 1.7), 0)

	if airborne then
		hipL, hipR = A(0.5, 0, 0), A(-0.2, 0, 0)
		shL, shR = A(2.5, 0, 0.3), A(2.5, 0, -0.3)
		tail = A(0.6, 0, 0)
	end
	if sitting or emote == "Sit" then
		root = CFrame.new(0, -0.85 * S, 0) * A(-0.05, 0, 0)
		hipL, hipR = A(1.45, 0, 0.12), A(1.45, 0, -0.12)
		shL, shR = A(0.5, 0, 0.1), A(0.5, 0, -0.1)
	end
	if emote == "Sleep" then
		local h = model:GetAttribute("HrpHeight") or 2.7
		root = CFrame.new(0, -(h - 1.0 * S), 0) * A(0, 0, math.pi / 2)
		hipL, hipR = A(1.3, 0, 0), A(1.1, 0, 0)
		shL, shR = A(1.0, 0, 0), A(1.2, 0, 0)
		neck = A(-0.2, 0, -0.3 + math.sin(t * 1.2) * 0.04)
		tail = A(-0.6, 0.8, 0)
	elseif emote == "Dance" then
		root = CFrame.new(0, math.abs(math.sin(t * 8)) * 0.4 * S, 0) * A(0, math.sin(t * 4) * 0.6, math.sin(t * 8) * 0.15)
		shL, shR = A(2.6 + math.sin(t * 8) * 0.4, 0, 0.5), A(2.6 - math.sin(t * 8) * 0.4, 0, -0.5)
		hipL, hipR = A(math.sin(t * 8) * 0.4, 0, 0), A(-math.sin(t * 8) * 0.4, 0, 0)
		neck = A(0, 0, math.sin(t * 8) * 0.25)
		tail = A(0.3, math.sin(t * 10) * 0.8, 0)
	elseif emote == "Wave" then
		shR = A(2.8, 0, -0.2 + math.sin(t * 10) * 0.45)
		neck = A(0.1, -0.2, 0.15)
	elseif emote == "Eat" then
		neck = A(-0.35 + math.sin(t * 14) * 0.15, 0, 0)
		shL, shR = A(1.3, 0, -0.3), A(1.3, 0, 0.3)
	elseif emote == "Scratch" then
		-- Rascar: de pie, estirado, alternando las zarpas
		root = CFrame.new(0, 0.25 * S, 0) * A(0.25, 0, 0)
		shL = A(2.7 + math.sin(t * 14) * 0.35, 0, 0.15)
		shR = A(2.7 - math.sin(t * 14) * 0.35, 0, -0.15)
		hipL, hipR = A(-0.2, 0, 0), A(-0.2, 0, 0)
		neck = A(0.25, 0, 0)
		tail = A(0.5, math.sin(t * 3) * 0.5, 0)
	elseif emote == "Play" then
		-- Jugar: saltitos y zarpazos a la pelota
		root = CFrame.new(0, math.abs(math.sin(t * 7)) * 0.5 * S, 0) * A(-0.2, math.sin(t * 3) * 0.4, 0)
		shR = A(1.4 + math.sin(t * 14) * 0.9, 0, -0.2)
		shL = A(0.9 - math.sin(t * 14) * 0.5, 0, 0.2)
		neck = A(-0.25, math.sin(t * 3) * 0.3, 0)
		tail = A(0.4, math.sin(t * 16) * 0.9, 0)
	end

	local alpha = 1 - math.exp(-dt * 12)
	st.Root.Transform = st.Root.Transform:Lerp(root, alpha)
	if st.Neck then
		st.Neck.Transform = st.Neck.Transform:Lerp(neck, alpha)
	end
	if st.HipL then
		st.HipL.Transform = st.HipL.Transform:Lerp(hipL, alpha)
		st.HipR.Transform = st.HipR.Transform:Lerp(hipR, alpha)
	end
	if st.ShoulderL then
		st.ShoulderL.Transform = st.ShoulderL.Transform:Lerp(shL, alpha)
		st.ShoulderR.Transform = st.ShoulderR.Transform:Lerp(shR, alpha)
	end
	if st.TailJoint then
		st.TailJoint.Transform = st.TailJoint.Transform:Lerp(tail, alpha)
	end
end

RunService.Stepped:Connect(function(t, dt)
	for _, model in ipairs(CollectionService:GetTagged("CurroCat")) do
		if model:IsDescendantOf(workspace) then
			animateCat(model, dt, t)
		end
	end
	for _, model in ipairs(localCats) do
		animateCat(model, dt, t)
	end
end)

----------------------------------------------------------------------
-- Velocidad, correr, primera persona y conduccion
----------------------------------------------------------------------
local drive = { car = nil, speed = 0, nitroT = 0, nitroCD = 0, hopCD = 0 }

local function nitroAction(_, state)
	if state ~= Enum.UserInputState.Begin then
		return Enum.ContextActionResult.Pass
	end
	local car = drive.car
	if car and car:GetAttribute("Nitro") and drive.nitroCD <= 0 then
		drive.nitroT = 2.5
		drive.nitroCD = 7
		local chassis = car:FindFirstChild("Chassis")
		if chassis then
			local fire = new("Fire", { Size = 4, Heat = 12, Color = C(80, 160, 255), SecondaryColor = C(255, 255, 255) }, chassis)
			task.delay(2.5, function()
				fire:Destroy()
			end)
		end
	end
	return Enum.ContextActionResult.Sink
end

local function hopAction(_, state)
	if state ~= Enum.UserInputState.Begin then
		return Enum.ContextActionResult.Pass
	end
	local car = drive.car
	local chassis = car and car:FindFirstChild("Chassis")
	if chassis and car:GetAttribute("Hydraulics") and drive.hopCD <= 0 and math.abs(chassis.AssemblyLinearVelocity.Y) < 3 then
		drive.hopCD = 1.2
		chassis:ApplyImpulse(Vector3.new(0, chassis.AssemblyMass * 38, 0))
	end
	return Enum.ContextActionResult.Sink
end

local function sirenAction(_, state)
	if state == Enum.UserInputState.Begin then
		Action:FireServer("ToggleSiren")
	end
	return Enum.ContextActionResult.Sink
end

local function bindCarActions(car)
	if car:GetAttribute("Nitro") then
		ContextActionService:BindAction("CurroNitro", nitroAction, true, Enum.KeyCode.Q, Enum.KeyCode.ButtonR1)
		ContextActionService:SetTitle("CurroNitro", "NITRO")
		ContextActionService:SetPosition("CurroNitro", UDim2.new(1, -300, 1, -110))
	end
	if car:GetAttribute("Hydraulics") then
		ContextActionService:BindAction("CurroHop", hopAction, true, Enum.KeyCode.X, Enum.KeyCode.ButtonX)
		ContextActionService:SetTitle("CurroHop", "SALTO")
		ContextActionService:SetPosition("CurroHop", UDim2.new(1, -300, 1, -200))
	end
	if car:GetAttribute("Siren") ~= nil and car:GetAttribute("Owner") == player.UserId then
		ContextActionService:BindAction("CurroSiren", sirenAction, true, Enum.KeyCode.H)
		ContextActionService:SetTitle("CurroSiren", "SIRENA")
		ContextActionService:SetPosition("CurroSiren", UDim2.new(1, -190, 1, -200))
	end
end

local function unbindCarActions()
	ContextActionService:UnbindAction("CurroNitro")
	ContextActionService:UnbindAction("CurroHop")
	ContextActionService:UnbindAction("CurroSiren")
end

RunService.Heartbeat:Connect(function(dt)
	local char = player.Character
	local hum = char and char:FindFirstChildOfClass("Humanoid")
	if not hum then
		return
	end
	local catId = player:GetAttribute("Cat") or "Milica"
	local stats = Config.Cats[catId].stats
	local energy = player:GetAttribute("Energy") or 100
	local sleep = player:GetAttribute("Sleep") or 100
	local walk = stats.walk * (sleep < 15 and 0.7 or 1)
	if running and energy > 3 then
		hum.WalkSpeed = stats.run
	else
		hum.WalkSpeed = walk
	end
	bars.Health.Size = UDim2.fromScale(math.clamp(hum.Health / hum.MaxHealth, 0, 1), 1)

	if firstPerson then
		for _, d in ipairs(char:GetDescendants()) do
			if d:IsA("BasePart") then
				d.LocalTransparencyModifier = 1
			end
		end
	end

	-- Conduccion arcade (el cliente es dueno fisico del coche que conduce)
	local seat = hum.SeatPart
	if seat and seat:IsA("VehicleSeat") then
		local car = seat.Parent
		local chassis = car:FindFirstChild("Chassis")
		local lv = chassis and chassis:FindFirstChild("Drive")
		local av = chassis and chassis:FindFirstChild("Turn")
		if lv and av then
			local look = chassis.CFrame.LookVector
			local flatLook = Vector3.new(look.X, 0, look.Z)
			if flatLook.Magnitude < 0.1 then
				flatLook = Vector3.new(0, 0, -1)
			end
			flatLook = flatLook.Unit
			local actual = flatLook:Dot(chassis.AssemblyLinearVelocity)
			if drive.car ~= car then
				unbindCarActions()
				drive.car = car
				drive.speed = actual
				bindCarActions(car)
				if car:GetAttribute("Nitro") or car:GetAttribute("Hydraulics") then
					showToast("Tuneo listo: " .. (car:GetAttribute("Nitro") and "NITRO (Q) " or "") .. (car:GetAttribute("Hydraulics") and "SALTO hidraulico (X)" or ""), 4)
				end
			end
			drive.nitroCD = math.max(0, drive.nitroCD - dt)
			drive.hopCD = math.max(0, drive.hopCD - dt)
			local maxS = car:GetAttribute("MaxSpeed") or 80
			local acc = car:GetAttribute("Accel") or 30
			if drive.nitroT > 0 then
				drive.nitroT -= dt
				maxS *= 1.5
				acc *= 3
			end
			local turnRate = car:GetAttribute("TurnRate") or 2.2
			local thr = seat.ThrottleFloat
			local steer = seat.SteerFloat
			if thr > 0.05 then
				if drive.speed < 0 then
					drive.speed += acc * 2.5 * dt
				else
					drive.speed += acc * thr * dt
				end
			elseif thr < -0.05 then
				if drive.speed > 0 then
					drive.speed -= acc * 2.5 * dt
				else
					drive.speed += acc * thr * 0.6 * dt
				end
			else
				local decel = math.min(math.abs(drive.speed), 15 * dt)
				drive.speed -= math.sign(drive.speed) * decel
			end
			drive.speed = math.clamp(drive.speed, -maxS * 0.4, maxS)
			if math.abs(actual) + 14 < math.abs(drive.speed) then
				drive.speed = actual + math.sign(drive.speed) * 14
			end
			local v = flatLook * drive.speed
			lv.PlaneVelocity = Vector2.new(v.X, v.Z)
			local grip = math.clamp(math.abs(drive.speed) / 12, 0, 1)
			local dir = drive.speed >= 0 and 1 or -1
			av.AngularVelocity = Vector3.new(0, -steer * turnRate * grip * dir, 0)
			speedLabel.Visible = true
			speedLabel.Text = math.floor(math.abs(drive.speed) * 1.2) .. " km/h"
		end
	else
		if drive.car then
			unbindCarActions()
		end
		drive.car = nil
		drive.nitroT = 0
		speedLabel.Visible = false
	end
end)

----------------------------------------------------------------------
-- Baliza de objetivo (waypoint)
----------------------------------------------------------------------
local beam = new("Part", {
	Name = "CurroWaypoint",
	Anchored = true,
	CanCollide = false,
	CanQuery = false,
	CanTouch = false,
	Shape = Enum.PartType.Cylinder,
	Size = Vector3.new(400, 4, 4),
	Material = Enum.Material.Neon,
	Color = C(255, 220, 60),
	Transparency = 0.45,
})
local beamGui = new("BillboardGui", { Size = UDim2.fromOffset(220, 60), AlwaysOnTop = true, StudsOffset = Vector3.new(0, -180, 0) }, beam)
local beamLabel = label(beamGui, { Size = UDim2.fromScale(1, 1), TextStrokeTransparency = 0, Text = "" })
local waypointPos, waypointName

local function setWaypoint(pos, name)
	waypointPos, waypointName = pos, name
	if pos then
		beam.CFrame = CFrame.new(pos + Vector3.new(0, 200, 0)) * CFrame.Angles(0, 0, math.rad(90))
		beam.Parent = workspace
		wpDot.Visible = true
		wpDot.Position = mapPos(pos)
	else
		beam.Parent = nil
		wpDot.Visible = false
	end
end
waypointBus.Event:Connect(setWaypoint)

RunService.RenderStepped:Connect(function()
	local char = player.Character
	local hrp = char and char:FindFirstChild("HumanoidRootPart")
	if waypointPos and hrp then
		local d = (Vector3.new(hrp.Position.X, 0, hrp.Position.Z) - Vector3.new(waypointPos.X, 0, waypointPos.Z)).Magnitude
		beamLabel.Text = (waypointName or "Objetivo") .. "\n" .. math.floor(d) .. " m"
	end
	if hrp and mapPanel.Visible then
		meDot.Position = mapPos(hrp.Position)
	end
end)

----------------------------------------------------------------------
-- Temporizador de carrera
----------------------------------------------------------------------
local timerEnd = 0
RunService.RenderStepped:Connect(function()
	if timerEnd > 0 then
		local left = timerEnd - os.clock()
		if left <= 0 then
			timerEnd = 0
			timerLabel.Visible = false
		else
			timerLabel.Visible = true
			timerLabel.Text = string.format("%.1f", left)
		end
	end
end)

----------------------------------------------------------------------
-- Mensajes del servidor
----------------------------------------------------------------------
Notify.OnClientEvent:Connect(function(kind, a, b, c)
	if kind == "toast" then
		showToast(a)
	elseif kind == "dialog" then
		showDialog(a, b)
	elseif kind == "waypoint" then
		setWaypoint(a, b)
	elseif kind == "shop" then
		buildShop(a)
		closePanels()
		shopPanel.Visible = true
	elseif kind == "timer" then
		if a and a > 0 then
			timerEnd = os.clock() + a
		else
			timerEnd = 0
			timerLabel.Visible = false
		end
	elseif kind == "levelup" then
		showBanner("NIVEL " .. a .. "!", C(120, 220, 255))
		playSound("rbxasset://sounds/electronicpingshort.wav", 0.8)
	elseif kind == "mission" then
		local text = "MISION COMPLETADA\n" .. a .. "  (+" .. b .. " MC)"
		if c then
			text = text .. "\nNuevo gato desbloqueado: " .. c .. "!"
		end
		showBanner(text)
		playSound("rbxasset://sounds/electronicpingshort.wav", 1)
	elseif kind == "coin" then
		playSound("rbxasset://sounds/electronicpingshort.wav", 0.35)
	end
end)

----------------------------------------------------------------------
-- Vida en la ciudad (todo local: no cuesta red)
----------------------------------------------------------------------
local lifeFolder = new("Folder", { Name = "VidaLocal" }, workspace)

-- Trafico
local traffic = {}
local function makeLoop(half, clockwise)
	local corners = {
		Vector3.new(half, 0, half), Vector3.new(-half, 0, half),
		Vector3.new(-half, 0, -half), Vector3.new(half, 0, -half),
	}
	if clockwise then
		corners = { corners[4], corners[3], corners[2], corners[1] }
	end
	local pts = {}
	for i = 1, 4 do
		local a, b = corners[i], corners[i % 4 + 1]
		local dir = (b - a).Unit
		local right = Vector3.new(-dir.Z, 0, dir.X)
		table.insert(pts, { a = a + right * 6, b = b + right * 6, len = (b - a).Magnitude })
	end
	return pts
end
local loops = { makeLoop(240, false), makeLoop(480, true) }
local trafficColors = { C(220, 60, 60), C(60, 120, 220), C(240, 240, 240), C(60, 60, 66), C(250, 200, 40), C(90, 180, 110) }
for li, loop in ipairs(loops) do
	local total = 0
	for _, s in ipairs(loop) do
		total += s.len
	end
	for k = 1, 4 do
		local specId = Config.CarOrder[(k + li) % #Config.CarOrder + 1]
		local car = CarBuilder.build(Config.Cars[specId], CFrame.new(0, -100, 0), { drivable = false, color = trafficColors[math.random(#trafficColors)] })
		car.Parent = lifeFolder
		table.insert(traffic, { model = car, loop = loop, total = total, d = total * (k - 1) / 4 + li * 37, speed = 26 + math.random() * 10 })
	end
end

-- Peatones gatunos
local pedColors = {
	{ C(240, 150, 60), C(250, 230, 200) }, { C(120, 120, 130), C(220, 220, 225) }, { C(250, 250, 250), C(255, 220, 220) },
	{ C(90, 60, 40), C(200, 170, 140) }, { C(200, 180, 150), C(240, 230, 215) }, { C(60, 60, 65), C(240, 240, 240) },
}
local peds = {}
local pedBlocks = { { -120, -120 }, { 120, -120 }, { -120, 120 }, { 120, 120 }, { -360, -120 }, { 360, 120 }, { -120, 360 }, { 120, 360 } }
for i, b in ipairs(pedBlocks) do
	local col = pedColors[(i - 1) % #pedColors + 1]
	local look = {
		fur = col[1], belly = col[2], muzzle = col[2], ears = col[1], earInner = C(240, 170, 170), paws = col[2], tail = col[1],
		eyes = C(math.random(80, 200), math.random(150, 220), math.random(60, 200)), nose = C(230, 140, 140),
		collar = i % 2 == 0 and trafficColors[i % #trafficColors + 1] or nil, size = 0.85 + math.random() * 0.2,
		stripes = i % 3 == 0 and C(80, 60, 50) or nil, stripeCount = 4, tailRings = true,
	}
	local m = CatBuilder.build(look, { name = "Vecino", anchorRoot = true })
	m:SetAttribute("FakeSpeed", 8)
	m.Parent = lifeFolder
	table.insert(localCats, m)
	local half = 104
	local cx, cz = b[1], b[2]
	local loop = {}
	local corners = { Vector3.new(cx + half, 0, cz + half), Vector3.new(cx - half, 0, cz + half), Vector3.new(cx - half, 0, cz - half), Vector3.new(cx + half, 0, cz - half) }
	if i % 2 == 0 then
		corners = { corners[4], corners[3], corners[2], corners[1] }
	end
	for j = 1, 4 do
		local a2, b2 = corners[j], corners[j % 4 + 1]
		table.insert(loop, { a = a2, b = b2, len = (b2 - a2).Magnitude })
	end
	table.insert(peds, { model = m, loop = loop, total = half * 8, d = math.random() * half * 8, speed = 7 + math.random() * 2 })
end

local function loopPos(loop, d)
	for _, s in ipairs(loop) do
		if d <= s.len then
			local dir = (s.b - s.a).Unit
			return s.a + dir * d, dir
		end
		d -= s.len
	end
	local s = loop[#loop]
	return s.b, (s.b - s.a).Unit
end

-- Animales
local wanderers = {}
local function addWanderer(model, home, radius, speed, ground)
	model.Parent = lifeFolder
	local lift = model:GetPivot().Position.Y - home.Y
	table.insert(wanderers, { model = model, home = home, radius = radius, speed = speed, pos = home, target = home, wait = math.random() * 3, ground = ground or 0, lift = lift })
end
for _ = 1, 9 do
	local home = Vector3.new(-120 + math.random(-30, 30), 0, -95 + math.random(-12, 12))
	addWanderer(AnimalBuilder.bird("Paloma", CFrame.new(home)), home, 18, 4)
end
for _ = 1, 5 do
	local home = Vector3.new(100 + math.random(-15, 15), 0, 150 + math.random(-10, 10))
	addWanderer(AnimalBuilder.bird("Pato", CFrame.new(home)), home, 14, 3, 0.15)
end
for _ = 1, 3 do
	local home = Vector3.new(120 + math.random(-40, 40), 0, 110 + math.random(-30, 30))
	addWanderer(AnimalBuilder.quadruped("Perro", CFrame.new(home), 1), home, 45, 9)
end
local gulls = {}
for i = 1, 7 do
	local g = AnimalBuilder.bird("Gaviota", CFrame.new(0, 30, 640))
	g.Parent = lifeFolder
	table.insert(gulls, { model = g, r = 30 + i * 12, h = 22 + i * 3, sp = 0.15 + i * 0.03, off = i })
end
-- Animales del zoo (los crea el servidor)
local zooSeen = {}
local function addZoo(m)
	if zooSeen[m] then
		return
	end
	zooSeen[m] = true
	local home = m:GetAttribute("Home") or m:GetPivot().Position
	local lift = m:GetPivot().Position.Y - home.Y
	table.insert(wanderers, { model = m, home = home, radius = m:GetAttribute("Radius") or 15, speed = 3, pos = home, target = home, wait = 2, ground = 0, lift = lift })
end
for _, m in ipairs(CollectionService:GetTagged("Wander")) do
	addZoo(m)
end
CollectionService:GetInstanceAddedSignal("Wander"):Connect(addZoo)

-- Lluvia
local rainPart = new("Part", { Anchored = true, CanCollide = false, CanQuery = false, CanTouch = false, Transparency = 1, Size = Vector3.new(90, 1, 90) })
local rain = new("ParticleEmitter", {
	Rate = 0,
	Lifetime = NumberRange.new(1.1, 1.4),
	Speed = NumberRange.new(90, 110),
	EmissionDirection = Enum.NormalId.Bottom,
	Size = NumberSequence.new(0.12),
	Squash = NumberSequence.new(3),
	Color = ColorSequence.new(C(190, 210, 255)),
	Transparency = NumberSequence.new(0.35),
	LightEmission = 0.2,
}, rainPart)
rainPart.Parent = lifeFolder
local atm = Lighting:FindFirstChildOfClass("Atmosphere")
local cc = Lighting:FindFirstChild("CurroColor")
local flashT = 0

local lightTimer = 0
RunService.RenderStepped:Connect(function(dt)
	local t = os.clock()
	-- Monedas girando
	for _, coin in ipairs(CollectionService:GetTagged("Coin")) do
		local p = coin.Position
		coin.CFrame = CFrame.new(p) * CFrame.Angles(0, t * 2.5 + p.X * 0.1, 0)
	end
	-- Noria y tiovivo
	for _, m in ipairs(CollectionService:GetTagged("Spin")) do
		local sp = (m:GetAttribute("SpinSpeed") or 0.2) * dt
		local pv = m:GetPivot()
		if m:GetAttribute("SpinAxis") == "Y" then
			m:PivotTo(CFrame.new(pv.Position) * CFrame.Angles(0, sp, 0) * pv.Rotation)
		else
			m:PivotTo(pv * CFrame.Angles(sp, 0, 0))
		end
	end
	-- Trafico
	for _, c in ipairs(traffic) do
		c.d = (c.d + c.speed * dt) % c.total
		local pos, dir = loopPos(c.loop, c.d)
		c.model:PivotTo(CFrame.lookAt(pos + Vector3.new(0, 0.75, 0), pos + Vector3.new(0, 0.75, 0) + dir))
	end
	-- Peatones
	for _, pd in ipairs(peds) do
		pd.d = (pd.d + pd.speed * dt) % pd.total
		local pos, dir = loopPos(pd.loop, pd.d)
		CatBuilder.place(pd.model, CFrame.lookAt(pos + Vector3.new(0, 0.1, 0), pos + Vector3.new(0, 0.1, 0) + dir))
	end
	-- Animales que pasean
	for _, w in ipairs(wanderers) do
		if w.model.Parent then
			if w.wait > 0 then
				w.wait -= dt
			else
				local to = w.target - w.pos
				local dist = Vector3.new(to.X, 0, to.Z).Magnitude
				if dist < 0.5 then
					w.wait = 1 + math.random() * 4
					local a = math.random() * math.pi * 2
					local r = math.random() * w.radius
					w.target = w.home + Vector3.new(math.cos(a) * r, 0, math.sin(a) * r)
				else
					local step = math.min(dist, w.speed * dt)
					local dir = Vector3.new(to.X, 0, to.Z).Unit
					w.pos = w.pos + dir * step
					local hop = math.abs(math.sin(t * 10)) * 0.2
					w.model:PivotTo(CFrame.lookAt(w.pos, w.pos + dir) + Vector3.new(0, w.lift + w.ground + hop, 0))
				end
			end
		end
	end
	-- Gaviotas
	for _, g in ipairs(gulls) do
		local a = t * g.sp + g.off
		local p = Vector3.new(math.cos(a) * g.r, g.h + math.sin(t + g.off) * 2, 640 + math.sin(a) * g.r * 0.5)
		local tan = Vector3.new(-math.sin(a), 0, math.cos(a) * 0.5)
		g.model:PivotTo(CFrame.lookAt(p, p + tan) * CFrame.Angles(0, 0, 0.3))
	end
	-- Lluvia y tormenta
	local weather = workspace:GetAttribute("Weather") or "Clear"
	rainPart.CFrame = CFrame.new(camera.CFrame.Position + Vector3.new(0, 40, 0))
	rain.Rate = weather == "Clear" and 0 or (weather == "Rain" and 700 or 1400)
	if atm then
		local targetDensity = weather == "Clear" and 0.28 or (weather == "Rain" and 0.45 or 0.55)
		atm.Density += (targetDensity - atm.Density) * math.min(1, dt)
	end
	if cc then
		local targetB = weather == "Clear" and 0 or -0.08
		if weather == "Storm" then
			flashT -= dt
			if flashT <= 0 then
				flashT = 4 + math.random() * 8
				cc.Brightness = 0.6
			end
		end
		cc.Brightness += (targetB - cc.Brightness) * math.min(1, dt * 4)
	end
	-- Sirenas (ficticias) que parpadean
	local coches = workspace:FindFirstChild("Coches")
	if coches then
		local on = math.floor(t * 4) % 2 == 0
		for _, car in ipairs(coches:GetChildren()) do
			local active = car:GetAttribute("Siren") == true
			local r = car:FindFirstChild("SirenRed")
			local b = car:FindFirstChild("SirenBlue")
			if r and b then
				r.Transparency = (active and not on) and 0.7 or 0
				b.Transparency = (active and on) and 0.7 or 0
			end
		end
	end
	-- Faros de los coches por la noche
	lightTimer -= dt
	if lightTimer <= 0 then
		lightTimer = 2
		local night = Lighting.ClockTime < 6.6 or Lighting.ClockTime > 18 or weather ~= "Clear"
		for _, folder in ipairs({ workspace:FindFirstChild("Coches"), lifeFolder }) do
			if folder then
				for _, d in ipairs(folder:GetDescendants()) do
					if d:IsA("SpotLight") then
						d.Enabled = night
					end
				end
			end
		end
	end
end)

----------------------------------------------------------------------
-- Inicio
----------------------------------------------------------------------
showToast("Bienvenido/a a Curro City! Sigue la mision de la izquierda.", 6)
----------------------------------------------------------------------
-- Vigilante de movimiento: si intentas andar y el gato no avanza, intenta
-- desatascarlo, escribe un diagnostico en Output y ofrece volver a la plaza.
----------------------------------------------------------------------
local unstuckBtn = button(gui, "¿Atascado? Volver a la plaza", { Size = UDim2.fromOffset(300, 54), Position = UDim2.new(0.5, 0, 0, 120), AnchorPoint = Vector2.new(0.5, 0), BackgroundColor3 = C(255, 90, 140), Visible = false, ZIndex = 20 }, function()
	Action:FireServer("Respawn")
end)
unstuckBtn.Activated:Connect(function()
	unstuckBtn.Visible = false
end)
local stuckTime, lastPos, diagPrinted = 0, nil, false
task.spawn(function()
	while true do
		task.wait(0.5)
		local char = player.Character
		local hum = char and char:FindFirstChildOfClass("Humanoid")
		local hrp = char and char:FindFirstChild("HumanoidRootPart")
		if not (hum and hrp) or hum.Health <= 0 or hum.SeatPart or char:GetAttribute("Emote") then
			stuckTime, lastPos = 0, nil
			unstuckBtn.Visible = false
		else
			local pos = hrp.Position
			local moved = lastPos and Vector3.new(pos.X - lastPos.X, 0, pos.Z - lastPos.Z).Magnitude or 99
			lastPos = pos
			if hum.MoveDirection.Magnitude > 0.1 and moved < 1.2 then
				stuckTime += 0.5
			else
				stuckTime = 0
				unstuckBtn.Visible = false
			end
			if stuckTime >= 1.5 and (stuckTime - 1.5) % 3 == 0 then
				-- Arreglos locales (el cliente es dueno de la fisica de su gato)
				hum.PlatformStand = false
				hum.Sit = false
				for _, d in ipairs(char:GetDescendants()) do
					if d:IsA("BasePart") then
						if d.Anchored then
							d.Anchored = false
						end
						if d ~= hrp and d.CanCollide then
							d.CanCollide = false
						end
					end
				end
				if hum.WalkSpeed < 8 then
					hum.WalkSpeed = 16
				end
				hum:ChangeState(Enum.HumanoidStateType.GettingUp)
				if not diagPrinted then
					diagPrinted = true
					warn(string.format("[THE CURRO CATS] Diagnostico: el gato no avanza. Estado=%s Velocidad=%.1f WalkSpeed=%.1f HipHeight=%.2f Suelo=%s Pos=(%.0f, %.1f, %.0f) Anclado=%s",
						tostring(hum:GetState()), Vector3.new(hrp.AssemblyLinearVelocity.X, 0, hrp.AssemblyLinearVelocity.Z).Magnitude,
						hum.WalkSpeed, hum.HipHeight, tostring(hum.FloorMaterial), pos.X, pos.Y, pos.Z, tostring(hrp.Anchored)))
				end
			end
			if stuckTime >= 4 then
				unstuckBtn.Visible = true
			end
		end
	end
end)

print("[THE CURRO CATS] Cliente listo")
