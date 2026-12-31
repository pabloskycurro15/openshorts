--!strict
-- Motos de los jugadores en la ciudad: creación, montar, bajar, recuperar y reinicio de posición.
-- La física la simula el cliente propietario; aquí se decide quién monta qué y dónde aparece.
local HttpService = game:GetService("HttpService")
local PhysicsService = game:GetService("PhysicsService")
local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local ServerScriptService = game:GetService("ServerScriptService")
local Modules = ReplicatedStorage:WaitForChild("Modules")
local BikeDynamics = require(Modules.Bike.BikeDynamics)
local BikeFactory = require(Modules.Bike.BikeFactory)
local PizzaBox = require(Modules.Character.PizzaBox)
local CityLayout = require(Modules.World.CityLayout)
local Config = require(Modules.Game.Config)
local Economy = require(Modules.Game.Economy)
local Net = require(Modules.Game.Net)
local RoadNetwork = require(Modules.World.RoadNetwork)
local DataManager = require(ServerScriptService.DataManager)
local SecurityManager = require(ServerScriptService.SecurityManager)

local BikeManager = {}

type Record = { model: Model, chassis: BasePart, seat: Seat, mounted: boolean, recoverAt: number, connection: RBXScriptConnection? }
local bikes: { [Player]: Record } = {}
local folder: Folder

local function characterOf(player: Player): (Humanoid?, BasePart?)
	local character = player.Character
	if not character then
		return nil, nil
	end
	return character:FindFirstChildOfClass("Humanoid"), character:FindFirstChild("HumanoidRootPart") :: BasePart?
end

local function upright(cf: CFrame): CFrame
	local look = cf.LookVector
	local flat = Vector3.new(look.X, 0, look.Z)
	return CFrame.lookAlong(cf.Position, if flat.Magnitude > 0.05 then flat.Unit else Vector3.zAxis)
end

-- Convierte un punto a ras de suelo en la posición del centro del chasis
local function onGround(cf: CFrame): CFrame
	return upright(cf) + Vector3.new(0, BikeDynamics.RIDE_HEIGHT, 0)
end

local function setPizzaBox(player: Player, visible: boolean)
	if player.Character then
		PizzaBox.show(player.Character, visible)
	end
end

function BikeManager.record(player: Player): Record?
	return bikes[player]
end

function BikeManager.isMounted(player: Player): boolean
	local r = bikes[player]
	return r ~= nil and r.mounted
end

function BikeManager.despawn(player: Player)
	local r = bikes[player]
	if r then
		bikes[player] = nil
		if r.connection then
			r.connection:Disconnect()
		end
		local humanoid = characterOf(player)
		if r.mounted and humanoid then
			humanoid.Sit = false
		end
		player:SetAttribute("Mounted", false)
		r.model:Destroy()
	end
end

-- `ground`: posición a ras de suelo con el morro hacia -Z
-- `demo`: moto de prueba del garaje, con el equipamiento de serie si no es suya
function BikeManager.spawn(player: Player, ground: CFrame, demo: string?): Model?
	local profile = DataManager.get(player)
	if not profile then
		return nil
	end
	BikeManager.despawn(player)
	local bikeId: string = demo or profile.selectedBike
	local loadout = Economy.loadout(profile, bikeId)
	local model = BikeFactory.build(bikeId, loadout)
	local chassis = model.PrimaryPart :: BasePart
	model:SetAttribute("Owner", player.UserId)
	model:SetAttribute("OwnerName", player.DisplayName)
	model:SetAttribute("Loadout", HttpService:JSONEncode(loadout))
	model.ModelStreamingMode = Enum.ModelStreamingMode.Atomic

	local drive = Instance.new("Attachment")
	drive.Name = "Drive"
	drive.Parent = chassis
	local thrust = Instance.new("VectorForce")
	thrust.Name = "Thrust"
	thrust.RelativeTo = Enum.ActuatorRelativeTo.World
	thrust.ApplyAtCenterOfMass = true
	thrust.Force = Vector3.zero
	thrust.Attachment0 = drive
	thrust.Parent = chassis
	local gyro = Instance.new("AlignOrientation")
	gyro.Name = "Gyro"
	gyro.Mode = Enum.OrientationAlignmentMode.OneAttachment
	gyro.Attachment0 = drive
	gyro.MaxTorque = 1e9
	gyro.MaxAngularVelocity = 40
	gyro.Responsiveness = 60
	gyro.CFrame = upright(ground)
	gyro.Parent = chassis

	for _, p in model:GetDescendants() do
		if p:IsA("BasePart") then
			p.CollisionGroup = "Bikes"
		end
	end
	model:PivotTo(onGround(ground))
	model.Parent = folder
	local seat = model:FindFirstChild("RiderSeat", true) :: Seat
	local record: Record = { model = model, chassis = chassis, seat = seat, mounted = false, recoverAt = 0, connection = nil }
	bikes[player] = record
	-- Si el personaje deja el asiento por cualquier vía, la moto queda aparcada
	record.connection = seat:GetPropertyChangedSignal("Occupant"):Connect(function()
		if record.mounted and seat.Occupant == nil then
			BikeManager.dismount(player)
		end
	end)
	player:SetAttribute("Mounted", false)
	return model
