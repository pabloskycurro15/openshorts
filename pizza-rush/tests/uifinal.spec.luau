-- Final de partida desde la interfaz: resultados, votación y vuelta al menú
local T = require("./T")
local Harness = require("../tools/lib/Harness")
local V = require("@lune/roblox").Vector3
local emu = Harness.boot()
local Data, State = emu.srv("DataManager"), emu.mod("Game", "State")
local ana = emu.join("Ana", 32)
emu.run(1)
local me = ana.player
local CS = ana.require("ClientState")
local function click(t) T.ok(ana.click(t)) end
local function key(name)
	local prev = emu.context
	emu.context = ana.context
	ana.require("InputController").action:fire(name)
	emu.context = prev
	emu.run(0.3)
end

click("¡A REPARTIR!")
emu.mod("Game", "Modes").byId.clasico.seconds = 60
click("EMPEZAR")
T.ok(emu.waitFor(function() return State.get("Phase") == "playing" end, 40, 1 / 20))

T.test("resultados y votación al acabar", function()
	me:SetAttribute("Pizzas", 1) -- los repartos de verdad se prueban en uimatch
	T.ok(emu.waitFor(function() return State.get("Phase") == "results" end, 500, 1 / 4))
	emu.run(0.5)
	T.ok(ana.texts("ResultsUI"):find("GANA ANA", 1, true))
	T.ok(emu.waitFor(function() return State.get("Phase") == "voting" end, 30, 1 / 10))
	emu.run(0.3)
	local first = State.get("VoteOptions"):split(",")[1]
	click(emu.mod("Game", "Modes").byId[first].name)
	T.eq(State.get("Votes"), "1,0,0,0")
	T.ok(ana.texts("MapVotingUI"):find("1 voto", 1, true))
	T.ok(emu.waitFor(function() return State.get("Phase") == "playing" end, 60, 1 / 10))
	T.eq(State.get("Mode"), first)
	key("pause") click("SALIR AL MENÚ")
	T.eq(CS.screen, "menu")
end)

T.test("ningún botón visible sin función en todo el recorrido", function()
	for _, g in me.PlayerGui:GetDescendants() do
		if g:IsA("TextButton") and g.Text ~= "" then T.ok(#g.Activated.handlers > 0 or #g.InputBegan.handlers > 0, "botón muerto: " .. g:GetFullName()) end
	end
end)

T.test("sin errores en ningún hilo", function() T.eq(#emu.errors, 0, emu.errors[1]) end)
