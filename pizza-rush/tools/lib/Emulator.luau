-- Emulador mínimo del motor de Roblox sobre Lune.
-- Ejecuta el código real de servidor y cliente del juego con reloj virtual: instancias, señales,
-- remotos, DataStore, físicas por raycast... Las propiedades se validan contra la base de
-- reflexión oficial, de modo que un nombre o un tipo mal escrito falla igual que en Studio.
-- NO sustituye a probar en Studio: no simula el motor de físicas ni el renderizado.
local roblox = require("@lune/roblox")
local luau = require("@lune/luau")
local serde = require("@lune/serde")

local Vector3, CFrame, Color3, Enum = roblox.Vector3, roblox.CFrame, roblox.Color3, roblox.Enum
local db = roblox.getReflectionDatabase()
-- Miembros que Roblox niega a los scripts del juego (sí a Studio): ver tools/restricted.py
local Restricted = require("./Restricted")

-- CFrame.lookAt de Lune 0.10 devuelve la rotación invertida; se rehace como en el motor real.
do
	local native = CFrame
	local patched = {}
	function patched.lookAlong(at, direction, up)
		local back = -direction.Unit
		up = up or Vector3.yAxis
		local right = up:Cross(back)
		if right.Magnitude < 1e-4 then
			right = Vector3.xAxis
		end
		right = right.Unit
		return native.fromMatrix(at, right, back:Cross(right), back)
	end
	function patched.lookAt(at, target, up)
		local d = target - at
		if d.Magnitude < 1e-6 then
			return native.new(at)
		end
		return patched.lookAlong(at, d, up)
	end
	function patched.new(...)
		local a, b = ...
		if typeof(a) == "Vector3" and typeof(b) == "Vector3" then
			return patched.lookAt(a, b)
		end
		return native.new(...)
	end
	CFrame = setmetatable(patched, { __index = native })
end

local Emulator = {}

