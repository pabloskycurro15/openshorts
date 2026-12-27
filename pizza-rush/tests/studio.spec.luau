-- Lo que pasa al pulsar Play en Studio: sin publicar, con la API apagada o con Roblox sin contestar.
-- Nunca puede quedarse puesta la pantalla de carga.
local T = require("./T")
local Harness = require("../tools/lib/Harness")

local function state(c)
	return c.require("ClientState").screen
end
local function boot(options)
	options.studio = true
	local emu = Harness.boot(options)
	return emu, emu.join("Ana", 1)
end

T.test("lugar sin publicar: el creador de personaje sale enseguida y se puede jugar", function()
	local emu, c = boot({ dataStoreMode = "unpublished" })
	T.ok(emu.waitFor(function() return state(c) == "creator" end, 2, 1 / 30), "sigue en " .. state(c))
	emu.run(0.5)
	T.ok(c.texts():find("¿Eres chico o chica?", 1, true), "no se ve el creador")
	T.eq(c.player.PlayerGui:FindFirstChild("Loading"), nil, "el aviso de carga no se quita")
	T.eq(c.click("CHICA"), true)
	T.eq(c.click("LISTO"), true)
	T.eq(state(c), "menu")
	T.ok(c.texts():find("Datos temporales", 1, true), "no avisa de que no se guarda")
	T.eq(c.click("EMPEZAR"), true)
	emu.run(1)
	T.eq(state(c), "city")
	T.eq(#emu.errors, 0, emu.errors[1])
end)

T.test("publicado pero con la API de Studio apagada: también enseguida", function()
	local emu, c = boot({ dataStoreMode = "noaccess", gameId = 77 })
	T.ok(emu.waitFor(function() return state(c) == "creator" end, 2, 1 / 30), "sigue en " .. state(c))
	T.eq(emu.srv("DataManager").isTemporary(c.player), true)
end)
