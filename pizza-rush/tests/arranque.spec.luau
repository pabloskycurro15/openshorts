-- Un módulo que falla no puede dejar al jugador en la carga sin explicación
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

T.test("si un controlador falla, el resto arranca y el motivo se enseña", function()
	local emu = Harness.boot({ studio = true, dataStoreMode = "unpublished", before = function(e)
		e.service("StarterPlayer").StarterPlayerScripts.AmbienceController.Source = "return { start = function() error('prueba de fallo') end }"
	end })
	local c = emu.join("Ana", 1)
	T.ok(emu.waitFor(function() return state(c) == "creator" end, 2, 1 / 30), "sigue en " .. state(c))
	T.ok(table.concat(emu.warnings, "\n"):find("AmbienceController", 1, true), "no se avisa del fallo")
end)

T.test("si falla un gestor del servidor, la pantalla de carga dice cuál", function()
	local s = Harness.boot({ studio = true, dataStoreMode = "unpublished", before = function(e)
		e.service("ServerScriptService").PlayerManager.Source = "return { start = function() error('prueba de fallo') end, cityPlayers = function() return {} end, outside = function() return {} end }"
	end })
	local d = s.join("Ana", 1)
	s.run(1)
	T.eq(state(d), "loading")
	T.ok(d.texts("Loading"):find("PlayerManager", 1, true), "la pantalla de carga no dice qué ha fallado")
end)
