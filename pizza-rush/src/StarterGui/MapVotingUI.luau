--!strict
-- Votación del siguiente mapa/modo con recuento en directo
local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local RunService = game:GetService("RunService")
local Modules = ReplicatedStorage:WaitForChild("Modules")
local Modes = require(Modules.Game.Modes)
local Net = require(Modules.Game.Net)
local State = require(Modules.Game.State)
local Ui = require(Modules.UI.Ui)
local Scripts = Players.LocalPlayer:WaitForChild("PlayerScripts")
local ClientState = require(Scripts:WaitForChild("ClientState"))

local MapVotingUI = {}
local C = Ui.COLORS
local HUES = { clasico = Color3.fromRGB(196, 60, 44), neon = Color3.fromRGB(110, 50, 190), tormenta = Color3.fromRGB(60, 84, 120), rampas = Color3.fromRGB(230, 120, 30), largo = Color3.fromRGB(40, 120, 110), costa = Color3.fromRGB(30, 150, 180), sierra = Color3.fromRGB(70, 120, 60), dorada = Color3.fromRGB(196, 146, 30) }

function MapVotingUI.start()
	local screen = Ui.screen("MapVotingUI", 23)
	Ui.frame({ Size = UDim2.fromScale(1, 1), BackgroundColor3 = C.ink, BackgroundTransparency = 0.35, Parent = screen.root })
	Ui.text("VOTA LA PRÓXIMA PARTIDA", 42, { AnchorPoint = Vector2.new(0.5, 0.5), Position = UDim2.new(0.5, 0, 0.5, -220), Size = UDim2.fromOffset(900, 54), FontFace = Ui.TITLE, TextColor3 = C.amber, TextXAlignment = Enum.TextXAlignment.Center, Parent = screen.root })
	local clock = Ui.text("", 20, { AnchorPoint = Vector2.new(0.5, 0.5), Position = UDim2.new(0.5, 0, 0.5, -178), Size = UDim2.fromOffset(700, 28), TextXAlignment = Enum.TextXAlignment.Center, FontFace = Ui.BOLD, Parent = screen.root })
	local row = Ui.box({ AnchorPoint = Vector2.new(0.5, 0.5), Position = UDim2.new(0.5, 0, 0.5, 40), Size = UDim2.fromOffset(1080, 350), Parent = screen.root })
	Ui.list("x", 16, Enum.HorizontalAlignment.Center).Parent = row
	local cards: { { button: TextButton, count: TextLabel, stroke: UIStroke } } = {}

	local function build()
		Ui.clear(row)
		table.clear(cards)
		for i, id in string.split(State.get("VoteOptions") or "", ",") do
			local mode = Modes.byId[id]
			if mode then
				local b = Ui.button("", { Size = UDim2.fromOffset(250, 340), LayoutOrder = i, Parent = row }, { color = (HUES :: any)[id] or C.panel2, corner = 22 }, function()
					Net.event("Vote"):FireServer(i)
					for k, c in cards do
						c.stroke.Transparency = if k == i then 0 else 1
					end
				end)
				Ui.text(mode.icon, 82, { Position = UDim2.fromOffset(0, 14), Size = UDim2.new(1, 0, 0, 104), TextXAlignment = Enum.TextXAlignment.Center, Parent = b })
				Ui.text(mode.name, 25, { Position = UDim2.fromOffset(12, 122), Size = UDim2.new(1, -24, 0, 58), TextXAlignment = Enum.TextXAlignment.Center, FontFace = Ui.TITLE, Parent = b })
				Ui.text(mode.description, 15, { Position = UDim2.fromOffset(16, 182), Size = UDim2.new(1, -32, 0, 76), TextXAlignment = Enum.TextXAlignment.Center, TextYAlignment = Enum.TextYAlignment.Top, Parent = b })
				local count = Ui.text("0 votos", 20, { AnchorPoint = Vector2.new(0.5, 1), Position = UDim2.new(0.5, 0, 1, -16), Size = UDim2.fromOffset(180, 42), BackgroundTransparency = 0.35, BackgroundColor3 = C.ink, Corner = "full", TextXAlignment = Enum.TextXAlignment.Center, FontFace = Ui.BLACK, Parent = b })
				local stroke = Ui.make("UIStroke", { Color = C.cream, Thickness = 5, Transparency = 1, ApplyStrokeMode = Enum.ApplyStrokeMode.Border, Parent = b })
				cards[i] = { button = b, count = count, stroke = stroke }
			end
		end
	end
	local function show(on: boolean)
		if on == screen.visible() then
			return
		end
		if on then
			build()
		end
		screen.show(on)
		if on then
			ClientState.modal = "voting"
		elseif ClientState.modal == "voting" then
			ClientState.modal = nil
		end
	end
	State.watch("Votes", function(text)
		for i, n in string.split(text or "", ",") do
			if cards[i] then
				cards[i].count.Text = if n == "1" then "1 voto" else `{n} votos`
			end
		end
	end)
	RunService.PreRender:Connect(function()
		local voting = State.get("Phase") == "voting"
		show(voting and ClientState.screen == "city" and Players.LocalPlayer:GetAttribute("Activity") == "city")
		if screen.visible() then
			clock.Text = `Quedan {Ui.clock((State.get("PhaseEnds") or 0) - workspace:GetServerTimeNow())} · los empates se deciden al azar`
		end
	end)
end

return MapVotingUI
