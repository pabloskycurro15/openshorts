-- lune run tools/show_city vistas.json [radio] [sin] -> tools/preview/out/city_<vista>.json
-- La ciudad horneada tal y como la viste cada cliente alrededor de cada vista («sin»: sin mallas detalladas)
local fs = require("@lune/fs")
local process = require("@lune/process")
local serde = require("@lune/serde")
local Project = require("./lib/Project")
local SceneJson = require("./lib/SceneJson")

local views = serde.decode("json", fs.readFile(process.args[1]))
local reach = tonumber(process.args[2]) or 420
local emu = Project.emulator({ meshes = process.args[3] ~= "sin" })
SceneJson.data = emu.data
local clock = os.clock()
local ws = emu.service("Workspace")
emu.require(emu.service("ServerStorage").WorldBuilder.CityBuilder).build(ws)
local M = emu.modules
local plan = emu.require(M.World.CityPlan).get()
local field = emu.require(M.World.TerrainField).new(emu.require(M.World.RoadNetwork).get(), plan.pads)
local STEP, MIN, N, grid = 14, -3150, 381, {}
for z = MIN, MIN + STEP * (N - 1), STEP do
	for x = MIN, MIN + STEP * (N - 1), STEP do
		local h = field.height(x, z)
		if x > -628 and x < -532 and z > 36 then
			h = -20
		end
		table.insert(grid, math.round(h * 10) / 10)
	end
end
local terrain = { min = MIN, step = STEP, n = N, h = grid }
local Mesh = emu.require(emu.service("StarterPlayer").StarterPlayerScripts.MeshController)
local Library = emu.require(M.Mesh.MeshLibrary)
local tagged = emu.service("CollectionService"):GetTagged("MeshModel")
fs.writeDir("tools/preview/out")
for _, v in views do
	local ex, ez = v.eye[1], v.eye[3]
	local ax, az = v.at[1] - ex, v.at[3] - ez
	local len = math.max(1, math.sqrt(ax * ax + az * az))
	ax, az = ax / len, az / len
	-- Lo que queda delante (o muy cerca) de la cámara
	local function near(p, r)
		local dx, dz = p.X - ex, p.Z - ez
		local d = math.sqrt(dx * dx + dz * dz)
		return d < r and (d < 60 or (dx * ax + dz * az) / d > 0.35)
	end
	if emu.meshes ~= false and process.args[3] ~= "sin" then
		for _, m in tagged do
			if m.Parent and near(m:GetPivot().Position, v.reach or reach) then
				Mesh.dress(m)
			end
		end
		emu.run(3)
		assert(not Library.failure, Library.failure)
	end
	local far = v.far or 1600
	local scene = SceneJson.collect(ws, nil, function(p)
		return near(p.Position, far)
	end)
	scene.terrain = terrain
	local tris = 0
	for _, p in scene.parts do
		if p[1] > 3 then
			tris += #scene.meshes[p[1] - 3].p / 9
		end
	end
	fs.writeFile(`tools/preview/out/city_{v.name}.json`, serde.encode("json", scene))
	print(string.format("%s: %d piezas, %d conjuntos, %d triángulos de malla, %.1f s", v.name, #scene.parts, Library.built, tris, os.clock() - clock))
end
