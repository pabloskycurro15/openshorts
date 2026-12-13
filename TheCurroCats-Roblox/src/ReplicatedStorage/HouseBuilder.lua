-- THE CURRO CATS - Constructor de casas (fachadas e interiores)
-- ModuleScript en ReplicatedStorage. El servidor construye las casas de las parcelas
-- y los interiores; el cliente lo usa para las vistas previas del catalogo.

local HouseBuilder = {}
local HouseConfig = require(script.Parent:WaitForChild("HouseConfig"))
local C = Color3.fromRGB
local M = Enum.Material

local function mk(parent)
	local function P(size, cf, color, mat, collide)
		local p = Instance.new("Part")
		p.Anchored = true
		p.Size = size
		p.CFrame = cf
		p.Color = color
		p.Material = mat or M.SmoothPlastic
		p.TopSurface = Enum.SurfaceType.Smooth
		p.BottomSurface = Enum.SurfaceType.Smooth
		if collide == false then
			p.CanCollide = false
			p.CanQuery = false
			p.CanTouch = false
		end
		p.Parent = parent
		return p
	end
	local function W(size, cf, color, mat)
		local p = Instance.new("WedgePart")
		p.Anchored = true
		p.Size = size
		p.CFrame = cf
		p.Color = color
		p.Material = mat or M.SmoothPlastic
		p.Parent = parent
		return p
	end
	local function ball(size, cf, color, mat)
		local p = P(size, cf, color, mat, false)
		local m = Instance.new("SpecialMesh")
		m.MeshType = Enum.MeshType.Sphere
		m.Parent = p
		return p
	end
	local function cyl(h, d, cf, color, mat, collide)
		local p = P(Vector3.new(h, d, d), cf * CFrame.Angles(0, 0, math.rad(90)), color, mat, collide)
		p.Shape = Enum.PartType.Cylinder
		return p
	end
	local function emojiSign(part, face, text, bg, fg)
		local g = Instance.new("SurfaceGui")
		g.Face = face
		g.SizingMode = Enum.SurfaceGuiSizingMode.PixelsPerStud
		g.PixelsPerStud = 25
		g.LightInfluence = 0.2
		g.Parent = part
		local t = Instance.new("TextLabel")
		t.Size = UDim2.fromScale(1, 1)
		t.BackgroundTransparency = bg and 0 or 1
		t.BackgroundColor3 = bg or C(255, 255, 255)
		t.Text = text
		t.TextScaled = true
		t.Font = Enum.Font.FredokaOne
		t.TextColor3 = fg or C(255, 255, 255)
		t.Parent = g
	end
	local function disk(thick, diam, cfFacing, color, mat)
		local p = P(Vector3.new(thick, diam, diam), cfFacing * CFrame.Angles(0, math.rad(90), 0), color, mat, false)
		p.Shape = Enum.PartType.Cylinder
		return p
	end
	return P, W, ball, cyl, emojiSign, disk
end

local function lighten(c, k)
	return c:Lerp(Color3.new(1, 1, 1), k)
end

