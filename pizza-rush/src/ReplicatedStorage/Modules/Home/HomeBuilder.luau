--!strict
-- Levanta la casa: jardín, plantas, paredes con huecos, escalera, tejado y muebles.
-- Origen: centro de la casa a ras de suelo; la fachada mira a -Z. Cada pieza lleva los atributos
-- Level (0 = jardín, 1… = planta, la última + 1 = tejado) y Side (s, n, e, o) para poder ocultarla al decorar.
local Estate = require(script.Parent.Parent.Game.Estate)
local HomeCatalog = require(script.Parent.HomeCatalog)
local HomeRules = require(script.Parent.HomeRules)
local Kit = require(script.Parent.Parent.Util.Kit)

local HomeBuilder = {}
local M = Enum.Material
local rgb = Color3.fromRGB
local DECO = Kit.DECO
local H = HomeCatalog.LEVEL_HEIGHT
local SLAB = 0.8
local T = 1 -- grosor de pared

local ROOF: { [string]: Color3 } = {
	estudio = rgb(120, 62, 50), adosado = rgb(70, 78, 96), loft = rgb(64, 66, 72), playa = rgb(48, 120, 140), chalet = rgb(92, 58, 40), atico = rgb(48, 40, 74), mansion = rgb(134, 40, 36),
}

function HomeBuilder.base(p: number): number
	return if p < 1 then 0 else (p - 1) * H
end

-- Dónde queda un mueble, desde el origen de la casa
function HomeBuilder.cframe(house: Estate.House, v: HomeRules.Placement): CFrame
	local item = HomeCatalog.itemById[v.i]
	local x, z = v.x, v.z
	local y = HomeBuilder.base(v.p)
	if v.p == 0 then
		z += -house.d / 2 - T - HomeRules.GARDEN / 2
	end
	if item.mount == "wall" then
		y += item.y or 0
		-- La rejilla es de medio stud: se arrima del todo a la pared
		local r = HomeRules.rect(item, v.x, v.z, v.r)
		if house.w / 2 - r.x1 < 0.5 then
			x += house.w / 2 - r.x1
		elseif r.x0 + house.w / 2 < 0.5 then
			x -= r.x0 + house.w / 2
		end
		if house.d / 2 - r.z1 < 0.5 then
			z += house.d / 2 - r.z1
		elseif r.z0 + house.d / 2 < 0.5 then
			z -= r.z0 + house.d / 2
		end
	elseif item.mount == "ceiling" then
		y += H - SLAB
	else
		y += v.y or 0
	end
	return CFrame.new(x, y, z) * CFrame.Angles(0, -v.r * math.pi / 2, 0)
end

function HomeBuilder.item(origin: CFrame, house: Estate.House, v: HomeRules.Placement, parent: Instance): Model
	local item = HomeCatalog.itemById[v.i]
	local k, model = Kit.model(v.i, origin * HomeBuilder.cframe(house, v), parent)
	item.build(k, item.colors[v.c] or item.colors[1])
	model:SetAttribute("N", v.n)
	model:SetAttribute("Level", v.p)
	return model
end

type Opening = { x: number, w: number, y: number, h: number, door: boolean? }

