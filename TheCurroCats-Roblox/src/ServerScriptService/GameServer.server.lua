-- THE CURRO CATS - Servidor principal
-- Script en ServerScriptService.
-- Personajes gato, guardado, MILICASH, misiones, supervivencia, coches, tiendas,
-- trabajos, NPC, ciclo dia/noche, clima y eventos.

local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local DataStoreService = game:GetService("DataStoreService")
local CollectionService = game:GetService("CollectionService")
local RunService = game:GetService("RunService")
local Lighting = game:GetService("Lighting")
local ProximityPromptService = game:GetService("ProximityPromptService")
local HttpService = game:GetService("HttpService")

local Config = require(ReplicatedStorage:WaitForChild("CurroConfig"))
local CatBuilder = require(ReplicatedStorage:WaitForChild("CatBuilder"))
local CarBuilder = require(ReplicatedStorage:WaitForChild("CarBuilder"))
local World = require(script.Parent:WaitForChild("WorldBuilder"))
local HouseService = require(script.Parent:WaitForChild("HouseService"))
local StoryService = require(script.Parent:WaitForChild("StoryService"))
local PetService = require(script.Parent:WaitForChild("PetService"))

-- Proteccion: si quedo una copia antigua de este script en ServerScriptService,
-- las dos copias se pelearian por el personaje (no te podrias mover). Solo corre una.
if workspace:GetAttribute("CurroServerRunning") then
	warn("[THE CURRO CATS] Hay DOS scripts GameServer en ServerScriptService. Borra el antiguo. Esta copia se detiene.")
	return
end
workspace:SetAttribute("CurroServerRunning", true)

-- Version del mapa: si cambia, no se reutiliza la posicion guardada (el mapa es distinto
-- y podrias aparecer dentro de una casa o un arbol nuevo).
local WORLD_VERSION = 4

Players.CharacterAutoLoads = false

----------------------------------------------------------------------
-- Remotos
----------------------------------------------------------------------
local remotes = Instance.new("Folder")
remotes.Name = "CurroRemotes"
local Action = Instance.new("RemoteEvent")
Action.Name = "Action"
Action.Parent = remotes
local Notify = Instance.new("RemoteEvent")
Notify.Name = "Notify"
Notify.Parent = remotes
remotes.Parent = ReplicatedStorage

----------------------------------------------------------------------
-- Mundo
----------------------------------------------------------------------
local L = World.build()
local carsFolder = Instance.new("Folder")
carsFolder.Name = "Coches"
carsFolder.Parent = workspace
local npcFolder = Instance.new("Folder")
npcFolder.Name = "Personajes"
npcFolder.Parent = workspace
local coinFolder = Instance.new("Folder")
coinFolder.Name = "Milicash"
coinFolder.Parent = workspace
workspace:SetAttribute("Weather", "Clear")

----------------------------------------------------------------------
-- Utilidades
----------------------------------------------------------------------
local function has(list, v)
	for _, x in ipairs(list) do
		if x == v then
			return true
		end
	end
	return false
end

local function removeFrom(list, v)
	for i, x in ipairs(list) do
		if x == v then
			table.remove(list, i)
			return
		end
	end
end

local function toast(p, text)
	Notify:FireClient(p, "toast", text)
end

local function dialog(p, speaker, text)
	Notify:FireClient(p, "dialog", speaker, text)
end

local function flat(v)
	return Vector3.new(v.X, 0, v.Z)
end

----------------------------------------------------------------------
-- Datos y guardado
----------------------------------------------------------------------
local store
local storeOk = pcall(function()
	store = DataStoreService:GetDataStore("TheCurroCats_v1")
end)

local sessions = {}
local playerCars = {}

local function defaultData()
	return {
		money = Config.StartMoney, xp = 0, level = 1,
		unlocked = { "Milica" }, cat = "Milica",
		mission = 1, progress = 0,
		accessories = {}, equipped = {},
		cars = {}, activeCar = nil, carColor = nil, turbo = false,
		carMods = {},
		houses = { "clasica" }, homeHouse = "clasica", houseColors = {},
		furniture = {}, layouts = {}, houseLock = "amigos",
		deliveries = 0,
		hunger = 100, thirst = 100, energy = 100, sleep = 100,
		pos = nil,
		mode = "Historia", story = { step = 1, stars = {} },
		pets = {}, petOut = nil, petSeq = 0,
		dyes = {}, sparkles = {}, garages = {}, passive = false,
	}
end

local function sync(p)
	local d = sessions[p]
	if not d then
		return
	end
	p:SetAttribute("Money", d.money)
	p:SetAttribute("XP", d.xp)
	p:SetAttribute("Level", d.level)
	p:SetAttribute("Cat", d.cat)
	p:SetAttribute("Mission", d.mission)
	p:SetAttribute("MissionProgress", d.progress)
	p:SetAttribute("Unlocked", table.concat(d.unlocked, ","))
	p:SetAttribute("Accessories", table.concat(d.accessories, ","))
	p:SetAttribute("Equipped", table.concat(d.equipped, ","))
	p:SetAttribute("Cars", table.concat(d.cars, ","))
	p:SetAttribute("ActiveCar", d.activeCar or "")
	local mods = (d.activeCar and d.carMods[d.activeCar]) or {}
	p:SetAttribute("CarColor", mods.paint or "")
	p:SetAttribute("Turbo", mods.turbo == "Si")
	p:SetAttribute("Deliveries", d.deliveries)
	p:SetAttribute("Houses", table.concat(d.houses, ","))
	p:SetAttribute("HomeHouse", d.homeHouse)
	p:SetAttribute("HouseLock", d.houseLock)
	pcall(function()
		p:SetAttribute("HouseColors", HttpService:JSONEncode(d.houseColors))
		p:SetAttribute("CarMods", HttpService:JSONEncode(d.carMods))
	end)
	p:SetAttribute("Hunger", math.floor(d.hunger + 0.5))
	p:SetAttribute("Thirst", math.floor(d.thirst + 0.5))
	p:SetAttribute("Energy", math.floor(d.energy + 0.5))
	p:SetAttribute("Sleep", math.floor(d.sleep + 0.5))
	p:SetAttribute("Mode", d.mode)
	p:SetAttribute("StoryStep", d.story.step)
	p:SetAttribute("Sparkles", table.concat(d.sparkles, ","))
	p:SetAttribute("Garages", table.concat(d.garages, ","))
	p:SetAttribute("Passive", d.passive == true)
	pcall(function()
		p:SetAttribute("StoryStars", HttpService:JSONEncode(d.story.stars))
		p:SetAttribute("Dyes", HttpService:JSONEncode(d.dyes))
	end)
	PetService.sync(p)
end

local function writeStore(p, copy)
	-- Reintentos con espera creciente si DataStore falla (limites o caidas)
	for attempt = 1, 3 do
		local ok, err = pcall(function()
			store:UpdateAsync("u_" .. p.UserId, function()
				return copy
			end)
		end)
		if ok then
			return true
		end
		warn("[CurroCats] Guardado fallido (intento " .. attempt .. "): " .. tostring(err))
		task.wait(attempt * 2)
	end
	return false
end

local function save(p)
	local d = sessions[p]
	if not d or not store or not d._canSave then
		return false
	end
	local char = p.Character
	local hrp = char and char:FindFirstChild("HumanoidRootPart")
	if hrp and not p:GetAttribute("InHouse") then
		local h = char:GetAttribute("HrpHeight") or 2.7
		d.pos = { hrp.Position.X, hrp.Position.Y - h, hrp.Position.Z }
		d.worldVer = WORLD_VERSION
	end
	local copy = {}
	for k, v in pairs(d) do
		if string.sub(k, 1, 1) ~= "_" then
			copy[k] = v
		end
	end
	d._lastSave = os.clock()
	return writeStore(p, copy)
