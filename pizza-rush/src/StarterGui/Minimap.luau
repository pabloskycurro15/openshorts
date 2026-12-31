--!strict
-- Mapa de la ciudad: minimapa cuadrado que gira durante el reparto y mapa grande con la tecla M.
-- Las calles son las mismas que usa el GPS, dibujadas en un ViewportFrame.
local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local RunService = game:GetService("RunService")
local StarterPlayer = Players.LocalPlayer:WaitForChild("PlayerScripts")
local Modules = ReplicatedStorage:WaitForChild("Modules")
local Economy = require(Modules.Game.Economy)
local CityLayout = require(Modules.World.CityLayout)
local CityPlan = require(Modules.World.CityPlan)
local RoadNetwork = require(Modules.World.RoadNetwork)
local State = require(Modules.Game.State)
local Route = require(Modules.World.Route)
local Ui = require(Modules.UI.Ui)
local BikeController = require(StarterPlayer:WaitForChild("BikeController"))
local ClientState = require(StarterPlayer:WaitForChild("ClientState"))
local GPSController = require(StarterPlayer:WaitForChild("GPSController"))
local InputController = require(StarterPlayer:WaitForChild("InputController"))

local Minimap = {}
local C = Ui.COLORS
local rgb = Color3.fromRGB
local FOV = 20

local function flat(parent: Instance, from: Vector3, to: Vector3, width: number, color: Color3, y: number): Part
	local p = Instance.new("Part")
	p.Anchored = true
	p.Material = Enum.Material.SmoothPlastic
	p.Color = color
	local a, b = Vector3.new(from.X, y, from.Z), Vector3.new(to.X, y, to.Z)
	p.Size = Vector3.new(width, 1, math.max((b - a).Magnitude + width * 0.5, 1))
	p.CFrame = CFrame.lookAt((a + b) / 2, b + Vector3.new(0, 0, 0.01))
	p.Parent = parent
	return p
end

local CLASS_COLOR = { highway = rgb(255, 214, 120), skyway = rgb(255, 170, 110), avenue = rgb(250, 250, 250), street = rgb(196, 200, 214), mountain = rgb(196, 200, 214), alley = rgb(130, 134, 150) }

export type Map = { frame: Frame, update: (Vector3, number, number) -> (), project: (Vector3) -> (Vector2, boolean) }

