-- THE CURRO CATS - Animales de la ciudad (perros, palomas, patos, gaviotas, zoo)
-- ModuleScript en ReplicatedStorage. Modelos anclados; el cliente los anima.

local AnimalBuilder = {}
local C = Color3.fromRGB

local function newPart(model, size, cf, color, sphere, material)
	local p = Instance.new("Part")
	p.TopSurface = Enum.SurfaceType.Smooth
	p.BottomSurface = Enum.SurfaceType.Smooth
	p.Material = material or Enum.Material.SmoothPlastic
	p.Anchored = true
	p.CanCollide = false
	p.CanQuery = false
	p.CanTouch = false
	p.Size = size
	p.CFrame = cf
	p.Color = color
	if sphere then
		local m = Instance.new("SpecialMesh")
		m.MeshType = Enum.MeshType.Sphere
		m.Parent = p
	end
	p.Parent = model
	return p
end

AnimalBuilder.Species = {
	Perro = { body = C(170, 120, 70), belly = C(230, 210, 180), len = 2.6, h = 1.3, leg = 1.1, neck = 0.4, head = 1.1, ears = "floppy", tail = 1.0 },
	Elefante = { body = C(130, 130, 140), belly = C(150, 150, 160), len = 8, h = 5, leg = 4, neck = 0.3, head = 3.6, ears = "big", trunk = true, tail = 1.5 },
	Jirafa = { body = C(235, 190, 90), belly = C(245, 220, 150), len = 5, h = 3, leg = 6, neck = 7, head = 1.6, ears = "small", spots = C(150, 90, 40), tail = 1.5 },
	Leon = { body = C(220, 170, 90), belly = C(240, 210, 150), len = 5, h = 2.6, leg = 2.4, neck = 0.4, head = 2.2, ears = "small", mane = C(150, 90, 40), tail = 2.5 },
	Cebra = { body = C(240, 240, 240), belly = C(240, 240, 240), len = 4.5, h = 2.4, leg = 3, neck = 1.6, head = 1.4, ears = "small", stripes = C(20, 20, 20), tail = 1.5 },
	-- Mascotas (cabeza grande, estilo cartoon)
	Perrito = { body = C(235, 190, 130), belly = C(255, 240, 215), len = 2.2, h = 1.3, leg = 0.8, neck = 0.3, head = 1.4, ears = "floppy", tail = 0.9 },
	Conejo = { body = C(250, 250, 250), belly = C(255, 220, 230), len = 1.8, h = 1.3, leg = 0.6, neck = 0.2, head = 1.3, ears = "long", tail = 0.4, puff = true },
	Panda = { body = C(250, 250, 250), belly = C(250, 250, 250), len = 2.4, h = 1.6, leg = 0.8, neck = 0.2, head = 1.5, ears = "round", tail = 0.3, patches = C(25, 25, 30) },
	Zorro = { body = C(240, 120, 40), belly = C(255, 245, 230), len = 2.4, h = 1.2, leg = 0.9, neck = 0.3, head = 1.3, ears = "small", tail = 1.8, puff = true },
	Unicornio = { body = C(255, 245, 255), belly = C(255, 225, 245), len = 3, h = 1.6, leg = 1.6, neck = 1, head = 1.4, ears = "small", tail = 1.4, horn = C(255, 210, 90), mane = C(200, 140, 255) },
	Dragon = { body = C(110, 200, 120), belly = C(250, 230, 140), len = 3, h = 1.6, leg = 1, neck = 0.8, head = 1.5, ears = "small", tail = 2.2, horn = C(255, 250, 220), wings = C(80, 160, 230) },
}

