--!strict
-- Construye el modelo 3D de una moto a partir de su configuración. Sirve igual para la moto
-- física de la partida y para la moto de exposición del garaje.
-- Jerarquía: Chassis --Lean--> Body --Steer--> Fork --FrontAxle--> FrontWheel
--                                Body --RearAxle--> RearWheel
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local BikeCatalog = require(script.Parent.BikeCatalog)
local Kit = require(script.Parent.Parent.Util.Kit)

local BikeFactory = {}
local M = Enum.Material
local rgb = Color3.fromRGB
type K = Kit.Kit

-- Geometría de cada carrocería: radios, batalla, asiento y altura de manillar
local SHAPES = require(script.Parent.Parent.Mesh.Bikes).SHAPES
BikeFactory.SHAPES = SHAPES
BikeFactory.CHASSIS_Y = 2.1 -- altura del centro del chasis sobre el suelo
-- Pegatina: altura, posición a lo largo y separación del centro
local STICKER = { scooter = { 1.5, 1.45, 0.72 }, sport = { 1.16, -0.35, 0.7 }, electric = { 1.95, -0.2, 0.62 }, trail = { 2.62, 1.45, 0.5 }, cruiser = { 2.6, -0.5, 0.63 } }

-- Color y material de cada ranura de las mallas
local function dress(k: K, set: string, slots: { [string]: { any } }, cf: CFrame?)
	for slot, s in slots do
		k:mesh(set .. "/" .. slot, cf or CFrame.new(), s[1], s[2], s[3])
	end
end
local BLACK = { rgb(30, 31, 35), M.SmoothPlastic }
local STEEL = { rgb(188, 192, 200), M.Metal, { Reflectance = 0.22 } }
local GLASS = { rgb(36, 46, 56), M.Glass, { MeshAlpha = 0.45, MeshShadow = false } }
local MIRROR = { rgb(170, 190, 206), M.Glass, { Reflectance = 0.45, MeshShadow = false } }
local AMBER = { rgb(255, 140, 30), M.Glass, { MeshShadow = false } }

local function joint(name: string, a: BasePart, b: BasePart, at: CFrame): Motor6D
	local j = Instance.new("Motor6D")
	j.Name = name
	j.C0 = a.CFrame:ToObjectSpace(at)
	j.C1 = b.CFrame:ToObjectSpace(at)
	j.Part0 = a
	j.Part1 = b
	j.Parent = a
	return j
end

-- Accesorios: piezas que se ven igual con mallas y sin ellas
local function keep<T>(p: T): T
	(p :: any):SetAttribute("MeshKeep", true)
	return p
end

-- Baúles especiales. Origen: centro del soporte; el morro de la moto está hacia -Z
local BOXES: { [string]: (k: K, color: Color3, trim: Color3) -> () } = {}
function BOXES.crate(k, c, t)
	for i = 0, 3 do
		for _, sx in { -1, 1 } do
			keep(k:deco(sx * 0.95, 0.05 + i * 0.4, 0, 0.1, 0.32, 1.9, if i % 2 == 0 then c else c:Lerp(t, 0.35), M.WoodPlanks))
		end
		for _, sz in { -0.95, 0.95 } do
			keep(k:deco(0, 0.05 + i * 0.4, sz, 1.9, 0.32, 0.1, if i % 2 == 0 then c else c:Lerp(t, 0.35), M.WoodPlanks))
		end
	end
	for _, sx in { -0.93, 0.93 } do
		for _, sz in { -0.93, 0.93 } do
			keep(k:deco(sx, 0, sz, 0.18, 1.7, 0.18, t, M.Wood))
		end
	end
	keep(k:deco(0, 0, 0, 1.8, 0.1, 1.8, t, M.Wood))
	for i = 0, 2 do -- las pizzas asoman
		keep(k:deco(0.04 * i, 0.9 + i * 0.26, 0, 1.6, 0.24, 1.6, if i % 2 == 0 then rgb(238, 226, 200) else rgb(206, 40, 34), M.SmoothPlastic))
	end
end
function BOXES.aero(k, c, t)
	keep(k:deco(0, 0.05, 0.25, 1.9, 1.3, 1.5, c, M.SmoothPlastic))
	keep(k:wedge(0, 0.05, -0.85, 1.9, 1.3, 0.7, 0, c, M.SmoothPlastic, Kit.DECO))
	keep(k:wedge(0, 1.35, 0.2, 1.7, 0.4, 1.6, 0, c, M.SmoothPlastic, Kit.DECO))
	for _, sx in { -1, 1 } do
		keep(k:boxAt(CFrame.new(sx * 0.97, 0.75, 0.1) * CFrame.Angles(-0.4, 0, 0), Vector3.new(0.05, 0.2, 1.5), t, M.Neon, Kit.DECO))
	end
	keep(k:deco(0, 0.5, 1.02, 1.5, 0.16, 0.05, rgb(255, 40, 30), M.Neon))
end
function BOXES.tower(k, c, t)
	for i = 0, 6 do
		keep(k:boxAt(CFrame.new(math.sin(i * 2.1) * 0.06, 0.2 + i * 0.33, 0) * CFrame.Angles(0, math.sin(i * 1.7) * 0.12, 0), Vector3.new(1.85, 0.29, 1.85), if i % 3 == 2 then t else c, M.SmoothPlastic, Kit.DECO))
	end
	for _, sx in { -0.5, 0.5 } do
		keep(k:deco(sx, 0, 0, 0.1, 2.4, 1.92, rgb(40, 42, 48), M.Fabric))
	end
