--!strict
-- Interfaz durante el reparto: tus pedidos, cronómetro de cada casa, tiempo, navegación, clasificación, velocidad, avisos,
-- recompensas y botón de acción.
local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local RunService = game:GetService("RunService")
local Modules = ReplicatedStorage:WaitForChild("Modules")
local Chefs = require(Modules.Game.Chefs)
local Config = require(Modules.Game.Config)
local Modes = require(Modules.Game.Modes)
local Net = require(Modules.Game.Net)
local Pizzas = require(Modules.Game.Pizzas)
local State = require(Modules.Game.State)
local Ui = require(Modules.UI.Ui)
local Scripts = Players.LocalPlayer:WaitForChild("PlayerScripts")
local ActionController = require(Scripts:WaitForChild("ActionController"))
local BikeController = require(Scripts:WaitForChild("BikeController"))
local ClientState = require(Scripts:WaitForChild("ClientState"))
local GPSController = require(Scripts:WaitForChild("GPSController"))
local HomeController = require(Scripts:WaitForChild("HomeController"))
local InputController = require(Scripts:WaitForChild("InputController"))
local SoundController = require(Scripts:WaitForChild("SoundController"))

local MainHUD = {}
local C = Ui.COLORS
local player = Players.LocalPlayer
local CENTER = Enum.TextXAlignment.Center

local TURN = { left = "⬅", right = "➡", straight = "⬆", roundabout = "🔄", arrive = "🏁" }
local TURN_TEXT = { left = "Gira a la izquierda", right = "Gira a la derecha", straight = "Sigue recto", roundabout = "En la rotonda", arrive = "Llegas a tu destino" }

function MainHUD.instruction(kind: string, name: string): string
	if kind == "arrive" then
		return (TURN_TEXT :: any)[kind]
	elseif kind == "roundabout" then
		return `En la rotonda, sal hacia {name}`
	end
	return `{(TURN_TEXT :: any)[kind]} por {name}`
end

