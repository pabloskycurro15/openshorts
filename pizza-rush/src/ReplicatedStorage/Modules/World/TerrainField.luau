--!strict
--!native
-- Relieve como función pura: altura del terreno en cualquier (x, z).
-- El servidor lo vuelca a Terrain; las pruebas comprueban que ninguna carretera queda enterrada.
local CityLayout = require(script.Parent.CityLayout)
local RoadNetwork = require(script.Parent.RoadNetwork)

local TerrainField = {}

export type Pad = { x: number, z: number, y: number, r: number }

local smooth = CityLayout.smoothstep

-- {x, z, altura, radio}
local PEAKS = {
	{ -930, -790, 118, 230 },
	{ -690, -970, 215, 165 },
	{ -950, -1120, 185, 190 },
	{ -1230, -900, 170, 150 },
	{ -1180, -330, 120, 170 },
	{ -640, -480, 96, 110 },
	{ -930, -500, 80, 170 },
	{ -760, -120, 34, 90 },
}
local GORGE = { x = -1085, z = -690, depth = 95, r = 95 }

local function noise(x: number, z: number): number
	return math.sin(x * 0.021 + math.cos(z * 0.017) * 1.7) * 0.5
		+ math.sin(z * 0.034 + x * 0.012) * 0.3
		+ math.sin((x + z) * 0.063) * 0.12
		+ math.cos((x - z) * 0.09) * 0.08
end

function TerrainField.natural(x: number, z: number): number
	local h = -1.5
	-- Sierra
	local inset = math.min(x + 1400, -480 - x, z + 1400, -z)
	if inset > 0 then
		local mask = smooth((inset - 44) / 130)
		if mask > 0 then
			local sum = 0
			for _, p in PEAKS do
				local dx, dz = (x - p[1]) / p[4], (z - p[2]) / p[4]
				sum += p[3] * math.exp(-(dx * dx + dz * dz))
			end
			local gx, gz = (x - GORGE.x) / GORGE.r, (z - GORGE.z) / GORGE.r
			sum -= GORGE.depth * math.exp(-(gx * gx + gz * gz))
			h += mask * math.max(2, sum + noise(x, z) * (6 + sum * 0.1))
		end
	end
	-- Sierras exteriores al oeste y al norte: cierran el mapa
	local out = math.max(CityLayout.W2 - x, CityLayout.N2 - z)
	if out > 46 then
		h += smooth((out - 46) / 260) * (120 + noise(x * 0.7, z * 0.7) * 60)
	end
	-- Lago del bosque
	local lake = CityLayout.LAKE
	local r = math.sqrt(((x - lake.x) / lake.rx) ^ 2 + ((z - lake.z) / lake.rz) ^ 2)
	if r < 1.12 then
		h -= smooth((1.12 - r) / 0.4) * 16
	end
	-- Caída hacia el mar al este y al sur
	local shore = math.min(CityLayout.shoreX(z) - x, 1560 - z)
	local quay = x > 1500 and z > -1380 and z < 20
	if quay then -- el muelle es un corte vertical, sin playa
		return if x < CityLayout.QUAY then h else -30
	end
	if shore < 90 then
		h = math.min(h, h - (1 - smooth(shore / 90)) * 9)
	end
	if shore < 0 then
		h = math.max(-46, h + shore * 0.13)
	end
	return h
end

-- Muestras de carretera abierta (sin túneles ni puentes) en rejilla, para consultas rápidas.
type Sampled = { [number]: { { pos: Vector3, bridge: boolean } } }
local CELL = 40
local function buildSamples(net: RoadNetwork.Network): (Sampled, { Vector3 })
	local grid: Sampled = {}
	local tunnels: { Vector3 } = {}
	for _, e in net.edges do
		if e.class == "mountain" then
			for s = 0, e.length, 5 do
				local p = RoadNetwork.sample(e, s)
				if e.tunnel and s > e.tunnel[1] and s < e.tunnel[2] then
					table.insert(tunnels, p)
				else
					-- Un puente no levanta el terreno hasta su cota, pero tampoco puede quedar enterrado
					local onBridge = e.bridge and s > e.bridge[1] + 14 and s < e.bridge[2] - 14
					local key = math.floor(p.X / CELL) * 10000 + math.floor(p.Z / CELL)
					grid[key] = grid[key] or {}
					table.insert(grid[key], { pos = p, bridge = onBridge == true })
				end
			end
		end
	end
	return grid, tunnels
end

export type Field = {
	height: (number, number) -> number,
	inTunnel: (number, number, number) -> boolean,
}

TerrainField.TUNNEL_HALF = 21
TerrainField.TUNNEL_HEIGHT = 24

function TerrainField.new(net: RoadNetwork.Network, pads: { Pad }): Field
	local grid, tunnels = buildSamples(net)
	local field = {} :: any

	function field.height(x: number, z: number): number
		local h = TerrainField.natural(x, z)
		if x < -1430 or x > -450 or z < -1430 or z > 20 then
			return h
		end
		-- Cota de carretera cercana ponderada: evita escalones entre curvas de horquilla
		local cx, cz = math.floor(x / CELL), math.floor(z / CELL)
		local best, bestY = math.huge, 0
		local ceiling = math.huge
		for dx = -2, 2 do
			for dz = -2, 2 do
				local cell = grid[(cx + dx) * 10000 + cz + dz]
				if cell then
					for _, sample in cell do
						local p = sample.pos
						local d = math.sqrt((p.X - x) ^ 2 + (p.Z - z) ^ 2)
						if d < best and not sample.bridge then
							best, bestY = d, p.Y
						end
						if d < 26 then
							ceiling = math.min(ceiling, p.Y - 1.2)
						end
					end
				end
			end
		end
		if best < 78 then
			local t = smooth((best - 25) / 53)
			h = (bestY - 2.2) * (1 - t) + h * t
		end
		h = math.min(h, ceiling)
		for _, pad in pads do
			local d = math.sqrt((pad.x - x) ^ 2 + (pad.z - z) ^ 2)
			if d < pad.r + 40 and best > 22 then
				local t = smooth((d - pad.r) / 40)
				h = (pad.y - 0.4) * (1 - t) + h * t
			end
		end
		return h
	end

	function field.inTunnel(x: number, y: number, z: number): boolean
		if z > -1040 or z < -1160 or x > -560 or x < -1320 then
			return false
		end
		for _, p in tunnels do
			if (p.X - x) ^ 2 + (p.Z - z) ^ 2 < TerrainField.TUNNEL_HALF ^ 2 then
				if y > p.Y - 3 and y < p.Y + TerrainField.TUNNEL_HEIGHT then
					return true
				end
			end
		end
		return false
	end
	return field
end

return TerrainField
