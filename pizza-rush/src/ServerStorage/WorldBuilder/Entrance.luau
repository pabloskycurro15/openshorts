--!strict
-- Recibidor accesible de cada dirección: puerta con bisagra, timbre, número e interior amueblado.
-- Origen: centro de la puerta a ras de suelo; -Z hacia la calle, +Z hacia el edificio.
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local Modules = ReplicatedStorage:WaitForChild("Modules")
local CityPlan = require(Modules.World.CityPlan)
local Rng = require(Modules.Util.Rng)
local Kit = require(Modules.Util.Kit)
local Props = require(script.Parent.Props)

local Entrance = {}
local M = Enum.Material
local rgb = Color3.fromRGB

local STYLES = {
	mountain = { walls = { rgb(120, 78, 48), rgb(98, 66, 44) }, mat = M.WoodPlanks, trim = rgb(236, 226, 206) },
	industrial = { walls = { rgb(118, 124, 132), rgb(150, 88, 62) }, mat = M.Metal, trim = rgb(74, 78, 82) },
	downtown = { walls = { rgb(60, 64, 74), rgb(196, 186, 170), rgb(128, 70, 58) }, mat = M.Marble, trim = rgb(214, 178, 104) },
	commercial = { walls = { rgb(226, 222, 214), rgb(70, 78, 96), rgb(176, 104, 82) }, mat = M.Concrete, trim = rgb(255, 255, 255) },
	beach = { walls = { rgb(250, 246, 238), rgb(236, 208, 164), rgb(172, 206, 210) }, mat = M.Plaster, trim = rgb(248, 246, 240) },
	oldtown = { walls = { rgb(226, 178, 120), rgb(206, 126, 92), rgb(232, 208, 158) }, mat = M.Plaster, trim = rgb(236, 226, 204) },
	university = { walls = { rgb(150, 78, 60), rgb(226, 218, 200) }, mat = M.Brick, trim = rgb(230, 220, 198) },
	airport = { walls = { rgb(214, 218, 222), rgb(120, 140, 160) }, mat = M.Metal, trim = rgb(40, 70, 112) },
	harbor = { walls = { rgb(118, 124, 132), rgb(60, 96, 130) }, mat = M.Metal, trim = rgb(222, 170, 60) },
	forest = { walls = { rgb(120, 78, 48), rgb(98, 66, 44) }, mat = M.WoodPlanks, trim = rgb(236, 226, 206) },
	farmland = { walls = { rgb(158, 60, 48), rgb(232, 224, 204) }, mat = M.WoodPlanks, trim = rgb(255, 255, 255) },
	hills = { walls = { rgb(250, 246, 238), rgb(236, 196, 170), rgb(226, 214, 196) }, mat = M.Plaster, trim = rgb(248, 246, 240) },
	residential = { walls = { rgb(240, 226, 204), rgb(214, 226, 232), rgb(236, 200, 178), rgb(206, 220, 192) }, mat = M.Plaster, trim = rgb(255, 255, 255) },
}
local DOORS = { rgb(150, 44, 38), rgb(44, 82, 112), rgb(48, 92, 74), rgb(206, 158, 70), rgb(112, 70, 44), rgb(78, 58, 92), rgb(38, 41, 46), rgb(178, 102, 62) }
local INNER = { rgb(244, 224, 188), rgb(188, 214, 220), rgb(232, 196, 188), rgb(204, 218, 178), rgb(226, 214, 234) }

