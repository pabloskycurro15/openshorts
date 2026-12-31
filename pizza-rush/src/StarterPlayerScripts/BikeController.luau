--!strict
-- Conducción de la moto propia. Este cliente es el propietario físico del chasis: cada paso de
-- simulación mide el suelo, pregunta a BikeDynamics y aplica fuerza y orientación.
local CollectionService = game:GetService("CollectionService")
local HttpService = game:GetService("HttpService")
local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local RunService = game:GetService("RunService")
local Modules = ReplicatedStorage:WaitForChild("Modules")
local BikeCatalog = require(Modules.Bike.BikeCatalog)
local BikeDynamics = require(Modules.Bike.BikeDynamics)
local Config = require(Modules.Game.Config)
local Net = require(Modules.Game.Net)
local Signal = require(Modules.Util.Signal)
local State = require(Modules.Game.State)
local ClientState = require(script.Parent.ClientState)
local InputController = require(script.Parent.InputController)

local BikeController = {}
local player = Players.LocalPlayer

export type Ride = {
	model: Model,
	chassis: BasePart,
	thrust: VectorForce,
	gyro: AlignOrientation,
	state: BikeDynamics.State,
	stats: BikeCatalog.Stats,
	rain: number,
	placed: number,
}

BikeController.ride = nil :: Ride?
local launched, wheeling = false, false
BikeController.launched = Signal.new() -- lleva un cuarto de segundo en el aire
BikeController.jumped = Signal.new() -- salto desde el suelo
BikeController.tricked = Signal.new() -- ("spin" | "flip")
BikeController.wheelied = Signal.new() -- (segundos)
BikeController.splashed = Signal.new()
BikeController.landed = Signal.new() -- ({airTime, impact, flips, spins})
BikeController.turbo = Signal.new()
BikeController.jolt = Signal.new() -- bache
BikeController.changed = Signal.new() -- montado / a pie

local params = RaycastParams.new()
params.FilterType = Enum.RaycastFilterType.Exclude
params.IgnoreWater = true
params.RespectCanCollide = true
local filterAt = -1

local GRIP: { [Enum.Material]: number } = {
	[Enum.Material.Grass] = 0.82, [Enum.Material.LeafyGrass] = 0.8, [Enum.Material.Ground] = 0.86, [Enum.Material.Mud] = 0.6,
	[Enum.Material.Sand] = 0.64, [Enum.Material.Snow] = 0.55, [Enum.Material.Ice] = 0.35, [Enum.Material.Rock] = 0.9,
	[Enum.Material.Rubber] = 1,
}

-- Agarre por el tiempo; los neumáticos de lluvia recuperan parte
function BikeController.weatherGrip(weather: string?, rainMult: number): number
	if weather == "rain" then
		return math.min(0.76 * rainMult, 1)
	elseif weather == "storm" then
		return math.min(0.66 * rainMult, 1)
	end
	return 1
end

local function refreshFilter(now: number)
	if now - filterAt < 1 then
		return
	end
	filterAt = now
	local list: { Instance } = {}
	for _, name in { "PlayerBikes", "ClientTraffic", "ClientEffects", "Npcs" } do
		local f = workspace:FindFirstChild(name)
		if f then
			table.insert(list, f)
		end
	end
	for _, p in Players:GetPlayers() do
		if p.Character then
			table.insert(list, p.Character)
		end
	end
	params.FilterDescendantsInstances = list
end

-- Charcos y baches cercanos, refrescados varias veces por segundo
local spots: { { pos: Vector3, r: number, hole: boolean } } = {}
local spotsAt = -1
local lastHole: any = nil
local function refreshSpots(position: Vector3, now: number)
	if now - spotsAt < 0.25 then
		return
	end
	spotsAt = now
	table.clear(spots)
	for _, tag in { "Pothole", "Puddle" } do
		for _, p in CollectionService:GetTagged(tag) do
			if p:IsA("BasePart") and (p.Position - position).Magnitude < 60 then
				table.insert(spots, { pos = p.Position, r = (p:GetAttribute("Radius") or 2) :: number, hole = tag == "Pothole" })
			end
		end
	end
end

local function cast(origin: Vector3, direction: Vector3): BikeDynamics.Contact?
	local hit = workspace:Raycast(origin, direction, params)
	if not hit then
		return nil
	end
	return {
		dist = hit.Distance - BikeDynamics.RAY_UP,
		normal = hit.Normal,
		grip = GRIP[hit.Material] or 1,
		boost = hit.Instance:GetAttribute("Boost") :: number?,
	}
