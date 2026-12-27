--!strict
-- Viste los modelos con sus mallas detalladas. Un modelo con la etiqueta "MeshModel" indica en cada pieza:
--   Mesh = "conjunto/ranura"  -> esa malla ocupa su sitio, con su color y su material
--   MeshSet + Slot_x          -> pieza invisible que trae un conjunto entero (ver Kit.meshSet)
--   MeshKeep = true           -> la pieza se queda como está
--   MeshWorn (local)         -> ya vestida: para hacerla parpadear se cambia MeshAlpha, no Transparency
--   sin atributos             -> pieza provisional: se oculta cuando la malla está lista
-- Todo es local y visual: choques, uniones y tamaños siguen siendo los de las piezas.
-- Solo se viste lo que está cerca de la cámara (según la calidad); al alejarse vuelve a sus piezas sencillas.
local CollectionService = game:GetService("CollectionService")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local RunService = game:GetService("RunService")
local Modules = ReplicatedStorage:WaitForChild("Modules")
local MeshLibrary = require(Modules.Mesh.MeshLibrary)
local QualityController = require(script.Parent.QualityController)

local MeshController = {}
local TAG = "MeshModel"
local ONE = Vector3.one
local dressed: { [Instance]: boolean? } = setmetatable({} :: any, { __mode = "k" }) :: any
MeshController.dressed = dressed
-- Lo necesario para desvestir: piezas ocultas con su aspecto, mallas añadidas y conexiones
type Worn = { hidden: { { any } }, meshes: { MeshPart }, links: { RBXScriptConnection } }
local worn: { [Instance]: Worn } = setmetatable({} :: any, { __mode = "k" }) :: any

local function parts(root: Instance, out: { BasePart })
	for _, c in root:GetChildren() do
		if c:IsA("BasePart") then
			table.insert(out, c)
		end
		if not c:HasTag(TAG) then
			parts(c, out)
		end
	end
end

-- `zoom`: escala del modelo entero (hay personas más altas y más bajas)
local function attach(p: BasePart, t: MeshLibrary.Template, zoom: number, w: Worn)
	local scale = ((p:GetAttribute("MeshScale") or ONE) :: Vector3) * zoom
	local at = (p:GetAttribute("MeshAt") or CFrame.identity) :: CFrame
	at = at.Rotation + at.Position * zoom
	local m = t.part:Clone()
	m.Size = t.size * scale
	m.CFrame = p.CFrame * at * CFrame.new(t.offset * scale)
	m.Color = p.Color
	m.Material = p.Material
	m.Reflectance = p.Reflectance
	m.Transparency = (p:GetAttribute("MeshAlpha") or 0) :: number
	m.CastShadow = p:GetAttribute("MeshShadow") ~= false
	m.DoubleSided = p:GetAttribute("MeshThin") == true
	m.Anchored = p.Anchored
	if not p.Anchored then
		local weld = Instance.new("WeldConstraint")
		weld.Part0 = p
		weld.Part1 = m
		weld.Parent = m
	end
	m.Parent = p
	table.insert(w.meshes, m)
	if p:GetAttribute("MeshLive") then
		-- Luces y piezas que cambian durante la partida
		table.insert(w.links, p:GetPropertyChangedSignal("Color"):Connect(function()
			m.Color = p.Color
		end))
		table.insert(w.links, p:GetPropertyChangedSignal("Material"):Connect(function()
			m.Material = p.Material
		end))
		table.insert(w.links, p:GetAttributeChangedSignal("MeshAlpha"):Connect(function()
			m.Transparency = (p:GetAttribute("MeshAlpha") or 0) :: number
		end))
	end
end

-- Conjunto entero: una malla por ranura, con el aspecto que dicen los atributos Slot_*
local function attachSet(p: BasePart, set: MeshLibrary.Templates, zoom: number, w: Worn)
	local scale = ((p:GetAttribute("MeshScale") or ONE) :: Vector3) * zoom
	for slot, t in set do
		local spec = p:GetAttribute("Slot_" .. slot) :: string?
		if spec then
			local r, g, b, material, alpha, reflect, flags = string.match(spec, "^(%d+),(%d+),(%d+),(%w+),([%d%.]+),([%d%.]+),(%a*)$")
			local m = t.part:Clone()
			m.Size = t.size * scale
			m.CFrame = p.CFrame * CFrame.new(t.offset * scale)
			m.Color = Color3.fromRGB(tonumber(r) :: number, tonumber(g) :: number, tonumber(b) :: number)
			m.Material = (Enum.Material :: any)[material :: string]
			m.Transparency = tonumber(alpha) :: number
			m.Reflectance = tonumber(reflect) :: number
			m.DoubleSided = string.find(flags :: string, "t") ~= nil
			m.CastShadow = string.find(flags :: string, "s") ~= nil
			m.Anchored = true
			m.Parent = p
			table.insert(w.meshes, m)
		end
	end
end

local function keyOf(p: Instance): string?
	local key = p:GetAttribute("Mesh") :: string?
	return if key then string.match(key, "^[^/]+") else p:GetAttribute("MeshSet") :: string?
end

-- Personajes y motos se visten siempre, estén donde estén
local function isHero(model: Instance): boolean
	return model:HasTag("Rig") or model.Name == "Bike"
end

