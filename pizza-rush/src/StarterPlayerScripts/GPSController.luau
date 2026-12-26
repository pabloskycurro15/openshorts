--!strict
-- Navegación: destino actual, ruta por carretera, próxima maniobra y flechas luminosas en el suelo.
local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local RunService = game:GetService("RunService")
local Modules = ReplicatedStorage:WaitForChild("Modules")
local CityPlan = require(Modules.World.CityPlan)
local Lanes = require(Modules.World.Lanes)
local RoadNetwork = require(Modules.World.RoadNetwork)
local Route = require(Modules.World.Route)
local State = require(Modules.Game.State)
local Signal = require(Modules.Util.Signal)
local Ui = require(Modules.UI.Ui)
local BikeController = require(script.Parent.BikeController)
local ClientState = require(script.Parent.ClientState)
local QualityController = require(script.Parent.QualityController)

local GPSController = {}
local player = Players.LocalPlayer

export type Target = { kind: string, pos: Vector3, edge: number, s: number, label: string }
GPSController.target = nil :: Target?
GPSController.route = nil :: Route.Result?
GPSController.progress = 0
GPSController.remaining = 0
GPSController.step = nil :: Route.Step?
GPSController.stepDistance = 0
GPSController.recalculated = Signal.new()

local CUSTOMER, HOME = Color3.fromRGB(255, 176, 40), Color3.fromRGB(70, 220, 255)
local net, plan = RoadNetwork.get(), CityPlan.get()
local home = RoadNetwork.nearest(net, plan.pizzeria * Vector3.new(0, 0, -60), 200) :: RoadNetwork.Location

function GPSController.position(): (Vector3?, Vector3)
	local ride = BikeController.ride
	if ride and ride.chassis.Parent then
		return ride.chassis.Position, ride.chassis.CFrame.LookVector
	end
	local root = player.Character and player.Character:FindFirstChild("HumanoidRootPart")
	if root and root:IsA("BasePart") then
		return root.Position, root.CFrame.LookVector
	end
	return nil, Vector3.zAxis
end

function GPSController.pickTarget(): Target?
	if ClientState.screen ~= "city" then
		return nil
	end
	local order = ClientState.order
	if order then
		local a = plan.addresses[order.addressId]
		return { kind = "customer", pos = a.curb, edge = a.edge, s = a.s, label = a.name }
	end
	if State.get("Phase") == "playing" and player:GetAttribute("Activity") == "city" then
		return { kind = "pizzeria", pos = plan.pizzeria.Position, edge = home.edge, s = home.s, label = "Pizza Rush" }
	end
	return nil
end

function GPSController.blocks(): Route.Blocks
	return { closed = Route.parseList(State.get("Closed")), jams = Route.parseList(State.get("Jams")) }
end

function GPSController.recalculate(): boolean
	local target, position, look = GPSController.target, GPSController.position()
	if not target or not position then
		GPSController.route = nil
		return false
	end
	local from = RoadNetwork.nearest(net, position, 900)
	if not from then
		return false
	end
	local to = RoadNetwork.nearest(net, target.pos, 400, function(e)
		return e.id == target.edge
	end) :: RoadNetwork.Location
	local route = Route.find(net, from, { edge = target.edge, s = target.s, pos = to.pos, dir = to.dir, dist = 0 }, GPSController.blocks(), look)
	GPSController.route = route
	GPSController.progress = 0
	GPSController.recalculated:fire()
	return route ~= nil
end

-- Avanza por la ruta. Devuelve la distancia a la línea: si es grande, hay que recalcular.
function GPSController.advance(position: Vector3): number
	local route = GPSController.route :: Route.Result
	local best, bestU = math.huge, GPSController.progress
	-- Solo busca cerca del punto actual para no saltar a otra calle paralela de la ruta
	for i = 1, #route.points - 1 do
		if route.cum[i + 1] >= GPSController.progress - 30 and route.cum[i] <= GPSController.progress + 160 then
			local a, b = route.points[i], route.points[i + 1]
			local d = b - a
			local t = math.clamp((position - a):Dot(d) / math.max(d:Dot(d), 1e-3), 0, 1)
			local c = a + d * t
			local dist = (Vector3.new(position.X, 0, position.Z) - Vector3.new(c.X, 0, c.Z)).Magnitude + math.max(0, math.abs(position.Y - c.Y) - 14)
			if dist < best then
				best, bestU = dist, route.cum[i] + (route.cum[i + 1] - route.cum[i]) * t
			end
		end
	end
	GPSController.progress = bestU
	GPSController.remaining = math.max(0, route.length - bestU)
	GPSController.step = nil
	for _, s in route.steps do
		if s.at > bestU + 4 then
			GPSController.step = s
			GPSController.stepDistance = s.at - bestU
			break
		end
	end
	return best
end

------------------------------------------------------------------ flechas y baliza
local folder: Folder
local chevrons: { { BasePart } } = {}
local beaconParts: { BasePart } = {}
local billboard: BillboardGui
local label: TextLabel

