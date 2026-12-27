--!strict
-- PIZZA RUSH: la pizzería. Interior completo y accesible: sala, mostrador, cocina y hornos.
-- Origen: centro de la planta; frente en -Z.
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local Modules = ReplicatedStorage:WaitForChild("Modules")
local Kit = require(Modules.Util.Kit)
local Rng = require(Modules.Util.Rng)
local Props = require(script.Parent.Props)

local Pizzeria = {}
local M = Enum.Material
local rgb = Color3.fromRGB
local DECO = Kit.DECO

local RED, CREAM, GREEN = rgb(206, 44, 36), rgb(250, 240, 220), rgb(34, 122, 74)
local WOOD, DARK = rgb(132, 86, 52), rgb(36, 34, 38)

-- Pizza de pepperoni. `upright` la inclina (la gigante de la azotea)
function Pizzeria.pizza(k: Kit.Kit, x: number, y: number, z: number, r: number, _rng: Rng.Rng?)
	local _, model = Kit.model("Pizza", k.cf * CFrame.new(x, y, z), k.parent)
	local p = Kit.new(k.cf * CFrame.new(x, y, z), model)
	p:cyl(0, 0, 0, r, 0.1 * r, rgb(206, 146, 80), M.Sandstone, DECO)
	p:cyl(0, 0.05 * r, 0, r * 0.86, 0.09 * r, rgb(244, 200, 98), M.SmoothPlastic, DECO)
	p:meshSet("food_pizza", CFrame.new(), {
		crust = { rgb(204, 142, 76), M.Sandstone }, cheese = { rgb(246, 202, 104), M.SmoothPlastic, { reflect = 0.03 } }, sauce = { rgb(176, 42, 24), M.SmoothPlastic },
		pepperoni = { rgb(170, 38, 28), M.SmoothPlastic, { reflect = 0.04 } }, basil = { rgb(58, 112, 44), M.Grass, { thin = true } },
	}, Vector3.new(r, r, r))
	Kit.detailed(model)
end

