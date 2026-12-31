--!strict
-- Portada: título animado, el repartidor apoyado en su moto, EMPEZAR, garaje, tienda y casa.
local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local RunService = game:GetService("RunService")
local Modules = ReplicatedStorage:WaitForChild("Modules")
local Config = require(Modules.Game.Config)
local Economy = require(Modules.Game.Economy)
local Estate = require(Modules.Game.Estate)
local Modes = require(Modules.Game.Modes)
local Net = require(Modules.Game.Net)
local State = require(Modules.Game.State)
local Ui = require(Modules.UI.Ui)
local Scripts = Players.LocalPlayer:WaitForChild("PlayerScripts")
local ClientState = require(Scripts:WaitForChild("ClientState"))
local HomeController = require(Scripts:WaitForChild("HomeController"))
local ProgressUI = require(script.Parent:WaitForChild("ProgressUI"))
local PauseMenu = require(script.Parent:WaitForChild("PauseMenu"))
local GarageUI = require(script.Parent:WaitForChild("GarageUI"))
local StoreUI = require(script.Parent:WaitForChild("StoreUI"))

local MainMenu = {}
local C = Ui.COLORS
-- Ancho de cada letra del título respecto a su altura
local WIDTH = { P = 0.62, I = 0.34, Z = 0.62, A = 0.7, R = 0.66, U = 0.66, S = 0.6, H = 0.68, [" "] = 0.26 } :: { [string]: number }

