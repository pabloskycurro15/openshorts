--!strict
-- Pausa y ajustes. La partida es en línea: abrir la pausa suelta los mandos, no detiene el reloj.
local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local UserInputService = game:GetService("UserInputService")
local Modules = ReplicatedStorage:WaitForChild("Modules")
local Net = require(Modules.Game.Net)
local Ui = require(Modules.UI.Ui)
local Scripts = Players.LocalPlayer:WaitForChild("PlayerScripts")
local CameraController = require(Scripts:WaitForChild("CameraController"))
local ClientState = require(Scripts:WaitForChild("ClientState"))
local InputController = require(Scripts:WaitForChild("InputController"))

local PauseMenu = {}
local C = Ui.COLORS
local pause: Ui.Screen, settings: Ui.Screen
local refreshers: { () -> () } = {}

-- Cambia un ajuste: se aplica al momento y se guarda en el perfil
function PauseMenu.set(name: string, value: any)
	local p = ClientState.profile
	if not p then
		return
	end
	p.settings[name] = value
	ClientState.profileChanged:fire(p)
	Net.event("SaveSettings"):FireServer({ [name] = value })
end

local function rowBox(parent: Instance, order: number, name: string): Frame
	local f = Ui.box({ Size = UDim2.new(1, 0, 0, 46), LayoutOrder = order, Parent = parent })
	Ui.text(name, 18, { Size = UDim2.fromScale(0.42, 1), FontFace = Ui.BOLD, Parent = f })
	return f
end

local function slider(parent: Instance, order: number, name: string, key: string)
	local f = rowBox(parent, order, name)
	local track: TextButton = Ui.make("TextButton", { Text = "", AnchorPoint = Vector2.new(0, 0.5), Position = UDim2.fromScale(0.44, 0.5), Size = UDim2.new(0.44, 0, 0, 16), BackgroundColor3 = C.ink, Corner = "full", Parent = f })
	local fill = Ui.frame({ Size = UDim2.fromScale(0.5, 1), BackgroundColor3 = C.amber, Corner = "full", Parent = track })
	local value = Ui.text("", 16, { AnchorPoint = Vector2.new(1, 0), Position = UDim2.fromScale(1, 0), Size = UDim2.fromScale(0.1, 1), TextXAlignment = Enum.TextXAlignment.Right, Parent = f })
	local function paint(v: number)
		fill.Size = UDim2.fromScale(v, 1)
		value.Text = tostring(math.floor(v * 100 + 0.5))
	end
	local dragging = false
	local current = 0.5
	local function move(x: number)
		current = math.clamp((x - track.AbsolutePosition.X) / math.max(track.AbsoluteSize.X, 1), 0, 1)
		paint(current)
	end
	track.InputBegan:Connect(function(input)
		if input.UserInputType == Enum.UserInputType.MouseButton1 or input.UserInputType == Enum.UserInputType.Touch then
			dragging = true
			move(input.Position.X)
		end
	end)
	UserInputService.InputChanged:Connect(function(input)
		if dragging and (input.UserInputType == Enum.UserInputType.MouseMovement or input.UserInputType == Enum.UserInputType.Touch) then
			move(input.Position.X)
		end
	end)
	UserInputService.InputEnded:Connect(function(input)
		if dragging and (input.UserInputType == Enum.UserInputType.MouseButton1 or input.UserInputType == Enum.UserInputType.Touch) then
			dragging = false
			PauseMenu.set(key, math.floor(current * 100 + 0.5) / 100) -- un solo guardado al soltar
		end
	end)
	table.insert(refreshers, function()
		paint((ClientState.setting(key) or 0.5) :: number)
	end)
end

