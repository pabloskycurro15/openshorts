-- THE CURRO CATS - Servicio de casas (servidor)
-- ModuleScript en ServerScriptService. Lo inicializa GameServer.
-- Parcelas por jugador, compra/equipar casas, interiores, acceso (abierta/amigos/cerrada),
-- invitaciones, visitas, decoracion validada en servidor y muebles interactivos.

local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local CollectionService = game:GetService("CollectionService")

local HouseConfig = require(ReplicatedStorage:WaitForChild("HouseConfig"))
local HouseBuilder = require(ReplicatedStorage:WaitForChild("HouseBuilder"))
local FurnitureBuilder = require(ReplicatedStorage:WaitForChild("FurnitureBuilder"))
local CatBuilder = require(ReplicatedStorage:WaitForChild("CatBuilder"))
local Config = require(ReplicatedStorage:WaitForChild("CurroConfig"))

local HouseService = {}
local ctx
local plots = {}
local publicPlot
local plotsFolder, interiorsFolder
local uidCounter = 0
local F = HouseConfig.Furniture

local ACT_TEXT = { Sleep = "Dormir", Eat = "Comer", Drink = "Beber", Scratch = "Rascar", Play = "Jugar" }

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

local function finite(n)
	return type(n) == "number" and n == n and math.abs(n) < 10000
end

local function overlap(a, b)
	return a.x0 < b.x1 - 0.05 and a.x1 > b.x0 + 0.05 and a.z0 < b.z1 - 0.05 and a.z1 > b.z0 + 0.05
end

local function normRot(r)
	r = math.floor((tonumber(r) or 0) / 90 + 0.5) * 90
	return r % 360
end

local function slotOrigin(i)
	return Vector3.new(-2000 + ((i - 1) % 5) * 220, 600, -2200 - math.floor((i - 1) / 5) * 220)
end

local function houseColor(d, style)
	local def = HouseConfig.Houses[style]
	local idx = (d and d.houseColors and d.houseColors[style]) or 1
	return def.colors[idx] or def.colors[1]
end

local function plotOf(p)
	for _, plot in pairs(plots) do
		if plot.owner == p then
			return plot
		end
	end
	return nil
end

local function plotByIndex(i)
	if i == 0 then
		return publicPlot
	end
	return plots[i]
end

----------------------------------------------------------------------
-- Validacion de colocacion
----------------------------------------------------------------------
local function rectOf(itemId, x, z, r)
	local hx, hz = FurnitureBuilder.halfSize(itemId, r)
	return { x0 = x - hx, x1 = x + hx, z0 = z - hz, z1 = z + hz }
end

-- Ajusta un cuadro a la pared mas cercana de esa planta
local function snapWall(info, f, itemId, x, z)
	local fl = info.floors[f]
	local best, bd = nil, math.huge
	for _, edge in ipairs(fl.walls) do
		local dist
		if edge == "N" then
			dist = math.abs(z - fl.z1)
		elseif edge == "S" then
			dist = math.abs(z - fl.z0)
		elseif edge == "E" then
			dist = math.abs(x - fl.x1)
		else
			dist = math.abs(x - fl.x0)
		end
		if dist < bd then
			best, bd = edge, dist
		end
	end
	local half = F[itemId].size[1] / 2
	if best == "N" then
		return math.clamp(x, fl.x0 + half, fl.x1 - half), fl.z1 - 0.2, 0
	elseif best == "S" then
		return math.clamp(x, fl.x0 + half, fl.x1 - half), fl.z0 + 0.2, 180
	elseif best == "E" then
		return fl.x1 - 0.2, math.clamp(z, fl.z0 + half, fl.z1 - half), 90
	else
		return fl.x0 + 0.2, math.clamp(z, fl.z0 + half, fl.z1 - half), 270
	end
end

