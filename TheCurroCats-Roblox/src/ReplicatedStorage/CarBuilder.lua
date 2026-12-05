-- THE CURRO CATS - Constructor de coches (descapotables estilo cartoon)
-- ModuleScript en ReplicatedStorage.
-- drivable = true  -> chasis fisico + VehicleSeat + LinearVelocity/AngularVelocity
-- drivable = false -> decorado anclado (trafico del cliente)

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

-- spec: tabla de Config.Cars ; cf: posicion en el suelo ; opts: { drivable, color, name }
function CarBuilder.build(spec, cf, opts)
	opts = opts or {}
	local drivable = opts.drivable ~= false
	local color = opts.color or spec.color
	local L, W, BH = spec.length, spec.width, spec.bodyH

	local model = Instance.new("Model")
	model.Name = opts.name or spec.name

	local chassis = newPart()
	chassis.Name = "Chassis"
	chassis.Size = Vector3.new(W - 0.4, 1.4, L - 0.6)
	chassis.CFrame = cf * CFrame.new(0, 0.75, 0)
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

	local bodyY = 1.0 + BH / 2
	local body = part(Vector3.new(W, BH, L), CFrame.new(0, bodyY, 0), color)
	body.Name = "Body"
	body.Material = Enum.Material.SmoothPlastic
	-- Morro inclinado
	local nose = part(Vector3.new(W, BH * 0.5, 2.2), CFrame.new(0, bodyY + BH / 2 + BH * 0.25, -L / 2 + 1.6), color, "WedgePart")
	nose.Name = "Paint"
	body.Name = "Paint"
	-- Interior (hueco del habitaculo)
	part(Vector3.new(W - 1, 0.3, L * 0.42), CFrame.new(0, bodyY + BH / 2 + 0.05, L * 0.08), Color3.fromRGB(40, 30, 28), nil, Enum.Material.Fabric)
	-- Parabrisas
	local glass = part(Vector3.new(W - 0.6, 1.6, 1.1), CFrame.new(0, bodyY + BH / 2 + 0.8, -L * 0.14), Color3.fromRGB(150, 200, 230), "WedgePart", Enum.Material.Glass)
	glass.Transparency = 0.45
	-- Arco antivuelco
	part(Vector3.new(W - 0.6, 0.35, 0.35), CFrame.new(0, bodyY + BH / 2 + 1.5, L * 0.3), Color3.fromRGB(60, 60, 66), nil, Enum.Material.Metal)
	part(Vector3.new(0.35, 1.5, 0.35), CFrame.new(-(W / 2 - 0.5), bodyY + BH / 2 + 0.75, L * 0.3), Color3.fromRGB(60, 60, 66), nil, Enum.Material.Metal)
	part(Vector3.new(0.35, 1.5, 0.35), CFrame.new(W / 2 - 0.5, bodyY + BH / 2 + 0.75, L * 0.3), Color3.fromRGB(60, 60, 66), nil, Enum.Material.Metal)

	if spec.spoiler then
		local sp = part(Vector3.new(W, 0.25, 1.2), CFrame.new(0, bodyY + BH / 2 + 1.0, L / 2 - 0.6), color)
		sp.Name = "Paint"
		part(Vector3.new(0.3, 1.0, 0.4), CFrame.new(-W / 3, bodyY + BH / 2 + 0.5, L / 2 - 0.6), Color3.fromRGB(30, 30, 30))
		part(Vector3.new(0.3, 1.0, 0.4), CFrame.new(W / 3, bodyY + BH / 2 + 0.5, L / 2 - 0.6), Color3.fromRGB(30, 30, 30))
	end
	if spec.chrome then
		part(Vector3.new(W + 0.2, 0.4, 0.5), CFrame.new(0, 1.2, -L / 2 - 0.1), Color3.fromRGB(220, 220, 230), nil, Enum.Material.Metal)
		part(Vector3.new(W + 0.2, 0.4, 0.5), CFrame.new(0, 1.2, L / 2 + 0.1), Color3.fromRGB(220, 220, 230), nil, Enum.Material.Metal)
	end

	-- Ruedas
	local wr = 1.15
	for _, x in ipairs({ -W / 2, W / 2 }) do
		for _, z in ipairs({ -L / 2 + 2, L / 2 - 2 }) do
			local wheel = part(Vector3.new(0.9, wr * 2, wr * 2), CFrame.new(x, wr, z), Color3.fromRGB(25, 25, 25))
			wheel.Shape = Enum.PartType.Cylinder
			wheel.Name = "Wheel"
			local hub = part(Vector3.new(0.95, wr, wr), CFrame.new(x, wr, z), spec.chrome and Color3.fromRGB(230, 230, 235) or Color3.fromRGB(170, 170, 180), nil, Enum.Material.Metal)
			hub.Shape = Enum.PartType.Cylinder
		end
	end

	-- Luces
	for _, x in ipairs({ -W / 2 + 0.9, W / 2 - 0.9 }) do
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
		seat.CFrame = cf * CFrame.new(-W / 4, bodyY + BH / 2 + 0.3, L * 0.06)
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
		passenger.CFrame = cf * CFrame.new(W / 4, bodyY + BH / 2 + 0.3, L * 0.06)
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
		prompt.MaxActivationDistance = 12
		prompt.RequiresLineOfSight = false
		prompt:SetAttribute("Act", "Drive")
		prompt.Parent = seat

		local prompt2 = Instance.new("ProximityPrompt")
		prompt2.ActionText = "Subir de copiloto"
		prompt2.ObjectText = spec.name
		prompt2.KeyboardKeyCode = Enum.KeyCode.G
		prompt2.MaxActivationDistance = 12
		prompt2.RequiresLineOfSight = false
		prompt2.UIOffset = Vector2.new(0, 60)
		prompt2:SetAttribute("Act", "Passenger")
		prompt2.Parent = passenger
	end

	model:SetAttribute("CarSpec", spec.name)
	return model
end

function CarBuilder.paint(model, color)
	for _, d in ipairs(model:GetDescendants()) do
		if d:IsA("BasePart") and d.Name == "Paint" then
			d.Color = color
		end
	end
end

return CarBuilder
