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

function Pizzeria.pizza(k: Kit.Kit, x: number, y: number, z: number, r: number, rng: Rng.Rng)
	k:cyl(x, y, z, r, 0.16, rgb(214, 150, 78), M.Sandstone, DECO)
	k:cyl(x, y + 0.08, z, r * 0.86, 0.14, rgb(250, 206, 96), M.SmoothPlastic, DECO)
	for i = 1, 6 do
		local a = i / 6 * 6.28 + rng:range(-0.3, 0.3)
		local d = r * rng:range(0.35, 0.62)
		k:cyl(x + math.cos(a) * d, y + 0.2, z + math.sin(a) * d, r * 0.17, 0.06, rgb(188, 40, 32), M.SmoothPlastic, DECO)
	end
end

function Pizzeria.build(parent: Instance, cf: CFrame): Model
	local k, model = Kit.model("PizzaRestaurant", cf, parent)
	local rng = Rng.new(77)
	local W, D, H = 100, 66, 20

	-- Estructura: suelo de damero, muros, techo
	k:box(0, -0.2, 0, W, 0.6, D, CREAM, M.Marble)
	for ix = 0, 9 do
		for iz = 0, 3 do
			if (ix + iz) % 2 == 0 then
				k:deco(-W / 2 + 5 + ix * 10, 0.41, -D / 2 + 5.5 + iz * 10, 9.9, 0.04, 9.9, rgb(190, 62, 50), M.Marble)
			end
		end
	end
	k:box(0, 0.4, D / 2 - 0.6, W, H, 1.2, rgb(178, 84, 62), M.Brick)
	for _, sx in { -1, 1 } do
		k:box(sx * (W / 2 - 0.6), 0.4, 6, 1.2, H, D - 13, rgb(178, 84, 62), M.Brick)
		k:box(sx * (W / 2 - 0.3), 0.4, -D / 2 + 6.5, 0.5, H - 6, 12.4, rgb(176, 214, 224), M.Glass, { Transparency = 0.55 })
	end
	k:box(0, H, 0, W + 2, 1.4, D + 2, DARK, M.Metal)
	k:deco(0, H - 0.3, 0, W - 2, 0.3, D - 2, rgb(246, 232, 208), M.WoodPlanks)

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
		k:box(x, 0.4, z, 14, 2.4, 0.8, rgb(178, 84, 62), M.Brick)
		k:box(x, 2.8, z, 14, 10.2, 0.3, rgb(176, 214, 224), M.Glass, { Transparency = 0.55 })
	end
	for i = 0, 15 do -- toldo tricolor
		local c = if i % 3 == 0 then GREEN elseif i % 3 == 1 then CREAM else RED
		k:wedge(-W / 2 + (i + 0.5) * W / 16, 12.2, -D / 2 - 3.4, W / 16, 2.6, 7, 0, c, M.Fabric, DECO)
	end

	-- Rótulos y pizza gigante en la azotea
	k:sign(0, H + 3, -D / 2 + 3, 66, 12, "PIZZA RUSH", { color = rgb(255, 236, 170), back = RED, glow = true, depth = 2.4, font = Enum.Font.LuckiestGuy })
	k:sign(0, 15, -D / 2 - 0.4, 60, 3, "PEPPERONI AL VUELO · ABIERTO 24 H", { color = CREAM, back = RED, glow = true })
	for _, x in { -34.6, 34.6 } do
		k:box(x, H + 1.4, -D / 2 + 3, 1.2, 15, 1.2, DARK, M.Metal)
	end
	for _, y in { 2.2, 15.6 } do
		k:deco(0, H + y, -D / 2 + 1.7, 68, 0.5, 0.5, rgb(255, 176, 60), M.Neon):AddTag("NeonFlicker")
	end
	local _, big = k:sub("GiantPizza", CFrame.new(0, H + 28, -D / 2 + 12) * CFrame.Angles(math.rad(78), 0, 0))
	local pk = Kit.new(k.cf * CFrame.new(0, H + 28, -D / 2 + 12) * CFrame.Angles(math.rad(-102), 0, 0), big)
	pk:cyl(0, 0, 0, 13, 2, rgb(214, 150, 78), M.Sandstone)
	pk:cyl(0, 1.2, 0, 11.4, 1.2, rgb(250, 206, 96), M.SmoothPlastic)
	for i = 1, 9 do
		local a = i / 9 * 6.28 * 2
		local d = if i % 2 == 0 then 8 else 4.4
		pk:cyl(math.cos(a) * d, 2, math.sin(a) * d, 1.9, 0.8, rgb(196, 40, 32), M.SmoothPlastic, DECO)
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
	k:deco(-22, 4.5, cz, 2.4, 1.8, 1.8, DARK, M.Metal) -- caja registradora
	k:deco(-22, 6.3, cz - 0.4, 2, 1.4, 0.3, rgb(120, 220, 240), M.Neon)

	-- Menús luminosos
	for i, text in { "PEPPERONI\n★ LA FAVORITA ★", "MASA MADRE\n48 H DE REPOSO", "REPARTO\nEN MOTO 24 H" } do
		k:sign(-28 + (i - 1) * 22, 12, cz + 3, 18, 5, text, { color = rgb(255, 230, 170), back = rgb(40, 34, 34), glow = true, font = Enum.Font.GothamBold })
	end

	-- Cocina: tres hornos de leña con fuego, mesas de trabajo, campana y nevera
	for i = -1, 1 do
		local x = -14 + i * 17
		local o = k:at(CFrame.new(x, 0.4, D / 2 - 6.6))
		o:box(0, 0, 0, 13, 4.4, 10, rgb(160, 74, 54), M.Brick)
		o:cyl(0, 4.4, 0, 6.2, 5.4, rgb(196, 116, 84), M.Brick)
		o:ball(0, 9.4, 0, 5.6, rgb(196, 116, 84), M.Brick)
		o:cyl(0, 13, 1.5, 1.4, H - 13.8, rgb(90, 92, 98), M.Metal, DECO)
		local mouth = o:deco(0, 5, -5.6, 6, 3.4, 1.4, rgb(24, 16, 14), M.Slate)
		mouth.Name = "OvenMouth"
		local fire = o:deco(0, 5.2, -5.9, 5, 1.1, 1, rgb(255, 122, 30), M.Neon)
		fire.Name = "OvenFire"
		fire:AddTag("OvenFire")
		k:light(fire, 20, 2, rgb(255, 140, 60), "InteriorLight")
		Pizzeria.pizza(o, 0, 6.2, -5.4, 1.6, rng)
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
		t:cyl(0, 0, 0, 0.4, 2.8, DARK, M.Metal)
		t:cyl(0, 2.8, 0, 2.8, 0.35, WOOD, M.Wood)
		for _, s in { -1, 1 } do
			t:box(s * 4.4, 0, 0, 2, 1.8, 4, RED, M.Leather)
			t:box(s * 5.5, 1.8, 0, 0.7, 2.6, 4, RED, M.Leather)
		end
		Pizzeria.pizza(t, 0, 3.2, 0, 1.5, rng)
		t:cyl(1.9, 3.15, 1, 0.3, 0.9, rgb(214, 70, 40), M.Glass, DECO)
		if i % 2 == 1 then
			local seat = t:boxAt(CFrame.new(-4.2, 1.9, 0) * CFrame.Angles(0, -math.pi / 2, 0), Vector3.new(2, 0.2, 2), RED, M.SmoothPlastic, { Transparency = 1, CanCollide = false, CanQuery = false })
			seat.Name = "GuestSpot"
			seat:AddTag("GuestSpot")
		end
		t:deco(0, 12, 0, 0.1, H - 12.8, 0.1, DARK)
		local shade = t:cyl(0, 11, 0, 1.6, 1.1, RED, M.Metal, DECO)
		k:light(shade, 20, 1.2, rgb(255, 214, 150), "InteriorLight")
		t:ball(0, 11, 0, 0.7, rgb(255, 232, 180), M.Neon, DECO)
	end
	for _, x in { -47, 47 } do
		k:cyl(x, 0.4, -28, 1.4, 2.2, rgb(178, 92, 58), M.Concrete)
		k:ball(x, 5, -28, 2.6, rgb(70, 130, 62), M.Grass, DECO)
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
	k:deco(0, 0.02, -46, 104, 0.12, 16, rgb(70, 72, 78), M.Asphalt)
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