local function fits(plot, itemId, x, z, r, f, ignoreUid)
	local item = F[itemId]
	local info = plot.interior
	local fl = info and info.floors[f]
	if not item or not fl then
		return false, "Posicion no valida"
	end
	local rect = rectOf(itemId, x, z, r)
	if rect.x0 < fl.x0 - 0.01 or rect.x1 > fl.x1 + 0.01 or rect.z0 < fl.z0 - 0.01 or rect.z1 > fl.z1 + 0.01 then
		return false, "Tiene que quedar dentro de la casa"
	end
	for _, b in ipairs(info.blockers[f] or {}) do
		if overlap(rect, b) then
			return false, "Choca con una pared o la escalera"
		end
	end
	if f == 1 and not item.flat and overlap(rect, info.doorClear) then
		return false, "Deja libre la puerta"
	end
	if not item.flat then
		for uid, it in pairs(plot.items) do
			if uid ~= ignoreUid and it.entry.f == f then
				local other = F[it.entry.i]
				if other and not other.flat and (other.wall == true) == (item.wall == true) then
					if overlap(rect, rectOf(it.entry.i, it.entry.x, it.entry.z, it.entry.r)) then
						return false, "Choca con " .. other.name
					end
				end
			end
		end
	end
	return true
end

----------------------------------------------------------------------
-- Muebles
----------------------------------------------------------------------
local function placeModel(plot, model, entry)
	local item = F[entry.i]
	local fl = plot.interior.floors[entry.f]
	local origin = plot.origin
	local y = fl.y + (item.wall and 4 or 0)
	FurnitureBuilder.place(model, CFrame.new(origin.X + entry.x, y, origin.Z + entry.z) * CFrame.Angles(0, math.rad(entry.r), 0))
end

local function spawnItem(plot, entry)
	uidCounter += 1
	local uid = uidCounter
	local model = FurnitureBuilder.build(entry.i)
	if not model then
		return nil
	end
	local item = F[entry.i]
	placeModel(plot, model, entry)
	model:SetAttribute("FurnitureUid", uid)
	model:SetAttribute("Plot", plot.index)
	model:SetAttribute("Interact", item.act)
	model.PrimaryPart.CanQuery = true
	if item.act then
		local pr = Instance.new("ProximityPrompt")
		pr.ActionText = ACT_TEXT[item.act] or "Usar"
		pr.ObjectText = item.name
		pr.MaxActivationDistance = 9
		pr.RequiresLineOfSight = false
		pr:SetAttribute("Act", "Furn:" .. item.act)
		pr.Parent = model.PrimaryPart
	end
	if entry.n then
		local bb = Instance.new("BillboardGui")
		bb.Size = UDim2.fromOffset(110, 26)
		bb.StudsOffset = Vector3.new(0, 2.5, 0)
		bb.MaxDistance = 45
		local tl = Instance.new("TextLabel")
		tl.Size = UDim2.fromScale(1, 1)
		tl.BackgroundTransparency = 1
		tl.Text = "🐾 " .. entry.n
		tl.TextScaled = true
		tl.Font = Enum.Font.FredokaOne
		tl.TextColor3 = Color3.fromRGB(255, 255, 255)
		tl.TextStrokeTransparency = 0.3
		tl.Parent = bb
		bb.Parent = model.PrimaryPart
	end
	CollectionService:AddTag(model, "CurroFurniture")
	model.Parent = plot.furnitureFolder
	plot.items[uid] = { entry = entry, model = model }
	return uid
end

local function placedCount(d, itemId)
	local n = 0
	for _, layout in pairs(d.layouts) do
		for _, e in ipairs(layout) do
			if e.i == itemId then
				n += 1
			end
		end
	end
	return n
end

local function addEntry(plot, layout, entry, gift, d)
	local ok = fits(plot, entry.i, entry.x, entry.z, entry.r, entry.f)
	if not ok then
		return false
	end
	table.insert(layout, entry)
	if gift and d then
		d.furniture[entry.i] = (d.furniture[entry.i] or 0) + 1
	end
	spawnItem(plot, entry)
	return true
end

local function autoPlace(plot, layout, itemId, d)
	local info = plot.interior
	local fl = info.floors[1]
	local rightSide = (itemId == "bed_single" or itemId == "catbed_round" or itemId == "lamp_floor")
	local xs = {}
	for x = fl.x0 + 3, fl.x1 - 3, 2.5 do
		table.insert(xs, x)
	end
	if rightSide then
		local rev = {}
		for i = #xs, 1, -1 do
			table.insert(rev, xs[i])
		end
		xs = rev
	end
	for z = fl.z1 - 3, fl.z0 + 3, -2.5 do
		for _, x in ipairs(xs) do
			local entry = { i = itemId, x = x, z = z, r = 0, f = 1 }
			if addEntry(plot, layout, entry, true, d) then
				return true
			end
		end
	end
	return false