end

function BikeController.contacts(cf: CFrame, grounded: boolean): (BikeDynamics.Contact?, BikeDynamics.Contact?)
	local A, U, L = BikeDynamics.AXLE, BikeDynamics.RAY_UP, BikeDynamics.RAY_LENGTH
	if grounded then
		local down = -cf.UpVector * L
		return cast(cf * Vector3.new(0, U, -A), down), cast(cf * Vector3.new(0, U, A), down)
	end
	-- En el aire se mide hacia abajo del mundo: boca abajo también se encuentra el suelo
	local flat = cf.LookVector * Vector3.new(1, 0, 1)
	local base, down = cf.Position + Vector3.new(0, U, 0), Vector3.new(0, -L, 0)
	return cast(base + flat * A, down), cast(base - flat * A, down)
end

function BikeController.step(dt: number)
	local ride = BikeController.ride
	if not ride then
		return
	end
	if not ride.chassis.Parent then
		BikeController.release()
		return
	end
	local now = os.clock()
	dt = math.min(dt, 1 / 20)
	refreshFilter(now)
	local chassis, state = ride.chassis, ride.state

	-- El servidor ha recolocado la moto
	local placed = (ride.model:GetAttribute("Placed") or 0) :: number
	if placed ~= ride.placed then
		ride.placed = placed
		local cf = ride.model:GetAttribute("PlacedAt") :: CFrame
		chassis.CFrame = cf
		chassis.AssemblyLinearVelocity = Vector3.zero
		chassis.AssemblyAngularVelocity = Vector3.zero
		local look = cf.LookVector
		ride.state = BikeDynamics.newState(math.atan2(-look.X, -look.Z))
		state = ride.state
	end

	local cf = chassis.CFrame
	refreshSpots(cf.Position, now)
	local input = (InputController.read() :: any) :: BikeDynamics.Input
	if State.get("Phase") == "ready" then
		input = { throttle = 0, steer = 0, drift = false, jump = false, wheelie = false } :: BikeDynamics.Input
	end
	local front, rear = BikeController.contacts(cf, state.grounded)
	local weather = State.get("Weather")
	local wet = weather == "rain" or weather == "storm"
	local grip = BikeController.weatherGrip(weather, ride.rain)
	local velocity = chassis.AssemblyLinearVelocity
	if state.grounded then
		for _, spot in spots do
			local d = spot.pos - cf.Position
			if math.abs(d.Y) < 5 and Vector3.new(d.X, 0, d.Z).Magnitude < spot.r + 0.8 then
				if not spot.hole then
					grip *= if wet then 0.55 else 1
				elseif lastHole ~= spot.pos and velocity.Magnitude > 20 then
					lastHole = spot.pos
					-- El bache sacude y quita algo de velocidad, pero nunca daña la moto
					velocity = velocity * 0.9 + Vector3.new(0, 9 / ride.stats.suspension, 0)
					chassis.AssemblyLinearVelocity = velocity
					BikeController.jolt:fire()
				end
			end
		end
	end
	local out = BikeDynamics.step(state, input, velocity, front, rear, ride.stats, grip, dt)
	if out.setVelocity then
		chassis.AssemblyLinearVelocity = out.setVelocity
		if state.boostCooldown > 1.45 then
			BikeController.turbo:fire(1)
		end
	end
	if out.jumped then
		BikeController.jumped:fire()
	end
	if out.tricked then
		BikeController.tricked:fire(out.tricked)
	end
	if out.wheelieEnd then
		Net.event("Stunt"):FireServer("wheelie", math.min(out.wheelieEnd, 30), 0, 0)
		BikeController.wheelied:fire(out.wheelieEnd)
	end
	local up = state.wheelie > 0.3
	if up ~= wheeling then
		wheeling = up
		Net.event("Wheelie"):FireServer(up)
	end
	ride.thrust.Force = out.accel * chassis.AssemblyMass
	ride.gyro.CFrame = out.target
	local flying = ride.state.airTime > 0.25
	if flying and not launched then
		BikeController.launched:fire()
	end
	launched = flying
	if out.landed then
		BikeController.landed:fire(out.landed)
		if out.landed.airTime > 0.5 then
			Net.event("Stunt"):FireServer("air", out.landed.airTime, out.landed.flips, out.landed.spins)
		end
	end
	if out.turboStart then
		BikeController.turbo:fire(out.turboStart)
		Net.event("Stunt"):FireServer("drift", out.turboStart, 0, 0)
	end
	BikeController.watch(ride, input, now)
