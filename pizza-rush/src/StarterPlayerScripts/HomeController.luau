--!strict
-- La casa en este cliente: la dibuja a partir del perfil y lleva el modo de decorar (cámara de
-- maqueta, fantasma verde o rojo, girar, cambiar color, mover y guardar). El servidor confirma cada cambio.
local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local RunService = game:GetService("RunService")
local UserInputService = game:GetService("UserInputService")
local Modules = ReplicatedStorage:WaitForChild("Modules")
local Estate = require(Modules.Game.Estate)
local HomeBuilder = require(Modules.Home.HomeBuilder)
local HomeCatalog = require(Modules.Home.HomeCatalog)
local HomeRules = require(Modules.Home.HomeRules)
local Kit = require(Modules.Util.Kit)
local Net = require(Modules.Game.Net)
local Signal = require(Modules.Util.Signal)
local CameraController = require(script.Parent.CameraController)
local ClientState = require(script.Parent.ClientState)
local SoundController = require(script.Parent.SoundController)

local HomeController = {}
local player = Players.LocalPlayer
local GREEN, RED = Color3.fromRGB(70, 230, 120), Color3.fromRGB(255, 70, 60)

HomeController.changed = Signal.new() -- algo que la interfaz debe repintar
HomeController.editing = false
HomeController.level = 1 -- planta que se decora (0 = jardín)
HomeController.held = nil :: HomeRules.Placement? -- mueble en la mano
HomeController.selected = nil :: number? -- número del mueble señalado
HomeController.valid = false
HomeController.reason = nil :: string?

local folder: Folder
local shell: Model? = nil
local shellKey = ""
local items: { [number]: { key: string, model: Model } } = {}
local ghost: { key: string, model: Model, pad: BasePart }? = nil
local mark: Highlight? = nil
local busy = false
local yaw, pitch, dist, fx, fz = 0.5, 0.95, 60, 0, 0

------------------------------------------------------------------ datos
function HomeController.house(): (Estate.House?, HomeRules.Home?)
	local id = player:GetAttribute("HomeId")
	local profile = ClientState.profile
	if type(id) ~= "string" or not profile then
		return nil, nil
	end
	return Estate.houseById[id], profile.homes and profile.homes[id]
end

function HomeController.origin(): CFrame
	return HomeRules.origin((player:GetAttribute("HomeSlot") or 1) :: number)
end

function HomeController.item(n: number?): HomeRules.Placement?
	local _, home = HomeController.house()
	for _, v in if home and n then home.items else {} do
		if v.n == n then
			return v
		end
	end
	return nil
end

-- Las casas guardadas en listas numéricas llegan igual que en el servidor
local function key(v: HomeRules.Placement): string
	return `{v.i}/{v.p}/{v.x}/{v.z}/{v.y or 0}/{v.r}/{v.c}`
end

------------------------------------------------------------------ dibujo
local function apply()
	-- Al decorar se quitan las plantas de encima y las paredes que tapan la vista
	local cutting = HomeController.editing and HomeController.level > 0
	local eye = Vector3.new(math.sin(yaw), 0, math.cos(yaw))
	local NORMAL = { s = Vector3.new(0, 0, -1), n = Vector3.new(0, 0, 1), e = Vector3.new(1, 0, 0), o = Vector3.new(-1, 0, 0) } :: { [string]: Vector3 }
	local function set(model: Instance, hidden: boolean)
		if model:GetAttribute("Hidden") ~= hidden then
			model:SetAttribute("Hidden", hidden)
			for _, d in model:GetDescendants() do
				if d:IsA("BasePart") then
					d.LocalTransparencyModifier = if hidden then 1 else 0
				elseif d:IsA("SurfaceGui") or d:IsA("Light") then
					d.Enabled = not hidden
				end
			end
		end
	end
	local built = shell
	for _, m in if built then built:GetChildren() else {} do
		local level, side = m:GetAttribute("Level") :: number, m:GetAttribute("Side") :: string?
		set(m, cutting and (level > HomeController.level or (level == HomeController.level and side ~= nil and NORMAL[side]:Dot(eye) > 0.12)))
	end
	for _, it in items do
		set(it.model, cutting and (it.model:GetAttribute("Level") :: number) > HomeController.level)
	end
