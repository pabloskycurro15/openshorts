-- Interfaz real: se pulsan los botones visibles y se comprueba el efecto en el servidor
local T = require("./T")
local Harness = require("../tools/lib/Harness")
local V = require("@lune/roblox").Vector3
local emu = Harness.boot()
local Data, State = emu.srv("DataManager"), emu.mod("Game", "State")
local ana = emu.join("Ana", 31)
emu.run(1)
local me = ana.player
local CS = ana.require("ClientState")
local function click(t) T.ok(ana.click(t)) end
local function key(name)
	local prev = emu.context
	emu.context = ana.context
	ana.require("InputController").action:fire(name)
	emu.context = prev
	emu.run(0.15, 1 / 60)
end

T.test("primera vez: pregunta chico o chica y luego el aspecto", function()
	T.eq(CS.screen, "creator")
	T.ok(ana.texts():find("¿Eres chico o chica?", 1, true))
	click("CHICO")
	T.eq(Data.get(me).character.gender, "chico")
	click("Rizado")
	T.eq(Data.get(me).character.hair, "curly")
	click("¡LISTO!")
	T.eq(CS.screen, "menu")
end)

T.test("portada con título, frase y piloto junto a su moto", function()
	local t = ana.texts("MainMenu")
	for _, s in { "PIZZA RUSH", "La ciudad no espera. ¡Entrega más rápido que nadie!", "EMPEZAR", "GARAJE" } do T.ok(t:find(s, 1, true), "falta " .. s) end
	local scenes = emu.service("Workspace").ClientScenes
	T.ok(scenes:FindFirstChild("Display"), "sin personaje")
	T.eq(#scenes:GetChildren() >= 2, true, "sin moto")
end)

T.test("progreso: recoger la recompensa diaria", function()
	click("PROGRESO") click("+50")
	T.eq(Data.get(me).coins, 50)
	T.ok(ana.button("MAÑANA"))
	click("✕")
end)

T.test("ajustes: se aplican y se guardan", function()
	click("AJUSTES") click("Baja")
	T.eq(Data.get(me).settings.quality, "low")
	T.eq(ana.require("QualityController").level().name, "low")
	click("LISTO")
end)

T.test("garaje: ver, comprar, poner piezas y ropa, guardar configuración", function()
	Data.get(me).coins, Data.get(me).xp = 9000, 3000
	Data.touch(me)
	emu.run(0.3)
	click("GARAJE") click("Street Racer")
	T.ok(ana.button("COMPRAR"))
	T.eq(Data.get(me).selectedBike, "scooter_classic", "ver no es comprar")
	click("COMPRAR")
	T.eq(Data.get(me).selectedBike, "street_racer")
	T.eq(Data.get(me).coins, 6500)
	click("PIEZAS") click("Llantas") click("Doradas")
	local shown = emu.service("Workspace").ClientScenes:GetDescendants()
	T.ok(#shown > 0)
	click("COMPRAR")
	T.ok(Data.get(me).bikes.street_racer.rims ~= "steel" and Data.get(me).coins < 6500, "no monta las llantas")
	click("💾")
	T.ok(Data.get(me).presets.street_racer.p1)
	click("ROPA") click("Cascos") click("Jet clásico") click("PONER")
	T.eq(Data.get(me).character.helmet, "open")
	local coins = Data.get(me).coins
	ana.click("EN USO")
	T.eq(Data.get(me).coins, coins, "vuelve a cobrar lo equipado")
end)

T.test("probar moto: un minuto por la ciudad sin pedidos y vuelta al garaje", function()
	click("MOTOS") click("Electric X") click("PROBAR MOTO")
	T.eq(me:GetAttribute("Activity"), "test")
	T.eq(CS.screen, "city")
	T.eq(ana.require("BikeController").myBike():GetAttribute("BikeId"), "electric_x")
	T.ok(ana.texts("MainHUD"):find("PRUEBA DE MOTO", 1, true))
	T.eq(State.get("Phase"), "waiting", "la prueba arranca una partida")
	-- Subir y bajar tienen movimiento: la pelvis va del suelo al asiento, y al revés
	local pelvis = me.Character:FindFirstChild("Root", true)
	local function offset() return pelvis.Transform.Position.Magnitude end
	emu.run(1)
	T.ok(offset() < 0.6)
	key("mount")
	T.eq(me:GetAttribute("Mounted"), true)
	local rising = pelvis.Transform
	emu.run(1, 1 / 60)
	local seated = pelvis.Transform
	T.ok((rising.Position - seated.Position).Magnitude > 0.8, "se teletransporta al asiento")
	key("mount")
	emu.run(1, 1 / 60)
	T.eq(me:GetAttribute("Mounted"), false)
	T.ok(offset() < 0.6, "queda descolocado al bajar")
	T.eq(#emu.srv("PlayerManager").cityPlayers(), 0)
	emu.run(61, 1 / 10)
	T.eq(me:GetAttribute("Activity"), "menu")
	T.eq(CS.screen, "garage")
	T.eq(Data.get(me).bikes.electric_x, nil, "la prueba regala la moto")
	click("SALIR")
end)

T.test("ningún botón visible sin función en todo el recorrido", function()
	for _, g in me.PlayerGui:GetDescendants() do
		if g:IsA("TextButton") and g.Text ~= "" then T.ok(#g.Activated.handlers > 0 or #g.InputBegan.handlers > 0, "botón muerto: " .. g:GetFullName()) end
	end
end)

T.test("sin errores en ningún hilo", function() T.eq(#emu.errors, 0, emu.errors[1]) end)