local function choice(parent: Instance, order: number, name: string, key: string, options: { { any } })
	local f = rowBox(parent, order, name)
	local box = Ui.box({ Position = UDim2.fromScale(0.44, 0), Size = UDim2.fromScale(0.56, 1), List = { "x", 6 }, Parent = f })
	local buttons = {}
	for i, o in options do
		local w = (300 - 6 * (#options - 1)) / #options
		buttons[i] = Ui.button(o[2], { Size = UDim2.fromOffset(w, 38), LayoutOrder = i, Parent = box }, { color = C.panel2, size = 15 }, function()
			PauseMenu.set(key, o[1])
		end)
	end
	table.insert(refreshers, function()
		for i, o in options do
			local on = ClientState.setting(key) == o[1]
			Ui.recolor(buttons[i], if on then C.red else C.panel2)
		end
	end)
end

function PauseMenu.settings(on: boolean)
	settings.show(on)
	for _, fn in refreshers do
		fn()
	end
end

function PauseMenu.toggle()
	local on = not pause.visible()
	if on and (ClientState.screen ~= "city" or ClientState.modal) then
		return
	end
	pause.show(on)
	ClientState.modal = if on then "pause" else nil
end

function PauseMenu.start()
	pause = Ui.screen("PauseMenu", 25)
	Ui.make("TextButton", { Size = UDim2.fromScale(1, 1), BackgroundColor3 = C.ink, BackgroundTransparency = 0.45, Text = "", Parent = pause.root })
	local panel = Ui.frame({ AnchorPoint = Vector2.new(0.5, 0.5), Position = UDim2.fromScale(0.5, 0.5), Size = UDim2.fromOffset(420, 480), Corner = 22, Pad = 26, Stroke = { C.line, 2 }, Parent = pause.root })
	Ui.list("y", 12, Enum.HorizontalAlignment.Center).Parent = panel
	Ui.text("PAUSA", 40, { Size = UDim2.new(1, 0, 0, 48), FontFace = Ui.TITLE, TextXAlignment = Enum.TextXAlignment.Center, TextColor3 = C.amber, LayoutOrder = 1, Parent = panel })
	Ui.text("El reloj de la partida sigue corriendo", 14, { Size = UDim2.new(1, 0, 0, 20), TextXAlignment = Enum.TextXAlignment.Center, TextColor3 = C.grey, LayoutOrder = 2, Parent = panel })
	local wide = UDim2.new(1, 0, 0, 58)
	Ui.button("CONTINUAR", { Size = wide, LayoutOrder = 3, Parent = panel }, { color = C.green, size = 22 }, PauseMenu.toggle)
	Ui.button("RECUPERAR MOTO", { Size = wide, LayoutOrder = 4, Parent = panel }, { color = C.panel2 }, function()
		PauseMenu.toggle()
		InputController.action:fire("recover")
	end)
	Ui.button("CAMBIAR CÁMARA", { Size = wide, LayoutOrder = 5, Parent = panel }, { color = C.panel2 }, CameraController.toggleView)
	Ui.button("AJUSTES", { Size = wide, LayoutOrder = 6, Parent = panel }, { color = C.panel2 }, function()
		PauseMenu.settings(true)
	end)
	Ui.button("SALIR AL MENÚ", { Size = wide, LayoutOrder = 7, Parent = panel }, { color = C.redDark }, function()
		PauseMenu.toggle()
		Net.event("LeaveToMenu"):FireServer()
	end)

	settings = Ui.screen("Settings", 40)
	Ui.make("TextButton", { Size = UDim2.fromScale(1, 1), BackgroundColor3 = C.ink, BackgroundTransparency = 0.4, Text = "", Parent = settings.root })
	local s = Ui.frame({ AnchorPoint = Vector2.new(0.5, 0.5), Position = UDim2.fromScale(0.5, 0.5), Size = UDim2.fromOffset(660, 520), Corner = 22, Pad = 26, Stroke = { C.line, 2 }, Parent = settings.root })
	Ui.list("y", 6).Parent = s
	Ui.text("AJUSTES", 34, { Size = UDim2.new(1, 0, 0, 44), FontFace = Ui.TITLE, TextColor3 = C.amber, LayoutOrder = 0, Parent = s })
	slider(s, 1, "Música", "music")
	slider(s, 2, "Efectos", "effects")
	slider(s, 3, "Sensibilidad de cámara", "sensitivity")
	choice(s, 4, "Calidad gráfica", "quality", { { "auto", "Auto" }, { "low", "Baja" }, { "medium", "Media" }, { "high", "Alta" } })
	choice(s, 5, "Velocímetro", "units", { { "kmh", "km/h" }, { "mph", "mph" } })
	choice(s, 6, "Vibración de cámara", "shake", { { true, "Sí" }, { false, "No" } })
	choice(s, 7, "Invertir cámara vertical", "invertY", { { false, "No" }, { true, "Sí" } })
	Ui.button("LISTO", { Size = UDim2.new(1, 0, 0, 54), LayoutOrder = 20, Parent = s }, { color = C.green, size = 20 }, function()
		PauseMenu.settings(false)
	end)
	ClientState.profileChanged:connect(function()
		if settings.visible() then
			for _, fn in refreshers do
				fn()
			end
		end
	end)
	InputController.action:connect(function(name)
		if name == "pause" then
			PauseMenu.toggle()
		end
	end)
	ClientState.screenChanged:connect(function()
		if pause.visible() then
			pause.show(false)
			ClientState.modal = nil
		end
		settings.show(false)
	end)
end

return PauseMenu