function Pizzeria.build(parent: Instance, cf: CFrame): Model
	local k, model = Kit.model("PizzaRestaurant", cf, parent)
	local rng = Rng.new(77)
	local W, D, H = 100, 66, 20

	-- Estructura: suelo de damero, muros, techo
	k:box(0, -0.2, 0, W, 0.6, D, CREAM, M.Marble)
	do
		local at = k:at(CFrame.new(0, 0.42, 0))
		local _, floor = Kit.model("Checker", at.cf, model)
		local f = Kit.new(at.cf, floor)
		for ix = 0, 9 do
			for iz = 0, 3 do
				if (ix + iz) % 2 == 0 then
					f:deco(-W / 2 + 5 + ix * 10, 0, -D / 2 + 5.5 + iz * 10, 9.9, 0.03, 9.9, rgb(150, 46, 40), M.Marble)
				end
			end
		end
		f:meshSet("diner_checker", CFrame.new(0, 0.03, 0), { tile = { rgb(142, 40, 36), M.Marble, { reflect = 0.05 } } })
		Kit.detailed(floor)
	end
	k:box(0, 0.4, D / 2 - 0.6, W, H, 1.2, rgb(158, 88, 66), M.Brick)
	for _, sx in { -1, 1 } do
		k:box(sx * (W / 2 - 0.6), 0.4, 6, 1.2, H, D - 13, rgb(158, 88, 66), M.Brick)
		k:box(sx * (W / 2 - 0.3), 0.4, -D / 2 + 6.5, 0.5, H - 6, 12.4, rgb(176, 214, 224), M.Glass, { Transparency = 0.55 })
	end
	k:box(0, H, 0, W + 2, 1.4, D + 2, DARK, M.Metal)
	k:deco(0, H - 0.3, 0, W - 2, 0.3, D - 2, rgb(214, 196, 168), M.WoodPlanks)
	for x = -40, 40, 16 do
		k:deco(x, H - 1.5, 0, 1.1, 1.2, D - 3, rgb(96, 62, 40), M.Wood)
	end

	-- Fachada: tres huecos anchos sin puerta (entrada fluida) entre lunas de vidrio
	local z = -D / 2 + 0.5
	k:box(0, 13, z, W, H - 13, 1, RED, M.SmoothPlastic)
	for _, x in { -50, -29, -13, 13, 29, 50 } do
		k:box(x * 0.985, 0.4, z, 2, 13, 1.4, DARK, M.Metal)
	end
	for _, x in { -39.5, 39.5 } do
		k:box(x, 0.4, z, 19, 12.6, 0.4, rgb(176, 214, 224), M.Glass, { Transparency = 0.55 })
	end
	for _, x in { -21, 21 } do
		k:box(x, 0.4, z, 14, 2.4, 0.8, rgb(158, 88, 66), M.Brick)
		k:box(x, 2.8, z, 14, 10.2, 0.3, rgb(176, 214, 224), M.Glass, { Transparency = 0.55 })
	end
	for i = 0, 4 do -- toldo tricolor
		local _, model2 = Kit.model("Awning", k.cf * CFrame.new(-W / 2 + (i + 0.5) * W / 5, 12.2, -D / 2), model)
		local t = Kit.new(k.cf * CFrame.new(-W / 2 + (i + 0.5) * W / 5, 12.2, -D / 2), model2)
		for j = 0, 2 do
			t:wedge((j - 1) * W / 15, 0, -3.4, W / 15, 2.6, 7, 0, if j == 0 then GREEN elseif j == 1 then CREAM else RED, M.Fabric, DECO)
		end
		t:meshSet("awning_striped", CFrame.new(), { a = { if i % 2 == 0 then RED else GREEN, M.Fabric, { shadow = true } }, b = { CREAM, M.Fabric, { shadow = true } }, arm = { DARK, M.Metal } }, Vector3.new(W / 50, 1.05, 1.5))
		Kit.detailed(model2)
	end
	-- Ladrillo visto con cornisa y farolillos en la fachada
	k:deco(0, H + 1.2, 0, W + 3, 0.6, D + 3, rgb(196, 186, 168), M.Limestone)
	k:deco(0, H - 0.6, -D / 2 - 0.2, W + 1, 0.6, 1.2, rgb(196, 186, 168), M.Limestone)

	-- Rótulos y pizza gigante en la azotea
	k:sign(0, H + 3, -D / 2 + 3, 66, 12, "PIZZA RUSH", { color = rgb(255, 236, 170), back = RED, glow = true, depth = 2.4, font = Enum.Font.LuckiestGuy })
	k:sign(0, 15, -D / 2 - 0.4, 60, 3, "PEPPERONI AL VUELO · ABIERTO 24 H", { color = CREAM, back = RED, glow = true })
	for _, x in { -34.6, 34.6 } do
		k:box(x, H + 1.4, -D / 2 + 3, 1.2, 15, 1.2, DARK, M.Metal)
	end
	for _, y in { 2.2, 15.6 } do
		k:deco(0, H + y, -D / 2 + 1.7, 68, 0.5, 0.5, rgb(255, 176, 60), M.Neon):AddTag("NeonFlicker")
	end
	Pizzeria.pizza(k:at(CFrame.new(0, H + 28, -D / 2 + 12) * CFrame.Angles(math.rad(-102), 0, 0)), 0, 0, 0, 13)
	for _, sx in { -1, 1 } do -- tirantes
		k:rod(CFrame.new(sx * 4, H + 14, -D / 2 + 17) * CFrame.Angles(0.42, 0, math.pi / 2 - sx * 0.14), 0.4, 27, DARK, M.Metal, DECO)
	end
	k:cyl(0, H + 1.4, -D / 2 + 13, 1.2, 16, DARK, M.Metal)

	-- Mostrador y punto de recogida
	local cz = 4
	k:box(-6, 0.4, cz, 58, 3.6, 3, WOOD, M.WoodPlanks)
	k:box(-6, 4, cz - 0.3, 60, 0.5, 4.4, rgb(238, 232, 222), M.Marble)
	for i = -2, 2 do
		k:deco(-6 + i * 11, 0.9, cz - 1.6, 8, 2.6, 0.2, if i % 2 == 0 then RED else GREEN, M.CeramicTiles)
	end
	local pick = k:box(-6, 4.5, cz - 0.3, 9, 0.12, 4, rgb(255, 196, 70), M.Neon, { CanCollide = false })
	pick.Name = "PickupPad"
	k:light(pick, 16, 1, rgb(255, 206, 120), "InteriorLight")
	k:sign(-6, 9.6, cz - 1, 15, 2.6, "RECOGIDA", { color = DARK, back = rgb(255, 196, 70), glow = true, depth = 0.6 })
	k:deco(-6, 12.2, cz - 1, 0.3, H - 12.4, 0.3, DARK, M.Metal)
	local counter = k:boxAt(CFrame.new(-6, 2, cz - 4), Vector3.new(4, 0.2, 4), RED, M.SmoothPlastic, { Transparency = 1, CanCollide = false, CanQuery = false })
	counter.Name = "PickupPoint"
	counter:AddTag("PickupPoint")
	for i = 0, 3 do -- cajas listas
		k:deco(4 + (i % 2) * 3.4, 4.5 + math.floor(i / 2) * 0.6, cz, 3, 0.55, 3, CREAM, M.Cardboard)
	end
	do -- caja registradora
		local at = k:at(CFrame.new(-22, 4.5, cz))
		local _, till = Kit.model("Register", at.cf, model)
		local r = Kit.new(at.cf, till)
		r:deco(0, 0, 0, 2.4, 1.8, 1.8, DARK, M.Metal)
		r:deco(0, 1.8, -0.4, 2, 1.4, 0.3, rgb(120, 220, 240), M.Neon)
		r:meshSet("diner_register", CFrame.new(), { body = { rgb(38, 38, 42), M.SmoothPlastic, { shadow = true } }, screen = { rgb(150, 206, 220), M.Neon }, metal = { rgb(176, 178, 182), M.Metal } })
		Kit.detailed(till)
	end

	-- Menús luminosos
	for i, text in { "PEPPERONI\n★ LA FAVORITA ★", "MASA MADRE\n48 H DE REPOSO", "REPARTO\nEN MOTO 24 H" } do
		k:sign(-28 + (i - 1) * 22, 12, cz + 3, 18, 5, text, { color = rgb(255, 230, 170), back = rgb(40, 34, 34), glow = true, font = Enum.Font.GothamBold })
	end

	-- Cocina: tres hornos de leña con fuego, mesas de trabajo, campana y nevera
	for i = -1, 1 do
		local x = -14 + i * 17
		local o = k:at(CFrame.new(x, 0.4, D / 2 - 6.6))
		local _, oven = Kit.model("Oven", o.cf, model)
		local v = Kit.new(o.cf, oven)
		v:box(0, 0, 0, 13, 4.4, 10, rgb(150, 82, 62), M.Brick)
		v:cyl(0, 4.4, 0, 5.7, 4.6, rgb(176, 108, 82), M.Brick)
		v:ball(0, 9, 0, 5.3, rgb(176, 108, 82), M.Brick)
		v:cyl(0, 13, 1, 1.4, H - 13.8, rgb(150, 96, 66), M.Metal, DECO)
		local mouth = v:deco(0, 5, -5.6, 6, 3.4, 1.4, rgb(24, 16, 14), M.Slate)
		mouth.Name = "OvenMouth"
		v:meshSet("diner_oven", CFrame.new(), {
			brick = { rgb(162, 92, 70), M.Brick, { shadow = true } }, stone = { rgb(150, 144, 134), M.Slate }, arch = { rgb(182, 122, 92), M.Sandstone }, dark = { rgb(22, 16, 14), M.Slate },
			log = { rgb(124, 86, 56), M.Wood }, metal = { rgb(166, 106, 74), M.Metal },
		})
		Kit.detailed(oven)
		local fire = o:deco(0, 4.7, -5.3, 4.6, 0.9, 0.5, rgb(255, 122, 30), M.Neon)
		fire.Name = "OvenFire"
		fire:AddTag("OvenFire")
		k:light(fire, 20, 2, rgb(255, 140, 60), "InteriorLight")
		Pizzeria.pizza(o, 0, 4.6, -6.2, 1.5, rng)
	end
	for i = 0, 2 do
		local x = -30 + i * 17
		k:box(x, 0.4, 15.5, 11, 3.2, 4.6, rgb(208, 212, 216), M.Metal)
		k:deco(x, 3.6, 15.5, 11.4, 0.3, 5, rgb(236, 230, 218), M.Marble)
		k:cyl(x, 3.9, 15.5, 1.7, 0.14, rgb(244, 224, 184), M.SmoothPlastic, DECO)
		for j = 0, 3 do
			k:cyl(x - 4 + j * 1.1, 3.9, 17, 0.45, 0.6, rng:pick({ rgb(200, 50, 38), rgb(250, 220, 130), rgb(80, 140, 60), rgb(240, 236, 226) }), M.Metal, DECO)
		end
		local spot = k:boxAt(CFrame.new(x, 0.5, 19.4), Vector3.new(2, 0.2, 2), RED, M.SmoothPlastic, { Transparency = 1, CanCollide = false, CanQuery = false })
		spot.Name = "WorkerSpot"
		spot:SetAttribute("Role", if i == 2 then "Oven" else "Dough")
		spot:AddTag("WorkerSpot")
	end
	local cashier = k:boxAt(CFrame.new(-6, 0.5, cz + 4.4), Vector3.new(2, 0.2, 2), RED, M.SmoothPlastic, { Transparency = 1, CanCollide = false, CanQuery = false })
	cashier.Name = "WorkerSpot"
	cashier:SetAttribute("Role", "Counter")
	cashier:AddTag("WorkerSpot")
	k:box(W / 2 - 7, 0.4, D / 2 - 5, 10, 13, 7, rgb(214, 218, 222), M.Metal)
	k:deco(W / 2 - 7, 1.4, D / 2 - 8.6, 4.4, 11, 0.3, rgb(190, 196, 202), M.DiamondPlate)
	for i = 0, 2 do -- estante de tomates y harina
		k:deco(W / 2 - 2.2, 4 + i * 4, 14, 2.4, 0.3, 18, WOOD, M.WoodPlanks)
		for j = -3, 3 do
			k:cyl(W / 2 - 2.2, 4.3 + i * 4, 14 + j * 2.4, 0.8, 1.7, rng:pick({ RED, CREAM, GREEN }), M.Metal, DECO)
		end
	end

	-- Sala: mesas con pizzas, bancos corridos, lámparas y plantas
	for i, p in { { -38, -20 }, { -38, -6 }, { -20, -18 }, { 20, -18 }, { 38, -20 }, { 38, -6 }, { 38, 8 } } do
		local t = k:at(CFrame.new(p[1], 0.4, p[2]))
		local _, set = Kit.model("DiningTable", t.cf, model)
		local g = Kit.new(t.cf, set)
		g:cyl(0, 0, 0, 0.4, 2.8, DARK, M.Metal)
		g:cyl(0, 2.8, 0, 2.8, 0.35, WOOD, M.Wood)
		g:meshSet("diner_table", CFrame.new(), { metal = { DARK, M.Metal }, wood = { rgb(136, 92, 58), M.Wood, { shadow = true } }, plate = { rgb(244, 240, 232), M.SmoothPlastic, { reflect = 0.05 } }, glass = { rgb(206, 224, 228), M.Glass, { alpha = 0.45 } } })
		for _, s in { -1, 1 } do
			g:box(s * 4.4, 0, 0, 2, 1.8, 4, rgb(150, 34, 30), M.Leather)
			g:box(s * 5.5, 1.8, 0, 0.7, 2.6, 4, rgb(150, 34, 30), M.Leather)
			g:meshSet("diner_booth", CFrame.new(s * 4.3, 0, 0) * CFrame.Angles(0, if s < 0 then math.pi else 0, 0), { skin = { rgb(150, 34, 30), M.Leather, { shadow = true, reflect = 0.04 } }, wood = { rgb(96, 62, 40), M.Wood, { shadow = true } } })
		end
		Kit.detailed(set)
		Pizzeria.pizza(t, 0, 3.17, 0, 1.4, rng)
		if i % 2 == 1 then
			local seat = t:boxAt(CFrame.new(-4.2, 1.9, 0) * CFrame.Angles(0, -math.pi / 2, 0), Vector3.new(2, 0.2, 2), RED, M.SmoothPlastic, { Transparency = 1, CanCollide = false, CanQuery = false })
			seat.Name = "GuestSpot"
			seat:AddTag("GuestSpot")
		end
		t:deco(0, 12.4, 0, 0.1, H - 13.2, 0.1, DARK)
		local _, hang = Kit.model("Pendant", t.cf * CFrame.new(0, 11, 0), model)
		local h = Kit.new(t.cf * CFrame.new(0, 11, 0), hang)
		local shade = h:cyl(0, 0, 0, 1.6, 1.1, RED, M.Metal, DECO)
		k:light(shade, 20, 1.2, rgb(255, 214, 150), "InteriorLight")
		h:ball(0, 0, 0, 0.7, rgb(255, 232, 180), M.Neon, DECO)
		h:meshSet("diner_pendant", CFrame.new(), { shade = { rgb(158, 34, 30), M.SmoothPlastic, { reflect = 0.12 } }, inner = { rgb(250, 240, 214), M.SmoothPlastic }, bulb = { rgb(255, 232, 180), M.Neon } })
		Kit.detailed(hang)
	end
	for _, x in { -47, 47 } do
		k:cyl(x, 0.4, -28, 1.4, 2.2, rgb(178, 92, 58), M.Concrete)
		Props.bush(k, x, 4, -28, 2.1, rgb(74, 122, 58))
	end
	-- Decoración mural
	for i, text in { "RÉCORD\n12 PIZZAS", "EL REPARTIDOR\nDEL MES", "NÁPOLES\n1889" } do
		k:at(CFrame.new(-W / 2 + 1.4, 0, -14 + i * 9) * CFrame.Angles(0, -math.pi / 2, 0)):sign(0, 7, 0, 6, 4.4, text, { back = rng:pick({ GREEN, DARK, RED }), color = CREAM, font = Enum.Font.GothamBold })
	end
	-- Neones interiores
	for _, sx in { -1, 1 } do
		k:deco(sx * (W / 2 - 1.5), 15.4, 4, 0.3, 0.4, D - 24, rgb(255, 80, 70), M.Neon):AddTag("NeonFlicker")
	end
	for x = -30, 30, 20 do
		local strip = k:deco(x, H - 0.8, 16, 12, 0.3, 1, rgb(255, 244, 224), M.Neon)
		k:light(strip, 30, 0.8, rgb(255, 236, 206), "InteriorLight")
	end

	-- Exterior: aparcamiento de 12 motos, terraza y cartel de carretera
	k:deco(0, 0.02, -46, 104, 0.12, 16, rgb(72, 71, 69), M.Asphalt)
	for i = 0, 12 do
		k:deco(-50.2 + i * 8.4, 0.16, -46, 0.35, 0.05, 13, CREAM)
	end
	k:sign(0, 0.5, -38.6, 30, 1.6, "SOLO REPARTIDORES", { back = RED, glow = true })
	for _, x in { -46, 46 } do
		Props.streetLight(k:at(CFrame.new(x + (if x > 0 then 8 else -8), 0, -42)), 16, 5)
	end
	for i, x in { 58, 66, 74 } do
		Props.cafeTable(k:at(CFrame.new(x, 0, -16 + i * 7)), rng, true)
	end
	local totem = k:at(CFrame.new(-60, 0, -44))
	totem:box(0, 0, 0, 1.6, 30, 1.6, DARK, M.Metal)
	totem:sign(0, 22, -0.4, 14, 14, "PIZZA\nRUSH", { back = RED, color = rgb(255, 230, 150), glow = true, depth = 1.6, font = Enum.Font.LuckiestGuy })
	totem:sign(0, 22, 0.4, 14, 14, "PIZZA\nRUSH", { back = RED, color = rgb(255, 230, 150), glow = true, depth = 1.6, yaw = 180, font = Enum.Font.LuckiestGuy })
	model:SetAttribute("Name", "Pizza Rush")
	return model
end

return Pizzeria