----------------------------------------------------------------------
-- FACHADA
----------------------------------------------------------------------
-- cf: centro de la casa a ras de suelo, el frente mira a -Z local
function HouseBuilder.exterior(styleId, cf, wallColor, parent)
	local def = HouseConfig.Houses[styleId]
	local e = def.ext
	local model = Instance.new("Model")
	model.Name = "Casa_" .. styleId
	local P, W, ball, cyl, emojiSign, disk = mk(model)
	local w, d, h = e.w, e.d, e.h
	local wall = wallColor or def.colors[1]
	local trim = e.gold and C(250, 205, 80) or C(255, 255, 255)
	local wallMat = e.logs and M.Wood or M.SmoothPlastic
	local function at(x, y, z)
		return cf * CFrame.new(x, y, z)
	end

	-- Cuerpo principal con zocalo
	P(Vector3.new(w, h, d), at(0, h / 2, 0), wall, wallMat)
	P(Vector3.new(w + 0.6, 1.2, d + 0.6), at(0, 0.6, 0), lighten(wall, 0.0):Lerp(C(120, 110, 100), 0.35), M.SmoothPlastic)
	if e.logs then
		for y = 1.5, h - 1, 1.6 do
			cyl(w + 0.8, 1.4, at(0, y, -d / 2 - 0.3), wall:Lerp(C(90, 60, 40), 0.25), M.Wood, false)
		end
	end
	if e.woodPanel then
		P(Vector3.new(w * 0.35, h - 1, 0.4), at(w * 0.3, h / 2, -d / 2 - 0.2), C(190, 140, 90), M.WoodPlanks, false)
	end
	if e.stacked then
		P(Vector3.new(w * 0.6, h * 0.8, d * 0.8), at(-w * 0.15, h + h * 0.4, d * 0.05), lighten(wall, 0.1), M.SmoothPlastic)
		P(Vector3.new(w * 0.6 + 1, 0.8, d * 0.8 + 1), at(-w * 0.15, h * 1.8 + 0.4, d * 0.05), e.roofColor, M.SmoothPlastic)
		local gl = P(Vector3.new(w * 0.5, h * 0.55, 0.3), at(-w * 0.15, h * 1.4, -d * 0.35 - 0.2), C(150, 210, 240), M.Glass, false)
		gl.Transparency = 0.2
	end
	if e.wings then
		for _, sx in ipairs({ -1, 1 }) do
			P(Vector3.new(14, h * 0.6, d - 6), at(sx * (w / 2 + 7), h * 0.3, 2), lighten(wall, 0.05), M.SmoothPlastic)
			P(Vector3.new(15, 0.8, d - 5), at(sx * (w / 2 + 7), h * 0.6 + 0.4, 2), e.roofColor, M.SmoothPlastic)
			local gl = P(Vector3.new(10, h * 0.35, 0.3), at(sx * (w / 2 + 7), h * 0.3, -(d - 6) / 2 + 2 - 0.2), C(150, 210, 240), M.Glass, false)
			gl.Transparency = 0.2
		end
	end

	-- Puerta
	local doorW, doorH = 6, 8.5
	P(Vector3.new(doorW + 1.2, doorH + 0.8, 0.6), at(0, doorH / 2 + 0.4, -d / 2 - 0.2), trim, M.SmoothPlastic)
	local door = P(Vector3.new(doorW, doorH, 0.5), at(0, doorH / 2 + 0.4, -d / 2 - 0.45), e.neon and C(60, 200, 255) or C(200, 110, 70), e.neon and M.Neon or M.Wood)
	door.Name = "Door"
	ball(Vector3.new(0.5, 0.5, 0.4), at(doorW / 2 - 1, doorH / 2, -d / 2 - 0.75), C(250, 205, 60), M.Metal)
	P(Vector3.new(doorW + 3, 0.6, 3), at(0, 0.3, -d / 2 - 1.5), C(230, 225, 215), M.SmoothPlastic)
	local mat = P(Vector3.new(4, 0.1, 2), at(0, 0.65, -d / 2 - 1.8), C(200, 80, 70), M.Fabric, false)
	mat.Name = "Felpudo"
	-- Tejadillo sobre la puerta
	P(Vector3.new(doorW + 3, 0.5, 2.6), at(0, doorH + 1.6, -d / 2 - 1.3), e.roofColor, M.SmoothPlastic)

	-- Ventanas frontales y laterales
	local floors = (h >= 20) and 2 or 1
	local floorH = h / floors
	local function window(cfw, ww, wh)
		P(Vector3.new(ww + 0.8, wh + 0.8, 0.4), cfw, trim, M.SmoothPlastic)
		local g = P(Vector3.new(ww, wh, 0.45), cfw * CFrame.new(0, 0, -0.05), e.neon and C(140, 240, 255) or C(170, 220, 245), e.neon and M.Neon or M.Glass)
		g.Transparency = e.neon and 0.2 or 0.1
		P(Vector3.new(0.25, wh, 0.5), cfw * CFrame.new(0, 0, -0.1), trim, M.SmoothPlastic, false)
		if e.shutters or e.blueShutters then
			local sc = e.blueShutters and C(60, 130, 210) or wall:Lerp(C(60, 60, 60), 0.35)
			P(Vector3.new(ww * 0.45, wh + 0.6, 0.3), cfw * CFrame.new(-(ww / 2 + ww * 0.25 + 0.4), 0, -0.1), sc, M.SmoothPlastic, false)
			P(Vector3.new(ww * 0.45, wh + 0.6, 0.3), cfw * CFrame.new(ww / 2 + ww * 0.25 + 0.4, 0, -0.1), sc, M.SmoothPlastic, false)
		end
		if e.plants then
			P(Vector3.new(ww + 0.6, 0.8, 1), cfw * CFrame.new(0, -wh / 2 - 0.6, -0.6), C(200, 110, 70), M.SmoothPlastic, false)
			for i = -1, 1 do
				ball(Vector3.new(1, 1, 1), cfw * CFrame.new(i * ww / 3, -wh / 2 + 0.1, -0.6), ({ C(255, 90, 120), C(250, 210, 60), C(255, 140, 200) })[i + 2], M.SmoothPlastic)
			end
		end
		if e.arches then
			disk(0.3, ww + 0.8, cfw * CFrame.new(0, wh / 2, 0.05), trim, M.SmoothPlastic)
		end
	end
	local big = e.bigWindows
	for f = 1, floors do
		local y = (f - 1) * floorH + floorH * 0.55
		local ww = big and 7 or 4.5
		local wh = big and floorH * 0.55 or 4.5
		for _, sx in ipairs({ -1, 1 }) do
			local x = sx * math.max(doorW / 2 + ww / 2 + 2.5, w * 0.3)
			if f > 1 or math.abs(x) > doorW / 2 + ww / 2 + 1 then
				window(at(x, y, -d / 2 - 0.2), ww, wh)
			end
		end
		if f > 1 then
			window(at(0, y, -d / 2 - 0.2), 4, 4)
		end
		for _, sx in ipairs({ -1, 1 }) do
			window(at(sx * (w / 2 + 0.2), y, 0) * CFrame.Angles(0, sx * math.rad(90), 0), 4.5, 4)
		end
	end
	if floors == 2 then
		P(Vector3.new(w + 0.6, 0.8, d + 0.6), at(0, floorH, 0), trim, M.SmoothPlastic, false)
	end

	-- Tejados
	local rc = e.roofColor
	if e.roof == "gable" or e.roof == "tiles" or e.roof == "aframe" then
		local rh = (e.roof == "aframe") and 16 or (e.roof == "tiles" and 4 or 7)
		local over = (e.roof == "aframe") and 2 or 1.5
		local mat2 = e.roof == "tiles" and M.Slate or M.SmoothPlastic
		W(Vector3.new(w + over * 2, rh, d / 2 + over), at(0, h + rh / 2, -(d / 2 + over) / 2), rc, mat2)
		W(Vector3.new(w + over * 2, rh, d / 2 + over), at(0, h + rh / 2, (d / 2 + over) / 2) * CFrame.Angles(0, math.pi, 0), rc, mat2)
		P(Vector3.new(w + over * 2 + 0.2, 0.6, 0.8), at(0, h + rh, 0), lighten(rc, 0.3), M.SmoothPlastic, false)
		-- Hastial frontal con ventanita redonda
		for _, zz in ipairs({ -d / 2 + 0.3, d / 2 - 0.3 }) do
			W(Vector3.new(0.6, rh, w / 2), at(-w / 4, h + rh / 2, zz) * CFrame.Angles(0, math.rad(90), 0), wall, wallMat)
			W(Vector3.new(0.6, rh, w / 2), at(w / 4, h + rh / 2, zz) * CFrame.Angles(0, math.rad(-90), 0), wall, wallMat)
		end
		if e.roof ~= "tiles" then
			disk(0.4, 2.8, at(0, h + rh * 0.35, -d / 2 - 0.05), trim, M.SmoothPlastic)
			disk(0.45, 2.1, at(0, h + rh * 0.35, -d / 2 - 0.1), C(170, 220, 245), M.Glass)
		end
	elseif e.roof == "flat" then
		P(Vector3.new(w + 1.6, 1, d + 1.6), at(0, h + 0.5, 0), rc, M.SmoothPlastic)
		P(Vector3.new(w + 1.6, 1.2, 0.6), at(0, h + 1.6, -d / 2 - 0.5), trim, M.SmoothPlastic, false)
	elseif e.roof == "dome" then
		local dome = ball(Vector3.new(w * 0.95, h * 1.6, d * 0.95), at(0, h, 0), rc, M.Glass)
		dome.Transparency = 0.25
		dome.CanCollide = false
		P(Vector3.new(w + 1, 1, d + 1), at(0, h + 0.2, 0), C(230, 235, 245), M.SmoothPlastic)
		ball(Vector3.new(3, 3, 3), at(0, h + h * 0.8, 0), C(255, 80, 200), M.Neon)
	end
	if e.neon then
		for _, y in ipairs({ 1.4, h - 0.6 }) do
			P(Vector3.new(w + 0.8, 0.35, 0.35), at(0, y, -d / 2 - 0.4), C(255, 80, 220), M.Neon, false)
		end
	end

	if e.chimney then
		P(Vector3.new(3, 8, 3), at(w * 0.3, h + 4, d * 0.15), C(180, 90, 70), M.Brick)
		P(Vector3.new(3.6, 0.8, 3.6), at(w * 0.3, h + 8.2, d * 0.15), C(120, 110, 105), M.SmoothPlastic)
	end
	if e.balcony then
		local by = floorH
		P(Vector3.new(14, 0.8, 4), at(0, by + 0.4, -d / 2 - 2), trim, M.SmoothPlastic)
		for i = -6, 6, 2 do
			P(Vector3.new(0.3, 2.4, 0.3), at(i, by + 2, -d / 2 - 3.8), trim, M.SmoothPlastic, false)
		end
		P(Vector3.new(14, 0.4, 0.4), at(0, by + 3.2, -d / 2 - 3.8), trim, M.SmoothPlastic, false)
	end
	if e.columns then
		P(Vector3.new(w * 0.7, 1, 7), at(0, h * 0.5 + 0.5, -d / 2 - 3.5), trim, M.Marble)
		for _, x in ipairs({ -w * 0.32, -w * 0.12, w * 0.12, w * 0.32 }) do
			cyl(h * 0.5, 1.6, at(x, h * 0.25, -d / 2 - 6), C(255, 252, 240), M.Marble, true)
		end
	end
	if e.porch then
		P(Vector3.new(w, 0.8, 7), at(0, 0.4, -d / 2 - 3.5), C(170, 120, 80), M.WoodPlanks)
		P(Vector3.new(w + 1, 0.6, 8), at(0, h * 0.7, -d / 2 - 4), e.roofColor, M.SmoothPlastic)
		for _, x in ipairs({ -w / 2 + 0.6, -w / 4, w / 4, w / 2 - 0.6 }) do
			P(Vector3.new(0.7, h * 0.7, 0.7), at(x, h * 0.35, -d / 2 - 7.4), C(250, 250, 250), M.Wood)
		end
	end
	if e.hearts then
		for _, x in ipairs({ -w * 0.32, w * 0.32 }) do
			local s = P(Vector3.new(3, 3, 0.3), at(x, h - 1.8, -d / 2 - 0.3), C(255, 255, 255), M.SmoothPlastic, false)
			s.Transparency = 1
			emojiSign(s, Enum.NormalId.Front, "💗")
		end
	end
	if e.catEars then
		-- Orejas de gato gigantes en el tejado (la Casa Curro se reconoce desde lejos)
		for _, sx in ipairs({ -1, 1 }) do
			local base = at(sx * w * 0.28, h + 6, -d * 0.12) * CFrame.Angles(0, 0, -sx * 0.25)
			W(Vector3.new(1.2, 8, 3.5), base * CFrame.new(-1.75, 4, 0) * CFrame.Angles(0, math.rad(90), 0), C(240, 150, 70), M.SmoothPlastic)
			W(Vector3.new(1.2, 8, 3.5), base * CFrame.new(1.75, 4, 0) * CFrame.Angles(0, math.rad(-90), 0), C(240, 150, 70), M.SmoothPlastic)
			W(Vector3.new(0.4, 5.5, 2.3), base * CFrame.new(-1.15, 3.2, -0.7) * CFrame.Angles(0, math.rad(90), 0), C(255, 180, 180), M.SmoothPlastic)
			W(Vector3.new(0.4, 5.5, 2.3), base * CFrame.new(1.15, 3.2, -0.7) * CFrame.Angles(0, math.rad(-90), 0), C(255, 180, 180), M.SmoothPlastic)
		end
		local signP = P(Vector3.new(16, 3, 0.5), at(0, doorH + 3.6, -d / 2 - 0.5), C(255, 150, 60), M.SmoothPlastic, false)
		emojiSign(signP, Enum.NormalId.Front, "🐾 CASA CURRO 🐾", C(255, 150, 60), C(255, 255, 255))
	end
	if e.paws then
		for i, p in ipairs({ { -w * 0.42, 2.2 }, { -w * 0.36, 4.5 }, { w * 0.36, 2.2 }, { w * 0.42, 4.5 } }) do
			local s = P(Vector3.new(2, 2, 0.2), at(p[1], p[2], -d / 2 - 0.3) * CFrame.Angles(0, 0, i * 0.3), C(255, 255, 255), M.SmoothPlastic, false)
			s.Transparency = 1
			emojiSign(s, Enum.NormalId.Front, "🐾", nil, C(150, 90, 40))
		end
	end
	if e.terrace then
		-- Terraza de baldosas de barro, macetas, maceta de rayas y muro blanco con banco (fotos)
		local tx = w / 2 + 8
		P(Vector3.new(14, 0.4, d), at(tx, 0.2, 0), C(205, 110, 70), M.Slate)
		P(Vector3.new(14, 4, 1.4), at(tx, 2, d / 2 - 0.7), C(250, 250, 250), M.Concrete)
		P(Vector3.new(1.4, 4, d), at(tx + 6.3, 2, 0), C(250, 250, 250), M.Concrete)
		for i = 0, 2 do
			P(Vector3.new(6, 0.3, 0.6), at(tx - 1, 2, d / 2 - 2.6 + i * 0.7), C(92, 62, 46), M.WoodPlanks, false)
		end
		P(Vector3.new(6, 1.6, 0.4), at(tx - 1, 3.1, d / 2 - 1.6), C(92, 62, 46), M.WoodPlanks, false)
		local pot = cyl(3, 3, at(tx + 3, 1.9, -d / 2 + 3), C(240, 120, 60), M.SmoothPlastic, true)
		local _ = pot
		for i = 0, 2 do
			cyl(0.5, 3.05, at(tx + 3, 0.8 + i * 1, -d / 2 + 3), C(255, 245, 230), M.SmoothPlastic, false)
		end
		for i = 1, 4 do
			ball(Vector3.new(2.4, 2.6, 2.4), at(tx + 3 + math.cos(i) * 0.6, 4.2 + (i % 2) * 0.6, -d / 2 + 3 + math.sin(i) * 0.6), C(120, 190, 80), M.Grass)
		end
		for i = 0, 2 do
			cyl(1.6, 1.8, at(tx - 4, 1.2, -d / 2 + 3 + i * 4), C(200, 110, 70), M.SmoothPlastic, true)
			ball(Vector3.new(2.2, 2.2, 2.2), at(tx - 4, 2.8, -d / 2 + 3 + i * 4), C(90, 170, 70), M.Grass)
		end
	end

	------------------------------------------------ Detalles cartoon (todas las casas)
	-- Molduras en las esquinas y canalon bajo el tejado
	for _, sx in ipairs({ -1, 1 }) do
		for _, sz in ipairs({ -1, 1 }) do
			P(Vector3.new(1.1, h, 1.1), at(sx * (w / 2), h / 2, sz * (d / 2)), trim, M.SmoothPlastic, false)
		end
	end
	P(Vector3.new(w + 1.4, 0.5, 0.7), at(0, h - 0.1, -d / 2 - 0.35), trim, M.SmoothPlastic, false)
	-- Farolillos encendidos a los lados de la puerta
	for _, sx in ipairs({ -1, 1 }) do
		local x = sx * (doorW / 2 + 1.6)
		P(Vector3.new(0.5, 0.5, 0.8), at(x, doorH - 0.6, -d / 2 - 0.6), C(40, 40, 45), M.Metal, false)
		local lampGlass = P(Vector3.new(0.9, 1.3, 0.9), at(x, doorH - 1.5, -d / 2 - 1), C(255, 225, 140), M.Neon, false)
		lampGlass.Transparency = 0.15
		local l = Instance.new("PointLight")
		l.Color = C(255, 210, 140)
		l.Range = 14
		l.Brightness = 1.3
		l.Parent = lampGlass
	end
	-- Escalones de entrada
	P(Vector3.new(doorW + 2, 0.45, 1.6), at(0, 0.22, -d / 2 - 3.4), C(215, 210, 200), M.SmoothPlastic)
	-- Numero de la casa
	local plate = P(Vector3.new(1.8, 1.2, 0.2), at(doorW / 2 + 1.6, doorH + 0.6, -d / 2 - 0.55), C(255, 255, 255), M.SmoothPlastic, false)
	emojiSign(plate, Enum.NormalId.Front, "🐾", nil, C(80, 60, 50))
	-- Jardineras con flores bajo las ventanas de planta baja (si no tiene ya)
	if not e.plants then
		local flowerC = { C(255, 90, 130), C(255, 210, 60), C(200, 120, 255), C(255, 255, 255) }
		for _, sx in ipairs({ -1, 1 }) do
			local x = sx * math.max(doorW / 2 + (big and 7 or 4.5) / 2 + 2.5, w * 0.3)
			local wy = floorH * 0.55 - (big and floorH * 0.55 or 4.5) / 2
			P(Vector3.new(5.2, 0.9, 1.1), at(x, wy - 0.6, -d / 2 - 0.75), C(160, 105, 70), M.WoodPlanks, false)
			for i = -2, 2 do
				ball(Vector3.new(0.9, 0.9, 0.9), at(x + i * 0.95, wy, -d / 2 - 0.8), flowerC[(i + 3) % 4 + 1], M.SmoothPlastic)
			end
		end
	end
	-- Arbustos redondos en la fachada
	for _, sx in ipairs({ -1, 1 }) do
		for i = 0, 1 do
			ball(Vector3.new(3, 2.6, 2.4), at(sx * (w / 2 - 2 - i * 3.4), 1.3, -d / 2 - 1.6), C(90, 180, 80):Lerp(C(60, 140, 60), i * 0.4), M.Grass)
		end
	end

	model.PrimaryPart = door
	if parent then
		model.Parent = parent
	end
	return model, door, (cf * CFrame.new(0, 0, -d / 2 - 4)).Position
