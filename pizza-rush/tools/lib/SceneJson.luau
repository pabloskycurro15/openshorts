-- Convierte árboles emulados en el JSON del visor
local SceneJson = {}
function SceneJson.collect(root, scene, keep)
	scene = scene or { parts = {}, signs = {} }
	local function f(n) return math.round(n * 1000) / 1000 end
	local function hex(c) return math.round(c.R * 255) * 65536 + math.round(c.G * 255) * 256 + math.round(c.B * 255) end
	for _, d in root:GetDescendants() do
		if d:IsA("BasePart") and d.ClassName ~= "Terrain" and d.Transparency < 0.95 and (not keep or keep(d)) then
			local c, s = d.CFrame, d.Size
			local r, u, b = c.RightVector, c.UpVector, -c.LookVector
			local shape = if d:IsA("WedgePart") then 1 elseif d:IsA("Part") and d.Shape.Name == "Cylinder" then 2 elseif d:IsA("Part") and d.Shape.Name == "Ball" then 3 else 0
			table.insert(scene.parts, { shape, f(c.X), f(c.Y), f(c.Z), f(r.X), f(r.Y), f(r.Z), f(u.X), f(u.Y), f(u.Z), f(b.X), f(b.Y), f(b.Z), f(s.X), f(s.Y), f(s.Z), hex(d.Color), d.Material.Name, d.Transparency })
			local gui = d:FindFirstChildOfClass("SurfaceGui")
			local label = gui and gui:FindFirstChildOfClass("TextLabel")
			if label then
				table.insert(scene.signs, { #scene.parts - 1, label.Text, hex(label.TextColor3) })
			end
		end
	end
	return scene
end
return SceneJson