-- Cuadrupedo generico. cf = suelo, mirando a -Z
function AnimalBuilder.quadruped(kind, cf, scale)
	local s = AnimalBuilder.Species[kind]
	scale = scale or 1
	local m = Instance.new("Model")
	m.Name = kind
	local function at(x, y, z)
		return cf * CFrame.new(x * scale, y * scale, z * scale)
	end
	local function V(x, y, z)
		return Vector3.new(x, y, z) * scale
	end
	local bodyY = s.leg + s.h / 2 - 0.2
	local root = newPart(m, V(s.h * 0.9, s.h, s.len), at(0, bodyY, 0), s.body, true)
	root.Name = "Root"
	m.PrimaryPart = root
	newPart(m, V(s.h * 0.7, s.h * 0.5, s.len * 0.8), at(0, bodyY - s.h * 0.25, 0), s.belly, true)
	for _, x in ipairs({ -1, 1 }) do
		for _, z in ipairs({ -1, 1 }) do
			local leg = newPart(m, V(s.h * 0.28, s.leg + 0.3, s.h * 0.28), at(x * s.h * 0.28, (s.leg + 0.3) / 2, z * s.len * 0.32), s.body)
			leg.Name = "Leg"
		end
	end
	if s.spots or s.stripes then
		for i = 1, 6 do
			local z = -s.len * 0.35 + (i - 1) * s.len * 0.14
			newPart(m, V(s.h * 0.92, s.h * 0.35, s.len * 0.07), at(0, bodyY + 0.1, z), s.spots or s.stripes, true)
		end
	end
	-- Cuello y cabeza
	local neckTop = Vector3.new(0, bodyY + s.h * 0.3 + s.neck, -s.len / 2)
	if s.neck > 0.6 then
		newPart(m, V(s.h * 0.3, s.neck + 0.5, s.h * 0.3), at(0, bodyY + s.h * 0.3 + s.neck / 2, -s.len / 2 + 0.3) * CFrame.Angles(-0.25, 0, 0), s.body)
	end
	local head = newPart(m, V(s.head, s.head * 0.9, s.head * 1.2), at(0, neckTop.Y + s.head * 0.2, neckTop.Z - s.head * 0.3), s.body, true)
	head.Name = "Head"
	for _, x in ipairs({ -1, 1 }) do
		newPart(m, V(0.18, 0.22, 0.1), at(x * s.head * 0.25, neckTop.Y + s.head * 0.35, neckTop.Z - s.head * 0.85), C(15, 15, 15), true)
		if s.ears == "big" then
			newPart(m, V(0.3, s.head * 1.1, s.head * 0.9), at(x * s.head * 0.6, neckTop.Y + s.head * 0.2, neckTop.Z - s.head * 0.1), s.belly, true)
		elseif s.ears == "long" then
			newPart(m, V(0.3, s.head * 1.2, 0.45), at(x * s.head * 0.25, neckTop.Y + s.head * 1.05, neckTop.Z - s.head * 0.2), s.body, true)
			newPart(m, V(0.32, s.head * 0.9, 0.3), at(x * s.head * 0.25, neckTop.Y + s.head * 1.05, neckTop.Z - s.head * 0.32), C(255, 190, 210), true)
		elseif s.ears == "round" then
			newPart(m, V(0.45, 0.45, 0.3), at(x * s.head * 0.38, neckTop.Y + s.head * 0.62, neckTop.Z - s.head * 0.2), s.patches or s.body, true)
		elseif s.ears == "floppy" then
			newPart(m, V(0.2, s.head * 0.7, s.head * 0.4), at(x * s.head * 0.5, neckTop.Y + s.head * 0.05, neckTop.Z - s.head * 0.2), C(110, 70, 40), true)
		else
			newPart(m, V(0.25, s.head * 0.35, s.head * 0.3), at(x * s.head * 0.35, neckTop.Y + s.head * 0.65, neckTop.Z - s.head * 0.2), s.body, true)
		end
	end
	newPart(m, V(s.head * 0.35, s.head * 0.25, s.head * 0.2), at(0, neckTop.Y + s.head * 0.05, neckTop.Z - s.head * 0.9), C(30, 25, 25), true)
	if s.trunk then
		newPart(m, V(0.7, s.head * 1.3, 0.7), at(0, neckTop.Y - s.head * 0.4, neckTop.Z - s.head * 0.95) * CFrame.Angles(0.2, 0, 0), s.body)
	end
	if s.mane then
		newPart(m, V(s.head * 1.6, s.head * 1.6, s.head * 0.8), at(0, neckTop.Y + s.head * 0.2, neckTop.Z + s.head * 0.1), s.mane, true)
	end
	if s.patches then
		for _, x in ipairs({ -1, 1 }) do
			newPart(m, V(0.4, 0.36, 0.08), at(x * s.head * 0.25, neckTop.Y + s.head * 0.33, neckTop.Z - s.head * 0.84), s.patches, true)
		end
		for _, x in ipairs({ -1, 1 }) do
			for _, z in ipairs({ -1, 1 }) do
				newPart(m, V(s.h * 0.3, s.leg * 0.7, s.h * 0.3), at(x * s.h * 0.28, s.leg * 0.35, z * s.len * 0.32), s.patches)
			end
		end
	end
	if s.horn then
		local hornPart = newPart(m, V(0.28, s.head * 0.7, 0.28), at(0, neckTop.Y + s.head * 0.8, neckTop.Z - s.head * 0.55) * CFrame.Angles(-0.4, 0, 0), s.horn)
		hornPart.Material = Enum.Material.Neon
	end
	if s.wings then
		for _, x in ipairs({ -1, 1 }) do
			local wing = newPart(m, V(s.len * 0.6, 0.15, s.len * 0.4), at(x * (s.h * 0.5 + s.len * 0.25), bodyY + s.h * 0.45, 0) * CFrame.Angles(0, 0, x * 0.35), s.wings)
			wing.Name = "Wing"
			wing.Transparency = 0.15
		end
	end
	local tail
	if s.puff then
		tail = newPart(m, V(s.tail * 0.9 + 0.3, s.tail * 0.6 + 0.3, s.tail * 0.9 + 0.3), at(0, bodyY + s.h * 0.15, s.len / 2 + s.tail * 0.3), s.belly, true)
	else
		tail = newPart(m, V(0.25, 0.25, s.tail), at(0, bodyY + s.h * 0.2, s.len / 2 + s.tail * 0.4) * CFrame.Angles(0.6, 0, 0), s.body)
	end
	tail.Name = "TailA"
	return m
