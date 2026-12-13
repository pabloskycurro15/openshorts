-- THE CURRO CATS - Constructor procedural de gatos 3D
-- ModuleScript en ReplicatedStorage. Lo usan el servidor (personajes, NPC, estatua)
-- y el cliente (portada, selector de personajes, peatones).
--
-- Rig: HumanoidRootPart -> Body (Root) -> Head (Neck), ArmL/ArmR (ShoulderL/R),
--      LegL/LegR (HipL/R), Tail (TailJoint). Todas las uniones son Motor6D y
--      el cliente las anima por codigo (caminar, correr, bailar, dormir, comer...).

local CatBuilder = {}

local function newPart(class)
	local p = Instance.new(class or "Part")
	p.TopSurface = Enum.SurfaceType.Smooth
	p.BottomSurface = Enum.SurfaceType.Smooth
	p.Material = Enum.Material.SmoothPlastic
	p.CanCollide = false
	p.CanTouch = false
	p.CanQuery = false
	p.Massless = true
	p.Anchored = false
	return p
end

local function weld(a, b)
	local w = Instance.new("WeldConstraint")
	w.Part0 = a
	w.Part1 = b
	w.Parent = b
	return w
end

local function motor(name, p0, p1, jointCF)
	local m = Instance.new("Motor6D")
	m.Name = name
	m.Part0 = p0
	m.Part1 = p1
	m.C0 = p0.CFrame:Inverse() * jointCF
	m.C1 = p1.CFrame:Inverse() * jointCF
	m.Parent = p0
	return m
end

