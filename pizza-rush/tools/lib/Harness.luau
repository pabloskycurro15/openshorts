-- Arranca el juego completo en el emulador: servidor real, clientes reales y una física sencilla
-- que aplica las fuerzas de las motos y las para contra los muros.
local Project = require("./Project")
local roblox = require("@lune/roblox")
local V = roblox.Vector3
local Harness = {}

local GRAVITY = 196.2

function Harness.boot(options)
	options = options or {}
	local emu = Project.emulator({ verbose = true, print = options.print, studio = options.studio })
	emu.dataStoreMode = options.dataStoreMode
	if options.gameId then
		emu.data(emu.game).props.GameId = options.gameId
	end
	emu.clientContexts = {}
	emu.touch = options.touch
	local world = emu.service("Workspace")
	if options.size then
		world.CurrentCamera.ViewportSize = options.size
	end
	if not options.terrain then
		emu.service("ServerStorage").WorldBuilder.TerrainBuilder.Source = "return { build = function() end }"
	end
	if options.before then
		options.before(emu)
	end
	local server = { name = "server" }
	emu.server = server
	emu.runScript(emu.service("ServerScriptService").Main, server)
	emu.run(0.2)
	assert(#emu.errors == 0, "el servidor no arranca")
	function emu.srv(name)
		return emu.require(emu.service("ServerScriptService")[name], server)
	end
	function emu.mod(folder, name, ctx)
		return emu.require(emu.modules[folder][name], ctx or server)
	end

	-- Física: chasis sueltos (motos montadas) y sus pilotos
	function emu.physics(dt)
		local bikes = world:FindFirstChild("PlayerBikes")
		if not bikes then
			return
		end
		for _, bike in bikes:GetChildren() do
			local chassis = bike.PrimaryPart
			if chassis and not chassis.Anchored then
				local thrust, gyro = chassis:FindFirstChild("Thrust"), chassis:FindFirstChild("Gyro")
				local v = chassis.AssemblyLinearVelocity + (thrust.Force / chassis.AssemblyMass - V.new(0, GRAVITY, 0)) * dt
				local cf = chassis.CFrame
				local flat = V.new(v.X, 0, v.Z)
				if flat.Magnitude > 1 then
					local reach = flat.Unit * (3 + flat.Magnitude * dt)
					local hit = world:Raycast(cf.Position + V.new(0, 1.2, 0), reach, { FilterDescendantsInstances = { bikes }, FilterType = nil })
					if hit and hit.Normal.Y < 0.35 then
						v -= hit.Normal * math.min(0, v:Dot(hit.Normal)) * 1.15
						emu.bumps = (emu.bumps or 0) + 1
						emu.lastHit = hit.Instance:GetFullName()
					end
				end
				chassis.AssemblyLinearVelocity = v
				chassis.CFrame = cf.Rotation:Lerp(gyro.CFrame.Rotation, 1 - math.exp(-60 * dt)) + (cf.Position + v * dt)
				local seat = bike:FindFirstChild("RiderSeat", true)
				local rider = seat and seat.Occupant
				local root = rider and rider.Parent and rider.Parent:FindFirstChild("HumanoidRootPart")
				if root then
					root.CFrame = chassis.CFrame * emu.CFrame.new(0, 2.4, 0.6)
				end
			end
		end
	end

	-- `light`: jugador sin interfaz ni controladores, para pruebas del servidor
	function emu.join(name, id, how)
		local ctx = { name = name }
		local player
		-- El contexto debe existir antes de que el servidor le mande nada
		local original = emu.context
		player = emu.addPlayer(name, id)
		ctx.player = player
		emu.clientContexts[player] = ctx
		emu.context = original
		local client = { player = player, context = ctx }
		-- Roblox copia StarterPlayerScripts en cada jugador
		for _, m in emu.service("StarterPlayer").StarterPlayerScripts:GetChildren() do
			m:Clone().Parent = player.PlayerScripts
		end
		if not (how and how.light) then
			emu.runScript(player.PlayerScripts.Client, ctx)
		end
		function client.require(moduleName)
			return emu.require(player.PlayerScripts[moduleName], ctx)
		end
		function client.ui(moduleName)
			return emu.require(emu.service("StarterGui")[moduleName], ctx)
		end
		-- Pantallas visibles, de la más alta a la más baja
		function client.screens()
			local out = {}
			for _, g in player.PlayerGui:GetChildren() do
				if g:IsA("ScreenGui") and g.Enabled then
					table.insert(out, g)
				end
			end
			table.sort(out, function(a, b) return a.DisplayOrder > b.DisplayOrder end)
			return out
		end
		local function textOf(b)
			local t = b.Text
			for _, d in b:GetDescendants() do
				if d:IsA("TextLabel") then t ..= "|" .. d.Text end
			end
			return t
		end
		local function shown(g)
			while g and not g:IsA("ScreenGui") do
				if g:IsA("GuiObject") and not g.Visible then return false end
				g = g.Parent
			end
			return true
		end
		-- Todos los textos visibles, para comprobar lo que lee el jugador
		function client.texts(screen)
			local out = {}
			for _, g in client.screens() do
				if not screen or g.Name == screen then
					for _, d in g:GetDescendants() do
						if (d:IsA("TextLabel") or d:IsA("TextButton")) and d.Text ~= "" and shown(d) then table.insert(out, d.Text) end
					end
				end
			end
			return table.concat(out, "\n")
		end
		function client.button(text)
			for _, g in client.screens() do
				local blocker = false
				for _, d in g:GetDescendants() do
					if d:IsA("TextButton") and shown(d) then
						if textOf(d):find(text, 1, true) then return d end
						blocker = blocker or (d.Size.X.Scale == 1 and d.Size.Y.Scale == 1 and d.Parent.Name == "Root")
					end
				end
				if blocker then return nil end -- una ventana modal tapa lo de debajo
			end
			return nil
		end
		-- Pulsa el botón visible con ese texto, como lo haría un dedo o el ratón
		function client.click(text)
			local b = client.button(text)
			if not b then return false, `no se ve «{text}»` end
			if b:GetAttribute("Disabled") then return false, `«{text}» está desactivado` end
			local prev = emu.context
			emu.context = ctx
			b.Activated:Fire()
			emu.context = prev
			emu.run(0.4)
			return true
		end
		function client.fire(remote, ...)
			local prev = emu.context
			emu.context = ctx
			emu.service("ReplicatedStorage").Remotes[remote]:FireServer(...)
			emu.context = prev
		end
		function client.invoke(remote, ...)
			local args = table.pack(...)
			return emu.await(function()
				return emu.service("ReplicatedStorage").Remotes[remote]:InvokeServer(table.unpack(args, 1, args.n))
			end, ctx)
		end
		return client
	end
	function emu.waitFor(fn, limit, dt)
		local start = emu.now
		while not fn() do
			if emu.now - start > limit then
				return false
			end
			emu.step(dt or 1 / 60)
		end
		return true
	end
	return emu
end

return Harness
