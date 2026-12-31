--!strict
-- Plan urbano: qué hay en cada parcela. Solo datos; los constructores de ServerStorage lo
-- convierten en piezas y el servidor/cliente leen de aquí direcciones, rampas y aparcamientos.
local CityLayout = require(script.Parent.CityLayout)
local RoadNetwork = require(script.Parent.RoadNetwork)
local TerrainField = require(script.Parent.TerrainField)
local Rng = require(script.Parent.Parent.Util.Rng)
local Estate = require(script.Parent.Parent.Game.Estate)

local CityPlan = {}

export type Building = {
	kind: string,
	cf: CFrame, -- origen a ras de suelo, LookVector hacia la calle
	w: number,
	d: number,
	h: number,
	seed: number,
	district: string,
	address: number?,
	estate: string?,
}

export type Address = {
	id: number,
	name: string,
	district: string,
	door: CFrame, -- centro de la puerta a ras de suelo, LookVector hacia la calle
	curb: Vector3, -- punto de la acera donde aparcar
	edge: number, -- calle a la que da
	s: number,
	seed: number,
	kind: string,
}

export type Block = {
	x0: number,
	x1: number,
	z0: number,
	z1: number,
	district: string,
	ground: string, -- "paved" | "grass" | "concrete" | "sand"
}

export type Ramp = { kind: string, cf: CFrame, w: number, l: number, h: number, boost: number? }
export type Spot = { cf: CFrame, seed: number }

export type Plan = {
	blocks: { Block },
	buildings: { Building },
	addresses: { Address },
	ramps: { Ramp },
	bumps: { Spot },
	potholes: { Spot },
	puddles: { Spot },
	parked: { Spot },
	pads: { TerrainField.Pad },
	pizzeria: CFrame,
	bikeSlots: { CFrame },
	estates: { [string]: EstateSpot },
}
-- Casa o garaje a la venta: `door` a ras de suelo mirando a la calle, `park` donde queda la moto
export type EstateSpot = { id: string, kind: string, name: string, door: CFrame, park: CFrame }

local N, S, E, W = Vector3.new(0, 0, -1), Vector3.new(0, 0, 1), Vector3.new(1, 0, 0), Vector3.new(-1, 0, 0)

local function place(x: number, z: number, facing: Vector3, y: number?): CFrame
	local p = Vector3.new(x, y or CityLayout.CURB, z)
	return CFrame.lookAt(p, p + facing)
end

local function roadHalf(axis: string, at: number, mid: number): number
	for _, line in CityLayout.LINES do
		if line.axis == axis and line.at == at and mid > line.from and mid < line.to then
			return CityLayout.CLASSES[line.class].width / 2
		end
	end
	return 0
end

-- Cada dirección tiene un recibidor accesible que sobresale de la fachada.
local VESTIBULE = 14
CityPlan.HALL = { width = 16, depth = 12, height = 11 }