function HomeBuilder.openings(length: number, window: string, door: boolean): { Opening }
	local out: { Opening } = {}
	if door then
		table.insert(out, { x = 0, w = 6, y = 0, h = 9, door = true })
	end
	local style = ({ normal = { 4.5, 3.4, 5 }, grande = { 8, 1, 9 }, cristal = { 11, 0.4, 10.4 } } :: { [string]: { number } })[window]
	if style then
		local n = math.max(1, length // (if window == "normal" then 12 else 13))
		for i = 1, n do
			local x = ((i - 0.5) / n - 0.5) * (length - 2)
			if not (door and math.abs(x) < 3.6 + style[1] / 2) then
				table.insert(out, { x = x, w = style[1], y = style[2], h = style[3] })
			end
		end
	end
	table.sort(out, function(a: Opening, b: Opening): boolean
		return a.x < b.x
	end)
	return out
end

-- Una fachada de una planta. `k` está en el centro de la pared, a ras de suelo, con el exterior hacia -Z.
local function wall(k: Kit.Kit, length: number, finish: HomeCatalog.Finish, frame: HomeCatalog.Finish, openings: { Opening })
	local at = -length / 2
	local function solid(x0: number, x1: number, y: number, h: number)
		if x1 - x0 > 0.05 and h > 0.05 then
			k:box((x0 + x1) / 2, y, 0, x1 - x0, h, T, finish.color, finish.material)
		end
	end
	local base = finish.color:Lerp(rgb(255, 255, 255), 0.5)
	for _, o in openings do
		local x0, x1 = o.x - o.w / 2, o.x + o.w / 2
		solid(at, x0, 0, H)
		if x0 - at > 0.4 then
			k:deco((at + x0) / 2, 0, T / 2 + 0.06, x0 - at, 0.7, 0.14, base, M.Wood)
		end
		solid(x0, x1, 0, o.y)
		solid(x0, x1, o.y + o.h, H - o.y - o.h)
		local c = if o.door then rgb(92, 56, 36) else frame.color
		for _, sx in { -1, 1 } do
			k:deco(o.x + sx * (o.w / 2 - 0.15), o.y, 0, 0.3, o.h, T + 0.3, c, frame.material)
		end
		k:deco(o.x, o.y + o.h - 0.3, 0, o.w, 0.3, T + 0.3, c, frame.material)
		if o.door then
			-- Hoja abierta hacia dentro
			local leaf = k:at(CFrame.new(-2.7, 0, 0.4) * CFrame.Angles(0, math.rad(-82), 0))
			leaf:deco(2.6, 0.1, 0, 5.2, 8.5, 0.3, rgb(150, 36, 32), M.Wood)
			for _, y in { 1, 5 } do
				leaf:deco(2.6, y, 0, 3.6, 3, 0.4, rgb(128, 28, 26), M.Wood)
			end
			leaf:ball(4.8, 4.2, -0.3, 0.22, rgb(226, 178, 84), M.Metal, DECO)
			leaf:ball(4.8, 4.2, 0.3, 0.22, rgb(226, 178, 84), M.Metal, DECO)
		else
			k:deco(o.x, o.y, 0, o.w, 0.3, T + 0.7, c, frame.material)
			k:box(o.x, o.y + 0.3, 0, o.w - 0.6, o.h - 0.6, 0.15, rgb(190, 220, 235), M.Glass, { Transparency = 0.7, CastShadow = false })
			if o.h < 6 then
				k:deco(o.x, o.y, 0, 0.18, o.h, 0.35, c, frame.material)
				k:deco(o.x, o.y + o.h / 2 - 0.1, 0, o.w, 0.18, 0.35, c, frame.material)
			end
		end
		at = x1
	end
	solid(at, length / 2, 0, H)
	if length / 2 - at > 0.4 then
		k:deco((at + length / 2) / 2, 0, T / 2 + 0.06, length / 2 - at, 0.7, 0.14, base, M.Wood)
	end
end

function HomeBuilder.shell(origin: CFrame, house: Estate.House, home: HomeRules.Home, parent: Instance): Model
	local model = Instance.new("Model")
	model.Name = "Shell"
	model.Parent = parent
	local W, D = house.w, house.d
	local function part(level: number, side: string?): Kit.Kit
		local k, m = Kit.model(`L{level}{side or ""}`, origin * CFrame.new(0, HomeBuilder.base(level), 0), model)
		m:SetAttribute("Level", level)
		if side then
			m:SetAttribute("Side", side)
		end
		return k
	end

	-- Parcela y calle
	local g = part(0)
	local front = -D / 2 - T
	local gate = front - HomeRules.GARDEN
	g:box(0, -1.05, 0, 300, 1, 300, rgb(104, 146, 74), M.Grass)
	g:box(0, -0.9, front - HomeRules.GARDEN / 2, W + 2, 0.92, HomeRules.GARDEN, rgb(116, 160, 80), M.Grass)
	g:box(0, -0.8, front - HomeRules.GARDEN / 2, 5, 0.86, HomeRules.GARDEN, rgb(196, 188, 172), M.Cobblestone)
	g:box(0, -0.9, gate - 5, 300, 0.95, 8, rgb(176, 178, 182), M.Pavement)
	g:box(0, -0.9, gate - 25, 300, 0.88, 32, rgb(52, 54, 60), M.Asphalt)
	for i = -7, 7 do
		g:deco(i * 18, -0.01, gate - 25, 8, 0.04, 0.5, rgb(240, 240, 236), M.SmoothPlastic)
	end
	local white = rgb(244, 242, 236)
	local function fence(x0: number, z0: number, x1: number, z1: number)
		local a, b = Vector3.new(x0, 0, z0), Vector3.new(x1, 0, z1)
		local len = (b - a).Magnitude
		local f = g:at(CFrame.lookAt((a + b) / 2, b))
		f:box(0, 0, 0, 0.3, 4, len, white, M.Wood, { Transparency = 1 })
		for _, y in { 0.9, 2.3 } do
			f:deco(0, y, 0, 0.2, 0.35, len, white, M.Wood)
		end
		local n = len // 1.1
		for i = 0, n do
			f:deco(0.16, 0, (i / n - 0.5) * len, 0.16, 3.4, 0.6, white, M.Wood)
		end
	end
	local side = W / 2 + 1
	fence(-side, front, -side, gate)
	fence(side, front, side, gate)
	fence(-side, gate, -3.2, gate)
	fence(3.2, gate, side, gate)
	for _, sx in { -1, 1 } do
		g:box(sx * 3.2, 0, gate, 1, 4.6, 1, rgb(170, 160, 146), M.Brick)
		g:light(g:ball(sx * 3.2, 5.1, gate, 0.55, rgb(255, 232, 180), M.Neon, DECO), 16, 1, rgb(255, 214, 150))
	end
	g:sign(side - 5, 4, gate - 0.4, 9, 2, string.upper(house.name), { back = rgb(28, 32, 48), color = rgb(255, 214, 100), glow = true })
	-- Setos y árboles al fondo: la parcela no acaba en el vacío
	for _, sx in { -1, 1 } do
		g:box(sx * (W / 2 + 22), 0, 0, 3, 7, D + 70, rgb(70, 112, 58), M.Grass)
		for i = 0, 4 do
			local z = -D / 2 - 20 + i * (D + 40) / 4
			g:cyl(sx * (W / 2 + 32), 0, z, 1, 9, rgb(104, 76, 54), M.Wood)
			g:ball(sx * (W / 2 + 32), 13, z, 6, rgb(76, 126, 60):Lerp(rgb(110, 150, 70), i % 3 / 3), M.Grass, DECO)
		end
	end
	g:box(0, 0, D / 2 + 22, W + 47, 7, 3, rgb(70, 112, 58), M.Grass)

	local s = HomeRules.stair(house)
	for p = 1, home.floors do
		local floor = HomeRules.finish(home, "floor", p)
		local k = part(p)
		local rects: { HomeRules.Rect } = if p == 1
			then { { x0 = -W / 2, z0 = -D / 2, x1 = W / 2, z1 = D / 2 } }
			else {
				{ x0 = -W / 2, z0 = -D / 2, x1 = s.x0, z1 = D / 2 }, { x0 = s.x1, z0 = -D / 2, x1 = W / 2, z1 = D / 2 },
				{ x0 = s.x0, z0 = -D / 2, x1 = s.x1, z1 = s.z0 }, { x0 = s.x0, z0 = s.z1, x1 = s.x1, z1 = D / 2 },
			}
		-- El techo es el forjado de la planta de arriba: va con ella para poder destaparla al decorar
		for _, r in rects do
			local w, d = r.x1 - r.x0, r.z1 - r.z0
			k:box((r.x0 + r.x1) / 2, -0.3, (r.z0 + r.z1) / 2, w, 0.3, d, floor.color, floor.material)
			k:box((r.x0 + r.x1) / 2, -SLAB, (r.z0 + r.z1) / 2, w, SLAB - 0.3, d, rgb(244, 242, 238), M.Plaster)
		end
		-- Luz de ambiente: sin lámparas tampoco se queda a oscuras
		local bulbs = if W > 50 then 2 else 1
		for i = 1, bulbs do
			local anchor = k:deco(((i - 0.5) / bulbs - 0.5) * W, 9, 0, 0.2, 0.2, 0.2, white)
			anchor.Transparency = 1
			k:light(anchor, 46, 0.55, rgb(255, 238, 214))
		end
		local paint, window = HomeRules.finish(home, "wall", p), HomeRules.finish(home, "window", p)
		for name, v in {
			s = { 0, -D / 2 - T / 2, 0, W + 2 * T }, n = { 0, D / 2 + T / 2, 180, W + 2 * T }, e = { W / 2 + T / 2, 0, -90, D }, o = { -W / 2 - T / 2, 0, 90, D },
		} :: { [string]: { number } } do
			local face = part(p, name):at(CFrame.new(v[1], 0, v[2]) * CFrame.Angles(0, math.rad(v[3]), 0))
			wall(face, v[4], paint, window, HomeBuilder.openings(v[4], window.id, p == 1 and name == "s"))
		end
		if p < home.floors then
			local cx = (s.x0 + s.x1) / 2
			local n = 12
			for i = 1, n do
				k:deco(cx, i * H / n - 0.5, s.z0 + (i - 0.5) * HomeRules.STAIR_L / n, HomeRules.STAIR_W, 0.5, HomeRules.STAIR_L / n + 0.25, rgb(150, 106, 68), M.Wood)
			end
			-- Se sube por una rampa invisible, sin tropezar en los peldaños
			local angle = math.atan2(H, HomeRules.STAIR_L)
			k:boxAt(CFrame.new(cx, H / 2, (s.z0 + s.z1) / 2) * CFrame.Angles(-angle, 0, 0) * CFrame.new(0, -0.2, 0), Vector3.new(HomeRules.STAIR_W, 0.4, math.sqrt(H * H + HomeRules.STAIR_L ^ 2)), white, M.Wood, { Transparency = 1 })
			for _, x in { s.x0 + 0.1, s.x1 - 0.1 } do
				k:boxAt(CFrame.new(x, H / 2 + 3, (s.z0 + s.z1) / 2) * CFrame.Angles(-angle, 0, 0), Vector3.new(0.25, 0.25, 20), rgb(74, 46, 30), M.Wood, DECO)
				k:boxAt(CFrame.new(x, H / 2 - 0.2, (s.z0 + s.z1) / 2) * CFrame.Angles(-angle, 0, 0), Vector3.new(0.3, 1, 20), rgb(74, 46, 30), M.Wood, DECO)
			end
		end
		if p > 1 then
			local function rail(x: number, z: number, w: number, d: number)
				k:box(x, 0, z, math.max(w, 0.3), 3.4, math.max(d, 0.3), white, M.Wood, { Transparency = 1 })
				k:deco(x, 3.2, z, math.max(w, 0.35), 0.25, math.max(d, 0.35), rgb(74, 46, 30), M.Wood)
				local n = math.max(w, d) // 1.2
				for i = 0, n do
					k:deco(x + (if w > d then (i / n - 0.5) * w else 0), 0, z + (if d > w then (i / n - 0.5) * d else 0), 0.16, 3.2, 0.16, white, M.Wood)
				end
			end
			rail(s.x0 - 0.2, (s.z0 + s.z1) / 2, 0, HomeRules.STAIR_L)
			if p == home.floors then
				rail((s.x0 + s.x1) / 2, s.z0 - 0.2, HomeRules.STAIR_W, 0)
			end
		end
	end

	-- Tejado
	local r = part(home.floors + 1)
	local color = ROOF[house.id] or ROOF.estudio
	r:box(0, -SLAB, 0, W + 2 * T, SLAB, D + 2 * T, rgb(244, 242, 238), M.Plaster)
	if house.id == "loft" or house.id == "atico" or house.id == "playa" then
		r:box(0, 0, 0, W + 5, 0.6, D + 5, color, M.Concrete)
		for _, sz in { -1, 1 } do
			r:box(0, 0.6, sz * (D / 2 + 2), W + 5, 1.6, 0.6, color, M.Metal)
			r:box(sz * (W / 2 + 2), 0.6, 0, 0.6, 1.6, D + 4, color, M.Metal)
		end
	else
		r:gable(0, W + 5, D + 6, math.min(D * 0.36, 16), color, M.RoofShingles)
		r:box(W * 0.28, 0, D * 0.2, 3, math.min(D * 0.36, 16) + 3, 3, rgb(150, 82, 62), M.Brick)
	end
	return model
end

return HomeBuilder
