--!strict
-- Dibuja el tráfico: interpola las posiciones que manda el servidor y mueve un modelo por coche.
-- El coche es un único ensamblaje: se mueve la caja principal y el motor arrastra el resto.
local CollectionService = game:GetService("CollectionService")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local RunService = game:GetService("RunService")
local Modules = ReplicatedStorage:WaitForChild("Modules")
local CarFactory = require(Modules.World.CarFactory)
local Net = require(Modules.Game.Net)
local MeshLibrary = require(Modules.Mesh.MeshLibrary)
local Signals = require(Modules.Traffic.Signals)
local TrafficCodec = require(Modules.Traffic.TrafficCodec)
local QualityController = require(script.Parent.QualityController)
local SoundController = require(script.Parent.SoundController)

local TrafficController = {}
TrafficController.night = false
local DELAY = 0.2

type Sample = { t: number, pos: Vector3, yaw: number, speed: number, flags: number }
type View = {
	model: Model, hull: BasePart, type: number, a: Sample, b: Sample, seen: number, pitch: number, last: Vector3,
	heads: { BasePart }, tails: { BasePart }, left: { BasePart }, right: { BasePart }, flags: number, blink: boolean, night: boolean, beams: { SpotLight }, horn: boolean,
}
local views: { [number]: View } = {}
TrafficController.views = views
local folder: Folder
local engineAt: { { sound: Sound, id: number } } = {}

local function build(c: TrafficCodec.Packed, s: Sample): View
	local cf = CFrame.new(s.pos) * CFrame.Angles(0, s.yaw, 0)
	local set = "car_" .. CarFactory.TYPES[c.type].name
	local model = CarFactory.build(c.type, c.id * 131 + 17, folder, cf, MeshLibrary.get(set) ~= nil)
	local hull = model.PrimaryPart :: BasePart
	local v: View = {
		model = model, hull = hull, type = c.type, a = s, b = s, seen = s.t, pitch = 0, last = s.pos,
		heads = {}, tails = {}, left = {}, right = {}, flags = -1, blink = false, night = false, beams = {}, horn = false,
	}
	for _, p in model:GetDescendants() do
		if p:IsA("BasePart") and p ~= hull then
			local w = Instance.new("WeldConstraint")
			w.Part0 = hull
			w.Part1 = p
			w.Parent = p
			p.Anchored = false
			p.Massless = true
			if p.Name == "Headlight" then
				table.insert(v.heads, p)
			elseif p.Name == "Taillight" then
				table.insert(v.tails, p)
			elseif p.Name == "TurnL" then
				table.insert(v.left, p)
			elseif p.Name == "TurnR" then
				table.insert(v.right, p)
			end
		end
	end
	hull.Anchored = true
	return v
end

local function remove(id: number)
	local v = views[id]
	-- El sonido del motor es reutilizable: no puede destruirse con el coche
	for _, slot in engineAt do
		if slot.sound.Parent == v.hull then
			slot.sound:Stop()
			slot.sound.Parent = script
			slot.id = 0
		end
	end
	v.model:Destroy()
	views[id] = nil
end

function TrafficController.receive(b: buffer)
	local t, cars = TrafficCodec.decode(b)
	local limit = QualityController.level().cars
	for i, c in cars do
		if i > limit then
			break
		end
		local s: Sample = { t = t, pos = Vector3.new(c.x, c.y, c.z), yaw = c.yaw, speed = c.speed, flags = c.flags }
		local v = views[c.id]
		if v and (v.type ~= c.type or (v.b.pos - s.pos).Magnitude > 60) then
			remove(c.id) -- el coche se ha reciclado en otra parte de la ciudad
			v = nil :: any
		end
		if not v then
			views[c.id] = build(c, s)
		elseif t > v.b.t then
			v.a, v.b, v.seen = v.b, s, t
		end
	end
end

local function lamps(list: { BasePart }, on: boolean, lit: Color3, off: Color3)
	for _, p in list do
		p.Material = if on then Enum.Material.Neon else Enum.Material.Glass
		p.Color = if on then lit else off
	end
end

local RED, RED_OFF, AMBER, AMBER_OFF, WHITE = Color3.fromRGB(255, 40, 30), Color3.fromRGB(150, 20, 18), Color3.fromRGB(255, 170, 40), Color3.fromRGB(200, 120, 30), Color3.fromRGB(255, 250, 232)

