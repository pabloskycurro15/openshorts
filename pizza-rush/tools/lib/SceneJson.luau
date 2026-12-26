-- Convierte árboles emulados en el JSON del visor
local SceneJson = {}
function SceneJson.collect(root, scene, keep)
	scene = scene or { parts = {}, signs = {} }
	local function f(n) return math.round(n * 1000) / 1000 end
	local function hex(c) return math.round(c.R * 255) * 65536 + math.round(c.G * 255) * 256 + math.round(c.B * 255) end
	scene.lights = scene.lights or {}
	for _, d in root:GetDescendants() do
		if (d.ClassName == "PointLight" or d.ClassName == "SpotLight") and d.Enabled ~= false and d.Parent:IsA("BasePart") and (not keep or keep(d.Parent)) then
			local cf = d.Parent.CFrame
			local n = if d.ClassName == "PointLight" then nil else ({ Bottom = -cf.UpVector, Top = cf.UpVector, Right = cf.RightVector, Left = -cf.RightVector, Back = -cf.LookVector })[if d.Face then d.Face.Name else "Front"] or cf.LookVector
			table.insert(scene.lights, { f(cf.X), f(cf.Y), f(cf.Z), d.Range or 8, d.Brightness or 1, hex(d.Color), if n then { f(n.X), f(n.Y), f(n.Z) } else false, if n then d.Angle or 90 else 0 })
		end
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