end

local function curroLayout(plot, layout, d)
	local CL = HouseConfig.CurroLayout
	for _, fdef in ipairs(CL.furniture) do
		local entry = { i = fdef[1], x = fdef[2], z = fdef[3], r = normRot(fdef[4] or 0), f = 1 }
		if not addEntry(plot, layout, entry, true, d) then
			warn("[CurroCats] Mueble de la Casa Curro no cabe: " .. fdef[1])
		end
	end
	for _, c in ipairs(CL.catCorners) do
		local name = Config.Cats[c.cat] and Config.Cats[c.cat].display or c.cat
		addEntry(plot, layout, { i = "catbed_round", x = c.x, z = CL.catBedZ, r = 0, f = 1, n = name }, true, d)
		addEntry(plot, layout, { i = "feeder_bowl", x = c.x, z = CL.feederZ, r = 0, f = 1 }, true, d)
		addEntry(plot, layout, { i = "water_bowl", x = c.x, z = CL.waterZ, r = 0, f = 1 }, true, d)
	end
	for _, pdef in ipairs(CL.paintings) do
		local x, z, r = snapWall(plot.interior, 1, pdef[1], pdef[2], pdef[3])
		if not addEntry(plot, layout, { i = pdef[1], x = x, z = z, r = r, f = 1 }, true, d) then
			warn("[CurroCats] Cuadro de la Casa Curro no cabe: " .. pdef[1])
		end
	end
end

----------------------------------------------------------------------
-- Construccion de parcelas e interiores
----------------------------------------------------------------------
local function kickVisitors(plot, includeOwner)
	for _, p in ipairs(Players:GetPlayers()) do
		if p:GetAttribute("InHouse") == plot.index and (includeOwner or p ~= plot.owner) then
			HouseService.exit(p)
		end
	end
end

local function ownerSignText(plot)
	if not plot.owner then
		return "PARCELA LIBRE"
	end
	local d = ctx.sessions[plot.owner]
	local mode = d and d.houseLock or "amigos"
	local icon = mode == "abierta" and "🔓" or (mode == "amigos" and "👥" or "🔒")
	return icon .. " Casa de " .. plot.owner.DisplayName
end

local function buildExterior(plot)
	if plot.folder then
		plot.folder:Destroy()
	end
	local f = Instance.new("Folder")
	f.Name = "Parcela" .. plot.index
	f.Parent = plotsFolder
	plot.folder = f
	local lawn = Instance.new("Part")
	lawn.Anchored = true
	lawn.CanCollide = false
	lawn.CanQuery = false
	lawn.Size = Vector3.new(60, 0.2, 90)
	lawn.CFrame = plot.cf * CFrame.new(0, 0.02, 0)
	lawn.Color = Color3.fromRGB(120, 205, 95)
	lawn.Material = Enum.Material.SmoothPlastic
	lawn.Parent = f

	local signPos
	if plot.owner or plot.style then
		local d = plot.owner and ctx.sessions[plot.owner]
		local style = plot.style
		local houseCF = plot.cf * CFrame.new(0, 0, 10)
		local _, door, doorOut = HouseBuilder.exterior(style, houseCF, houseColor(d, style), f)
		HouseBuilder.garden(style, plot.cf, houseCF, f)
		plot.doorOut = doorOut
		local pr = Instance.new("ProximityPrompt")
		pr.ActionText = "Entrar"
		pr.ObjectText = plot.owner and ("Casa de " .. plot.owner.DisplayName) or HouseConfig.Houses[style].name
		pr.MaxActivationDistance = 12
		pr.RequiresLineOfSight = false
		pr.KeyboardKeyCode = Enum.KeyCode.E
		pr:SetAttribute("Act", "EnterHouse:" .. plot.index)
		pr.Parent = door
		signPos = door
	else
		local post = Instance.new("Part")
		post.Anchored = true
		post.Size = Vector3.new(0.6, 6, 0.6)
		post.CFrame = plot.cf * CFrame.new(0, 3, -38)
		post.Color = Color3.fromRGB(250, 250, 250)
		post.Parent = f
		signPos = post
		plot.doorOut = (plot.cf * CFrame.new(0, 0, -40)).Position
	end
	local bb = Instance.new("BillboardGui")
	bb.Name = "OwnerSign"
	bb.Size = UDim2.fromOffset(260, 44)
	bb.StudsOffset = Vector3.new(0, 8, 0)
	bb.MaxDistance = 140
	bb.AlwaysOnTop = false
	local tl = Instance.new("TextLabel")
	tl.Name = "Text"
	tl.Size = UDim2.fromScale(1, 1)
	tl.BackgroundColor3 = Color3.fromRGB(255, 255, 255)
	tl.BackgroundTransparency = 0.1
	tl.Text = plot.index == 0 and "🐾 CASA CURRO - visita libre" or ownerSignText(plot)
	tl.TextScaled = true
	tl.Font = Enum.Font.FredokaOne
	tl.TextColor3 = Color3.fromRGB(255, 120, 60)
	tl.Parent = bb
	local cr = Instance.new("UICorner")
	cr.CornerRadius = UDim.new(0, 14)
	cr.Parent = tl
	bb.Parent = signPos
	plot.signLabel = tl