end

local function clear()
	folder:ClearAllChildren()
	shell, shellKey, ghost, mark = nil, "", nil, nil
	table.clear(items)
end

-- Pone al día lo dibujado; solo rehace lo que ha cambiado
function HomeController.sync()
	local house, home = HomeController.house()
	if ClientState.screen ~= "home" or not house or not home then
		return
	end
	local origin = HomeController.origin()
	local parts = { house.id, tostring(home.floors), tostring(origin.Position) }
	for p = 1, home.floors do
		for _, slot in { "wall", "floor", "window" } do
			table.insert(parts, HomeRules.finish(home, slot, p).id)
		end
	end
	local want = table.concat(parts, "/")
	if want ~= shellKey then
		if shell then
			shell:Destroy()
		end
		shell, shellKey = HomeBuilder.shell(origin, house, home, folder), want
	end
	local seen: { [number]: boolean } = {}
	for _, v in home.items do
		local n = v.n :: number
		local held = HomeController.held
		if not (held and held.n == n) then
			seen[n] = true
			local old, k = items[n], key(v)
			if not old or old.key ~= k then
				if old then
					old.model:Destroy()
				end
				items[n] = { key = k, model = HomeBuilder.item(origin, house, v, folder) }
			end
		end
	end
	for n, it in items do
		if not seen[n] then
			it.model:Destroy()
			items[n] = nil
		end
	end
	if HomeController.selected and not items[HomeController.selected] then
		HomeController.selected = nil
	end
	apply()
end

-- El mueble en la mano, con su huella en verde o en rojo
local function refreshGhost()
	local v = HomeController.held
	local house, home = HomeController.house()
	if not v or not house or not home then
		if ghost then
			ghost.model:Destroy()
			ghost.pad:Destroy()
			ghost = nil
		end
	else
		local item = HomeCatalog.itemById[v.i]
		v.y = if item.mount == "top" then HomeRules.surfaceAt(home, v.p, v.x, v.z, v.n) else nil
		if v.y == 0 then
			v.y = nil
		end
		HomeController.valid, HomeController.reason = HomeRules.fits(house, home, v)
		local cf = HomeController.origin() * HomeBuilder.cframe(house, v)
		local k = `{v.i}/{v.c}`
		if not ghost or ghost.key ~= k then
			if ghost then
				ghost.model:Destroy()
				ghost.pad:Destroy()
			end
			local kit, model = Kit.model("Ghost", CFrame.new(), folder)
			item.build(kit, item.colors[v.c])
			model.WorldPivot = CFrame.new()
			for _, p in model:GetDescendants() do
				if p:IsA("BasePart") then
					p.CanCollide, p.CanQuery = false, false
				end
			end
			local pad = Kit.new(CFrame.new(), folder):deco(0, 0, 0, item.w, 0.12, item.d, GREEN, Enum.Material.Neon)
			pad.Transparency = 0.45
			ghost = { key = k, model = model, pad = pad }
		end
		local g = ghost :: any
		g.model:PivotTo(cf)
		g.pad.CFrame = cf - Vector3.new(0, cf.Y - HomeController.origin().Y - HomeBuilder.base(v.p) - 0.08 - (v.y or 0), 0)
		g.pad.Color = if HomeController.valid then GREEN else RED
	end
	-- Contorno del mueble señalado o del que se lleva en la mano
	local selected = HomeController.selected and items[HomeController.selected]
	local target = if ghost then ghost.model elseif selected then selected.model else nil
	if target and not mark then
		local h = Instance.new("Highlight")
		h.FillTransparency = 0.75
		h.OutlineTransparency = 0
		h.Parent = folder
		mark = h
	end
	if mark then
		mark.Enabled = target ~= nil
		mark.Adornee = target
		mark.FillColor = if not ghost then Color3.fromRGB(255, 200, 80) elseif HomeController.valid then GREEN else RED
		mark.OutlineColor = mark.FillColor
	end
	HomeController.changed:fire()
end