function MainHUD.start()
	local touch = Ui.isTouch()
	local screen = Ui.screen("MainHUD", 5)
	local root = screen.root

	-- Ficha del pedido en curso
	local cardWidth = if touch then 300 else 320
	local card = Ui.frame({ Position = if touch then UDim2.fromOffset(182, 80) else UDim2.fromOffset(24, 78), Size = UDim2.fromOffset(cardWidth, 128), BackgroundTransparency = 0.1, Corner = 16, Stroke = { C.line, 2 }, Parent = root })

	-- «Tus pedidos», arriba: una casilla por pizza. Al tocarlo (o con Tab) se abre la lista completa.
	local strip = Ui.button("", { AnchorPoint = Vector2.new(0.5, 0), Position = UDim2.new(0.5, 0, 0, 10), Size = UDim2.fromOffset(590, 60), BackgroundTransparency = 0.12, Stroke = { C.amber, 2 }, Parent = root }, { color = C.ink, corner = 18 }, function()
		InputController.action:fire("orders")
	end)
	Ui.text("TUS PEDIDOS", 12, { Position = UDim2.fromOffset(12, 8), Size = UDim2.fromOffset(92, 18), FontFace = Ui.BLACK, TextColor3 = C.amber, Parent = strip })
	local stripCount = Ui.text("", 22, { Position = UDim2.fromOffset(12, 26), Size = UDim2.fromOffset(92, 26), FontFace = Ui.BLACK, Parent = strip })
	local chips: { { frame: Frame, icon: TextLabel, mark: TextLabel, stroke: UIStroke } } = {}
	for i = 1, 10 do
		local f = Ui.frame({ Position = UDim2.fromOffset(106 + (i - 1) * 48, 8), Size = UDim2.fromOffset(44, 44), BackgroundColor3 = C.panel2, Corner = 12, Visible = false, Parent = strip })
		chips[i] = {
			frame = f,
			icon = Ui.text("", 25, { Size = UDim2.fromScale(1, 1), TextXAlignment = CENTER, Parent = f }),
			mark = Ui.text("", 13, { AnchorPoint = Vector2.new(1, 1), Position = UDim2.new(1, 3, 1, 3), Size = UDim2.fromOffset(20, 20), TextXAlignment = CENTER, FontFace = Ui.BLACK, BackgroundColor3 = C.green, Corner = "full", ZIndex = 2, Parent = f }),
			stroke = Ui.make("UIStroke", { Color = C.amber, Thickness = 3, ApplyStrokeMode = Enum.ApplyStrokeMode.Border, Parent = f }),
		}
	end
	local sheet = Ui.frame({ AnchorPoint = Vector2.new(0.5, 0), Position = UDim2.new(0.5, 0, 0, 78), Size = UDim2.fromOffset(590, 0), AutomaticSize = Enum.AutomaticSize.Y, BackgroundTransparency = 0.04, Corner = 18, Pad = 12, Visible = false, ZIndex = 5, Parent = root })
	Ui.list("y", 4).Parent = sheet

	local STATES = { done = { "✓", C.green }, late = { "⏱", C.redDark }, active = { "🏍", C.amber }, carrying = { "🏍", C.amber } } :: { [string]: { any } }
	local function paintShift()
		local shift = ClientState.shift
		strip.Visible = shift ~= nil
		if not shift then
			sheet.Visible = false
			card.Visible = true
			return
		end
		local from = math.max(1, math.min(shift.index - 4, #shift.list - #chips + 1))
		if not shift.endless then
			from = 1
		end
		local done = 0
		for _, t in shift.list do
			done += if t.state == "done" or t.state == "late" then 1 else 0
		end
		stripCount.Text = if shift.endless then `{shift.index - 1} 🍕` else `{done}/{shift.total}`
		for i, chip in chips do
			local t = shift.list[from + i - 1]
			chip.frame.Visible = t ~= nil
			if t then
				local now = t.n == shift.index and not shift.finished
				chip.icon.Text = Pizzas.byId[t.pizza].icon
				chip.icon.TextTransparency = if t.state == "done" or t.state == "late" then 0.55 else 0
				chip.stroke.Transparency = if now then 0 else 1
				chip.frame.BackgroundColor3 = if t.golden then Color3.fromRGB(140, 100, 20) else C.panel2
				local s = STATES[t.state]
				chip.mark.Text = if s and not now then s[1] else ""
				chip.mark.BackgroundTransparency = if s and not now then 0 else 1
				chip.mark.BackgroundColor3 = if s then s[2] else C.green
			end
		end
		if sheet.Visible then
			Ui.clear(sheet)
			local chef = Chefs.byId[shift.chef] or Chefs.LIST[1]
			for i, t in shift.list do
				if i <= 10 then
					local pizza = Pizzas.byId[t.pizza]
					local now = t.n == shift.index and not shift.finished
					local over = t.state == "done" or t.state == "late"
					local row = Ui.frame({ Size = UDim2.new(1, 0, 0, 34), LayoutOrder = i, BackgroundColor3 = if now then C.red else C.panel2, BackgroundTransparency = if over then 0.6 else 0, Corner = 10, ZIndex = 5, Parent = sheet })
					Ui.text(`{pizza.icon}  {pizza.name}{if t.golden then " ✨" else ""}{if t.urgent then " ⏱" else ""}`, 15, { Position = UDim2.fromOffset(12, 0), Size = UDim2.new(0, 250, 1, 0), FontFace = Ui.BOLD, TextTruncate = Enum.TextTruncate.AtEnd, TextWrapped = false, ZIndex = 5, Parent = row })
					Ui.text(t.address, 14, { Position = UDim2.fromOffset(264, 0), Size = UDim2.new(1, -354, 1, 0), TextColor3 = if now then C.cream else C.grey, TextTruncate = Enum.TextTruncate.AtEnd, TextWrapped = false, ZIndex = 5, Parent = row })
					Ui.text(if over then `✓ {Ui.coins(t.coins or 0)}` else `🪙 {Chefs.price(chef, pizza)}`, 15, { AnchorPoint = Vector2.new(1, 0), Position = UDim2.new(1, -12, 0, 0), Size = UDim2.new(0, 80, 1, 0), TextXAlignment = Enum.TextXAlignment.Right, FontFace = Ui.BLACK, TextColor3 = C.amber, ZIndex = 5, Parent = row })
				end
			end
		end
	end
	ClientState.shiftChanged:connect(paintShift)
	InputController.action:connect(function(name)
		if name == "orders" and ClientState.screen == "city" and ClientState.shift then
			sheet.Visible = not sheet.Visible
			card.Visible = not sheet.Visible -- la lista ocupa su sitio
			paintShift()
		end
	end)

	-- Tiempo de partida
	local clock = Ui.frame({ AnchorPoint = Vector2.new(1, 0), Position = UDim2.new(1, -20, 0, 74), Size = UDim2.fromOffset(if touch then 210 else 270, 52), BackgroundColor3 = C.ink, BackgroundTransparency = 0.15, Corner = 16, Parent = root })
	local clockText = Ui.text("", 26, { AnchorPoint = Vector2.new(1, 0), Position = UDim2.new(1, -14, 0, 0), Size = UDim2.new(0, 90, 1, 0), TextXAlignment = Enum.TextXAlignment.Right, FontFace = Ui.BLACK, Parent = clock })
	local phaseText = Ui.text("", 12, { Position = UDim2.fromOffset(12, 0), Size = UDim2.new(1, -106, 1, 0), TextColor3 = C.amber, FontFace = Ui.BLACK, Parent = clock })

	-- Navegación
	local nav = Ui.frame({ AnchorPoint = Vector2.new(if touch then 0 else 0.5, 0), Position = if touch then UDim2.fromOffset(494, 80) else UDim2.new(0.5, 0, 0, 80), Size = UDim2.fromOffset(330, 58), BackgroundColor3 = C.panel, BackgroundTransparency = 0.12, Corner = 16, Visible = false, Parent = root })
	local navIcon = Ui.text("", 32, { Size = UDim2.fromOffset(56, 58), TextXAlignment = CENTER, Parent = nav })
	local navDistance = Ui.text("", 19, { Position = UDim2.fromOffset(60, 5), Size = UDim2.new(1, -70, 0, 24), FontFace = Ui.BLACK, TextColor3 = C.amber, Parent = nav })
	local navName = Ui.text("", 14, { Position = UDim2.fromOffset(60, 28), Size = UDim2.new(1, -66, 0, 24), TextTruncate = Enum.TextTruncate.AtEnd, TextWrapped = false, Parent = nav })

	-- La pizza de ahora, con el cronómetro de su casa
	local cardTitle = Ui.text("", 16, { Position = UDim2.fromOffset(14, 8), Size = UDim2.new(1, -110, 0, 38), FontFace = Ui.BLACK, TextColor3 = C.amber, Parent = card })
	local houseClock = Ui.text("", 32, { AnchorPoint = Vector2.new(1, 0), Position = UDim2.new(1, -12, 0, 6), Size = UDim2.fromOffset(90, 40), TextXAlignment = Enum.TextXAlignment.Right, FontFace = Ui.BLACK, Parent = card })
	local cardAddress = Ui.text("", 15, { Position = UDim2.fromOffset(14, 47), Size = UDim2.new(1, -28, 0, 38), FontFace = Ui.BOLD, TextYAlignment = Enum.TextYAlignment.Top, Parent = card })
	local cardInfo = Ui.text("", 14, { Position = UDim2.fromOffset(14, 86), Size = UDim2.new(1, -28, 0, 20), TextColor3 = C.grey, Parent = card })
	local timerBar, setTimer = Ui.bar({ Position = UDim2.new(0, 14, 1, -18), Size = UDim2.new(1, -28, 0, 9), Parent = card }, C.green)
	local timerFill = timerBar:FindFirstChild("Fill") :: Frame
	local goHome = Ui.button("🏠 IR A CASA", { AnchorPoint = Vector2.new(0, 0), Position = UDim2.new(0, 0, 1, 8), Size = UDim2.new(1, 0, 0, 44), Visible = false, Parent = card }, { color = C.blue, size = 17, font = Ui.BLACK }, function()
		HomeController.enter(ClientState.profile.home)
	end)

	-- Clasificación
	local board = Ui.frame({ AnchorPoint = Vector2.new(1, 0), Position = UDim2.new(1, -20, 0, 134), Size = UDim2.fromOffset(if touch then 210 else 270, 0), AutomaticSize = Enum.AutomaticSize.Y, BackgroundTransparency = 0.2, Corner = 14, Pad = 10, Parent = root })
	Ui.list("y", 4).Parent = board
	Ui.text("🍕 PIZZAS ENTREGADAS", 13, { Size = UDim2.new(1, 0, 0, 18), FontFace = Ui.BLACK, TextColor3 = C.amber, LayoutOrder = 0, Parent = board })
	local rows: { { frame: Frame, name: TextLabel, value: TextLabel } } = {}
	for i = 1, if touch then 4 else 12 do
		local f = Ui.box({ Size = UDim2.new(1, 0, 0, 22), LayoutOrder = i, Visible = false, Corner = 6, Parent = board })
		rows[i] = {
			frame = f,
			name = Ui.text("", 15, { Position = UDim2.fromOffset(6, 0), Size = UDim2.new(1, -76, 1, 0), TextWrapped = false, TextTruncate = Enum.TextTruncate.AtEnd, Parent = f }),
			value = Ui.text("", 15, { AnchorPoint = Vector2.new(1, 0), Position = UDim2.new(1, -6, 0, 0), Size = UDim2.new(0, 90, 1, 0), TextXAlignment = Enum.TextXAlignment.Right, FontFace = Ui.BOLD, Parent = f }),
		}
	end
	Ui.button("☰", { AnchorPoint = Vector2.new(1, 0), Position = UDim2.new(1, -20, 0, 14), Size = UDim2.fromOffset(50, 50), Parent = root }, { color = C.panel2, size = 26, corner = 25 }, function()
		InputController.action:fire("pause")
	end)
	local purse = Ui.frame({ AnchorPoint = Vector2.new(1, 0), Position = UDim2.new(1, -80, 0, 20), Size = UDim2.fromOffset(140, 38), BackgroundColor3 = C.ink, BackgroundTransparency = 0.2, Corner = "full", Parent = root })
	local coins = Ui.text("", 19, { Size = UDim2.fromScale(1, 1), TextXAlignment = CENTER, FontFace = Ui.BLACK, TextColor3 = C.amber, Parent = purse })

	-- Velocidad
	local speedBox = Ui.box({ AnchorPoint = if touch then Vector2.new(0.5, 1) else Vector2.new(1, 1), Position = if touch then UDim2.new(0.5, 0, 1, -8) else UDim2.new(1, -28, 1, -20), Size = UDim2.fromOffset(200, if touch then 60 else 96), Parent = root })
	local speedText = Ui.text("0", if touch then 30 else 64, { Size = UDim2.new(1, 0, 1, -22), TextXAlignment = if touch then CENTER else Enum.TextXAlignment.Right, FontFace = Ui.BLACK, TextStrokeTransparency = 0.6, Parent = speedBox })
	local unitText = Ui.text("km/h", 15, { AnchorPoint = Vector2.new(0, 1), Position = UDim2.fromScale(0, 1), Size = UDim2.new(1, 0, 0, 20), TextXAlignment = if touch then CENTER else Enum.TextXAlignment.Right, FontFace = Ui.BOLD, TextColor3 = C.amber, Parent = speedBox })
	local driftBar, setDrift = Ui.bar({ AnchorPoint = Vector2.new(0.5, 1), Position = UDim2.new(0.5, 0, 1, -76), Size = UDim2.fromOffset(170, 9), Visible = false, Parent = root }, C.blue)

	-- Botón del aire: solo existe mientras las ruedas no tocan el suelo
	local air = Ui.button("", { AnchorPoint = Vector2.new(0.5, 1), Position = if touch then UDim2.new(1, -352, 1, -244) else UDim2.new(0.5, 0, 1, -100), Size = if touch then UDim2.fromOffset(132, 104) else UDim2.fromOffset(250, 76), Visible = false, Stroke = { C.cream, 3 }, Parent = root }, { color = Color3.fromRGB(150, 70, 240), corner = 26 }, function()
		InputController.touch.jump = true
		task.delay(0.12, function()
			InputController.touch.jump = false
		end)
	end)
	Ui.text("🌀 GIRO", 26, { Position = UDim2.fromScale(0, 0.1), Size = UDim2.fromScale(1, 0.5), TextXAlignment = CENTER, FontFace = Ui.TITLE, Parent = air })
	Ui.text(if touch then "con freno: mortal" else "[ESPACIO] · frenando: mortal", 12, { Position = UDim2.fromScale(0, 0.6), Size = UDim2.fromScale(1, 0.3), TextXAlignment = CENTER, FontFace = Ui.BOLD, Parent = air })
	-- Nombre del truco recién hecho
	local trick = Ui.text("", 30, { AnchorPoint = Vector2.new(0.5, 0.5), Position = UDim2.fromScale(0.5, 0.3), Size = UDim2.fromOffset(600, 50), TextXAlignment = CENTER, FontFace = Ui.TITLE, TextColor3 = Color3.fromRGB(150, 230, 255), TextStrokeTransparency = 0, Visible = false, Parent = root })
	local trickAt = 0
	local function stunt(text: string)
		trick.Text, trick.Visible, trickAt = text, true, os.clock()
	end
	BikeController.tricked:connect(function(kind: string)
		stunt(if kind == "flip" then "¡MORTAL!" else "¡GIRO 360!")
	end)
	BikeController.wheelied:connect(function(seconds: number)
		if seconds >= 1 then
			stunt(string.format("CABALLITO %.1f s", seconds))
		end
	end)
	local keys = Ui.text("ESPACIO salta · en el aire, gira     MAYÚS derrapa     Q caballito     TAB pedidos     M mapa", 14, { AnchorPoint = Vector2.new(0.5, 1), Position = UDim2.new(0.5, 0, 1, -16), Size = UDim2.fromOffset(720, 32), TextXAlignment = CENTER, FontFace = Ui.BOLD, BackgroundColor3 = C.ink, BackgroundTransparency = 0.35, Corner = "full", Visible = false, Parent = root })
	local rideTime = 0

	-- Acción
	local action = Ui.button("", { AnchorPoint = Vector2.new(0.5, 1), Position = UDim2.new(0.5, 0, 1, if touch then -96 else -128), Size = UDim2.fromOffset(330, 64), Visible = false, Parent = root }, { size = 23, font = Ui.BLACK, corner = 32 }, ActionController.run)
	local hint = Ui.text("", 15, { AnchorPoint = Vector2.new(0.5, 1), Position = UDim2.new(0.5, 0, 1, if touch then -166 else -198), Size = UDim2.fromOffset(460, 22), TextXAlignment = CENTER, TextStrokeTransparency = 0.4, FontFace = Ui.BOLD, Parent = root })
	local function showAction(a: any)
		action.Visible = a ~= nil
		hint.Text = if a and a.hint then a.hint else ""
		if a then
			action.Text = if touch then a.label else `[E]  {a.label}`
			Ui.setDisabled(action, a.id == "wait")
			Ui.recolor(action, if a.id == "mount" or a.id == "dismount" or a.id == "enterhome" or a.id == "garagedoor" then C.blue elseif a.id == "wait" then C.panel2 else C.red)
		end
	end
	ClientState.actionChanged:connect(showAction)

	-- Número grande central
	local big = Ui.text("", 120, { AnchorPoint = Vector2.new(0.5, 0.5), Position = UDim2.fromScale(0.5, 0.4), Size = UDim2.fromOffset(900, 170), TextXAlignment = CENTER, FontFace = Ui.TITLE, TextStrokeTransparency = 0, TextColor3 = C.amber, Visible = false, Parent = root })
	local bigScale = Ui.make("UIScale", { Parent = big })
	local function shout(text: string, seconds: number)
		big.Text = text
		big.Visible = true
		bigScale.Scale = 1.5
		Ui.tween(bigScale, 0.25, { Scale = 1 }, Enum.EasingStyle.Back)
		task.delay(seconds, function()
			if big.Text == text then
				big.Visible = false
			end
		end)
	end

	-- Avisos: visibles en todas las pantallas
	local toasts = Ui.screen("Toasts", 50)
	toasts.show(true)
	local stack = Ui.box({ AnchorPoint = Vector2.new(0.5, 0), Position = UDim2.new(0.5, if touch then 90 else 0, 0, 146), Size = UDim2.fromOffset(if touch then 500 else 580, 240), Parent = toasts.root })
	Ui.list("y", 6, Enum.HorizontalAlignment.Center).Parent = stack
	local count = 0
	local TOAST = { info = C.panel, warn = C.redDark, event = Color3.fromRGB(70, 52, 128), level = Color3.fromRGB(30, 110, 70), goal = Color3.fromRGB(150, 100, 20) }
	ClientState.toast:connect(function(text: string, kind: string)
		count += 1
		local t = Ui.text(text, 16, { Size = UDim2.new(0, 560, 0, 46), BackgroundTransparency = 0.08, BackgroundColor3 = (TOAST :: any)[kind] or C.panel, TextXAlignment = CENTER, FontFace = Ui.BOLD, Corner = 14, LayoutOrder = count, Parent = stack })
		if kind == "level" or kind == "goal" then
			SoundController.play("success")
		end
		task.delay(if kind == "event" then 5.5 else 3.8, function()
			Ui.tween(t, 0.3, { BackgroundTransparency = 1, TextTransparency = 1 })
			task.wait(0.35)
			t:Destroy()
		end)
	end)

	-- Recompensa de cada entrega
	local reward = Ui.frame({ AnchorPoint = Vector2.new(0.5, 0.5), Position = UDim2.fromScale(0.5, 0.49), Size = UDim2.fromOffset(340, 0), AutomaticSize = Enum.AutomaticSize.Y, BackgroundTransparency = 0.05, Corner = 20, Pad = 16, Stroke = { C.amber, 3 }, Visible = false, Parent = root })
	Ui.list("y", 4, Enum.HorizontalAlignment.Center).Parent = reward
	local rewardScale = Ui.make("UIScale", { Parent = reward })
	local shown = 0
	Net.event("Reward").OnClientEvent:Connect(function(r: any)
		shown += 1
		local id = shown
		Ui.clear(reward)
		Ui.text(if r.golden then "¡PIZZA DORADA!" elseif r.onTime then "¡PIZZA ENTREGADA!" else "ENTREGADA TARDE", 25, { Size = UDim2.new(1, 0, 0, 32), TextXAlignment = CENTER, FontFace = Ui.TITLE, TextColor3 = C.amber, LayoutOrder = 1, Parent = reward })
		for i, line in r.lines do
			local row = Ui.box({ Size = UDim2.new(1, 0, 0, 22), LayoutOrder = 1 + i, Parent = reward })
			Ui.text(line[1], 16, { Size = UDim2.fromScale(0.72, 1), Parent = row })
			Ui.text(`+{line[2]}`, 16, { Position = UDim2.fromScale(0.72, 0), Size = UDim2.fromScale(0.28, 1), TextXAlignment = Enum.TextXAlignment.Right, FontFace = Ui.BOLD, Parent = row })
		end
		Ui.text(`🪙 {r.coins}    ⭐ {r.points}`, 21, { Size = UDim2.new(1, 0, 0, 34), TextXAlignment = CENTER, FontFace = Ui.BLACK, LayoutOrder = 30, Parent = reward })
		Ui.text(if r.tip > 0 then `😄 ¡Te ha dado {r.tip} de propina!` else "😐 Este cliente no ha dado propina", 14, { Size = UDim2.new(1, 0, 0, 20), TextXAlignment = CENTER, FontFace = Ui.BOLD, LayoutOrder = 31, Parent = reward })
		Ui.text("Vuelve a la pizzería a por la siguiente", 14, { Size = UDim2.new(1, 0, 0, 20), TextXAlignment = CENTER, TextColor3 = C.grey, LayoutOrder = 32, Parent = reward })
		reward.Visible = true
		rewardScale.Scale = 0.6
		Ui.tween(rewardScale, 0.3, { Scale = 1 }, Enum.EasingStyle.Back)
		SoundController.play("coins")
		task.delay(0.25, function()
			SoundController.play(if r.onTime then "success" else "fail")
		end)
		task.delay(3.4, function()
			if shown == id then
				reward.Visible = false
			end
		end)
	end)

	-- Fin del turno
	local over = Ui.screen("ShiftDone", 19)
	Ui.frame({ Size = UDim2.fromScale(1, 1), BackgroundColor3 = C.ink, BackgroundTransparency = 0.5, Parent = over.root })
	local done = Ui.frame({ AnchorPoint = Vector2.new(0.5, 0.5), Position = UDim2.fromScale(0.5, 0.5), Size = UDim2.fromOffset(680, 430), Corner = 28, Stroke = { C.amber, 4 }, Active = true, Parent = over.root })
	local doneIcon = Ui.text("", 74, { Position = UDim2.fromOffset(0, 18), Size = UDim2.new(1, 0, 0, 90), TextXAlignment = CENTER, Parent = done })
	local doneTitle = Ui.text("", 33, { Position = UDim2.fromOffset(30, 112), Size = UDim2.new(1, -60, 0, 78), TextXAlignment = CENTER, FontFace = Ui.TITLE, TextColor3 = C.amber, Parent = done })
	local doneText = Ui.text("", 19, { Position = UDim2.fromOffset(40, 192), Size = UDim2.new(1, -80, 0, 54), TextXAlignment = CENTER, FontFace = Ui.BOLD, Parent = done })
	local doneBonus = Ui.text("", 22, { Position = UDim2.fromOffset(40, 252), Size = UDim2.new(1, -80, 0, 62), TextXAlignment = CENTER, FontFace = Ui.BLACK, TextColor3 = C.cream, BackgroundTransparency = 0, BackgroundColor3 = C.panel2, Corner = 16, Parent = done })
	local function closeDone()
		if over.visible() then
			over.show(false)
			if ClientState.modal == "turno" then
				ClientState.modal = nil
			end
		end
	end
	Ui.button("🏠 IR A CASA", { Position = UDim2.fromOffset(30, 336), Size = UDim2.fromOffset(300, 66), Parent = done }, { color = C.blue, size = 22, font = Ui.BLACK, corner = 18 }, function()
		closeDone()
		HomeController.enter(ClientState.profile.home)
	end)
	Ui.button("🏍️ DAR VUELTAS", { Position = UDim2.fromOffset(350, 336), Size = UDim2.fromOffset(300, 66), Parent = done }, { color = C.green, size = 22, font = Ui.BLACK, corner = 18 }, closeDone)
	Net.event("ShiftDone").OnClientEvent:Connect(function(r: any)
		doneIcon.Text = if r.out then "💔" elseif r.rank == 1 then "🏆" else "🎉"
		doneTitle.Text = if r.out then "TE HAS QUEDADO SIN VIDAS" else "¡YA HAS HECHO TU TRABAJO POR HOY!"
		doneText.Text = if r.out then `Has entregado {r.pizzas} pizzas. Descansa en casa o date una vuelta con la moto.` else "Ve a tu casa y descansa, o date unas vueltas con la moto."
		doneBonus.Text = if r.out then "La próxima vez sale mejor" else `Has acabado {r.position}º en {Ui.clock(r.seconds)}  ·  Bonificación: +{Ui.coins(r.bonus)} 🪙`
		task.delay(2.2, function()
			-- Deja ver antes la recompensa de la última pizza
			if ClientState.screen == "city" and not ClientState.modal and State.get("Phase") == "playing" then
				ClientState.modal = "turno"
				over.show(true)
				SoundController.play("success")
			end
		end)
	end)
	State.watch("Phase", closeDone)
	ClientState.screenChanged:connect(closeDone)

	local heard = ""
	ClientState.orderChanged:connect(function(o: any)
		if o and o.stage == "carrying" and o.id ~= heard then
			heard = o.id
			SoundController.play("pickup")
		end
	end)

	local lastSecond = -1
	local function refresh()
		local phase = State.get("Phase")
		local now = workspace:GetServerTimeNow()
		local testing = player:GetAttribute("Activity") == "test"
		local left = (if testing then (player:GetAttribute("TestEnds") or 0) :: number else State.get("PhaseEnds") or 0) - now
		local mode = Modes.byId[State.get("Mode") or "clasico"]
		local shift = ClientState.shift
		local finished = player:GetAttribute("Finished") == true
		clockText.Text = if not testing and phase == "waiting" then "--:--" else Ui.clock(left)
		local label = if testing then "PRUEBA DE MOTO" elseif phase == "playing" then (if State.get("Free") then "PASEO LIBRE" else Ui.upper(mode.name)) elseif phase == "countdown" then "EMPIEZA EN" elseif phase == "ready" then "PREPARADOS" elseif phase == "results" then "RESULTADOS" elseif phase == "voting" then "VOTACIÓN" else "ESPERANDO"
		if phase == "playing" and mode.teams and not testing then
			local red, green = 0, 0
			for _, p in Players:GetPlayers() do
				local n = (p:GetAttribute("Pizzas") or 0) :: number
				if p:GetAttribute("Team") == "rojo" then
					red += n
				elseif p:GetAttribute("Team") == "verde" then
					green += n
				end
			end
			label = `🔴 {red} – {green} 🟢`
		elseif phase == "playing" and shift and shift.lives and not testing then
			label = string.rep("❤️", math.max(0, shift.lives)) .. string.rep("🖤", math.max(0, (mode.lives or 3) - shift.lives))
		end
		phaseText.Text = label
		stack.Visible = phase ~= "results" and phase ~= "voting" -- que no tape la clasificación final
		clockText.TextColor3 = if phase == "playing" and left < 30 then C.red else C.cream
		local second = math.ceil(left)
		if not testing and second ~= lastSecond then
			lastSecond = second
			if ClientState.screen == "city" then
				SoundController.music(if phase == "playing" and second <= 60 then "music_final" else "music_city")
			end
			if phase == "ready" and second >= 1 and second <= 3 then
				shout(tostring(second), 0.9)
				SoundController.play("countdown")
			elseif phase == "playing" and second <= 10 and second > 0 then
				SoundController.play("countdown")
			end
		end

		local o = ClientState.order
		card.BackgroundColor3 = if o and o.golden then Color3.fromRGB(96, 70, 16) else C.panel
		timerBar.Visible = false
		houseClock.Text = ""
		goHome.Visible = finished and phase == "playing" and not testing
		if o then
			local pizza = Pizzas.byId[o.pizza]
			local remaining = if GPSController.route then GPSController.remaining else o.distance
			local rest = o.deadline - now
			cardTitle.Text = `{pizza.icon} {pizza.name}{if o.golden then " ✨" else ""}`
			cardAddress.Text = `{o.address}\n{o.district}`
			cardInfo.Text = `{math.floor(remaining)} m  ·  {Config.ORDERS[o.kind].label}{if o.urgent then "  ·  ⏱ con prisa" else ""}{if rest <= 0 then "  ·  llegas tarde" else ""}`
			timerBar.Visible = o.total > 0
			houseClock.Text = Ui.clock(rest)
			local color = if rest <= 15 then C.red elseif rest <= 40 then C.amber else C.green
			houseClock.TextColor3 = if rest <= 15 then Color3.fromRGB(255, 110, 100) else C.cream
			timerFill.BackgroundColor3 = color
			setTimer(rest / o.total)
		elseif testing then
			cardTitle.Text = "PRUEBA DE MOTO"
			cardAddress.Text = "Conduce libremente por la ciudad"
			cardInfo.Text = "Al acabar vuelves al garaje"
		elseif phase == "playing" and finished then
			cardTitle.Text = "TURNO TERMINADO"
			cardAddress.Text = "Ya has hecho tu trabajo por hoy: descansa en casa o date vueltas con la moto"
			cardInfo.Text = ""
		elseif phase == "playing" and shift and shift.list[1] then
			local t = shift.list[1]
			for _, v in shift.list do
				if v.n == shift.index then
					t = v
				end
			end
			local pizza, chef = Pizzas.byId[t.pizza], Chefs.byId[shift.chef] or Chefs.LIST[1]
			local wait = shift.readyAt - now
			cardTitle.Text = `{pizza.icon} {pizza.name}`
			cardAddress.Text = if wait > 0 then `{chef.name} la hornea: {math.ceil(wait)} s` else "¡Lista! Recógela en el mostrador de Pizza Rush"
			cardInfo.Text = if (player:GetAttribute("Streak") or 0) :: number > 1 then `🔥 Racha x{player:GetAttribute("Streak")}  ·  después: {t.address}` else `Después: {t.address}`
			timerBar.Visible = wait > 0
			timerFill.BackgroundColor3 = C.amber
			setTimer(1 - wait / math.max(shift.readyAt - shift.cookFrom, 0.1))
		else
			cardTitle.Text = "PREPÁRATE"
			cardAddress.Text = `{mode.icon} {mode.name}`
			cardInfo.Text = mode.rule
		end

		local step = GPSController.step
		nav.Visible = step ~= nil and GPSController.route ~= nil and BikeController.ride ~= nil and not sheet.Visible
		if step then
			navIcon.Text = (TURN :: any)[step.kind]
			navDistance.Text = `{math.floor(GPSController.stepDistance / 5) * 5} m`
			navName.Text = MainHUD.instruction(step.kind, step.name)
		end

		-- Clasificación en vivo
		board.Visible = not testing
		local list = {}
		for _, p in Players:GetPlayers() do
			if p:GetAttribute("Activity") == "city" then
				table.insert(list, { p, (p:GetAttribute("Pizzas") or 0), (p:GetAttribute("Points") or 0) } :: { any })
			end
		end
		table.sort(list, function(a: any, b: any): boolean
			if a[2] ~= b[2] then
				return a[2] > b[2]
			elseif a[3] ~= b[3] then
				return a[3] > b[3]
			end
			return a[1].UserId < b[1].UserId
		end)
		local mine = 0
		for i, e in list do
			if e[1] == player then
				mine = i
			end
		end
		for i, row in rows do
			-- En móvil la última fila siempre es la propia si no cabe arriba
			local at = if i == #rows and mine > #rows then mine else i
			local e = list[at]
			row.frame.Visible = e ~= nil
			if e then
				row.name.Text = `{at}. {if e[1]:GetAttribute("Team") == "rojo" then "🔴" elseif e[1]:GetAttribute("Team") == "verde" then "🟢" else ""}{if e[1]:GetAttribute("Finished") then "✅" else ""}{e[1].DisplayName}`
				row.value.Text = `{e[2]} 🍕 {e[3]}`
				row.frame.BackgroundTransparency = if e[1] == player then 0.6 else 1
				row.frame.BackgroundColor3 = C.amber
			end
		end
		local profile = ClientState.profile
		coins.Text = `🪙 {Ui.coins(if profile then profile.coins else 0)}`
	end

	State.watch("Phase", function(phase)
		if ClientState.screen == "city" and phase == "playing" and player:GetAttribute("Activity") == "city" then
			shout("¡A REPARTIR!", 1.6)
			SoundController.play("go")
		elseif ClientState.screen == "city" and phase == "results" then
			shout("¡TIEMPO!", 1.4)
		end
	end)

	local acc = 0
	RunService.PreRender:Connect(function(dt)
		local on = ClientState.screen == "city"
		if screen.visible() ~= on then
			screen.show(on)
		end
		if not on then
			return
		end
		local ride = BikeController.ride
		speedBox.Visible = ride ~= nil
		air.Visible = ride ~= nil and not ride.state.grounded and ride.state.airTime > 0.1 and ClientState.modal == nil
		trick.Visible = trick.Visible and os.clock() - trickAt < 1.3
		trick.TextTransparency = math.clamp((os.clock() - trickAt - 0.8) / 0.5, 0, 1)
		rideTime += if ride then dt else 0
		keys.Visible = not touch and ride ~= nil and rideTime < 14
		driftBar.Visible = ride ~= nil and ride.state.drifting
		if ride then
			-- Escala de velocímetro elegida por sensación, no por conversión física
			local kmh = math.abs(ride.state.speed) * 1.25
			local mph = ClientState.setting("units") == "mph"
			speedText.Text = tostring(math.floor(if mph then kmh * 0.621 else kmh))
			unitText.Text = if mph then "mph" else "km/h"
			setDrift(ride.state.driftCharge / 2)
		end
		acc += dt
		if acc > 0.1 then
			acc = 0
			refresh()
		end
	end)
end

return MainHUD
