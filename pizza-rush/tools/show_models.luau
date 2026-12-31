-- lune run tools/show_models coches|motos|personajes|naturaleza|calle -> tools/preview/out/models.json, con las mallas detalladas
local fs = require("@lune/fs")
local process = require("@lune/process")
local serde = require("@lune/serde")
local r = require("@lune/roblox")
local Project = require("./lib/Project")
local SceneJson = require("./lib/SceneJson")
local what = process.args[1] or "coches"
local emu = Project.emulator({ meshes = true })
SceneJson.data = emu.data
local M = emu.modules
local ws = emu.service("Workspace")
local Kit = emu.require(M.Util.Kit)
local V, CF = r.Vector3, emu.CFrame
local floor = Kit.new(CF.new(), ws)
if what ~= "casa" then floor:box(0, -1, 0, 400, 1, 400, r.Color3.fromRGB(104, 104, 106), r.Enum.Material.Asphalt) end
local clock = os.clock()
local SHOW = {}
function SHOW.coches()
	local Cars = emu.require(M.World.CarFactory)
	for i in Cars.TYPES do
		local seeds = { 3, 11, 5, 8, 21, 14, 9, 30, 2 }
		Cars.build(i, seeds[i], ws, CF.new(((i - 1) % 5 - 2) * 14, 0, if i > 5 then 30 else 0) * CF.Angles(0, 0, 0), true)
	end