------------------------------------------------------------------ órdenes al servidor
local function ask(action: string, a: any?, b: any?, c: any?): boolean
	if busy then
		return false
	end
	busy = true
	local ok, done, reason = pcall(function()
		return Net.func("Home"):InvokeServer(action, a, b, c)
	end)
	busy = false
	if ok and done then
		if reason then
			ClientState.toast:fire(reason, "goal")
		end
		return true
	end
	ClientState.toast:fire(if ok and type(reason) == "string" then reason else "No se ha podido hacer: inténtalo otra vez", "warn")
	SoundController.play("fail")
	return false
end

function HomeController.enter(houseId: string): boolean
	return ask("enter", houseId)
end

function HomeController.leave(): boolean
	HomeController.setEditing(false)
	return ask("leave")
end

function HomeController.sleep(): boolean
	return ask("sleep")
end

function HomeController.setFinish(slot: string, id: string): boolean
	return ask("finish", slot, math.max(HomeController.level, 1), id)
end

function HomeController.addFloor(): boolean
	if ask("floor") then
		SoundController.play("buy")
		return true
	end
	return false
end

------------------------------------------------------------------ decorar
function HomeController.setLevel(p: number)
	local _, home = HomeController.house()
	HomeController.level = math.clamp(p, 0, if home then home.floors else 1)
	HomeController.selected = nil
	fx, fz = 0, 0
	local held = HomeController.held
	if held then
		held.p = HomeController.level
	end
	apply()
	refreshGhost()
end

function HomeController.setEditing(on: boolean)
	if HomeController.editing == on then
		return
	end
	local house = HomeController.house()
	HomeController.editing = on and house ~= nil
	HomeController.held, HomeController.selected = nil, nil
	ClientState.modal = if HomeController.editing then "decorar" else nil
	local character = player.Character
	local root = character and character:FindFirstChild("HumanoidRootPart")
	if root and root:IsA("BasePart") then
		root.Anchored = HomeController.editing -- las teclas mueven la cámara, no el personaje
		if HomeController.editing and house then
			local at = HomeController.origin():PointToObjectSpace(root.Position)
			-- Desde el jardín se empieza por la planta baja: el jardín está a un toque
			HomeController.level = if at.Z < -house.d / 2 then 1 else math.max(1, math.floor((at.Y + 2) / HomeCatalog.LEVEL_HEIGHT) + 1)
		end
	end
	if HomeController.editing and house then
		yaw, pitch, dist = math.pi - 0.45, 0.95, math.max(house.w, house.d) * 1.25 + 8
		HomeController.setLevel(HomeController.level)
		CameraController.setScene(function()
			local base = HomeBuilder.base(HomeController.level) + 2
			local z = if HomeController.level == 0 then -house.d / 2 - HomeRules.GARDEN / 2 else 0
			local focus = HomeController.origin() * Vector3.new(fx, base, z + fz)
			local eye = focus + CFrame.Angles(0, yaw, 0) * CFrame.Angles(-pitch, 0, 0) * Vector3.new(0, 0, dist)
			return CFrame.lookAt(eye, focus), 50
		end)
	else
		CameraController.setScene(nil)
		apply()
		refreshGhost()
	end
	HomeController.changed:fire()
end

local function bounds(house: Estate.House): (number, number)
	return house.w / 2, (if HomeController.level == 0 then HomeRules.GARDEN else house.d) / 2
end

-- Lleva el mueble a un punto de la planta, dentro de la casa y arrimado a la pared si toca
function HomeController.moveTo(x: number, z: number)
	local v = HomeController.held
	local house = HomeController.house()
	if not v or not house then
		return
	end
	local item = HomeCatalog.itemById[v.i]
	local W, D = bounds(house)
	if item.mount == "wall" and v.p > 0 then
		-- La pared más cercana decide el giro
		local gap = { { W - x, 3 }, { W + x, 1 }, { D - z, 0 }, { D + z, 2 } }
		table.sort(gap, function(a: { number }, b: { number }): boolean
			return a[1] < b[1]
		end)
		if gap[1][1] < 4 then
			v.r = gap[1][2]
			x = if v.r == 3 then W elseif v.r == 1 then -W else x
			z = if v.r == 0 then D elseif v.r == 2 then -D else z
		end
	end
	local r = HomeRules.rect(item, 0, 0, v.r)
	-- Rejilla de medio stud, sin salirse
	local function snap(n: number, half: number, limit: number): number
		local top = math.floor((limit - half) * 2 + 1e-3) / 2
		return math.clamp(math.round(n * 2) / 2, -top, top)
	end
	v.x, v.z = snap(x, r.x1, W), snap(z, r.z1, D)
	refreshGhost()