function CityPlan.build(): Plan
	local net = RoadNetwork.get()
	local rng = Rng.new(CityLayout.SEED)
	local plan: Plan = {
		blocks = {},
		buildings = {},
		addresses = {},
		ramps = {},
		bumps = {},
		potholes = {},
		puddles = {},
		parked = {},
		pads = {},
		pizzeria = place(CityLayout.PIZZERIA.x, CityLayout.PIZZERIA.z, N),
		bikeSlots = {},
		estates = {},
	}

	-- ¿Cabe este rectángulo sin invadir ninguna calzada?
	local function fits(cf: CFrame, w: number, d: number, margin: number): boolean
		local nx, nz = math.max(2, math.ceil(w / 24)), math.max(2, math.ceil(d / 24))
		for i = 0, nx do
			for k = 0, nz do
				local p = cf * Vector3.new((i / nx - 0.5) * w, 0, (k / nz - 0.5) * d)
				if RoadNetwork.clearance(net, p.X, p.Z) < margin then
					return false
				end
			end
		end
		return true
	end

	local function addOpenSpace(kind: string, cf: CFrame, w: number, d: number, seed: number, district: string)
		while not fits(cf, w, d, 3) and w > 40 do
			w *= 0.94
			d *= 0.94
		end
		table.insert(plan.buildings, { kind = kind, cf = cf, w = w, d = d, h = 0, seed = seed, district = district })
	end

	local usedNames: { [string]: boolean } = {}
	local function addAddress(b: Building, door: CFrame): Address?
		-- La calle de una dirección es la que se encuentra al salir recto por la puerta
		local at: RoadNetwork.Location? = nil
		for t = 10, 130, 4 do
			local found = RoadNetwork.nearest(net, door.Position + door.LookVector * t, 60, function(e)
				return e.class ~= "skyway" and e.class ~= "highway" and e.class ~= "alley"
			end)
			if found and found.dist < net.edges[found.edge].width / 2 then
				at = found
				break
			end
		end
		if not at then
			return nil
		end
		local e = net.edges[at.edge]
		local side = if RoadNetwork.right(at.dir):Dot(door.Position - at.pos) > 0 then 1 else 0
		local number = math.floor(at.s / 14) * 2 + 1 + side
		local name = `{e.name}, {number}`
		while usedNames[name] do
			number += 2
			name = `{e.name}, {number}`
		end
		usedNames[name] = true
		local toRoad = Vector3.new(at.pos.X - door.X, 0, at.pos.Z - door.Z)
		local curbDist = math.max(toRoad.Magnitude - e.width / 2 + 5, 4)
		local a: Address = {
			id = #plan.addresses + 1,
			name = name,
			district = b.district,
			door = door,
			curb = door.Position + toRoad.Unit * curbDist,
			edge = at.edge,
			s = at.s,
			seed = b.seed,
			kind = b.kind,
		}
		table.insert(plan.addresses, a)
		b.address = a.id
		return a
	end

	local function add(kind: string, cf: CFrame, w: number, d: number, h: number, district: string, wantsAddress: boolean): Building?
		local margin = CityLayout.SIDEWALK - 1
		local tries = 0
		while not fits(cf, w, d, margin) do
			w *= 0.86
			d *= 0.86
			tries += 1
			if tries > 4 then
				return nil
			end
		end
		local b: Building =
			{ kind = kind, cf = cf, w = w, d = d, h = h, seed = rng:int(1, 1e8), district = district }
		table.insert(plan.buildings, b)
		if wantsAddress then
			local hall = CityPlan.HALL
			if fits(cf * CFrame.new(0, 0, -d / 2 - hall.depth / 2), hall.width, hall.depth, margin - 1) then
				addAddress(b, cf * CFrame.new(0, 0, -d / 2 - hall.depth))
			end
		end
		return b
	end

	local function block(axis0: number, axis1: number, z0: number, z1: number, district: string, ground: string): Block
		local mx, mz = (axis0 + axis1) / 2, (z0 + z1) / 2
		local b: Block = {
			x0 = axis0 + roadHalf("x", axis0, mz),
			x1 = axis1 - roadHalf("x", axis1, mz),
			z0 = z0 + roadHalf("z", z0, mx),
			z1 = z1 - roadHalf("z", z1, mx),
			district = district,
			ground = ground,
		}
		table.insert(plan.blocks, b)
		return b
	end

	-- Reparte una manzana en dos filas de parcelas (norte y sur) con un hueco central.
	local function rows(b: Block, perRow: number, gap: number, gapZ: number?, fn: (cx: number, cz: number, facing: Vector3, w: number, d: number) -> ())
		local m = CityLayout.SIDEWALK
		local x0, x1, z0, z1 = b.x0 + m, b.x1 - m, b.z0 + m, b.z1 - m
		local mid = gapZ or (z0 + z1) / 2
		local lotW = (x1 - x0) / perRow
		for i = 1, perRow do
			local cx = x0 + (i - 0.5) * lotW
			fn(cx, (z0 + mid - gap / 2) / 2, N, lotW, mid - gap / 2 - z0)
			fn(cx, (mid + gap / 2 + z1) / 2, S, lotW, z1 - mid - gap / 2)
		end
	end

	------------------------------------------------------------------ DOWNTOWN
	local towers = { "glassTower", "decoTower", "brickTower", "cylinderTower", "stackTower", "slabTower" }
	local dx = { -480, -240, 0, 240, 480 }
	local dz = { -1400, -1120, -840, -560, -280, 0 }
	for i = 1, 4 do
		for k = 1, 5 do
			local b = block(dx[i], dx[i + 1], dz[k], dz[k + 1], "downtown", "paved")
			if i == 2 and k == 3 then
				addOpenSpace("park", place((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2, S), b.x1 - b.x0 - 20, b.z1 - b.z0 - 20, 77, "downtown")
			else
				local gap, gapZ = 22, nil :: number?
				if k == 5 then
					gap, gapZ = 66, -140
				elseif (k == 2 and i == 2) or (k == 3 and i == 3) or (k == 4 and (i == 1 or i == 4)) then
					gap, gapZ = 40, (dz[k] + dz[k + 1]) / 2
				end
				local centre = 1 - math.min(1, (math.abs((dx[i] + dx[i + 1]) / 2) / 480 + math.abs(dz[k] + 700) / 900) / 2)
				local index = 0
				rows(b, 2, gap, gapZ, function(cx, cz, facing, w, d)
					index += 1
					local bw, bd = math.min(w - 8, rng:range(58, 82)), math.max(34, math.min(d - VESTIBULE - 6, 78))
					local cf = place(cx, cz, facing) * CFrame.new(0, 0, VESTIBULE / 2)
					if rng:chance(0.13) then
						add("office", cf, bw, bd, rng:range(46, 80), "downtown", true)
					else
						local h = rng:range(110, 210) + centre * rng:range(40, 260)
						add(rng:pick(towers), cf, bw, bd, h, "downtown", (index + k) % 2 == 0)
					end
				end)
			end
		end
	end

	------------------------------------------------------------------ RESIDENCIAL
	local rx = { -1400, -1180, -945, -710 }
	local rz = { 0, 233, 467, 700, 933, 1167, 1400 }
	local count = 0
	for i = 1, 3 do
		for k = 1, 6 do
			local b = block(rx[i], rx[i + 1], rz[k], rz[k + 1], "residential", "grass")
			if (i == 2 and k == 2) or (i == 1 and k == 5) then
				addOpenSpace("park", place((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2, S), b.x1 - b.x0 - 20, b.z1 - b.z0 - 20, 100 + k, "residential")
			else
				rows(b, 3, 4, nil, function(cx, cz, facing, w, d)
					count += 1
					local depth = rng:range(26, 32)
					local cf = place(cx, cz, facing) * CFrame.new(0, 0, -(d / 2 - 27 - depth / 2))
					add("house", cf, math.min(w - 14, rng:range(34, 42)), depth, rng:range(12, 24), "residential", count % 2 == 0)
				end)
			end
		end
	end
	-- Riberas del río
	for _, seg in { { 0, 467 }, { 467, 700 }, { 700, 1167 }, { 1167, 1400 } } do
		local b = block(-710, -628, seg[1], seg[2], "residential", "grass")
		b.x1 = CityLayout.RIVER.x0
		local c = block(-532, -480, seg[1], seg[2], "residential", "grass")
		c.x0 = CityLayout.RIVER.x1
	end

	------------------------------------------------------------------ COMERCIAL
	local function commercial(x0: number, x1: number, z0: number, z1: number, use: string)
		local b = block(x0, x1, z0, z1, "commercial", "paved")
		local cx, cz = (b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2
		local w, d = b.x1 - b.x0 - 24, b.z1 - b.z0 - 24
		if use == "mall" then
			add("mall", place(cx, cz + 34, N), w * 0.86, d - 100, 54, "commercial", true)
			table.insert(plan.buildings, { kind = "parking", cf = place(cx, b.z0 + 50, N), w = w * 0.86, d = 66, h = 0, seed = 5, district = "commercial" })
		elseif use == "supermarket" then
			add("supermarket", place(cx, cz + d / 2 - 58, N), w * 0.7, 92, 26, "commercial", true)
			table.insert(plan.buildings, { kind = "parking", cf = place(cx, cz - 46, N), w = w * 0.8, d = d - 150, h = 0, seed = 9, district = "commercial" })
		elseif use == "plaza" then
			addOpenSpace("skatepark", place(cx, cz, N), w, d, 11, "commercial")
		else
			local n = 0
			rows(b, 2, 26, nil, function(lx, lz, facing, lw, ld)
				n += 1
				local kind = if use == "mixed" and n % 2 == 1 then "office" else "shops"
				local h = if kind == "office" then rng:range(50, 96) else rng:range(24, 44)
				add(kind, place(lx, lz, facing) * CFrame.new(0, 0, VESTIBULE / 2), lw - 10, math.min(ld - VESTIBULE - 6, 84), h, "commercial", n % 3 ~= 0)
			end)
		end
	end
	commercial(-480, -240, 0, 350, "mixed")
	commercial(-240, 0, 0, 350, "shops")
	commercial(-480, -240, 350, 700, "shops")
	commercial(-240, 0, 350, 700, "mixed")
	commercial(0, 240, 350, 700, "supermarket")
	commercial(240, 480, 350, 700, "mixed")
	commercial(-480, 0, 700, 1050, "mall")
	commercial(0, 240, 700, 1050, "plaza")
	commercial(240, 480, 700, 1050, "shops")
	commercial(-480, 0, 1050, 1400, "supermarket")
	commercial(0, 240, 1050, 1400, "shops")
	commercial(240, 480, 1050, 1400, "mixed")
	do -- Manzana de la pizzería
		block(0, 480, 0, 350, "commercial", "paved")
		local p = CityLayout.PIZZERIA
		table.insert(plan.buildings, { kind = "pizzeria", cf = plan.pizzeria, w = 100, d = 66, h = 22, seed = 1, district = "commercial" })
		for i = 1, 12 do
			table.insert(plan.bikeSlots, place(p.x - 46 + (i - 1) * 8.4, p.z - 46, N))
		end
		add("office", place(292, 96, N), 84, 70, 78, "commercial", true)
		add("shops", place(398, 96, N), 80, 70, 34, "commercial", true)
		add("shops", place(96, 262, S), 92, 70, 30, "commercial", true)
		add("office", place(214, 262, S), 84, 70, 60, "commercial", false)
		add("shops", place(356, 262, S), 120, 70, 38, "commercial", true)
	end

	------------------------------------------------------------------ INDUSTRIAL
	local ix = { 480, 790, 1100, 1400 }
	local iz = { -1400, -1050, -700, -350, 0 }
	for i = 1, 3 do
		for k = 1, 4 do
			local b = block(ix[i], ix[i + 1], iz[k], iz[k + 1], "industrial", "concrete")
			local cx, cz = (b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2
			local w, d = b.x1 - b.x0 - 24, b.z1 - b.z0 - 24
			if k == 4 and i < 3 then -- el viaducto cruza la manzana
				add("warehouse", place(cx, b.z0 + 56, N), w * 0.8, 70, 34, "industrial", true)
				add("warehouse", place(cx, b.z1 - 50, S), w * 0.8, 58, 28, "industrial", i == 1)
			elseif (i + k) % 3 == 0 then
				addOpenSpace("stuntyard", place(cx, cz, N), w, d, i * 10 + k, "industrial")
			elseif (i + k) % 3 == 1 then
				add("factory", place(cx, cz - 40, N) * CFrame.new(0, 0, 8), w * 0.82, d * 0.5, 44, "industrial", true)
				table.insert(plan.buildings, { kind = "containers", cf = place(cx, b.z1 - 62, S), w = w * 0.85, d = 74, h = 0, seed = i * 7 + k, district = "industrial" })
			else
				add("warehouse", place(cx - w * 0.25, cz - d * 0.2, N) * CFrame.new(0, 0, 6), w * 0.44, d * 0.42, 32, "industrial", true)
				add("tanks", place(cx + w * 0.27, cz - d * 0.2, N), w * 0.38, d * 0.4, 40, "industrial", false)
				add("warehouse", place(cx, cz + d * 0.28, S) * CFrame.new(0, 0, 6), w * 0.8, d * 0.32, 30, "industrial", k == 2)
			end
		end
	end

	------------------------------------------------------------------ PLAYA
	local bx = { 480, 720, 945 }
	local bz = { 0, 280, 560, 840, 1120, 1400 }
	local n = 0
	for i = 1, 2 do
		for k = 1, 5 do
			local b = block(bx[i], bx[i + 1], bz[k], bz[k + 1], "beach", if (i + k) % 2 == 0 then "paved" else "grass")
			local villas = (i + k) % 2 == 1
			rows(b, if villas then 3 else 2, 20, nil, function(cx, cz, facing, w, d)
				n += 1
				if villas then
					add("villa", place(cx, cz, facing) * CFrame.new(0, 0, 8), w - 10, 34, rng:range(12, 22), "beach", n % 3 == 0)
				else
					add(if n % 2 == 0 then "apartments" else "hotel", place(cx, cz, facing) * CFrame.new(0, 0, VESTIBULE / 2), w - 14, math.min(d - 24, 60), rng:range(52, 104), "beach", n % 2 == 0)
				end
			end)
		end
	end
	for k = 1, 5 do -- primera línea de playa, mirando al mar
		local z0, z1 = bz[k], bz[k + 1]
		local b: Block = {
			x0 = 945 + 18,
			x1 = 0,
			z0 = z0 + roadHalf("z", z0, 1000),
			z1 = z1 - roadHalf("z", z1, 1000),
			district = "beach",
			ground = "paved",
		}
		local edgeX = math.huge
		for z = b.z0, b.z1, 10 do
			edgeX = math.min(edgeX, CityLayout.coastX(z))
		end
		b.x1 = edgeX - 30
		table.insert(plan.blocks, b)
		local mz = (b.z0 + b.z1) / 2
		add("hotel", place(b.x1 - 46, mz - 58, E), 84, 54, rng:range(80, 140), "beach", true)
		if k % 2 == 0 then
			add("restaurant", place(b.x1 - 40, mz + 62, E), 70, 40, 16, "beach", true)
		else
			add("apartments", place(b.x1 - 46, mz + 62, E), 78, 54, rng:range(56, 100), "beach", k ~= 3)
		end
		add("restaurant", place(b.x0 + 34, mz, W), 60, 36, 15, "beach", false)
	end

	------------------------------------------------------------------ MONTAÑA
	for _, e in net.edges do
		if e.class == "mountain" and not e.tunnel then
			for _, f in { 0.3, 0.62 } do
				local s = e.length * f
				local inBridge = e.bridge and s > e.bridge[1] - 60 and s < e.bridge[2] + 60
				if not inBridge then
					local p, dir = RoadNetwork.sample(e, s)
					for _, side in { 1, -1 } do
						local right = RoadNetwork.right(dir) * side
						local c = p + right * 56
						local level = Vector3.new(c.X, p.Y, c.Z)
						if fits(CFrame.lookAt(level, level - right), 40, 34, 12) and c.X > -1340 and c.X < -540 and c.Z < -50 then
							local pad = { x = c.X, z = c.Z, y = p.Y, r = 30 }
							local far = true
							for _, other in plan.pads do
								far = far and (other.x - pad.x) ^ 2 + (other.z - pad.z) ^ 2 > 110 ^ 2
							end
							if far then
								table.insert(plan.pads, pad)
								add("chalet", CFrame.lookAt(level, level - right), 38, 30, 18, "mountain", true)
								break
							end
						end
					end
				end
			end
		end
	end

	------------------------------------------------------------------ CASCO ANTIGUO
	local oz = { -2700, -2375, -2050, -1725, -1400 }
	local on = 0
	for i = 1, 4 do
		for k = 1, 4 do
			local b = block(dx[i], dx[i + 1], oz[k], oz[k + 1], "oldtown", "paved")
			local cx, cz = (b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2
			local w, d = b.x1 - b.x0 - 24, b.z1 - b.z0 - 24
			if i == 2 and k == 3 then
				addOpenSpace("square", place(cx, cz, S), w, d, 21, "oldtown")
			elseif i == 3 and k == 3 then
				add("cathedral", place(cx, cz + 10, N), 74, 140, 62, "oldtown", true)
			else
				local alley = (i == 2 and k == 1) or (i == 3 and k == 2) or (i == 4 and k == 3) or (i == 1 and k == 4)
				rows(b, 3, if alley then 40 else 30, nil, function(lx, lz, facing, lw, ld)
					on += 1
					local depth = math.min(ld - VESTIBULE - 4, 46)
					add("townhouse", place(lx, lz, facing) * CFrame.new(0, 0, VESTIBULE - (ld - depth) / 2 + 2), lw - 1, depth, rng:range(30, 48), "oldtown", on % 2 == 0)
				end)
			end
		end
	end

	------------------------------------------------------------------ UNIVERSIDAD
	do
		local ux = { -1400, -945, -480 }
		local uses = { { "stadium", "dorms", "college", "campus" }, { "college", "campus", "dorms", "library" } }
		for i = 1, 2 do
			for k = 1, 4 do
				local b = block(ux[i], ux[i + 1], oz[k], oz[k + 1], "university", "grass")
				local cx, cz = (b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2
				local w, d = b.x1 - b.x0 - 24, b.z1 - b.z0 - 24
				local use = uses[i][k]
				if use == "stadium" then
					addOpenSpace("stadium", place(cx, cz, S), w, d, 31, "university")
				elseif use == "dorms" then
					rows(b, 3, 26, nil, function(lx, lz, facing, lw, ld)
						add("apartments", place(lx, lz, facing) * CFrame.new(0, 0, VESTIBULE / 2), lw - 34, math.min(ld - 30, 56), rng:range(40, 66), "university", true)
					end)
				elseif use == "campus" then
					addOpenSpace("park", place(cx, cz + d / 4, S), w * 0.94, d / 2 - 14, 40 + i, "university")
					add("college", place(cx - w / 4, b.z0 + 62, N), w * 0.4, 58, 34, "university", true)
					add("college", place(cx + w / 4, b.z0 + 62, N), w * 0.4, 58, 34, "university", true)
				elseif use == "library" then
					add("library", place(cx, cz, S), 150, 86, 44, "university", true)
				else
					add("college", place(cx, b.z0 + 66, N), w * 0.7, 62, 40, "university", true)
					add("college", place(cx, b.z1 - 66, S), w * 0.7, 62, 34, "university", true)
				end
			end
		end
	end

	------------------------------------------------------------------ AEROPUERTO
	do
		local f = block(480, 1400, -2700, -2050, "airport", "grass")
		addOpenSpace("airfield", place((f.x0 + f.x1) / 2, (f.z0 + f.z1) / 2, S), f.x1 - f.x0 - 24, f.z1 - f.z0 - 24, 51, "airport")
		local t = block(480, 940, -2050, -1400, "airport", "concrete")
		add("terminal", place((t.x0 + t.x1) / 2, -1900, S), 330, 96, 40, "airport", true)
		table.insert(plan.buildings, { kind = "parking", cf = place((t.x0 + t.x1) / 2, -1690, N), w = 330, d = 130, h = 0, seed = 52, district = "airport" })
		add("hotel", place(620, -1492, S), 110, 56, 96, "airport", true)
		add("office", place(810, -1492, S), 110, 60, 70, "airport", true)
		local h = block(940, 1400, -2050, -1725, "airport", "concrete")
		for i = 0, 1 do
			add("hangar", place(h.x0 + 112 + i * 200, -1890, S), 150, 110, 40, "airport", true)
		end
		local g = block(940, 1400, -1725, -1400, "airport", "concrete")
		add("controlTower", place(g.x0 + 60, -1570, W), 30, 30, 120, "airport", true)
		add("warehouse", place(g.x0 + 270, -1650, N), 190, 66, 30, "airport", true)
		add("warehouse", place(g.x0 + 270, -1500, S), 190, 60, 30, "airport", true)
	end

	------------------------------------------------------------------ CAMPO
	do
		local fx, fz = { -2700, -2050, -1400 }, { -1400, -700, 0 }
		for i = 1, 2 do
			for k = 1, 2 do
				local b = block(fx[i], fx[i + 1], fz[k], fz[k + 1], "farmland", "grass")
				local crops = { "wheat", "corn", "sunflower", "lettuce" }
				local cw, cd = (b.x1 - b.x0 - 40) / 3, (b.z1 - b.z0 - 40) / 3
				for cx = 1, 3 do
					for cz = 1, 3 do
						local at = Vector3.new(b.x0 + 20 + (cx - 0.5) * cw, 0, b.z0 + 20 + (cz - 0.5) * cd)
						if cz == 2 or cx == 2 then
							-- Los bancales del centro no tocan la carretera
							table.insert(plan.buildings, {
								kind = if cx == 2 and cz == 2 then "orchard" else "field",
								cf = place(at.X, at.Z, S), w = cw - 24, d = cd - 24, h = 0, seed = 1 + (cx * 3 + cz + i + k * 2) % #crops, district = "farmland",
							})
						else
							local facing = if cz == 1 then N else S
							local front = CFrame.lookAt(at, at + facing) * CFrame.new(0, CityLayout.CURB, -cd / 2)
							if (cx + cz + i) % 4 == 0 then
								add("windmill", front * CFrame.new(0, 0, 60), 30, 30, 60, "farmland", true)
							else
								add("house", front * CFrame.new(-44, 0, 52), 40, 30, 20, "farmland", true)
								add("barn", front * CFrame.new(40, 0, 70), 48, 66, 24, "farmland", true)
							end
						end
					end
				end
			end
		end
	end

	------------------------------------------------------------------ COLINAS
	do
		local hx, hz = { -2700, -2270, -1840, -1400 }, { 0, 350, 700, 1050, 1400 }
		local hn = 0
		for i = 1, 3 do
			for k = 1, 4 do
				local b = block(hx[i], hx[i + 1], hz[k], hz[k + 1], "hills", "grass")
				if i == 2 and k == 3 then
					addOpenSpace("golf", place((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2, S), b.x1 - b.x0 - 24, b.z1 - b.z0 - 24, 61, "hills")
				else
					rows(b, 4, 20, nil, function(cx, cz, facing, w, d)
						hn += 1
						if i == 1 and k == 1 and facing == S and math.abs(cx - (b.x0 + b.x1) / 2) < w then
							return -- la mansión en venta
						end
						add(if hn % 3 == 0 then "house" else "villa", place(cx, cz, facing) * CFrame.new(0, 0, 4), if hn % 3 == 0 then 38 else w - 16, 34, rng:range(12, 22), "hills", hn % 3 ~= 1)
					end)
				end
			end
		end
	end

	------------------------------------------------------------------ PUERTO
	do
		local pz = { -1400, -1050, -700, -350, 0 }
		for k = 1, 4 do
			local b = block(1400, CityLayout.PORT, pz[k], pz[k + 1], "harbor", "concrete")
			local cx, cz = (b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2
			local w, d = b.x1 - b.x0 - 24, b.z1 - b.z0 - 24
			if k == 3 then
				addOpenSpace("stuntyard", place(cx, cz, N), w, d, 71, "harbor")
			else
				add("warehouse", place(cx, b.z0 + 58, N), w * 0.84, 62, 32, "harbor", true)
				add(if k == 4 then "restaurant" else "warehouse", place(cx, b.z1 - 54, S), w * 0.7, 52, if k == 4 then 16 else 28, "harbor", true)
				table.insert(plan.buildings, { kind = "containers", cf = place(cx, cz + 4, S), w = w * 0.85, d = 60, h = 0, seed = 72 + k, district = "harbor" })
			end
			-- Muelle, al otro lado de la avenida
			local q: Block = { x0 = CityLayout.PORT + 30, x1 = CityLayout.QUAY, z0 = pz[k] + (if k == 1 then 36 else 0), z1 = pz[k + 1], district = "harbor", ground = "concrete" }
			table.insert(plan.blocks, q)
			table.insert(plan.buildings, { kind = "quay", cf = place((q.x0 + q.x1) / 2, (q.z0 + q.z1) / 2, E, 0), w = q.z1 - q.z0, d = q.x1 - q.x0, h = 0, seed = 80 + k, district = "harbor" })
		end
	end

	------------------------------------------------------------------ BOSQUE
	do
		-- El suelo es terreno natural; las cabañas se asoman a los caminos
		for _, e in net.edges do
			if e.district == "forest" and e.class ~= "highway" and e.class ~= "avenue" then
				local s = 90
				local i = 0
				while s < e.length - 90 do
					local p, dir = RoadNetwork.sample(e, s)
					i += 1
					local right = RoadNetwork.right(dir) * (if i % 2 == 0 then 1 else -1)
					local c = p + right * 58
					local lake = CityLayout.LAKE
					local dry = ((c.X - lake.x) / (lake.rx + 46)) ^ 2 + ((c.Z - lake.z) / (lake.rz + 46)) ^ 2 > 1
					local level = Vector3.new(c.X, 0.2, c.Z)
					if dry and fits(CFrame.lookAt(level, level - right), 44, 40, 12) then
						local alone = true
						for _, b in plan.buildings do
							alone = alone and (b.cf.Position - level).Magnitude > 80
						end
						if alone then
							add("chalet", CFrame.lookAt(level, level - right), 36, 28, 18, "forest", true)
						end
					end
					s += 105
				end
			end
		end
		table.insert(plan.buildings, { kind = "campsite", cf = place(-2230, -1880, S, 0.1), w = 120, d = 110, h = 0, seed = 91, district = "forest" })
		table.insert(plan.buildings, { kind = "lake", cf = place(CityLayout.LAKE.x, CityLayout.LAKE.z, N, 0), w = CityLayout.LAKE.rx * 2, d = CityLayout.LAKE.rz * 2, h = 0, seed = 92, district = "forest" })
	end

	------------------------------------------------------------------ CASAS Y GARAJES EN VENTA
	-- Cada una busca, dentro de su zona, el primer frente de calle libre donde cabe entera
	local ZONES: { [string]: { number } } = { -- x, z aproximados
		estudio = { 60, 330 }, adosado = { -830, 350 }, loft = { 640, -860 }, playa = { 830, 700 }, chalet = { -1780, -1560 }, atico = { 120, -560 }, mansion = { -2485, 300 },
		rush = { 30, 60 }, puerto = { 1240, -350 }, marea = { 600, 280 }, torre = { -360, -280 },
	}
	-- Aparta lo que estorbe (nunca una dirección de reparto con más de una alternativa cerca)
	local function estate(id: string, kind: string, name: string, w: number, d: number)
		local zone = ZONES[id]
		local best: CFrame?, cost = nil, math.huge
		for _, e in net.edges do
			if e.class == "street" or e.class == "avenue" or (id == "chalet" and e.class == "mountain") then
				local s = e.trimA + w / 2 + 12
				while s < e.length - e.trimB - w / 2 - 12 do
					local p, dir = RoadNetwork.sample(e, s)
					if p.Y < 1 and e.district == CityLayout.districtAt(zone[1], zone[2]).id and math.abs(p.X - zone[1]) < 260 and math.abs(p.Z - zone[2]) < 260 then
						for _, side in { 1, -1 } do
							local right = RoadNetwork.right(dir) * side
							local at = p + right * (e.width / 2 + CityLayout.SIDEWALK + 12 + d / 2)
							local cf = place(at.X, at.Z, -right)
							if CityLayout.districtAt(at.X, at.Z) == CityLayout.districtAt(zone[1], zone[2]) and fits(cf, w + 4, d + 4, 7) then
								local c = (at - Vector3.new(zone[1], 0, zone[2])).Magnitude * 0.05
								for _, b in plan.buildings do
									local gap = cf:PointToObjectSpace(b.cf.Position)
									local r = math.abs(b.cf.LookVector:Dot(cf.LookVector)) > 0.5
									local bw, bd = if r then b.w else b.d, if r then b.d else b.w
									if math.abs(gap.X) < (w + bw) / 2 + 3 and math.abs(gap.Z) < (d + bd) / 2 + 16 then
										c += if b.kind == "pizzeria" or b.kind == "mall" or b.w > 130 or b.estate then 1e5 elseif b.h > 100 then 300 else 100
									end
								end
								if c < cost then
									best, cost = cf, c
								end
							end
						end
					end
					s += 12
				end
			end
		end
		assert(best and cost < 1e4, `no hay sitio para {id}`)
		local cf = best :: CFrame
		-- Se derriba lo que ocupaba el solar
		for i = #plan.buildings, 1, -1 do
			local b = plan.buildings[i]
			local gap = cf:PointToObjectSpace(b.cf.Position)
			local r = math.abs(b.cf.LookVector:Dot(cf.LookVector)) > 0.5
			local bw, bd = if r then b.w else b.d, if r then b.d else b.w
			if math.abs(gap.X) < (w + bw) / 2 + 3 and math.abs(gap.Z) < (d + bd) / 2 + 16 then
				if b.address then
					for k, a in plan.addresses do
						if a.id == b.address then
							table.remove(plan.addresses, k)
							break
						end
					end
				end
				table.remove(plan.buildings, i)
			end
		end
		table.insert(plan.buildings, { kind = if kind == "house" then "estateHouse" else "estateGarage", cf = cf, w = w, d = d, h = 0, seed = #plan.buildings, district = CityLayout.districtAt(cf.X, cf.Z).id, estate = id })
		plan.estates[id] = { id = id, kind = kind, name = name, door = cf * CFrame.new(0, 0, -d / 2 - 5), park = cf * CFrame.new(w / 2 - 6, 0, -d / 2 - 9) }
	end
	for _, g in Estate.GARAGES do
		estate(g.id, "garage", g.name, 46, 30)
	end
	for _, h in Estate.HOUSES do
		estate(h.id, "house", h.name, h.w * 0.9, h.d * 0.8)
	end
	-- Numeración definitiva de las direcciones
	local renumber: { [number]: number } = {}
	for i, a in plan.addresses do
		renumber[a.id] = i
		a.id = i
	end
	for _, b in plan.buildings do
		if b.address then
			b.address = renumber[b.address]
		end
	end

	------------------------------------------------------------------ RAMPAS Y FIRME
	for _, e in net.edges do
		local usable = e.length - e.trimA - e.trimB
		if e.straight and (e.class == "avenue" or e.class == "highway") and usable > 150 and rng:chance(0.42) then
			-- En la mediana: nunca ocupan un carril
			local s = e.trimA + usable * rng:range(0.3, 0.7)
			local p, dir = RoadNetwork.sample(e, s)
			if rng:chance(0.5) then
				dir = -dir
			end
			local big = rng:chance(0.35)
			table.insert(plan.ramps, {
				kind = if big then "big" else "small",
				cf = CFrame.lookAt(p, p + dir),
				w = if e.class == "highway" then 5.4 else 7,
				l = if big then 34 else 22,
				h = if big then 9 else 5,
			})
		end
		if e.class == "street" and e.width > 30 and usable > 120 then
			if e.district == "residential" and rng:chance(0.45) then
				local p, dir = RoadNetwork.sample(e, e.length * rng:range(0.42, 0.58))
				table.insert(plan.bumps, { cf = CFrame.lookAt(p, p + dir), seed = 1 })
			end
			for _ = 1, 2 do
				if rng:chance(0.3) then
					local p, dir = RoadNetwork.sample(e, e.length * rng:range(0.25, 0.75))
					local lane = p + RoadNetwork.right(dir) * rng:range(-7, 7)
					table.insert(plan.potholes, { cf = CFrame.lookAt(lane, lane + dir), seed = rng:int(1, 1e6) })
				end
				if rng:chance(0.5) then
					local p, dir = RoadNetwork.sample(e, e.length * rng:range(0.2, 0.8))
					local lane = p + RoadNetwork.right(dir) * rng:range(-9, 9)
					table.insert(plan.puddles, { cf = CFrame.lookAt(lane, lane + dir), seed = rng:int(1, 1e6) })
				end
			end
			-- Coches aparcados en ambos lados, dejando libres las esquinas y las puertas
			local s = e.trimA + 34
			while s < e.length - e.trimB - 34 do
				for _, side in { 1, -1 } do
					if rng:chance(0.24) then
						local p, dir = RoadNetwork.sample(e, s)
						local spot = p + RoadNetwork.right(dir) * side * 14
						local free = true
						for _, a in plan.addresses do
							free = free and (a.curb - spot).Magnitude > 26
						end
						for _, v in plan.estates do
							free = free and (v.door.Position - spot).Magnitude > 44
						end
						if free then
							table.insert(plan.parked, { cf = CFrame.lookAt(spot, spot + dir * side), seed = rng:int(1, 1e8) })
						end
					end
				end
				s += 26
			end
		end
	end
	-- Saltos del río: despegue con turbo en una orilla y recepción en la otra. La orilla este es
	-- estrecha (22 studs hasta la avenida), así que allí las rampas son más cortas.
	local river = CityLayout.RIVER
	local bank = { [1] = { x = river.x0 - 20, l = 38 }, [-1] = { x = river.x1 + 11, l = 20 } }
	for i, z in { 330, 590, 900, 1290 } do
		local sign = if i % 2 == 0 then -1 else 1
		local dir = if sign == 1 then E else W
		local from, to = bank[sign], bank[-sign]
		table.insert(plan.ramps, { kind = "boost", cf = place(from.x, z, dir), w = 16, l = from.l, h = from.l * 0.32, boost = 150 })
		table.insert(plan.ramps, { kind = "landing", cf = place(to.x, z, -dir), w = 26, l = to.l, h = 5 })
	end
	return plan
end

local cached: Plan? = nil
function CityPlan.get(): Plan
	if not cached then
		cached = CityPlan.build()
	end
	return cached :: Plan
end

return CityPlan
