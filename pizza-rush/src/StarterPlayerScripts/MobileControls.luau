--!strict
-- Controles táctiles de conducción: zona de giro analógica a la izquierda, pedales y botones a la
-- derecha, dentro del alcance de los pulgares.
local GuiService = game:GetService("GuiService")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local UserInputService = game:GetService("UserInputService")
local Ui = require(ReplicatedStorage:WaitForChild("Modules").UI.Ui)
local BikeController = require(script.Parent.BikeController)
local ClientState = require(script.Parent.ClientState)
local InputController = require(script.Parent.InputController)

local MobileControls = {}
local C = Ui.COLORS
local touch = InputController.touch

local function hold(parent: Instance, text: string, x: number, y: number, size: number, color: Color3, set: (boolean) -> ())
	local b: TextButton = Ui.make("TextButton", {
		Text = text, TextSize = size * (if #text > 6 then 0.17 else 0.24), FontFace = Ui.BLACK, TextColor3 = C.white, TextWrapped = true, BackgroundColor3 = color, BackgroundTransparency = 0.3,
		AnchorPoint = Vector2.new(0.5, 0.5), Position = UDim2.new(1, x, 1, y), Size = UDim2.fromOffset(size, size), Corner = "full", Stroke = { C.white, 2 }, Parent = parent,
	})
	local active: { [InputObject]: boolean } = {}
	local function update()
		local on = next(active) ~= nil
		b.BackgroundTransparency = if on then 0 else 0.3
		set(on)
	end
	b.InputBegan:Connect(function(input)
		if input.UserInputType == Enum.UserInputType.Touch or input.UserInputType == Enum.UserInputType.MouseButton1 then
			active[input] = true
			update()
		end
	end)
	-- El dedo puede soltarse fuera del botón
	UserInputService.InputEnded:Connect(function(input)
		if active[input] then
			active[input] = nil
			update()
		end
	end)
	return b
end

function MobileControls.build(): Ui.Screen
	local screen = Ui.screen("MobileControls", 4)
	local root = screen.root
	local up, down = false, false
	local function pedals()
		touch.throttle = (if up then 1 else 0) - (if down then 1 else 0)
	end
	hold(root, "GAS", -92, -96, 128, C.green, function(on)
		up = on
		pedals()
	end)
	hold(root, "FRENO", -226, -72, 100, C.red, function(on)
		down = on
		pedals()
	end)
	hold(root, "SALTO", -66, -222, 92, C.amber, function(on)
		touch.jump = on
	end)
	hold(root, "DERRAPE", -166, -190, 88, C.blue, function(on)
		touch.drift = on
	end)
	hold(root, "CABALLITO", -266, -172, 84, Color3.fromRGB(150, 70, 240), function(on)
		touch.wheelie = on
	end)
	for i, b in { { "↺", "recover" }, { "🔊", "horn" }, { "👁", "camera" } } do
		Ui.button(b[1], {
			AnchorPoint = Vector2.new(0.5, 0.5), Position = UDim2.new(1, -56 - (i - 1) * 74, 1, -326), Size = UDim2.fromOffset(60, 60), BackgroundTransparency = 0.25, Parent = root,
		}, { color = C.panel2, size = 26, corner = 30 }, function()
			InputController.action:fire(b[2])
		end)
	end

	-- Giro: se pulsa en cualquier punto de la zona y se desliza
	local zone = Ui.box({ Name = "SteerZone", Size = UDim2.new(0.42, 0, 0.62, 0), Position = UDim2.fromScale(0, 0.38), Active = true, Parent = root })
	local base = Ui.frame({ AnchorPoint = Vector2.new(0.5, 0.5), Position = UDim2.new(0, 150, 1, -118), Size = UDim2.fromOffset(220, 74), BackgroundColor3 = C.ink, BackgroundTransparency = 0.45, Corner = "full", Stroke = { C.white, 2 }, Parent = zone })
	local knob = Ui.frame({ AnchorPoint = Vector2.new(0.5, 0.5), Position = UDim2.fromScale(0.5, 0.5), Size = UDim2.fromOffset(66, 66), BackgroundColor3 = C.cream, Corner = "full", Parent = base })
	local finger: InputObject? = nil
	local originX = 0
	zone.InputBegan:Connect(function(input)
		if input.UserInputType == Enum.UserInputType.Touch and not finger then
			finger = input
			originX = input.Position.X
		end
	end)
	UserInputService.InputChanged:Connect(function(input)
		if input == finger then
			local v = math.clamp((input.Position.X - originX) / 70, -1, 1)
			touch.steer = v
			knob.Position = UDim2.new(0.5, v * 74, 0.5, 0)
		end
	end)
	UserInputService.InputEnded:Connect(function(input)
		if input == finger then
			finger = nil
			touch.steer = 0
			knob.Position = UDim2.fromScale(0.5, 0.5)
		end
	end)
	return screen
end

function MobileControls.start()
	if not UserInputService.TouchEnabled then
		return
	end
	local screen = MobileControls.build()
	local function refresh()
		local on = BikeController.ride ~= nil and ClientState.screen == "city"
		screen.show(on)
		-- La palanca de caminar de Roblox solo hace falta a pie
		GuiService.TouchControlsEnabled = not on and ClientState.screen == "city"
		if not on then
			touch.throttle, touch.steer, touch.drift, touch.jump, touch.wheelie = 0, 0, false, false, false
		end
	end
	BikeController.changed:connect(refresh)
	ClientState.screenChanged:connect(refresh)
	refresh()
end

return MobileControls
