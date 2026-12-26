--!strict
-- Cámara de conducción (tercera y primera persona), cámara a pie y escenas de menú/garaje
local Players = game:GetService("Players")
local RunService = game:GetService("RunService")
local UserInputService = game:GetService("UserInputService")
local BikeController = require(script.Parent.BikeController)
local ClientState = require(script.Parent.ClientState)
local InputController = require(script.Parent.InputController)

local CameraController = {}
local player = Players.LocalPlayer

CameraController.firstPerson = false
local scene: ((number) -> (CFrame, number))? = nil -- escena cinematográfica activa
local yaw, height, fov = 0, 5, 70
local look = Vector2.zero -- giro manual (arrastrar)
local lookAt = 0
local shake = 0
local position: Vector3? = nil

local params = RaycastParams.new()
params.FilterType = Enum.RaycastFilterType.Exclude
params.IgnoreWater = true

-- `fn(t)` devuelve CFrame y FOV; nil vuelve a la cámara de juego
function CameraController.setScene(fn: ((number) -> (CFrame, number))?)
	scene = fn
	position = nil
	if not fn then
		CameraController.toCharacter()
	end
end

function CameraController.toCharacter()
	local camera = workspace.CurrentCamera
	local humanoid = player.Character and player.Character:FindFirstChildOfClass("Humanoid")
	if humanoid and not BikeController.ride and not scene then
		camera.CameraType = Enum.CameraType.Custom
		camera.CameraSubject = humanoid
		camera.FieldOfView = 70
	end
end

local function setHeadHidden(hidden: boolean)
	local character = player.Character
	if character then
		for _, name in { "Head", "Outfit_Head" } do
			local h = character:FindFirstChild(name)
			if h then
				if h:IsA("BasePart") then
					h.LocalTransparencyModifier = if hidden then 1 else 0
				end
				for _, p in h:GetDescendants() do
					if p:IsA("BasePart") then
						p.LocalTransparencyModifier = if hidden then 1 else 0
					end
				end
			end
		end
	end
end

function CameraController.toggleView()
	CameraController.firstPerson = not CameraController.firstPerson
	setHeadHidden(CameraController.firstPerson and BikeController.ride ~= nil)
end

local function angleTo(from: number, to: number): number
	return (to - from + math.pi) % (2 * math.pi) - math.pi
end

