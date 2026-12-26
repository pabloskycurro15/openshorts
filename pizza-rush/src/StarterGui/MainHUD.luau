--!strict
-- Interfaz durante el reparto: tiempo, pedido, navegación, clasificación, velocidad, avisos,
-- recompensas y botón de acción.
local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local RunService = game:GetService("RunService")
local Modules = ReplicatedStorage:WaitForChild("Modules")
local Config = require(Modules.Game.Config)
local Modes = require(Modules.Game.Modes)
local Net = require(Modules.Game.Net)
local State = require(Modules.Game.State)
local Ui = require(Modules.UI.Ui)
local Scripts = Players.LocalPlayer:WaitForChild("PlayerScripts")
local ActionController = require(Scripts:WaitForChild("ActionController"))
local BikeController = require(Scripts:WaitForChild("BikeController"))
local ClientState = require(Scripts:WaitForChild("ClientState"))
local GPSController = require(Scripts:WaitForChild("GPSController"))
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

	-- Tiempo de partida
	local clock = Ui.frame({ AnchorPoint = Vector2.new(0.5, 0), Position = UDim2.new(0.5, 0, 0, 12), Size = UDim2.fromOffset(170, 54), BackgroundColor3 = C.ink, BackgroundTransparency = 0.15, Corner = "full", Stroke = { C.amber, 2 }, Parent = root })
	local clockText = Ui.text("", 32, { Size = UDim2.new(1, 0, 0, 34), Position = UDim2.fromOffset(0, 3), TextXAlignment = CENTER, FontFace = Ui.BLACK, Parent = clock })
	local phaseText = Ui.text("", 11, { Size = UDim2.new(1, 0, 0, 14), Position = UDim2.fromOffset(0, 35), TextXAlignment = CENTER, TextColor3 = C.amber, FontFace = Ui.BOLD, Parent = clock })

	-- Navegación
	local nav = Ui.frame({ AnchorPoint = Vector2.new(if touch then 0 else 0.5, 0), Position = if touch then UDim2.fromOffset(484, 74) else UDim2.new(0.5, 0, 0, 74), Size = UDim2.fromOffset(330, 58), BackgroundColor3 = C.panel, BackgroundTransparency = 0.12, Corner = 16, Visible = false, Parent = root })
	local navIcon = Ui.text("", 32, { Size = UDim2.fromOffset(56, 58), TextXAlignment = CENTER, Parent = nav })
	local navDistance = Ui.text("", 19, { Position = UDim2.fromOffset(60, 5), Size = UDim2.new(1, -70, 0, 24), FontFace = Ui.BLACK, TextColor3 = C.amber, Parent = nav })
	local navName = Ui.text("", 14, { Position = UDim2.fromOffset(60, 28), Size = UDim2.new(1, -66, 0, 24), TextTruncate = Enum.TextTruncate.AtEnd, TextWrapped = false, Parent = nav })

	-- Pedido
	local cardWidth = if touch then 290 else 310
	local card = Ui.frame({ Position = if touch then UDim2.fromOffset(182, 62) else UDim2.fromOffset(24, 64), Size = UDim2.fromOffset(cardWidth, 122), BackgroundTransparency = 0.1, Corner = 16, Stroke = { C.line, 2 }, Parent = root })
	local cardTitle = Ui.text("", 15, { Position = UDim2.fromOffset(14, 8), Size = UDim2.new(1, -28, 0, 22), FontFace = Ui.BLACK, TextColor3 = C.amber, Parent = card })
	local cardAddress = Ui.text("", 17, { Position = UDim2.fromOffset(14, 30), Size = UDim2.new(1, -28, 0, 42), FontFace = Ui.BOLD, TextYAlignment = Enum.TextYAlignment.Top, Parent = card })
	local cardInfo = Ui.text("", 14, { Position = UDim2.fromOffset(14, 74), Size = UDim2.new(1, -28, 0, 20), TextColor3 = C.grey, Parent = card })
	local timerBar, setTimer = Ui.bar({ Position = UDim2.new(0, 14, 1, -20), Size = UDim2.new(1, -28, 0, 10), Parent = card }, C.green)

	-- Clasificación
	local board = Ui.frame({ AnchorPoint = Vector2.new(1, 0), Position = UDim2.new(1, -20, 0, 76), Size = UDim2.fromOffset(if touch then 210 else 270, 0), AutomaticSize = Enum.AutomaticSize.Y, BackgroundTransparency = 0.2, Corner = 14, Pad = 10, Parent = root })
	Ui.list("y", 4).Parent = board
	Ui.text("🍕 PIZZAS ENTREGADAS", 13, { Size = UDim2.new(1, 0, 0, 18), FontFace = Ui.BLACK, TextColor3 = C.amber, LayoutOrder = 0, Parent = board })
	local rows: { { frame: Frame, name: TextLabel, value: TextLabel } } = {}
	for i = 1, if touch then 5 else 12 do
		local f = Ui.box({ Size = UDim2.new(1, 0, 0, 22), LayoutOrder = i, Visible = false, Corner = 6, Parent = board })
		rows[i] = {
			frame = f,
			name = Ui.text("", 15, { Position = UDim2.fromOffset(6, 0), Size = UDim2.new(1, -76, 1, 0), TextWrapped = false, TextTruncate = Enum.TextTruncate.AtEnd, Parent = f }),
			value = Ui.text("", 15, { AnchorPoint = Vector2.new(1, 0), Position = UDim2.new(1, -6, 0, 0), Size = UDim2.new(0, 90, 1, 0), TextXAlignment = Enum.TextXAlignment.Right, FontFace = Ui.BOLD, Parent = f }),
		}
	end
	Ui.button("☰", { AnchorPoint = Vector2.new(1, 0), Position = UDim2.new(1, -20, 0, 16), Size = UDim2.fromOffset(50, 50), Parent = root }, { color = C.panel2, size = 26, corner = 25 }, function()
		InputController.action:fire("pause")
	end)
	local purse = Ui.frame({ AnchorPoint = Vector2.new(1, 0), Position = UDim2.new(1, -80, 0, 22), Size = UDim2.fromOffset(128, 38), BackgroundColor3 = C.ink, BackgroundTransparency = 0.2, Corner = "full", Parent = root })
	local coins = Ui.text("", 19, { Size = UDim2.fromScale(1, 1), TextXAlignment = CENTER, FontFace = Ui.BLACK, TextColor3 = C.amber, Parent = purse })

	-- Velocidad
	local speedBox = Ui.box({ AnchorPoint = if touch then Vector2.new(0.5, 1) else Vector2.new(1, 1), Position = if touch then UDim2.new(0.5, 0, 1, -8) else UDim2.new(1, -28, 1, -20), Size = UDim2.fromOffset(200, if touch then 60 else 96), Parent = root })
	local speedText = Ui.text("0", if touch then 30 else 64, { Size = UDim2.new(1, 0, 1, -22), TextXAlignment = if touch then CENTER else Enum.TextXAlignment.Right, FontFace = Ui.BLACK, TextStrokeTransparency = 0.6, Parent = speedBox })
	local unitText = Ui.text("km/h", 15, { AnchorPoint = Vector2.new(0, 1), Position = UDim2.fromScale(0, 1), Size = UDim2.new(1, 0, 0, 20), TextXAlignment = if touch then CENTER else Enum.TextXAlignment.Right, FontFace = Ui.BOLD, TextColor3 = C.amber, Parent = speedBox })
	local driftBar, setDrift = Ui.bar({ AnchorPoint = Vector2.new(0.5, 1), Position = UDim2.new(0.5, 0, 1, -76), Size = UDim2.fromOffset(170, 9), Visible = false, Parent = root }, C.blue)

	-- Acción
	local action = Ui.button("", { AnchorPoint = Vector2.new(0.5, 1), Position = UDim2.new(0.5, 0, 1, if touch then -96 else -128), Size = UDim2.fromOffset(330, 64), Visible = false, Parent = root }, { size = 23, font = Ui.BLACK, corner = 32 }, ActionController.run)
	local hint = Ui.text("", 15, { AnchorPoint = Vector2.new(0.5, 1), Position = UDim2.new(0.5, 0, 1, if touch then -166 else -198), Size = UDim2.fromOffset(460, 22), TextXAlignment = CENTER, TextStrokeTransparency = 0.4, FontFace = Ui.BOLD, Parent = root })
	local function showAction(a: any)
		action.Visible = a ~= nil
		hint.Text = if a and a.hint then a.hint else ""
		if a then
			action.Text = if touch then a.label else `[E]  {a.label}`
			Ui.setDisabled(action, a.id == "wait")
			Ui.recolor(action, if a.id == "mount" or a.id == "dismount" then C.blue elseif a.id == "wait" then C.panel2 else C.red)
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
	local stack = Ui.box({ AnchorPoint = Vector2.new(0.5, 0), Position = UDim2.new(0.5, 0, 0, 140), Size = UDim2.fromOffset(580, 240), Parent = toasts.root })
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
	local reward = Ui.frame({ AnchorPoint = Vector2.new(0.5, 0.5), Position = UDim2.fromScale(0.5, 0.42), Size = UDim2.fromOffset(340, 0), AutomaticSize = Enum.AutomaticSize.Y, BackgroundTransparency = 0.05, Corner = 20, Pad = 16, Stroke = { C.amber, 3 }, Visible = false, Parent = root })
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
		Ui.text(`🪙 {r.coins}    ⭐ {r.points}    XP {r.xp}`, 21, { Size = UDim2.new(1, 0, 0, 34), TextXAlignment = CENTER, FontFace = Ui.BLACK, LayoutOrder = 30, Parent = reward })
		Ui.text("Vuelve a la pizzería a por la siguiente", 14, { Size = UDim2.new(1, 0, 0, 20), TextXAlignment = CENTER, TextColor3 = C.grey, LayoutOrder = 31, Parent = reward })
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
		clockText.Text = if not testing and phase == "waiting" then "--:--" else Ui.clock(left)
		phaseText.Text = if testing then "PRUEBA DE MOTO" elseif phase == "playing" then string.upper(if mode then mode.name else "") elseif phase == "countdown" then "EMPIEZA EN" elseif phase == "ready" then "PREPARADOS" elseif phase == "results" then "RESULTADOS" elseif phase == "voting" then "VOTACIÓN" else "ESPERANDO"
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
		timerBar.Visible = o ~= nil and o.total > 0
		if o then
			local info = Config.ORDERS[o.kind]
			cardTitle.Text = `{if o.golden then "✨ DORADA · " else ""}{if o.urgent then "⏱ URGENTE · " else ""}PEDIDO {string.upper(info.label)}`
			cardAddress.Text = `{o.address}\n{o.district}`
			local remaining = if GPSController.route then GPSController.remaining else o.distance
			cardInfo.Text = `🪙 {o.coins}   ·   {math.floor(remaining)} m{if o.total > 0 then `   ·   {Ui.clock(o.deadline - now)}` else ""}`
			if o.total > 0 then
				setTimer((o.deadline - now) / o.total)
			end
		elseif testing then
			cardTitle.Text = "PRUEBA DE MOTO"
			cardAddress.Text = "Conduce libremente por la ciudad"
			cardInfo.Text = "Al acabar vuelves al garaje"
		elseif phase == "playing" then
			cardTitle.Text = "SIN PEDIDO"
			cardAddress.Text = "Entra en Pizza Rush y recoge una pizza en el mostrador"
			cardInfo.Text = if (player:GetAttribute("Streak") or 0) :: number > 1 then `🔥 Racha x{player:GetAttribute("Streak")}` else ""
		else
			cardTitle.Text = "PREPÁRATE"
			cardAddress.Text = "Los pedidos empiezan con la partida"
			cardInfo.Text = if mode then `{mode.icon} {mode.name}` else ""
		end

		local step = GPSController.step
		nav.Visible = step ~= nil and GPSController.route ~= nil and BikeController.ride ~= nil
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
				row.name.Text = `{at}. {e[1].DisplayName}`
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
