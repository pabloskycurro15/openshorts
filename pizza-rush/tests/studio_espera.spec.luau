-- Studio con Roblox sin contestar y con el bloqueo de la sesión anterior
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

T.test("Roblox no contesta: se ve el aviso y se entra igualmente", function()
	local emu, c = boot({ dataStoreMode = "hang", gameId = 77 })
	emu.run(1)
	T.eq(state(c), "loading")
	T.ok(c.texts("Loading"):find("Cargando tu partida", 1, true), "la carga no dice nada")
	T.ok(emu.waitFor(function() return state(c) == "creator" end, 8, 1 / 30), "sigue en " .. state(c))
end)

T.test("con la API encendida guarda, y parar y volver a dar a Play no espera al bloqueo anterior", function()
	local emu = Harness.boot({ studio = true, gameId = 77 })
	local Data = emu.srv("DataManager")
	emu.dataStores[Data.STORE] = { jugador_1 = { data = { coins = 321 }, lock = { job = "studio-9", at = math.floor(emu.epoch) } } }
	local c = emu.join("Ana", 1)
	T.ok(emu.waitFor(function() return state(c) == "creator" end, 2, 1 / 30), "sigue en " .. state(c))
	T.eq(Data.get(c.player).coins, 321)
	T.eq(Data.isTemporary(c.player), false)
end)