end

function BikeManager.mount(player: Player): boolean
	local r = bikes[player]
	local humanoid, root = characterOf(player)
	if not r or r.mounted or not humanoid or not root or humanoid.Health <= 0 then
		return false
	end
	if (root.Position - r.chassis.Position).Magnitude > Config.MOUNT_DISTANCE then
		return false
	end
	r.mounted = true
	humanoid.JumpHeight = 0
	r.chassis.Anchored = false
	r.seat:Sit(humanoid)
	r.chassis:SetNetworkOwner(player)
	SecurityManager.allowTeleport(player, r.chassis.CFrame)
	setPizzaBox(player, false)
	player:SetAttribute("Mounted", true)
	return true
end

-- Deja la moto aparcada y al piloto de pie a su lado
function BikeManager.dismount(player: Player): boolean
	local r = bikes[player]
	if not r or not r.mounted then
		return false
	end
	r.mounted = false
	local humanoid, root = characterOf(player)
	local cf = upright(r.chassis.CFrame)
	r.chassis.AssemblyLinearVelocity = Vector3.zero
	r.chassis.AssemblyAngularVelocity = Vector3.zero
	r.chassis.Anchored = true
	-- Se apoya en el suelo: el rayo ignora la propia moto y a los personajes
	local params = RaycastParams.new()
	params.FilterType = Enum.RaycastFilterType.Exclude
	local ignore: { Instance } = { folder }
	for _, p in Players:GetPlayers() do
		if p.Character then
			table.insert(ignore, p.Character)
		end
	end
	params.FilterDescendantsInstances = ignore
	local hit = workspace:Raycast(cf.Position + Vector3.new(0, 2, 0), Vector3.new(0, -60, 0), params)
	if hit then
		cf = cf.Rotation + hit.Position + Vector3.new(0, BikeDynamics.RIDE_HEIGHT, 0)
	end
	r.model:PivotTo(cf)
	if humanoid then
		-- Se rompe la soldadura del asiento antes de mover al piloto: si no, arrastraría la moto
		local weld = r.seat:FindFirstChild("SeatWeld")
		if weld then
			weld:Destroy()
		end
		humanoid.Sit = false
		humanoid.JumpHeight = 6
		if root then
			-- A la izquierda salvo que haya un muro
			local side = if workspace:Raycast(cf.Position, -cf.RightVector * 5, params) then 3.4 else -3.4
			root.CFrame = cf * CFrame.new(side, 1, 0.4)
			root.AssemblyLinearVelocity = Vector3.zero
		end
	end
	SecurityManager.allowTeleport(player, cf)
	setPizzaBox(player, true)
	player:SetAttribute("Mounted", false)
	return true
end

-- Teletransporte autorizado (salida de partida, recuperación). `ground` a ras de suelo.
function BikeManager.place(player: Player, ground: CFrame)
	local r = bikes[player]
	if not r then
		return
	end
	local cf = onGround(ground)
	SecurityManager.allowTeleport(player, cf)
	r.chassis.AssemblyLinearVelocity = Vector3.zero
	r.chassis.AssemblyAngularVelocity = Vector3.zero
	r.model:PivotTo(cf)
	-- El cliente propietario detecta el cambio de contador y reinicia su simulación
	r.model:SetAttribute("Placed", ((r.model:GetAttribute("Placed") or 0) :: number) + 1)
	r.model:SetAttribute("PlacedAt", cf)