function Emulator.new(options)
	options = options or {}
	local emu = {
		now = 0,
		errors = {},
		warnings = {},
		context = nil,
		studio = options.studio == true,
		epoch = 1.8e9,
		CFrame = CFrame,
	}

	------------------------------------------------------------------ planificador
	local queue = {}
	local threadContext = setmetatable({}, { __mode = "k" })
	local cancelled = setmetatable({}, { __mode = "k" })
	local seq = 0

	local function report(err, co)
		local text = tostring(err)
		if co then
			text ..= "\n" .. debug.traceback(co)
		end
		table.insert(emu.errors, text)
		if options.verbose ~= false then
			print("[emu:error] " .. text)
		end
		-- Un fallo repetido en cada fotograma no aporta nada: se corta la ejecución
		if #emu.errors > (options.maxErrors or 12) then
			print("demasiados errores: se detiene la prueba")
			require("@lune/process").exit(1)
		end
	end

	local function resume(co, ...)
		if cancelled[co] or coroutine.status(co) ~= "suspended" then
			return
		end
		local previous = emu.context
		emu.context = threadContext[co] or previous
		local ok, err = coroutine.resume(co, ...)
		emu.context = previous
		if not ok then
			report(err, co)
		end
	end

	local function schedule(at, co, args)
		seq += 1
		table.insert(queue, { at = at, seq = seq, co = co, args = args or {} })
	end

	local function toThread(fnOrThread)
		local co = if type(fnOrThread) == "thread" then fnOrThread else coroutine.create(fnOrThread)
		threadContext[co] = threadContext[co] or emu.context
		return co
	end

	local task = {}
	function task.spawn(fn, ...)
		local co = toThread(fn)
		resume(co, ...)
		return co
	end
	function task.defer(fn, ...)
		local co = toThread(fn)
		schedule(emu.now, co, { ... })
		return co
	end
	function task.delay(t, fn, ...)
		local co = toThread(fn)
		schedule(emu.now + math.max(t or 0, 0), co, { ... })
		return co
	end
	function task.wait(t)
		local co = coroutine.running()
		local start = emu.now
		threadContext[co] = threadContext[co] or emu.context
		schedule(emu.now + math.max(t or 0, 1 / 60), co, {})
		coroutine.yield()
		return emu.now - start
	end
	function task.cancel(co)
		cancelled[co] = true
	end
	function task.synchronize() end
	function task.desynchronize() end
	emu.task = task

	local function runDue()
		for _ = 1, 50 do
			local due, keep = {}, {}
			for _, item in queue do
				table.insert(if item.at <= emu.now + 1e-9 then due else keep, item)
			end
			if #due == 0 then
				return
			end
			queue = keep
			table.sort(due, function(a, b)
				return if a.at == b.at then a.seq < b.seq else a.at < b.at
			end)
			for _, item in due do
				resume(item.co, table.unpack(item.args))
			end
		end
	end

	------------------------------------------------------------------ señales
	local Signal = {}
	Signal.__index = Signal
	Signal.__type = "RBXScriptSignal"
	local function newSignal()
		return setmetatable({ handlers = {} }, Signal)
	end
	function Signal:Connect(fn)
		assert(type(fn) == "function", "Connect espera una función")
		local handler = { fn = fn, context = emu.context, Connected = true }
		table.insert(self.handlers, handler)
		function handler.Disconnect()
			handler.Connected = false
			local i = table.find(self.handlers, handler)
			if i then
				table.remove(self.handlers, i)
			end
		end
		return handler
	end
	Signal.ConnectParallel = Signal.Connect
	function Signal:Once(fn)
		local c
		c = self:Connect(function(...)
			c:Disconnect()
			fn(...)
		end)
		return c
	end
	function Signal:Wait()
		local co = coroutine.running()
		local c
		c = self:Connect(function(...)
			c:Disconnect()
			resume(co, ...)
		end)
		return coroutine.yield()
	end
	function Signal:Fire(...)
		for _, h in table.clone(self.handlers) do
			if h.Connected then
				local co = coroutine.create(h.fn)
				threadContext[co] = h.context
				resume(co, ...)
			end
		end
	end
	emu.newSignal = newSignal

	------------------------------------------------------------------ instancias
	local isaCache = {}
	local function classIsA(class, target)
		local key = class .. ">" .. target
		if isaCache[key] ~= nil then
			return isaCache[key]
		end
		local c = class
		while c do
			if c == target then
				isaCache[key] = true
				return true
			end
			local info = db:GetClass(c)
			c = info and info.Superclass
		end
		isaCache[key] = false
		return false
	end

	local propCache, defaultCache = {}, {}
	local EXTRA = { -- propiedades no serializables o más nuevas que la base de reflexión
		BasePart = { AssemblyLinearVelocity = Vector3.zero, AssemblyAngularVelocity = Vector3.zero, AssemblyMass = 1, AssemblyRootPart = false, Mass = 1, ExtentsCFrame = false, CurrentPhysicalProperties = false },
		UICorner = { TopLeftRadius = false, TopRightRadius = false, BottomLeftRadius = false, BottomRightRadius = false },
		GuiObject = { AbsoluteSize = roblox.Vector2.new(1280, 720), AbsolutePosition = roblox.Vector2.new(0, 0), AbsoluteRotation = 0 },
		LayerCollector = { AbsoluteSize = roblox.Vector2.new(1280, 720), AbsolutePosition = roblox.Vector2.new(0, 0) },
		UIListLayout = { AbsoluteContentSize = roblox.Vector2.new(0, 0) },
		UIGridLayout = { AbsoluteContentSize = roblox.Vector2.new(0, 0) },
		TextLabel = { TextBounds = roblox.Vector2.new(50, 20), TextFits = true },
		TextButton = { TextBounds = roblox.Vector2.new(50, 20), TextFits = true },
		ScrollingFrame = { AbsoluteCanvasSize = roblox.Vector2.new(0, 0), AbsoluteWindowSize = roblox.Vector2.new(0, 0) },
		Camera = { ViewportSize = roblox.Vector2.new(1280, 720) },
		Humanoid = { Health = 100, MoveDirection = Vector3.zero, SeatPart = false, Sit = false, FloorMaterial = Enum.Material.Air },
		Sound = { IsPlaying = false, TimeLength = 1, IsLoaded = true, PlaybackLoudness = 0 },
		Player = { Character = false, UserId = 0, DisplayName = "", AccountAge = 0, LocaleId = "es-es" },
		Players = { LocalPlayer = false },
		Workspace = { DistributedGameTime = 0, Terrain = false, CurrentCamera = false },
		Seat = { Occupant = false },
		VehicleSeat = { Occupant = false },
		Motor6D = { Transform = CFrame.new() },
		AnimationConstraint = { Transform = CFrame.new() },
		DataModel = { PlaceId = 0, JobId = "emu", GameId = 0, PrivateServerId = "", PlaceVersion = 1 },
		UserInputService = { TouchEnabled = false, KeyboardEnabled = true, MouseEnabled = true, GamepadEnabled = false },
		GuiService = { ReducedMotionEnabled = false },
		ParticleEmitter = {},
	}
	local function propInfo(class, name)
		local cache = propCache[class]
		if not cache then
			cache = {}
			propCache[class] = cache
		end
		if cache[name] ~= nil then
			return cache[name]
		end
		local c = class
		while c do
			if EXTRA[c] and EXTRA[c][name] ~= nil then
				cache[name] = { extra = true, default = EXTRA[c][name] or nil }
				return cache[name]
			end
			local info = db:GetClass(c)
			if not info then
				break
			end
			local p = info.Properties[name]
			if p then
				cache[name] = { kind = tostring(p.Datatype) }
				return cache[name]
			end
			c = info.Superclass
		end
		cache[name] = false
		return false
	end
	local function defaults(class)
		local d = defaultCache[class]
		if not d then
			local info = db:GetClass(class)
			d = {}
			for k, v in info.DefaultProperties do
				d[k] = v
			end
			defaultCache[class] = d
		end
		return d
	end

	local Instance = {}
	local methods, getters, setters = {}, {}, {}
	local signalsOf = {
		Instance = { "ChildAdded", "ChildRemoved", "DescendantAdded", "DescendantRemoving", "Destroying", "AncestryChanged", "Changed", "AttributeChanged" },
		BasePart = { "Touched", "TouchEnded" },
		RemoteEvent = { "OnServerEvent", "OnClientEvent" },
		UnreliableRemoteEvent = { "OnServerEvent", "OnClientEvent" },
		BindableEvent = { "Event" },
		Players = { "PlayerAdded", "PlayerRemoving" },
		Player = { "CharacterAdded", "CharacterRemoving", "Chatted", "Idled" },
		RunService = { "Heartbeat", "Stepped", "RenderStepped", "PreSimulation", "PostSimulation", "PreRender", "PreAnimation" },
		Humanoid = { "Died", "Seated", "StateChanged", "Running", "Jumping", "HealthChanged" },
		ProximityPrompt = { "Triggered", "TriggerEnded", "PromptShown", "PromptHidden", "PromptButtonHoldBegan", "PromptButtonHoldEnded" },
		ProximityPromptService = { "PromptTriggered", "PromptShown", "PromptHidden", "PromptButtonHoldBegan", "PromptButtonHoldEnded" },
		GuiObject = { "MouseEnter", "MouseLeave", "InputBegan", "InputEnded", "InputChanged", "TouchTap" },
		GuiButton = { "Activated", "MouseButton1Click", "MouseButton1Down", "MouseButton1Up" },
		UserInputService = { "InputBegan", "InputEnded", "InputChanged", "LastInputTypeChanged", "JumpRequest", "TouchTap", "WindowFocusReleased" },
		TextBox = { "FocusLost", "Focused" },
		Tween = { "Completed" },
		Sound = { "Ended", "Loaded" },
		GuiService = { "MenuOpened", "MenuClosed" },
	}
	local signalCache = {}
	local function isSignal(class, name)
		local key = class .. "." .. name
		if signalCache[key] == nil then
			local found = false
			local c = class
			while c and not found do
				found = signalsOf[c] ~= nil and table.find(signalsOf[c], name) ~= nil
				c = db:GetClass(c) and db:GetClass(c).Superclass
			end
			signalCache[key] = found
		end
		return signalCache[key]
	end

	local tags = {}
	local tagAdded, tagRemoved = {}, {}
	local inTree -- función

	local function lookup(tbl, class, name)
		local c = class
		while c do
			local set = tbl[c]
			if set and set[name] ~= nil then
				return set[name]
			end
			c = db:GetClass(c) and db:GetClass(c).Superclass
		end
		return nil
	end

	local meta = {}
	meta.__type = "Instance"
	meta.__tostring = function(self)
		return rawget(self, "_").props.Name
	end
	meta.__index = function(self, name)
		local d = rawget(self, "_")
		local getter = lookup(getters, d.class, name)
		if getter then
			return getter(self, d)
		end
		local value = d.props[name]
		if value ~= nil then
			return value
		end
		local method = lookup(methods, d.class, name)
		if method then
			return method
		end
		if isSignal(d.class, name) then
			d.signals[name] = d.signals[name] or newSignal()
			return d.signals[name]
		end
		local info = propInfo(d.class, name)
		if info then
			if info.extra then
				return info.default
			end
			local value = defaults(d.class)[name]
			if value == nil and classIsA(d.class, "BasePart") then
				value = defaults("Part")[name]
				if value == nil and name == "Material" then
					value = Enum.Material.Plastic
				end
			end
			return value
		end
		for _, child in d.children do
			if child.Name == name then
				return child
			end
		end
		error(`{name} is not a valid member of {d.class} "{self:GetFullName()}"`, 2)
	end

	local EXPECT = { Vector3 = "Vector3", Vector2 = "Vector2", CFrame = "CFrame", Color3 = "Color3", Color3uint8 = "Color3", UDim2 = "UDim2", UDim = "UDim", Bool = "boolean", String = "string", Float32 = "number", Float64 = "number", Int32 = "number", Int64 = "number", ColorSequence = "ColorSequence", NumberSequence = "NumberSequence", NumberRange = "NumberRange", Font = "Font" }
	local function typeOf(v)
		local m = type(v) == "table" and getmetatable(v)
		if type(m) == "table" and m.__type then
			return m.__type
		end
		return typeof(v)
	end
	emu.typeof = typeOf

	meta.__newindex = function(self, name, value)
		local d = rawget(self, "_")
		if emu.context and not options.plugin and lookup(Restricted, d.class, name) then
			error(`The current thread cannot write '{name}' of {d.class} (lacking capability Plugin)`, 2)
		end
		local setter = lookup(setters, d.class, name)
		if setter then
			setter(self, d, value)
		else
			local info = propInfo(d.class, name)
			if not info then
				error(`{name} is not a valid member of {d.class} "{self:GetFullName()}"`, 2)
			end
			if info.kind then
				local expected = info.kind:match("Value%((%w+)%)") or info.kind:match("(%w+)%)?$")
				local want = expected and EXPECT[expected]
				local got = typeOf(value)
				if want and got ~= want and not (want == "string" and got == "number") then
					error(`{d.class}.{name}: se esperaba {want} y llegó {got}`, 2)
				end
				if info.kind:find("Enum") and got ~= "EnumItem" and got ~= "string" then
					error(`{d.class}.{name}: se esperaba un Enum y llegó {got}`, 2)
				end
			end
			if d.props[name] == value and value ~= nil then
				return
			end
			d.props[name] = value
			if d.class == "WeldConstraint" and d.props.Part0 and d.props.Part1 then
				-- Como en Roblox: la soldadura recuerda la posición relativa del momento de crearla
				d.offset = d.props.Part0.CFrame:ToObjectSpace(d.props.Part1.CFrame)
			end
		end
		if d.changed and d.changed[name] then
			d.changed[name]:Fire()
		end
		if d.signals.Changed then
			-- En los objetos *Value, Changed entrega el valor nuevo y no el nombre de la propiedad
			if d.class:sub(-5) ~= "Value" then
				d.signals.Changed:Fire(name)
			elseif name == "Value" then
				d.signals.Changed:Fire(value)
			end
		end
	end

	local function create(class)
		if not db:GetClass(class) then
			error(`Unable to create an Instance of type "{class}"`, 3)
		end
		return setmetatable({ _ = { class = class, props = { Name = class }, children = {}, attrs = {}, signals = {}, tags = {} } }, meta)
	end
	emu.create = create
	function Instance.new(class, parent)
		local inst = create(class)
		if parent then
			inst.Parent = parent
		end
		return inst
	end

	local function data(inst)
		return rawget(inst, "_")
	end
	emu.data = data

	methods.Instance, getters.Instance, setters.Instance = {}, {}, {}
	local I = methods.Instance
	getters.Instance.ClassName = function(_, d)
		return d.class
	end
	getters.Instance.Parent = function(_, d)
		return d.parent
	end

	local function eachDescendant(inst, fn)
		for _, c in data(inst).children do
			fn(c)
			eachDescendant(c, fn)
		end
	end
	local function fireTag(inst, tag, added)
		local set = if added then tagAdded else tagRemoved
		if set[tag] then
			set[tag]:Fire(inst)
		end
	end
	setters.Instance.Parent = function(self, d, parent)
		if d.destroyed and parent ~= nil then
			error("The Parent property of " .. d.props.Name .. " is locked", 3)
		end
		local old = d.parent
		if old == parent then
			return
		end
		local wasIn = inTree(self)
		if old then
			local list = data(old).children
			local i = table.find(list, self)
			if i then
				table.remove(list, i)
			end
			if data(old).signals.ChildRemoved then
				data(old).signals.ChildRemoved:Fire(self)
			end
		end
		d.parent = parent
		if parent then
			table.insert(data(parent).children, self)
			if data(parent).signals.ChildAdded then
				data(parent).signals.ChildAdded:Fire(self)
			end
			local a = parent
			while a do
				if data(a).signals.DescendantAdded then
					data(a).signals.DescendantAdded:Fire(self)
				end
				a = data(a).parent
			end
		end
		local isIn = inTree(self)
		if wasIn ~= isIn then
			local function notify(inst)
				for tag in data(inst).tags do
					fireTag(inst, tag, isIn)
				end
			end
			notify(self)
			eachDescendant(self, notify)
		end
		if d.signals.AncestryChanged then
			d.signals.AncestryChanged:Fire(self, parent)
		end
		emu.partsDirty = true
	end

	function I:GetChildren()
		return table.clone(data(self).children)
	end
	function I:GetDescendants()
		local out = {}
		eachDescendant(self, function(c)
			table.insert(out, c)
		end)
		return out
	end
	function I:FindFirstChild(name, recursive)
		for _, c in data(self).children do
			if data(c).props.Name == name then
				return c
			end
		end
		if recursive then
			for _, c in data(self).children do
				local f = c:FindFirstChild(name, true)
				if f then
					return f
				end
			end
		end
		return nil
	end
	function I:WaitForChild(name, timeout)
		local start = emu.now
		while true do
			local c = self:FindFirstChild(name)
			if c then
				return c
			end
			if emu.now - start > (timeout or 30) then
				if not timeout then
					error("Infinite yield possible on " .. self:GetFullName() .. ":WaitForChild(" .. name .. ")")
				end
				return nil
			end
			task.wait()
		end
	end
	function I:FindFirstChildOfClass(class)
		for _, c in data(self).children do
			if data(c).class == class then
				return c
			end
		end
		return nil
	end
	function I:FindFirstChildWhichIsA(class, recursive)
		for _, c in data(self).children do
			if classIsA(data(c).class, class) then
				return c
			end
			if recursive then
				local f = c:FindFirstChildWhichIsA(class, true)
				if f then
					return f
				end
			end
		end
		return nil
	end
	function I:FindFirstAncestorOfClass(class)
		local p = data(self).parent
		while p and data(p).class ~= class do
			p = data(p).parent
		end
		return p
	end
	function I:FindFirstAncestorWhichIsA(class)
		local p = data(self).parent
		while p and not classIsA(data(p).class, class) do
			p = data(p).parent
		end
		return p
	end
	function I:FindFirstAncestor(name)
		local p = data(self).parent
		while p and p.Name ~= name do
			p = data(p).parent
		end
		return p
	end
	function I:IsA(class)
		return classIsA(data(self).class, class)
	end
	function I:IsDescendantOf(other)
		local p = data(self).parent
		while p do
			if p == other then
				return true
			end
			p = data(p).parent
		end
		return other == nil
	end
	function I:IsAncestorOf(other)
		return other:IsDescendantOf(self)
	end
	function I:GetFullName()
		local names = { data(self).props.Name }
		local p = data(self).parent
		while p and data(p).class ~= "DataModel" do
			table.insert(names, 1, data(p).props.Name)
			p = data(p).parent
		end
		return table.concat(names, ".")
	end
	function I:Destroy()
		local d = data(self)
		if d.destroyed then
			return
		end
		if d.signals.Destroying then
			d.signals.Destroying:Fire()
		end
		self.Parent = nil
		d.destroyed = true
		for _, c in table.clone(d.children) do
			c:Destroy()
		end
		for _, s in d.signals do
			s.handlers = {}
		end
	end
	function I:ClearAllChildren()
		for _, c in table.clone(data(self).children) do
			c:Destroy()
		end
	end
	function I:Clone()
		local map = {}
		local function copy(inst)
			local n = create(data(inst).class)
			map[inst] = n
			for k, v in data(inst).props do
				data(n).props[k] = v
			end
			data(n).attrs, data(n).mesh = table.clone(data(inst).attrs), data(inst).mesh
			data(n).tags = table.clone(data(inst).tags)
			for _, c in data(inst).children do
				copy(c).Parent = n
			end
			return n
		end
		local root = copy(self)
		for _, n in map do
			for k, v in data(n).props do
				if map[v] then
					data(n).props[k] = map[v]
				end
			end
		end
		return root
	end
	function I:SetAttribute(name, value)
		assert(type(name) == "string" and name:match("^[%w_]+$"), "nombre de atributo no válido: " .. tostring(name))
		local t = typeOf(value)
		assert(t == "nil" or table.find({ "string", "number", "boolean", "Vector3", "CFrame", "Color3", "Vector2", "UDim2", "NumberRange", "EnumItem", "ColorSequence" }, t), "tipo de atributo no admitido: " .. t)
		local d = data(self)
		if d.attrs[name] == value then
			return
		end
		d.attrs[name] = value
		if d.signals.AttributeChanged then
			d.signals.AttributeChanged:Fire(name)
		end
		if d.attrSignals and d.attrSignals[name] then
			d.attrSignals[name]:Fire()
		end
	end
	function I:GetAttribute(name)
		return data(self).attrs[name]
	end
	function I:GetAttributes()
		return table.clone(data(self).attrs)
	end
	function I:GetAttributeChangedSignal(name)
		local d = data(self)
		d.attrSignals = d.attrSignals or {}
		d.attrSignals[name] = d.attrSignals[name] or newSignal()
		return d.attrSignals[name]
	end
	function I:GetPropertyChangedSignal(name)
		local d = data(self)
		d.changed = d.changed or {}
		d.changed[name] = d.changed[name] or newSignal()
		return d.changed[name]
	end
	function I:AddTag(tag)
		if not data(self).tags[tag] then
			data(self).tags[tag] = true
			tags[tag] = tags[tag] or setmetatable({}, { __mode = "k" })
			tags[tag][self] = true
			if inTree(self) then
				fireTag(self, tag, true)
			end
		end
	end
	function I:RemoveTag(tag)
		if data(self).tags[tag] then
			data(self).tags[tag] = nil
			if tags[tag] then
				tags[tag][self] = nil
			end
			fireTag(self, tag, false)
		end
	end
	function I:HasTag(tag)
		return data(self).tags[tag] == true
	end
	function I:GetTags()
		local out = {}
		for t in data(self).tags do
			table.insert(out, t)
		end
		return out
	end

	-- Partes y modelos
	local function moveWith(inst, from, to)
		local delta = to * from:Inverse()
		local function apply(p)
			if classIsA(data(p).class, "BasePart") then
				data(p).props.CFrame = delta * p.CFrame
			end
		end
		apply(inst)
		eachDescendant(inst, apply)
		emu.partsDirty = true
	end
	getters.BasePart = {
		Position = function(self)
			return self.CFrame.Position
		end,
		Orientation = function(self)
			local x, y, z = self.CFrame:ToOrientation()
			return Vector3.new(math.deg(x), math.deg(y), math.deg(z))
		end,
		AssemblyRootPart = function(self)
			return self
		end,
	}
	setters.BasePart = {
		Position = function(self, d, v)
			assert(typeof(v) == "Vector3", "Position espera Vector3")
			d.props.CFrame = self.CFrame.Rotation + v
			emu.partsDirty = true
		end,
		Orientation = function(self, d, v)
			d.props.CFrame = CFrame.new(self.Position) * CFrame.fromOrientation(math.rad(v.X), math.rad(v.Y), math.rad(v.Z))
		end,
		CFrame = function(self, d, v)
			assert(typeof(v) == "CFrame", "CFrame espera CFrame")
			if d.props.Name == "HumanoidRootPart" and d.parent and data(d.parent).class == "Model" then
				moveWith(d.parent, self.CFrame, v)
			else
				d.props.CFrame = v
				if not d.props.Anchored then
					emu.partsDirty = emu.partsDirty
				end
			end
		end,
	}
	methods.BasePart = {
		SetNetworkOwner = function(self, player)
			assert(not self.Anchored, "Can only call Network Ownership API on a part with Anchored = false")
			data(self).owner = player
		end,
		GetNetworkOwner = function(self)
			return data(self).owner
		end,
		SetNetworkOwnershipAuto = function() end,
		ApplyImpulse = function(self, v)
			self.AssemblyLinearVelocity += v / math.max(self:GetMass(), 0.01)
		end,
		ApplyAngularImpulse = function() end,
		GetMass = function(self)
			local cp = self.CustomPhysicalProperties
			return self.Size.X * self.Size.Y * self.Size.Z * (if cp then cp.Density else 0.7)
		end,
		GetTouchingParts = function()
			return {}
		end,
	}
	methods.PVInstance = {
		GetPivot = function(self)
			if self:IsA("Model") then
				local pp = data(self).props.PrimaryPart
				if pp then
					return pp.CFrame
				end
				local wp = data(self).props.WorldPivot
				if wp then
					return wp
				end
				return (self:GetBoundingBox())
			end
			return self.CFrame
		end,
		PivotTo = function(self, cf)
			assert(typeof(cf) == "CFrame", "PivotTo espera CFrame")
			moveWith(self, self:GetPivot(), cf)
			if self:IsA("Model") then
				data(self).props.WorldPivot = cf
			end
		end,
	}
	methods.Model = {
		GetBoundingBox = function(self)
			local lo, hi = Vector3.one * math.huge, Vector3.one * -math.huge
			eachDescendant(self, function(p)
				if classIsA(data(p).class, "BasePart") then
					local h = p.Size.Magnitude / 2
					lo = lo:Min(p.Position - Vector3.one * h)
					hi = hi:Max(p.Position + Vector3.one * h)
				end
			end)
			if lo.X == math.huge then
				return CFrame.new(), Vector3.zero
			end
			return CFrame.new((lo + hi) / 2), hi - lo
		end,
		GetExtentsSize = function(self)
			local _, s = self:GetBoundingBox()
			return s
		end,
		ScaleTo = function(self, s)
			data(self).scale = s
		end,
		GetScale = function(self)
			return data(self).scale or 1
		end,
		MoveTo = function(self, p)
			self:PivotTo(self:GetPivot().Rotation + p)
		end,
	}
	getters.Attachment = {
		WorldPosition = function(self, d)
			return (d.parent.CFrame * self.CFrame).Position
		end,
		WorldCFrame = function(self, d)
			return d.parent.CFrame * self.CFrame
		end,
		Position = function(self)
			return self.CFrame.Position
		end,
	}
	setters.Attachment = {
		Position = function(self, d, v)
			d.props.CFrame = self.CFrame.Rotation + v
		end,
	}

	-- Humanoides
	methods.Humanoid = {
		GetAppliedDescription = function()
			return create("HumanoidDescription")
		end,
		ApplyDescription = function() end,
		ApplyDescriptionAsync = function() end,
		ChangeState = function() end,
		GetState = function()
			return Enum.HumanoidStateType.Running
		end,
		SetStateEnabled = function() end,
		MoveTo = function(self, p)
			local root = data(self).parent and data(self).parent:FindFirstChild("HumanoidRootPart")
			if root then
				root.CFrame = root.CFrame.Rotation + p
			end
		end,
		Move = function() end,
		UnequipTools = function() end,
		TakeDamage = function(self, n)
			self.Health -= n
		end,
		BuildRigFromAttachments = function() end,
	}
	methods.Animator = {
		GetPlayingAnimationTracks = function()
			return {}
		end,
		LoadAnimation = function()
			return { Play = function() end, Stop = function() end, AdjustSpeed = function() end, AdjustWeight = function() end, Destroy = function() end, Looped = false, IsPlaying = false }
		end,
	}
	methods.Seat = {
		Sit = function(self, humanoid)
			if self.Occupant then
				return
			end
			self.Occupant = humanoid
			humanoid.SeatPart = self
			humanoid.Sit = true
			local weld = create("Weld")
			weld.Name = "SeatWeld"
			weld.Parent = self
			humanoid.Seated:Fire(true, self)
		end,
	}
	methods.VehicleSeat = methods.Seat
	setters.Humanoid = {
		Sit = function(self, d, v)
			d.props.Sit = v
			local seat = d.props.SeatPart
			if not v and seat then
				seat.Occupant = nil
				local w = seat:FindFirstChild("SeatWeld")
				if w then
					w:Destroy()
				end
				d.props.SeatPart = nil
				self.Seated:Fire(false)
			end
		end,
	}
	setters.Seat = {
		Occupant = function(_, d, v)
			d.props.Occupant = v
		end,
	}
	setters.VehicleSeat = setters.Seat

	-- Varios
	methods.Sound = {
		Play = function(self)
			self.IsPlaying = true
			data(self).plays = (data(self).plays or 0) + 1
		end,
		Stop = function(self)
			self.IsPlaying = false
		end,
		Pause = function(self)
			self.IsPlaying = false
		end,
		Resume = function(self)
			self.IsPlaying = true
		end,
	}
	methods.ParticleEmitter = { Emit = function() end, Clear = function() end }
	methods.GuiObject = {
		TweenPosition = function(self, p)
			self.Position = p
		end,
	}
	methods.GuiBase2d = {}
	methods.TextBox = { CaptureFocus = function() end, ReleaseFocus = function() end }
	methods.BindableEvent = {
		Fire = function(self, ...)
			self.Event:Fire(...)
		end,
	}
	methods.Terrain = {
		FillBlock = function() end,
		FillBall = function() end,
		FillRegion = function() end,
		FillWedge = function() end,
		FillCylinder = function() end,
		Clear = function() end,
		SetMaterialColor = function() end,
		WriteVoxels = function(_, _, _, mats, occ)
			emu.voxels = (emu.voxels or 0) + #mats * #mats[1] * #mats[1][1]
			assert(#mats == #occ)
		end,
	}
	methods.Camera = {
		WorldToViewportPoint = function()
			return Vector3.new(640, 360, 10), true
		end,
		WorldToScreenPoint = function()
			return Vector3.new(640, 360, 10), true
		end,
		ScreenPointToRay = function()
			return roblox.Ray.new(Vector3.zero, Vector3.zAxis)
		end,
	}

	------------------------------------------------------------------ remotos
	local function copyArg(v, depth)
		depth = depth or 0
		assert(depth < 20, "tabla remota demasiado profunda")
		if type(v) == "table" and typeOf(v) == "table" then
			local out = {}
			local numeric, keyed = 0, 0
			for k, x in v do
				assert(type(k) == "string" or type(k) == "number", "clave no admitida en un remoto: " .. typeOf(k))
				if type(k) == "number" then
					numeric += 1
				else
					keyed += 1
				end
				out[k] = copyArg(x, depth + 1)
			end
			assert(numeric == 0 or keyed == 0, "tabla mixta en un remoto: Roblox perdería claves")
			assert(numeric == 0 or numeric == #v, "array con huecos en un remoto: Roblox perdería valores")
			return out
		end
		assert(type(v) ~= "function" and type(v) ~= "thread", "no se puede enviar una función por un remoto")
		return v
	end
	local function pack(...)
		local n = select("#", ...)
		local args = { ... }
		for i = 1, n do
			args[i] = copyArg(args[i])
		end
		return args, n
	end
	emu.clientInbox = {} -- [player] = función(remote, ...)
	emu.traffic = { toClient = 0, toServer = 0 }
	local remoteMethods = {
		FireClient = function(self, player, ...)
			assert(player and player:IsA("Player"), "FireClient espera un Player")
			emu.traffic.toClient += 1
			local args, n = pack(...)
			if emu.onFireClient then
				emu.onFireClient(self, player, table.unpack(args, 1, n))
			end
			local ctx = emu.clientContexts and emu.clientContexts[player]
			if ctx then
				for _, h in table.clone(self.OnClientEvent.handlers) do
					if h.context == ctx and h.Connected then
						task.defer(function()
							local prev = emu.context
							emu.context = ctx
							threadContext[coroutine.running()] = ctx
							h.fn(table.unpack(args, 1, n))
							emu.context = prev
						end)
					end
				end
			end
		end,
		FireAllClients = function(self, ...)
			for _, p in emu.players do
				self:FireClient(p, ...)
			end
		end,
		FireServer = function(self, ...)
			local player = emu.context and emu.context.player
			assert(player, "FireServer solo puede llamarse desde un cliente")
			emu.traffic.toServer += 1
			local args, n = pack(...)
			self.OnServerEvent:Fire(player, table.unpack(args, 1, n))
		end,
	}
	methods.RemoteEvent = remoteMethods
	methods.UnreliableRemoteEvent = remoteMethods
	methods.RemoteFunction = {
		InvokeServer = function(self, ...)
			local player = emu.context and emu.context.player
			assert(player, "InvokeServer solo puede llamarse desde un cliente")
			local fn = data(self).props.OnServerInvoke
			assert(fn, self.Name .. " no tiene OnServerInvoke")
			local args, n = pack(...)
			local prev = emu.context
			emu.context = data(self).serverContext
			local res = table.pack(pcall(fn, player, table.unpack(args, 1, n)))
			emu.context = prev
			if not res[1] then
				report(res[2])
				error(res[2])
			end
			local out, m = pack(table.unpack(res, 2, res.n))
			return table.unpack(out, 1, m)
		end,
	}
	setters.RemoteFunction = {
		OnServerInvoke = function(self, d, fn)
			d.props.OnServerInvoke = fn
			d.serverContext = emu.context
		end,
	}

	------------------------------------------------------------------ DataModel y servicios
	local game = create("DataModel")
	emu.game = game
	inTree = function(inst)
		local p = inst
		while p do
			if p == game then
				return true
			end
			p = data(p).parent
		end
		return false
	end
	local services = {}
	local function service(name)
		if not services[name] then
			local s = create(name)
			services[name] = s
			data(s).parent = game
			table.insert(data(game).children, s)
		end
		return services[name]
	end
	emu.service = service
	methods.DataModel = {
		GetService = function(_, name)
			return service(name)
		end,
		FindService = function(_, name)
			return services[name]
		end,
		BindToClose = function(_, fn)
			emu.onClose = emu.onClose or {}
			table.insert(emu.onClose, { fn = fn, context = emu.context })
		end,
		IsLoaded = function()
			return true
		end,
	}
	methods.ServiceProvider = methods.DataModel
	getters.DataModel = {
		Workspace = function()
			return service("Workspace")
		end,
	}

	local workspace = service("Workspace")
	local terrain = create("Terrain")
	terrain.Parent = workspace
	workspace.Terrain = terrain
	local camera = create("Camera")
	camera.Parent = workspace
	workspace.CurrentCamera = camera

	methods.RunService = {
		IsServer = function()
			return not (emu.context and emu.context.player)
		end,
		IsClient = function()
			return emu.context ~= nil and emu.context.player ~= nil
		end,
		IsStudio = function()
			return emu.studio
		end,
		IsRunning = function()
			return true
		end,
		BindToRenderStep = function(self, name, _, fn)
			emu.renderSteps = emu.renderSteps or {}
			emu.renderSteps[name] = self.RenderStepped:Connect(fn)
		end,
		UnbindFromRenderStep = function(_, name)
			if emu.renderSteps and emu.renderSteps[name] then
				emu.renderSteps[name]:Disconnect()
				emu.renderSteps[name] = nil
			end
		end,
	}

	methods.CollectionService = {
		GetTagged = function(_, tag)
			local out = {}
			for inst in tags[tag] or {} do
				if inTree(inst) then
					table.insert(out, inst)
				end
			end
			return out
		end,
		GetInstanceAddedSignal = function(_, tag)
			tagAdded[tag] = tagAdded[tag] or newSignal()
			return tagAdded[tag]
		end,
		GetInstanceRemovedSignal = function(_, tag)
			tagRemoved[tag] = tagRemoved[tag] or newSignal()
			return tagRemoved[tag]
		end,
		AddTag = function(_, i, t)
			i:AddTag(t)
		end,
		HasTag = function(_, i, t)
			return i:HasTag(t)
		end,
		RemoveTag = function(_, i, t)
			i:RemoveTag(t)
		end,
	}

	emu.players = {}
	getters.Players = {
		LocalPlayer = function()
			return emu.context and emu.context.player
		end,
	}
	methods.Players = {
		GetPlayers = function()
			return table.clone(emu.players)
		end,
		GetPlayerFromCharacter = function(_, character)
			for _, p in emu.players do
				if p.Character == character then
					return p
				end
			end
			return nil
		end,
		GetPlayerByUserId = function(_, id)
			for _, p in emu.players do
				if p.UserId == id then
					return p
				end
			end
			return nil
		end,
		CreateHumanoidModelFromDescription = function(_, _desc, rigType)
			assert(rigType == Enum.HumanoidRigType.R15)
			return emu.makeRig("Rig")
		end,
	}
	methods.Players.CreateHumanoidModelFromDescriptionAsync = methods.Players.CreateHumanoidModelFromDescription

	local RIG = { -- nombre, tamaño, padre, articulación, C0, C1
		{ "LowerTorso", Vector3.new(2, 0.4, 1), "HumanoidRootPart", "Root", Vector3.new(0, -1, 0), Vector3.new(0, -0.2, 0) },
		{ "UpperTorso", Vector3.new(2, 1.6, 1), "LowerTorso", "Waist", Vector3.new(0, 0.2, 0), Vector3.new(0, -0.8, 0) },
		{ "Head", Vector3.new(1.2, 1.2, 1.2), "UpperTorso", "Neck", Vector3.new(0, 0.8, 0), Vector3.new(0, -0.6, 0) },
		{ "LeftUpperArm", Vector3.new(1, 1.17, 1), "UpperTorso", "LeftShoulder", Vector3.new(-1, 0.56, 0), Vector3.new(0.5, 0.39, 0) },
		{ "LeftLowerArm", Vector3.new(1, 1.05, 1), "LeftUpperArm", "LeftElbow", Vector3.new(0, -0.33, 0), Vector3.new(0, 0.26, 0) },
		{ "LeftHand", Vector3.new(1, 0.3, 1), "LeftLowerArm", "LeftWrist", Vector3.new(0, -0.5, 0), Vector3.new(0, 0.13, 0) },
		{ "RightUpperArm", Vector3.new(1, 1.17, 1), "UpperTorso", "RightShoulder", Vector3.new(1, 0.56, 0), Vector3.new(-0.5, 0.39, 0) },
		{ "RightLowerArm", Vector3.new(1, 1.05, 1), "RightUpperArm", "RightElbow", Vector3.new(0, -0.33, 0), Vector3.new(0, 0.26, 0) },
		{ "RightHand", Vector3.new(1, 0.3, 1), "RightLowerArm", "RightWrist", Vector3.new(0, -0.5, 0), Vector3.new(0, 0.13, 0) },
		{ "LeftUpperLeg", Vector3.new(1, 1.22, 1), "LowerTorso", "LeftHip", Vector3.new(-0.5, -0.2, 0), Vector3.new(0, 0.42, 0) },
		{ "LeftLowerLeg", Vector3.new(1, 1.19, 1), "LeftUpperLeg", "LeftKnee", Vector3.new(0, -0.4, 0), Vector3.new(0, 0.38, 0) },
		{ "LeftFoot", Vector3.new(1, 0.3, 1), "LeftLowerLeg", "LeftAnkle", Vector3.new(0, -0.55, 0), Vector3.new(0, 0.1, 0) },
		{ "RightUpperLeg", Vector3.new(1, 1.22, 1), "LowerTorso", "RightHip", Vector3.new(0.5, -0.2, 0), Vector3.new(0, 0.42, 0) },
		{ "RightLowerLeg", Vector3.new(1, 1.19, 1), "RightUpperLeg", "RightKnee", Vector3.new(0, -0.4, 0), Vector3.new(0, 0.38, 0) },
		{ "RightFoot", Vector3.new(1, 0.3, 1), "RightLowerLeg", "RightAnkle", Vector3.new(0, -0.55, 0), Vector3.new(0, 0.1, 0) },
	}
	function emu.makeRig(name)
		local model = create("Model")
		model.Name = name
		local root = create("Part")
		root.Name = "HumanoidRootPart"
		root.Size = Vector3.new(2, 2, 1)
		root.Transparency = 1
		root.Parent = model
		local parts = { HumanoidRootPart = root }
		for _, r in RIG do
			local p = create("Part")
			p.Name = r[1]
			p.Size = r[2]
			local parent = parts[r[3]]
			data(p).props.CFrame = parent.CFrame * CFrame.new(r[5]) * CFrame.new(r[6]):Inverse()
			p.Parent = model
			parts[r[1]] = p
			local j = create("Motor6D")
			j.Name = r[4]
			j.C0, j.C1 = CFrame.new(r[5]), CFrame.new(r[6])
			j.Part0, j.Part1 = parent, p
			j.Parent = p
		end
		local h = create("Humanoid")
		data(h).props.Health, data(h).props.MaxHealth, data(h).props.HipHeight = 100, 100, 2
		h.Parent = model
		create("Animator").Parent = h
		model.PrimaryPart = root
		return model
	end

	methods.Player = {
		LoadCharacter = function(self)
			if self.Character then
				self.CharacterRemoving:Fire(self.Character)
				self.Character:Destroy()
			end
			local rig = emu.makeRig(self.Name)
			rig.Parent = workspace
			rig:PivotTo(CFrame.new(0, 5, 0))
			self.Character = rig
			self.CharacterAdded:Fire(rig)
		end,
		Kick = function(self, msg)
			data(self).kicked = msg or true
		end,
		RequestStreamAroundAsync = function() end,
		GetNetworkPing = function()
			return 0.05
		end,
		IsInGroup = function()
			return false
		end,
	}
	methods.Player.LoadCharacterWithHumanoidDescription = methods.Player.LoadCharacter
	methods.Player.LoadCharacterAsync = methods.Player.LoadCharacter
	methods.Player.LoadCharacterWithHumanoidDescriptionAsync = methods.Player.LoadCharacter

	function emu.addPlayer(name, userId)
		local p = create("Player")
		p.Name = name
		data(p).props.DisplayName = name
		data(p).props.UserId = userId
		local gui = create("PlayerGui")
		gui.Parent = p
		local ps = create("PlayerScripts")
		ps.Parent = p
		p.Parent = service("Players")
		table.insert(emu.players, p)
		service("Players").PlayerAdded:Fire(p)
		return p
	end
	function emu.removePlayer(p)
		table.remove(emu.players, table.find(emu.players, p))
		service("Players").PlayerRemoving:Fire(p)
		if p.Character then
			p.Character:Destroy()
		end
		p.Parent = nil
	end

	-- Tweens: se aplican interpolando en cada paso
	local tweens = {}
	local function lerpValue(a, b, t)
		local ty = typeof(a)
		if ty == "number" then
			return a + (b - a) * t
		elseif ty == "Vector3" or ty == "CFrame" or ty == "Color3" or ty == "UDim2" or ty == "Vector2" then
			return a:Lerp(b, t)
		end
		return if t >= 1 then b else a
	end
	methods.TweenService = {
		Create = function(_, inst, info, goal)
			assert(typeOf(info) == "TweenInfo", "TweenInfo esperado")
			for k, v in goal do
				local current = inst[k]
				assert(typeOf(current) == typeOf(v), `tween de {inst.ClassName}.{k}: {typeOf(current)} -> {typeOf(v)}`)
			end
			local tw = create("Tween")
			data(tw).run = { inst = inst, info = info, goal = goal }
			return tw
		end,
		GetValue = function(_, a)
			return a
		end,
	}
	methods.Tween = {
		Play = function(self)
			local r = data(self).run
			local from = {}
			for k in r.goal do
				from[k] = r.inst[k]
			end
			tweens[self] = { start = emu.now, from = from, run = r }
		end,
		Cancel = function(self)
			tweens[self] = nil
		end,
		Pause = function(self)
			tweens[self] = nil
		end,
	}
	methods.TweenBase = methods.Tween

	-- DataStore en memoria con fallos inyectables
	emu.dataStores = {}
	emu.dataStoreFailures = 0
	-- emu.dataStoreMode: nil (funciona), "unpublished", "noaccess" (API apagada) o "hang" (no contesta)
	local function storeCall()
		task.wait(0.05)
		if emu.dataStoreMode == "noaccess" then
			error("403: Cannot write to DataStore from studio if API access is not enabled.")
		elseif emu.dataStoreMode == "hang" then
			task.wait(1e6)
		end
		if emu.dataStoreFailures > 0 then
			emu.dataStoreFailures -= 1
			error("502: API Services rejected request with error. HTTP 503 (Service Unavailable)")
		end
	end
	local function deep(v)
		if type(v) ~= "table" then
			assert(type(v) ~= "userdata", "DataStore no admite userdata")
			return v
		end
		local o = {}
		for k, x in v do
			o[k] = deep(x)
		end
		return o
	end
	methods.DataStoreService = {
		GetDataStore = function(_, name)
			if emu.dataStoreMode == "unpublished" then
				error("You must publish this place to the web to access DataStore.")
			end
			emu.dataStores[name] = emu.dataStores[name] or {}
			local s = create("DataStore")
			data(s).store = emu.dataStores[name]
			return s
		end,
		GetOrderedDataStore = function(self, name)
			local s = create("OrderedDataStore")
			emu.dataStores[name] = emu.dataStores[name] or {}
			data(s).store = emu.dataStores[name]
			return s
		end,
		GetRequestBudgetForRequestType = function()
			return 100
		end,
	}
	methods.GlobalDataStore = {
		GetAsync = function(self, k)
			storeCall()
			return deep(data(self).store[k])
		end,
		SetAsync = function(self, k, v)
			storeCall()
			data(self).store[k] = deep(v)
		end,
		UpdateAsync = function(self, k, fn)
			storeCall()
			local v = fn(deep(data(self).store[k]))
			if v ~= nil then
				data(self).store[k] = deep(v)
			end
			return v
		end,
		RemoveAsync = function(self, k)
			storeCall()
			data(self).store[k] = nil
		end,
	}

	methods.HttpService = {
		GenerateGUID = function()
			seq += 1
			return string.format("guid-%d-%d", seq, math.random(1, 1e9))
		end,
		JSONEncode = function(_, v)
			return serde.encode("json", v)
		end,
		JSONDecode = function(_, v)
			return serde.decode("json", v)
		end,
	}
	methods.Debris = {
		AddItem = function(_, inst, t)
			task.delay(t or 10, function()
				inst:Destroy()
			end)
		end,
	}
	methods.UserInputService = {
		GetFocusedTextBox = function()
			return nil
		end,
		GetConnectedGamepads = function()
			return emu.gamepads or {}
		end,
		GetGamepadState = function()
			return emu.gamepadState or {}
		end,
		IsGamepadButtonDown = function()
			return false
		end,
		IsMouseButtonPressed = function()
			return false
		end,
		IsKeyDown = function(_, key)
			return emu.keysDown ~= nil and emu.keysDown[key.Name] == true
		end,
		GetLastInputType = function()
			return if emu.touch then Enum.UserInputType.Touch else Enum.UserInputType.Keyboard
		end,
		GetGamepadState = function()
			return {}
		end,
		GetMouseLocation = function()
			return roblox.Vector2.new(0, 0)
		end,
		GetMouseDelta = function()
			return roblox.Vector2.new(0, 0)
		end,
		GetConnectedGamepads = function()
			return {}
		end,
		IsGamepadButtonDown = function()
			return false
		end,
	}
	getters.UserInputService = {
		TouchEnabled = function()
			return emu.touch == true
		end,
		MouseEnabled = function()
			return not emu.touch
		end,
	}
	methods.ContextActionService = {
		BindAction = function() end,
		BindActionAtPriority = function() end,
		UnbindAction = function() end,
	}
	methods.GuiService = {
		GetGuiInset = function()
			return roblox.Vector2.new(0, 36), roblox.Vector2.new(0, 0)
		end,
		IsTenFootInterface = function()
			return false
		end,
	}
	methods.StarterGui = { SetCore = function() end, SetCoreGuiEnabled = function() end, GetCoreGuiEnabled = function() end }
	methods.SoundService = {
		PlayLocalSound = function(_, s)
			s:Play()
		end,
	}
	methods.ContentProvider = { PreloadAsync = function() end }
	-- Mallas creadas en marcha. Apagadas salvo que la prueba las pida, como en un juego publicado sin permiso.
	local function notAllowed()
		if not options.meshes then
			error("EditableMesh is not enabled for this experience")
		end
	end
	methods.AssetService = {
		CreateEditableMesh = function()
			notAllowed()
			local m = { v = {}, n = {}, f = {} }
			local fixed = {}
			function m:AddVertex(p)
				assert(typeOf(p) == "Vector3" and p.Magnitude == p.Magnitude, "vértice no válido")
				assert(#m.v < 60000, "demasiados vértices")
				table.insert(m.v, p)
				return #m.v
			end
			function m:AddNormal(p)
				assert(math.abs(p.Magnitude - 1) < 0.01, "normal sin normalizar")
				table.insert(m.n, p)
				return #m.n
			end
			function m:AddTriangle(a, b, c)
				assert(m.v[a] and m.v[b] and m.v[c] and a ~= b and b ~= c and a ~= c, "triángulo no válido")
				assert(#m.f < 20000, "demasiados triángulos")
				table.insert(m.f, { a, b, c })
				return #m.f
			end
			function m:SetFaceNormals(f, ids)
				assert(m.f[f] and m.n[ids[1]] and m.n[ids[2]] and m.n[ids[3]], "normales no válidas")
				m.f[f].n = ids
			end
			function m:RemoveUnused() end
			function m:Destroy()
				fixed.gone = true
			end
			return m
		end,
		CreateMeshPartAsync = function(_, content, _)
			notAllowed()
			local mesh = content.Object
			local ax, ay, az, bx, by, bz = 1e9, 1e9, 1e9, -1e9, -1e9, -1e9
			for _, p in mesh.v do
				local x, y, z = p.X, p.Y, p.Z
				ax, ay, az, bx, by, bz = math.min(ax, x), math.min(ay, y), math.min(az, z), math.max(bx, x), math.max(by, y), math.max(bz, z)
			end
			local size = roblox.Vector3.new(bx - ax, by - ay, bz - az)
			assert(math.abs(ax + bx) + math.abs(ay + by) + math.abs(az + bz) < 0.01, "la malla no está centrada")
			local part = create("MeshPart")
			part.Size = size
			data(part).props.MeshSize = size
			data(part).mesh = mesh
			return part
		end,
		CreateDataModelContentAsync = function(_, content)
			return "Enum.CreateContentResult.Success", content
		end,
	}
	methods.PhysicsService = {
		RegisterCollisionGroup = function() end,
		CollisionGroupSetCollidable = function() end,
	}
	methods.TextChatService = {}

	-- Raycasts contra cajas orientadas y cuñas, con rejilla espacial de 60 studs
	local rayGrid
	local RAY_CELL = 60
	local function buildRayGrid()
		rayGrid = {}
		-- El tráfico del cliente se mueve cada fotograma: no puede quedar congelado en la rejilla
		local moving = workspace:FindFirstChild("ClientTraffic")
		eachDescendant(workspace, function(p)
			local d = data(p)
			if not (moving and p:IsDescendantOf(moving)) and classIsA(d.class, "BasePart") and d.class ~= "Terrain" and d.props.CanQuery ~= false and d.props.CanCollide ~= false and d.props.Anchored then
				local cf, half = p.CFrame, p.Size / 2
				local r, u, l = cf.RightVector * half.X, cf.UpVector * half.Y, cf.LookVector * half.Z
				local ex = math.abs(r.X) + math.abs(u.X) + math.abs(l.X)
				local ez = math.abs(r.Z) + math.abs(u.Z) + math.abs(l.Z)
				local entry = { part = p, inv = cf:Inverse(), cf = cf, half = half, wedge = d.class == "WedgePart" }
				for x = math.floor((cf.X - ex) / RAY_CELL), math.floor((cf.X + ex) / RAY_CELL) do
					for z = math.floor((cf.Z - ez) / RAY_CELL), math.floor((cf.Z + ez) / RAY_CELL) do
						local key = x * 10000 + z
						rayGrid[key] = rayGrid[key] or {}
						table.insert(rayGrid[key], entry)
					end
				end
			end
		end)
	end
	function emu.rebuildRays()
		rayGrid = nil
	end
	local function hitEntry(e, origin, dir)
		local o = e.inv * origin
		local v = e.inv:VectorToWorldSpace(dir)
		local h = e.half
		local tmin, tmax = 0, 1
		local normal
		for _, axis in { "X", "Y", "Z" } do
			local ov, dv, hv = o[axis], v[axis], h[axis]
			if math.abs(dv) < 1e-9 then
				if math.abs(ov) > hv then
					return nil
				end
			else
				local t1, t2 = (-hv - ov) / dv, (hv - ov) / dv
				local sign = -1
				if t1 > t2 then
					t1, t2 = t2, t1
					sign = 1
				end
				if t1 > tmin then
					tmin = t1
					normal = Vector3.new(if axis == "X" then sign else 0, if axis == "Y" then sign else 0, if axis == "Z" then sign else 0)
				end
				tmax = math.min(tmax, t2)
				if tmin > tmax then
					return nil
				end
			end
		end
		if e.wedge then -- cuña: sólido donde y <= z*(hy/hz); la cara alta está en +Z
			local n = Vector3.new(0, h.Z, -h.Y).Unit
			local dn = v:Dot(n)
			local on = o:Dot(n)
			if on > 0 then
				if dn >= 0 then
					return nil
				end
				local t = -on / dn
				if t > tmin then
					tmin = t
					normal = n
				end
				if tmin > tmax then
					return nil
				end
			end
		end
		if not normal then
			return nil
		end
		return tmin, e.cf:VectorToWorldSpace(normal)
	end
	methods.WorldRoot = {
		Raycast = function(_, origin, dir, params)
			if not rayGrid then
				buildRayGrid()
			end
			local best, bestN, bestE = math.huge, nil, nil
			local seen = {}
			local steps = math.max(1, math.ceil(Vector3.new(dir.X, 0, dir.Z).Magnitude / 20))
			for i = 0, steps do
				local p = origin + dir * (i / steps)
				local cell = rayGrid[math.floor(p.X / RAY_CELL) * 10000 + math.floor(p.Z / RAY_CELL)]
				for _, e in cell or {} do
					if not seen[e] then
						seen[e] = true
						local t, n = hitEntry(e, origin, dir)
						if t and t < best then
							local excluded = false
							for _, f in params and params.FilterDescendantsInstances or {} do
								excluded = excluded or f == e.part or e.part:IsDescendantOf(f)
							end
							if params and params.FilterType == Enum.RaycastFilterType.Include then
								excluded = not excluded
							end
							if not excluded then
								best, bestN, bestE = t, n, e
							end
						end
					end
				end
			end
			if not bestE then
				return nil
			end
			return { Position = origin + dir * best, Normal = bestN, Instance = bestE.part, Material = bestE.part.Material, Distance = dir.Magnitude * best }
		end,
		GetPartBoundsInBox = function()
			return {}
		end,
		GetPartBoundsInRadius = function()
			return {}
		end,
		BulkMoveTo = function(_, parts, cframes)
			assert(#parts == #cframes)
			for i, p in parts do
				data(p).props.CFrame = cframes[i]
			end
		end,
	}
	methods.Workspace = {
		GetServerTimeNow = function()
			return emu.epoch + emu.now
		end,
		GetRealPhysicsFPS = function()
			return 60
		end,
	}
	for _, class in { "RunService", "Players", "CollectionService", "TweenService", "ReplicatedStorage", "ServerStorage", "ServerScriptService", "Lighting", "StarterGui", "StarterPlayer", "SoundService", "UserInputService" } do
		service(class)
	end

	------------------------------------------------------------------ entorno global de los scripts
	local function simpleType(name, ctor)
		return { new = function(...)
			return setmetatable(ctor(...), { __type = name })
		end }
	end
	local TweenInfoT = simpleType("TweenInfo", function(t, style, direction, repeatCount, reverses, delayTime)
		return { Time = t or 1, EasingStyle = style, EasingDirection = direction, RepeatCount = repeatCount or 0, Reverses = reverses or false, DelayTime = delayTime or 0 }
	end)
	local RaycastParamsT = simpleType("RaycastParams", function()
		return { FilterDescendantsInstances = {}, FilterType = Enum.RaycastFilterType.Exclude, IgnoreWater = false, CollisionGroup = "Default", RespectCanCollide = false }
	end)
	local RandomT = {
		new = function(seed)
			local state = math.floor(seed or math.random(1, 1e8)) % 2147483646 + 1
			local r = {}
			local function nxt()
				state = state * 48271 % 2147483647
				return (state - 1) / 2147483646
			end
			function r.NextNumber(_, a, b)
				return if a then a + (b - a) * nxt() else nxt()
			end
			function r.NextInteger(_, a, b)
				return math.min(b, a + math.floor(nxt() * (b - a + 1)))
			end
			return r
		end,
	}

	-- En el motor, un Enum inexistente es un error; en Lune devuelve nil
	local strictEnum = setmetatable({}, {
		__index = function(self, enumName)
			local enum = Enum[enumName]
			assert(enum, `Enum.{enumName} no existe`)
			local wrapper = setmetatable({}, {
				__index = function(_, item)
					if item == "GetEnumItems" then
						return function()
							return enum:GetEnumItems()
						end
					end
					local value = enum[item]
					return value or error(`Enum.{enumName}.{item} no existe`, 2)
				end,
			})
			rawset(self, enumName, wrapper)
			return wrapper
		end,
	})

	local moduleCache = {}
	local function makeEnv(script, context)
		local env
		env = {
			script = script,
			game = game,
			workspace = workspace,
			Instance = Instance,
			task = task,
			typeof = typeOf,
			TweenInfo = TweenInfoT,
			RaycastParams = RaycastParamsT,
			OverlapParams = RaycastParamsT,
			Random = RandomT,
			DateTime = {
				now = function()
					return { UnixTimestamp = math.floor(emu.epoch + emu.now), UnixTimestampMillis = (emu.epoch + emu.now) * 1000 }
				end,
			},
			os = {
				clock = function()
					return emu.now
				end,
				time = function(t)
					return if t then os.time(t) else math.floor(emu.epoch + emu.now)
				end,
				date = os.date,
				difftime = os.difftime,
			},
			time = function()
				return emu.now
			end,
			tick = function()
				return emu.epoch + emu.now
			end,
			print = function(...)
				if options.print then
					print("[juego]", ...)
				end
			end,
			warn = function(...)
				local parts = {}
				for _, v in { ... } do
					table.insert(parts, tostring(v))
				end
				table.insert(emu.warnings, table.concat(parts, " "))
				if options.print then
					print("[aviso]", ...)
				end
			end,
			require = function(module)
				return emu.require(module, context)
			end,
		}
		for _, name in { "Vector3", "Vector2", "CFrame", "Color3", "Enum", "UDim2", "UDim", "BrickColor", "NumberSequence", "NumberSequenceKeypoint", "ColorSequence", "ColorSequenceKeypoint", "NumberRange", "Rect", "Region3", "PhysicalProperties", "Ray", "Font", "Content", "Faces", "Axes" } do
			env[name] = roblox[name]
		end
		env.Content = { fromObject = function(o) return { Object = o } end }
		env.CFrame = CFrame
		env.Enum = strictEnum
		return env
	end

	function emu.require(module, context)
		context = context or emu.context
		local key = context or "global"
		moduleCache[key] = moduleCache[key] or {}
		local cache = moduleCache[key]
		local d = data(module)
		if cache[d] then
			if cache[d].loading then
				error("require circular: " .. module:GetFullName(), 2)
			end
			return cache[d].value
		end
		assert(d.class == "ModuleScript", "require espera un ModuleScript: " .. module:GetFullName())
		cache[d] = { loading = true }
		local chunk = luau.load(d.props.Source, { debugName = module:GetFullName(), environment = makeEnv(module, context) })
		cache[d] = { value = chunk() }
		return cache[d].value
	end

	function emu.runScript(script, context)
		local chunk = luau.load(data(script).props.Source, { debugName = script:GetFullName(), environment = makeEnv(script, context) })
		local co = coroutine.create(chunk)
		threadContext[co] = context
		resume(co)
	end

	-- Avanza el reloj virtual
	function emu.step(dt)
		emu.now += dt
		runDue()
		for tw, t in table.clone(tweens) do
			local r = t.run
			local a = math.clamp((emu.now - t.start) / math.max(r.info.Time, 1e-4), 0, 1)
			for k, goal in r.goal do
				if not data(r.inst).destroyed then
					r.inst[k] = lerpValue(t.from[k], goal, a)
				end
			end
			if a >= 1 and r.info.RepeatCount ~= -1 then
				tweens[tw] = nil
				tw.Completed:Fire(Enum.PlaybackState.Completed)
			elseif a >= 1 then
				t.start = emu.now
			end
		end
		local rs = service("RunService")
		rs.PreRender:Fire(dt)
		rs.RenderStepped:Fire(dt)
		rs.Stepped:Fire(emu.now, dt)
		rs.PreSimulation:Fire(dt)
		if emu.physics then
			emu.physics(dt)
		end
		rs.PostSimulation:Fire(dt)
		rs.Heartbeat:Fire(dt)
	end
	function emu.run(seconds, dt)
		dt = dt or 1 / 20
		for _ = 1, math.ceil(seconds / dt) do
			emu.step(dt)
		end
	end
	-- Ejecuta una función en un hilo del planificador y avanza hasta que termina
	function emu.await(fn, context, limit)
		local done, result = false, nil
		local co = coroutine.create(function()
			result = table.pack(fn())
			done = true
		end)
		threadContext[co] = context
		resume(co)
		local start = emu.now
		while not done and emu.now - start < (limit or 120) do
			emu.step(1 / 30)
		end
		assert(done, "emu.await: la función no terminó")
		return table.unpack(result, 1, result.n)
	end
	function emu.close()
		for _, c in emu.onClose or {} do
			emu.await(c.fn, c.context)
		end
	end

	------------------------------------------------------------------ carga del proyecto y conversión
	local function import(inst, parent)
		local n
		if parent == game then
			n = service(inst.ClassName)
		else
			n = create(inst.ClassName)
			n.Name = inst.Name
		end
		if inst.ClassName == "ModuleScript" or inst.ClassName == "Script" or inst.ClassName == "LocalScript" then
			data(n).props.Source = inst.Source
		end
		if parent ~= game then
			n.Parent = parent
		end
		for _, c in inst:GetChildren() do
			import(c, n)
		end
		return n
	end
	function emu.loadPlace(contents)
		local place = roblox.deserializePlace(contents)
		for _, s in place:GetChildren() do
			if not table.find({ "Workspace", "Lighting", "Players" }, s.ClassName) then
				import(s, game)
			end
		end
		return place
	end

	-- Convierte un árbol emulado en instancias reales de rbx-dom (para hornearlo en el .rbxl)
	function emu.export(root, skip)
		local map, refs = {}, {}
		local function conv(inst)
			local d = data(inst)
			local n = roblox.Instance.new(d.class)
			map[inst] = n
			for k, v in d.props do
				if typeOf(v) == "Instance" then
					table.insert(refs, { n, k, v })
				elseif not (skip and skip[k]) then
					local ok, err = pcall(function()
						n[k] = v
					end)
					if not ok then
						error(`exportando {inst:GetFullName()}.{k}: {err}`)
					end
				end
			end
			for k, v in d.attrs do
				n:SetAttribute(k, v)
			end
			for t in d.tags do
				n:AddTag(t)
			end
			for _, c in d.children do
				conv(c).Parent = n
			end
			return n
		end
		local out = conv(root)
		for _, r in refs do
			if map[r[3]] then
				r[1][r[2]] = map[r[3]]
			end
		end
		return out
	end

	return emu
end

return Emulator