end

-- Jardin de la parcela (cesped, camino, valla, flores, piscina...). plotCF: centro de la parcela
function HouseBuilder.garden(styleId, plotCF, houseCF, parent)
	local def = HouseConfig.Houses[styleId]
	local e = def.ext
	local model = Instance.new("Model")
	model.Name = "Jardin"
	local P, _, ball, cyl = mk(model)
	local d = e.d
	local frontZ = (plotCF:Inverse() * houseCF).Position.Z - d / 2
	-- Camino de baldosas desde la acera
	local pathLen = frontZ + 45
	for i = 0, math.floor(pathLen / 3) - 1 do
		local z = -45 + 1.5 + i * 3
		local s = cyl(0.15, 2.6, plotCF * CFrame.new(((i % 2) - 0.5) * 0.6, 0.12, z), C(235, 225, 205), M.SmoothPlastic, false)
		local _ = s
	end
	-- Setos y flores a los lados
	local flowerC = { C(255, 90, 130), C(255, 210, 60), C(180, 120, 255), C(255, 150, 60), C(255, 255, 255) }
	for _, sx in ipairs({ -1, 1 }) do
		for i = 0, 4 do
			local z = -40 + i * 6
			ball(Vector3.new(3.2, 2.6, 3.2), plotCF * CFrame.new(sx * 6, 1.2, z), C(80, 170, 70), M.Grass)
			ball(Vector3.new(0.8, 0.8, 0.8), plotCF * CFrame.new(sx * 6, 2.5, z - 0.6), flowerC[(i + (sx > 0 and 2 or 0)) % 5 + 1])
		end
	end
	if e.fence or e.bigGarden then
		for _, sx in ipairs({ -1, 1 }) do
			for x = 8, 28, 2 do
				P(Vector3.new(0.5, 3, 0.4), plotCF * CFrame.new(sx * x, 1.5, -44), C(255, 255, 255), M.Wood, false)
			end
			P(Vector3.new(20, 0.4, 0.3), plotCF * CFrame.new(sx * 18, 2.2, -44), C(255, 255, 255), M.Wood, false)
		end
	end
	if e.bigGarden then
		for i, p in ipairs({ { -20, -30 }, { 20, -30 }, { -22, -12 }, { 22, -12 } }) do
			cyl(5, 1.2, plotCF * CFrame.new(p[1], 2.5, p[2]), C(130, 90, 60), M.Wood, true)
			ball(Vector3.new(7, 6, 7), plotCF * CFrame.new(p[1], 6.5, p[2]), C(90, 180, 80), M.Grass)
			ball(Vector3.new(1.2, 1.2, 1.2), plotCF * CFrame.new(p[1] + 1, 8, p[2] - 3), flowerC[i % 5 + 1])
		end
		cyl(1.2, 7, plotCF * CFrame.new(-14, 0.6, -22), C(230, 230, 235), M.Marble, true)
		cyl(1.3, 5.6, plotCF * CFrame.new(-14, 0.7, -22), C(100, 190, 240), M.Glass, false)
		cyl(3, 0.8, plotCF * CFrame.new(-14, 2, -22), C(230, 230, 235), M.Marble, false)
		for i = 0, 9 do
			ball(Vector3.new(1, 1, 1), plotCF * CFrame.new(14 + (i % 5) * 2, 0.6, -24 + math.floor(i / 5) * 2), flowerC[i % 5 + 1])
		end
	end
	if e.pool then
		P(Vector3.new(20, 0.8, 11), plotCF * CFrame.new(-14, 0.4, -27), C(250, 250, 250), M.SmoothPlastic)
		local water = P(Vector3.new(18, 0.85, 9), plotCF * CFrame.new(-14, 0.43, -27), C(70, 200, 240), M.Glass, false)
		water.Transparency = 0.15
		for i = 0, 1 do
			P(Vector3.new(2.4, 0.6, 6), plotCF * CFrame.new(10 + i * 4, 0.9, -27) * CFrame.Angles(-0.12, 0, 0), C(255, 140, 160), M.Fabric)
		end
		cyl(0.3, 7, plotCF * CFrame.new(12, 7, -21), C(255, 230, 80), M.Fabric, false)
		cyl(7, 0.3, plotCF * CFrame.new(12, 3.5, -21), C(250, 250, 250), M.Metal, false)
	end
	-- Buzon
	P(Vector3.new(0.4, 3.6, 0.4), plotCF * CFrame.new(4, 1.8, -42), C(250, 250, 250), M.Wood, false)
	P(Vector3.new(1.4, 1.2, 2), plotCF * CFrame.new(4, 4, -42), C(70, 130, 220), M.SmoothPlastic, false)
	if parent then
		model.Parent = parent
	end
	return model