function Entrance.build(parent: Instance, a: CityPlan.Address)
	local rng = Rng.new(a.seed)
	local hall = CityPlan.HALL
	local W, D, H = hall.width, hall.depth, hall.height
	local style = (STYLES :: any)[a.district] or STYLES.residential
	local wall: Color3, mat: Enum.Material, trim: Color3 = rng:pick(style.walls), style.mat, style.trim
	local k, model = Kit.model(`Address_{a.id}`, a.door, parent)
	model:SetAttribute("AddressId", a.id)
	model:SetAttribute("Address", a.name)
	model:SetAttribute("Open", false)
	model:AddTag("DeliveryHouse")

	-- Suelo, muros y techo
	local floorColor = rng:pick({ rgb(150, 104, 66), rgb(196, 188, 176), rgb(108, 74, 52), rgb(222, 214, 200) })
	k:box(0, -0.2, D / 2, W, 0.6, D, floorColor, if rng:chance(0.5) then M.WoodPlanks else M.CeramicTiles)
	local doorW, doorH = 4.6, 8
	local side = (W - doorW) / 2
	k:box(-(doorW + side) / 2, 0, 0.4, side, H, 0.8, wall, mat)
	k:box((doorW + side) / 2, 0, 0.4, side, H, 0.8, wall, mat)
	k:box(0, doorH, 0.4, doorW, H - doorH, 0.8, wall, mat)
	k:box(-W / 2 + 0.4, 0, D / 2 + 0.4, 0.8, H, D - 0.8, wall, mat)
	k:box(W / 2 - 0.4, 0, D / 2 + 0.4, 0.8, H, D - 0.8, wall, mat)
	k:box(0, H, D / 2 - 0.4, W + 1.4, 0.7, D + 1.6, trim, M.SmoothPlastic)

	-- Fachada: marco, ventanas laterales y tejadillo de distintos tipos
	k:deco(-doorW / 2 - 0.25, 0, -0.1, 0.5, doorH + 0.5, 0.4, trim)
	k:deco(doorW / 2 + 0.25, 0, -0.1, 0.5, doorH + 0.5, 0.4, trim)
	k:deco(0, doorH, -0.1, doorW, 0.5, 0.4, trim)
	for _, sx in { -1, 1 } do
		if sx == -1 or rng:chance(0.5) then
			local at = k.cf * CFrame.new(sx * (W / 2 - 2.1), 3, 0)
			local _, holder = Kit.model("Window", at, model)
			local f = Kit.new(at, holder)
			local win = f:deco(0, 0.2, -0.05, 2, 4, 0.2, rgb(62, 78, 88), M.Glass)
			win.Reflectance = 0.25
			win:SetAttribute("MeshKeep", true)
			win:AddTag("NightWindow")
			f:deco(0, -0.2, -0.15, 2.5, 0.4, 0.7, trim)
			f:meshSet("home_window", CFrame.new(0, 0, -0.12), { trim = { trim, M.Wood }, frame = { trim, M.SmoothPlastic }, shade = { rgb(232, 226, 212), M.Fabric } }, Vector3.new(0.42, 0.8, 1))
			Kit.detailed(holder)
		end
	end
	local canopy = rng:int(1, 4)
	local accent = rng:pick(DOORS)
	if canopy == 1 then
		k:box(0, doorH + 0.9, -1.8, doorW + 3, 0.4, 3.6, accent, M.Metal)
	elseif canopy == 2 then
		k:wedge(0, doorH + 0.8, -1.7, doorW + 3.4, 1.8, 3.4, 0, accent, M.Fabric, { CanCollide = false })
	elseif canopy == 3 then
		k:cyl(-3.6, 0, -2.6, 0.35, doorH + 1, trim)
		k:cyl(3.6, 0, -2.6, 0.35, doorH + 1, trim)
		k:gable(doorH + 1, 8.6, 6, 1.8, accent:Lerp(rgb(110, 96, 88), 0.5), M.RoofShingles, -1.4)
	else
		k:box(0, doorH + 0.8, -1.2, doorW + 1.6, 0.3, 2.4, rgb(180, 214, 224), M.Glass, { Transparency = 0.35 })
	end
	-- Escalón, felpudo y macetas
	k:box(0, -0.2, -1.6, doorW + 2, 0.45, 3.2, rgb(178, 174, 166), M.Concrete)
	k:deco(0, 0.25, -1.5, 3.4, 0.12, 1.8, rng:pick({ rgb(120, 82, 50), rgb(70, 74, 80), rgb(150, 50, 44) }), M.Fabric)
	if rng:chance(0.7) then
		for _, sx in { -1, 1 } do
			k:cyl(sx * 4.4, 0, -1.6, 0.7, 1.2, rng:pick({ rgb(178, 92, 58), rgb(60, 62, 68), rgb(230, 226, 216) }), M.Concrete, { CastShadow = false })
			Props.bush(k, sx * 4.4, 1.7, -1.6, 0.95, rgb(76, 124, 60))
		end
	end

	-- Puerta: el cliente la gira cuando el servidor cambia el atributo Open
	local doorModel = Instance.new("Model")
	doorModel.Name = "Door"
	local dk = Kit.new(k.cf, doorModel)
	local pass = { CanCollide = false, CanQuery = false }
	local hinge = dk:box(-doorW / 2, 0, 0.4, 0.2, doorH, 0.3, trim, M.Metal, { Transparency = 1, CanCollide = false, CanQuery = false })
	hinge.Name = "Hinge"
	local doorColor = rng:pick(DOORS)
	dk:box(0, 0.05, 0.4, doorW - 0.1, doorH - 0.1, 0.35, doorColor, M.Wood, pass)
	local design = rng:int(1, 4)
	if design == 1 then
		dk:deco(0, 4.8, 0.4, 2.8, 2.2, 0.45, rgb(190, 224, 232), M.Glass)
	elseif design == 2 then
		for _, y in { 0.9, 4.5 } do
			for _, sx in { -1, 1 } do
				dk:deco(sx * 1.05, y, 0.4, 1.5, 2.8, 0.5, doorColor:Lerp(rgb(0, 0, 0), 0.18), M.Wood)
			end
		end
	elseif design == 3 then
		dk:deco(1, 1.4, 0.4, 0.8, 5.4, 0.45, rgb(190, 224, 232), M.Glass)
	else
		dk:deco(0, 5.6, 0.4, 1.4, 1.4, 0.45, rgb(190, 224, 232), M.Glass)
		dk:deco(0, 2.6, 0.4, 2.6, 0.25, 0.5, trim)
	end
	dk:meshSet(`leaf_{design}`, CFrame.new(0, 0.05, 0.4), {
		door = { doorColor, M.Wood, { shadow = true } }, glass = if design == 2 then nil else { rgb(120, 146, 154), M.Glass, { reflect = 0.2 } }, metal = { rgb(196, 164, 92), M.Metal },
	} :: Kit.Slots)
	for _, z in { 0.05, 0.75 } do
		dk:ball(1.8, 3.9, z, 0.22, rgb(222, 184, 90), M.Metal, Kit.DECO)
	end
	doorModel.PrimaryPart = hinge
	Kit.detailed(doorModel)
	doorModel.Parent = model

	-- Timbre
	local bellPlate = k:box(doorW / 2 + 1.3, 3.7, -0.15, 0.9, 1.4, 0.3, rgb(48, 50, 56), M.Metal, pass)
	bellPlate.Name = "BellPlate"
	local bell = k:box(doorW / 2 + 1.3, 4.1, -0.35, 0.45, 0.45, 0.2, rgb(255, 198, 64), M.Neon, pass)
	bell.Name = "Bell"
	k:sign(doorW / 2 + 1.3, 5.6, -0.2, 1.8, 1, string.match(a.name, "%d+$") or "1", { back = rgb(28, 58, 112), depth = 0.2 })
	do
		local at = k:at(CFrame.new(-doorW / 2 - 1.2, 6.4, 0))
		local _, holder = Kit.model("WallLamp", at.cf, model)
		local w = Kit.new(at.cf, holder)
		local lamp = w:deco(0, -0.3, -0.55, 0.5, 0.8, 0.5, rgb(255, 224, 170), M.Neon)
		Kit.wear(lamp, "home_lantern/lens", at.cf)
		k:light(lamp, 16, 1.1, rgb(255, 214, 160), "NightLight")
		w:mesh("home_lantern/metal", CFrame.new(), rgb(38, 38, 42), M.Metal)
		Kit.detailed(holder)
	end

	-- Interior
	local inner = rng:pick(INNER)
	k:deco(0, 0.4, D - 0.35, W - 1.7, H - 0.5, 0.3, inner, M.Plaster)
	k:deco(-W / 2 + 0.95, 0.4, D / 2, 0.3, H - 0.5, D - 1.8, inner, M.Plaster)
	k:deco(W / 2 - 0.95, 0.4, D / 2, 0.3, H - 0.5, D - 1.8, inner, M.Plaster)
	k:deco(0, 0.4, D - 0.6, 4, 7.4, 0.3, rng:pick(DOORS), M.Wood)
	k:deco(0, 0.42, D / 2, 5, 0.1, 6.4, rng:pick(DOORS), M.Fabric)
	local cable = k:deco(0, H - 1.6, D / 2, 0.1, 1.6, 0.1, rgb(40, 40, 40))
	cable.Name = "Cable"
	local bulb = k:ball(0, H - 2.1, D / 2, 0.8, rgb(255, 232, 190), M.Neon, Kit.DECO)
	k:light(bulb, 18, 1.2, rgb(255, 220, 170), "InteriorLight")
	local decor = rng:int(1, 4)
	if decor == 1 then -- consola con lámpara y cuadro
		k:box(5.4, 0.4, D - 3, 3, 2.6, 1.6, rgb(122, 82, 52), M.Wood)
		k:cyl(5.4, 3, D - 3, 0.25, 1, rgb(220, 190, 110), M.Metal, Kit.DECO)
		k:cyl(5.4, 4, D - 3, 0.7, 0.9, rgb(255, 236, 200), M.Fabric, Kit.DECO)
		k:deco(4.6, 5.6, D - 0.6, 3, 2.2, 0.2, rng:pick(DOORS), M.SmoothPlastic)
	elseif decor == 2 then -- perchero con abrigos
		k:deco(-5, 5.4, D - 0.7, 4, 0.3, 0.4, rgb(112, 74, 46), M.Wood)
		for i = 0, 2 do
			k:deco(-6.2 + i * 1.2, 2.4, D - 1, 1, 3, 0.6, rng:pick(DOORS), M.Fabric)
		end
		k:box(-5, 0.4, D - 2, 4, 1.4, 1.6, rgb(130, 90, 58), M.Wood)
	elseif decor == 3 then -- estantería
		for y = 0, 3 do
			k:deco(5.2, 1 + y * 1.8, D - 1.5, 3.6, 0.25, 1.4, rgb(140, 98, 62), M.Wood)
			for i = 0, 4 do
				k:deco(3.9 + i * 0.6, 1.25 + y * 1.8, D - 1.5, 0.45, rng:range(0.9, 1.4), 1, rng:pick(DOORS))
			end
		end
	else -- butaca y planta
		local c = rng:pick(DOORS)
		k:box(-5.2, 0.4, D - 3, 3, 1.4, 2.6, c, M.Fabric)
		k:box(-5.2, 1.8, D - 1.9, 3, 2.2, 0.8, c, M.Fabric)
		k:cyl(5.6, 0.4, D - 2.4, 0.8, 1.3, rgb(230, 226, 216), M.Concrete)
		Props.bush(k, 5.6, 2.9, D - 2.4, 1.4, rgb(70, 118, 60))
	end

	-- Marcadores de la escena de entrega
	local spots: { [string]: CFrame } = { CustomerSpot = CFrame.new(0, 0.4, 3), PlayerSpot = CFrame.new(0, 0.4, -2.6) * CFrame.Angles(0, math.pi, 0), BackSpot = CFrame.new(0, 0.4, D - 2.2) }
	for name, cf in spots do
		local p = k:boxAt(cf, Vector3.new(1, 0.2, 1), trim, M.SmoothPlastic, { Transparency = 1, CanCollide = false, CanQuery = false })
		p.Name = name
	end
	model.PrimaryPart = bell
	return model
end

return Entrance
