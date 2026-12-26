--!strict
-- Portada: título, EMPEZAR y GARAJE, con acceso a personaje, progreso y ajustes.
local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local RunService = game:GetService("RunService")
local Modules = ReplicatedStorage:WaitForChild("Modules")
local Config = require(Modules.Game.Config)
local Economy = require(Modules.Game.Economy)
local Modes = require(Modules.Game.Modes)
local Net = require(Modules.Game.Net)
local State = require(Modules.Game.State)
local Ui = require(Modules.UI.Ui)
local Scripts = Players.LocalPlayer:WaitForChild("PlayerScripts")
local ClientState = require(Scripts:WaitForChild("ClientState"))
local ProgressUI = require(script.Parent:WaitForChild("ProgressUI"))
local PauseMenu = require(script.Parent:WaitForChild("PauseMenu"))
local GarageUI = require(script.Parent:WaitForChild("GarageUI"))

local MainMenu = {}
local C = Ui.COLORS

function MainMenu.start()
	local screen = Ui.screen("MainMenu", 6)
	local root = screen.root
	local shade = Ui.frame({ Size = UDim2.fromScale(0.62, 1), BackgroundColor3 = C.ink, Parent = root })
	Ui.make("UIGradient", { Transparency = NumberSequence.new({ NumberSequenceKeypoint.new(0, 0.12), NumberSequenceKeypoint.new(0.6, 0.45), NumberSequenceKeypoint.new(1, 1) }), Parent = shade })
	local left = Ui.box({ AnchorPoint = Vector2.new(0, 0.5), Position = UDim2.new(0, 64, 0.5, 6), Size = UDim2.fromOffset(500, 520), Parent = root })
	Ui.list("y", 12).Parent = left
	local title = Ui.text("PIZZA RUSH", 92, { Size = UDim2.new(1, 0, 0, 112), FontFace = Ui.TITLE, TextColor3 = C.white, TextWrapped = false, LayoutOrder = 1, Parent = left })
	-- Un ImageLabel "Logo" en ReplicatedStorage.UIAssets sustituye al título escrito
	local art = ReplicatedStorage:FindFirstChild("UIAssets") and (ReplicatedStorage :: any).UIAssets:FindFirstChild("Logo")
	if art and art:IsA("ImageLabel") then
		local logo = art:Clone()
		logo.LayoutOrder = 1
		logo.Parent = left
		title.Visible = false
	end
	Ui.make("UIStroke", { Color = C.redDark, Thickness = 5, Parent = title })
	Ui.make("UIGradient", { Color = ColorSequence.new(Color3.fromRGB(255, 224, 120), Color3.fromRGB(255, 96, 60)), Rotation = 90, Parent = title })
	Ui.text("La ciudad no espera. ¡Entrega más rápido que nadie!", 19, { Size = UDim2.new(1, 40, 0, 30), LayoutOrder = 2, Parent = left })
	local status = Ui.text("", 15, { Size = UDim2.new(1, 0, 0, 24), LayoutOrder = 3, TextColor3 = C.amber, FontFace = Ui.BOLD, Parent = left })
	local play: TextButton
	play = Ui.button("EMPEZAR", { Size = UDim2.fromOffset(400, 84), LayoutOrder = 4, Parent = left }, { size = 40, font = Ui.TITLE, corner = 20 }, function()
		Net.event("Play"):FireServer()
	end)
	Ui.button("GARAJE", { Size = UDim2.fromOffset(400, 62), LayoutOrder = 5, Parent = left }, { color = C.amber, textColor = C.ink, size = 28, font = Ui.TITLE, corner = 18 }, function()
		GarageUI.open("motos")
	end)
	local row = Ui.box({ Size = UDim2.fromOffset(400, 52), LayoutOrder = 6, List = { "x", 8 }, Parent = left })
	local small: Ui.ButtonOptions = { color = C.panel2, size = 16 }
	Ui.button("PERSONAJE", { Size = UDim2.fromOffset(128, 52), Parent = row }, small, function()
		GarageUI.open("ropa")
	end)
	local progress = Ui.button("PROGRESO", { Size = UDim2.fromOffset(128, 52), Parent = row }, small, ProgressUI.toggle)
	Ui.button("AJUSTES", { Size = UDim2.fromOffset(128, 52), Parent = row }, small, function()
		PauseMenu.settings(true)
	end)
	local badge = Ui.text("!", 15, { AnchorPoint = Vector2.new(0.5, 0.5), Position = UDim2.new(1, -8, 0, 6), Size = UDim2.fromOffset(24, 24), BackgroundTransparency = 0, BackgroundColor3 = C.red, Corner = "full", TextXAlignment = Enum.TextXAlignment.Center, FontFace = Ui.BLACK, Visible = false, Parent = progress })

	-- Nivel y monedas
	local card = Ui.frame({ AnchorPoint = Vector2.new(1, 0), Position = UDim2.new(1, -28, 0, 22), Size = UDim2.fromOffset(280, 78), BackgroundTransparency = 0.15, Corner = 18, Parent = root })
	local level = Ui.text("", 18, { Position = UDim2.fromOffset(18, 10), Size = UDim2.fromOffset(120, 24), FontFace = Ui.BLACK, Parent = card })
	local coins = Ui.text("", 20, { AnchorPoint = Vector2.new(1, 0), Position = UDim2.new(1, -18, 0, 10), Size = UDim2.fromOffset(140, 24), TextXAlignment = Enum.TextXAlignment.Right, FontFace = Ui.BLACK, TextColor3 = C.amber, Parent = card })
	local _, setXp = Ui.bar({ Position = UDim2.new(0, 18, 1, -30), Size = UDim2.new(1, -36, 0, 12), Parent = card }, C.amber)
	local temp = Ui.text("⚠ Datos temporales: hoy no se guardará el progreso", 14, { AnchorPoint = Vector2.new(1, 0), Position = UDim2.new(1, -28, 0, 106), Size = UDim2.fromOffset(360, 24), TextXAlignment = Enum.TextXAlignment.Right, TextColor3 = C.amber, Visible = false, Parent = root })

	local function refresh()
		local p = ClientState.profile
		if p then
			local l, xp, need = Economy.level(p.xp)
			level.Text = `NIVEL {l}`
			coins.Text = `🪙 {Ui.coins(p.coins)}`
			setXp(xp / need)
			temp.Visible = p.temporary == true
			badge.Visible = ProgressUI.pending(p) > 0
		end
		Ui.setDisabled(play, p == nil)
	end
	ClientState.profileChanged:connect(refresh)
	refresh()

	local acc = 0
	RunService.PreRender:Connect(function(dt)
		local on = ClientState.screen == "menu"
		if screen.visible() ~= on then
			screen.show(on)
		end
		acc += dt
		if on and acc > 0.3 then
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
