--!strict
-- Anima en el cliente todos los personajes con la etiqueta "Rig". La pose se elige con el atributo
-- "Anim" del modelo (lo pone el servidor) o se deduce de su movimiento.
local CollectionService = game:GetService("CollectionService")
local RunService = game:GetService("RunService")
local Poses = require(script.Parent.Poses)

local RigAnimator = {}

type Rig = {
	model: Model,
	root: BasePart,
	humanoid: Humanoid?,
	joints: { [string]: any },
	current: { [string]: CFrame },
	phase: number,
	last: Vector3,
	speed: number,
	anim: string?,
	animAt: number,
	offset: number,
	armX: number,
	legX: number,
	bike: Model?,
	bikeParts: { [string]: BasePart }?,
	riding: boolean,
	moveAt: number, -- cuándo empezó a subir o bajar
	side: number,
	shift: Vector3,
	seen: CFrame, -- última posición sobre la moto
}

local rigs: { [Model]: Rig } = {}
RigAnimator.rigs = rigs
RigAnimator.maxDistance = 260

local function add(instance: Instance)
	if not instance:IsA("Model") or rigs[instance] then
		return
	end
	local root = instance:WaitForChild("HumanoidRootPart", 5)
	if not root or not root:IsA("BasePart") then
		return
	end
	local rig: Rig = {
		model = instance, root = root, humanoid = instance:FindFirstChildOfClass("Humanoid"), joints = {}, current = {}, phase = 0,
		last = root.Position, speed = 0, anim = nil, animAt = 0, offset = (root.Position.X * 7.3 + root.Position.Z * 3.1) % 10, armX = 0.98, legX = 0.42,
		bike = nil, bikeParts = nil, riding = false, moveAt = -10, side = 1, shift = Vector3.zero, seen = root.CFrame,
	}
	local function joint(j: Instance)
		if j:IsA("Motor6D") or j:IsA("AnimationConstraint") then
			rig.joints[j.Name] = j
			if j.Name == "RightShoulder" and j:IsA("Motor6D") then
				rig.armX = math.abs((j.C0 :: CFrame).X)
			elseif j.Name == "RightHip" and j:IsA("Motor6D") then
				rig.legX = math.abs((j.C0 :: CFrame).X)
			end
		end
	end
	for _, d in instance:GetDescendants() do
		joint(d)
	end
	instance.DescendantAdded:Connect(joint) -- con streaming las piezas pueden llegar después
	rigs[instance] = rig
end

function RigAnimator.setBike(model: Model, bike: Model?)
	local rig = rigs[model]
	if not rig or rig.bike == bike then
		return
	end
	rig.bike = bike
	rig.bikeParts = nil
	if bike then
		local parts: { [string]: BasePart } = {}
		for _, name in { "RiderSeat", "GripL", "GripR", "Core" } do
			local p = bike:FindFirstChild(name, true)
			if not p or not p:IsA("BasePart") then
				rig.bike = nil
				return
			end
			parts[name] = p
		end
		rig.bikeParts = parts
	end
end

-- Datos de conducción que publica BikeVisuals para cada moto
RigAnimator.bikeInfo = {} :: { [Model]: { lean: number, speed: number, steer: number } }

local function ridePose(rig: Rig, t: number): Poses.Pose
	local parts = rig.bikeParts :: { [string]: BasePart }
	local info = RigAnimator.bikeInfo[rig.bike :: Model] or { lean = 0, speed = 0, steer = 0 }
	local core = parts.Core.CFrame * CFrame.new(0, -1.65, -0.1) -- origen de la moto a ras de suelo
	local kind = (rig.bike :: Model):GetAttribute("Body")
	local scooter = kind == "scooter"
	local fx, fy, fz = if scooter then 0.4 else 0.92, if scooter then 1.65 else 1.5, if scooter then -0.55 elseif kind == "cruiser" then -0.6 else 0.3
	return Poses.ride(t, {
		root = rig.root.CFrame,
		seat = parts.RiderSeat.CFrame,
		gripL = parts.GripL.Position + parts.Core.CFrame.UpVector * 0.12,
		gripR = parts.GripR.Position + parts.Core.CFrame.UpVector * 0.12,
		footL = core * Vector3.new(-fx, fy, fz),
		footR = core * Vector3.new(fx, fy, fz),
		lean = info.lean,
		crouch = math.clamp((math.abs(info.speed) - 40) / 60, 0, 1) * (if scooter or kind == "cruiser" then 0.35 else 0.9),
		look = -info.steer * 0.35,
	}, rig.armX, rig.legX)
end