end

----------------------------------------------------------------------
-- INTERIOR (alineado con los ejes; el frente/puerta esta en -Z)
----------------------------------------------------------------------
function HouseBuilder.interior(styleId, origin, wallColor, parent)
	local def = HouseConfig.Houses[styleId]
	local it = def.int
	local w, d = it.w, it.d
	local twoFloors = it.floors == 2
	local H = twoFloors and 26 or 14
	local model = Instance.new("Model")
	model.Name = "Interior_" .. styleId
	local P, W, ball, cyl, emojiSign = mk(model)
	local _ = ball
	local wallC = it.wall or wallColor or C(255, 245, 230)
	local wallMat = it.wallMat and M[it.wallMat] or M.SmoothPlastic
	local floorMat = it.floorMat and M[it.floorMat] or M.WoodPlanks
	local function at(x, y, z)
		return CFrame.new(origin + Vector3.new(x, y, z))
	end

	local info = { floors = {}, blockers = { {}, {} }, model = model }

	local floor1 = P(Vector3.new(w + 2, 1, d + 2), at(0, -0.5, 0), it.floor, floorMat)
	floor1.Name = "Floor1"
	floor1:SetAttribute("PlaceFloor", 1)
	table.insert(info.floors, { y = origin.Y, x0 = -w / 2 + 0.2, x1 = w / 2 - 0.2, z0 = -d / 2 + 0.2, z1 = d / 2 - 0.2, walls = { "N", "S", "E", "W" } })

	-- Paredes exteriores y techo
	P(Vector3.new(w + 2, H, 1), at(0, H / 2, d / 2 + 0.5), wallC, wallMat)
	P(Vector3.new(w + 2, H, 1), at(0, H / 2, -d / 2 - 0.5), wallC, wallMat)
	P(Vector3.new(1, H, d + 2), at(-w / 2 - 0.5, H / 2, 0), wallC, wallMat)
	P(Vector3.new(1, H, d + 2), at(w / 2 + 0.5, H / 2, 0), wallC, wallMat)
	local ceiling = P(Vector3.new(w + 2, 1, d + 2), at(0, H + 0.5, 0), lighten(wallC, 0.3), M.SmoothPlastic)
	ceiling.Name = "Ceiling"
	-- Rodapie
	local bc = it.neon and C(120, 230, 255) or C(255, 255, 255)
	local bm = it.neon and M.Neon or M.SmoothPlastic
	P(Vector3.new(w, 0.6, 0.2), at(0, 0.3, d / 2 - 0.1), bc, bm, false)
	P(Vector3.new(w, 0.6, 0.2), at(0, 0.3, -d / 2 + 0.1), bc, bm, false)
	P(Vector3.new(0.2, 0.6, d), at(-w / 2 + 0.1, 0.3, 0), bc, bm, false)
	P(Vector3.new(0.2, 0.6, d), at(w / 2 - 0.1, 0.3, 0), bc, bm, false)

	-- Ventanas luminosas (el "cielo" de fuera)
	local function fakeWindow(cfw)
		P(Vector3.new(5.4, 5.4, 0.2), cfw, C(255, 255, 255), M.SmoothPlastic, false)
		P(Vector3.new(4.6, 4.6, 0.25), cfw * CFrame.new(0, 0, -0.03), C(170, 225, 255), M.Neon, false)
		P(Vector3.new(0.3, 4.6, 0.3), cfw * CFrame.new(0, 0, -0.06), C(255, 255, 255), M.SmoothPlastic, false)
		P(Vector3.new(4.6, 0.3, 0.3), cfw * CFrame.new(0, 0, -0.06), C(255, 255, 255), M.SmoothPlastic, false)
	end
	for x = -w / 2 + 10, w / 2 - 10, 16 do
		fakeWindow(at(x, 7.5, d / 2 - 0.05) * CFrame.Angles(0, 0, 0))
	end
	for z = -d / 2 + 10, d / 2 - 10, 16 do
		fakeWindow(at(-w / 2 + 0.05, 7.5, z) * CFrame.Angles(0, math.rad(-90), 0))
		fakeWindow(at(w / 2 - 0.05, 7.5, z) * CFrame.Angles(0, math.rad(90), 0))
	end

	-- Luces de techo
	local lights = 0
	for x = -w / 2 + 10, w / 2 - 5, 20 do
		for z = -d / 2 + 10, d / 2 - 5, 20 do
			local lp = cyl(0.3, 3, at(x, H - 0.15, z), C(255, 245, 220), M.Neon, false)
			local l = Instance.new("PointLight")
			l.Range = 32
			l.Brightness = 1.3
			l.Color = it.neon and C(200, 230, 255) or C(255, 230, 190)
			l.Shadows = lights < 2
			l.Parent = lp
			lights += 1
		end
	end

	-- Puerta de salida
	P(Vector3.new(7, 9.4, 0.4), at(0, 4.7, -d / 2 + 0.05), C(255, 255, 255), M.SmoothPlastic, false)
	local exitDoor = P(Vector3.new(6, 8.6, 0.3), at(0, 4.3, -d / 2 + 0.2), C(200, 110, 70), M.Wood, false)
	exitDoor.Name = "ExitDoor"
	exitDoor.CanQuery = true
	P(Vector3.new(4, 0.1, 2.4), at(0, 0.06, -d / 2 + 1.6), C(200, 80, 70), M.Fabric, false)
	info.exitDoor = exitDoor
	info.doorClear = { x0 = -5, x1 = 5, z0 = -d / 2, z1 = -d / 2 + 6 }
	info.spawn = CFrame.lookAt(origin + Vector3.new(0, 0.2, -d / 2 + 5), origin + Vector3.new(0, 0.2, 0))

	-- Tabiques (habitaciones)
	local xs = math.floor(w * 0.15 + 0.5)
	local zs = math.floor(d * 0.1 + 0.5)
	local divH = twoFloors and 12 or H
	local function divider(x0, z0, x1, z1)
		local cx, cz = (x0 + x1) / 2, (z0 + z1) / 2
		local sx, sz = math.max(1, x1 - x0), math.max(1, z1 - z0)
		P(Vector3.new(sx, divH, sz), at(cx, divH / 2, cz), lighten(wallC, -0.0):Lerp(C(200, 190, 180), 0.12), wallMat)
		table.insert(info.blockers[1], { x0 = cx - sx / 2, x1 = cx + sx / 2, z0 = cz - sz / 2, z1 = cz + sz / 2 })
	end
	local rooms = it.rooms or "A"
	local backEnd = twoFloors and 0 or d / 2
	divider(xs - 0.5, -d / 2, xs + 0.5, -d / 2 + 4)
	divider(xs - 0.5, -d / 2 + 12, xs + 0.5, backEnd)
	if not twoFloors and (rooms == "B" or rooms == "C") then
		divider(xs + 8, zs - 0.5, w / 2, zs + 0.5)
	end
	if not twoFloors and rooms == "C" then
		divider(-w / 2, zs - 0.5, xs - 8, zs + 0.5)
	end

	-- Segunda planta: altillo con rampa y barandilla
	if twoFloors then
		local fy = 13
		local plat = P(Vector3.new(w, 1, d / 2), at(0, fy - 0.5, d / 4), it.floor, floorMat)
		plat.Name = "Floor2"
		plat:SetAttribute("PlaceFloor", 2)
		table.insert(info.floors, { y = origin.Y + fy, x0 = -w / 2 + 0.2, x1 = w / 2 - 0.2, z0 = 0.8, z1 = d / 2 - 0.2, walls = { "N", "E", "W" } })
		local rampLen = 20
		local ramp = W(Vector3.new(6, fy, rampLen), at(w / 2 - 4, fy / 2, -rampLen / 2), C(220, 200, 170), M.WoodPlanks)
		ramp.Name = "Rampa"
		table.insert(info.blockers[1], { x0 = w / 2 - 7.2, x1 = w / 2, z0 = -rampLen - 0.5, z1 = 0.5 })
		local railLen = w - 8
		P(Vector3.new(railLen, 3, 0.4), at(-w / 2 + railLen / 2, fy + 1.5, 0.2), C(255, 255, 255), M.SmoothPlastic)
		table.insert(info.blockers[2], { x0 = w / 2 - 7.5, x1 = w / 2, z0 = 0, z1 = 5 })
		local lp = cyl(0.3, 3, at(-w / 4, fy - 1.15, d / 4), C(255, 245, 220), M.Neon, false)
		local l = Instance.new("PointLight")
		l.Range = 26
		l.Brightness = 1
		l.Color = C(255, 230, 190)
		l.Parent = lp
		ball(Vector3.new(2, 2, 2), at(w / 2 - 4, fy + 1, 2), C(255, 200, 60), M.SmoothPlastic)
	end

	-- Detalles especiales de la Casa Curro
	if it.curro then
		for _, rn in ipairs(HouseConfig.CurroLayout.roomNames) do
			local s = P(Vector3.new(10, 1.6, 0.2), at(rn[2], 0.09, rn[3]) * CFrame.Angles(math.rad(90), 0, 0), C(255, 255, 255), M.SmoothPlastic, false)
			s.Transparency = 1
			emojiSign(s, Enum.NormalId.Front, rn[1], nil, C(255, 250, 240))
		end
		local banner = P(Vector3.new(18, 3, 0.2), at(0, H - 2.5, d / 2 - 0.15), C(255, 150, 60), M.SmoothPlastic, false)
		emojiSign(banner, Enum.NormalId.Front, "🐾 HOGAR DE LOS CURRO CATS 🐾", C(255, 150, 60))
	end

	if parent then
		model.Parent = parent
	end
	return info
end

return HouseBuilder