end
function BOXES.neon(k, c, t)
	keep(k:deco(0, 0.08, 0, 1.8, 1.6, 1.8, c, M.SmoothPlastic)).Reflectance = 0.2
	for _, a in { -0.92, 0.92 } do
		for _, b in { -0.92, 0.92 } do
			keep(k:deco(a, 0.05, b, 0.09, 1.7, 0.09, t, M.Neon))
			keep(k:deco(0, 0.88 + a * 0.88, b, 1.9, 0.09, 0.09, t, M.Neon))
			keep(k:deco(b, 0.88 + a * 0.88, 0, 0.09, 0.09, 1.9, t, M.Neon))
		end
	end
end
function BOXES.oven(k, c, t)
	keep(k:deco(0, 0.02, 0, 1.9, 0.9, 1.9, c, M.Brick))
	keep(k:ball(0, 0.95, 0, 0.92, c:Lerp(rgb(230, 210, 190), 0.35), M.Brick, Kit.DECO))
	keep(k:rod(CFrame.new(0, 0.75, 0.93) * CFrame.Angles(0, math.pi / 2, 0), 0.42, 0.16, rgb(30, 22, 20), M.Slate, Kit.DECO))
	keep(k:rod(CFrame.new(0, 0.68, 1) * CFrame.Angles(0, math.pi / 2, 0), 0.27, 0.12, t, M.Neon, Kit.DECO))
	keep(k:cyl(0.35, 1.5, -0.35, 0.17, 0.9, rgb(70, 72, 78), M.Metal, Kit.DECO))
	keep(k:cyl(0.35, 2.4, -0.35, 0.25, 0.1, rgb(70, 72, 78), M.Metal, Kit.DECO))
end
function BOXES.fridge(k, c, t)
	keep(k:deco(0, 0.05, 0, 1.7, 2.1, 1.6, c, M.SmoothPlastic)).Reflectance = 0.1
	keep(k:deco(0, 1.45, 0.02, 1.74, 0.07, 1.62, t, M.Metal))
	keep(k:deco(0.6, 0.6, 0.86, 0.1, 0.7, 0.1, t, M.Metal))
	keep(k:deco(0.6, 1.6, 0.86, 0.1, 0.35, 0.1, t, M.Metal))
	keep(k:deco(-0.3, 1.7, 0.82, 0.6, 0.22, 0.05, rgb(206, 40, 34), M.SmoothPlastic))
end
function BOXES.chest(k, c, t)
	keep(k:deco(0, 0.02, 0, 1.9, 1, 1.5, c, M.WoodPlanks))
	keep(k:rod(CFrame.new(0, 1.02, 0), 0.75, 1.9, c:Lerp(rgb(0, 0, 0), 0.12), M.WoodPlanks, Kit.DECO))
	for _, x in { -0.7, 0, 0.7 } do
		keep(k:deco(x, 0, 0, 0.16, 1.02, 1.56, t, M.Metal))
		keep(k:rod(CFrame.new(x, 1.02, 0), 0.79, 0.16, t, M.Metal, Kit.DECO))
	end
	keep(k:deco(0, 0.75, 0.8, 0.4, 0.45, 0.12, t, M.Metal))
end

local function wheel(model: Model, name: string, cf: CFrame, r: number, width: number, rims: any, brake: Color3): BasePart
	local holder = Instance.new("Model")
	holder.Name = name
	local k = Kit.new(cf, holder)
	local tire = k:rod(CFrame.new(), r, width, rgb(24, 24, 26), M.Rubber)
	tire.Name = "Tire"
	k:rod(CFrame.new(), r * 0.72, width + 0.04, rgb(34, 35, 40), M.Metal, Kit.DECO)
	k:rod(CFrame.new(), r * 0.2, width + 0.3, rims.color, M.Metal, Kit.DECO)
	for i = 1, rims.spokes do
		k:boxAt(CFrame.Angles(i / rims.spokes * math.pi * 2, 0, 0) * CFrame.new(0, r * 0.38, 0), Vector3.new(width + 0.1, r * 0.76, if rims.spokes > 6 then 0.07 else 0.2), rims.color, M.Metal, Kit.DECO)
	end
	k:rod(CFrame.new(width / 2 + 0.06, 0, 0), r * 0.46, 0.06, brake, M.DiamondPlate, Kit.DECO)
	if rims.neon then
		k:rod(CFrame.new(), r * 0.76, width + 0.07, rims.neon, M.Neon, Kit.DECO)
		k:rod(CFrame.new(), r * 0.69, width + 0.09, rgb(24, 24, 28), M.Metal, Kit.DECO)
	end
	local set = string.format("wheel_%.3g_%.3g_%d", r, width, rims.spokes)
	Kit.wear(tire, set .. "/tire", cf)
	dress(k, set, {
		rim = { rims.color, M.Metal, { Reflectance = 0.18 } },
		disc = { brake:Lerp(rgb(170, 174, 180), 0.55), M.Metal, { Reflectance = 0.1, MeshShadow = false } },
	})
	if rims.neon then
		local glow = k:mesh(set .. "/neon", CFrame.new(), rims.neon, M.Neon, { MeshShadow = false })
		glow.Name = "LedStrip"
		glow:SetAttribute("MeshLive", true)
		glow:SetAttribute("Rainbow", rims.rainbow == true)
	end
	holder.PrimaryPart = tire
	holder.Parent = model
	return tire
end

