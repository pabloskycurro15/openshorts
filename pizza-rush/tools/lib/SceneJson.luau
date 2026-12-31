-- Convierte árboles emulados en el JSON del visor
local SceneJson = {}
function SceneJson.collect(root, scene, keep)
	scene = scene or { parts = {}, signs = {} }
	local function f(n) return math.round(n * 1000) / 1000 end
	local function hex(c) return math.round(c.R * 255) * 65536 + math.round(c.G * 255) * 256 + math.round(c.B * 255) end
	scene.lights = scene.lights or {}
	scene.meshes = scene.meshes or {}
	local known = scene.known or {}
	scene.known = nil
	local function meshOf(d)
		local m = SceneJson.data and SceneJson.data(d).mesh
		if m and not known[m] then
			local out = { p = {}, n = {} }
			for _, t in m.f do
				for k = 1, 3 do
					local p, n = m.v[t[k]], m.n[t.n[k]]
					for _, x in { p.X, p.Y, p.Z } do table.insert(out.p, f(x)) end
					for _, x in { n.X, n.Y, n.Z } do table.insert(out.n, math.round(x * 100) / 100) end
				end
			end
			table.insert(scene.meshes, out)
			known[m] = #scene.meshes
		end
		return m and known[m]
	end
	for _, d in root:GetDescendants() do
		if (d.ClassName == "PointLight" or d.ClassName == "SpotLight") and d.Enabled ~= false and d.Parent:IsA("BasePart") and (not keep or keep(d.Parent)) then
			local cf = d.Parent.CFrame
			local n = if d.ClassName == "PointLight" then nil else ({ Bottom = -cf.UpVector, Top = cf.UpVector, Right = cf.RightVector, Left = -cf.RightVector, Back = -cf.LookVector })[if d.Face then d.Face.Name else "Front"] or cf.LookVector
			table.insert(scene.lights, { f(cf.X), f(cf.Y), f(cf.Z), d.Range or 8, d.Brightness or 1, hex(d.Color), if n then { f(n.X), f(n.Y), f(n.Z) } else false, if n then d.Angle or 90 else 0 })
		end
		if d:IsA("BasePart") and d.ClassName ~= "Terrain" and math.max(d.Transparency, d.LocalTransparencyModifier or 0) < 0.95 and (not keep or keep(d)) then
			local c, s = d.CFrame, d.Size
			local r, u, b = c.RightVector, c.UpVector, -c.LookVector
			local mesh = d.ClassName == "MeshPart" and meshOf(d)
			if mesh then
				s = s / SceneJson.data(d).props.MeshSize
			end
			local shape = if mesh then 3 + mesh elseif d:IsA("WedgePart") then 1 elseif d:IsA("Part") and d.Shape.Name == "Cylinder" then 2 elseif d:IsA("Part") and d.Shape.Name == "Ball" then 3 else 0
			table.insert(scene.parts, { shape, f(c.X), f(c.Y), f(c.Z), f(r.X), f(r.Y), f(r.Z), f(u.X), f(u.Y), f(u.Z), f(b.X), f(b.Y), f(b.Z), f(s.X), f(s.Y), f(s.Z), hex(d.Color), d.Material.Name, d.Transparency, d.Reflectance, d.CastShadow })
			local gui = d:FindFirstChildOfClass("SurfaceGui")
			local label = gui and gui:FindFirstChildOfClass("TextLabel")
			if label then
				table.insert(scene.signs, { #scene.parts - 1, label.Text, hex(label.TextColor3) })
			end
		end
	end
	scene.known = nil
	return scene
end
return SceneJson