-- `round`: minimapa circular. `size` en píxeles de diseño.
function Minimap.map(size: Vector2, round: boolean): Map
	local group: CanvasGroup = Ui.make("CanvasGroup", { Size = UDim2.fromScale(1, 1), BackgroundColor3 = rgb(38, 44, 60), Corner = if round then "full" else 18 })
	local view: ViewportFrame = Ui.make("ViewportFrame", { Size = UDim2.fromScale(1, 1), BackgroundTransparency = 1, Ambient = rgb(255, 255, 255), LightColor = rgb(0, 0, 0), Parent = group })
	local camera = Instance.new("Camera")
	camera.FieldOfView = FOV
	camera.Parent = view
	view.CurrentCamera = camera
	local world = Instance.new("Model")
	world.Parent = view
	for _, d in CityLayout.DISTRICTS do
		local r = d.rect
		flat(world, Vector3.new((r.x0 + r.x1) / 2, 0, r.z0), Vector3.new((r.x0 + r.x1) / 2, 0, r.z1), math.abs(r.x1 - r.x0), d.color:Lerp(rgb(44, 50, 66), 0.72), -40).Size = Vector3.new(r.x1 - r.x0, 1, r.z1 - r.z0)
	end
	local river, lake = CityLayout.RIVER, CityLayout.LAKE
	local WATER = rgb(50, 120, 190)
	flat(world, Vector3.new((river.x0 + river.x1) / 2, 0, river.z0), Vector3.new((river.x0 + river.x1) / 2, 0, river.z1), river.x1 - river.x0, WATER, -30)
	-- El mar sigue la forma real de la costa
	local x1, z0, z1 = CityLayout.CENTER.x + CityLayout.HALF, CityLayout.CENTER.z - CityLayout.HALF, CityLayout.CENTER.z + CityLayout.HALF
	for z = z0, z1 - 80, 80 do
		local shore = CityLayout.shoreX(z + 40)
		if shore < x1 then
			flat(world, Vector3.new((shore + x1) / 2, 0, z), Vector3.new((shore + x1) / 2, 0, z + 80), x1 - shore, WATER, -28).Size = Vector3.new(x1 - shore, 1, 81)
		end
	end
	for i = -4, 4 do -- el lago, en rodajas
		local half = lake.rx * math.sqrt(1 - (i / 4.6) ^ 2)
		local z = lake.z + i * lake.rz / 4.5
		flat(world, Vector3.new(lake.x, 0, z - 14), Vector3.new(lake.x, 0, z + 14), half * 2, WATER, -26).Size = Vector3.new(half * 2, 1, lake.rz / 4.5 + 1)
	end
	for _, e in RoadNetwork.get().edges do
		local y = if e.class == "skyway" then 6 elseif e.class == "highway" then 2 elseif e.class == "alley" then -2 else 0
		if e.straight then
			flat(world, e.points[1], e.points[#e.points], e.width * 0.85, (CLASS_COLOR :: any)[e.class], y)
		else
			-- Curvas simplificadas: un tramo cada ~45 studs
			local n = math.max(1, math.ceil(e.length / 45))
			for i = 1, n do
				flat(world, RoadNetwork.sample(e, e.length * (i - 1) / n), (RoadNetwork.sample(e, e.length * i / n)), e.width * 0.85, (CLASS_COLOR :: any)[e.class], y)
			end
		end
	end
	-- Ruta y cortes
	local line: { Part } = {}
	local function drawRoute()
		for _, p in line do
			p:Destroy()
		end
		table.clear(line)
		local route = GPSController.route
		if route then
			local color = if GPSController.target and GPSController.target.kind == "customer" then rgb(255, 140, 20) else rgb(40, 200, 255)
			local from = route.points[1]
			for i = 2, #route.points do
				local p = route.points[i]
				-- Une los puntos muy juntos (curvas) para no crear cientos de piezas
				if (p - from).Magnitude > 22 or i == #route.points then
					table.insert(line, flat(world, from, p, 26, color, 14))
					from = p
				end
			end
		end
	end
	GPSController.recalculated:connect(drawRoute)
	local cones: { Part } = {}
	local function closures()
		for _, p in cones do
			p:Destroy()
		end
		table.clear(cones)
		for id in Route.parseList(State.get("Closed")) do
			local e = RoadNetwork.get().edges[id]
			table.insert(cones, flat(world, e.points[1], e.points[#e.points], e.width, rgb(230, 40, 40), 10))
		end
		for id in Route.parseList(State.get("Jams")) do
			local e = RoadNetwork.get().edges[id]
			table.insert(cones, flat(world, e.points[1], e.points[#e.points], e.width, rgb(240, 130, 40), 10))
		end
	end
	State.watch("Closed", closures)
	State.watch("Jams", closures)

	local center, heading, span = Vector3.zero, 0, 500
	local frame = Ui.box({ Size = UDim2.fromOffset(size.X, size.Y) }, { group })
	return {
		frame = frame,
		-- centro, rumbo (yaw) y studs visibles en vertical
		update = function(c: Vector3, yaw: number, studs: number)
			center, heading, span = c, yaw, studs
			local h = studs / 2 / math.tan(math.rad(FOV / 2))
			camera.CFrame = CFrame.new(c.X, h, c.Z) * CFrame.Angles(0, yaw, 0) * CFrame.Angles(-math.pi / 2, 0, 0)
		end,
		-- Mundo a coordenadas del marco (0..1) y si cae dentro
		project = function(p: Vector3): (Vector2, boolean)
			local d = CFrame.Angles(0, -heading, 0) * Vector3.new(p.X - center.X, 0, p.Z - center.Z)
			local aspect = size.X / size.Y
			local v = Vector2.new(d.X / (span * aspect), d.Z / span)
			local inside
			if round then
				inside = v.Magnitude < 0.45
				if not inside then
					v = v.Unit * 0.45
				end
			else
				inside = math.abs(v.X) < 0.48 and math.abs(v.Y) < 0.48
				v = Vector2.new(math.clamp(v.X, -0.48, 0.48), math.clamp(v.Y, -0.48, 0.48))
			end
			return v + Vector2.new(0.5, 0.5), inside
		end,
	}
end

local function icon(parent: Instance, text: string, size: number, color: Color3?): TextLabel
	return Ui.text(text, size, { AnchorPoint = Vector2.new(0.5, 0.5), Size = UDim2.fromOffset(size * 1.6, size * 1.6), TextXAlignment = Enum.TextXAlignment.Center, TextColor3 = color or C.white, FontFace = Ui.BLACK, TextStrokeTransparency = 0.3, Visible = false, ZIndex = 5, Parent = parent })
end

-- Iconos comunes a los dos mapas
local function markers(map: Map, big: boolean): () -> ()
	local plan = CityPlan.get()
	local s = if big then 26 else 20
	local home, goal = icon(map.frame, "🍕", s), icon(map.frame, "🔔", s)
	local bike = icon(map.frame, "🏍️", s)
	local places: { [string]: TextLabel } = {}
	for id, place in plan.estates do
		places[id] = icon(map.frame, if place.kind == "house" then "🏠" else "🅿️", s)
	end
	local me = icon(map.frame, "▲", s, rgb(255, 80, 60))
	me.Visible = true
	local others: { [Player]: TextLabel } = {}
	return function()
		local p, look = GPSController.position()
		local function put(i: TextLabel, at: Vector3)
			local v = map.project(at)
			i.Position = UDim2.fromScale(v.X, v.Y)
			i.Visible = true
		end
		put(home, plan.pizzeria.Position)
		-- Tus casas y garajes; en el minimapa, solo cuando están cerca
		local profile = ClientState.profile
		for id, label in places do
			local place = plan.estates[id]
			local own = profile ~= nil and Economy.owns(profile, place.kind, "", id)
			label.Visible = false
			if own then
				local v, inside = map.project(place.door.Position)
				label.Position = UDim2.fromScale(v.X, v.Y)
				label.Visible = big or inside
			end
		end
		-- Donde has dejado la moto
		local parked = BikeController.myBike()
		bike.Visible = false
		if parked and parked.PrimaryPart and not BikeController.ride then
			put(bike, parked.PrimaryPart.Position)
		end
		local target = GPSController.target
		goal.Visible = false
		if target and target.kind == "customer" then
			put(goal, target.pos)
		end
		if p then
			put(me, p)
			me.Rotation = if big then math.deg(math.atan2(look.X, -look.Z)) else 0
		end
		for q, i in others do
			if not q.Parent then
				i:Destroy()
				others[q] = nil
			end
		end
		for _, q in Players:GetPlayers() do
			if q ~= Players.LocalPlayer then
				local root = q.Character and q.Character:FindFirstChild("HumanoidRootPart")
				local i = others[q]
				if root and root:IsA("BasePart") then
					if not i then
						i = icon(map.frame, "●", s * 0.7, Color3.fromHSV(q.UserId * 0.137 % 1, 0.7, 1))
						others[q] = i
					end
					local v, inside = map.project(root.Position)
					i.Position = UDim2.fromScale(v.X, v.Y)
					i.Visible = inside
				elseif i then
					i.Visible = false
				end
			end
		end
	end
end

function Minimap.start()
	local screen = Ui.screen("Minimap", 3)
	local touch = Ui.isTouch()
	local d = if touch then 150 else 210
	local holder = Ui.frame({ AnchorPoint = if touch then Vector2.new(0, 0) else Vector2.new(0, 1), Position = if touch then UDim2.new(0, 18, 0, 62) else UDim2.new(0, 24, 1, -24), Size = UDim2.fromOffset(d, d), BackgroundColor3 = C.ink, Corner = 20, Stroke = { C.cream, 4 }, Parent = screen.root })
	local small = Minimap.map(Vector2.new(d, d), false)
	small.frame.Parent = holder
	local smallMarkers = markers(small, false)
	local north = icon(holder, "N", 16, C.amber)
	north.Visible = true
	-- Tocar el minimapa abre el mapa grande
	Ui.make("TextButton", { Size = UDim2.fromScale(1, 1), BackgroundTransparency = 1, Text = "", ZIndex = 9, Parent = holder }).Activated:Connect(function()
		InputController.action:fire("map")
	end)

	-- Mapa grande
	local full = Ui.screen("FullMap", 20)
	local H = 520
	local panel = Ui.frame({ AnchorPoint = Vector2.new(0.5, 0.5), Position = UDim2.fromScale(0.5, 0.5), Size = UDim2.fromOffset(H + 300, H + 20), Corner = 20, Stroke = { C.line, 2 }, Parent = full.root })
	local bigHolder = Ui.box({ Position = UDim2.fromOffset(10, 10), Size = UDim2.fromOffset(H, H), Parent = panel })
	local big: Map? = nil
	local bigMarkers: (() -> ())? = nil
	local side = Ui.box({ Position = UDim2.fromOffset(H + 26, 16), Size = UDim2.new(0, 260, 1, -32), List = { "y", 5 }, Parent = panel })
	Ui.text("MAPA DE LA CIUDAD", 26, { Size = UDim2.new(1, 0, 0, 34), FontFace = Ui.TITLE, TextColor3 = C.amber, LayoutOrder = 1, Parent = side })
	for i, dist in CityLayout.DISTRICTS do
		local row = Ui.box({ Size = UDim2.new(1, 0, 0, 17), LayoutOrder = 1 + i, List = { "x", 10 }, Parent = side })
		Ui.frame({ Size = UDim2.fromOffset(13, 13), BackgroundColor3 = dist.color, Corner = 5, Parent = row })
		Ui.text(dist.name, 13, { Size = UDim2.new(1, -30, 1, 0), FontFace = Ui.BOLD, Parent = row })
	end
	Ui.text("🍕 Pizzería   🔔 Cliente   ▲ Tú\n🏠 Tus casas   🅿️ Tus garajes\n🏍️ Tu moto   ● Otros repartidores\nRojo: cortada · Naranja: atasco", 14, { Size = UDim2.new(1, 0, 0, 74), LayoutOrder = 20, TextColor3 = C.grey, Parent = side })
	local info = Ui.text("", 15, { Size = UDim2.new(1, 0, 0, 40), LayoutOrder = 21, FontFace = Ui.BOLD, Parent = side })
	local function close()
		if full.visible() then
			full.show(false)
			ClientState.modal = nil
		end
	end
	Ui.button("CERRAR", { Size = UDim2.new(1, 0, 0, 46), LayoutOrder = 30, Parent = side }, nil, close)
	InputController.action:connect(function(name)
		if name == "map" and ClientState.screen == "city" then
			if full.visible() then
				close()
			elseif not ClientState.modal then
				if not big then
					local m = Minimap.map(Vector2.new(H, H), false)
					m.frame.Parent = bigHolder
					m.update(Vector3.new(CityLayout.CENTER.x, 0, CityLayout.CENTER.z), 0, CityLayout.HALF * 2)
					for _, dist in CityLayout.DISTRICTS do
						local r = dist.rect
						local v = m.project(Vector3.new((r.x0 + r.x1) / 2, 0, (r.z0 + r.z1) / 2))
						Ui.text(dist.name, 10, { AnchorPoint = Vector2.new(0.5, 0.5), Position = UDim2.fromScale(v.X, v.Y), Size = if #dist.name > 13 then UDim2.fromOffset(80, 28) else UDim2.fromOffset(#dist.name * 7 + 10, 16), BackgroundColor3 = C.ink, BackgroundTransparency = 0.35, Corner = 6, TextXAlignment = Enum.TextXAlignment.Center, FontFace = Ui.BLACK, TextStrokeTransparency = 0.2, ZIndex = 4, Parent = m.frame })
					end
					big, bigMarkers = m, markers(m, true)
					GPSController.recalculated:fire() -- pinta la ruta actual en el mapa recién creado
				end
				ClientState.modal = "map"
				full.show(true)
			end
		end
	end)
	ClientState.screenChanged:connect(close)

	local span = 420
	RunService.PreRender:Connect(function(dt)
		local on = ClientState.screen == "city"
		if screen.visible() ~= on then
			screen.show(on)
		end
		if not on then
			return
		end
		local p, look = GPSController.position()
		if p then
			local yaw = math.atan2(-look.X, -look.Z)
			local ride = BikeController.ride
			local want = 380 + (if ride then math.abs(ride.state.speed) * 3 else 0)
			span += (want - span) * math.min(dt * 2, 1)
			small.update(p, yaw, span)
			smallMarkers()
			local nx, ny = math.sin(yaw), -math.cos(yaw)
			local edge = 0.46 / math.max(math.abs(nx), math.abs(ny))
			north.Position = UDim2.fromScale(0.5 + nx * edge, 0.5 + ny * edge)
		end
		if full.visible() and bigMarkers then
			bigMarkers()
			local t = GPSController.target
			info.Text = if t then `{t.label}\nQuedan {math.floor(GPSController.remaining)} m por carretera` else "Sin destino activo"
		end
	end)
end

return Minimap