end

-- Guardado controlado: como mucho una escritura cada 7 s por jugador.
-- Si se pide antes, queda UNA sola escritura pendiente (nunca se guarda cada movimiento).
local SAVE_GAP = 7
local function requestSave(p)
	local d = sessions[p]
	if not d then
		return "Sin datos"
	end
	if not d._canSave then
		return "Cambios aplicados (guardado desactivado en este servidor)"
	end
	if d._savePending then
		return "Guardado en cola..."
	end
	local wait = (d._lastSave or 0) + SAVE_GAP - os.clock()
	if wait <= 0 then
		task.spawn(save, p)
		return "Cambios guardados!"
	end
	d._savePending = true
	task.delay(wait, function()
		if sessions[p] == d then
			d._savePending = false
			save(p)
		end
	end)
	return "Cambios guardados (en unos segundos)"
end

local function load(p)
	local d = defaultData()
	local canSave = false
	if store and storeOk then
		local ok, saved
		for attempt = 1, 3 do
			ok, saved = pcall(function()
				return store:GetAsync("u_" .. p.UserId)
			end)
			if ok then
				break
			end
			warn("[CurroCats] Carga fallida (intento " .. attempt .. "): " .. tostring(saved))
			task.wait(attempt * 2)
		end
		if ok then
			canSave = true
			if type(saved) == "table" then
				for k, v in pairs(saved) do
					d[k] = v
				end
			end
		end
	end
	d._canSave = canSave
	d._cooldowns = {}
	d._rivals = {}
	if not Config.Cats[d.cat] or not has(d.unlocked, d.cat) then
		d.cat = "Milica"
	end
	-- Migracion de partidas antiguas
	if type(d.houses) ~= "table" then
		d.houses = { "clasica" }
	end
	if type(d.houseColors) ~= "table" then
		d.houseColors = {}
	end
	if type(d.furniture) ~= "table" then
		d.furniture = {}
	end
	if type(d.layouts) ~= "table" then
		d.layouts = {}
	end
	if type(d.carMods) ~= "table" then
		d.carMods = {}
	end
	if type(d.homeHouse) ~= "string" then
		d.homeHouse = "clasica"
	end
	if d.mode ~= "Historia" and d.mode ~= "Online" then
		d.mode = "Historia"
	end
	if type(d.story) ~= "table" or type(d.story.step) ~= "number" then
		d.story = { step = 1, stars = {} }
	end
	if type(d.story.stars) ~= "table" then
		d.story.stars = {}
	end
	for _, key in ipairs({ "pets", "sparkles", "garages" }) do
		if type(d[key]) ~= "table" then
			d[key] = {}
		end
	end
	if type(d.dyes) ~= "table" then
		d.dyes = {}
	end
	d.petSeq = tonumber(d.petSeq) or #d.pets
	if d.houseLock ~= "abierta" and d.houseLock ~= "amigos" and d.houseLock ~= "cerrada" then
		d.houseLock = "amigos"
	end
	if d.activeCar and (d.carColor or d.turbo) then
		local m = d.carMods[d.activeCar] or {}
		if d.carColor and not m.paint then
			m.paint = d.carColor
		end
		if d.turbo and not m.turbo then
			m.turbo = "Si"
		end
		d.carMods[d.activeCar] = m
		d.carColor, d.turbo = nil, false
	end
	return d
end

----------------------------------------------------------------------
-- Dinero y experiencia
----------------------------------------------------------------------
local function addMoney(p, n)
	local d = sessions[p]
	d.money = math.max(0, math.floor(d.money + n))
	sync(p)
end

local function spend(p, n)
	local d = sessions[p]
	if d.money < n then
		toast(p, "No tienes suficientes MILICASH (te faltan " .. (n - d.money) .. ")")
		return false
	end
	d.money -= n
	sync(p)
	return true
end

local function addXP(p, n)
	local d = sessions[p]
	if d.level >= Config.MaxLevel then
		return
	end
	d.xp += n
	while d.level < Config.MaxLevel and d.xp >= Config.XPForLevel(d.level) do
		d.xp -= Config.XPForLevel(d.level)
		d.level += 1
		d.money += d.level * 10
		Notify:FireClient(p, "levelup", d.level)
	end
	sync(p)
end

----------------------------------------------------------------------
-- Personajes
----------------------------------------------------------------------
local spawnCat

local function groundCFrameOf(char)
	local hrp = char and char:FindFirstChild("HumanoidRootPart")
	if not hrp then
		return nil
	end
	local h = char:GetAttribute("HrpHeight") or 2.7
	local pos = hrp.Position - Vector3.new(0, h, 0)
	local look = flat(hrp.CFrame.LookVector)
	if look.Magnitude < 0.1 then
		look = Vector3.new(0, 0, -1)
	end
	return CFrame.lookAt(pos, pos + look)
end

spawnCat = function(p, groundCF, keepHouse)
	local d = sessions[p]
	if not d then
		return
	end
	if not keepHouse then
		HouseService.clear(p)
	end
	local cat = Config.Cats[d.cat]
	local dyeColor
	for _, dy in ipairs(Config.Dyes) do
		if dy.id == d.dyes[d.cat] then
			dyeColor = dy.color
		end
	end
	local look = CatBuilder.styled(cat.look, dyeColor, has(d.sparkles, d.cat))
	local model = CatBuilder.build(look, { character = true, name = p.Name, accessories = d.equipped })
	local hum = model:FindFirstChildOfClass("Humanoid")
	hum.WalkSpeed = cat.stats.walk
	hum.JumpPower = cat.stats.jump
	hum.MaxHealth = 100
	hum.Health = 100
	hum.DisplayName = p.DisplayName .. "  (" .. cat.display .. ")"
	model:SetAttribute("Cat", d.cat)
	CollectionService:AddTag(model, "CurroCat")
	local old = p.Character
	if old then
		local oh = old:FindFirstChildOfClass("Humanoid")
		if oh then
			oh.Sit = false
		end
	end
	CatBuilder.place(model, groundCF)
	model.Parent = workspace
	p.Character = model
	pcall(function()
		model.PrimaryPart:SetNetworkOwner(p)
	end)
	if old and old ~= model then
		old:Destroy()
	end
	hum.Died:Connect(function()
		task.wait(4)
		if p.Parent and p.Character == model and sessions[p] then
			local dd = sessions[p]
			dd.hunger = math.max(dd.hunger, 60)
			dd.thirst = math.max(dd.thirst, 60)
			dd.sleep = math.max(dd.sleep, 60)
			dd.energy = 100
			spawnCat(p, L.hospital)
			toast(p, "Te han curado en el Hospital San Bigote")
			sync(p)
		end
	end)
end

local function respawnInPlace(p)
	local cf = groundCFrameOf(p.Character) or L.spawn
	spawnCat(p, cf + Vector3.new(0, 0.3, 0), true)
end

----------------------------------------------------------------------
-- Coches
----------------------------------------------------------------------
local function setupCar(car, spec, turbo)
	local seat = car:WaitForChild("DriverSeat")
	local chassis = car:WaitForChild("Chassis")
	local mul = (turbo or car:GetAttribute("Turbo")) and 1.25 or 1
	car:SetAttribute("MaxSpeed", spec.maxSpeed * mul)
	car:SetAttribute("Accel", spec.accel * mul)
	car:SetAttribute("TurnRate", spec.turn)
	car:SetAttribute("Driver", 0)
	CollectionService:AddTag(car, "CurroCar")
	seat:GetPropertyChangedSignal("Occupant"):Connect(function()
		local hum = seat.Occupant
		local drive = chassis:FindFirstChild("Drive")
		local turn = chassis:FindFirstChild("Turn")
		if hum then
			local pl = Players:GetPlayerFromCharacter(hum.Parent)
			if pl then
				pcall(function()
					chassis:SetNetworkOwner(pl)
				end)
				car:SetAttribute("Driver", pl.UserId)
			end
		else
			car:SetAttribute("Driver", 0)
			if drive then
				drive.PlaneVelocity = Vector2.new(0, 0)
			end
			if turn then
				turn.AngularVelocity = Vector3.new(0, 0, 0)
			end
			pcall(function()
				chassis:SetNetworkOwner(nil)
			end)
		end
	end)
	car.Parent = carsFolder
	pcall(function()
		chassis:SetNetworkOwner(nil)
	end)
