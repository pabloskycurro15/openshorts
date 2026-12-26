--!strict
-- Coches de la ciudad (tráfico y aparcados). Origen a ras de suelo, morro en -Z.
local Kit = require(script.Parent.Parent.Util.Kit)
local Rng = require(script.Parent.Parent.Util.Rng)

local CarFactory = {}
local M = Enum.Material
local rgb = Color3.fromRGB
local DECO = Kit.DECO

export type CarType = { name: string, w: number, l: number, h: number, weight: number, speed: number, colors: { Color3 }? }

local PAINT = {
	rgb(206, 44, 40), rgb(34, 84, 160), rgb(240, 240, 238), rgb(28, 30, 34), rgb(150, 156, 162), rgb(236, 178, 40),
	rgb(38, 120, 90), rgb(228, 110, 48), rgb(98, 58, 132), rgb(120, 184, 206), rgb(118, 26, 34), rgb(206, 196, 172),
}

CarFactory.TYPES = {
	{ name = "compact", w = 6.2, l = 11.5, h = 5.2, weight = 26, speed = 1 },
	{ name = "sedan", w = 6.6, l = 15, h = 4.9, weight = 28, speed = 1.04 },
	{ name = "suv", w = 7.2, l = 15.2, h = 6.4, weight = 18, speed = 0.98 },
	{ name = "taxi", w = 6.6, l = 15, h = 4.9, weight = 9, speed = 1.08, colors = { rgb(250, 196, 36) } },
	{ name = "sport", w = 6.9, l = 14.6, h = 4, weight = 6, speed = 1.18 },
	{ name = "pickup", w = 7.1, l = 16.4, h = 6, weight = 8, speed = 0.96 },
	{ name = "van", w = 7.4, l = 17, h = 8.6, weight = 9, speed = 0.9 },
	{ name = "truck", w = 8, l = 25, h = 11, weight = 4, speed = 0.82 },
	{ name = "bus", w = 8.4, l = 32, h = 10.4, weight = 4, speed = 0.78, colors = { rgb(214, 46, 42), rgb(38, 110, 180), rgb(60, 150, 96) } },
} :: { CarType }

function CarFactory.pickType(r: number): number
	local total = 0
	for _, t in CarFactory.TYPES do
		total += t.weight
	end
	local at = r * total
	for i, t in CarFactory.TYPES do
		at -= t.weight
		if at <= 0 then
			return i
		end
	end
	return 1
end