local function neon(size: Vector3): BasePart
	local p = Instance.new("Part")
	p.Anchored = true
	p.CanCollide = false
	p.CanQuery = false
	p.CanTouch = false
	p.CastShadow = false
	p.Material = Enum.Material.Neon
	p.Size = size
	p.Transparency = 1
	p.Parent = folder
	return p
end

local SPACING = 15
function GPSController.draw(now: number)
	local route, target = GPSController.route, GPSController.target
	local color = if target and target.kind == "customer" then CUSTOMER else HOME
	local show = route ~= nil and ClientState.screen == "city" and BikeController.ride ~= nil
	local parts: { BasePart }, frames: { CFrame } = {}, {}
	local path = route and { points = route.points, cum = route.cum, length = route.length }
	local slide = now * 9 % SPACING -- las flechas fluyen hacia el destino
	local n = QualityController.level().arrows
	for i, pair in chevrons do
		local u = math.floor(GPSController.progress / SPACING) * SPACING + i * SPACING + slide
		local on = show and i <= n and path ~= nil and u < path.length and u > GPSController.progress + 9
		if on and path then
			local p, d = Lanes.along(path, u)
			local cf = CFrame.lookAlong(p + Vector3.new(0, 0.16, 0), d)
			table.insert(parts, pair[1])
			table.insert(frames, cf * CFrame.new(-1.15, 0, 0) * CFrame.Angles(0, math.rad(-42), 0))
			table.insert(parts, pair[2])
			table.insert(frames, cf * CFrame.new(1.15, 0, 0) * CFrame.Angles(0, math.rad(42), 0))
		end
		for _, p in pair do
			p.Transparency = if on then 0.12 + 0.6 * i / n else 1
			p.Color = color
		end
	end
	if #parts > 0 then
		workspace:BulkMoveTo(parts, frames, Enum.BulkMoveMode.FireCFrameChanged)
	end
	local on = target ~= nil and ClientState.screen == "city"
	billboard.Enabled = on
	-- De cerca la columna se desvanece para no tapar la puerta ni al cliente
	local near = target ~= nil and GPSController.position() ~= nil and ((GPSController.position() :: Vector3) - target.pos).Magnitude < 75
	for i, p in beaconParts do
		p.Transparency = if on and not (near and i == 1) then (if i == 1 then 0.82 else 0.35 + 0.25 * math.sin(now * 3)) else 1
		p.Color = color
	end
	if target then
		local base = target.pos
		if target.kind == "customer" and ClientState.order then
			base = plan.addresses[ClientState.order.addressId].door.Position
		end
		beaconParts[1].CFrame = CFrame.new(base + Vector3.new(0, 90, 0)) * CFrame.Angles(0, 0, math.pi / 2)
		beaconParts[2].CFrame = CFrame.new(base + Vector3.new(0, 0.7, 0)) * CFrame.Angles(0, 0, math.pi / 2)
		label.Text = `{if target.kind == "customer" then "🔔" else "🍕"} {target.label}\n{math.floor(GPSController.remaining)} m`
	end
end

function GPSController.start()
	folder = Instance.new("Folder")
	folder.Name = "GpsRoute"
	folder.Parent = workspace
	for i = 1, 26 do
		chevrons[i] = { neon(Vector3.new(0.7, 0.12, 3.6)), neon(Vector3.new(0.7, 0.12, 3.6)) }
	end
	for _, size in { Vector3.new(180, 5, 5), Vector3.new(0.3, 9, 9) } do
		local p = neon(size)
		;(p :: Part).Shape = Enum.PartType.Cylinder
		table.insert(beaconParts, p)
	end
	billboard = Ui.make("BillboardGui", { Name = "Destination", Size = UDim2.fromOffset(230, 56), StudsOffsetWorldSpace = Vector3.new(0, -74, 0), AlwaysOnTop = true, LightInfluence = 0, Adornee = beaconParts[1], Enabled = false, Parent = beaconParts[1] })
	label = Ui.text("", 17, { Size = UDim2.fromScale(1, 1), BackgroundTransparency = 0.25, BackgroundColor3 = Ui.COLORS.ink, TextXAlignment = Enum.TextXAlignment.Center, FontFace = Ui.BOLD, Corner = 12, Parent = billboard })

	local lastPlan, lastKey = 0, ""
	local function key(): string
		local t = GPSController.target
		return `{t and t.kind}|{t and t.edge}|{t and t.s}|{State.get("Closed")}|{State.get("Jams")}`
	end
	local acc = 0
	RunService.PreRender:Connect(function(dt)
		acc += dt
		local now = os.clock()
		if acc >= 0.12 then
			acc = 0
			GPSController.target = GPSController.pickTarget()
			local position = GPSController.position()
			local k = key()
			if not GPSController.target or not position then
				GPSController.route = nil
				GPSController.step = nil
				lastKey = ""
			else
				local off = 0
				if GPSController.route then
					off = GPSController.advance(position)
				end
				if k ~= lastKey or (GPSController.route == nil and now - lastPlan > 1) or (off > 42 and now - lastPlan > 0.7) then
					lastKey, lastPlan = k, now
					if GPSController.recalculate() then
						GPSController.advance(position)
					end
				end
			end
		end
		GPSController.draw(now)
	end)
end

return GPSController