end

-- Coches publicos (gratis, vuelven a su sitio si se abandonan)
local publicCars = {}
local function spawnPublicCar(entry)
	local spec = Config.Cars[entry.spec]
	local car = CarBuilder.build(spec, entry.cf, { name = spec.name })
	setupCar(car, spec, false)
	entry.model = car
end
for _, entry in ipairs(L.publicCars) do
	spawnPublicCar(entry)
	table.insert(publicCars, entry)
end

local function findGround(pos)
	local params = RaycastParams.new()
	params.FilterType = Enum.RaycastFilterType.Exclude
	local exclude = { carsFolder, npcFolder, coinFolder }
	for _, pl in ipairs(Players:GetPlayers()) do
		if pl.Character then
			table.insert(exclude, pl.Character)
		end
	end
	params.FilterDescendantsInstances = exclude
	local r = workspace:Raycast(pos + Vector3.new(0, 60, 0), Vector3.new(0, -200, 0), params)
	if r then
		return r.Position.Y
	end
	return 0
end

-- Suelo seguro cerca de una posicion guardada: el suelo debe estar a la altura
-- guardada (no un tejado ni la copa de un arbol) y no puede haber nada solido
-- donde iria el gato. Devuelve nil si no es seguro (entonces se usa la plaza).
local function safeGroundAt(pos)
	local params = RaycastParams.new()
	params.FilterType = Enum.RaycastFilterType.Exclude
	params.FilterDescendantsInstances = { carsFolder, npcFolder, coinFolder }
	local r = workspace:Raycast(pos + Vector3.new(0, 3, 0), Vector3.new(0, -10, 0), params)
	if not r or math.abs(r.Position.Y - pos.Y) > 3 then
		return nil
	end
	local ok, blocked = pcall(function()
		local op = OverlapParams.new()
		op.FilterType = Enum.RaycastFilterType.Exclude
		op.FilterDescendantsInstances = { carsFolder, npcFolder, coinFolder }
		op.RespectCanCollide = true
		local hits = workspace:GetPartBoundsInBox(CFrame.new(r.Position + Vector3.new(0, 3.2, 0)), Vector3.new(3, 5, 3), op)
		return #hits > 0
	end)
	if ok and blocked then
		return nil
	end
	return r.Position
end

local function spawnPlayerCar(p, cf)
	local d = sessions[p]
	if not d.activeCar or not Config.Cars[d.activeCar] then
		toast(p, "No tienes coche. Compralo en el concesionario Ruedas Felinas.")
		return
	end
	if playerCars[p] and playerCars[p].Parent then
		playerCars[p]:Destroy()
	end
	local spec = Config.Cars[d.activeCar]
	local mods = d.carMods[d.activeCar] or {}
	local car = CarBuilder.build(spec, cf, { name = spec.name .. " de " .. p.DisplayName, mods = mods })
	car:SetAttribute("Owner", p.UserId)
	setupCar(car, spec, false)
	-- Se puede robar en el modo Online (el cliente del dueno oculta este aviso)
	local chassis = car:FindFirstChild("Chassis")
	if chassis then
		local pr = Instance.new("ProximityPrompt")
		pr.ActionText = "Robar " .. (spec.style == "moto" and "moto" or "coche")
		pr.ObjectText = spec.name
		pr.HoldDuration = Config.Theft.hold
		pr.MaxActivationDistance = 12
		pr.RequiresLineOfSight = false
		pr.KeyboardKeyCode = Enum.KeyCode.F
		pr:SetAttribute("Act", "Steal")
		pr:SetAttribute("Owner", p.UserId)
		pr.Parent = chassis
	end
	playerCars[p] = car
	toast(p, "Tu " .. spec.name .. " esta listo")
end

local function isOnline(p)
	local d = sessions[p]
	return d ~= nil and d.mode == "Online"
end

----------------------------------------------------------------------
-- Robar coches (modo Online, con reglas justas)
----------------------------------------------------------------------
local stolenCars = {}
local function inSafeZone(pos)
	if (flat(pos) - flat(L.spawn.Position)).Magnitude < 70 then
		return true
	end
	for _, plot in ipairs(L.plots) do
		if (flat(pos) - flat(plot.cf.Position)).Magnitude < 48 then
			return true
		end
	end
	return false
end

local function canSteal(thief, car)
	local dt = sessions[thief]
	local ownerId = car:GetAttribute("Owner")
	local owner = ownerId and Players:GetPlayerByUserId(ownerId)
	local od = owner and sessions[owner]
	if not dt or not owner or not od or owner == thief then
		return false
	end
	if car:GetAttribute("Mission") or car:GetAttribute("StolenBy") then
		return false, "Ese vehiculo no se puede robar"
	end
	if dt.mode ~= "Online" or od.mode ~= "Online" then
		return false, "Solo se roban coches en el modo ONLINE"
	end
	if dt.passive or od.passive then
		return false, "Modo pasivo activado: no se puede robar"
	end
	if StoryService.isActive(owner) then
		return false, "Ese gato esta en una mision de historia"
	end
	local chassis = car:FindFirstChild("Chassis")
	if not chassis then
		return false
	end
	if inSafeZone(chassis.Position) then
		return false, "Zona segura: aqui no se puede robar"
	end
	if flat(chassis.AssemblyLinearVelocity).Magnitude > Config.Theft.maxSpeed then
		return false, "Va demasiado rapido para robarlo!"
	end
	local now = os.clock()
	if (dt._cooldowns.steal or 0) > now then
		return false, "Espera " .. math.ceil(dt._cooldowns.steal - now) .. " s para volver a robar"
	end
	return true, nil, owner
end