function BikeFactory.build(bikeId: string, loadout: BikeCatalog.Loadout, parent: Instance?): Model
	local bike = BikeCatalog.bikeById[bikeId] or BikeCatalog.BIKES[1]
	local function look(slot: string): any
		local parts = BikeCatalog.partById[slot]
		local p = parts[loadout[slot]] or parts[BikeCatalog.defaultLoadout(bike.id)[slot]]
		return p.look
	end
	local shape = (SHAPES :: any)[bike.body]
	local paintLook = look("paint")
	local paint: Color3 = paintLook.color
	local paintProps: { [string]: any } = { CanCollide = false, CanQuery = false, Reflectance = if paintLook.chrome then 0.35 else 0.1 }
	local paintMat = if paintLook.chrome then M.Metal else M.SmoothPlastic
	local dark, steel = rgb(34, 35, 40), rgb(170, 175, 184)
	local lift: number = look("suspension").lift

	local model = Instance.new("Model")
	model.Name = "Bike"
	model:SetAttribute("BikeId", bike.id)
	model:SetAttribute("Body", bike.body)

	-- Chasis físico: caja sin fricción; su centro está a RIDE_HEIGHT del suelo
	local chassis = Kit.new(CFrame.new(), model):box(0, 1.35, 0, 1.7, 1.5, 5, dark, M.SmoothPlastic, { Transparency = 1, CastShadow = false })
	chassis.Name = "Chassis"
	chassis.RootPriority = 100
	chassis.CustomPhysicalProperties = PhysicalProperties.new(1.6, 0, 0, 100, 100)
	model.PrimaryPart = chassis

	local body = Instance.new("Model")
	body.Name = "Body"
	body.Parent = model
	local b = Kit.new(CFrame.new(0, lift, 0), body)
	local core = b:box(0, 1.25, 0.1, 0.7, 0.8, 2.6, dark, M.Metal, { CanCollide = false, CanQuery = false })
	core.Name = "Core"
	body.PrimaryPart = core

	local function painted(cf: CFrame, size: Vector3): Part
		return b:boxAt(cf, size, paint, paintMat, paintProps)
	end
	local function paintedWedge(x: number, y: number, z: number, w: number, h: number, d: number, yaw: number)
		b:wedge(x, y, z, w, h, d, yaw, paint, paintMat, paintProps)
	end
	local function trim(cf: CFrame, size: Vector3, color: Color3?, mat: Enum.Material?): Part
		return b:boxAt(cf, size, color or dark, mat or M.Metal, Kit.DECO)
	end
	local seatColor: Color3 = look("seat").color
	local engineColor: Color3 = look("engine").color
	local kind = bike.body
	local sideZ, sideY = 1.4, 2.1 -- dónde van vinilos y pegatinas

	if kind == "scooter" then
		trim(CFrame.new(0, 1.2, -0.35), Vector3.new(1.3, 0.28, 1.9), rgb(60, 60, 66), M.Rubber) -- plataforma
		painted(CFrame.new(0, 2.35, -1.55) * CFrame.Angles(0.16, 0, 0), Vector3.new(1.55, 2.5, 0.28)) -- escudo
		painted(CFrame.new(0, 1.95, 1.45), Vector3.new(1.35, 1.25, 2.3))
		b:rod(CFrame.new(0, 2, 2.6), 0.66, 1.3, paint, paintMat, paintProps)
		b:rod(CFrame.new(0, 2, 0.35), 0.62, 1.3, paint, paintMat, paintProps)
		trim(CFrame.new(0, 2.66, 1.35), Vector3.new(1.1, 0.34, 2.3), seatColor, M.Leather)
		for _, sx in { -1, 1 } do
			b:rod(CFrame.new(sx * 0.7, 1.75, 1.75), 0.62, 0.16, steel, M.Metal, Kit.DECO)
		end
		trim(CFrame.new(0, 1.35, 1.2), Vector3.new(0.9, 0.7, 1.3), engineColor)
		sideY = 2
	elseif kind == "sport" then
		painted(CFrame.new(0, 2.75, -0.35) * CFrame.Angles(0.1, 0, 0), Vector3.new(1.15, 0.95, 1.7)) -- depósito
		painted(CFrame.new(0, 1.95, -1.1), Vector3.new(1.5, 1.6, 1.5))
		paintedWedge(0, 1.2, -2.05, 1.4, 1.9, 0.8, 0)
		b:wedge(0, 3.1, -1.7, 1, 0.85, 0.9, 0, rgb(120, 170, 196), M.Glass, { CanCollide = false, CanQuery = false, Transparency = 0.35 })
		paintedWedge(0, 2.6, 2.1, 1, 0.75, 1.6, 0)
		trim(CFrame.new(0, 2.78, 0.95), Vector3.new(0.95, 0.3, 1.3), seatColor, M.Leather)
		trim(CFrame.new(0, 1.35, 0), Vector3.new(1.1, 1, 1.7), engineColor)
		for _, sx in { -1, 1 } do
			painted(CFrame.new(sx * 0.63, 1.5, -0.3) * CFrame.Angles(0.28, 0, 0), Vector3.new(0.14, 1.3, 2.3))
		end
		sideY, sideZ = 1.7, -0.4
	elseif kind == "electric" then
		painted(CFrame.new(0, 2.55, -0.55) * CFrame.Angles(0.2, 0, 0), Vector3.new(1.05, 0.9, 2))
		painted(CFrame.new(0, 1.7, -0.2), Vector3.new(1.2, 1.35, 2.4))
		paintedWedge(0, 1.4, -1.8, 1.2, 1.7, 1, 0)
		paintedWedge(0, 2.5, 2, 0.9, 0.55, 1.8, 0)
		trim(CFrame.new(0, 2.7, 0.95), Vector3.new(0.9, 0.24, 1.4), seatColor, M.Leather)
		local glow = if bike.id == "neon_phantom" then rgb(200, 90, 255) else rgb(70, 230, 255)
		for _, sx in { -1, 1 } do
			trim(CFrame.new(sx * 0.62, 1.8, -0.2) * CFrame.Angles(0.4, 0, 0), Vector3.new(0.08, 0.14, 2.2), glow, M.Neon)
			trim(CFrame.new(sx * 0.62, 1.4, -0.2), Vector3.new(0.08, 0.5, 1.2), engineColor)
		end
		trim(CFrame.new(0, 2.85, 2.88), Vector3.new(0.8, 0.1, 0.1), glow, M.Neon)
		sideY = 2.2
		sideZ = -0.3
	elseif kind == "trail" then
		painted(CFrame.new(0, 3, -0.4) * CFrame.Angles(0.14, 0, 0), Vector3.new(1, 0.8, 1.6))
		for _, sx in { -1, 1 } do
			painted(CFrame.new(sx * 0.55, 2.7, -1) * CFrame.Angles(0.5, sx * 0.2, 0), Vector3.new(0.12, 1.2, 1.2))
			painted(CFrame.new(sx * 0.42, 2.7, 1.5) * CFrame.Angles(-0.12, 0, 0), Vector3.new(0.12, 0.8, 1.5))
		end
		painted(CFrame.new(0, 3.35, 2.3) * CFrame.Angles(0.2, 0, 0), Vector3.new(0.7, 0.12, 1.5))
		trim(CFrame.new(0, 3.2, 0.95), Vector3.new(0.8, 0.28, 2.2), seatColor, M.Leather)
		trim(CFrame.new(0, 1.75, -0.1), Vector3.new(0.95, 1.2, 1.5), engineColor)
		trim(CFrame.new(0, 1.05, -0.1), Vector3.new(0.8, 0.14, 1.8), steel, M.DiamondPlate)
		sideY, sideZ = 2.7, 1.5
	else
		painted(CFrame.new(0, 2.6, -0.45) * CFrame.Angles(0.2, 0, 0), Vector3.new(1.1, 0.8, 1.9))
		b:rod(CFrame.new(0, 2.68, -0.45) * CFrame.Angles(0.2, math.pi / 2, 0), 0.5, 1.9, paint, paintMat, paintProps)
		painted(CFrame.new(0, 2.15, 2.25) * CFrame.Angles(-0.3, 0, 0), Vector3.new(1.15, 0.24, 2.1))
		trim(CFrame.new(0, 2.3, 0.95), Vector3.new(1.1, 0.34, 1.6), seatColor, M.Leather)
		for _, s in { -1, 1 } do
			b:rod(CFrame.new(0, 1.75, -0.1 + s * 0.42) * CFrame.Angles(s * -0.42, 0, math.pi / 2), 0.4, 1.5, engineColor, M.Metal, Kit.DECO)
		end
		b:rod(CFrame.new(0, 1.1, -0.1), 0.55, 1.2, steel, M.Metal, Kit.DECO)
		sideY, sideZ = 2.6, -0.45
	end

	-- Basculante, estriberas y caballete
	for _, sx in { -1, 1 } do
		trim(CFrame.new(sx * 0.42, (shape.r + 1.3) / 2, (shape.rear + 0.4) / 2 + 0.2) * CFrame.Angles(math.atan2(1.3 - shape.r, shape.rear - 0.4), 0, 0), Vector3.new(0.16, 0.24, shape.rear - 0.1), steel)
		trim(CFrame.new(sx * 0.85, 1.25, 0.25), Vector3.new(0.6, 0.12, 0.35), dark, M.Rubber)
		b:rod(CFrame.new(sx * 0.42, 1.9, shape.rear - 0.55) * CFrame.Angles(0.35, 0, math.pi / 2), 0.13, 1.3, look("suspension").color, M.Metal, Kit.DECO)
	end
	-- Escape
	local ex = look("exhaust")
	if bike.engine ~= "electric" then
		for i = 1, ex.pipes do
			local x = if i == 1 then 0.72 else -0.72
			b:rod(CFrame.new(x, 1.3, shape.rear - 0.1) * CFrame.Angles(0, math.pi / 2, 0) * CFrame.Angles(0, 0, -0.14), 0.2, 2, ex.color, M.Metal, Kit.DECO)
			local tip = b:rod(CFrame.new(x, 1.46, shape.rear + 0.95) * CFrame.Angles(0, math.pi / 2, 0), 0.15, 0.3, rgb(20, 20, 22), M.Metal, Kit.DECO)
			tip.Name = "ExhaustTip"
			tip:SetAttribute("Flame", ex.flame == true)
		end
	end
	-- Luces
	local tail = trim(CFrame.new(0, 2.35, shape.rear + 0.95), Vector3.new(0.8, 0.24, 0.12), rgb(150, 18, 16), M.Glass)
	tail.Name = "TailLight"
	trim(CFrame.new(0, 1.85, shape.rear + 1), Vector3.new(0.8, 0.5, 0.06), rgb(240, 240, 234), M.SmoothPlastic)

	-- Vinilos (a los dos lados)
	local vinyl = look("vinyl")
	for _, sx in { -1, 1 } do
		local x = sx * (if kind == "scooter" then 0.7 elseif kind == "sport" then 0.72 elseif kind == "trail" then 0.5 else 0.64)
		if vinyl.kind == "racing" then
			for _, o in { 0.12, -0.12 } do
				trim(CFrame.new(x, sideY + o, sideZ), Vector3.new(0.05, 0.12, 1.7), vinyl.color, M.SmoothPlastic)
			end
		elseif vinyl.kind == "flames" then
			for i = 0, 3 do
				trim(CFrame.new(x, sideY - 0.1 + (i % 2) * 0.22, sideZ - 0.6 + i * 0.42) * CFrame.Angles(0.45, 0, 0), Vector3.new(0.05, 0.2, 0.9 - i * 0.1), if i % 2 == 0 then vinyl.color else rgb(255, 220, 80), M.SmoothPlastic)
			end
		elseif vinyl.kind == "checker" then
			for i = 0, 7 do
				trim(CFrame.new(x, sideY + (if i % 2 == 0 then 0.11 else -0.11), sideZ - 0.77 + i * 0.22), Vector3.new(0.05, 0.22, 0.22), if i % 2 == 0 then vinyl.color else rgb(250, 250, 250), M.SmoothPlastic)
			end
		elseif vinyl.kind == "tricolor" then
			for i, c in { rgb(34, 138, 78), rgb(250, 250, 246), rgb(206, 40, 34) } do
				trim(CFrame.new(x, sideY + 0.32 - i * 0.16, sideZ), Vector3.new(0.05, 0.16, 1.7), c, M.SmoothPlastic)
			end
		end
	end
	local sticker = look("sticker")
	if sticker.text then
		for _, sx in { -1, 1 } do
			local at = (STICKER :: any)[kind]
			local s = b:sign(sx * at[3], at[1], at[2], 1, 0.28, sticker.text, { color = sticker.color, back = paint:Lerp(rgb(0, 0, 0), 0.35), yaw = sx * -90, depth = 0.04 })
			s.Name = "Sticker"
			s:SetAttribute("MeshKeep", true)
		end
	end
	-- LED bajo el chasis
	local led = look("led")
	if led.color then
		for _, sx in { -1, 1 } do
			local strip = trim(CFrame.new(sx * 0.5, 0.98, 0), Vector3.new(0.08, 0.08, 2.8), led.color, M.Neon)
			strip.Name = "LedStrip"
			strip:SetAttribute("MeshKeep", true)
			strip:SetAttribute("Rainbow", led.rainbow == true)
		end
		local l = Instance.new("PointLight")
		l.Name = "LedLight"
		l.Color = led.color
		l.Range = 9
		l.Brightness = 2.2
		l.Shadows = false
		l.Parent = core
	end
	-- Baúl de pizzas sobre la parrilla trasera
	local box = table.clone(look("box"))
	box.color = look("boxcolor").color or box.color
	local rackLook = look("rack")
	local by = shape.seatY + 0.05 + rackLook.rise
	local bz = shape.rear + 0.55
	trim(CFrame.new(0, by - 0.1, bz), Vector3.new(1.5, 0.12, 1.7), steel, M.DiamondPlate)
	if rackLook.rise > 0.1 then
		for _, sx in { -0.6, 0.6 } do
			keep(trim(CFrame.new(sx, by - 0.1 - rackLook.rise / 2, bz), Vector3.new(0.12, rackLook.rise, 1.2), steel))
		end
	end
	if rackLook.back then
		for _, sx in { -0.75, 0.75 } do
			keep(b:cyl(sx, by, bz + 1.12, 0.07, 2.3, rgb(214, 218, 224), M.Metal, Kit.DECO))
		end
		keep(b:rod(CFrame.new(0, by + 2.3, bz + 1.12), 0.07, 1.6, rgb(214, 218, 224), M.Metal, Kit.DECO))
		keep(trim(CFrame.new(0, by + 1.95, bz + 1.12), Vector3.new(1.3, 0.4, 0.14), seatColor, M.Leather))
	end
	if box.kind then
		BOXES[box.kind](b:at(CFrame.new(0, by, bz)), box.color, box.trim)
	elseif box.slice then
		b:wedge(0, by, bz, 2, 1.7, 2, 180, box.color, M.SmoothPlastic, { CanCollide = false, CanQuery = false })
		b:boxAt(CFrame.new(0, by + 0.85, bz - 1.05), Vector3.new(2.1, 1.8, 0.3), rgb(214, 150, 78), M.Sandstone, Kit.DECO)
		for i, o in { { -0.45, 0.5 }, { 0.4, 0.2 }, { 0, -0.4 } } do
			b:rod(CFrame.new(o[1], by + 1 - o[2] * 0.75 + i * 0.02, bz + o[2] * 0.9) * CFrame.Angles(math.atan2(1.7, 2), 0, 0) * CFrame.Angles(0, 0, math.pi / 2), 0.32, 0.12, box.trim, M.SmoothPlastic, Kit.DECO)
		end
	else
		b:boxAt(CFrame.new(0, by + 0.85, bz), Vector3.new(2, 1.6, 1.9), box.color, M.SmoothPlastic, { CanCollide = false, CanQuery = false })
		b:boxAt(CFrame.new(0, by + 1.68, bz), Vector3.new(2.1, 0.16, 2), box.trim, M.SmoothPlastic, Kit.DECO)
		for _, sx in { -1, 1 } do
			b:sign(sx * 1, by + 0.42, bz, 1.4, 0.8, "PIZZA\nRUSH", { color = box.trim, back = box.color, yaw = sx * -90, depth = 0.03, font = Enum.Font.LuckiestGuy }):SetAttribute("MeshKeep", true)
		end
		b:sign(0, by + 0.42, bz + 0.95, 1.5, 0.8, "PIZZA RUSH", { color = box.trim, back = box.color, yaw = 180, depth = 0.03, font = Enum.Font.LuckiestGuy }):SetAttribute("MeshKeep", true)
	end

	-- Luces del baúl
	local boxTop = by + (if box.kind == "tower" then 2.4 elseif box.kind == "oven" or box.kind == "fridge" then 2.2 elseif box.kind == "crate" then 1.72 else 1.8)
	local boxLight = look("boxlight")
	if boxLight.kind == "taxi" then
		keep(b:sign(0, boxTop, bz, 1.5, 0.5, "PIZZA", { color = rgb(196, 30, 26), back = boxLight.color, glow = true, depth = 0.5, font = Enum.Font.LuckiestGuy }))
		b:light(keep(trim(CFrame.new(0, boxTop - 0.04, bz), Vector3.new(1.3, 0.08, 0.5), boxLight.color, M.Neon)), 12, 1.4, boxLight.color)
	elseif boxLight.kind == "siren" then
		for i, sx in { -0.32, 0.32 } do
			local lamp = keep(b:cyl(sx, boxTop - 0.05, bz, 0.22, 0.42, if i == 1 then rgb(255, 40, 30) else rgb(40, 90, 255), M.Neon, Kit.DECO))
			lamp.Name = "Siren"
			lamp:SetAttribute("Side", i)
			b:light(lamp, 14, 2, lamp.Color)
		end
	elseif boxLight.kind == "strip" then
		for _, sx in { -1.03, 1.03 } do
			for _, y in { 0.1, 1.5 } do
				local strip = keep(trim(CFrame.new(sx, by + y, bz), Vector3.new(0.07, 0.08, 1.9), boxLight.color, M.Neon))
				strip.Name = "LedStrip"
				strip:SetAttribute("Rainbow", boxLight.rainbow == true)
			end
		end
	end
	-- Alerón
	local wing = look("wing").kind
	if wing then
		local z = bz + 1.35
		if wing == "lip" then
			keep(b:wedge(0, by - 0.35, z - 0.15, 1.4, 0.4, 0.8, 0, paint, paintMat, paintProps))
		elseif wing == "fins" then
			for _, sx in { -1, 1 } do
				keep(b:wedge(sx * 1.12, by + 0.2, bz + 0.45, 0.1, 1.5, 1.7, 0, paint, paintMat, paintProps))
				keep(b:wedge(sx * 0.62, shape.seatY - 1.1, shape.front * 0.45, 0.08, 0.7, 1.1, 0, paint, paintMat, paintProps))
			end
		else
			for i = 0, if wing == "double" then 1 else 0 do
				local y = by + 2.15 + i * 0.5
				keep(b:boxAt(CFrame.new(0, y, z) * CFrame.Angles(0.2, 0, 0), Vector3.new(2.7 - i * 0.3, 0.09, 0.75), paint, paintMat, paintProps))
			end
			for _, sx in { -1, 1 } do
				keep(trim(CFrame.new(sx * 0.7, by + 0.95, z), Vector3.new(0.09, 2.4, 0.3), rgb(36, 38, 44), M.Metal))
				keep(trim(CFrame.new(sx * 1.36, by + 2.25, z), Vector3.new(0.07, 0.7, 1), rgb(36, 38, 44), M.SmoothPlastic))
			end
		end
	end
	-- Defensas y maletas
	local guards = look("guards")
	for _, sx in if guards.kind then { -1, 1 } else {} do
		if guards.kind == "bars" then
			for _, z in { -1.05, -0.35 } do
				keep(b:cyl(sx * 1.02, 1.05, z, 0.07, 1.1, guards.color, M.Metal, Kit.DECO))
			end
			for _, y in { 1.05, 2.15 } do
				keep(b:rod(CFrame.new(sx * 1.02, y, -0.7) * CFrame.Angles(0, math.pi / 2, 0), 0.07, 0.75, guards.color, M.Metal, Kit.DECO))
				keep(b:rod(CFrame.new(sx * 0.72, y, -0.7), 0.06, 0.6, guards.color, M.Metal, Kit.DECO))
			end
		elseif guards.kind == "panniers" then
			local g = b:at(CFrame.new(sx * 1.12, 1.55, shape.rear - 0.05))
			keep(g:deco(0, 0, 0, 0.62, 1.15, 1.7, guards.color, M.DiamondPlate))
			keep(g:deco(0, 1.15, 0, 0.68, 0.12, 1.78, guards.color:Lerp(rgb(20, 20, 24), 0.4), M.Metal))
			for _, z in { -0.5, 0.5 } do
				keep(g:deco(sx * 0.32, 0.85, z, 0.06, 0.4, 0.16, rgb(24, 24, 28), M.Metal))
			end
		else
			local g = b:at(CFrame.new(sx * 1.05, 1.5, shape.rear - 0.05))
			keep(g:deco(0, 0, 0, 0.5, 1, 1.5, guards.color, M.Leather))
			keep(g:deco(sx * 0.05, 0.5, 0, 0.52, 0.58, 1.56, guards.color:Lerp(rgb(0, 0, 0), 0.2), M.Leather))
			for _, z in { -0.4, 0.4 } do
				keep(g:deco(sx * 0.3, 0.2, z, 0.06, 0.6, 0.12, rgb(206, 178, 110), M.Metal))
			end
		end
	end
	-- Banderín al viento
	local flag = look("flag")
	if flag.text then
		keep(b:cyl(-0.95, by - 0.2, bz + 0.85, 0.04, 4.4, rgb(214, 218, 224), M.Metal, Kit.DECO))
		keep(b:sign(-0.95, by + 3.3, bz + 1.45, 1.1, 0.75, flag.text, { color = if flag.color == rgb(236, 236, 236) then rgb(20, 20, 20) else rgb(255, 255, 255), back = flag.color, yaw = 90, depth = 0.05 }))
		keep(b:sign(-0.99, by + 3.3, bz + 1.45, 1.1, 0.75, flag.text, { color = if flag.color == rgb(236, 236, 236) then rgb(20, 20, 20) else rgb(255, 255, 255), back = flag.color, yaw = -90, depth = 0.05 }))
	end
	-- Estela
	local wake = look("trail")
	if wake.color then
		local a, z = Instance.new("Attachment"), Instance.new("Attachment")
		a.Position, z.Position = Vector3.new(-0.45, 0.1, shape.rear + 0.9), Vector3.new(0.45, 0.1, shape.rear + 0.9)
		a.Parent, z.Parent = core, core
		local t = Instance.new("Trail")
		t.Name = "BikeTrail"
		t.Attachment0, t.Attachment1 = a, z
		t.Color = if wake.rainbow
			then ColorSequence.new({ ColorSequenceKeypoint.new(0, rgb(255, 60, 60)), ColorSequenceKeypoint.new(0.3, rgb(255, 220, 60)), ColorSequenceKeypoint.new(0.6, rgb(60, 230, 120)), ColorSequenceKeypoint.new(1, rgb(80, 100, 255)) })
			else ColorSequence.new(wake.color, wake.color2 or wake.color)
		t.Transparency = NumberSequence.new(0.15, 1)
		t.LightEmission = 0.8
		t.Lifetime = 0.9
		t.WidthScale = NumberSequence.new(1, 0.2)
		t.Enabled = false
		t.Parent = core
	end

	-- Dirección: horquilla, manillar, faro, espejos y rueda delantera
	local fork = Instance.new("Model")
	fork.Name = "Fork"
	fork.Parent = model
	local pivot = CFrame.new(0, lift, 0)
	local f = Kit.new(pivot, fork)
	local bar = look("handlebar")
	local barY, barZ = shape.barY + bar.rise, shape.barZ
	local column = f:boxAt(CFrame.lookAt(Vector3.new(0, (shape.barY + shape.r) / 2, (barZ + shape.front) / 2), Vector3.new(0, shape.r, shape.front)), Vector3.new(0.3, 0.3, 0.6), steel, M.Metal, Kit.DECO)
	column.Name = "Column"
	fork.PrimaryPart = column
	for _, sx in { -1, 1 } do
		local top, bottom = Vector3.new(sx * 0.3, shape.barY - 0.3, barZ - 0.05), Vector3.new(sx * (shape.tire / 2 + 0.16), shape.r, shape.front)
		f:rod(CFrame.lookAt(top:Lerp(bottom, 0.5), bottom) * CFrame.Angles(0, math.pi / 2, 0), 0.12, (top - bottom).Magnitude, if sx > 0 then look("suspension").color else steel, M.Metal, Kit.DECO)
		f:rod(CFrame.new(sx * 0.62 * bar.width, barY, barZ), 0.09, 0.9 * bar.width, steel, M.Metal, Kit.DECO)
		local grip = f:rod(CFrame.new(sx * 1.2 * bar.width, barY - 0.02, barZ + 0.1), 0.14, 0.62, rgb(26, 26, 28), M.Rubber, Kit.DECO)
		grip.Name = if sx < 0 then "GripL" else "GripR"
		if bar.rise > 0.1 then
			f:boxAt(CFrame.new(sx * 0.3, shape.barY + bar.rise / 2, barZ), Vector3.new(0.12, bar.rise + 0.2, 0.12), steel, M.Metal, Kit.DECO)
		end
		f:rod(CFrame.new(sx * 0.95 * bar.width, barY + 0.45, barZ - 0.1) * CFrame.Angles(0, math.pi / 2, 0), 0.24, 0.08, rgb(150, 170, 190), M.Glass, Kit.DECO)
		f:boxAt(CFrame.new(sx * 0.95 * bar.width, barY + 0.2, barZ - 0.06), Vector3.new(0.06, 0.4, 0.06), dark, M.Metal, Kit.DECO)
	end
	f:boxAt(CFrame.new(0, shape.r * 2 + 0.16, shape.front + 0.1), Vector3.new(shape.tire + 0.3, 0.12, 1.5), paint, paintMat, paintProps) -- guardabarros
	-- En las carenadas el faro va en el morro y no gira con el manillar
	local faired = kind == "sport" or kind == "electric"
	-- Cúpula: tres paños de cristal delante del manillar
	local shield = look("windshield")
	if shield.h then
		local on = (if faired then b else f):at(CFrame.new(0, shape.barY - (if faired then 0.15 else 0), barZ - (if faired then 0.75 else 0.45)) * CFrame.Angles(0.45, 0, 0))
		local glassy = { CanCollide = false, CanQuery = false, CastShadow = false, Transparency = 0.42, Reflectance = 0.15 }
		keep(on:boxAt(CFrame.new(0, shield.h / 2, 0), Vector3.new(0.9, shield.h, 0.05), shield.color, M.Glass, glassy))
		for _, sx in { -1, 1 } do
			keep(on:boxAt(CFrame.new(sx * 0.62, shield.h * 0.44, 0.16) * CFrame.Angles(0, sx * -0.75, 0), Vector3.new(0.5, shield.h * 0.86, 0.05), shield.color, M.Glass, glassy))
		end
	end
	local lamp = (if faired then b else f):rod(CFrame.new(0, shape.barY - (if faired then 0.85 else 0.35), barZ - (if faired then 1 else 0.5)) * CFrame.Angles(0, math.pi / 2, 0), 0.34, 0.3, rgb(255, 250, 230):Lerp(look("headlight").color, 0.6), M.Glass, Kit.DECO)
	lamp.Name = "HeadLight"
	local spot = Instance.new("SpotLight")
	spot.Face = Enum.NormalId.Right -- el eje X del cilindro girado 90° mira a -Z
	spot.Angle = 86
	spot.Range = 60 -- el máximo de Roblox
	spot.Brightness = 7
	spot.Color = look("headlight").color
	spot.Shadows = false
	spot.Enabled = false
	spot.Parent = lamp

	local rims, tires, brakes = look("rims"), look("tires"), look("brakes")
	local glow = look("wheelglow")
	if glow.color then
		rims = { spokes = rims.spokes, color = rims.color, neon = glow.color, rainbow = glow.rainbow }
	end
	-- Mallas detalladas
	local coat = { paint, paintMat, { Reflectance = if paintLook.chrome then 0.4 else 0.16 } }
	local metal = { engineColor, M.Metal, { Reflectance = 0.08 } }
	local spring = { look("suspension").color, M.Metal, { Reflectance = 0.1 } }
	local calipers = { brakes.color, M.Metal }
	dress(b, "bike_" .. kind, {
		paint = coat, black = BLACK, steel = STEEL, metal = metal, sus = spring, seat = { seatColor, M.Leather },
		amber = AMBER, plate = { rgb(240, 240, 234), M.SmoothPlastic },
	})
	if faired then
		dress(b, "bike_" .. kind, { glass = GLASS, mirror = MIRROR })
	end
	if kind == "electric" then
		dress(b, "bike_electric", { glow = { if bike.id == "neon_phantom" then rgb(200, 90, 255) else rgb(70, 230, 255), M.Neon, { MeshShadow = false } } })
	end
	dress(f, "fork_" .. kind, { paint = coat, black = BLACK, steel = STEEL, sus = spring, brake = calipers })
	dress(f, string.format("bar_%s_%.3g_%.3g", kind, bar.rise, bar.width), { black = BLACK, steel = STEEL, grip = { rgb(26, 26, 28), M.Rubber } })
	if not faired then
		dress(f, string.format("bar_%s_%.3g_%.3g", kind, bar.rise, bar.width), { mirror = MIRROR })
	end
	if kind == "trail" then
		dress(f, string.format("bar_%s_%.3g_%.3g", kind, bar.rise, bar.width), { paint = coat })
	end
	if bike.engine ~= "electric" then
		for i = 1, ex.pipes do
			dress(b, `pipe_{kind}_{if i == 1 then "R" else "L"}`, { can = { ex.color, M.Metal, { Reflectance = 0.2 } }, steel = STEEL, black = BLACK })
		end
	end
	if vinyl.kind then
		local c: Color3 = vinyl.color
		local colors = if vinyl.kind == "flames" then { c, rgb(255, 226, 90) } elseif vinyl.kind == "checker" then { c, rgb(248, 248, 246) } elseif vinyl.kind == "tricolor" then { rgb(34, 138, 78), rgb(250, 250, 246), rgb(206, 40, 34) } else { c }
		for i, slot in { "a", "b", "c" } do
			if colors[i] then
				dress(b, `vinyl_{kind}_{vinyl.kind}`, { [slot] = { colors[i], M.SmoothPlastic, { Reflectance = 0.08, MeshShadow = false } } })
			end
		end
	end
	local boxAt = CFrame.new(0, by, bz)
	if box.kind then
		-- Los especiales ya están completos
	elseif box.slice then
		dress(b, "case_slice", { case = { box.color, M.SmoothPlastic }, crust = { rgb(206, 140, 72), M.Sandstone }, trim = { box.trim, M.SmoothPlastic } }, boxAt)
	else
		dress(b, "case_case", { case = { box.color, M.SmoothPlastic, { Reflectance = 0.06 } }, trim = { box.trim, M.SmoothPlastic }, black = BLACK, steel = STEEL }, boxAt)
	end
	for part, key in { [tail] = "bike_" .. kind .. "/tail", [lamp] = (if faired then "bike_" else "fork_") .. kind .. "/head" } :: any do
		Kit.wear(part, key, pivot)
		part:SetAttribute("MeshLive", true)
		part:SetAttribute("MeshShadow", false)
	end
	local width = shape.tire * tires.width
	local fw = wheel(model, "FrontWheel", CFrame.new(0, shape.r, shape.front), shape.r, width, rims, brakes.color)
	local rw = wheel(model, "RearWheel", CFrame.new(0, shape.r, shape.rear), shape.r, if kind == "cruiser" then width * 1.35 else width, rims, brakes.color)

	-- Asiento: aquí se sienta el personaje
	local seat = Instance.new("Seat")
	seat.Name = "RiderSeat"
	seat.Size = Vector3.new(1, 0.3, 1.2)
	seat.CFrame = CFrame.new(0, shape.seatY + lift, shape.seatZ)
	seat.Transparency = 1
	seat.CanCollide = false
	seat.CanTouch = false
	seat.CanQuery = false
	seat.Parent = body

	-- Uniones. Todo cuelga del chasis y no pesa: solo cuenta la masa del chasis.
	joint("Lean", chassis, core, CFrame.new())
	joint("Steer", core, column, pivot * CFrame.new(0, shape.barY, barZ) * CFrame.Angles(0.3, 0, 0))
	joint("FrontAxle", column, fw, CFrame.new(0, shape.r, shape.front))
	joint("RearAxle", core, rw, CFrame.new(0, shape.r, shape.rear))
	local roots = { [body] = core, [fork] = column, [fw.Parent :: any] = fw, [rw.Parent :: any] = rw }
	-- Modelos definitivos: ReplicatedStorage.BikeAssets."<moto>_Body", "_Fork" o "_Wheel" sustituyen a las piezas
	-- provisionales del mismo grupo (ver docs/RECURSOS.md). Las piezas con atributo Paint toman el color elegido.
	for group, at in { [body] = CFrame.new(0, lift, 0), [fork] = pivot, [fw.Parent :: any] = CFrame.new(fw.Position), [rw.Parent :: any] = CFrame.new(rw.Position) } :: any do
		local library = ReplicatedStorage:FindFirstChild("BikeAssets")
		local asset = library and library:FindFirstChild(`{bike.id}_{if group == body then "Body" elseif group == fork then "Fork" else "Wheel"}`)
		if asset and asset:IsA("Model") then
			for _, d in group:GetDescendants() do
				if d:IsA("BasePart") then
					d.Transparency = 1
					d:SetAttribute("Mesh", nil)
				elseif d:IsA("SurfaceGui") then
					d.Enabled = false
				end
			end
			local c = asset:Clone()
			c:PivotTo(at)
			for _, d in c:GetDescendants() do
				if d:IsA("BasePart") then
					d.CanQuery, d.CanTouch = false, false
					d:SetAttribute("MeshKeep", true)
					if d:GetAttribute("Paint") then
						d.Color = paint
					end
				end
			end
			c.Parent = group
		end
	end
	for group, root in roots :: any do
		for _, p in group:GetDescendants() do
			if p:IsA("BasePart") and p ~= root then
				local w = Instance.new("WeldConstraint")
				w.Part0 = root
				w.Part1 = p
				w.Parent = p
			end
		end
	end
	for _, p in model:GetDescendants() do
		if p:IsA("BasePart") then
			p.Anchored = p == chassis
			p.CanCollide = p == chassis
			p.Massless = p ~= chassis
		end
	end
	Kit.detailed(model)
	if parent then
		model.Parent = parent
	end
	return model
end

return BikeFactory