function MainMenu.start()
	local screen = Ui.screen("MainMenu", 6)
	local root = screen.root
	local shade = Ui.frame({ Size = UDim2.fromScale(0.66, 1), BackgroundColor3 = C.ink, Parent = root })
	Ui.make("UIGradient", { Transparency = NumberSequence.new({ NumberSequenceKeypoint.new(0, 0.1), NumberSequenceKeypoint.new(0.6, 0.45), NumberSequenceKeypoint.new(1, 1) }), Parent = shade })

	-- Pizzas y chispas que flotan por detrás del menú
	local sky = Ui.box({ Size = UDim2.fromScale(1, 1), ClipsDescendants = true, Parent = root })
	local floats: { { label: TextLabel, x: number, speed: number, phase: number } } = {}
	for i = 1, 16 do
		local spark = i % 3 ~= 0
		local label = Ui.text(if spark then "✦" else "🍕", if spark then 12 + i % 5 * 3 else 26 + i % 4 * 6, { AnchorPoint = Vector2.new(0.5, 0.5), Size = UDim2.fromOffset(60, 60), TextXAlignment = Enum.TextXAlignment.Center, TextColor3 = if i % 2 == 0 then C.amber else Color3.fromRGB(255, 110, 60), Parent = sky })
		floats[i] = { label = label, x = (i * 0.618) % 1, speed = 0.02 + (i * 7 % 10) * 0.004, phase = (i * 0.37) % 1 }
	end

	local left = Ui.box({ AnchorPoint = Vector2.new(0, 0.5), Position = UDim2.new(0, 56, 0.5, 14), Size = UDim2.fromOffset(700, 480), Parent = root })
	-- Título: cada letra cae en su sitio y después ondea
	local title = Ui.box({ Name = "PizzaRush", Size = UDim2.new(1, 0, 0, 140), Parent = left })
	local letters: { { box: Frame, x: number } } = {}
	local x = 0
	for i = 1, #"PIZZA RUSH" do
		local ch = string.sub("PIZZA RUSH", i, i)
		local w = WIDTH[ch] * 124
		if ch ~= " " then
			local box = Ui.box({ Position = UDim2.fromOffset(x, 0), Size = UDim2.fromOffset(w, 140), Parent = title })
			local wide = { Position = UDim2.new(0.5, 0, 0, 0), AnchorPoint = Vector2.new(0.5, 0), Size = UDim2.new(1, 40, 1, 0), FontFace = Ui.TITLE, TextXAlignment = Enum.TextXAlignment.Center, TextWrapped = false, Parent = box }
			local shadow = table.clone(wide) :: any
			shadow.Position, shadow.TextColor3 = UDim2.new(0.5, 7, 0, 8), Color3.fromRGB(110, 14, 18)
			Ui.text(ch, 124, shadow)
			local face = table.clone(wide) :: any
			face.TextColor3 = C.white
			local label = Ui.text(ch, 124, face)
			Ui.make("UIStroke", { Color = C.redDark, Thickness = 6, Parent = label })
			Ui.make("UIGradient", { Color = ColorSequence.new({ ColorSequenceKeypoint.new(0, Color3.fromRGB(255, 244, 170)), ColorSequenceKeypoint.new(0.45, Color3.fromRGB(255, 190, 50)), ColorSequenceKeypoint.new(1, Color3.fromRGB(255, 70, 40)) }), Rotation = 90, Parent = label })
			table.insert(letters, { box = box, x = x })
		end
		x += w
	end
	-- Un ImageLabel "Logo" en ReplicatedStorage.UIAssets sustituye al título escrito
	local art = ReplicatedStorage:FindFirstChild("UIAssets") and (ReplicatedStorage :: any).UIAssets:FindFirstChild("Logo")
	if art and art:IsA("ImageLabel") then
		art:Clone().Parent = left
		title.Visible = false
	end
	Ui.text("La ciudad no espera. ¡Entrega más rápido que nadie!", 20, { Position = UDim2.fromOffset(4, 146), Size = UDim2.fromOffset(620, 28), FontFace = Ui.BOLD, Parent = left })
	local status = Ui.text("", 15, { Position = UDim2.fromOffset(4, 176), Size = UDim2.fromOffset(640, 24), TextColor3 = C.amber, FontFace = Ui.BOLD, Parent = left })

	local play = Ui.button("▶  EMPEZAR", { Position = UDim2.fromOffset(0, 212), Size = UDim2.fromOffset(452, 88), Parent = left }, { size = 42, font = Ui.TITLE, corner = 22 }, function()
		Net.event("Play"):FireServer()
	end)
	Ui.make("UIGradient", { Color = ColorSequence.new(Color3.new(1, 1, 1), Color3.fromRGB(255, 190, 170)), Rotation = 90, Parent = play })
	local ring = Ui.make("UIStroke", { Color = C.amber, Thickness = 3, ApplyStrokeMode = Enum.ApplyStrokeMode.Border, Parent = play })
	local entries: { { button: GuiObject, at: UDim2 } } = { { button = play, at = play.Position } }
	local function entry(text: string, px: number, py: number, w: number, h: number, options: Ui.ButtonOptions, fn: () -> ()): TextButton
		local b = Ui.button(text, { Position = UDim2.fromOffset(px, py), Size = UDim2.fromOffset(w, h), Parent = left }, options, fn)
		table.insert(entries, { button = b, at = b.Position })
		return b
	end
	local big: Ui.ButtonOptions = { color = C.amber, textColor = C.ink, size = 21, font = Ui.BLACK, corner = 18 }
	entry("🏍️ GARAJE", 0, 314, 144, 66, big, function()
		GarageUI.open("motos")
	end)
	entry("🛒 TIENDA", 154, 314, 144, 66, big, function()
		StoreUI.open("casas")
	end)
	entry("🏠 MI CASA", 308, 314, 144, 66, big, function()
		local p = ClientState.profile
		if p then
			HomeController.enter(p.home or Estate.DEFAULT_HOUSE)
		end
	end)
	local small: Ui.ButtonOptions = { color = C.panel2, size = 16, corner = 14 }
	local progress = entry("PROGRESO", 0, 392, 221, 50, small, ProgressUI.toggle)
	entry("AJUSTES", 231, 392, 221, 50, small, function()
		PauseMenu.settings(true)
	end)
	local badge = Ui.text("!", 15, { AnchorPoint = Vector2.new(0.5, 0.5), Position = UDim2.new(1, -8, 0, 6), Size = UDim2.fromOffset(24, 24), BackgroundTransparency = 0, BackgroundColor3 = C.red, Corner = "full", TextXAlignment = Enum.TextXAlignment.Center, FontFace = Ui.BLACK, Visible = false, Parent = progress })

	-- Pepperones
	local card = Ui.frame({ AnchorPoint = Vector2.new(1, 0), Position = UDim2.new(1, -28, 0, 22), Size = UDim2.fromOffset(270, 62), BackgroundTransparency = 0.12, Corner = 20, Stroke = { C.amber, 2 }, Parent = root })
	local coins = Ui.text("", 26, { Position = UDim2.fromOffset(0, 6), Size = UDim2.new(1, 0, 0, 32), TextXAlignment = Enum.TextXAlignment.Center, FontFace = Ui.BLACK, TextColor3 = C.amber, Parent = card })
	Ui.text(Ui.upper(Config.COIN.many), 12, { Position = UDim2.fromOffset(0, 38), Size = UDim2.new(1, 0, 0, 16), TextXAlignment = Enum.TextXAlignment.Center, FontFace = Ui.BOLD, TextColor3 = C.grey, Parent = card })
	local temp = Ui.text("⚠ Datos temporales: hoy no se guardará el progreso", 14, { AnchorPoint = Vector2.new(1, 0), Position = UDim2.new(1, -28, 0, 92), Size = UDim2.fromOffset(360, 24), TextXAlignment = Enum.TextXAlignment.Right, TextColor3 = C.amber, Visible = false, Parent = root })

	local function refresh()
		local p = ClientState.profile
		if p then
			coins.Text = `🪙 {Economy.number(p.coins)}`
			temp.Visible = p.temporary == true
			badge.Visible = ProgressUI.pending(p) > 0
		end
		Ui.setDisabled(play, p == nil)
	end
	ClientState.profileChanged:connect(refresh)
	refresh()

	local acc, began = 0, 0
	RunService.PreRender:Connect(function(dt)
		local on = ClientState.screen == "menu"
		if screen.visible() ~= on then
			screen.show(on)
			began = os.clock()
		end
		if not on then
			return
		end
		local t = os.clock() - began
		for i, l in letters do
			local k = math.clamp((t - i * 0.07) / 0.5, 0, 1)
			local drop = (1 - k) ^ 2 * -320 + math.sin(k * math.pi) * 14 -- cae y rebota
			l.box.Position = UDim2.fromOffset(l.x, drop + (if k >= 1 then math.sin(t * 2.4 - i * 0.55) * 4 else 0))
			l.box.Rotation = if k >= 1 then math.sin(t * 1.7 - i * 0.6) * 1.6 else (1 - k) * (if i % 2 == 0 then 24 else -24)
		end
		for i, e in entries do
			local k = 1 - (1 - math.clamp((t - 0.55 - i * 0.07) / 0.45, 0, 1)) ^ 3
			e.button.Position = e.at + UDim2.fromOffset((k - 1) * 760, 0)
		end
		ring.Transparency = 0.45 + 0.45 * math.sin(t * 4)
		for _, f in floats do
			local v = (f.phase + t * f.speed) % 1
			f.label.Position = UDim2.fromScale(f.x + math.sin(t * 0.7 + f.phase * 9) * 0.015, 1.06 - v * 1.12)
			f.label.Rotation = t * 24 * (if f.phase > 0.5 then 1 else -1)
			f.label.TextTransparency = 0.35 + 0.5 * math.abs(v - 0.5) * 2 * 0.9
		end
		acc += dt
		if acc > 0.3 then
			acc = 0
			local n = 0
			for _, p in Players:GetPlayers() do
				n += if p:GetAttribute("Activity") == "city" then 1 else 0
			end
			local phase = State.get("Phase")
			local mode = Modes.byId[State.get("Mode") or "clasico"]
			local left = (State.get("PhaseEnds") or 0) - workspace:GetServerTimeNow()
			status.Text = `{mode.icon} {mode.name}  ·  {n}/{Config.MAX_PLAYERS} repartiendo` .. (if phase == "playing" then `  ·  quedan {Ui.clock(left)}` elseif phase == "waiting" then "  ·  lista para empezar" else "  ·  a punto de empezar")
		end
	end)
end

return MainMenu