end

-- Agua, caída al vacío o atasco
local stuckSince: number? = nil
local recoverAsked = -10
function BikeController.watch(ride: Ride, input: { throttle: number }, now: number)
	local y = ride.chassis.Position.Y
	if y < -6.8 and now - recoverAsked > 1.5 then
		recoverAsked = now
		BikeController.splashed:fire()
		ClientState.toast:fire("¡Al agua! La moto vuelve a la carretera", "info")
		Net.event("Recover"):FireServer()
	end
	if math.abs(input.throttle) > 0.5 and math.abs(ride.state.speed) < 2 then
		stuckSince = stuckSince or now
		if now - (stuckSince :: number) > 2.5 then
			stuckSince = now + 6
			ClientState.toast:fire("¿Atascado? Pulsa R (o el botón ↺) para volver a la carretera", "info")
		end
	else
		stuckSince = nil
	end
end

function BikeController.release()
	if BikeController.ride then
		BikeController.ride = nil
		BikeController.changed:fire(false)
	end
end

function BikeController.takeOver(model: Model)
	local chassis = model:WaitForChild("Chassis", 10)
	if not chassis or not chassis:IsA("BasePart") then
		return
	end
	local thrust, gyro = chassis:WaitForChild("Thrust", 10), chassis:WaitForChild("Gyro", 10)
	if not (thrust and thrust:IsA("VectorForce") and gyro and gyro:IsA("AlignOrientation")) then
		return
	end
	local loadout = HttpService:JSONDecode(model:GetAttribute("Loadout") :: string)
	local stats, rain = BikeCatalog.tuned(model:GetAttribute("BikeId") :: string, loadout)
	local look = chassis.CFrame.LookVector
	BikeController.ride = {
		model = model, chassis = chassis, thrust = thrust, gyro = gyro,
		state = BikeDynamics.newState(math.atan2(-look.X, -look.Z)),
		stats = stats, rain = rain, placed = (model:GetAttribute("Placed") or 0) :: number,
	}
	BikeController.changed:fire(true)
end

function BikeController.myBike(): Model?
	local folder = workspace:FindFirstChild("PlayerBikes")
	for _, m in if folder then folder:GetChildren() else {} do
		if m:GetAttribute("Owner") == player.UserId then
			return m :: Model
		end
	end
	return nil
end

function BikeController.nearBike(): boolean
	local bike, character = BikeController.myBike(), player.Character
	local root = character and character:FindFirstChild("HumanoidRootPart")
	if not bike or not bike.PrimaryPart or not root or not root:IsA("BasePart") then
		return false
	end
	return (root.Position - bike.PrimaryPart.Position).Magnitude < Config.MOUNT_DISTANCE - 1
end

function BikeController.toggleMount()
	local ride = BikeController.ride
	if ride then
		if ride.chassis.AssemblyLinearVelocity.Magnitude < 34 then
			Net.event("Dismount"):FireServer()
		else
			ClientState.toast:fire("Frena un poco para bajar", "info")
		end
	elseif BikeController.nearBike() then
		Net.event("Mount"):FireServer()
	end
end

function BikeController.start()
	local function sync()
		if player:GetAttribute("Mounted") then
			local bike = BikeController.myBike()
			if bike and not BikeController.ride then
				BikeController.takeOver(bike)
			end
			-- Saltar no debe bajar de la moto: la barra espaciadora hace saltar a la moto
			local humanoid = player.Character and player.Character:FindFirstChildOfClass("Humanoid")
			if humanoid then
				humanoid:SetStateEnabled(Enum.HumanoidStateType.Jumping, false)
			end
		else
			BikeController.release()
			local humanoid = player.Character and player.Character:FindFirstChildOfClass("Humanoid")
			if humanoid then
				humanoid:SetStateEnabled(Enum.HumanoidStateType.Jumping, true)
			end
		end
	end
	player:GetAttributeChangedSignal("Mounted"):Connect(sync)
	task.spawn(sync)
	RunService.PreSimulation:Connect(BikeController.step)
	InputController.action:connect(function(name)
		if ClientState.screen ~= "city" or ClientState.modal then
			return
		end
		if name == "mount" then
			BikeController.toggleMount()
		elseif name == "recover" then
			Net.event("Recover"):FireServer()
		elseif name == "horn" and BikeController.ride then
			Net.event("Horn"):FireServer()
		end
	end)
end

return BikeController