function TrafficController.step(dt: number)
	local now = workspace:GetServerTimeNow()
	local at = now - DELAY
	local blink = now * 2.6 % 1 < 0.5
	local night = TrafficController.night
	local quality = QualityController.level()
	local hulls: { BasePart }, frames: { CFrame } = {}, {}
	for id, v in views do
		if now - v.seen > 1.6 then
			remove(id)
			continue
		end
		local span = v.b.t - v.a.t
		-- Se permite extrapolar un poco si se pierde un paquete
		local k = if span > 0 then math.clamp((at - v.a.t) / span, 0, 1.6) else 1
		local p = v.a.pos:Lerp(v.b.pos, k)
		local dyaw = (v.b.yaw - v.a.yaw + math.pi) % (2 * math.pi) - math.pi
		local move = v.b.pos - v.a.pos
		local flat = Vector3.new(move.X, 0, move.Z).Magnitude
		if flat > 0.6 then
			v.pitch += (math.atan2(move.Y, flat) - v.pitch) * math.min(dt * 8, 1)
		end
		local t = CarFactory.TYPES[v.type]
		local cf = CFrame.new(p) * CFrame.Angles(0, v.a.yaw + dyaw * k, 0) * CFrame.Angles(v.pitch, 0, 0)
		table.insert(hulls, v.hull)
		table.insert(frames, cf * CFrame.new(0, 0.6 + (t.h - 0.8) / 2, 0))
		v.hull.AssemblyLinearVelocity = if span > 0 then move / span else Vector3.zero
		local flags = v.b.flags
		if flags ~= v.flags or blink ~= v.blink or night ~= v.night then
			local brake = bit32.band(flags, TrafficCodec.BRAKE) ~= 0
			lamps(v.tails, brake or night, if brake then RED else Color3.fromRGB(190, 30, 24), RED_OFF)
			lamps(v.left, blink and bit32.band(flags, TrafficCodec.LEFT) ~= 0, AMBER, AMBER_OFF)
			lamps(v.right, blink and bit32.band(flags, TrafficCodec.RIGHT) ~= 0, AMBER, AMBER_OFF)
			if night ~= v.night or v.flags == -1 then
				lamps(v.heads, night, WHITE, WHITE)
				if night and quality.carBeams and #v.beams == 0 then
					for _, h in v.heads do
						local l = Instance.new("SpotLight")
						l.Face = Enum.NormalId.Front
						l.Angle = 70
						l.Range = 42
						l.Brightness = 2.2
						l.Color = WHITE
						l.Parent = h
						table.insert(v.beams, l)
					end
				end
				for _, l in v.beams do
					l.Enabled = night
				end
			end
			local horn = bit32.band(flags, TrafficCodec.HORN) ~= 0
			if horn and not v.horn then
				SoundController.play("car_horn", v.hull)
			end
			v.flags, v.blink, v.night, v.horn = flags, blink, night, horn
		end
		v.last = p
	end
	if #hulls > 0 then
		workspace:BulkMoveTo(hulls, frames, Enum.BulkMoveMode.FireCFrameChanged)
	end
end

-- Motores: solo los tres coches más cercanos llevan sonido propio
local function sounds()
	local eye = workspace.CurrentCamera.CFrame.Position
	local near: { { any } } = {}
	for id, v in views do
		table.insert(near, { id, (v.last - eye).Magnitude, v })
	end
	table.sort(near, function(a: any, b: any): boolean
		return a[2] < b[2]
	end)
	for i, slot in engineAt do
		local n = near[i]
		if n and n[2] < 160 then
			local v: View = n[3]
			if slot.id ~= n[1] or slot.sound.Parent ~= v.hull then
				slot.id = n[1]
				slot.sound.Parent = v.hull
				slot.sound:Play()
			end
			slot.sound.PlaybackSpeed = SoundController.basePitch("traffic") * (0.8 + v.b.speed / 90)
		elseif slot.sound.Parent ~= script then
			slot.sound:Stop()
			slot.sound.Parent = script
			slot.id = 0
		end
	end
end

-- Semáforos: se enciende el foco que toca según la hora del servidor
local shown: { [Instance]: string } = {}
local COLORS: { [string]: { Color3 } } = {
	Red = { Color3.fromRGB(255, 50, 40), Color3.fromRGB(80, 18, 16) }, Amber = { Color3.fromRGB(255, 180, 40), Color3.fromRGB(84, 58, 14) }, Green = { Color3.fromRGB(60, 255, 120), Color3.fromRGB(14, 66, 30) },
}
function TrafficController.lights()
	local now = workspace:GetServerTimeNow()
	for _, m in CollectionService:GetTagged("TrafficSignal") do
		local node, group = m:GetAttribute("Node") :: number, m:GetAttribute("Group") :: number
		local color = Signals.color(node, group, now)
		if shown[m] ~= color then
			shown[m] = color
			for name, c in COLORS do
				local lamp = m:FindFirstChild(name)
				if lamp and lamp:IsA("BasePart") then
					local on = string.lower(name) == color
					lamp.Color = if on then c[1] else c[2]
					lamp.Material = if on then Enum.Material.Neon else Enum.Material.Glass
				end
			end
		end
	end
end

function TrafficController.start()
	local f = Instance.new("Folder")
	f.Name = "ClientTraffic"
	f.Parent = workspace
	folder = f
	for i = 1, 3 do
		local s = SoundController.create("traffic", script)
		if s then
			engineAt[i] = { sound = s, id = 0 }
		end
	end
	Net.unreliable("Traffic").OnClientEvent:Connect(TrafficController.receive)
	RunService.PreRender:Connect(TrafficController.step)
	CollectionService:GetInstanceRemovedSignal("TrafficSignal"):Connect(function(m)
		shown[m] = nil
	end)
	task.spawn(function()
		while true do
			TrafficController.lights()
			sounds()
			task.wait(0.25)
		end
	end)
end

return TrafficController
