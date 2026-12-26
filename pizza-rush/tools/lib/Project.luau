-- Construye el proyecto con Rojo y lo carga en el emulador.
local fs = require("@lune/fs")
local process = require("@lune/process")
local Emulator = require("./Emulator")

local Project = {}
Project.ROOT = process.cwd:gsub("/$", "")
Project.ROJO = process.env.ROJO or "rojo"

function Project.base()
	fs.writeDir(".build")
	if process.env.PIZZA_PREBUILT then
		return fs.readFile(".build/base.rbxl") -- tests/all.sh ya lo ha construido
	end
	local r = process.exec(Project.ROJO, { "build", "default.project.json", "-o", ".build/base.rbxl" })
	assert(r.ok, "rojo build falló:\n" .. r.stderr)
	return fs.readFile(".build/base.rbxl")
end

local contents
function Project.emulator(options)
	contents = contents or Project.base()
	local emu = Emulator.new(options)
	emu.place = emu.loadPlace(contents)
	emu.modules = emu.service("ReplicatedStorage").Modules
	return emu
end

return Project