end

-- Coge del catálogo (o del trastero) un mueble nuevo
function HomeController.pick(id: string)
	local item = HomeCatalog.itemById[id]
	if not HomeController.editing or not item then
		return
	end
	if HomeController.held then
		HomeController.cancel()
	end
	if HomeController.level == 0 and (item.mount == "wall" or item.mount == "ceiling") then
		HomeController.setLevel(1)
	end
	HomeController.selected = nil
	HomeController.held = { i = id, p = HomeController.level, x = 0, z = 0, r = 0, c = 1 }
	HomeController.moveTo(fx, fz)
	-- Si el centro está ocupado, se ofrece el hueco libre más cercano
	local v = HomeController.held
	local house = HomeController.house()
	if v and house and not HomeController.valid then
		local W, D = bounds(house)
		for radius = 2, math.max(W, D) * 2, 2 do
			for step = 0, 11 do
				local a = step / 12 * 2 * math.pi
				HomeController.moveTo(fx + math.cos(a) * radius, fz + math.sin(a) * radius)
				if HomeController.valid then
					return
				end
			end
		end
	end
end

-- Coge un mueble ya puesto para cambiarlo de sitio
function HomeController.grab(n: number?)
	local v = HomeController.item(n)
	if v and HomeController.editing then
		HomeController.held, HomeController.selected = table.clone(v), nil
		HomeController.sync()
		refreshGhost()
	end
end

function HomeController.select(n: number?)
	HomeController.selected = n
	refreshGhost()
end

function HomeController.cancel()
	HomeController.held = nil
	HomeController.sync()
	refreshGhost()
end

-- Confirma el sitio: compra y coloca, o mueve
function HomeController.confirm(): boolean
	local v = HomeController.held
	if not v then
		return false
	end
	if not HomeController.valid then
		ClientState.toast:fire(HomeController.reason or "Ahí no cabe", "warn")
		SoundController.play("fail")
		return false
	end
	local new = table.clone(v)
	local ok = if new.n then ask("move", new.n, new) else ask("place", new)
	if ok then
		SoundController.play("wrench")
		HomeController.held = nil
		if new.n then
			-- Hasta que llegue el perfil nuevo se enseña ya en su sitio
			local old = HomeController.item(new.n)
			if old then
				old.p, old.x, old.z, old.y, old.r, old.c = new.p, new.x, new.z, new.y, new.r, new.c
			end
		end
		HomeController.sync()
		refreshGhost()
	end
	return ok
end

-- Girar y colorear: lo que se lleva en la mano, o el mueble señalado
local function change(fn: (HomeRules.Placement) -> ())
	local held = HomeController.held
	if held then
		fn(held)
		HomeController.moveTo(held.x, held.z)
		return
	end
	local v = HomeController.item(HomeController.selected)
	if v then
		local new = table.clone(v)
		fn(new)
		if ask("move", v.n, new) then
			v.r, v.c = new.r, new.c
			HomeController.sync()
			refreshGhost()
		end
	end
end

function HomeController.rotate()
	change(function(v)
		v.r = (v.r + 1) % 4
	end)
end

function HomeController.paint(c: number)
	change(function(v)
		v.c = c
	end)
end

function HomeController.store()
	local n = HomeController.selected or (HomeController.held and HomeController.held.n)
	if HomeController.held and not n then
		HomeController.cancel()
	elseif n and ask("store", n) then
		HomeController.held, HomeController.selected = nil, nil
		HomeController.sync()
		refreshGhost()
	end
end