end
-- Doce motos de serie; `equipo` enseña las piezas que cambian la silueta
function SHOW.equipo()
	local Factory, Catalog = emu.require(M.Bike.BikeFactory), emu.require(M.Bike.BikeCatalog)
	for i, set in {
		{ box = "oven", boxlight = "siren", guards = "bars_red" }, { box = "fridge", rack = "sissy", windshield = "iris" }, { box = "chest", rack = "high", flag = "pirate" }, { box = "tower", boxlight = "taxi", wing = "double" },
		{ box = "crate", wing = "lip", rims = "star" }, { box = "neon", boxlight = "strip_pink", wheelglow = "pink" }, { boxcolor = "violet", boxlight = "strip_green", guards = "panniers_black" }, { box = "aero", wing = "fins", windshield = "amber", tires = "monster" },
	} do
		local b = Catalog.BIKES[(i - 1) % 4 + 1]
		local loadout = Catalog.defaultLoadout(b.id)
		for k, v in set do loadout[k] = v end
		Factory.build(b.id, loadout, ws):PivotTo(CF.new(((i - 1) % 4) * 8, 1.35, (i - 1) // 4 * 14))
	end
end
function SHOW.motos()
	local Factory, Catalog = emu.require(M.Bike.BikeFactory), emu.require(M.Bike.BikeCatalog)
	local extra = {
		{}, { vinyl = "racing", rims = "sport", brakes = "disc", exhaust = "titanium", sticker = "rush" }, { vinyl = "checker", rims = "neon", box = "thermal", sticker = "number7" },
		{ vinyl = "tricolor", rims = "spokes", tires = "allroad", handlebar = "wide", box = "retro" }, { vinyl = "flames", exhaust = "steel", seat = "brown", box = "thermal" },
		{ led = "blue", rims = "gold" }, { box = "slice", rims = "gold", exhaust = "flame", handlebar = "high" },
	}
	for i, b in Catalog.BIKES do
		local loadout = Catalog.defaultLoadout(b.id)
		for k, v in if b.kit then {} else extra[i] or {} do loadout[k] = v end
		local m = Factory.build(b.id, loadout, ws)
		m:PivotTo(CF.new(((i - 1) % 4) * 8, 1.35, (i - 1) // 4 * 14) * CF.Angles(0, 0, 0))
	end
end
local function props()
	return emu.require(emu.service("ServerStorage").WorldBuilder.Props), emu.require(M.Util.Rng).new(12)
end
function SHOW.naturaleza()
	local Props, rng = props()
	for i, kind in { "round", "round", "round", "blossom", "pine", "cypress", "palm", "round", "blossom", "pine" } do
		Props.tree(floor:at(CF.new((i - 4.5) * 13, 0, if i % 2 == 0 then 6 else 0)), rng, kind)
	end
	for i = 0, 5 do Props.bush(floor, -20 + i * 5, 0.8, -9, 1.5, r.Color3.fromRGB(88, 130, 60)) end
end
function SHOW.calle()
	local Props, rng = props()
	Props.streetLight(floor:at(CF.new(-14, 0, 6)), 17, 6)
	Props.streetLight(floor:at(CF.new(-8, 0, 0)), 11, 1.4)
	Props.trafficLight(floor:at(CF.new(18, 0, 4) * CF.Angles(0, math.pi, 0)), 1, 1, 12)
	Props.bench(floor:at(CF.new(-3, 0, -2)))
	Props.bin(floor:at(CF.new(2, 0, -2)))
	Props.hydrant(floor:at(CF.new(5, 0, -3)))
	Props.mailbox(floor:at(CF.new(-12, 0, -3)), r.Color3.fromRGB(226, 176, 40))
	Props.cafeTable(floor:at(CF.new(11, 0, -2)), rng, true)
	Props.cone(floor:at(CF.new(7, 0, -5)))
	Props.barrier(floor:at(CF.new(-18, 0, -4)), 10)
	Props.container(floor:at(CF.new(-24, 0, 14)), 0, r.Color3.fromRGB(42, 98, 150), 40)
end
-- Una casa amueblada: lune run tools/show_models casa [id] [plantas]
function SHOW.casa()
	local Builder, Rules, Estate = emu.require(M.Home.HomeBuilder), emu.require(M.Home.HomeRules), emu.require(M.Game.Estate)
	local id, floors = process.args[2] or "estudio", tonumber(process.args[3]) or 1
	local home = Rules.new(id)
	home.floors = floors
	local cut = process.args[4] == "corte"
	if id ~= "estudio" then
		home.wall.p1, home.floor.p1, home.window.p1 = "verde", "nogal", "grande"
		home.wall.p2, home.floor.p2 = "ladrillo", "moqueta"
		home.items = {}
		for i, v in {
			{ "cama_doble", -10, 10, 0, 2, 1 }, { "sofa3", 4, 8, 0, 3, 1 }, { "mesa_comedor", 0, -4, 0, 1, 1 }, { "piscina", -8, 0, 1, 1, 0 }, { "limonero", 12, 6, 0, 1, 0 },
		} do
			if emu.require(M.Home.HomeCatalog).itemById[v[1]] then
				table.insert(home.items, { n = i, i = v[1], x = v[2], z = v[3], r = v[4], c = v[5], p = v[6] })
			end
		end
	end
	local shell = Builder.shell(CF.new(), Estate.houseById[id], home, ws)
	if cut then
		for _, m in shell:GetChildren() do
			local l, side = m:GetAttribute("Level"), m:GetAttribute("Side")
			if l > floors or (l == floors and (side == "s" or side == "o")) then m:Destroy() end
		end
	end
	for _, v in home.items do Builder.item(CF.new(), Estate.houseById[id], v, ws) end
end
-- Un edificio de cada tipo pedido, en fila: lune run tools/show_models edificios house villa ...
function SHOW.edificios()
	local WB = emu.service("ServerStorage").WorldBuilder
	local Buildings, Rng = emu.require(WB.Buildings), emu.require(M.Util.Rng)
	local x = 0
	for i = 2, #process.args do
		local kind = process.args[i]
		local size = ({
			house = { 36, 28, 20 }, villa = { 46, 34, 20 }, chalet = { 38, 30, 18 }, shops = { 90, 74, 40 }, office = { 66, 60, 70 }, hotel = { 74, 56, 90 }, apartments = { 72, 56, 80 },
			restaurant = { 64, 38, 16 }, warehouse = { 120, 70, 30 }, factory = { 185, 136, 44 }, tanks = { 90, 110, 40 }, mall = { 341, 178, 54 }, supermarket = { 118, 92, 26 },
		})[kind] or { 68, 64, 220 }
		x += size[1] / 2 + 14
		local k = Kit.model(kind, CF.new(x, 0, 0), ws)
		Buildings[kind](k, { w = size[1], d = size[2], h = size[3], kind = kind }, Rng.new(40 + i * 7))
		x += size[1] / 2
	end
end
SHOW[what]()
local Mesh = emu.require(emu.service("StarterPlayer").StarterPlayerScripts.MeshController)
for _, m in emu.service("CollectionService"):GetTagged("MeshModel") do
	Mesh.dress(m)
end
emu.run(4)
local Library = emu.require(M.Mesh.MeshLibrary)
assert(not Library.failure, Library.failure)
local total = 0
for _, name in process.args do
	if name:find("_") then
		for slot, t in Library.get(name) do print(name, slot, #emu.data(t.part).mesh.f) end
	end
end
for _, d in ws:GetDescendants() do
	if d.ClassName == "MeshPart" then total += #emu.data(d).mesh.f end
end
print(string.format("%d conjuntos, %d triángulos en escena, %.1f s", Library.built, total, os.clock() - clock))
fs.writeDir("tools/preview/out")
fs.writeFile("tools/preview/out/models.json", serde.encode("json", SceneJson.collect(ws)))