-- look: tabla de Config.Cats[x].look ; opts: { scale, character, name, accessories = {..}, anchorRoot }
function CatBuilder.build(look, opts)
	opts = opts or {}
	local S = (look.size or 1) * (opts.scale or 1)
	local bs = look.bodyScale or 1
	-- Estilo chibi cartoon: cabeza un 22% mas grande
	local hs = (look.headScale or 1) * 1.22
	local eo = look.eyeOpen or 1

	local model = Instance.new("Model")
	model.Name = opts.name or "Gato"

	local function V(x, y, z)
		return Vector3.new(x, y, z) * S
	end
	local function at(x, y, z)
		return CFrame.new(x * S, y * S, z * S)
	end

	local function ellipsoid(size, color, cf, attachTo, name)
		local p = newPart()
		p.Size = size
		p.Color = color
		p.CFrame = cf
		if name then
			p.Name = name
		end
		local mesh = Instance.new("SpecialMesh")
		mesh.MeshType = Enum.MeshType.Sphere
		mesh.Parent = p
		p.Parent = model
		if attachTo then
			weld(attachTo, p)
		end
		return p
	end

	local function block(size, color, cf, attachTo, class, material)
		local p = newPart(class)
		p.Size = size
		p.Color = color
		p.CFrame = cf
		if material then
			p.Material = material
		end
		p.Parent = model
		if attachTo then
			weld(attachTo, p)
		end
		return p
	end

	-- Medidas base (en unidades sin escalar; el suelo es y = 0)
	local hipY = 1.6
	local bodyW, bodyH, bodyD = 2.1 * bs, 2.5 * bs, 1.8 * bs
	local bodyY = hipY - 0.1 + bodyH / 2
	local neckY = bodyY + bodyH / 2 - 0.1 * bs
	local headW, headH, headD = 2.1 * hs, 1.8 * hs, 1.8 * hs
	local headY = neckY + headH / 2 - 0.25 * hs
	local headZ = -0.1
	local hrpY = bodyY - 0.05

	-- HumanoidRootPart (colisionador invisible)
	local hrp = newPart()
	hrp.Name = "HumanoidRootPart"
	hrp.Size = V(2 * math.max(bs, 0.9), 2, 1.4)
	hrp.Transparency = 1
	hrp.CFrame = at(0, hrpY, 0)
	hrp.Massless = false
	hrp.CanCollide = opts.character == true
	hrp.CanQuery = true
	hrp.CanTouch = true
	hrp.Anchored = opts.anchorRoot == true
	hrp.Parent = model
	model.PrimaryPart = hrp

	-- Cuerpo
	local body = ellipsoid(V(bodyW, bodyH, bodyD), look.fur, at(0, bodyY, 0), nil, "Body")
	motor("Root", hrp, body, at(0, bodyY, 0))
	ellipsoid(V(bodyW * 0.66, bodyH * 0.76, 0.5), look.belly, at(0, bodyY - 0.1, -bodyD / 2 + 0.17), body)

	if look.stripes then
		local n = look.stripeCount or 5
		for i = 1, n do
			local t = (i - 0.5) / n
			local dy = (-0.55 + t * 1.3) * (bodyH / 2)
			local f = math.sqrt(math.max(0.05, 1 - (dy / (bodyH / 2)) ^ 2))
			ellipsoid(V(bodyW * f + 0.07, 0.2 * bs, bodyD * f + 0.07), look.stripes, at(0, bodyY + dy, 0.07), body)
		end
	end

	-- Cabeza
	local head = ellipsoid(V(headW, headH, headD), look.fur, at(0, headY, headZ), nil, "Head")
	motor("Neck", body, head, at(0, neckY, 0))

	local function H(x, y, z)
		return at(x * hs, headY + y * hs, headZ + z * hs)
	end

	if look.face then
		-- Mascara de Siames (Nene): cara marron chocolate
		ellipsoid(V(1.75 * hs, 1.35 * hs, 0.8 * hs), look.face, H(0, -0.12, -0.55), head)
	end

	-- Hocico, mofletes, barbilla y nariz
	ellipsoid(V(0.62 * hs, 0.5 * hs, 0.45 * hs), look.muzzle, H(-0.22, -0.3, -0.8), head)
	ellipsoid(V(0.62 * hs, 0.5 * hs, 0.45 * hs), look.muzzle, H(0.22, -0.3, -0.8), head)
	ellipsoid(V(0.5 * hs, 0.3 * hs, 0.4 * hs), look.muzzle, H(0, -0.5, -0.72), head)
	ellipsoid(V(0.3 * hs, 0.2 * hs, 0.18 * hs), look.nose, H(0, -0.14, -0.98), head)

	-- Ojos
	for _, side in ipairs({ -1, 1 }) do
		-- Ojos grandes y brillantes (cartoon)
		ellipsoid(V(0.56 * hs, 0.64 * eo * hs, 0.2 * hs), look.eyes, H(side * 0.42, 0.12, -0.8), head)
		ellipsoid(V(0.22 * hs, 0.5 * eo * hs, 0.1 * hs), Color3.fromRGB(15, 15, 18), H(side * 0.42, 0.12, -0.87), head)
		if eo > 0.6 then
			ellipsoid(V(0.14 * hs, 0.14 * hs, 0.06 * hs), Color3.new(1, 1, 1), H(side * 0.42 + 0.1, 0.27, -0.91), head)
			ellipsoid(V(0.07 * hs, 0.07 * hs, 0.05 * hs), Color3.new(1, 1, 1), H(side * 0.42 - 0.08, 0.0, -0.91), head)
		end
		-- Coloretes
		local blush = ellipsoid(V(0.36 * hs, 0.2 * hs, 0.1 * hs), Color3.fromRGB(255, 150, 170), H(side * 0.66, -0.22, -0.7), head)
		blush.Transparency = 0.35
		if look.angry then
			local brow = block(V(0.5 * hs, 0.1 * hs, 0.1 * hs), Color3.fromRGB(20, 18, 18),
				H(side * 0.42, 0.45, -0.78) * CFrame.Angles(0, 0, side * 0.35), head)
			brow.Name = "Ceja"
		end
		-- Bigotes
		for k = -1, 1 do
			block(V(0.8, 0.035, 0.035), Color3.fromRGB(245, 245, 245),
				H(side * 0.62, -0.32 + k * 0.08, -0.78) * CFrame.Angles(0, side * 0.25, side * k * 0.15), head)
		end
	end

	if look.mMark and look.stripes then
		-- La "M" de los gatos atigrados en la frente
		for _, x in ipairs({ -0.2, 0, 0.2 }) do
			block(V(0.09 * hs, 0.38 * hs, 0.1 * hs), look.stripes, H(x, 0.48, -0.72) * CFrame.Angles(-0.55, 0, 0), head)
		end
	end

	-- Orejas triangulares (dos cunas por oreja + interior rosado)
	local function earHalf(cf, size, color)
		local w = newPart("WedgePart")
		w.Size = size
		w.Color = color
		w.CFrame = cf
		w.Parent = model
		weld(head, w)
	end
	for _, side in ipairs({ -1, 1 }) do
		local base = H(side * 0.55, 0.6, 0.05) * CFrame.Angles(0, 0, -side * 0.28)
		local h, d, t = 0.95 * hs * S, 0.44 * hs * S, 0.22 * hs * S
		earHalf(base * CFrame.new(-d / 2, h / 2, 0) * CFrame.Angles(0, math.rad(90), 0), Vector3.new(t, h, d), look.ears)
		earHalf(base * CFrame.new(d / 2, h / 2, 0) * CFrame.Angles(0, math.rad(-90), 0), Vector3.new(t, h, d), look.ears)
		local ih, id = h * 0.68, d * 0.62
		local inner = base * CFrame.new(0, 0.06 * S, -t / 2 - 0.02 * S)
		earHalf(inner * CFrame.new(-id / 2, ih / 2, 0) * CFrame.Angles(0, math.rad(90), 0), Vector3.new(0.06 * S, ih, id), look.earInner)
		earHalf(inner * CFrame.new(id / 2, ih / 2, 0) * CFrame.Angles(0, math.rad(-90), 0), Vector3.new(0.06 * S, ih, id), look.earInner)
	end

	if look.bow then
		ellipsoid(V(0.45, 0.35, 0.25), look.bow, H(0.75, 0.55, -0.1), head)
		ellipsoid(V(0.45, 0.35, 0.25), look.bow, H(1.05, 0.65, -0.1), head)
	end

	-- Piernas
	for _, side in ipairs({ -1, 1 }) do
		local lx = side * 0.55 * bs
		local leg = ellipsoid(V(0.82, 1.9, 0.86), look.fur, at(lx, 0.95, 0), nil, side < 0 and "LegL" or "LegR")
		motor(side < 0 and "HipL" or "HipR", body, leg, at(lx, hipY, 0))
		ellipsoid(V(0.88, 0.5, 1.12), look.paws, at(lx, 0.22, -0.16), leg)
		if look.legStripes and look.stripes then
			ellipsoid(V(0.86, 0.15, 0.9), look.stripes, at(lx, 0.75, 0), leg)
			ellipsoid(V(0.86, 0.15, 0.9), look.stripes, at(lx, 1.15, 0), leg)
		end
	end

	-- Brazos
	local shoulderY = neckY - 0.4 * bs
	for _, side in ipairs({ -1, 1 }) do
		local ax = side * (bodyW / 2 - 0.05)
		local arm = ellipsoid(V(0.64, 1.55, 0.66), look.fur, at(ax, shoulderY - 0.6, -0.2), nil, side < 0 and "ArmL" or "ArmR")
		motor(side < 0 and "ShoulderL" or "ShoulderR", body, arm, at(ax, shoulderY, -0.2))
		ellipsoid(V(0.72, 0.5, 0.78), look.paws, at(ax, shoulderY - 1.3, -0.26), arm)
		if look.legStripes and look.stripes then
			ellipsoid(V(0.68, 0.14, 0.7), look.stripes, at(ax, shoulderY - 0.55, -0.2), arm)
		end
	end

	-- Cola (anillos si es atigrado)
	local tailBase = Vector3.new(0, bodyY - bodyH * 0.3, bodyD / 2 - 0.1)
	local pos = tailBase
	local tailRoot
	local segs = 8
	for i = 0, segs - 1 do
		local a = 0.15 + i * 0.2
		local dir = Vector3.new(0, math.sin(a), math.cos(a))
		local center = pos + dir * 0.3
		local color = look.tail
		if look.tailRings and look.stripes and i % 2 == 1 then
			color = look.stripes
		end
		if i == segs - 1 and look.stripes then
			color = look.stripes
		end
		local cf = CFrame.lookAt(center * S, (center + dir) * S)
		local seg = ellipsoid(V(0.44, 0.44, 0.78), color, cf, tailRoot, i == 0 and "Tail" or nil)
		if i == 0 then
			tailRoot = seg
		end
		pos = pos + dir * 0.55
	end
	motor("TailJoint", body, tailRoot, at(tailBase.X, tailBase.Y, tailBase.Z))

	-- Collar
	if look.collar then
		ellipsoid(V(1.55 * bs, 0.26, 1.38 * bs), look.collar, at(0, neckY - 0.05, 0), body)
		ellipsoid(V(0.26, 0.3, 0.12), Color3.fromRGB(255, 205, 60), at(0, neckY - 0.25, -0.72 * bs), body)
	end

	-- Accesorios desbloqueables
	local acc = opts.accessories or {}
	local function has(name)
		for _, a in ipairs(acc) do
			if a == name then
				return true
			end
		end
		return false
	end
	if has("Gorra") then
		ellipsoid(V(2.0 * hs, 1.0 * hs, 1.95 * hs), Color3.fromRGB(220, 40, 50), H(0, 0.55, 0.05), head)
		block(V(1.5 * hs, 0.12 * hs, 1.0 * hs), Color3.fromRGB(240, 240, 240), H(0, 0.55, -0.95), head)
	end
	if has("Gafas") then
		for _, side in ipairs({ -1, 1 }) do
			ellipsoid(V(0.66 * hs, 0.5 * hs, 0.1 * hs), Color3.fromRGB(15, 15, 20), H(side * 0.42, 0.13, -0.92), head)
		end
		block(V(0.4 * hs, 0.07 * hs, 0.07 * hs), Color3.fromRGB(15, 15, 20), H(0, 0.18, -0.95), head)
	end
	if has("Sombrero") then
		local brim = block(V(0.15 * hs, 3.4 * hs, 3.4 * hs), Color3.fromRGB(230, 200, 120), H(0, 0.75, 0) * CFrame.Angles(0, 0, math.rad(90)), head)
		brim.Shape = Enum.PartType.Cylinder
		local crown = block(V(0.9 * hs, 1.6 * hs, 1.6 * hs), Color3.fromRGB(230, 200, 120), H(0, 1.15, 0) * CFrame.Angles(0, 0, math.rad(90)), head)
		crown.Shape = Enum.PartType.Cylinder
		local band = block(V(0.25 * hs, 1.65 * hs, 1.65 * hs), Color3.fromRGB(220, 60, 60), H(0, 0.9, 0) * CFrame.Angles(0, 0, math.rad(90)), head)
		band.Shape = Enum.PartType.Cylinder
	end
	if has("Corona") then
		local c = block(V(0.6 * hs, 1.3 * hs, 1.3 * hs), Color3.fromRGB(255, 200, 40), H(0, 1.0, 0) * CFrame.Angles(0, 0, math.rad(90)), head, nil, Enum.Material.Metal)
		c.Shape = Enum.PartType.Cylinder
		for k = 0, 4 do
			local a = k / 5 * math.pi * 2
			ellipsoid(V(0.22, 0.22, 0.22), Color3.fromRGB(240, 40, 80), H(math.sin(a) * 0.65, 1.38, math.cos(a) * 0.65), head)
		end
	end
	if has("Pajarita") then
		ellipsoid(V(0.55, 0.42, 0.16), Color3.fromRGB(200, 30, 60), at(-0.28, neckY - 0.25, -0.62 * bs), body)
		ellipsoid(V(0.55, 0.42, 0.16), Color3.fromRGB(200, 30, 60), at(0.28, neckY - 0.25, -0.62 * bs), body)
		ellipsoid(V(0.22, 0.22, 0.2), Color3.fromRGB(150, 20, 40), at(0, neckY - 0.25, -0.66 * bs), body)
	end

	-- Brillos (gatos legendarios o peluqueria) y luz propia
	if look.sparkle and not opts.noEffects then
		local sp = Instance.new("Sparkles")
		sp.SparkleColor = look.sparkle
		sp.Parent = body
	end
	if look.glow and not opts.noEffects then
		local gl = Instance.new("PointLight")
		gl.Color = look.glow
		gl.Range = 10 * S
		gl.Brightness = 1.2
		gl.Parent = body
	end

	if opts.character then
		local hum = Instance.new("Humanoid")
		hum.RigType = Enum.HumanoidRigType.R15
		hum.HipHeight = (hrpY - 1) * S
		hum.RequiresNeck = false
		hum.BreakJointsOnDeath = false
		hum.UseJumpPower = true
		-- Sin escalado automatico R15: el gato es un modelo propio y el escalado
		-- cambiaria HipHeight y lo dejaria flotando o arrastrandose.
		hum.AutomaticScalingEnabled = false
		hum.Parent = model
		-- Solo el HumanoidRootPart toca cosas: las piezas decorativas no activan
		-- asientos ni otros Touched (si no, el gato se puede quedar sentado solo).
		for _, d in ipairs(model:GetDescendants()) do
			if d:IsA("BasePart") and d ~= hrp then
				d.CanCollide = false
				d.CanTouch = false
				d.Massless = true
			end
		end
	end

	model:SetAttribute("HrpHeight", hrpY * S)
	model:SetAttribute("CatScale", S)
	return model
end

-- Aspecto con tinte de la peluqueria (dye: Color3 o nil) y brillos
function CatBuilder.styled(look, dye, sparkle)
	local l = table.clone(look)
	if dye then
		local black = Color3.new(0, 0, 0)
		l.fur = dye
		l.tail = dye
		l.ears = dye:Lerp(black, 0.08)
		l.belly = (look.belly or dye):Lerp(dye, 0.35)
		l.paws = (look.paws or dye):Lerp(dye, 0.3)
		if look.stripes then
			l.stripes = dye:Lerp(black, 0.45)
		end
	end
	if sparkle then
		l.sparkle = l.sparkle or Color3.fromRGB(255, 250, 200)
	end
	return l
end

-- Coloca un gato con las patas sobre groundCF
function CatBuilder.place(model, groundCF)
	model:PivotTo(groundCF * CFrame.new(0, model:GetAttribute("HrpHeight") or 2.7, 0))
end

-- Ancla todas las piezas (estatuas, decorados)
function CatBuilder.anchorAll(model)
	for _, d in ipairs(model:GetDescendants()) do
		if d:IsA("BasePart") then
			d.Anchored = true
		end
	end
end

return CatBuilder