------------------------------------------------------------------ puntero
local function pointer(x: number, y: number): (Vector3, Vector3)
	local ray = workspace.CurrentCamera:ViewportPointToRay(x, y)
	local origin = HomeController.origin()
	local from: Vector3 = origin:PointToObjectSpace(ray.Origin)
	local dir: Vector3 = origin:VectorToObjectSpace(ray.Direction)
	return from, dir
end

local function offset(house: Estate.House): number
	return if HomeController.level == 0 then -house.d / 2 - 1 - HomeRules.GARDEN / 2 else 0
end

-- Punto de la planta que hay bajo el puntero
function HomeController.floorPoint(x: number, y: number): (number?, number?)
	local house = HomeController.house()
	if not house then
		return nil, nil
	end
	local from, dir = pointer(x, y)
	if dir.Y > -0.02 then
		return nil, nil
	end
	local t = (HomeBuilder.base(HomeController.level) - from.Y) / dir.Y
	local hit = from + dir * t
	return hit.X, hit.Z - offset(house)
end

-- Mueble bajo el puntero: se cruza el rayo con la caja de cada uno
function HomeController.itemAt(x: number, y: number): number?
	local house, home = HomeController.house()
	if not house or not home then
		return nil
	end
	local from, dir = pointer(x, y)
	local best: number, found: number = math.huge, -1
	for _, v in home.items do
		local item = HomeCatalog.itemById[v.i]
		if v.p == HomeController.level and item then
			local r = HomeRules.rect(item, 0, 0, v.r)
			local at = HomeBuilder.cframe(house, v).Position
			local low = if item.mount == "ceiling" then -item.h else 0
			local lo = at + Vector3.new(r.x0, low, r.z0)
			local hi = at + Vector3.new(r.x1, low + math.max(item.h, 0.4), r.z1)
			local t0: number, t1: number = 0, math.huge
			for _, axis in { "X", "Y", "Z" } do
				local o, d, a, b = (from :: any)[axis], (dir :: any)[axis], (lo :: any)[axis], (hi :: any)[axis]
				if math.abs(d) < 1e-6 then
					if o < a or o > b then
						t1 = -1
					end
				else
					local p, q = (a - o) / d, (b - o) / d
					t0, t1 = math.max(t0, math.min(p, q)), math.min(t1, math.max(p, q))
				end
			end
			-- Las alfombras quedan por debajo de todo lo demás
			local score: any = t0 + (if item.mount == "rug" then 1000 else 0)
			if (t0 :: number) <= (t1 :: number) and score < best then
				best = score
				found = v.n :: number
			end
		end
	end
	return if found >= 0 then found else nil
end

function HomeController.hover(x: number, y: number)
	if HomeController.held then
		local px, pz = HomeController.floorPoint(x, y)
		if px and pz then
			HomeController.moveTo(px, pz)
		end
	end
end

-- Clic de ratón: suelta lo que se lleva o señala un mueble
function HomeController.click(x: number, y: number)
	if HomeController.held then
		HomeController.hover(x, y)
		HomeController.confirm()
	else
		HomeController.select(HomeController.itemAt(x, y))
	end
end

-- Toque: con un mueble en la mano solo lo coloca ahí; se confirma con el botón
function HomeController.tap(x: number, y: number)
	if HomeController.held then
		HomeController.hover(x, y)
	else
		HomeController.select(HomeController.itemAt(x, y))
	end
end

function HomeController.orbit(dx: number, dy: number)
	yaw -= dx * 0.006
	pitch = math.clamp(pitch + dy * 0.005, 0.35, 1.5)
	apply()
end

function HomeController.zoom(amount: number)
	dist = math.clamp(dist * (1 + amount), 16, 140)
end

function HomeController.pan(right: number, forward: number)
	local house = HomeController.house()
	if house then
		local W, D = bounds(house)
		local move = CFrame.Angles(0, yaw, 0) * Vector3.new(right, 0, -forward)
		fx, fz = math.clamp(fx + move.X, -W, W), math.clamp(fz + move.Z, -D, D)
	end
end

