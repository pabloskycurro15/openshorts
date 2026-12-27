--!strict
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
	if shore < 74 or h < -4 then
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
local function region(terrain: Terrain, field: TerrainField.Field, x0: number, x1: number, z0: number, z1: number, tunnels: boolean)
	local size = 128
	for bx = x0, x1 - RES, size do
		for bz = z0, z1 - RES, size do
			local nx = math.min(size, x1 - bx) // RES
			local nz = math.min(size, z1 - bz) // RES
			local heights: { { number } } = {}
			local top = FLOOR
			for i = 0, nx + 1 do
				heights[i] = {}
				for j = 0, nz + 1 do
					local h = field.height(bx + (i - 0.5) * RES, bz + (j - 0.5) * RES)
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
					local shore = math.min(if z > -120 then CityLayout.shoreX(z) - x else 1560 - x, 1560 - z)
					local mat = surface(x, z, h, slope, shore)
					for y = 1, ny do
						local cy = FLOOR + (y - 0.5) * RES
						local occ = math.clamp((h - cy) / RES + 0.5, 0, 1)
						if occ > 0 and tunnels and field.inTunnel(x, cy, z) then
							occ = 0
						end
						if occ > 0 then
							mx[y][j] = if h - cy > 14 and mat ~= M.Sand then M.Rock else mat
							ox[y][j] = occ
						elseif cy < -6 and shore < 40 then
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
	-- La hierba decorativa solo la puede activar Studio (Propiedades de Terrain); a un script del
	-- juego Roblox se lo niega, y sin este pcall se quedaría la ciudad sin suelo
	pcall(function()
		terrain.Decoration = true
	end)
	terrain.WaterColor = Color3.fromRGB(28, 122, 150)
	terrain.WaterReflectance = 0.7
	terrain.WaterTransparency = 0.6
	terrain.WaterWaveSize = 0.22
	terrain.WaterWaveSpeed = 9
	terrain:SetMaterialColor(M.Grass, Color3.fromRGB(88, 114, 60))
	terrain:SetMaterialColor(M.Sand, Color3.fromRGB(216, 196, 154))
	terrain:SetMaterialColor(M.Rock, Color3.fromRGB(112, 108, 102))

	local field = TerrainField.new(RoadNetwork.get(), CityPlan.get().pads)
	local river = CityLayout.RIVER
	-- Base llana de la ciudad (los distritos planos no necesitan vóxeles detallados)
	fill(terrain, -480, 1440, -24, -1.6, -1444, 0, M.Ground)
	fill(terrain, -1444, river.x0, -24, -1.6, 0, 1440, M.Grass)
	fill(terrain, river.x1, 1100, -24, -1.6, 0, 1440, M.Ground)
	fill(terrain, river.x0, river.x1, -24, -1.6, 0, river.z0, M.Rock)
	fill(terrain, river.x0, river.x1, -28, river.bedY, river.z0, 1500, M.Mud)
	fill(terrain, river.x0, river.x1, river.bedY, river.waterY, river.z0, 1500, M.Water)
	-- Relieve detallado
	region(terrain, field, -1444, -476, -1444, 4, true) -- sierra
	region(terrain, field, 1100, 1804, -120, 1704, false) -- playa
	region(terrain, field, -1904, -1444, -1904, 1704, false) -- cierre oeste
	region(terrain, field, -1444, 1804, -1904, -1444, false) -- cierre norte
	region(terrain, field, 1440, 1804, -1444, -120, false) -- cierre este
	region(terrain, field, -1444, 1100, 1440, 1704, false) -- costa sur
	-- Mar abierto
	fill(terrain, 1804, 3400, -30, -6, -2400, 3300, M.Water)
	fill(terrain, -1904, 1804, -30, -6, 1704, 3300, M.Water)
	-- Desembocadura del río
	fill(terrain, river.x0, river.x1, -28, -1, 1490, 1600, M.Air)
	fill(terrain, river.x0, river.x1, -28, river.waterY + 1, 1490, 1600, M.Water)
end

return TerrainBuilder
