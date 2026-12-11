-- THE CURRO CATS - Constructor de vehiculos cartoon (coches, furgos, pickups, motos, limusinas, monster)
-- ModuleScript en ReplicatedStorage.
-- drivable = true  -> chasis fisico + VehicleSeat + LinearVelocity/AngularVelocity
-- drivable = false -> decorado anclado (trafico del cliente / escaparates)
-- opts.mods (tuneo) = { paint, stripes, rims, wheels, spoiler, neon, height, hydraulics, nitro, turbo }

local Config = require(script.Parent:WaitForChild("CurroConfig"))

local CarBuilder = {}

local function newPart(class)
	local p = Instance.new(class or "Part")
	p.TopSurface = Enum.SurfaceType.Smooth
	p.BottomSurface = Enum.SurfaceType.Smooth
	p.Material = Enum.Material.SmoothPlastic
	p.CanCollide = false
	p.CanTouch = false
	p.Massless = true
	return p
end

local function weld(a, b)
	local w = Instance.new("WeldConstraint")
	w.Part0 = a
	w.Part1 = b
	w.Parent = b
end

local NAMED = {
	Blanco = Color3.fromRGB(250, 250, 250), Negro = Color3.fromRGB(25, 25, 28), Rojo = Color3.fromRGB(230, 40, 40),
	Azul = Color3.fromRGB(50, 110, 230), Amarillo = Color3.fromRGB(255, 210, 40), Rosa = Color3.fromRGB(255, 130, 190),
}

-- Devuelve color y material de una pintura por nombre (nil si no existe)
function CarBuilder.paintInfo(id)
	for _, c in ipairs(Config.PaintColors) do
		if c.id == id then
			return c.color, (c.material == "Metal") and Enum.Material.Metal or Enum.Material.SmoothPlastic
		end
	end
	return nil
end

