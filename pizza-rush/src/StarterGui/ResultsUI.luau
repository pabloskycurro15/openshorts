--!strict
-- Resultados al acabar la partida: ganador, clasificación, premios y récords
local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local Modules = ReplicatedStorage:WaitForChild("Modules")
local Modes = require(Modules.Game.Modes)
local Net = require(Modules.Game.Net)
local State = require(Modules.Game.State)
local Ui = require(Modules.UI.Ui)
local Scripts = Players.LocalPlayer:WaitForChild("PlayerScripts")
local ClientState = require(Scripts:WaitForChild("ClientState"))
local SoundController = require(Scripts:WaitForChild("SoundController"))

local ResultsUI = {}
local C = Ui.COLORS
local MEDAL = { "🥇", "🥈", "🥉" }

function ResultsUI.start()
	local screen = Ui.screen("ResultsUI", 22)
	Ui.frame({ Size = UDim2.fromScale(1, 1), BackgroundColor3 = C.ink, BackgroundTransparency = 0.35, Parent = screen.root })
	local panel = Ui.frame({ AnchorPoint = Vector2.new(0.5, 0.5), Position = UDim2.fromScale(0.5, 0.5), Size = UDim2.fromOffset(900, 524), Corner = 26, Stroke = { C.amber, 3 }, Parent = screen.root })
	local title = Ui.text("", 40, { Position = UDim2.fromOffset(30, 16), Size = UDim2.new(1, -60, 0, 50), FontFace = Ui.TITLE, TextColor3 = C.amber, TextXAlignment = Enum.TextXAlignment.Center, Parent = panel })
	local list = Ui.scroll({ Position = UDim2.fromOffset(30, 82), Size = UDim2.fromOffset(500, 416), Parent = panel }, Ui.list("y", 6))
	local mine = Ui.frame({ Position = UDim2.fromOffset(556, 82), Size = UDim2.fromOffset(314, 416), BackgroundColor3 = C.panel2, Corner = 18, Pad = 20, Parent = panel })
	Ui.list("y", 10).Parent = mine

	Net.event("Results").OnClientEvent:Connect(function(r: any)
		local mode = Modes.byId[r.mode] or Modes.LIST[1]
		title.Text = if r.team then (if r.team == "win" then "🏆 ¡TU EQUIPO GANA!" elseif r.team == "tie" then "🤝 EMPATE" else "HA GANADO EL OTRO EQUIPO") .. `  ·  🔴 {r.red} – {r.green} 🟢` elseif r.winner then `🏆 GANA {Ui.upper(r.winner)}` else "NADIE HA REPARTIDO ESTA VEZ"
		Ui.clear(list)
		for i, row in r.rows do
			local me = row.userId == Players.LocalPlayer.UserId
			local f = Ui.frame({ Size = UDim2.new(1, -12, 0, 44), LayoutOrder = i, BackgroundColor3 = if me then C.red else C.panel2, Corner = 12, Parent = list })
			Ui.text(MEDAL[i] or tostring(i), 20, { Size = UDim2.fromOffset(50, 44), TextXAlignment = Enum.TextXAlignment.Center, FontFace = Ui.BLACK, Parent = f })
			Ui.text(`{if row.team == "rojo" then "🔴 " elseif row.team == "verde" then "🟢 " else ""}{row.name}{if row.time then `  ·  ⏱ {Ui.clock(row.time)}` else ""}`, 18, { Position = UDim2.fromOffset(54, 0), Size = UDim2.new(1, -240, 1, 0), FontFace = Ui.BOLD, TextWrapped = false, TextTruncate = Enum.TextTruncate.AtEnd, Parent = f })
			Ui.text(`🍕 {row.pizzas}    ⭐ {row.points}`, 17, { AnchorPoint = Vector2.new(1, 0), Position = UDim2.new(1, -14, 0, 0), Size = UDim2.fromOffset(180, 44), TextXAlignment = Enum.TextXAlignment.Right, FontFace = Ui.BOLD, Parent = f })
		end
		Ui.clear(mine)
		local function line(order: number, label: string, value: string, color: Color3?)
			local f = Ui.box({ Size = UDim2.new(1, 0, 0, 34), LayoutOrder = order, Parent = mine })
			Ui.text(label, 17, { Size = UDim2.fromScale(0.62, 1), TextColor3 = C.grey, Parent = f })
			Ui.text(value, 21, { Position = UDim2.fromScale(0.5, 0), Size = UDim2.fromScale(0.5, 1), TextXAlignment = Enum.TextXAlignment.Right, FontFace = Ui.BLACK, TextColor3 = color or C.cream, Parent = f })
		end
		Ui.text("TU PARTIDA", 22, { Size = UDim2.new(1, 0, 0, 30), FontFace = Ui.BLACK, TextColor3 = C.amber, LayoutOrder = 0, Parent = mine })
		line(1, "Puesto", `{r.position}º de {#r.rows}`)
		line(2, "Por repartos", `+{Ui.coins(r.earned)}`, C.amber)
		line(3, "Premio final", `+{Ui.coins(r.coins)}`, C.amber)
		line(4, "Mejor racha", `x{r.streak}`)
		line(5, mode.icon, mode.name)
		if r.record then
			Ui.text("🎉 ¡Nuevo récord personal!", 18, { Size = UDim2.new(1, 0, 0, 40), LayoutOrder = 6, FontFace = Ui.BOLD, TextColor3 = C.amber, Parent = mine })
		end
		if ClientState.screen == "city" then
			ClientState.modal = "results"
			screen.show(true)
			SoundController.play(if r.position == 1 then "success" else "coins")
		end
	end)
	local function close()
		if screen.visible() then
			screen.show(false)
			if ClientState.modal == "results" then
				ClientState.modal = nil
			end
		end
	end
	State.watch("Phase", function(phase)
		if phase ~= "results" then
			close()
		end
	end)
	ClientState.screenChanged:connect(close)
end

return ResultsUI
