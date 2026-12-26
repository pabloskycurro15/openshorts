-- lune run tools/build
-- 1) rojo build  2) ejecuta CityBuilder en el emulador  3) hornea la ciudad en dist/PizzaRush.rbxl
local fs = require("@lune/fs")
local roblox = require("@lune/roblox")
local Project = require("./lib/Project")

local emu = Project.emulator()
local clock = os.clock()
local workspaceEmu = emu.service("Workspace")
local builder = emu.require(emu.service("ServerStorage").WorldBuilder.CityBuilder)
builder.build(workspaceEmu)
print(string.format("Ciudad generada en %.1f s", os.clock() - clock))

local place = emu.place
local target = place:GetService("Workspace")
local parts, instances, byFolder = 0, 0, {}
for _, child in workspaceEmu:GetChildren() do
	if child.ClassName ~= "Terrain" and child.ClassName ~= "Camera" then
		local all = child:GetDescendants()
		local p = 0
		for _, d in all do
			if d:IsA("BasePart") then
				p += 1
			end
		end
		byFolder[child.Name] = p
		parts += p
		instances += #all
		emu.export(child).Parent = target
	end
end
for k, v in workspaceEmu:GetAttributes() do
	target:SetAttribute(k, v)
end
-- Propiedades que solo se pueden fijar en el fichero del lugar
pcall(function()
	place:GetService("Lighting").LightingStyle = roblox.Enum.LightingStyle.Realistic
end)
fs.writeDir("dist")
local bytes = roblox.serializePlace(place)
fs.writeFile("dist/PizzaRush.rbxl", bytes)
print(byFolder)
print(string.format("%d piezas, %d instancias, %.2f MB -> dist/PizzaRush.rbxl", parts, instances, #bytes / 1e6))