end

local function buildInterior(plot)
	kickVisitors(plot, false)
	if plot.interior and plot.interior.model then
		plot.interior.model:Destroy()
	end
	plot.items = {}
	local d = plot.owner and ctx.sessions[plot.owner]
	local style = plot.style
	plot.origin = plot.index == 0 and Vector3.new(-2440, 600, -2200) or slotOrigin(plot.index)
	local info = HouseBuilder.interior(style, plot.origin, houseColor(d, style), interiorsFolder)
	info.model.Name = "Interior" .. plot.index
	info.model:SetAttribute("Plot", plot.index)
	info.model:SetAttribute("Owner", plot.owner and plot.owner.UserId or 0)
	info.model:SetAttribute("Origin", plot.origin)
	info.model:SetAttribute("Style", style)
	plot.interior = info
	local ff = Instance.new("Folder")
	ff.Name = "Muebles"
	ff.Parent = info.model
	plot.furnitureFolder = ff
	local pr = Instance.new("ProximityPrompt")
	pr.ActionText = "Salir"
	pr.ObjectText = "Puerta"
	pr.MaxActivationDistance = 10
	pr.RequiresLineOfSight = false
	pr:SetAttribute("Act", "ExitHouse")
	pr.Parent = info.exitDoor

	local layout
	if d then
		d.layouts[style] = d.layouts[style] or nil
		layout = d.layouts[style]
		if not layout then
			layout = {}
			d.layouts[style] = layout
			if style == "curro" then
				curroLayout(plot, layout, d)
			else
				for _, id in ipairs(HouseConfig.Starter) do
					autoPlace(plot, layout, id, d)
				end
			end
		else
			-- Recupera los muebles guardados, descartando los no validos
			local valid = {}
			for _, e in ipairs(layout) do
				if type(e) == "table" and F[e.i] and finite(e.x) and finite(e.z) then
					e.r = normRot(e.r)
					e.f = (e.f == 2) and 2 or 1
					if fits(plot, e.i, e.x, e.z, e.r, e.f) then
						table.insert(valid, e)
						spawnItem(plot, e)
					end
				end
			end
			d.layouts[style] = valid
		end
	else
		layout = {}
		curroLayout(plot, layout, nil)
	end
end

----------------------------------------------------------------------
-- Entrar / salir / permisos
----------------------------------------------------------------------
local function canEnter(p, plot)
	if plot.index == 0 or plot.owner == p then
		return true
	end
	local owner = plot.owner
	if not owner then
		return false, "Esta parcela esta libre"
	end
	local od = ctx.sessions[owner]
	local mode = od and od.houseLock or "amigos"
	if mode == "cerrada" then
		return false, "La casa de " .. owner.DisplayName .. " esta cerrada"
	elseif mode == "abierta" then
		return true
	end
	if plot.invited[p.UserId] then
		return true
	end
	local ok, friends = pcall(function()
		return p:IsFriendsWith(owner.UserId)
	end)
	if ok and friends then
		return true
	end
	return false, "Solo entran amigos e invitados de " .. owner.DisplayName
end

local function teleport(p, groundCF)
	local char = p.Character
	local hum = char and char:FindFirstChildOfClass("Humanoid")
	if not char or not hum or hum.Health <= 0 then
		return false
	end
	if hum.SeatPart then
		hum.Sit = false
		task.wait(0.15)
	end
	char:SetAttribute("Emote", nil)
	CatBuilder.place(char, groundCF)
	return true
