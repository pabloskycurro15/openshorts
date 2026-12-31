--!strict
--!native
-- Vuelca el relieve a Terrain. Se ejecuta al arrancar el servidor (Terrain no se puede hornear
-- fuera de Studio). Escribe por bloques y cede entre ellos para no bloquear el arranque.
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local Modules = ReplicatedStorage:WaitForChild("Modules")
local CityLayout = require(Modules.World.CityLayout)
local CityPlan = require(Modules.World.CityPlan)
local RoadNetwork = require(Modules.World.RoadNetwork)
local TerrainField = require(Modules.World.TerrainField)

local TerrainBuilder = {}
local M = Enum.Material
local RES = 4
local FLOOR = -48

local function surface(x: number, z: number, h: number, slope: number, shore: number): Enum.Material
	if shore < 74 or h < -4.5 then
		return M.Sand
	elseif slope > 1.1 then
		return M.Rock
	elseif h > 165 then
		return M.Snow
	elseif slope > 0.75 or h > 130 then
		return M.Slate
	elseif (math.sin(x * 0.05) + math.cos(z * 0.043)) > 1.35 then
		return M.LeafyGrass
	end
	return M.Grass
end

-- Región alineada a la rejilla: columnas de altura -> vóxeles
-- Bajo cualquier calzada el terreno es asfalto y queda hundido: aunque una losa tarde en cargar,
-- nunca asoma hierba en la carretera
local function region(terrain: Terrain, field: TerrainField.Field, x0: number, x1: number, z0: number, z1: number, tunnels: boolean)
	local size = 128
	local net = RoadNetwork.get()
	local lake = CityLayout.LAKE
	for bx = x0, x1 - RES, size do
		for bz = z0, z1 - RES, size do
			local nx = math.min(size, x1 - bx) // RES
			local nz = math.min(size, z1 - bz) // RES
			local heights: { { number } } = {}
			local top = FLOOR
			for i = 0, nx + 1 do
				heights[i] = {}
				for j = 0, nz + 1 do
					local x, z = bx + (i - 0.5) * RES, bz + (j - 0.5) * RES
					local h = field.height(x, z)
					if h < 0 and h > -3 and RoadNetwork.clearance(net, x, z, 0) < 2 then
						h = -3.4
					end
					heights[i][j] = h
					top = math.max(top, h)
				end
			end
			local maxY = math.ceil((top + RES * 2) / RES) * RES
			local ny = (maxY - FLOOR) // RES
			local materials: { { { Enum.Material } } } = {}
			local occupancy: { { { number } } } = {}
			for i = 1, nx do
				local mx: { { Enum.Material } } = {}
				local ox: { { number } } = {}
				for y = 1, ny do
					mx[y] = table.create(nz, M.Air)
					ox[y] = table.create(nz, 0)
				end
				for j = 1, nz do
					local h = heights[i][j]
					local x, z = bx + (i - 0.5) * RES, bz + (j - 0.5) * RES
					local slope = math.max(math.abs(heights[i + 1][j] - heights[i - 1][j]), math.abs(heights[i][j + 1] - heights[i][j - 1])) / (RES * 2)
					local shore = math.min(CityLayout.shoreX(z) - x, 1560 - z)
					local mat = surface(x, z, h, slope, shore)
					if mat ~= M.Sand and RoadNetwork.clearance(net, x, z, h) < 2 then
						mat = M.Asphalt
					end
					local inLake = ((x - lake.x) / lake.rx) ^ 2 + ((z - lake.z) / lake.rz) ^ 2 < 1.3
					for y = 1, ny do
						local cy = FLOOR + (y - 0.5) * RES
						local occ = math.clamp((h - cy) / RES + 0.5, 0, 1)
						if occ > 0 and tunnels and field.inTunnel(x, cy, z) then
							occ = 0
						end
						if occ > 0 then
							mx[y][j] = if h - cy > 14 and mat ~= M.Sand then M.Rock else mat
							ox[y][j] = occ
						elseif (cy < -6 and shore < 40) or (inLake and cy < lake.waterY) then
							mx[y][j] = M.Water
							ox[y][j] = 1
						end
					end
				end
				materials[i], occupancy[i] = mx, ox
			end
			terrain:WriteVoxels(
				Region3.new(Vector3.new(bx, FLOOR, bz), Vector3.new(bx + nx * RES, maxY, bz + nz * RES)),
				RES,
				materials,
				occupancy
			)
			task.wait()
		end
	end
end