-- Subir y bajar de la moto: la pelvis recorre el hueco en arco y una pierna pasa por encima del asiento
local HOP = 0.5
local function hop(rig: Rig, pose: Poses.Pose, now: number)
	local k = (now - rig.moveAt) / HOP
	if k >= 1 or rig.shift == Vector3.zero then
		return
	end
	local ease = k * k * (3 - 2 * k)
	local arc = math.sin(k * math.pi)
	pose.Root = CFrame.new(rig.shift * (1 - ease) + Vector3.new(0, arc * 0.5, 0)) * CFrame.Angles(0, 0, -rig.side * arc * 0.2) * (pose.Root or CFrame.identity)
	local leg = if rig.side > 0 then "LeftHip" else "RightHip"
	pose[leg] = CFrame.Angles(0, 0, -rig.side * arc * 1.1) * (pose[leg] or CFrame.identity)
end

function RigAnimator.pose(rig: Rig, now: number, dt: number): (Poses.Pose, number)
	local t = now + rig.offset
	local model = rig.model
	-- Montado (jugadores)
	if rig.humanoid then
		local seat = rig.humanoid.SeatPart
		local bike = if seat then seat:FindFirstAncestor("Bike") else nil
		RigAnimator.setBike(model, bike :: Model?)
	end
	if rig.bike and rig.bikeParts then
		if not rig.riding then
			-- Se sube por el lado por el que llegó
			local from = rig.root.CFrame:PointToObjectSpace(rig.last)
			rig.riding, rig.moveAt = true, now
			rig.side = if from.X < 0 then -1 else 1
			rig.shift = if rig.humanoid and from.Magnitude < 16 then Vector3.new(2.3 * rig.side, -0.4, 0) else Vector3.zero
		end
		rig.seen = rig.root.CFrame
		local pose = ridePose(rig, t)
		hop(rig, pose, now)
		return pose, 30
	elseif rig.riding then
		-- Baja desde el asiento hasta donde lo ha dejado el servidor; si lo han llevado lejos, sin transición
		local from = rig.root.CFrame:PointToObjectSpace(rig.seen.Position)
		rig.riding, rig.moveAt = false, now
		rig.side = if from.X < 0 then 1 else -1
		rig.shift = if rig.humanoid and from.Magnitude < 9 then from else Vector3.zero
	end
	local anim = model:GetAttribute("Anim")
	if anim ~= rig.anim then
		rig.anim = anim :: string?
		rig.animAt = now
	end
	local position = rig.root.Position
	local moved = Vector3.new(position.X - rig.last.X, 0, position.Z - rig.last.Z).Magnitude
	rig.last = position
	local speed = if dt > 0 then moved / dt else 0
	rig.speed += (math.min(speed, 40) - rig.speed) * math.min(dt * 10, 1)
	rig.phase += math.min(moved, 3) * 0.62

	local pose: Poses.Pose
	if anim and anim ~= "" and (Poses :: any)[anim] then
		local clock = if anim == "ring" or anim == "deliver" or anim == "receive" or anim == "pickup" or anim == "bow" or anim == "thumbs" then now - rig.animAt else t
		pose = (Poses :: any)[anim](clock)
	elseif rig.humanoid and rig.humanoid.FloorMaterial == Enum.Material.Air and math.abs(rig.root.AssemblyLinearVelocity.Y) > 6 then
		pose = Poses.air(t)
	elseif rig.speed > 1 then
		pose = Poses.walk(t, rig.phase, math.clamp((rig.speed - 12) / 14, 0, 1))
	else
		pose = Poses.idle(t)
	end
	if model:GetAttribute("Carry") and (not anim or anim == "") then
		pose = Poses.carry(pose)
	end
	hop(rig, pose, now)
	return pose, 14
end

function RigAnimator.step(now: number, dt: number)
	local camera = workspace.CurrentCamera
	local eye = if camera then camera.CFrame.Position else Vector3.zero
	for model, rig in rigs do
		if rig.root.Parent == nil then
			rigs[model] = nil
		elseif (rig.root.Position - eye).Magnitude < RigAnimator.maxDistance then
			local pose, rate = RigAnimator.pose(rig, now, dt)
			local a = 1 - math.exp(-rate * dt)
			for name, j in rig.joints do
				local goal = pose[name]
				if goal then
					-- La pelvis en moto no se suaviza: iría por detrás del asiento
					local value = if name == "Root" and (rig.bike or now - rig.moveAt < HOP) then goal else (rig.current[name] or goal):Lerp(goal, a)
					rig.current[name] = value
					j.Transform = value
				end
			end
		end
	end
end

local started = false
function RigAnimator.start()
	if started then
		return
	end
	started = true
	CollectionService:GetInstanceAddedSignal("Rig"):Connect(add)
	CollectionService:GetInstanceRemovedSignal("Rig"):Connect(function(m)
		rigs[m :: Model] = nil
	end)
	for _, m in CollectionService:GetTagged("Rig") do
		task.spawn(add, m)
	end
	RunService.PreSimulation:Connect(function(dt)
		RigAnimator.step(os.clock(), dt)
	end)
end

return RigAnimator