end

function HouseService.enter(p, plot)
	if not plot or not plot.interior then
		return false, "Casa no disponible"
	end
	local ok, msg = canEnter(p, plot)
	if not ok then
		return false, msg
	end
	if teleport(p, plot.interior.spawn) then
		p:SetAttribute("InHouse", plot.index)
		if plot.owner and plot.owner ~= p then
			ctx.toast(plot.owner, p.DisplayName .. " ha entrado en tu casa")
		end
		return true
	end
	return false, "No se pudo entrar"
end

function HouseService.exit(p)
	local idx = p:GetAttribute("InHouse")
	local plot = idx and plotByIndex(idx)
	p:SetAttribute("InHouse", nil)
	if plot and plot.doorOut then
		local out = plot.doorOut
		local look = (plot.cf and plot.cf.LookVector) or Vector3.new(0, 0, -1)
		teleport(p, CFrame.lookAt(out + Vector3.new(0, 0.2, 0), out + Vector3.new(look.X, 0.2, look.Z)))
	end
end

function HouseService.clear(p)
	p:SetAttribute("InHouse", nil)
end

----------------------------------------------------------------------
-- Interacciones con muebles (jugadores)
----------------------------------------------------------------------
function HouseService.handlePrompt(p, act, prompt)
	local d = ctx.sessions[p]
	if string.sub(act, 1, 11) == "EnterHouse:" then
		local plot = plotByIndex(tonumber(string.sub(act, 12)))
		local ok, msg = HouseService.enter(p, plot)
		if not ok and msg then
			ctx.toast(p, msg)
		end
		return true
	elseif act == "ExitHouse" then
		HouseService.exit(p)
		return true
	elseif string.sub(act, 1, 5) == "Furn:" then
		local kind = string.sub(act, 6)
		local now = os.clock()
		d._cooldowns["furn" .. kind] = d._cooldowns["furn" .. kind] or 0
		if d._cooldowns["furn" .. kind] > now then
			ctx.toast(p, "Espera un poco antes de volver a " .. string.lower(ACT_TEXT[kind] or "usarlo"))
			return true
		end
		local char = p.Character
		local hrp = char and char:FindFirstChild("HumanoidRootPart")
		local base = prompt.Parent
		if hrp and base:IsA("BasePart") then
			local look = Vector3.new(base.Position.X - hrp.Position.X, 0, base.Position.Z - hrp.Position.Z)
			if look.Magnitude > 0.5 then
				char:PivotTo(CFrame.lookAt(hrp.Position, hrp.Position + look))
			end
		end
		if kind == "Sleep" then
			d._cooldowns.furnSleep = now + 15
			ctx.setEmote(p, "Sleep", 6)
			d.sleep = math.min(100, d.sleep + 50)
			d.energy = math.min(100, d.energy + 30)
			ctx.toast(p, "Zzz... +50 sueno, +30 energia")
			ctx.progress(p, "sleep")
		elseif kind == "Eat" then
			d._cooldowns.furnEat = now + 40
			ctx.consume(p, { hunger = 30 })
			ctx.toast(p, "Nam nam! +30 hambre")
		elseif kind == "Drink" then
			d._cooldowns.furnDrink = now + 30
			ctx.consume(p, { thirst = 35 })
			ctx.toast(p, "Agua fresquita! +35 sed")
		elseif kind == "Scratch" then
			d._cooldowns.furnScratch = now + 10
			ctx.setEmote(p, "Scratch", 4)
			d.energy = math.min(100, d.energy + 10)
			ctx.addXP(p, 3)
			ctx.toast(p, "Que gusto rascar! +10 energia")
		elseif kind == "Play" then
			d._cooldowns.furnPlay = now + 10
			ctx.setEmote(p, "Play", 4)
			ctx.addXP(p, 4)
			ctx.toast(p, "A jugar! +4 XP")
		end
		ctx.sync(p)
		return true
	end
	return false
end

----------------------------------------------------------------------
-- Peticiones del cliente (RemoteFunction, todo validado aqui)
----------------------------------------------------------------------
local function result(ok, msg, extra)
	local r = extra or {}
	r.ok = ok
	r.msg = msg
	return r
end