end

-- Pajaro (paloma, pato, gaviota)
function AnimalBuilder.bird(kind, cf)
	local colors = {
		Paloma = { C(140, 140, 155), C(90, 110, 130), C(230, 150, 60) },
		Pato = { C(240, 240, 235), C(40, 120, 60), C(250, 170, 40) },
		Gaviota = { C(245, 245, 245), C(150, 150, 160), C(250, 200, 50) },
	}
	local c = colors[kind] or colors.Paloma
	local m = Instance.new("Model")
	m.Name = kind
	local root = newPart(m, Vector3.new(0.9, 0.8, 1.4), cf * CFrame.new(0, 0.6, 0), c[1], true)
	root.Name = "Root"
	m.PrimaryPart = root
	newPart(m, Vector3.new(0.6, 0.6, 0.6), cf * CFrame.new(0, 1.1, -0.6), c[2], true)
	newPart(m, Vector3.new(0.2, 0.15, 0.4), cf * CFrame.new(0, 1.05, -1.0), c[3])
	local wl = newPart(m, Vector3.new(1.2, 0.12, 0.8), cf * CFrame.new(-0.6, 0.75, 0.1), c[2])
	wl.Name = "WingL"
	local wr = newPart(m, Vector3.new(1.2, 0.12, 0.8), cf * CFrame.new(0.6, 0.75, 0.1), c[2])
	wr.Name = "WingR"
	newPart(m, Vector3.new(0.1, 0.4, 0.1), cf * CFrame.new(-0.2, 0.2, 0), c[3])
	newPart(m, Vector3.new(0.1, 0.4, 0.1), cf * CFrame.new(0.2, 0.2, 0), c[3])
	return m
end

return AnimalBuilder
