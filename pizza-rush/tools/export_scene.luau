-- lune run tools/export_scene -> tools/preview/out/scene.json: piezas y relieve para el visor 3D
local fs = require("@lune/fs")
local serde = require("@lune/serde")
local roblox = require("@lune/roblox")
local Project = require("./lib/Project")

local place = roblox.deserializePlace(fs.readFile("dist/PizzaRush.rbxl"))
local parts, signs = {}, {}
for _, d in place:GetService("Workspace"):GetDescendants() do
	if d:IsA("BasePart") and d.ClassName ~= "Terrain" and (d.Transparency < 0.95) then
		local c = d.CFrame
		local r, u, b = c.RightVector, c.UpVector, -c.LookVector
		local s = d.Size
		local shape = if d.ClassName == "WedgePart" then 1 elseif d.ClassName == "Part" and d.Shape.Name == "Cylinder" then 2 elseif d.ClassName == "Part" and d.Shape.Name == "Ball" then 3 else 0
		local col = d.Color
		local function f(n) return math.round(n * 1000) / 1000 end
		table.insert(parts, { shape, f(c.X), f(c.Y), f(c.Z), f(r.X), f(r.Y), f(r.Z), f(u.X), f(u.Y), f(u.Z), f(b.X), f(b.Y), f(b.Z), f(s.X), f(s.Y), f(s.Z), math.round(col.R * 255) * 65536 + math.round(col.G * 255) * 256 + math.round(col.B * 255), d.Material.Name, d.Transparency })
		local gui = d:FindFirstChildOfClass("SurfaceGui")
		if gui then
			local label = gui:FindFirstChildOfClass("TextLabel")
			local t = label.TextColor3
			table.insert(signs, { #parts - 1, label.Text, math.round(t.R * 255) * 65536 + math.round(t.G * 255) * 256 + math.round(t.B * 255) })
		end
	end
end
local emu = Project.emulator()
local W = emu.modules.World
local plan = emu.require(W.CityPlan).get()
local field = emu.require(W.TerrainField).new(emu.require(W.RoadNetwork).get(), plan.pads)
local STEP = 10
local grid = {}
for z = -1900, 1900, STEP do
	for x = -1900, 1900, STEP do
		local h = field.height(x, z)
		if x > -628 and x < -532 and z > 36 then h = -20 end
		table.insert(grid, math.round(h * 10) / 10)
	end
end
fs.writeDir("tools/preview/out")
fs.writeFile("tools/preview/out/scene.json", serde.encode("json", { parts = parts, signs = signs, terrain = { min = -1900, step = STEP, n = 381, h = grid } }))
print(#parts, "piezas exportadas")