local function myEditablePlot(p)
	local plot = plotOf(p)
	if not plot then
		return nil, "No tienes parcela"
	end
	if p:GetAttribute("InHouse") ~= plot.index then
		return nil, "Entra en tu casa para decorar"
	end
	return plot
end

local handlers = {}

handlers.BuyHouse = function(p, d, id)
	if d.mode ~= "Online" then
		return result(false, "Las compras abren en el MODO ONLINE (menu MODO)")
	end
	local def = HouseConfig.Houses[id]
	if not def then
		return result(false, "Esa casa no existe")
	end
	if has(d.houses, id) then
		return result(false, "Ya tienes esta casa")
	end
	if d._buying then
		return result(false, "Compra en curso")
	end
	d._buying = true
	local ok = ctx.spend(p, def.price)
	if ok then
		table.insert(d.houses, id)
	end
	d._buying = false
	ctx.sync(p)
	if not ok then
		return result(false, "No tienes MILICASH suficientes")
	end
	ctx.addXP(p, 50)
	ctx.requestSave(p)
	return result(true, "Has comprado: " .. def.name .. ". Pulsa EQUIPAR para vivir en ella.")
end

handlers.EquipHouse = function(p, d, id)
	if not HouseConfig.Houses[id] or not has(d.houses, id) then
		return result(false, "No tienes esa casa")
	end
	local plot = plotOf(p)
	if not plot then
		return result(false, "No hay parcelas libres en este servidor")
	end
	local wasInside = p:GetAttribute("InHouse") == plot.index
	d.homeHouse = id
	plot.style = id
	buildExterior(plot)
	buildInterior(plot)
	if wasInside then
		HouseService.enter(p, plot)
	end
	ctx.sync(p)
	ctx.requestSave(p)
	return result(true, "Ahora vives en: " .. HouseConfig.Houses[id].name)
end

handlers.SetHouseColor = function(p, d, id, idx)
	local def = HouseConfig.Houses[id]
	idx = tonumber(idx)
	if not def or not has(d.houses, id) or not idx or not def.colors[idx] then
		return result(false, "Color no valido")
	end
	d.houseColors[id] = idx
	local plot = plotOf(p)
	if plot and plot.style == id then
		buildExterior(plot)
	end
	ctx.sync(p)
	return result(true, "Color cambiado")
end

handlers.SetLock = function(p, d, mode)
	if not has(HouseConfig.LockModes, mode) then
		return result(false, "Modo no valido")
	end
	d.houseLock = mode
	local plot = plotOf(p)
	if plot then
		plot.signLabel.Text = ownerSignText(plot)
		if mode == "cerrada" then
			kickVisitors(plot, false)
		end
	end
	ctx.sync(p)
	return result(true, "Tu casa ahora esta: " .. string.upper(mode))
end

handlers.Invite = function(p, d, userId)
	local target = Players:GetPlayerByUserId(tonumber(userId) or 0)
	local plot = plotOf(p)
	if not target or target == p or not plot then
		return result(false, "Jugador no disponible")
	end
	plot.invited[target.UserId] = true
	ctx.Notify:FireClient(target, "invite", p.DisplayName, p.UserId)
	return result(true, "Invitacion enviada a " .. target.DisplayName)
end

handlers.AcceptInvite = function(p, d, ownerId)
	local owner = Players:GetPlayerByUserId(tonumber(ownerId) or 0)
	local plot = owner and plotOf(owner)
	if not plot or not plot.invited[p.UserId] then
		return result(false, "La invitacion ya no es valida")
	end
	local ok, msg = HouseService.enter(p, plot)
	return result(ok, msg or "Bienvenido a casa de " .. owner.DisplayName)
end

handlers.Visit = function(p, d, ownerId)
	local owner = Players:GetPlayerByUserId(tonumber(ownerId) or 0)
	local plot = owner and plotOf(owner)
	if not plot then
		return result(false, "Ese jugador no tiene casa")
	end
	local ok, msg = HouseService.enter(p, plot)
	return result(ok, msg or ("Visitando la casa de " .. owner.DisplayName))
end

handlers.GoHome = function(p, d)
	local plot = plotOf(p)
	if not plot then
		return result(false, "No hay parcelas libres en este servidor")
	end
	local ok, msg = HouseService.enter(p, plot)
	return result(ok, msg or "Bienvenido a casa")