function CameraController.step(dt: number)
	local camera = workspace.CurrentCamera
	if scene then
		camera.CameraType = Enum.CameraType.Scriptable
		local cf, f = scene(os.clock())
		camera.CFrame = cf
		camera.FieldOfView = f
		return
	end
	local ride = BikeController.ride
	if not ride or not ride.chassis.Parent then
		return
	end
	camera.CameraType = Enum.CameraType.Scriptable
	local cf = ride.chassis.CFrame
	local speed = math.abs(ride.state.speed)
	local pad = 0
	for _, g in UserInputService:GetConnectedGamepads() do
		for _, s in UserInputService:GetGamepadState(g) do
			if s.KeyCode == Enum.KeyCode.Thumbstick2 and s.Position.Magnitude > 0.2 then
				pad = s.Position.X
				look = Vector2.new(s.Position.X * -2.4, s.Position.Y * 0.5)
				lookAt = os.clock()
			end
		end
	end
	if pad == 0 and os.clock() - lookAt > 1.1 then
		look = look:Lerp(Vector2.zero, 1 - math.exp(-4 * dt))
	end
	shake = math.max(0, shake - dt * 2.2)
	local jitter = Vector3.new(math.noise(os.clock() * 22, 0), math.noise(0, os.clock() * 22), 0) * shake * 1.4

	if CameraController.firstPerson then
		local up = CFrame.lookAlong(cf.Position, Vector3.new(-math.sin(ride.state.yaw), 0, -math.cos(ride.state.yaw)))
		local head = up * CFrame.new(0, 3.9, 0.35) * CFrame.Angles(0, look.X, ride.state.lean * 0.45)
		fov += (78 + speed * 0.12 - fov) * math.min(dt * 5, 1)
		camera.CFrame = (head + jitter) * CFrame.Angles(math.clamp(cf.LookVector.Y, -0.5, 0.5) * 0.7 - 0.06 + look.Y, 0, 0)
		camera.FieldOfView = fov
		return
	end

	local targetYaw = ride.state.yaw - ride.state.driftSide * (if ride.state.drifting then 0.22 else 0)
	if ride.state.speed < -4 then
		targetYaw = ride.state.yaw -- marcha atrás: no da la vuelta, se ve el morro alejarse
	end
	yaw += angleTo(yaw, targetYaw) * (1 - math.exp(-(if ride.state.grounded then 5.5 else 2.5) * dt))
	-- En los saltos sube y se aleja para ver el aterrizaje
	local air = math.min(ride.state.airTime, 1.2)
	height += ((6.2 + air * 3.4) - height) * (1 - math.exp(-4 * dt))
	fov += (68 + speed * 0.17 + (if ride.state.turbo > 0 then 7 else 0) - fov) * math.min(dt * 5, 1)
	local distance = 14.5 + speed * 0.035 + air * 4
	local focus = cf.Position + Vector3.new(0, 2.6, 0)
	local smooth = position or focus
	smooth = Vector3.new(focus.X, smooth.Y + (focus.Y - smooth.Y) * (1 - math.exp(-14 * dt)), focus.Z)
	position = smooth
	local direction = CFrame.Angles(0, yaw + look.X, 0) * CFrame.Angles(look.Y, 0, 0)
	local eye = smooth + direction * Vector3.new(0, height - 2.6, distance)
	params.FilterDescendantsInstances = { workspace:FindFirstChild("PlayerBikes") :: Instance, player.Character :: Instance, workspace:FindFirstChild("ClientTraffic") or ride.model, workspace:FindFirstChild("ClientEffects") or ride.model }
	local hit = workspace:Raycast(smooth, eye - smooth, params)
	if hit and hit.Instance.Transparency < 0.5 then
		eye = hit.Position + (smooth - eye).Unit * 0.8
	end
	camera.CFrame = CFrame.lookAt(eye + jitter, smooth + Vector3.new(0, 1.4, 0))
	camera.FieldOfView = fov
end

function CameraController.addShake(amount: number)
	if ClientState.setting("shake") ~= false then
		shake = math.min(1, shake + amount)
	end
end

function CameraController.start()
	RunService:BindToRenderStep("PizzaRushCamera", Enum.RenderPriority.Camera.Value + 1, CameraController.step)
	InputController.action:connect(function(name)
		if name == "camera" and ClientState.screen == "city" then
			CameraController.toggleView()
		end
	end)
	-- Mirar alrededor: botón derecho del ratón o arrastrar en pantalla
	UserInputService.InputChanged:Connect(function(input, processed)
		if not BikeController.ride then
			return
		end
		local drag = false
		if input.UserInputType == Enum.UserInputType.MouseMovement then
			drag = UserInputService:IsMouseButtonPressed(Enum.UserInputType.MouseButton2)
			UserInputService.MouseBehavior = if drag then Enum.MouseBehavior.LockCurrentPosition else Enum.MouseBehavior.Default
		elseif input.UserInputType == Enum.UserInputType.Touch then
			drag = not processed
		end
		if drag then
			local k = 0.003 + 0.008 * ((ClientState.setting("sensitivity") or 0.5) :: number)
			local dy = input.Delta.Y * k * (if ClientState.setting("invertY") then -1 else 1)
			look = Vector2.new(look.X - input.Delta.X * k, math.clamp(look.Y - dy, -0.7, 0.45))
			lookAt = os.clock()
		end
	end)
	BikeController.changed:connect(function(mounted)
		if mounted then
			local ride = BikeController.ride
			yaw = if ride then ride.state.yaw else yaw
			look, position = Vector2.zero, nil
			setHeadHidden(CameraController.firstPerson)
		else
			setHeadHidden(false)
			UserInputService.MouseBehavior = Enum.MouseBehavior.Default
			CameraController.toCharacter()
		end
	end)
	BikeController.landed:connect(function(info: any)
		CameraController.addShake(math.clamp((info.impact - 12) / 60, 0, 0.8))
	end)
	BikeController.jolt:connect(function()
		CameraController.addShake(0.35)
	end)
	player.CharacterAdded:Connect(function(character)
		character:WaitForChild("Humanoid", 10)
		CameraController.toCharacter()
	end)
	CameraController.toCharacter()
end

return CameraController