local function stealCar(thief, car)
	local ok, why, owner = canSteal(thief, car)
	if not ok then
		if why then
			toast(thief, why)
		end
		return
	end
	local char = thief.Character
	local hrp = char and char:FindFirstChild("HumanoidRootPart")
	local hum = char and char:FindFirstChildOfClass("Humanoid")
	local seat = car:FindFirstChild("DriverSeat")
	if not (hrp and hum and seat) or (hrp.Position - seat.Position).Magnitude > 16 then
		return
	end
	sessions[thief]._cooldowns.steal = os.clock() + Config.Theft.cooldown
	-- Saca al conductor con un saltito y sienta al ladron
	local occ = seat.Occupant
	if occ then
		occ.Sit = false
		occ.Jump = true
	end
	if playerCars[owner] == car then
		playerCars[owner] = nil
	end
	car:SetAttribute("StolenBy", thief.UserId)
	car:SetAttribute("Owner", thief.UserId)
	local pr = car:FindFirstChild("Chassis") and car.Chassis:FindFirstChildOfClass("ProximityPrompt")
	if pr and pr:GetAttribute("Act") == "Steal" then
		pr:Destroy()
	end
	local specName = car.Name
	stolenCars[car] = { thief = thief, since = os.clock(), lastDriven = os.clock(), price = 0 }
	for _, id in ipairs(sessions[owner].cars) do
		if car.Name:sub(1, #Config.Cars[id].name) == Config.Cars[id].name then
			stolenCars[car].price = Config.Cars[id].price
		end
	end
	task.delay(0.35, function()
		if seat.Parent and not seat.Occupant and hum.Health > 0 then
			seat:Sit(hum)
		end
	end)
	toast(owner, "Te han robado el " .. specName .. "! Pide otro con 'Llamar coche' (no lo pierdes)")
	toast(thief, "Coche robado! Llevalo al DESGUACE del Barrio Nuevo para ganar MILICASH")
	Notify:FireClient(thief, "waypoint", L.scrapyard, "Desguace")
end

-- Ascensor de la Torre Bigote
local function useLift(p, up)
	local char = p.Character
	if not char then
		return
	end
	local dest = up and (L.towerRoof + Vector3.new(0, 3.5, 6)) or (L.towerBase + Vector3.new(0, 3, 4))
	char:PivotTo(CFrame.new(dest))
	toast(p, up and "Ding! Tejado de la Torre Bigote. Que vistas!" or "Ding! Planta baja")
end

----------------------------------------------------------------------
-- Misiones
----------------------------------------------------------------------
local races = {}

local function missionWaypoint(p)
	local d = sessions[p]
	if not d then
		return
	end
	if d._jobTarget then
		Notify:FireClient(p, "waypoint", d._jobTarget, "Entrega del reparto")
		return
	end
	if races[p] then
		Notify:FireClient(p, "waypoint", L.noria, "Meta: la noria")
		return
	end
	local m = Config.Missions[d.mission]
	if not m or not m.target then
		Notify:FireClient(p, "waypoint", nil)
		return
	end
	Notify:FireClient(p, "waypoint", L[m.target], m.title)
end

local function completeMission(p)
	local d = sessions[p]
	local m = Config.Missions[d.mission]
	if not m then
		return
	end
	d.money += m.reward
	Notify:FireClient(p, "mission", m.title, m.reward, m.unlock and Config.Cats[m.unlock].display or nil)
	if m.unlock and not has(d.unlocked, m.unlock) then
		table.insert(d.unlocked, m.unlock)
	end
	d.mission += 1
	d.progress = 0
	addXP(p, m.xp)
	sync(p)
	missionWaypoint(p)
	requestSave(p)
end

local function progress(p, evt, arg)
	local d = sessions[p]
	if not d then
		return
	end
	local i = d.mission
	if i == 1 and evt == "coin" then
		d.progress += 1
		if d.progress >= 5 then
			completeMission(p)
			return
		end
	elseif i == 2 and evt == "eat" and arg == "Pescado" then
		completeMission(p)
		return
	elseif i == 3 and evt == "beach" then
		completeMission(p)
		return
	elseif i == 4 and evt == "sleep" then
		completeMission(p)
		return
	elseif i == 5 and evt == "raceWon" then
		completeMission(p)
		return
	elseif i == 6 and evt == "rival" then
		d._rivals[arg] = true
		local n = 0
		for _ in pairs(d._rivals) do
			n += 1
		end
		d.progress = n
		if n >= 2 then
			completeMission(p)
			return
		end
	elseif i == 7 and evt == "delivery" then
		d.progress += 1
		if d.progress >= 3 then
			completeMission(p)
			return
		end
	end
	sync(p)
end

----------------------------------------------------------------------
-- NPC enemigos
----------------------------------------------------------------------
local npcs = {}
for id, cf in pairs(L.npcs) do
	local e = Config.Enemies[id]
	local m = CatBuilder.build(e.look, { name = e.display, anchorRoot = true })
	CatBuilder.place(m, cf)
	CollectionService:AddTag(m, "CurroCat")
	local bb = Instance.new("BillboardGui")
	bb.Size = UDim2.fromOffset(160, 30)
	bb.StudsOffset = Vector3.new(0, 5 * (e.look.size or 1), 0)
	bb.AlwaysOnTop = true
	bb.MaxDistance = 90
	local tl = Instance.new("TextLabel")
	tl.Size = UDim2.fromScale(1, 1)
	tl.BackgroundTransparency = 1
	tl.Text = e.display
	tl.TextScaled = true
	tl.Font = Enum.Font.FredokaOne
	tl.TextColor3 = Color3.fromRGB(255, 90, 90)
	tl.TextStrokeTransparency = 0.3
	tl.Parent = bb
	bb.Parent = m.PrimaryPart
	local pr = Instance.new("ProximityPrompt")
	pr.ActionText = "Hablar"
	pr.ObjectText = e.display
	pr.MaxActivationDistance = 12
	pr.RequiresLineOfSight = false
	pr:SetAttribute("Act", "Talk:" .. id)
	pr.Parent = m.PrimaryPart
	m.Parent = npcFolder
	npcs[id] = { model = m, home = cf }
end

local rayasRunning = false
local function rayasRun()
	if rayasRunning then
		return
	end
	rayasRunning = true
	local n = npcs.Rayas
	local from = n.home
	local goal = CFrame.lookAt(L.noria + Vector3.new(6, 0, 0), L.noria + Vector3.new(6, 0, 20))
	local dirCF = CFrame.lookAt(from.Position, goal.Position)
	n.model:SetAttribute("FakeSpeed", 24)
	local t0 = os.clock()
	local duration = 42
	local conn
	conn = RunService.Heartbeat:Connect(function()
		local a = math.clamp((os.clock() - t0) / duration, 0, 1)
		local pos = from.Position:Lerp(goal.Position, a)
		CatBuilder.place(n.model, CFrame.new(pos) * dirCF.Rotation)
		if a >= 1 then
			conn:Disconnect()
			n.model:SetAttribute("FakeSpeed", 0)
			task.delay(8, function()
				CatBuilder.place(n.model, from)
				rayasRunning = false
			end)
		end
	end)
end

local function talk(p, id)
	local d = sessions[p]
	if id == "Rayas" then
		if d.mission == 5 then
			if races[p] then
				dialog(p, "La Rayas", "Que haces aqui parada? Corre a la noria!")
				return
			end
			dialog(p, "La Rayas", "Vaya, vaya... la famosa " .. Config.Cats[d.cat].display .. ". Este parque es MIO. Carrera hasta la noria de la feria. 45 segundos. Ya!")
			races[p] = os.clock() + 45
			Notify:FireClient(p, "timer", 45)
			missionWaypoint(p)
			rayasRun()
		elseif d.cat == "Milica" or d.cat == "Langosta" then
			local lines = {
				"Hmpf. Ni tu ni Langosta me dais miedo.",
				"Algun dia toda Curro City sera mia... empezando por este banco.",
				"Ese banco de la foto era MIO antes de que llegara Milica.",
			}
			dialog(p, "La Rayas", lines[math.random(#lines)])
		else
			dialog(p, "La Rayas", "Tu no me interesas. Dile a Milica que la estoy vigilando.")
		end
	elseif id == "Rubio" or id == "Cabezon" then
		local name = Config.Enemies[id].display
		if d.cat ~= "Nene" then
			dialog(p, name, "Este callejon es nuestro. Solo hablamos con el Nene... si se atreve a venir.")
			return
		end
		if d.mission == 6 and not d._rivals[id] then
			if id == "Rubio" then
				dialog(p, name, "El Nene! Con esa cara de sueno no asustas a nadie... Espera, por que me miras asi? Vale, vale, me aparto!")
			else
				dialog(p, name, "GRRR... El Cabezon nunca pierde un duelo de miradas... (parpadea) ...Has ganado esta vez, Nene.")
			end
			addXP(p, 40)
			progress(p, "rival", id)
		else
			local lines = { "Nene, la proxima vez no tendras tanta suerte.", "Este callejon sigue siendo nuestro... mas o menos." }
			dialog(p, name, lines[math.random(#lines)])
		end
	end
end

----------------------------------------------------------------------
-- Monedas MILICASH
----------------------------------------------------------------------
local roads = L.roads
local function randomCoinPos()
	local c = roads[math.random(#roads)]
	local along = math.random(-470, 470)
	local across = c + (math.random() < 0.5 and -1 or 1) * math.random(4, 9)
	if math.random() < 0.5 then
		return Vector3.new(along, 3, across)
	end
	return Vector3.new(across, 3, along)
end

local function makeCoin(pos, value, temporary)
	local coin = Instance.new("Part")
	coin.Name = "MonedaMilicash"
	coin.Shape = Enum.PartType.Cylinder
	coin.Size = Vector3.new(0.5, 3.2, 3.2)
	coin.Anchored = true
	coin.CanCollide = false
	coin.Material = Enum.Material.Metal
	coin.Color = Color3.fromRGB(255, 200, 40)
	coin.Reflectance = 0.2
	coin.CFrame = CFrame.new(pos)
	for _, face in ipairs({ Enum.NormalId.Right, Enum.NormalId.Left }) do
		local g = Instance.new("SurfaceGui")
		g.Face = face
		g.CanvasSize = Vector2.new(100, 100)
		g.LightInfluence = 0
		local t = Instance.new("TextLabel")
		t.Size = UDim2.fromScale(1, 1)
		t.BackgroundTransparency = 1
		t.Text = "🐾"
		t.TextScaled = true
		t.TextColor3 = Color3.fromRGB(150, 90, 10)
		t.Parent = g
		g.Parent = coin
	end
	local light = Instance.new("PointLight")
	light.Range = 8
	light.Brightness = 0.8
	light.Color = Color3.fromRGB(255, 210, 80)
	light.Parent = coin
	coin:SetAttribute("Value", value)
	CollectionService:AddTag(coin, "Coin")
	local taken = false
	coin.Touched:Connect(function(hit)
		if taken then
			return
		end
		local model = hit:FindFirstAncestorOfClass("Model")
		if not model then
			return
		end
		local pl = Players:GetPlayerFromCharacter(model)
		if not pl then
			local seat = model:FindFirstChild("DriverSeat")
			if seat and seat.Occupant then
				pl = Players:GetPlayerFromCharacter(seat.Occupant.Parent)
			end
		end
		if not pl or not sessions[pl] then
			return
		end
		taken = true
		local d = sessions[pl]
		local gain = math.floor(value * Config.Cats[d.cat].stats.coinMul + 0.5)
		addMoney(pl, gain)
		addXP(pl, 4)
		Notify:FireClient(pl, "coin", gain)
		progress(pl, "coin")
		coin.Parent = nil
		if temporary then
			coin:Destroy()
		else
			task.delay(25, function()
				coin.CFrame = CFrame.new(randomCoinPos())
				taken = false
				coin.Parent = coinFolder
			end)
		end
	end)
	coin.Parent = coinFolder
	return coin
end

for _ = 1, 50 do
	makeCoin(randomCoinPos(), 10, false)
end
-- Unas cuantas por la plaza para empezar facil
for i = 1, 6 do
	local a = i / 6 * math.pi * 2
	makeCoin(Vector3.new(-120 + math.cos(a) * 28, 3, -100 + math.sin(a) * 18), 10, false)
end

----------------------------------------------------------------------
-- Comida y efectos
----------------------------------------------------------------------
local function clampStats(d)
	d.hunger = math.clamp(d.hunger, 0, 100)
	d.thirst = math.clamp(d.thirst, 0, 100)
	d.energy = math.clamp(d.energy, 0, 100)
	d.sleep = math.clamp(d.sleep, 0, 100)
end

local function setEmote(p, name, duration)
	local char = p.Character
	if not char then
		return
	end
	char:SetAttribute("Emote", name)
	if duration then
		task.delay(duration, function()
			if char.Parent and char:GetAttribute("Emote") == name then
				char:SetAttribute("Emote", nil)
			end
		end)
	end
end

local function consume(p, item)
	local d = sessions[p]
	d.hunger += item.hunger or 0
	d.thirst += item.thirst or 0
	d.energy += item.energy or 0
	d.sleep += item.sleep or 0
	clampStats(d)
	setEmote(p, "Eat", 2.5)
	addXP(p, 2)
	sync(p)
end

----------------------------------------------------------------------
-- Tiendas
----------------------------------------------------------------------
local function nearShop(p, shopId)
	local char = p.Character
	local hrp = char and char:FindFirstChild("HumanoidRootPart")
	local pos = L.shops[shopId]
	return hrp and pos and (flat(hrp.Position) - flat(pos)).Magnitude < 50
end

local function buy(p, shopId, itemId)
	local d = sessions[p]
	local shop = Config.Shops[shopId]
	if not shop or type(itemId) ~= "string" then
		return
	end
	if not nearShop(p, shopId) then
		toast(p, "Tienes que estar en la tienda para comprar")
		return
	end
	-- En el modo Historia solo se compra comida: todo lo demas es del modo Online
	if shop.kind and d.mode ~= "Online" then
		toast(p, "Esta tienda abre en el MODO ONLINE. Cambialo en el menu MODO.")
		return
	end
	if shopId == "accesorios" then
		local acc = Config.Accessories[itemId]
		if not acc then
			return
		end
		if has(d.accessories, itemId) then
			return
		end
		if d.level < acc.level then
			toast(p, acc.name .. " requiere nivel " .. acc.level)
			return
		end
		if spend(p, acc.price) then
			table.insert(d.accessories, itemId)
			table.insert(d.equipped, itemId)
			toast(p, "Has comprado: " .. acc.name)
			sync(p)
			respawnInPlace(p)
		end
	elseif shop.kind == "car" then
		local spec = Config.Cars[itemId]
		if not spec or not has(Config[shop.list or "CarOrder"], itemId) then
			return
		end
		if has(d.cars, itemId) then
			d.activeCar = itemId
			sync(p)
			toast(p, spec.name .. " seleccionado. Sacalo desde tu garaje o el inventario.")
			return
		end
		if spend(p, spec.price) then
			table.insert(d.cars, itemId)
			d.activeCar = itemId
			sync(p)
			local hrp = p.Character and p.Character:FindFirstChild("HumanoidRootPart")
			local base = hrp and hrp.Position or L.shops[shopId]
			local spot = base + Vector3.new(0, 0, 14)
			spot = Vector3.new(spot.X, findGround(spot), spot.Z)
			spawnPlayerCar(p, CFrame.lookAt(spot, spot + Vector3.new(1, 0, 0)))
			toast(p, "Enhorabuena! Ya tienes tu " .. spec.name .. ". Te espera al lado.")
			addXP(p, 50)
			requestSave(p)
		end
	elseif shop.kind == "salon" then
		-- Peluqueria: itemId = "Dye:<color>" o "Sparkle"
		local cat = d.cat
		if itemId == "Sparkle" then
			if has(d.sparkles, cat) then
				removeFrom(d.sparkles, cat)
				toast(p, "Brillos quitados")
			elseif spend(p, Config.SparklePrice) then
				table.insert(d.sparkles, cat)
				toast(p, "Que brillo! " .. Config.Cats[cat].display .. " ahora reluce")
				addXP(p, 10)
			else
				return
			end
		else
			local id = string.match(itemId, "^Dye:(%a+)$")
			local dye
			for _, dy in ipairs(Config.Dyes) do
				if dy.id == id then
					dye = dy
				end
			end
			if not dye or (d.dyes[cat] or "Natural") == dye.id then
				return
			end
			if dye.price > 0 and not spend(p, dye.price) then
				return
			end
			d.dyes[cat] = dye.id ~= "Natural" and dye.id or nil
			toast(p, "Nuevo look: " .. dye.id .. " para " .. Config.Cats[cat].display)
			addXP(p, 10)
		end
		sync(p)
		respawnInPlace(p)
		requestSave(p)
	elseif shop.kind == "tuning" then
		-- Tuneo: itemId = "Mod:<clave>:<opcion>"
		if not d.activeCar or not has(d.cars, d.activeCar) then
			toast(p, "Primero necesitas un coche propio")
			return
		end
		local key, value = string.match(itemId, "^Mod:(%a+):(%a+)$")
		local mod
		for _, m in ipairs(Config.CarMods) do
			if m.key == key then
				mod = m
			end
		end
		if not mod or not has(mod.options, value) then
			return
		end
		local mods = d.carMods[d.activeCar] or {}
		local current = mods[key] or mod.options[1]
		if current == value then
			toast(p, "Tu coche ya tiene eso instalado")
			return
		end
		local price = (value == mod.options[1]) and 0 or mod.price
		if price > 0 and not spend(p, price) then
			return
		end
		mods[key] = value
		d.carMods[d.activeCar] = mods
		sync(p)
		addXP(p, 5)
		toast(p, mod.name .. ": " .. value .. (price > 0 and ("  (-" .. price .. " MC)") or ""))
		-- Reconstruye el coche con el tuneo nuevo en el mismo sitio
		local car = playerCars[p]
		if car and car.Parent and car.PrimaryPart then
			local seat = car:FindFirstChild("DriverSeat")
			if not (seat and seat.Occupant) then
				local cf = car.PrimaryPart.CFrame
				local pos = Vector3.new(cf.Position.X, findGround(cf.Position), cf.Position.Z)
				local look = flat(cf.LookVector)
				if look.Magnitude < 0.1 then
					look = Vector3.new(0, 0, -1)
				end
				spawnPlayerCar(p, CFrame.lookAt(pos, pos + look))
			end
		end
		requestSave(p)
	else
		for _, item in ipairs(shop.items or {}) do
			if item.id == itemId then
				if spend(p, item.price) then
					consume(p, item)
					toast(p, "Que rico! " .. item.label)
					progress(p, "eat", item.id)
				end
				return
			end
		end
	end
end

----------------------------------------------------------------------
-- Casas (HouseService)
----------------------------------------------------------------------
HouseService.init({
	sessions = sessions, toast = toast, Notify = Notify, spend = spend, addXP = addXP, sync = sync,
	requestSave = requestSave, setEmote = setEmote, consume = consume, progress = progress,
	L = L, remotes = remotes,
})
L.deliveryTargets = HouseService.plotDoors()

----------------------------------------------------------------------
-- Modo Historia y Mascotas
----------------------------------------------------------------------
StoryService.init({
	sessions = sessions, Notify = Notify, toast = toast, addMoney = addMoney, addXP = addXP, sync = sync,
	requestSave = requestSave, L = L, CarBuilder = CarBuilder, CatBuilder = CatBuilder, Config = Config,
	setupCar = setupCar, findGround = findGround, has = has,
})
PetService.init({
	sessions = sessions, Notify = Notify, toast = toast, spend = spend, addXP = addXP, sync = sync,
	requestSave = requestSave, Config = Config, isOnline = isOnline,
})

----------------------------------------------------------------------
-- ProximityPrompts
----------------------------------------------------------------------
ProximityPromptService.PromptTriggered:Connect(function(pr, p)
	local act = pr:GetAttribute("Act")
	local d = sessions[p]
	if not act or not d then
		return
	end
	local char = p.Character
	local hum = char and char:FindFirstChildOfClass("Humanoid")
	if not hum or hum.Health <= 0 then
		return
	end
	local now = os.clock()
	if act == "Drive" then
		local seat = pr.Parent
		if seat:IsA("VehicleSeat") and not seat.Occupant then
			char:SetAttribute("Emote", nil)
			seat:Sit(hum)
		end
	elseif act == "Passenger" then
		local seat = pr.Parent
		if seat:IsA("Seat") and not seat.Occupant then
			char:SetAttribute("Emote", nil)
			seat:Sit(hum)
		end
	elseif string.sub(act, 1, 5) == "Shop:" then
		Notify:FireClient(p, "shop", string.sub(act, 6))
	elseif act == "Sleep" then
		setEmote(p, "Sleep", 5)
		d.sleep = 100
		d.energy = 100
		Lighting.ClockTime = (Lighting.ClockTime + 2) % 24
		toast(p, "Zzz... Que siesta mas buena. Sueno y energia al 100%")
		addXP(p, 5)
		sync(p)
		progress(p, "sleep")
	elseif act == "Fridge" then
		if (d._cooldowns.fridge or 0) > now then
			toast(p, "La nevera esta vacia. Vuelve en un rato (o compra en el Supermercado)")
			return
		end
		d._cooldowns.fridge = now + 60
		consume(p, { hunger = 30, thirst = 15 })
		toast(p, "Has picado algo de la nevera: +30 hambre")
	elseif act == "Drink" then
		consume(p, { thirst = 40 })
		toast(p, "Agua fresquita: +40 sed")
	elseif act == "ATM" then
		local msg = "Saldo: " .. d.money .. " MILICASH"
		if (d._cooldowns.atm or 0) <= now then
			d._cooldowns.atm = now + 300
			addMoney(p, 25)
			msg = msg .. "  (+25 de intereses del Banco MILICASH)"
		end
		toast(p, msg)
	elseif act == "Garage" then
		spawnPlayerCar(p, L.garageSpot)
	elseif act == "Job" then
		if d._jobTarget then
			toast(p, "Ya tienes un reparto pendiente. Sigue la baliza!")
			return
		end
		d._jobTarget = L.deliveryTargets[math.random(#L.deliveryTargets)]
		toast(p, "Trabajo de repartidor: lleva el paquete a la casa marcada")
		missionWaypoint(p)
	elseif string.sub(act, 1, 5) == "Talk:" then
		talk(p, string.sub(act, 6))
	elseif act == "Steal" then
		local car = pr:FindFirstAncestorWhichIsA("Model")
		if car and car:GetAttribute("Owner") then
			stealCar(p, car)
		end
	elseif act == "Lift:up" or act == "Lift:down" then
		if hum.SeatPart then
			hum.Sit = false
		end
		useLift(p, act == "Lift:up")
	elseif string.sub(act, 1, 7) == "Garage:" then
		local gid = string.sub(act, 8)
		local gdef
		for _, g in ipairs(Config.Garages) do
			if g.id == gid then
				gdef = g
			end
		end
		if not gdef then
			return
		end
		if has(d.garages, gid) then
			Notify:FireClient(p, "garage", gid)
		elseif d.mode ~= "Online" then
			toast(p, "Los garajes se compran en el MODO ONLINE")
		elseif spend(p, gdef.price) then
			table.insert(d.garages, gid)
			sync(p)
			toast(p, "Has comprado el " .. gdef.name .. "! Saca aqui cualquiera de tus vehiculos.")
			addXP(p, 60)
			requestSave(p)
			Notify:FireClient(p, "garage", gid)
		end
	else
		HouseService.handlePrompt(p, act, pr)
	end
end)

----------------------------------------------------------------------
-- Acciones del cliente
----------------------------------------------------------------------
-- Aviso al dueno cuando empiezan a robarle el coche
ProximityPromptService.PromptButtonHoldBegan:Connect(function(pr, p)
	if pr:GetAttribute("Act") ~= "Steal" then
		return
	end
	local car = pr:FindFirstAncestorWhichIsA("Model")
	local ok, _, owner = false, nil, nil
	if car then
		ok, _, owner = canSteal(p, car)
	end
	if ok and owner then
		Notify:FireClient(owner, "steal_alert", p.DisplayName)
	end
end)

local validEmotes = { Dance = true, Sit = true, Sleep = true, Wave = true, Scratch = true, Play = true }
local lastAction = {}

Action.OnServerEvent:Connect(function(p, kind, a, b)
	local d = sessions[p]
	if not d or type(kind) ~= "string" then
		return
	end
	local now = os.clock()
	if (lastAction[p] or 0) > now then
		return
	end
	lastAction[p] = now + 0.15
	if kind == "SwitchCat" then
		if type(a) == "string" and Config.Cats[a] and has(d.unlocked, a) and a ~= d.cat then
			d.cat = a
			sync(p)
			respawnInPlace(p)
			toast(p, "Ahora juegas con " .. Config.Cats[a].display)
		end
	elseif kind == "Emote" then
		local char = p.Character
		if char then
			if a == nil or validEmotes[a] then
				char:SetAttribute("Emote", a)
			end
		end
	elseif kind == "Buy" then
		buy(p, a, b)
	elseif kind == "Equip" then
		if type(a) == "string" and has(d.accessories, a) then
			if has(d.equipped, a) then
				removeFrom(d.equipped, a)
			else
				table.insert(d.equipped, a)
			end
			sync(p)
			respawnInPlace(p)
		end
	elseif kind == "SetActiveCar" then
		if type(a) == "string" and has(d.cars, a) then
			d.activeCar = a
			sync(p)
			toast(p, Config.Cars[a].name .. " seleccionado")
		end
	elseif kind == "CallCar" then
		if (d._cooldowns.call or 0) > now then
			toast(p, "Espera un momento antes de pedir otra vez el coche")
			return
		end
		local char = p.Character
		local hrp = char and char:FindFirstChild("HumanoidRootPart")
		local hum = char and char:FindFirstChildOfClass("Humanoid")
		if hrp and hum and not hum.SeatPart then
			d._cooldowns.call = now + 8
			local pos = hrp.Position + hrp.CFrame.RightVector * 10
			pos = Vector3.new(pos.X, findGround(pos), pos.Z)
			local look = flat(hrp.CFrame.LookVector)
			spawnPlayerCar(p, CFrame.lookAt(pos, pos + look))
		end
	elseif kind == "Respawn" then
		StoryService.abort(p)
		spawnCat(p, L.spawn)
	elseif kind == "SetMode" then
		if (a == "Historia" or a == "Online") and a ~= d.mode then
			if StoryService.isActive(p) then
				StoryService.abort(p)
			end
			d.mode = a
			sync(p)
			requestSave(p)
			toast(p, a == "Online" and "MODO ONLINE: compra gatos, coches, casas, mascotas... y cuidado con tu coche!" or "MODO HISTORIA: " .. "abre MODO > Historia para jugar la siguiente mision")
		end
	elseif kind == "StoryStart" then
		if d.mode ~= "Historia" then
			toast(p, "Cambia al MODO HISTORIA para jugar las misiones")
			return
		end
		StoryService.start(p, a)
	elseif kind == "StoryAbort" then
		StoryService.abort(p)
	elseif kind == "Passive" then
		if (d._cooldowns.passive or 0) > now then
			toast(p, "Espera un poco antes de cambiar el modo pasivo")
			return
		end
		d._cooldowns.passive = now + 20
		d.passive = a == true
		sync(p)
		toast(p, d.passive and "Modo pasivo ON: nadie puede robarte (ni tu robar)" or "Modo pasivo OFF")
	elseif kind == "BuyCat" then
		local cat = type(a) == "string" and Config.Cats[a]
		if not cat or has(d.unlocked, a) then
			return
		end
		if d.mode ~= "Online" then
			toast(p, "Los gatos se compran en el MODO ONLINE")
			return
		end
		if not cat.price or cat.storyReward then
			toast(p, cat.unlockText)
			return
		end
		if spend(p, cat.price) then
			table.insert(d.unlocked, a)
			sync(p)
			addXP(p, 50)
			requestSave(p)
			Notify:FireClient(p, "newcat", a)
		end
	elseif kind == "GarageSpawn" then
		local gid, carId = a, b
		local g = type(gid) == "string" and L.garages and L.garages[gid]
		if not g or not has(d.garages, gid) or type(carId) ~= "string" or not has(d.cars, carId) then
			return
		end
		local hrp = p.Character and p.Character:FindFirstChild("HumanoidRootPart")
		if not hrp or (flat(hrp.Position) - flat(g.door)).Magnitude > 45 then
			toast(p, "Tienes que estar en tu garaje")
			return
		end
		if (d._cooldowns.call or 0) > now then
			toast(p, "Espera un momento")
			return
		end
		d._cooldowns.call = now + 4
		d.activeCar = carId
		sync(p)
		spawnPlayerCar(p, g.spot)
	elseif kind == "BuyEgg" or kind == "PetEquip" or kind == "PetHold" or kind == "PetFeed" or kind == "PetPet" then
		PetService.handle(p, kind, a)
	elseif kind == "ToggleSiren" then
		local car = playerCars[p]
		if car and car.Parent and car:GetAttribute("Siren") ~= nil then
			car:SetAttribute("Siren", not car:GetAttribute("Siren"))
		end
	end
end)

----------------------------------------------------------------------
-- Jugadores
----------------------------------------------------------------------
local function onPlayer(p)
	local d = load(p)
	sessions[p] = d
	sync(p)
	local cf = L.spawn
	if d.worldVer == WORLD_VERSION and type(d.pos) == "table" and #d.pos == 3 then
		local x, y, z = d.pos[1], d.pos[2], d.pos[3]
		if type(x) == "number" and type(y) == "number" and type(z) == "number"
			and x > -1100 and x < 540 and z > -540 and z < 630 and y > -3 and y < 300 then
			local safe = safeGroundAt(Vector3.new(x, y, z))
			if safe then
				cf = CFrame.new(safe + Vector3.new(0, 0.2, 0))
			end
		end
	end
	spawnCat(p, cf)
	HouseService.onPlayerAdded(p)
	sync(p)
	task.wait(1)
	if not d._canSave then
		toast(p, "Aviso: guardado desactivado. Publica el juego y activa 'Enable Studio Access to API Services'.")
	end
	missionWaypoint(p)
end

Players.PlayerAdded:Connect(onPlayer)
for _, p in ipairs(Players:GetPlayers()) do
	task.spawn(onPlayer, p)
end

Players.PlayerRemoving:Connect(function(p)
	if sessions[p] then
		HouseService.onPlayerRemoving(p)
	end
	save(p)
	if playerCars[p] then
		playerCars[p]:Destroy()
		playerCars[p] = nil
	end
	sessions[p] = nil
	races[p] = nil
	lastAction[p] = nil
end)

game:BindToClose(function()
	for _, p in ipairs(Players:GetPlayers()) do
		save(p)
	end
end)

----------------------------------------------------------------------
-- Bucle de supervivencia, objetivos y mundo (1 vez por segundo)
----------------------------------------------------------------------
local saveTimer = 0
local weatherTimer = 120
local eventTimer = 300
local carCheckTimer = 0

local territoryTick = 0
task.spawn(function()
	while true do
		task.wait(1)
		-- Ciclo dia/noche: un dia completo cada 16 minutos
		Lighting.ClockTime = (Lighting.ClockTime + 24 / (16 * 60)) % 24
		local night = Lighting.ClockTime < 6.4 or Lighting.ClockTime > 18.2
		for _, l in ipairs(L.lampLights) do
			if l.light.Enabled ~= night then
				l.light.Enabled = night
				l.bulb.Material = night and Enum.Material.Neon or Enum.Material.SmoothPlastic
			end
		end

		for p, d in pairs(sessions) do
			local char = p.Character
			local hum = char and char:FindFirstChildOfClass("Humanoid")
			local hrp = char and char:FindFirstChild("HumanoidRootPart")
			if hum and hrp and hum.Health > 0 then
				local st = Config.Cats[d.cat].stats
				local speed = flat(hrp.AssemblyLinearVelocity).Magnitude
				local seated = hum.SeatPart ~= nil
				local emote = char:GetAttribute("Emote")
				d.hunger -= 0.1 * st.hungerMul
				d.thirst -= 0.14 * st.hungerMul
				d.sleep -= 0.05 * st.sleepMul
				if not seated and speed > st.walk + 3 then
					d.energy -= 1.3 * st.sleepMul
				elseif emote == "Sleep" or emote == "Sit" then
					d.energy += 1.5
					d.sleep += 0.6
				else
					d.energy += 0.4
				end
				clampStats(d)
				if d.hunger <= 0 or d.thirst <= 0 then
					hum:TakeDamage(1.5)
					if math.random() < 0.1 then
						toast(p, "Tienes mucha hambre o sed! Ve al Supermercado o al Chiringuito")
					end
				elseif d.hunger > 35 and d.thirst > 35 then
					hum.Health = math.min(hum.MaxHealth, hum.Health + 0.6 * st.regenMul)
				end
				if d.sleep <= 0 then
					hum:TakeDamage(0.5)
				end
				-- Fin de emote al moverse
				if emote and emote ~= "Eat" and speed > 4 and not seated then
					char:SetAttribute("Emote", nil)
				end

				local pos = flat(hrp.Position)
				-- Mision 3: llegar en coche a la bandera
				if d.mission == 3 and seated and hum.SeatPart:IsA("VehicleSeat") and (pos - flat(L.beachFlag)).Magnitude < 16 then
					progress(p, "beach")
				end
				-- Carrera contra la Rayas
				if races[p] then
					if (pos - flat(L.noria)).Magnitude < 16 then
						races[p] = nil
						Notify:FireClient(p, "timer", 0)
						dialog(p, "La Rayas", "Imposible! Has ganado... Esta vez.")
						progress(p, "raceWon")
						missionWaypoint(p)
					elseif os.clock() > races[p] then
						races[p] = nil
						Notify:FireClient(p, "timer", 0)
						dialog(p, "La Rayas", "Ja! Demasiado lenta. Vuelve a hablar conmigo si quieres la revancha.")
						missionWaypoint(p)
					end
				end
				-- Reparto
				if d._jobTarget and (pos - flat(d._jobTarget)).Magnitude < 10 then
					d._jobTarget = nil
					d.deliveries += 1
					local pay = 40 + d.level * 2
					addMoney(p, pay)
					addXP(p, 30)
					toast(p, "Reparto entregado! +" .. pay .. " MILICASH")
					progress(p, "delivery")
					missionWaypoint(p)
				end
				sync(p)
			end
		end

		-- Territorios: quedate dentro sin rivales para conquistarlo; da MILICASH cada minuto
		if L.territories then
			territoryTick += 1
			for _, tdef in ipairs(Config.Territories) do
				local t = L.territories[tdef.id]
				local inside = {}
				for pl, dd in pairs(sessions) do
					local ch = pl.Character
					local hr = ch and ch:FindFirstChild("HumanoidRootPart")
					if hr and dd.mode == "Online" and not dd.passive and (flat(hr.Position) - flat(t.pos)).Magnitude < t.radius then
						table.insert(inside, pl)
					end
				end
				if t.owner and not t.owner.Parent then
					t.owner = nil
				end
				if #inside == 1 and inside[1] ~= t.owner then
					local pl = inside[1]
					if t.capturer ~= pl then
						t.capturer, t.progress = pl, 0
					end
					t.progress += 1
					toast(pl, "Conquistando " .. tdef.name .. "... " .. t.progress .. "/" .. Config.TerritoryCapture)
					if t.progress >= Config.TerritoryCapture then
						local prev = t.owner
						t.owner, t.capturer, t.progress = pl, nil, 0
						if prev then
							toast(prev, pl.DisplayName .. " te ha quitado el territorio " .. tdef.name .. "!")
						end
						Notify:FireAllClients("toast", pl.DisplayName .. " ha conquistado " .. tdef.name .. "!")
						addXP(pl, 40)
					end
				elseif #inside ~= 1 then
					t.capturer, t.progress = nil, 0
				end
				t.label.Text = tdef.name .. "\n" .. (t.owner and ("de " .. t.owner.DisplayName) or "Libre")
				if t.owner and territoryTick % 60 == 0 then
					addMoney(t.owner, Config.TerritoryIncome)
					toast(t.owner, "Tu territorio " .. tdef.name .. " te da +" .. Config.TerritoryIncome .. " MILICASH")
				end
			end
		end

		-- Coches robados: al desguace dan MILICASH; abandonados desaparecen
		for car, info in pairs(stolenCars) do
			local seat = car.Parent and car:FindFirstChild("DriverSeat")
			if not seat then
				stolenCars[car] = nil
			else
				local occ = seat.Occupant
				local driver = occ and Players:GetPlayerFromCharacter(occ.Parent)
				if driver then
					info.lastDriven = os.clock()
				end
				if driver == info.thief and (flat(seat.Position) - flat(L.scrapyard)).Magnitude < 14 then
					local pay = math.clamp(math.floor(info.price * Config.Theft.reward), 60, 1500)
					occ.Sit = false
					stolenCars[car] = nil
					car:Destroy()
					addMoney(info.thief, pay)
					addXP(info.thief, 40)
					toast(info.thief, "Desguace: +" .. pay .. " MILICASH por el vehiculo")
					Notify:FireClient(info.thief, "waypoint", nil)
				elseif os.clock() - info.lastDriven > 40 or os.clock() - info.since > 300 then
					stolenCars[car] = nil
					car:Destroy()
				end
			end
		end

		-- Clima
		weatherTimer -= 1
		if weatherTimer <= 0 then
			weatherTimer = math.random(150, 300)
			local r = math.random()
			local w = r < 0.6 and "Clear" or (r < 0.9 and "Rain" or "Storm")
			workspace:SetAttribute("Weather", w)
		end

		-- Evento aleatorio: lluvia de MILICASH en la plaza
		eventTimer -= 1
		if eventTimer <= 0 then
			eventTimer = math.random(300, 480)
			for _ = 1, 12 do
				makeCoin(Vector3.new(-120 + math.random(-60, 60), 3, -120 + math.random(-60, 60)), 20, true)
			end
			Notify:FireAllClients("toast", "EVENTO: Lluvia de MILICASH en la Plaza de Milica!")
		end

		-- Coches publicos abandonados vuelven a su sitio
		carCheckTimer -= 1
		if carCheckTimer <= 0 then
			carCheckTimer = 30
			for _, entry in ipairs(publicCars) do
				local car = entry.model
				local chassis = car and car:FindFirstChild("Chassis")
				local seat = car and car:FindFirstChild("DriverSeat")
				local broken = not chassis or not car.Parent or chassis.Position.Y < -20
				local away = chassis and (chassis.Position - entry.cf.Position).Magnitude > 25
				local nearby = false
				if chassis then
					for _, pl in ipairs(Players:GetPlayers()) do
						local h = pl.Character and pl.Character:FindFirstChild("HumanoidRootPart")
						if h and (h.Position - chassis.Position).Magnitude < 60 then
							nearby = true
						end
					end
				end
				if broken or (away and not nearby and seat and not seat.Occupant) then
					if car then
						car:Destroy()
					end
					spawnPublicCar(entry)
				end
			end
		end

		-- Autoguardado
		saveTimer += 1
		if saveTimer >= 90 then
			saveTimer = 0
			for p in pairs(sessions) do
				task.spawn(save, p)
			end
		end
	end
end)

print("[THE CURRO CATS] Servidor listo. Bienvenidos a Curro City!")