end

handlers.KickGuests = function(p, d)
	local plot = plotOf(p)
	if not plot then
		return result(false, "No tienes casa")
	end
	kickVisitors(plot, false)
	plot.invited = {}
	return result(true, "Has despedido a las visitas")
end

handlers.BuyFurniture = function(p, d, itemId)
	if d.mode ~= "Online" then
		return result(false, "Las compras abren en el MODO ONLINE (menu MODO)")
	end
	local item = F[itemId]
	if not item then
		return result(false, "Ese mueble no existe")
	end
	if d._buying then
		return result(false, "Compra en curso")
	end
	d._buying = true
	local ok = ctx.spend(p, item.price)
	if ok then
		d.furniture[itemId] = (d.furniture[itemId] or 0) + 1
	end
	d._buying = false
	if not ok then
		return result(false, "No tienes MILICASH suficientes")
	end
	return result(true, "Comprado: " .. item.name)
end

local function readPos(x, z, r, f)
	if not finite(x) or not finite(z) then
		return nil
	end
	return math.floor(x * 2 + 0.5) / 2, math.floor(z * 2 + 0.5) / 2, normRot(r), (f == 2) and 2 or 1
end

handlers.Place = function(p, d, itemId, x, z, r, f)
	local plot, err = myEditablePlot(p)
	if not plot then
		return result(false, err)
	end
	local item = F[itemId]
	if not item then
		return result(false, "Mueble no valido")
	end
	x, z, r, f = readPos(x, z, r, f)
	if not x then
		return result(false, "Posicion no valida")
	end
	if not plot.interior.floors[f] then
		f = 1
	end
	local layout = d.layouts[plot.style]
	if #layout >= HouseConfig.MaxItemsPerHouse then
		return result(false, "Has llegado al maximo de muebles en esta casa")
	end
	if (d.furniture[itemId] or 0) - placedCount(d, itemId) <= 0 then
		return result(false, "No te quedan unidades. Compra otra.")
	end
	if item.wall then
		x, z, r = snapWall(plot.interior, f, itemId, x, z)
	end
	local ok, msg = fits(plot, itemId, x, z, r, f)
	if not ok then
		return result(false, msg)
	end
	local entry = { i = itemId, x = x, z = z, r = r, f = f }
	table.insert(layout, entry)
	local uid = spawnItem(plot, entry)
	d._layoutDirty = true
	return result(true, "Colocado", { uid = uid })
end

local function ownItem(p, d, uid)
	local plot, err = myEditablePlot(p)
	if not plot then
		return nil, nil, err
	end
	local it = plot.items[tonumber(uid) or -1]
	if not it then
		return nil, nil, "Ese mueble no es de tu casa"
	end
	return plot, it
end

handlers.Move = function(p, d, uid, x, z, r, f)
	local plot, it, err = ownItem(p, d, uid)
	if not plot then
		return result(false, err)
	end
	x, z, r, f = readPos(x, z, r, f)
	if not x then
		return result(false, "Posicion no valida")
	end
	if not plot.interior.floors[f] then
		f = 1
	end
	if F[it.entry.i].wall then
		x, z, r = snapWall(plot.interior, f, it.entry.i, x, z)
	end
	local ok, msg = fits(plot, it.entry.i, x, z, r, f, tonumber(uid))
	if not ok then
		return result(false, msg)
	end
	it.entry.x, it.entry.z, it.entry.r, it.entry.f = x, z, r, f
	placeModel(plot, it.model, it.entry)
	d._layoutDirty = true
	return result(true, "Movido")
end

handlers.Rotate = function(p, d, uid)
	local plot, it, err = ownItem(p, d, uid)
	if not plot then
		return result(false, err)
	end
	if F[it.entry.i].wall then
		return result(false, "Los cuadros se orientan solos hacia la pared")
	end
	local r = (it.entry.r + 90) % 360
	local ok, msg = fits(plot, it.entry.i, it.entry.x, it.entry.z, r, it.entry.f, tonumber(uid))
	if not ok then
		return result(false, msg)
	end
	it.entry.r = r
	placeModel(plot, it.model, it.entry)
	d._layoutDirty = true
	return result(true, "Girado")
end

