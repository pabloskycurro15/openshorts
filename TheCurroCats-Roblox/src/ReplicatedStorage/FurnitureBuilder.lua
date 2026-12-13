-- THE CURRO CATS - Muebles cartoon procedurales
-- ModuleScript en ReplicatedStorage. Cada mueble es un Model anclado con una
-- pieza invisible "Base" (su huella) que sirve para seleccionarlo y colocarlo.
-- Convencion: el frente del mueble mira hacia -Z.

local FurnitureBuilder = {}
local HouseConfig = require(script.Parent:WaitForChild("HouseConfig"))
local C = Color3.fromRGB
local M = Enum.Material

local function lighten(c, k)
	return c:Lerp(Color3.new(1, 1, 1), k)
end
local function darken(c, k)
	return c:Lerp(Color3.new(0, 0, 0), k)
end

function FurnitureBuilder.build(itemId, colorOverride)
	local item = HouseConfig.Furniture[itemId]
	if not item then
		return nil
	end
	local sx, sz, h = item.size[1], item.size[2], item.size[3]
	local col = colorOverride or item.color
	local model = Instance.new("Model")
	model.Name = item.name

	local base = Instance.new("Part")
	base.Name = "Base"
	base.Anchored = true
	base.CanCollide = false
	base.CanTouch = false
	base.Transparency = 1
	base.Size = Vector3.new(sx, math.max(h, 0.4), sz)
	base.CFrame = CFrame.new(0, math.max(h, 0.4) / 2, 0)
	base.Parent = model
	model.PrimaryPart = base

	local function P(size, cf, color, mat, shape, collide)
		local p = Instance.new("Part")
		p.Anchored = true
		p.Size = size
		p.CFrame = cf
		p.Color = color
		p.Material = mat or M.SmoothPlastic
		p.TopSurface = Enum.SurfaceType.Smooth
		p.BottomSurface = Enum.SurfaceType.Smooth
		p.CanCollide = collide == true
		p.CanQuery = false
		p.CanTouch = false
		if shape then
			p.Shape = shape
		end
		p.Parent = model
		return p
	end
	local function ball(size, pos, color, mat)
		local p = P(size, CFrame.new(pos), color, mat)
		local m = Instance.new("SpecialMesh")
		m.MeshType = Enum.MeshType.Sphere
		m.Parent = p
		return p
	end
	local function cyl(height, diameter, pos, color, mat, collide)
		-- cilindro vertical
		return P(Vector3.new(height, diameter, diameter), CFrame.new(pos) * CFrame.Angles(0, 0, math.rad(90)), color, mat, Enum.PartType.Cylinder, collide)
	end
	local function seat(pos, size)
		local s = Instance.new("Seat")
		s.Anchored = true
		s.Size = size or Vector3.new(2, 0.4, 2)
		s.CFrame = CFrame.new(pos)
		s.Transparency = 1
		s.CanCollide = false
		s.Parent = model
		return s
	end
	local function screen(part, face, art, labelText, bg)
		local g = Instance.new("SurfaceGui")
		g.Face = face
		g.CanvasSize = Vector2.new(200, 160)
		g.LightInfluence = 0.3
		g.Parent = part
		local f = Instance.new("Frame")
		f.Size = UDim2.fromScale(1, 1)
		f.BackgroundColor3 = bg or C(255, 255, 255)
		f.Parent = g
		local t = Instance.new("TextLabel")
		t.Size = UDim2.fromScale(1, labelText and 0.75 or 1)
		t.BackgroundTransparency = 1
		t.Text = art or ""
		t.TextScaled = true
		t.Parent = f
		if labelText then
			local l = Instance.new("TextLabel")
			l.Size = UDim2.fromScale(1, 0.25)
			l.Position = UDim2.fromScale(0, 0.75)
			l.BackgroundTransparency = 1
			l.Text = labelText
			l.TextScaled = true
			l.Font = Enum.Font.FredokaOne
			l.TextColor3 = C(60, 40, 30)
			l.Parent = f
		end
	end

	local k = item.kind
	if k == "sofa" then
		P(Vector3.new(sx, 1.4, sz), CFrame.new(0, 0.9, 0), col, M.Fabric, nil, true)
		P(Vector3.new(sx, 2.4, 1), CFrame.new(0, 2.2, sz / 2 - 0.5), col, M.Fabric, nil, true)
		for _, x in ipairs({ -sx / 2 + 0.5, sx / 2 - 0.5 }) do
			P(Vector3.new(1, 2, sz), CFrame.new(x, 1.6, 0), darken(col, 0.1), M.Fabric, nil, true)
		end
		local n = item.seats or 2
		local w = (sx - 2) / n
		for i = 1, n do
			local x = -sx / 2 + 1 + w * (i - 0.5)
			P(Vector3.new(w - 0.15, 0.6, sz - 1.2), CFrame.new(x, 1.85, -0.4), lighten(col, 0.15), M.Fabric)
			seat(Vector3.new(x, 2.0, -0.4), Vector3.new(w - 0.4, 0.3, 1.8))
		end
		for _, x in ipairs({ -sx / 2 + 0.6, sx / 2 - 0.6 }) do
			P(Vector3.new(0.4, 0.2, 0.4), CFrame.new(x, 0.1, -sz / 2 + 0.5), C(90, 60, 40))
		end
	elseif k == "puff" then
		ball(Vector3.new(sx, h, sz), Vector3.new(0, h / 2, 0), col, M.Fabric)
		seat(Vector3.new(0, h * 0.85, 0), Vector3.new(2, 0.3, 2))
	elseif k == "bed" then
		local frame = item.canopy and C(250, 250, 250) or C(160, 110, 70)
		P(Vector3.new(sx, 1.2, sz), CFrame.new(0, 0.6, 0), frame, M.Wood, nil, true)
		P(Vector3.new(sx - 0.4, 0.9, sz - 0.4), CFrame.new(0, 1.65, 0), C(255, 255, 255), M.Fabric, nil, true)
		P(Vector3.new(sx - 0.3, 0.35, sz * 0.62), CFrame.new(0, 2.2, -sz * 0.17), col, M.Fabric)
		local pillows = item.double and { -sx / 4, sx / 4 } or { 0 }
		for _, x in ipairs(pillows) do
			ball(Vector3.new(item.double and sx / 2 - 0.6 or sx - 1, 0.8, 1.8), Vector3.new(x, 2.4, sz / 2 - 1.4), C(255, 250, 245), M.Fabric)
		end
		P(Vector3.new(sx, 3.4, 0.6), CFrame.new(0, 1.7, sz / 2 - 0.3), frame, M.Wood, nil, true)
		if item.canopy then
			for _, x in ipairs({ -sx / 2 + 0.3, sx / 2 - 0.3 }) do
				for _, z in ipairs({ -sz / 2 + 0.3, sz / 2 - 0.3 }) do
					P(Vector3.new(0.4, h, 0.4), CFrame.new(x, h / 2, z), frame, M.Wood)
				end
			end
			local top = P(Vector3.new(sx, 0.3, sz), CFrame.new(0, h, 0), col, M.Fabric)
			top.Transparency = 0.2
		end
	elseif k == "table" then
		if item.round then
			cyl(0.4, sx, Vector3.new(0, h - 0.2, 0), col, M.Wood, true)
			cyl(h - 0.4, 0.6, Vector3.new(0, (h - 0.4) / 2, 0), darken(col, 0.2), M.Wood, true)
			cyl(0.3, 2.4, Vector3.new(0, 0.15, 0), darken(col, 0.2), M.Wood)
		else
			P(Vector3.new(sx, 0.4, sz), CFrame.new(0, h - 0.2, 0), col, M.Wood, nil, true)
			for _, x in ipairs({ -sx / 2 + 0.4, sx / 2 - 0.4 }) do
				for _, z in ipairs({ -sz / 2 + 0.4, sz / 2 - 0.4 }) do
					P(Vector3.new(0.4, h - 0.4, 0.4), CFrame.new(x, (h - 0.4) / 2, z), darken(col, 0.2), M.Wood, nil, true)
				end
			end
		end
	elseif k == "chair" then
		local seatH = 1.8
		P(Vector3.new(sx, 0.4, sz), CFrame.new(0, seatH, 0), col, item.arm and M.Fabric or M.Wood, nil, true)
		P(Vector3.new(sx, h - seatH, 0.4), CFrame.new(0, seatH + (h - seatH) / 2, sz / 2 - 0.2), item.accent or col, item.arm and M.Fabric or M.Wood, nil, true)
		if item.arm then
			for _, x in ipairs({ -sx / 2 + 0.3, sx / 2 - 0.3 }) do
				P(Vector3.new(0.6, 1.4, sz), CFrame.new(x, seatH + 0.5, 0), darken(col, 0.1), M.Fabric)
			end
			P(Vector3.new(sx, seatH, sz), CFrame.new(0, seatH / 2, 0), darken(col, 0.15), M.Fabric, nil, true)
		else
			for _, x in ipairs({ -sx / 2 + 0.25, sx / 2 - 0.25 }) do
				for _, z in ipairs({ -sz / 2 + 0.25, sz / 2 - 0.25 }) do
					P(Vector3.new(0.3, seatH, 0.3), CFrame.new(x, seatH / 2, z), darken(col, 0.2), M.Wood)
				end
			end
		end
		seat(Vector3.new(0, seatH + 0.3, -0.1), Vector3.new(sx - 0.4, 0.3, sz - 0.6))
	elseif k == "tv" then
		if item.retro then
			P(Vector3.new(sx, h - 0.6, sz), CFrame.new(0, (h - 0.6) / 2 + 0.6, 0), col, M.Wood, nil, true)
			local scr = P(Vector3.new(sx - 1.2, h - 1.8, 0.1), CFrame.new(-0.3, h / 2 + 0.3, -sz / 2 - 0.05), C(120, 200, 140), M.Neon)
			scr.Name = "Screen"
			for _, x in ipairs({ -sx / 2 + 0.5, sx / 2 - 0.5 }) do
				P(Vector3.new(0.3, 0.6, 0.3), CFrame.new(x, 0.3, 0), C(60, 60, 60))
			end
		else
			P(Vector3.new(sx, 1.4, sz), CFrame.new(0, 0.7, 0), C(250, 250, 250), M.Wood, nil, true)
			P(Vector3.new(sx - 0.4, h - 1.8, 0.4), CFrame.new(0, 1.4 + (h - 1.4) / 2, 0.2), col, M.SmoothPlastic, nil, true)
			local scr = P(Vector3.new(sx - 0.8, h - 2.2, 0.1), CFrame.new(0, 1.4 + (h - 1.4) / 2, -0.05), C(90, 180, 255), M.Neon)
			scr.Name = "Screen"
		end
	elseif k == "rug" then
		if item.round or item.paw then
			local d = item.paw and sx * 0.62 or sx
			cyl(0.15, d, Vector3.new(0, 0.08, item.paw and sz * 0.12 or 0), col, M.Fabric)
			if item.paw then
				for i, a in ipairs({ -0.9, -0.3, 0.3, 0.9 }) do
					local r = sx * 0.4
					cyl(0.16, sx * 0.22, Vector3.new(math.sin(a) * r, 0.09, -math.cos(a) * r * 0.8 + sz * 0.05), col, M.Fabric)
					local _ = i
				end
			else
				cyl(0.17, sx * 0.6, Vector3.new(0, 0.09, 0), lighten(col, 0.3), M.Fabric)
			end
		else
			P(Vector3.new(sx, 0.15, sz), CFrame.new(0, 0.08, 0), col, M.Fabric)
			P(Vector3.new(sx - 2, 0.17, sz - 2), CFrame.new(0, 0.09, 0), lighten(col, 0.35), M.Fabric)
		end
	elseif k == "lamp" then
		cyl(0.3, 1.6, Vector3.new(0, 0.15, 0), C(80, 80, 90), M.Metal)
		local shade
		if item.mushroom then
			cyl(h * 0.55, 0.8, Vector3.new(0, h * 0.3, 0), C(250, 245, 230))
			shade = ball(Vector3.new(sx, h * 0.55, sz), Vector3.new(0, h * 0.7, 0), col)
			for i = 1, 5 do
				local a = i / 5 * math.pi * 2
				ball(Vector3.new(0.5, 0.3, 0.5), Vector3.new(math.cos(a) * sx * 0.32, h * 0.86, math.sin(a) * sz * 0.32), C(255, 255, 255))
			end
		else
			cyl(h - 1.6, 0.3, Vector3.new(0, (h - 1.6) / 2, 0), C(80, 80, 90), M.Metal)
			shade = cyl(1.6, sx, Vector3.new(0, h - 0.8, 0), col, item.neon and M.Neon or M.Fabric)
		end
		local light = Instance.new("PointLight")
		light.Range = 18
		light.Brightness = 1.4
		light.Color = item.neon and col or C(255, 225, 170)
		light.Parent = shade
	elseif k == "painting" then
		local frame = P(Vector3.new(sx, h, 0.3), CFrame.new(0, h / 2, 0), C(200, 160, 80), M.Wood)
		local canvas = P(Vector3.new(sx - 0.6, h - 0.6, 0.1), CFrame.new(0, h / 2, -0.2), col)
		screen(canvas, Enum.NormalId.Front, item.art, item.label, lighten(col, 0.4))
		local _ = frame
	elseif k == "plant" then
		if item.striped then
			cyl(h * 0.4, sx, Vector3.new(0, h * 0.2, 0), C(240, 120, 60), M.SmoothPlastic, true)
			for i = 1, 3 do
				cyl(h * 0.06, sx + 0.05, Vector3.new(0, h * 0.06 + (i - 1) * h * 0.13, 0), C(255, 245, 230))
			end
		else
			cyl(h * 0.3, sx * 0.8, Vector3.new(0, h * 0.15, 0), C(200, 110, 70), M.SmoothPlastic, true)
		end
		if item.cactus then
			cyl(h * 0.6, sx * 0.45, Vector3.new(0, h * 0.6, 0), col, M.Grass)
			ball(Vector3.new(sx * 0.45, sx * 0.45, sx * 0.45), Vector3.new(0, h * 0.9, 0), col, M.Grass)
			cyl(h * 0.25, sx * 0.25, Vector3.new(sx * 0.3, h * 0.6, 0), col, M.Grass)
			ball(Vector3.new(0.4, 0.4, 0.4), Vector3.new(0, h, 0), C(255, 120, 170))
		elseif item.tree then
			cyl(h * 0.5, 0.4, Vector3.new(0, h * 0.5, 0), C(120, 80, 50), M.Wood)
			ball(Vector3.new(sx, sx, sx), Vector3.new(0, h * 0.78, 0), col, M.Grass)
			ball(Vector3.new(sx * 0.7, sx * 0.7, sx * 0.7), Vector3.new(sx * 0.3, h * 0.92, 0), lighten(col, 0.15), M.Grass)
		else
			for i = 1, 5 do
				local a = i / 5 * math.pi * 2
				ball(Vector3.new(sx * 0.45, h * 0.5, sx * 0.45), Vector3.new(math.cos(a) * sx * 0.2, h * 0.6, math.sin(a) * sx * 0.2), i % 2 == 0 and col or lighten(col, 0.2), M.Grass)
			end
		end
	elseif k == "shelf" then
		P(Vector3.new(sx, h, sz), CFrame.new(0, h / 2, 0.1), col, M.Wood, nil, true)
		local rows = math.max(1, math.floor(h / 2.4))
		local bookColors = { C(240, 90, 90), C(90, 160, 240), C(250, 210, 60), C(120, 210, 120), C(200, 120, 230) }
		for r = 1, rows do
			local y = (r - 0.5) * (h / rows)
			if item.books then
				for b = 0, 4 do
					P(Vector3.new(0.7, h / rows - 0.6, sz - 0.6), CFrame.new(-sx / 2 + 1 + b * 1.0, y, -0.25), bookColors[(b + r) % 5 + 1])
				end
			elseif item.cubes then
				P(Vector3.new(1.4, 1.4, 1.4), CFrame.new(-sx / 4, y, -0.2), bookColors[r % 5 + 1])
				ball(Vector3.new(1.2, 1.2, 1.2), Vector3.new(sx / 4, y, -0.2), bookColors[(r + 2) % 5 + 1])
			else
				ball(Vector3.new(1, 1.2, 1), Vector3.new(-sx / 4, h + 0.6, 0), C(90, 170, 80), M.Grass)
				P(Vector3.new(1.6, 1, 0.3), CFrame.new(sx / 4, h + 0.5, 0), C(40, 40, 45))
			end
		end
	elseif k == "wardrobe" then
		P(Vector3.new(sx, h, sz), CFrame.new(0, h / 2, 0), col, M.Wood, nil, true)
		local doors = item.doors or 2
		if item.dresser then
			for r = 1, 3 do
				P(Vector3.new(sx - 0.6, h / 3 - 0.3, 0.1), CFrame.new(0, (r - 0.5) * h / 3, -sz / 2 - 0.05), lighten(col, 0.2), M.Wood)
				ball(Vector3.new(0.4, 0.4, 0.3), Vector3.new(0, (r - 0.5) * h / 3, -sz / 2 - 0.15), C(250, 200, 60))
			end
		else
			for d = 1, doors do
				local w = sx / doors
				P(Vector3.new(w - 0.3, h - 0.6, 0.1), CFrame.new(-sx / 2 + w * (d - 0.5), h / 2, -sz / 2 - 0.05), lighten(col, 0.15), M.Wood)
				ball(Vector3.new(0.3, 0.5, 0.3), Vector3.new(-sx / 2 + w * (d - 0.5) + w * 0.3, h / 2, -sz / 2 - 0.15), C(250, 200, 60))
			end
		end
	elseif k == "kitchen" then
		P(Vector3.new(sx, h - 0.4, sz), CFrame.new(0, (h - 0.4) / 2, 0), col, M.Wood, nil, true)
		P(Vector3.new(sx + 0.2, 0.4, sz + 0.2), CFrame.new(0, h - 0.2, 0), C(240, 236, 228), M.Marble, nil, true)
		if item.sink then
			P(Vector3.new(2.2, 0.1, 1.6), CFrame.new(-sx / 4, h + 0.01, 0), C(170, 200, 220), M.Metal)
			cyl(1.2, 0.25, Vector3.new(-sx / 4, h + 0.6, sz / 2 - 0.5), C(200, 200, 210), M.Metal)
		end
		if item.stove then
			for _, x in ipairs({ -1, 1 }) do
				for _, z in ipairs({ -0.6, 0.6 }) do
					cyl(0.1, 1, Vector3.new(x * 1.2, h + 0.02, z), C(40, 40, 40))
				end
			end
			P(Vector3.new(sx - 1, h * 0.5, 0.1), CFrame.new(0, h * 0.35, -sz / 2 - 0.05), C(40, 40, 45), M.Glass)
		end
		if item.island then
			for i = -1, 1 do
				ball(Vector3.new(0.9, 0.9, 0.9), Vector3.new(i * 2, h + 0.45, 0), ({ C(250, 80, 80), C(250, 200, 60), C(120, 220, 100) })[i + 2])
			end
		end
	elseif k == "fridge" then
		P(Vector3.new(sx, h, sz), CFrame.new(0, h / 2, 0), col, item.retro and M.SmoothPlastic or M.Metal, nil, true)
		P(Vector3.new(sx - 0.2, 0.1, 0.1), CFrame.new(0, h * 0.62, -sz / 2 - 0.05), darken(col, 0.3))
		if item.double then
			P(Vector3.new(0.1, h - 0.4, 0.1), CFrame.new(0, h / 2, -sz / 2 - 0.05), darken(col, 0.3))
		end
		P(Vector3.new(0.25, 1.6, 0.25), CFrame.new(sx / 2 - 0.5, h * 0.8, -sz / 2 - 0.2), C(220, 220, 230), M.Metal)
		P(Vector3.new(0.25, 1.6, 0.25), CFrame.new(sx / 2 - 0.5, h * 0.35, -sz / 2 - 0.2), C(220, 220, 230), M.Metal)
		ball(Vector3.new(0.6, 0.6, 0.15), Vector3.new(-0.6, h * 0.75, -sz / 2 - 0.1), C(255, 140, 60))
	elseif k == "catstatue" then
		cyl(0.8, sx, Vector3.new(0, 0.4, 0), C(240, 240, 240), M.Marble, true)
		ball(Vector3.new(1.6, 2, 1.4), Vector3.new(0, 1.8, 0), col, M.Metal)
		ball(Vector3.new(1.4, 1.2, 1.2), Vector3.new(0, 3.2, -0.1), col, M.Metal)
		for _, x in ipairs({ -0.4, 0.4 }) do
			local e = Instance.new("WedgePart")
			e.Anchored = true
			e.CanCollide = false
			e.Size = Vector3.new(0.15, 0.6, 0.4)
			e.CFrame = CFrame.new(x, 3.95, -0.1) * CFrame.Angles(0, math.rad(90), 0)
			e.Color = col
			e.Material = M.Metal
			e.Parent = model
		end
	elseif k == "aquarium" then
		P(Vector3.new(sx, 2, sz), CFrame.new(0, 1, 0), C(60, 60, 70), M.Wood, nil, true)
		local glass = P(Vector3.new(sx, h - 2, sz), CFrame.new(0, 2 + (h - 2) / 2, 0), col, M.Glass, nil, true)
		glass.Transparency = 0.5
		for i = 1, 4 do
			ball(Vector3.new(0.7, 0.4, 0.25), Vector3.new(-sx / 3 + i * 0.9, 2.6 + (i % 2) * 1.0, 0), ({ C(255, 140, 40), C(250, 220, 60), C(240, 80, 120), C(120, 220, 255) })[i], M.Neon)
		end
		local l = Instance.new("PointLight")
		l.Color = C(120, 220, 255)
		l.Range = 10
		l.Parent = glass
	elseif k == "toy" then
		if item.yarn then
			ball(Vector3.new(sx, h, sx), Vector3.new(0, h / 2, 0), col, M.Fabric)
			P(Vector3.new(1.4, 0.08, 0.08), CFrame.new(0.8, 0.1, 0.3) * CFrame.Angles(0, 0.6, 0), col, M.Fabric)
		elseif item.mouse then
			ball(Vector3.new(1, 0.8, sx), Vector3.new(0, 0.4, 0), col, M.Fabric)
			ball(Vector3.new(0.4, 0.4, 0.15), Vector3.new(-0.3, 0.8, -0.3), C(255, 170, 190))
			ball(Vector3.new(0.4, 0.4, 0.15), Vector3.new(0.3, 0.8, -0.3), C(255, 170, 190))
			P(Vector3.new(0.08, 0.08, 1.2), CFrame.new(0, 0.2, 1.2), C(255, 170, 190))
		else
			cyl(0.3, 1.2, Vector3.new(0, 0.15, 0), C(80, 80, 90))
			P(Vector3.new(0.15, h, 0.15), CFrame.new(0, h / 2, 0) * CFrame.Angles(0, 0, 0.2), C(200, 160, 100), M.Wood)
			ball(Vector3.new(0.8, 1.2, 0.3), Vector3.new(-h * 0.2, h, 0), col, M.Fabric)
			ball(Vector3.new(0.6, 1, 0.3), Vector3.new(-h * 0.2 - 0.3, h - 0.3, 0), C(255, 120, 200), M.Fabric)
		end
	elseif k == "catbed" then
		if item.igloo then
			ball(Vector3.new(sx, h * 2, sz), Vector3.new(0, 0, 0), col, M.Fabric)
			local hole = ball(Vector3.new(sx * 0.55, h * 1.1, 0.4), Vector3.new(0, 0.2, -sz / 2 + 0.15), darken(col, 0.6), M.Fabric)
			local _ = hole
			P(Vector3.new(sx, 0.2, sz), CFrame.new(0, 0.1, 0), lighten(col, 0.3), M.Fabric)
		else
			cyl(h * 0.7, sx, Vector3.new(0, h * 0.35, 0), item.basket and col or darken(col, 0.1), item.basket and M.Wood or M.Fabric, true)
			cyl(h * 0.4, sx * 0.75, Vector3.new(0, h * 0.75, 0), item.basket and C(250, 240, 230) or lighten(col, 0.35), M.Fabric)
		end
	elseif k == "scratcher" then
		if item.box then
			P(Vector3.new(sx, h, sz), CFrame.new(0, h / 2, 0), col, M.Cardboard, nil, true)
			P(Vector3.new(sx - 0.6, 0.1, sz - 0.6), CFrame.new(0, h + 0.01, 0), darken(col, 0.4), M.Cardboard)
		elseif item.tower then
			P(Vector3.new(sx, 0.6, sz), CFrame.new(0, 0.3, 0), C(150, 110, 200), M.Fabric, nil, true)
			cyl(h - 1, 1, Vector3.new(-0.8, (h - 1) / 2 + 0.6, 0), col, M.Fabric, true)
			cyl(h * 0.5, 1, Vector3.new(1, h * 0.25 + 0.6, 0.5), col, M.Fabric, true)
			P(Vector3.new(3, 0.5, 3), CFrame.new(1, h * 0.5 + 0.8, 0.5), C(150, 110, 200), M.Fabric, nil, true)
			P(Vector3.new(3.4, 0.5, 3.4), CFrame.new(-0.4, h - 0.2, 0), C(150, 110, 200), M.Fabric, nil, true)
			ball(Vector3.new(0.7, 0.7, 0.7), Vector3.new(1.8, h * 0.5 - 0.2, -1), C(255, 80, 120), M.Fabric)
		else
			P(Vector3.new(sx, 0.5, sz), CFrame.new(0, 0.25, 0), C(150, 110, 200), M.Fabric, nil, true)
			cyl(h - 0.5, 1, Vector3.new(0, (h - 0.5) / 2 + 0.5, 0), col, M.Fabric, true)
			ball(Vector3.new(0.6, 0.6, 0.6), Vector3.new(0.6, h - 0.8, -0.4), C(255, 200, 60), M.Fabric)
		end
	elseif k == "bowl" then
		local pos = item.double and { -sx / 4, sx / 4 } or { 0 }
		if item.deluxe or item.fountain then
			P(Vector3.new(sx, 0.4, sz), CFrame.new(0, 0.2, 0), C(250, 250, 250), M.Marble)
		end
		for _, x in ipairs(pos) do
			local d = item.double and sx / 2 - 0.2 or math.min(sx, 1.8)
			local y = item.deluxe and 1.4 or 0.4
			if item.deluxe then
				cyl(1.2, 0.5, Vector3.new(x, 0.8, 0), C(220, 220, 230), M.Metal)
			end
			cyl(0.6, d, Vector3.new(x, y, 0), col, M.SmoothPlastic)
			cyl(0.62, d * 0.7, Vector3.new(x, y + 0.02, 0), item.food and C(170, 110, 60) or C(120, 200, 255), item.food and M.Slate or M.Glass)
		end
		if item.fountain then
			cyl(1.4, 0.4, Vector3.new(0, 1.1, 0), C(200, 200, 210), M.Metal)
			ball(Vector3.new(0.6, 0.6, 0.6), Vector3.new(0, 1.9, 0), C(140, 210, 255), M.Neon)
		end
	elseif k == "parts" then
		-- Mueble descrito pieza a pieza en HouseConfig:
		-- { tipo, ancho, alto, fondo, x, y(centro), z, color, material, opciones }
		-- tipo: b caja, s esfera, c cilindro vertical, w cuna, seat asiento, light luz, screen pantalla
		for _, d in ipairs(item.parts) do
			local t, w, hh, dd, x, y, z = d[1], d[2], d[3], d[4], d[5], d[6], d[7]
			local color = d[8]
			if color == nil or color == "main" then
				color = col
			elseif color == "dark" then
				color = darken(col, 0.25)
			elseif color == "light" then
				color = lighten(col, 0.3)
			end
			local mat = d[9] and M[d[9]] or M.SmoothPlastic
			local o = d[10] or {}
			local rot = CFrame.Angles(math.rad(o.rx or 0), math.rad(o.ry or 0), math.rad(o.rz or 0))
			local part
			if t == "b" then
				part = P(Vector3.new(w, hh, dd), CFrame.new(x, y, z) * rot, color, mat, nil, o.c)
			elseif t == "s" then
				part = ball(Vector3.new(w, hh, dd), Vector3.new(x, y, z), color, mat)
			elseif t == "c" then
				part = cyl(hh, w, Vector3.new(x, y, z), color, mat, o.c)
			elseif t == "w" then
				part = Instance.new("WedgePart")
				part.Anchored = true
				part.Size = Vector3.new(w, hh, dd)
				part.CFrame = CFrame.new(x, y, z) * rot
				part.Color = color
				part.Material = mat
				part.CanCollide = o.c == true
				part.CanQuery = false
				part.CanTouch = false
				part.Parent = model
			elseif t == "seat" then
				seat(Vector3.new(x, y, z), Vector3.new(w, 0.3, dd))
			elseif t == "light" then
				local holder = P(Vector3.new(0.2, 0.2, 0.2), CFrame.new(x, y, z), color, M.Neon)
				holder.Transparency = 1
				local l = Instance.new("PointLight")
				l.Color = color
				l.Range = w
				l.Brightness = 1.4
				l.Parent = holder
			elseif t == "screen" then
				part = P(Vector3.new(w, hh, dd), CFrame.new(x, y, z) * rot, C(20, 20, 26), M.SmoothPlastic)
				screen(part, Enum.NormalId.Front, o.art or "", o.label, o.bg or C(40, 120, 220))
			end
			if part then
				if o.transp then
					part.Transparency = o.transp
				end
				if o.neon then
					part.Material = M.Neon
				end
			end
		end
	end

	for _, d in ipairs(model:GetDescendants()) do
		if d:IsA("BasePart") then
			d.Anchored = true
		end
	end
	model:SetAttribute("ItemId", itemId)
	return model
end

-- Coloca el mueble con su base apoyada en floorCF
function FurnitureBuilder.place(model, floorCF)
	local base = model.PrimaryPart
	model:PivotTo(floorCF * CFrame.new(0, base.Size.Y / 2, 0))
end

-- Huella (medio ancho, medio fondo) segun rotacion en grados (multiplo de 90)
function FurnitureBuilder.halfSize(itemId, rot)
	local item = HouseConfig.Furniture[itemId]
	local sx, sz = item.size[1], item.size[2]
	if math.floor((rot or 0) / 90 + 0.5) % 2 == 1 then
		sx, sz = sz, sx
	end
	return sx / 2, sz / 2
end

return FurnitureBuilder
