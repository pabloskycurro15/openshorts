--!strict
-- Recompensa diaria, misiones, logros y estadísticas
local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local Modules = ReplicatedStorage:WaitForChild("Modules")
local Net = require(Modules.Game.Net)
local Progress = require(Modules.Game.Progress)
local Ui = require(Modules.UI.Ui)
local Scripts = Players.LocalPlayer:WaitForChild("PlayerScripts")
local ClientState = require(Scripts:WaitForChild("ClientState"))
local SoundController = require(Scripts:WaitForChild("SoundController"))

local ProgressUI = {}
local C = Ui.COLORS
local screen: Ui.Screen
local list: ScrollingFrame

-- Premios listos para recoger
function ProgressUI.pending(profile: any): number
	local n = 0
	if Progress.dailyAvailable(profile, Progress.day(workspace:GetServerTimeNow())) then
		n += 1
	end
	for _, m in profile.missions.list do
		local g = Progress.missionById[m.id]
		n += if g and not m.claimed and m.value >= g.goal then 1 else 0
	end
	for _, a in Progress.ACHIEVEMENTS do
		n += if not profile.claimed[a.id] and Progress.achieved(profile, a.id) then 1 else 0
	end
	return n
end

local function claim(what: string, id: string)
	local ok, text = Net.func("Claim"):InvokeServer(what, id)
	ClientState.toast:fire(text or (if ok then "¡Recogido!" else "No disponible"), if ok then "goal" else "warn")
	if ok then
		SoundController.play("coins")
	end
end

local order = 0
local function header(text: string)
	order += 1
	Ui.text(text, 20, { Size = UDim2.new(1, -14, 0, 34), FontFace = Ui.BLACK, TextColor3 = C.amber, LayoutOrder = order, Parent = list })
end

local function row(name: string, value: number, goal: number, coins: number, claimed: boolean, onClaim: () -> ())
	order += 1
	local f = Ui.frame({ Size = UDim2.new(1, -14, 0, 58), BackgroundColor3 = C.panel2, Corner = 12, LayoutOrder = order, Parent = list })
	Ui.text(name, 16, { Position = UDim2.fromOffset(14, 6), Size = UDim2.new(1, -250, 0, 24), FontFace = Ui.BOLD, Parent = f })
	local _, set = Ui.bar({ Position = UDim2.new(0, 14, 1, -20), Size = UDim2.new(1, -340, 0, 9), Parent = f }, C.green)
	set(value / goal)
	Ui.text(`{math.floor(math.min(value, goal))}/{goal}`, 14, { Position = UDim2.new(1, -316, 1, -27), Size = UDim2.fromOffset(86, 22), TextColor3 = C.grey, Parent = f })
	Ui.text(`🪙 {Ui.coins(coins)}`, 16, { AnchorPoint = Vector2.new(1, 0.5), Position = UDim2.new(1, -140, 0.5, 0), Size = UDim2.fromOffset(100, 24), FontFace = Ui.BOLD, TextXAlignment = Enum.TextXAlignment.Right, Parent = f })
	local done = value >= goal
	local b = Ui.button(if claimed then "HECHO" else "RECOGER", { AnchorPoint = Vector2.new(1, 0.5), Position = UDim2.new(1, -12, 0.5, 0), Size = UDim2.fromOffset(116, 40), Parent = f }, { color = if claimed then C.panel else C.green, size = 15 }, onClaim)
	Ui.setDisabled(b, claimed or not done)
end

