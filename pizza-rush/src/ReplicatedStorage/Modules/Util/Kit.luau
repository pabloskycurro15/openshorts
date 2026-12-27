--!strict
-- Lápiz de construcción: crea piezas en coordenadas locales (frente = -Z, y = base de la pieza).
local Kit = {}
Kit.__index = Kit

export type Kit = typeof(setmetatable({} :: { cf: CFrame, parent: Instance }, Kit))

local M = Enum.Material
local rgb = Color3.fromRGB

function Kit.new(cf: CFrame, parent: Instance): Kit
	return setmetatable({ cf = cf, parent = parent }, Kit)
end

function Kit.model(name: string, cf: CFrame, parent: Instance, lod: boolean?): (Kit, Model)
	local model = Instance.new("Model")
	model.Name = name
	if lod then
		-- Solo permitido al hornear la ciudad, no en una partida
		pcall(function()
			model.LevelOfDetail = Enum.ModelLevelOfDetail.StreamingMesh
		end)
	end
	model.Parent = parent
	return Kit.new(cf, model), model
end

function Kit.sub(self: Kit, name: string, cf: CFrame): (Kit, Model)
	return Kit.model(name, self.cf * cf, self.parent)
end

function Kit.at(self: Kit, cf: CFrame): Kit
	return Kit.new(self.cf * cf, self.parent)
end

local function finish(p: BasePart, color: Color3, material: Enum.Material, props: { [string]: any }?)
	p.Anchored = true
	p.CanTouch = false
	p.Color = color
	p.Material = material
	if props then
		for key, value in props do
			(p :: any)[key] = value
		end
	end
end

-- Bloque: x, z centro; y cara inferior.
function Kit.box(self: Kit, x: number, y: number, z: number, w: number, h: number, d: number, color: Color3, material: Enum.Material?, props: { [string]: any }?): Part
	local p = Instance.new("Part")
	p.Size = Vector3.new(w, h, d)
	p.CFrame = self.cf * CFrame.new(x, y + h / 2, z)
	finish(p, color, material or M.SmoothPlastic, props)
	p.Parent = self.parent
	return p
end

-- Bloque orientado libremente (cf local al centro de la pieza).
function Kit.boxAt(self: Kit, cf: CFrame, size: Vector3, color: Color3, material: Enum.Material?, props: { [string]: any }?): Part
	local p = Instance.new("Part")
	p.Size = size
	p.CFrame = self.cf * cf
	finish(p, color, material or M.SmoothPlastic, props)
	p.Parent = self.parent
	return p
end

-- Decoración: ni choca ni recibe raycasts ni proyecta sombra.
Kit.DECO = { CanCollide = false, CanQuery = false, CastShadow = false }

function Kit.deco(self: Kit, x: number, y: number, z: number, w: number, h: number, d: number, color: Color3, material: Enum.Material?): Part
	return self:box(x, y, z, w, h, d, color, material, Kit.DECO)
end

-- Cilindro vertical.
function Kit.cyl(self: Kit, x: number, y: number, z: number, r: number, h: number, color: Color3, material: Enum.Material?, props: { [string]: any }?): Part
	local p = Instance.new("Part")
	p.Shape = Enum.PartType.Cylinder
	p.Size = Vector3.new(h, r * 2, r * 2)
	p.CFrame = self.cf * CFrame.new(x, y + h / 2, z) * CFrame.Angles(0, 0, math.pi / 2)
	finish(p, color, material or M.SmoothPlastic, props)
	p.Parent = self.parent
	return p
end

-- Cilindro con el eje según cf (eje X local).
function Kit.rod(self: Kit, cf: CFrame, r: number, len: number, color: Color3, material: Enum.Material?, props: { [string]: any }?): Part
	local p = Instance.new("Part")
	p.Shape = Enum.PartType.Cylinder
	p.Size = Vector3.new(len, r * 2, r * 2)
	p.CFrame = self.cf * cf
	finish(p, color, material or M.SmoothPlastic, props)
	p.Parent = self.parent
	return p
end

function Kit.ball(self: Kit, x: number, y: number, z: number, r: number, color: Color3, material: Enum.Material?, props: { [string]: any }?): Part
	local p = Instance.new("Part")
	p.Shape = Enum.PartType.Ball
	p.Size = Vector3.new(r * 2, r * 2, r * 2)
	p.CFrame = self.cf * CFrame.new(x, y, z)
	finish(p, color, material or M.SmoothPlastic, props)
	p.Parent = self.parent
	return p
end

-- Cuña: la cara alta mira a +Z local antes de girar `yaw` grados.
function Kit.wedge(self: Kit, x: number, y: number, z: number, w: number, h: number, d: number, yaw: number, color: Color3, material: Enum.Material?, props: { [string]: any }?): WedgePart
	local p = Instance.new("WedgePart")
	p.Size = Vector3.new(w, h, d)
	p.CFrame = self.cf * CFrame.new(x, y + h / 2, z) * CFrame.Angles(0, math.rad(yaw), 0)
	finish(p, color, material or M.SmoothPlastic, props)
	p.Parent = self.parent
	return p
end

-- Tejado a dos aguas con la cumbrera a lo largo de X.
function Kit.gable(self: Kit, y: number, w: number, d: number, h: number, color: Color3, material: Enum.Material?, z: number?)
	local cz = z or 0
	self:wedge(0, y, cz - d / 4, w, h, d / 2, 0, color, material)
	self:wedge(0, y, cz + d / 4, w, h, d / 2, 180, color, material)
