--!strict
-- Votación del siguiente tipo de partida con recuento en directo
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
local rgb = Color3.fromRGB
local HUES = {
	clasico = rgb(196, 60, 44), expres = rgb(214, 150, 20), contrarreloj = rgb(200, 40, 90), vidas = rgb(176, 24, 60), equipos = rgb(48, 130, 70), carrera = rgb(40, 90, 190),
	caliente = rgb(226, 84, 20), acrobacias = rgb(230, 120, 30), maraton = rgb(70, 80, 160), neon = rgb(110, 50, 190), tormenta = rgb(60, 84, 120), dorada = rgb(196, 146, 30),
	largo = rgb(40, 120, 110), costa = rgb(30, 150, 180), sierra = rgb(70, 120, 60),
}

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
				Ui.text(mode.description, 15, { Position = UDim2.fromOffset(16, 182), Size = UDim2.new(1, -32, 0, 60), TextXAlignment = Enum.TextXAlignment.Center, TextYAlignment = Enum.TextYAlignment.Top, Parent = b })
				Ui.text(mode.rule, 14, { Position = UDim2.fromOffset(12, 240), Size = UDim2.new(1, -24, 0, 36), BackgroundTransparency = 0.7, BackgroundColor3 = C.white, Corner = 10, TextXAlignment = Enum.TextXAlignment.Center, FontFace = Ui.BLACK, Parent = b })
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