end

-- Carril derecho de la calle más próxima
function BikeManager.safeSpot(position: Vector3, look: Vector3): CFrame
	local net = RoadNetwork.get()
	local at = RoadNetwork.nearest(net, position, 1200, function(e)
		return e.class ~= "alley"
	end)
	if not at then
		local p = CityLayout.PIZZERIA
		return CFrame.new(p.x, 0, p.z - 46)
	end
	local e = net.edges[at.edge]
	-- Lejos de los cruces: ni bloquea ni aparece encima de un coche que gira
	local s = math.clamp(at.s, math.min(e.trimA + 12, e.length / 2), math.max(e.length - e.trimB - 12, e.length / 2))
	local p, dir = RoadNetwork.sample(e, s)
	if dir:Dot(look) < 0 then
		dir = -dir
	end
	local spot = p + RoadNetwork.right(dir) * (e.width / 2 - 3)
	return CFrame.lookAlong(spot, Vector3.new(dir.X, 0, dir.Z).Unit)
end

function BikeManager.recover(player: Player): boolean
	local humanoid, root = characterOf(player)
	if not humanoid or not root then
		return false
	end
	local now = os.clock()
	local r = bikes[player]
	if r then
		if now < r.recoverAt then
			return false
		end
		r.recoverAt = now + Config.RECOVER_COOLDOWN
	end
	if r and r.mounted then
		BikeManager.place(player, BikeManager.safeSpot(r.chassis.Position, r.chassis.CFrame.LookVector))
	else
		-- A pie: la moto viene hasta el jugador
		local spot = BikeManager.safeSpot(root.Position, root.CFrame.LookVector)
		if r then
			BikeManager.place(player, spot)
		end
		root.CFrame = spot * CFrame.new(4, 3.2, 0)
		SecurityManager.allowTeleport(player, root.CFrame)
	end
	return true
end

function BikeManager.start()
	local f = Instance.new("Folder")
	f.Name = "PlayerBikes"
	f.Parent = workspace
	folder = f
	for _, group in { "Bikes", "Riders" } do
		PhysicsService:RegisterCollisionGroup(group)
	end
	PhysicsService:CollisionGroupSetCollidable("Bikes", "Bikes", false)
	PhysicsService:CollisionGroupSetCollidable("Riders", "Riders", false)
	PhysicsService:CollisionGroupSetCollidable("Bikes", "Riders", false)

	SecurityManager.on("Mount", {}, 3, 4, function(player)
		BikeManager.mount(player)
	end)
	SecurityManager.on("Dismount", {}, 3, 4, function(player)
		BikeManager.dismount(player)
	end)
	SecurityManager.on("Recover", {}, 1, 3, function(player)
		BikeManager.recover(player)
	end)
	local hornAt: { [Player]: number } = {}
	SecurityManager.on("Horn", {}, 3, 4, function(player)
		local r = bikes[player]
		local now = os.clock()
		if r and r.mounted and now >= (hornAt[player] or 0) then
			hornAt[player] = now + Config.HORN_COOLDOWN
			Net.event("HornFx"):FireAllClients(r.model)
		end
	end)
	-- Solo para que los demás vean la rueda en el aire
	SecurityManager.on("Wheelie", { "bool" }, 5, 8, function(player, on: boolean)
		local r = bikes[player]
		if r then
			r.model:SetAttribute("Wheelie", if on and r.mounted then true else nil)
		end
	end)
	Players.PlayerRemoving:Connect(function(player)
		hornAt[player] = nil
		BikeManager.despawn(player)
	end)

	-- Vigilancia de desplazamientos
	task.spawn(function()
		while true do
			task.wait(0.5)
			for _, player in Players:GetPlayers() do
				local _, root = characterOf(player)
				if root then
					local r = bikes[player]
					local mounted = r ~= nil and r.mounted
					local cf = if r and mounted then r.chassis.CFrame else root.CFrame
					local ok, back = SecurityManager.checkMovement(player, cf)
					if not ok and back then
						if r and mounted then
							BikeManager.place(player, back - Vector3.new(0, BikeDynamics.RIDE_HEIGHT, 0))
						else
							root.CFrame = back
						end
					end
				end
			end
		end
	end)
end

return BikeManager