end

export type SignOptions = {
	color: Color3?,
	back: Color3?,
	font: Enum.Font?,
	glow: boolean?,
	yaw: number?,
	depth: number?,
	material: Enum.Material?,
}

-- Rótulo con texto en su cara frontal.
function Kit.sign(self: Kit, x: number, y: number, z: number, w: number, h: number, text: string, options: any): Part
	local o: SignOptions = options or {}
	local p = self:boxAt(
		CFrame.new(x, y + h / 2, z) * CFrame.Angles(0, math.rad(o.yaw or 0), 0),
		Vector3.new(w, h, o.depth or 0.4),
		o.back or rgb(24, 24, 30),
		o.material or M.SmoothPlastic,
		{ CanCollide = false, CanQuery = false, Name = "Sign" }
	)
	local gui = Instance.new("SurfaceGui")
	gui.Face = Enum.NormalId.Front
	gui.SizingMode = Enum.SurfaceGuiSizingMode.PixelsPerStud
	gui.PixelsPerStud = if w > 24 then 14 elseif w > 8 then 24 else 40
	gui.LightInfluence = if o.glow then 0 else 1
	if o.glow then
		gui.Brightness = 1.6
		p:AddTag("GlowSign")
	end
	gui.MaxDistance = 420
	local label = Instance.new("TextLabel")
	label.Size = UDim2.fromScale(0.92, 0.8)
	label.Position = UDim2.fromScale(0.04, 0.1)
	label.BackgroundTransparency = 1
	label.Text = text
	label.TextScaled = true
	label.TextColor3 = o.color or rgb(255, 255, 255)
	label.FontFace = Font.fromEnum(o.font or Enum.Font.GothamBlack)
	label.Parent = gui
	gui.Parent = p
	return p
end

------------------------------------------------------------------ mallas detalladas (ver MeshController)
-- La pieza `p` se verá como la malla `key` ("conjunto/ranura"), con el origen de la malla en `origin` (mundo).
function Kit.wear(p: BasePart, key: string, origin: CFrame, scale: Vector3?)
	p:SetAttribute("Mesh", key)
	p:SetAttribute("MeshAt", p.CFrame:ToObjectSpace(origin))
	if scale then
		p:SetAttribute("MeshScale", scale)
	end
end

-- Malla sin pieza provisional: solo se ve si este dispositivo puede crear mallas.
-- `props` admite además MeshAlpha, MeshLive, MeshThin, MeshShadow y MeshScale.
function Kit.mesh(self: Kit, key: string, cf: CFrame, color: Color3, material: Enum.Material?, props: { [string]: any }?): Part
	local p = Instance.new("Part")
	p.Size = Vector3.new(0.2, 0.2, 0.2)
	p.CFrame = self.cf * cf
	p.Transparency = 1
	finish(p, color, material or M.SmoothPlastic, Kit.DECO)
	p:SetAttribute("Mesh", key)
	for name, value in props or {} do
		if string.sub(name, 1, 4) == "Mesh" then
			p:SetAttribute(name, value)
		else
			(p :: any)[name] = value
		end
	end
	p.Parent = self.parent
	return p
end

-- Conjunto entero en una sola pieza invisible: cada ranura guarda su color y material en un atributo.
-- slots = { ranura = { color, material, { alpha, reflect, thin, shadow } } }
export type Slots = { [string]: { any } }
function Kit.meshSet(self: Kit, set: string, cf: CFrame, slots: Slots, scale: Vector3?): Part
	local p = Instance.new("Part")
	p.Size = Vector3.new(0.2, 0.2, 0.2)
	p.CFrame = self.cf * cf
	p.Transparency = 1
	finish(p, rgb(255, 255, 255), M.SmoothPlastic, Kit.DECO)
	p:SetAttribute("MeshSet", set)
	if scale then
		p:SetAttribute("MeshScale", scale)
	end
	for slot, s in slots do
		local c: Color3, o = s[1], s[3] or {}
		p:SetAttribute("Slot_" .. slot, string.format("%d,%d,%d,%s,%g,%g,%s%s", math.round(c.R * 255), math.round(c.G * 255), math.round(c.B * 255), (s[2] or M.SmoothPlastic).Name, o.alpha or 0, o.reflect or 0, if o.thin then "t" else "", if o.shadow then "s" else ""))
	end
	p.Parent = self.parent
	return p
end

-- Marca el modelo para que cada cliente lo vista. Atómico: llega entero o no llega.
function Kit.detailed(model: Model)
	local n = 0
	for _, d in model:GetDescendants() do
		if d:GetAttribute("Mesh") or d:GetAttribute("MeshSet") then
			n += 1
		end
	end
	model:SetAttribute("MeshParts", n)
	model.ModelStreamingMode = Enum.ModelStreamingMode.Atomic
	model:AddTag("MeshModel")
end

-- Punto de luz. Se etiqueta para que el cliente la encienda de noche y según calidad gráfica.
function Kit.light(self: Kit, part: BasePart, range: number, brightness: number, color: Color3, tag: string?): PointLight
	local l = Instance.new("PointLight")
	l.Range = range
	l.Brightness = brightness
	l.Color = color
	l.Shadows = false
	l.Parent = part
	if tag then
		part:AddTag(tag)
	end
	return l
end

return Kit