local function fill(terrain: Terrain, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, material: Enum.Material)
	-- Por losas alineadas a la rejilla: un único bloque de varios kilómetros puede pasar del límite
	local TILE = 512
	for tx = math.floor(x0 / TILE), math.ceil(x1 / TILE) - 1 do
		for tz = math.floor(z0 / TILE), math.ceil(z1 / TILE) - 1 do
			local a0, a1 = math.max(x0, tx * TILE), math.min(x1, (tx + 1) * TILE)
			local b0, b1 = math.max(z0, tz * TILE), math.min(z1, (tz + 1) * TILE)
			terrain:FillBlock(CFrame.new((a0 + a1) / 2, (y0 + y1) / 2, (b0 + b1) / 2), Vector3.new(a1 - a0, y1 - y0, b1 - b0), material)
		end
	end
end

function TerrainBuilder.build()
	local terrain = workspace.Terrain
	terrain:Clear()
	-- Sin briznas de hierba: atravesarían las losas de la carretera. El lugar ya se guarda así;
	-- a un script del juego Roblox le niega la propiedad, de ahí el pcall
	pcall(function()
		terrain.Decoration = false
	end)
	terrain.WaterColor = Color3.fromRGB(28, 122, 150)
	terrain.WaterReflectance = 0.7
	terrain.WaterTransparency = 0.6
	terrain.WaterWaveSize = 0.22
	terrain.WaterWaveSpeed = 9
	terrain:SetMaterialColor(M.Grass, Color3.fromRGB(88, 114, 60))
	terrain:SetMaterialColor(M.Sand, Color3.fromRGB(216, 196, 154))
	terrain:SetMaterialColor(M.Asphalt, Color3.fromRGB(50, 51, 54))
	terrain:SetMaterialColor(M.Rock, Color3.fromRGB(112, 108, 102))

	local field = TerrainField.new(RoadNetwork.get(), CityPlan.get().pads)
	local river = CityLayout.RIVER
	-- Base llana (los distritos planos no necesitan vóxeles detallados): queda por debajo de las losas
	local BASE, TOP = -24, -3
	fill(terrain, -480, 1860, BASE, TOP, -1380, 20, M.Ground) -- centro, industrial y puerto
	fill(terrain, -1444, 1440, BASE, TOP, -2740, -1444, M.Grass) -- universidad, casco antiguo y aeropuerto
	fill(terrain, -480, 1440, BASE, TOP, -1444, -1380, M.Grass)
	fill(terrain, -2740, -1444, BASE, TOP, -1444, 1440, M.Grass) -- campo y colinas
	fill(terrain, -1444, river.x0, BASE, TOP, 0, 1440, M.Grass)
	fill(terrain, river.x1, 1100, BASE, TOP, 0, 1440, M.Ground)
	fill(terrain, river.x0, river.x1, BASE, TOP, 0, river.z0, M.Rock)
	-- Franja de asfalto bajo cada calle recta
	for _, e in RoadNetwork.get().edges do
		if e.straight then
			local a, b = e.points[1], e.points[2]
			local half = e.width / 2 + 2
			local onRiver = a.Z == b.Z and a.Z > river.z0 and math.min(a.X, b.X) < river.x1 and math.max(a.X, b.X) > river.x0
			if not onRiver then
				local alongX = a.Z == b.Z
				fill(terrain, math.min(a.X, b.X) - (if alongX then 0 else half), math.max(a.X, b.X) + (if alongX then 0 else half), -8, TOP, math.min(a.Z, b.Z) - (if alongX then half else 0), math.max(a.Z, b.Z) + (if alongX then half else 0), M.Asphalt)
			end
		end
	end
	fill(terrain, river.x0, river.x1, -28, river.bedY, river.z0, 1500, M.Mud)
	fill(terrain, river.x0, river.x1, river.bedY, river.waterY, river.z0, 1500, M.Water)
	-- Relieve detallado
	region(terrain, field, -1444, -476, -1444, 4, true) -- sierra
	region(terrain, field, -2740, -1444, -2740, -1444, false) -- bosque y lago
	region(terrain, field, 1100, 1904, 20, 1704, false) -- playa
	region(terrain, field, -3104, -2740, -3104, 1704, false) -- cierre oeste
	region(terrain, field, -2740, 1904, -3104, -2740, false) -- cierre norte
	region(terrain, field, 1440, 1904, -2740, -1380, false) -- costa del aeropuerto
	region(terrain, field, -2740, 1100, 1440, 1704, false) -- costa sur
	-- Mar abierto
	fill(terrain, 1860, 1904, -30, -6, -1380, 20, M.Water)
	fill(terrain, 1904, 4000, -30, -6, -3300, 3300, M.Water)
	fill(terrain, -3104, 1904, -30, -6, 1704, 3300, M.Water)
	-- Desembocadura del río
	fill(terrain, river.x0, river.x1, -28, -1, 1490, 1600, M.Air)
	fill(terrain, river.x0, river.x1, -28, river.waterY + 1, 1490, 1600, M.Water)
end

return TerrainBuilder