------------------------------------------------------------------ a pie
-- Lo que se puede hacer donde está el personaje
function HomeController.action(p: Vector3): { id: string, label: string, hint: string? }?
	local house, home = HomeController.house()
	if not house or not home then
		return nil
	end
	local at = HomeController.origin():PointToObjectSpace(p)
	for _, v in home.items do
		if HomeCatalog.itemById[v.i].sleep and (HomeBuilder.cframe(house, v).Position - at).Magnitude < 8 then
			return { id = "sleep", label = "DORMIR", hint = "Mañana, más propinas" }
		end
	end
	if at.Z < -house.d / 2 - HomeRules.GARDEN + 3 then
		return { id = "leavehome", label = "SALIR DE CASA" }
	end
	return nil
end

function HomeController.start()
	folder = Instance.new("Folder")
	folder.Name = "ClientHome"
	folder.Parent = workspace
	ClientState.profileChanged:connect(function()
		HomeController.sync()
		if HomeController.editing then
			refreshGhost()
		end
	end)
	ClientState.screenChanged:connect(function(screen: string)
		if screen == "home" then
			HomeController.sync()
		else
			HomeController.setEditing(false)
			clear()
		end
		HomeController.changed:fire()
	end)

	local fingers: { [InputObject]: { from: Vector3, moved: boolean } } = {}
	local pinch = 0
	UserInputService.InputBegan:Connect(function(input, processed)
		if not HomeController.editing or processed then
			return
		end
		if input.UserInputType == Enum.UserInputType.MouseButton1 then
			HomeController.click(input.Position.X, input.Position.Y)
		elseif input.UserInputType == Enum.UserInputType.Touch then
			fingers[input] = { from = input.Position, moved = false }
			pinch = 0
		elseif input.KeyCode == Enum.KeyCode.R then
			HomeController.rotate()
		elseif input.KeyCode == Enum.KeyCode.X or input.KeyCode == Enum.KeyCode.Delete then
			HomeController.store()
		elseif input.KeyCode == Enum.KeyCode.G then
			HomeController.grab(HomeController.selected)
		end
	end)
	UserInputService.InputChanged:Connect(function(input, processed)
		if not HomeController.editing then
			return
		end
		if input.UserInputType == Enum.UserInputType.MouseMovement then
			if UserInputService:IsMouseButtonPressed(Enum.UserInputType.MouseButton2) then
				HomeController.orbit(input.Delta.X, input.Delta.Y)
			elseif not processed then
				HomeController.hover(input.Position.X, input.Position.Y)
			end
		elseif input.UserInputType == Enum.UserInputType.MouseWheel and not processed then
			HomeController.zoom(-input.Position.Z * 0.1)
		elseif fingers[input] then
			local f = fingers[input]
			if (input.Position - f.from).Magnitude > 12 then
				f.moved = true
			end
			local other: InputObject? = nil
			for i in fingers do
				if i ~= input then
					other = i
				end
			end
			if other then
				local gap = (other.Position - input.Position).Magnitude
				if pinch > 0 then
					HomeController.zoom((pinch - gap) / 260)
				end
				pinch = gap
				f.moved = true
			elseif f.moved then
				if HomeController.held then
					HomeController.hover(input.Position.X, input.Position.Y)
				else
					HomeController.orbit(input.Delta.X, input.Delta.Y)
				end
			end
		end
	end)
	UserInputService.InputEnded:Connect(function(input)
		local f = fingers[input]
		if f then
			fingers[input] = nil
			pinch = 0
			if not f.moved and HomeController.editing then
				HomeController.tap(input.Position.X, input.Position.Y)
			end
		end
	end)
	RunService.PreRender:Connect(function(dt)
		if HomeController.editing and not UserInputService:GetFocusedTextBox() then
			local K = Enum.KeyCode
			local function down(a: Enum.KeyCode, b: Enum.KeyCode): number
				return if UserInputService:IsKeyDown(a) or UserInputService:IsKeyDown(b) then dt * 30 else 0
			end
			local x, y = down(K.D, K.Right) - down(K.A, K.Left), down(K.W, K.Up) - down(K.S, K.Down)
			if x ~= 0 or y ~= 0 then
				HomeController.pan(x, y)
			end
		end
	end)
end

return HomeController