function CarFactory.build(typeIndex: number, seed: number, parent: Instance, cf: CFrame): Model
	local t = CarFactory.TYPES[typeIndex]
	local rng = Rng.new(seed)
	local paint = rng:pick(t.colors or PAINT)
	local k, model = Kit.model("Car_" .. t.name, cf, parent)
	local w, l, h = t.w, t.l, t.h
	local wheelR = if t.h > 8 then 1.7 else 1.25
	local glass = rgb(32, 40, 50)
	local dark = rgb(30, 31, 34)

	-- Cuerpo que choca: una sola caja invisible y barata
	local hull = k:box(0, 0.6, 0, w, h - 0.8, l, paint, M.SmoothPlastic, { Transparency = 1, CastShadow = false })
	hull.Name = "Hull"
	model.PrimaryPart = hull

	local base = wheelR * 0.62
	if t.name == "bus" or t.name == "truck" or t.name == "van" then
		local boxy = t.name ~= "truck"
		local cabL = if t.name == "truck" then 6.6 else l
		if boxy then
			k:box(0, base, 0, w, h - base, l, paint, M.Metal, { CanCollide = false, CanQuery = false, Reflectance = 0.06 })
			if t.name == "bus" then
				k:deco(0, h * 0.42, 0.4, w + 0.14, h * 0.32, l - 2.6, glass, M.Glass)
				k:deco(0, h * 0.3, 0, w + 0.18, 0.5, l + 0.1, rgb(250, 248, 244))
				k:deco(0, h, 2, w - 2, 0.8, l * 0.4, rgb(220, 222, 226), M.Metal)
			else
				k:deco(0, h * 0.48, -l * 0.33, w + 0.14, h * 0.3, l * 0.2, glass, M.Glass)
				k:sign(-w / 2 - 0.08, h * 0.4, l * 0.12, l * 0.44, 2.4, rng:pick({ "FLORES IRIS", "PAN TRIGO", "ELECTRO MAX", "CORREO" }), { back = paint, yaw = 90, depth = 0.1 })
			end
		else
			k:box(0, base, -l / 2 + cabL / 2, w, h * 0.76, cabL, paint, M.Metal, { CanCollide = false, CanQuery = false, Reflectance = 0.06 })
			k:deco(0, base + h * 0.36, -l / 2 + cabL / 2 - 0.5, w + 0.14, h * 0.26, cabL * 0.6, glass, M.Glass)
			k:deco(0, base + 0.8, cabL / 2 + 0.4, w, h - base - 0.8, l - cabL - 0.8, rng:pick({ rgb(240, 240, 238), rgb(204, 210, 214), rgb(232, 176, 60) }), M.Metal)
			k:deco(0, base, cabL / 2, w * 0.6, 0.9, l - cabL, dark, M.Metal)
		end
		k:deco(0, h * 0.42, -l / 2 - 0.05, w - 1, h * 0.34, 0.2, glass, M.Glass)
	else
		local bodyH = if t.name == "sport" then 1.7 else 2.2
		k:deco(0, base, 0, w, bodyH, l, paint, M.Metal).Reflectance = 0.08
		k:deco(0, base - 0.2, 0, w + 0.1, 0.6, l - 1.2, dark)
		local cabY = base + bodyH
		local cabH = h - cabY
		local hood = if t.name == "compact" then l * 0.2 else l * 0.26
		local back = if t.name == "suv" or t.name == "compact" then l * 0.04 elseif t.name == "pickup" then l * 0.42 else l * 0.17
		local cabL = l - hood - back
		local slope = cabH * (if t.name == "sport" then 1.5 else 0.95)
		local cz = -l / 2 + hood + cabL / 2
		k:wedge(0, cabY, -l / 2 + hood + slope / 2, w - 0.7, cabH, slope, 0, glass, M.Glass, DECO)
		k:deco(0, cabY, cz + slope * 0.1, w - 0.7, cabH - 0.3, cabL - slope * 1.8, glass, M.Glass)
		k:wedge(0, cabY, l / 2 - back - slope * 0.4, w - 0.7, cabH, slope * 0.8, 180, glass, M.Glass, DECO)
		k:deco(0, h - 0.35, cz + slope * 0.1, w - 0.6, 0.4, cabL - slope * 1.7, paint, M.Metal)
		if t.name == "pickup" then
			k:deco(0, cabY, l / 2 - 0.3, w, 1.3, 0.5, paint, M.Metal)
			for _, sx in { -1, 1 } do
				k:deco(sx * (w / 2 - 0.25), cabY, l / 2 - back / 2, 0.5, 1.3, back, paint, M.Metal)
			end
		elseif t.name == "taxi" then
			k:sign(0, h, cz, 2.8, 1, "TAXI", { back = rgb(250, 250, 246), color = rgb(20, 20, 20), glow = true, depth = 0.8 })
		elseif t.name == "sport" then
			k:deco(0, cabY + 0.8, l / 2 - 0.7, w - 0.4, 0.25, 1.4, dark)
		end
	end

	-- Ruedas
	for _, sx in { -1, 1 } do
		for _, sz in { -0.32, 0.32 } do
			k:rod(CFrame.new(sx * (w / 2 - 0.35), wheelR, sz * l), wheelR, 0.9, rgb(24, 24, 26), M.Rubber, DECO)
			k:rod(CFrame.new(sx * (w / 2 - 0.3), wheelR, sz * l), wheelR * 0.56, 0.96, rgb(188, 192, 198), M.Metal, DECO)
		end
		-- Faros y pilotos: el cliente los enciende por nombre
		local lightY = base + (if t.h > 8 then 1.2 else 1)
		local head = k:deco(sx * (w / 2 - 1), lightY, -l / 2 - 0.05, 1.3, 0.6, 0.2, rgb(255, 250, 232), M.Glass)
		head.Name = "Headlight"
		local tail = k:deco(sx * (w / 2 - 0.9), lightY, l / 2 + 0.05, 1.3, 0.6, 0.2, rgb(150, 20, 18), M.Glass)
		tail.Name = "Taillight"
		local turn = k:deco(sx * (w / 2 - 0.12), lightY, -l / 2 + 0.6, 0.3, 0.4, 0.8, rgb(200, 120, 30), M.Glass)
		turn.Name = if sx < 0 then "TurnL" else "TurnR"
	end
	k:deco(0, base + 0.2, l / 2 + 0.08, 2, 0.7, 0.1, rgb(246, 246, 240))
	return model
end

return CarFactory