function MeshController.dress(model: Instance, soon: boolean?)
	if dressed[model] or not MeshLibrary.supported() then
		return
	end
	local list: { BasePart }, sets: { [string]: boolean } = {}, {}
	-- Recién replicado, un modelo puede tardar un instante en tener todas sus piezas
	for _ = 1, 20 do
		list, sets = {}, {}
		parts(model, list)
		local found = 0
		for _, p in list do
			local key = keyOf(p)
			if key then
				found += 1
				sets[key] = true
			end
		end
		if found >= ((model:GetAttribute("MeshParts") or 0) :: number) then
			break
		end
		task.wait(0.1)
		if dressed[model] or not model.Parent then
			return
		end
	end
	local missing = 0 -- conjuntos que aún no están listos
	for _ in sets do
		missing += 1
	end
	if missing == 0 then
		return
	end
	dressed[model] = true
	local function finish()
		local zoom = if model:IsA("Model") then model:GetScale() else 1
		local w: Worn = { hidden = {}, meshes = {}, links = {} }
		worn[model] = w
		for _, p in list do
			if p.Parent and not p:GetAttribute("MeshKeep") then
				local key = p:GetAttribute("Mesh") :: string?
				local whole = p:GetAttribute("MeshSet") :: string?
				if whole then
					attachSet(p, MeshLibrary.get(whole) :: MeshLibrary.Templates, zoom, w)
				end
				if key then
					local set, slot = string.match(key, "^([^/]+)/(.+)$")
					local t = if set then (MeshLibrary.get(set) :: MeshLibrary.Templates)[slot :: string] else nil
					if t then
						attach(p, t, zoom, w)
						p:SetAttribute("MeshWorn", true)
					end
				end
				table.insert(w.hidden, { p, p.Transparency, p.CastShadow })
				p.Transparency = 1
				p.CastShadow = false
				if p:GetAttribute("MeshLive") then
					-- El servidor puede volver a mostrarla (caja de pizza): la pieza sigue oculta y manda MeshAlpha
					local link = p:GetPropertyChangedSignal("Transparency"):Connect(function()
						if p.Transparency < 1 then
							p.Transparency = 1
						end
					end)
					table.insert(w.links, link)
				end
			end
		end
	end
	for name in sets do
		MeshLibrary.request(name, function()
			missing -= 1
			if missing == 0 and model.Parent then
				finish()
			end
		end, soon or isHero(model))
	end
end

-- Vuelve a las piezas sencillas
function MeshController.undress(model: Instance)
	local w = worn[model]
	if not w then
		return
	end
	worn[model], dressed[model] = nil, nil
	for _, link in w.links do
		link:Disconnect()
	end
	for _, m in w.meshes do
		m:Destroy()
	end
	for _, h in w.hidden do
		local p: BasePart = h[1]
		p:SetAttribute("MeshWorn", nil)
		p.Transparency = h[2]
		p.CastShadow = h[3]
	end
end

-- Escenario pendiente de vigilar, en una lista de la que se revisa un trozo por fotograma
local list: { Model }, slot: { [Instance]: number }, radius: { [Instance]: number } = {}, {}, setmetatable({} :: any, { __mode = "k" }) :: any
local cursor = 0
local SCAN, CHANGES = 160, 10 -- modelos revisados y cambiados como mucho en un fotograma

local function watch(m: Instance)
	if isHero(m) then
		task.spawn(MeshController.dress, m, true)
	elseif not slot[m] and m:IsA("Model") then
		table.insert(list, m)
		slot[m] = #list
	end
end

local function forget(m: Instance)
	dressed[m], worn[m] = nil, nil
	local i = slot[m]
	if i then
		local last = list[#list]
		list[i], slot[last] = last, i
		list[#list], slot[m] = nil :: any, nil
	end
end

function MeshController.step()
	local camera = workspace.CurrentCamera
	if not camera or #list == 0 then
		return
	end
	local eye, range = camera.CFrame.Position, QualityController.level().detail
	local changes = 0
	for _ = 1, math.min(SCAN, #list) do
		cursor = cursor % #list + 1
		local m = list[cursor]
		local r = radius[m]
		if not r then
			r = math.min(m:GetExtentsSize().Magnitude / 2, 90)
			radius[m] = r
		end
		local d = (m:GetPivot().Position - eye).Magnitude - r
		if not dressed[m] then
			if d < range then
				changes += 1
				task.spawn(MeshController.dress, m, d < 90)
			end
		elseif d > range * 1.2 + 25 then
			changes += 1
			MeshController.undress(m)
		end
		if changes >= CHANGES then
			break
		end
	end
end

function MeshController.start()
	MeshLibrary.setFoliage(QualityController.level().leaves)
	QualityController.changed:connect(function(level)
		MeshLibrary.setFoliage(level.leaves)
	end)
	task.spawn(function()
		if not MeshLibrary.supported() then
			return -- sin permiso: nada que vigilar, se quedan los modelos sencillos
		end
		CollectionService:GetInstanceAddedSignal(TAG):Connect(watch)
		CollectionService:GetInstanceRemovedSignal(TAG):Connect(forget)
		for _, m in CollectionService:GetTagged(TAG) do
			watch(m)
		end
		RunService.Heartbeat:Connect(MeshController.step)
	end)
end

return MeshController
