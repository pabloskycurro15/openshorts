-- El relieve se escribe con los mismos permisos que tendrá en Roblox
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

T.test("el suelo de la ciudad se construye con los permisos de un script normal", function()
	local emu = Harness.boot({ studio = true, dataStoreMode = "unpublished", terrain = true })
	T.ok(emu.waitFor(function() return emu.mod("Game", "State").get("WorldReady") end, 120, 1 / 10), "el relieve no termina")
	T.ok(emu.voxels and emu.voxels > 1e6, "sin relieve")
	T.eq(#emu.errors, 0, emu.errors[1])
	T.eq(emu.service("ReplicatedStorage"):GetAttribute("ServerFailure"), nil)
end)