-- spec: tabla de Config.Cars ; cf: posicion en el suelo ; opts: { drivable, color, name, mods }
function CarBuilder.build(spec, cf, opts)
	opts = opts or {}
	local mods = opts.mods or {}
	local drivable = opts.drivable ~= false
	local style = spec.style or "car"
	local color = opts.color or spec.color
	local paintMat = Enum.Material.SmoothPlastic
	if mods.paint then
		local c, m = CarBuilder.paintInfo(mods.paint)
		if c then
			color, paintMat = c, m
		end
	end
	local L, W, BH = spec.length, spec.width, spec.bodyH

	-- Ruedas y suspension
	local wr = spec.wheelR or 1.15
	if mods.wheels == "Grandes" then
		wr = math.max(wr, 1.7)
	elseif mods.wheels == "Monster" then
		wr = math.max(wr, 2.6)
	end
	local lift = wr - 1.15
	local height = mods.height or (spec.low and "Baja" or "Normal")
	if height == "Baja" then
		lift -= 0.45
	elseif height == "Alta" then
		lift += 0.9
	end
	local wheelW = (wr > 2) and 1.6 or 0.9
	if style == "moto" then
		wheelW = 0.6
	end

	local model = Instance.new("Model")
	model.Name = opts.name or spec.name

	local chassis = newPart()
	chassis.Name = "Chassis"
	chassis.Size = Vector3.new(math.max(W - 0.4, 2), 1.4 + math.max(lift, 0), L - 0.6)
	chassis.CFrame = cf * CFrame.new(0, 0.75 + math.max(lift, 0) / 2, 0)
	chassis.Transparency = 1
	chassis.Massless = false
	chassis.CanCollide = drivable
	chassis.CanTouch = drivable
	chassis.CustomPhysicalProperties = PhysicalProperties.new(0.8, 0, 0, 100, 1)
	chassis.Anchored = not drivable
	chassis.Parent = model
	model.PrimaryPart = chassis

	local function part(size, offset, col, class, material)
		local p = newPart(class)
		p.Size = size
		p.CFrame = cf * offset
		p.Color = col
		if material then
			p.Material = material
		end
		p.Anchored = not drivable
		p.Parent = model
		if drivable then
			weld(chassis, p)
		end
		return p
	end
	local function paint(size, offset, class)
		local p = part(size, offset, color, class, paintMat)
		p.Name = "Paint"
		return p
	end

	local DARK = Color3.fromRGB(40, 30, 28)
	local GLASS = Color3.fromRGB(160, 210, 240)
	local METAL = Color3.fromRGB(60, 60, 66)
	local bodyY = 1.0 + BH / 2 + lift
	local top = bodyY + BH / 2
	local seatY = top + 0.3
	local seatZ = L * 0.06
	local seatX = W / 4

	if style == "moto" then
		-- Moto: deposito, sillin y manillar
		paint(Vector3.new(1.4, BH, L * 0.55), CFrame.new(0, bodyY + 0.3, -L * 0.05))
		paint(Vector3.new(1.3, 0.9, 1.6), CFrame.new(0, top + 0.6, -L * 0.18), "WedgePart")
		part(Vector3.new(1.3, 0.4, L * 0.4), CFrame.new(0, top + 0.5, L * 0.18), DARK, nil, Enum.Material.Fabric)
		part(Vector3.new(2.6, 0.25, 0.25), CFrame.new(0, top + 1.6, -L * 0.34), METAL, nil, Enum.Material.Metal)
		part(Vector3.new(0.25, 1.6, 0.25), CFrame.new(0, top + 0.8, -L * 0.34), METAL, nil, Enum.Material.Metal)
		local exhaust = part(Vector3.new(0.5, 0.5, 2.2), CFrame.new(0.8, bodyY - 0.2, L * 0.28), Color3.fromRGB(200, 200, 210), nil, Enum.Material.Metal)
		exhaust.Name = "Exhaust"
		seatX = 0
		seatY = top + 0.7
		seatZ = L * 0.12
	else
		local body = paint(Vector3.new(W, BH, L), CFrame.new(0, bodyY, 0))
		body:SetAttribute("Main", true)
		if spec.round then
			-- Cartoon: parachoques redondeados
			for _, z in ipairs({ -L / 2, L / 2 }) do
				local b = paint(Vector3.new(W, BH, BH), CFrame.new(0, bodyY, z) * CFrame.Angles(0, math.pi / 2, 0))
				b.Shape = Enum.PartType.Cylinder
				b.Size = Vector3.new(W, BH, BH)
				b.CFrame = cf * CFrame.new(0, bodyY, z)
			end
		end
		if style == "van" then
			-- Furgoneta: caja alta
			paint(Vector3.new(W, 3.6, L * 0.78), CFrame.new(0, top + 1.8, L * 0.1))
			local ws = part(Vector3.new(W - 0.4, 1.8, 0.2), CFrame.new(0, top + 2.2, -L * 0.29 - 0.05), GLASS, nil, Enum.Material.Glass)
			ws.Transparency = 0.35
			for _, x in ipairs({ -W / 2 - 0.05, W / 2 + 0.05 }) do
				local sw = part(Vector3.new(0.1, 1.4, L * 0.25), CFrame.new(x, top + 2.4, -L * 0.15), GLASS, nil, Enum.Material.Glass)
				sw.Transparency = 0.35
			end
			part(Vector3.new(W + 0.05, 0.6, L * 0.4), CFrame.new(0, top + 1.4, L * 0.2), Color3.fromRGB(255, 200, 60))
			seatY = top + 0.3
			seatZ = -L * 0.18
		elseif style == "pickup" then
			-- Pickup: cabina delante, caja detras
			paint(Vector3.new(W, 3.0, L * 0.34), CFrame.new(0, top + 1.5, -L * 0.1))
			local ws = part(Vector3.new(W - 0.4, 1.6, 0.2), CFrame.new(0, top + 1.8, -L * 0.27 - 0.05), GLASS, nil, Enum.Material.Glass)
			ws.Transparency = 0.35
			for _, x in ipairs({ -W / 2 + 0.2, W / 2 - 0.2 }) do
				paint(Vector3.new(0.4, 1.2, L * 0.4), CFrame.new(x, top + 0.6, L * 0.28))
			end
			paint(Vector3.new(W, 1.2, 0.4), CFrame.new(0, top + 0.6, L / 2 - 0.2))
			part(Vector3.new(W - 0.8, 0.2, L * 0.4), CFrame.new(0, top + 0.1, L * 0.28), Color3.fromRGB(90, 70, 50), nil, Enum.Material.WoodPlanks)
			seatZ = -L * 0.12
			seatY = top + 0.3
		else
			-- Coche / limusina: morro + habitaculo
			paint(Vector3.new(W, BH * 0.5, 2.2), CFrame.new(0, top + BH * 0.25, -L / 2 + 1.6), "WedgePart")
			part(Vector3.new(W - 1, 0.3, L * 0.42), CFrame.new(0, top + 0.05, L * 0.08), DARK, nil, Enum.Material.Fabric)
			local glass = part(Vector3.new(W - 0.6, 1.6, 1.1), CFrame.new(0, top + 0.8, -L * 0.14), GLASS, "WedgePart", Enum.Material.Glass)
			glass.Transparency = 0.45
			if spec.roof or style == "limo" then
				local cabinL = (style == "limo") and L * 0.62 or L * 0.42
				local cabinZ = (style == "limo") and L * 0.12 or L * 0.1
				paint(Vector3.new(W - 0.3, 0.35, cabinL), CFrame.new(0, top + 3.3, cabinZ))
				for _, x in ipairs({ -(W / 2 - 0.35), W / 2 - 0.35 }) do
					for _, z in ipairs({ cabinZ - cabinL / 2 + 0.2, cabinZ + cabinL / 2 - 0.2 }) do
						paint(Vector3.new(0.35, 3.2, 0.35), CFrame.new(x, top + 1.65, z))
					end
					local side = part(Vector3.new(0.12, 2.4, cabinL - 0.6), CFrame.new(x, top + 1.9, cabinZ), GLASS, nil, Enum.Material.Glass)
					side.Transparency = 0.55
				end
				local back = part(Vector3.new(W - 0.9, 2.4, 0.12), CFrame.new(0, top + 1.9, cabinZ + cabinL / 2 - 0.2), GLASS, nil, Enum.Material.Glass)
				back.Transparency = 0.55
			else
				-- Descapotable con arco antivuelco
				part(Vector3.new(W - 0.6, 0.35, 0.35), CFrame.new(0, top + 1.5, L * 0.3), METAL, nil, Enum.Material.Metal)
				part(Vector3.new(0.35, 1.5, 0.35), CFrame.new(-(W / 2 - 0.5), top + 0.75, L * 0.3), METAL, nil, Enum.Material.Metal)
				part(Vector3.new(0.35, 1.5, 0.35), CFrame.new(W / 2 - 0.5, top + 0.75, L * 0.3), METAL, nil, Enum.Material.Metal)
			end
		end

		-- Rayas de carreras
		local stripeColor = spec.stripes
		if mods.stripes then
			stripeColor = (mods.stripes ~= "Ninguna") and NAMED[mods.stripes] or nil
		end
		if stripeColor then
			for _, x in ipairs({ -0.55, 0.55 }) do
				local st = part(Vector3.new(0.6, 0.06, L + 0.02), CFrame.new(x, top + 0.03, 0), stripeColor)
				st.Name = "Stripe"
			end
		end

		-- Aleron
		local spoiler = mods.spoiler or (spec.spoiler and "GT" or "Ninguno")
		if spoiler ~= "Ninguno" and style ~= "van" and style ~= "pickup" then
			local h = (spoiler == "Pequeno") and 0.5 or (spoiler == "Gigante" and 2.2 or 1.0)
			local wide = (spoiler == "Gigante") and W + 1 or W
			paint(Vector3.new(wide, 0.25, 1.3), CFrame.new(0, top + h, L / 2 - 0.6))
			for _, x in ipairs({ -W / 3, W / 3 }) do
				part(Vector3.new(0.3, h, 0.4), CFrame.new(x, top + h / 2, L / 2 - 0.6), Color3.fromRGB(30, 30, 30))
			end
		end
		if spec.chrome then
			part(Vector3.new(W + 0.2, 0.4, 0.5), CFrame.new(0, 1.2 + lift, -L / 2 - 0.1), Color3.fromRGB(220, 220, 230), nil, Enum.Material.Metal)
			part(Vector3.new(W + 0.2, 0.4, 0.5), CFrame.new(0, 1.2 + lift, L / 2 + 0.1), Color3.fromRGB(220, 220, 230), nil, Enum.Material.Metal)
		end
		-- Cartel de taxi y sirenas (ficticias)
		local roofTop = (spec.roof or style == "limo") and top + 3.5 or (style == "van" and top + 3.6 or top + 0.2)
		if spec.roofSign then
			local sign = part(Vector3.new(2.6, 0.8, 1), CFrame.new(0, roofTop + 0.4, 0), Color3.fromRGB(255, 240, 120), nil, Enum.Material.Neon)
			for _, face in ipairs({ Enum.NormalId.Front, Enum.NormalId.Back }) do
				local g = Instance.new("SurfaceGui")
				g.Face = face
				g.PixelsPerStud = 40
				g.Parent = sign
				local t = Instance.new("TextLabel")
				t.Size = UDim2.fromScale(1, 1)
				t.BackgroundTransparency = 1
				t.Text = spec.roofSign
				t.Font = Enum.Font.FredokaOne
				t.TextScaled = true
				t.TextColor3 = Color3.fromRGB(30, 30, 30)
				t.Parent = g
			end
		end
		if spec.lightbar then
			local r = part(Vector3.new(1.4, 0.5, 0.8), CFrame.new(-0.75, roofTop + 0.25, 0), Color3.fromRGB(255, 40, 40), nil, Enum.Material.Neon)
			r.Name = "SirenRed"
			local b = part(Vector3.new(1.4, 0.5, 0.8), CFrame.new(0.75, roofTop + 0.25, 0), Color3.fromRGB(40, 90, 255), nil, Enum.Material.Neon)
			b.Name = "SirenBlue"
		end
	end

	-- Ruedas y llantas
	local rimColor, rimMat = (spec.chrome and Color3.fromRGB(230, 230, 235) or Color3.fromRGB(170, 170, 180)), Enum.Material.Metal
	if mods.rims == "Cromo" then
		rimColor = Color3.fromRGB(235, 235, 240)
	elseif mods.rims == "Oro" then
		rimColor = Color3.fromRGB(240, 190, 60)
	elseif mods.rims == "Negras" then
		rimColor, rimMat = Color3.fromRGB(30, 30, 34), Enum.Material.SmoothPlastic
	elseif mods.rims == "Neon" then
		rimColor, rimMat = Color3.fromRGB(255, 80, 200), Enum.Material.Neon
	end
	local xs = (style == "moto") and { 0 } or { -W / 2, W / 2 }
	local zs = (style == "moto") and { -L / 2 + 1.2, L / 2 - 1.2 } or { -L / 2 + 2, L / 2 - 2 }
	if style == "limo" then
		zs = { -L / 2 + 2.4, L / 2 - 2.4 }
	end
	for _, x in ipairs(xs) do
		for _, z in ipairs(zs) do
			local wheel = part(Vector3.new(wheelW, wr * 2, wr * 2), CFrame.new(x, wr, z), Color3.fromRGB(25, 25, 25))
			wheel.Shape = Enum.PartType.Cylinder
			wheel.Name = "Wheel"
			local hub = part(Vector3.new(wheelW + 0.05, wr, wr), CFrame.new(x, wr, z), rimColor, nil, rimMat)
			hub.Shape = Enum.PartType.Cylinder
			hub.Name = "Rim"
			if lift > 0.6 and style ~= "moto" then
				-- Amortiguadores visibles en coches elevados
				part(Vector3.new(0.4, lift + 0.6, 0.4), CFrame.new(x * 0.8, wr + (lift + 0.6) / 2, z), Color3.fromRGB(240, 200, 40), nil, Enum.Material.Metal)
			end
		end
	end

	-- Neones bajos
	local neonColor = mods.neon and Config.NeonColors[mods.neon]
	if neonColor then
		local glow = part(Vector3.new(math.max(W - 1, 0.8), 0.2, L - 2), CFrame.new(0, 1.0 + lift - 0.15, 0), neonColor, nil, Enum.Material.Neon)
		glow.Name = "Underglow"
		local light = Instance.new("PointLight")
		light.Color = neonColor
		light.Range = 14
		light.Brightness = 2.5
		light.Parent = glow
	end

	-- Luces
	local lightXs = (style == "moto") and { 0 } or { -W / 2 + 0.9, W / 2 - 0.9 }
	for _, x in ipairs(lightXs) do
		local hl = part(Vector3.new(1.0, 0.45, 0.2), CFrame.new(x, bodyY + 0.1, -L / 2 - 0.05), Color3.fromRGB(255, 250, 220), nil, Enum.Material.Neon)
		hl.Name = "Headlight"
		local spot = Instance.new("SpotLight")
		spot.Face = Enum.NormalId.Front
		spot.Range = 45
		spot.Angle = 70
		spot.Brightness = 3
		spot.Enabled = false
		spot.Parent = hl
		part(Vector3.new(1.0, 0.4, 0.2), CFrame.new(x, bodyY + 0.1, L / 2 + 0.05), Color3.fromRGB(230, 20, 20), nil, Enum.Material.Neon)
	end

	if drivable then
		local seat = Instance.new("VehicleSeat")
		seat.Name = "DriverSeat"
		seat.Size = Vector3.new(2, 0.6, 2)
		seat.CFrame = cf * CFrame.new(-seatX, seatY, seatZ)
		seat.Transparency = 1
		seat.CanCollide = false
		seat.Massless = true
		seat.MaxSpeed = 0
		seat.Torque = 0
		seat.Parent = model
		weld(chassis, seat)

		local passenger = Instance.new("Seat")
		passenger.Name = "PassengerSeat"
		passenger.Size = Vector3.new(2, 0.6, 2)
		if style == "moto" then
			passenger.CFrame = cf * CFrame.new(0, seatY + 0.2, seatZ + 1.8)
		else
			passenger.CFrame = cf * CFrame.new(seatX, seatY, seatZ)
		end
		passenger.Transparency = 1
		passenger.CanCollide = false
		passenger.Massless = true
		passenger.Parent = model
		weld(chassis, passenger)

		local att = Instance.new("Attachment")
		att.Name = "DriveAttachment"
		att.Parent = chassis

		local lv = Instance.new("LinearVelocity")
		lv.Name = "Drive"
		lv.Attachment0 = att
		lv.RelativeTo = Enum.ActuatorRelativeTo.World
		lv.VelocityConstraintMode = Enum.VelocityConstraintMode.Plane
		lv.PrimaryTangentAxis = Vector3.new(1, 0, 0)
		lv.SecondaryTangentAxis = Vector3.new(0, 0, 1)
		lv.PlaneVelocity = Vector2.new(0, 0)
		lv.MaxForce = 250000
		lv.Parent = chassis

		local av = Instance.new("AngularVelocity")
		av.Name = "Turn"
		av.Attachment0 = att
		av.RelativeTo = Enum.ActuatorRelativeTo.World
		av.AngularVelocity = Vector3.new(0, 0, 0)
		av.MaxTorque = 4000000
		av.Parent = chassis

		local prompt = Instance.new("ProximityPrompt")
		prompt.ActionText = "Conducir"
		prompt.ObjectText = spec.name
		prompt.KeyboardKeyCode = Enum.KeyCode.F
		prompt.MaxActivationDistance = 12 + lift * 2
		prompt.RequiresLineOfSight = false
		prompt:SetAttribute("Act", "Drive")
		prompt.Parent = seat

		local prompt2 = Instance.new("ProximityPrompt")
		prompt2.ActionText = "Subir de copiloto"
		prompt2.ObjectText = spec.name
		prompt2.KeyboardKeyCode = Enum.KeyCode.G
		prompt2.MaxActivationDistance = 12 + lift * 2
		prompt2.RequiresLineOfSight = false
		prompt2.UIOffset = Vector2.new(0, 60)
		prompt2:SetAttribute("Act", "Passenger")
		prompt2.Parent = passenger
	end

	model:SetAttribute("CarSpec", spec.name)
	model:SetAttribute("Hydraulics", spec.hydraulics == true or mods.hydraulics == "Si")
	model:SetAttribute("Nitro", mods.nitro == "Si")
	model:SetAttribute("Turbo", mods.turbo == "Si")
	if spec.lightbar then
		model:SetAttribute("Siren", true)
	end
	return model
end

function CarBuilder.paint(model, color, material)
	for _, d in ipairs(model:GetDescendants()) do
		if d:IsA("BasePart") and d.Name == "Paint" then
			d.Color = color
			if material then
				d.Material = material
			end
		end
	end
end

return CarBuilder