handlers.Remove = function(p, d, uid)
	local plot, it, err = ownItem(p, d, uid)
	if not plot then
		return result(false, err)
	end
	local layout = d.layouts[plot.style]
	for i, e in ipairs(layout) do
		if e == it.entry then
			table.remove(layout, i)
			break
		end
	end
	it.model:Destroy()
	plot.items[tonumber(uid)] = nil
	d._layoutDirty = true
	return result(true, "Guardado en tu inventario")
end

handlers.Save = function(p, d)
	local msg = ctx.requestSave(p)
	d._layoutDirty = false
	return result(true, msg)
end

handlers.Inventory = function(p, d)
	local avail = {}
	for id, n in pairs(d.furniture) do
		avail[id] = math.max(0, n - placedCount(d, id))
	end
	return result(true, nil, { owned = d.furniture, available = avail })
end

handlers.Players = function(p, d)
	local list = {}
	for _, o in ipairs(Players:GetPlayers()) do
		if o ~= p then
			local plot = plotOf(o)
			local od = ctx.sessions[o]
			table.insert(list, {
				userId = o.UserId,
				name = o.DisplayName,
				house = plot and HouseConfig.Houses[plot.style].name or "-",
				lock = od and od.houseLock or "amigos",
			})
		end
	end
	return result(true, nil, { players = list })
end

----------------------------------------------------------------------
-- Ciclo de vida
----------------------------------------------------------------------
function HouseService.init(c)
	ctx = c
	plotsFolder = Instance.new("Folder")
	plotsFolder.Name = "Parcelas"
	plotsFolder.Parent = workspace
	interiorsFolder = Instance.new("Folder")
	interiorsFolder.Name = "Interiores"
	interiorsFolder.Parent = workspace

	for i, pdef in ipairs(ctx.L.plots) do
		plots[i] = { index = i, cf = pdef.cf, owner = nil, items = {}, invited = {} }
		buildExterior(plots[i])
	end

	-- Casa Curro publica (mision 4): siempre abierta para visitar
	publicPlot = { index = 0, cf = ctx.L.curroCF, owner = nil, style = "curro", items = {}, invited = {} }
	buildExterior(publicPlot)
	buildInterior(publicPlot)
	ctx.L.home = publicPlot.doorOut

	local rf = Instance.new("RemoteFunction")
	rf.Name = "HouseRequest"
	rf.Parent = ctx.remotes
	local last = {}
	rf.OnServerInvoke = function(p, action, a, b, cc, dd, ee)
		local d = ctx.sessions[p]
		local h = handlers[action]
		if not d or not h then
			return result(false, "Accion no valida")
		end
		local now = os.clock()
		if (last[p] or 0) > now then
			return result(false, "Vas muy rapido")
		end
		last[p] = now + 0.12
		local ok, res = pcall(h, p, d, a, b, cc, dd, ee)
		if not ok then
			warn("[CurroCats] Error en " .. tostring(action) .. ": " .. tostring(res))
			d._buying = false
			return result(false, "Algo ha fallado, intentalo de nuevo")
		end
		return res
	end
	Players.PlayerRemoving:Connect(function(p)
		last[p] = nil
	end)
end

function HouseService.onPlayerAdded(p)
	local d = ctx.sessions[p]
	if not has(d.houses, "clasica") then
		table.insert(d.houses, 1, "clasica")
	end
	if not has(d.houses, d.homeHouse) then
		d.homeHouse = "clasica"
	end
	for _, plot in ipairs(plots) do
		if not plot.owner then
			plot.owner = p
			plot.style = d.homeHouse
			plot.invited = {}
			p:SetAttribute("Plot", plot.index)
			buildExterior(plot)
			buildInterior(plot)
			return
		end
	end
	ctx.toast(p, "No quedan parcelas libres en este servidor. Visita la Casa Curro!")
end

function HouseService.onPlayerRemoving(p)
	local plot = plotOf(p)
	if not plot then
		return
	end
	kickVisitors(plot, true)
	if plot.interior and plot.interior.model then
		plot.interior.model:Destroy()
	end
	plot.interior = nil
	plot.items = {}
	plot.owner = nil
	plot.style = nil
	plot.invited = {}
	buildExterior(plot)
end

function HouseService.plotDoors()
	local list = {}
	for _, plot in ipairs(plots) do
		table.insert(list, (plot.cf * CFrame.new(0, 0, -40)).Position)
	end
	return list
end

return HouseService