function ProgressUI.refresh()
	local p = ClientState.profile
	if not p or not screen.visible() then
		return
	end
	Ui.clear(list)
	order = 0
	header("RECOMPENSA DIARIA")
	local available, streak, coins = Progress.dailyAvailable(p, Progress.day(workspace:GetServerTimeNow()))
	order += 1
	local days = Ui.box({ Size = UDim2.new(1, -14, 0, 74), LayoutOrder = order, List = { "x", 8 }, Parent = list })
	for i, amount in Progress.DAILY do
		local today = i == streak
		local taken = i < streak or (today and not available)
		local d = Ui.frame({ Size = UDim2.fromOffset(84, 72), LayoutOrder = i, BackgroundColor3 = if today and available then C.amber else C.panel2, Corner = 12, Parent = days })
		Ui.text(`Día {i}\n{if taken then "✓" else `🪙 {amount}`}`, 16, { Size = UDim2.fromScale(1, 1), TextXAlignment = Enum.TextXAlignment.Center, FontFace = Ui.BOLD, TextColor3 = if today and available then C.ink else C.cream, Parent = d })
	end
	local b = Ui.button(if available then `+{coins}` else "MAÑANA", { Size = UDim2.fromOffset(100, 60), LayoutOrder = 20, Parent = days }, { color = C.green, size = 18 }, function()
		claim("daily", "hoy")
	end)
	Ui.setDisabled(b, not available)
	header("MISIONES DE HOY")
	for _, m in p.missions.list do
		local g = Progress.missionById[m.id]
		if g then
			row(g.name, m.value, g.goal, g.coins, m.claimed, function()
				claim("mission", m.id)
			end)
		end
	end
	header("LOGROS")
	for _, a in Progress.ACHIEVEMENTS do
		row(a.name, p.stats[a.stat] or 0, a.goal, a.coins, p.claimed[a.id] == true, function()
			claim("achievement", a.id)
		end)
	end
	header("ESTADÍSTICAS")
	order += 1
	local s = p.stats
	Ui.text(
		`Pizzas entregadas: {math.floor(s.deliveries or 0)} · Propinas: {math.floor(s.tips or 0)}\nTurnos completos: {math.floor(s.shifts or 0)} · Partidas: {math.floor(s.matches or 0)} · Victorias: {math.floor(s.wins or 0)}\nRécord de pizzas: {math.floor(s.bestPizzas or 0)} · Récord de puntos: {math.floor(s.bestPoints or 0)} · Mejor racha: {math.floor(s.bestStreak or 0)}\nEn el aire: {math.floor(s.airTime or 0)} s · Giros y mortales: {math.floor(s.flips or 0)} · Mejor caballito: {math.floor(s.wheelie or 0)} s\nPepperones ganados en total: {Ui.coins(s.coinsEarned or 0)}`,
		16, { Size = UDim2.new(1, -14, 0, 124), LayoutOrder = order, TextYAlignment = Enum.TextYAlignment.Top, Parent = list })
end

function ProgressUI.toggle()
	screen.show(not screen.visible())
	ProgressUI.refresh()
end

function ProgressUI.start()
	screen = Ui.screen("Progress", 30)
	Ui.make("TextButton", { Size = UDim2.fromScale(1, 1), BackgroundColor3 = C.ink, BackgroundTransparency = 0.4, Text = "", Parent = screen.root })
	local panel = Ui.frame({ AnchorPoint = Vector2.new(0.5, 0.5), Position = UDim2.fromScale(0.5, 0.5), Size = UDim2.fromOffset(860, 530), Corner = 22, Stroke = { C.line, 2 }, Active = true, Parent = screen.root })
	Ui.text("TU PROGRESO", 32, { Position = UDim2.fromOffset(28, 14), Size = UDim2.fromOffset(500, 40), FontFace = Ui.TITLE, Parent = panel })
	Ui.button("✕", { AnchorPoint = Vector2.new(1, 0), Position = UDim2.new(1, -18, 0, 14), Size = UDim2.fromOffset(46, 46), Parent = panel }, { size = 22, corner = 23 }, ProgressUI.toggle)
	list = Ui.scroll({ Position = UDim2.fromOffset(24, 68), Size = UDim2.new(1, -44, 1, -84), Parent = panel }, Ui.list("y", 8))
	ClientState.profileChanged:connect(ProgressUI.refresh)
	ClientState.screenChanged:connect(function()
		screen.show(false)
	end)
end

return ProgressUI
