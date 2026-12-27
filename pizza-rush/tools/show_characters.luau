-- lune run tools/show_characters -> tools/preview/out/characters.json (personajes, poses y pilotos)
local Project = require("./lib/Project")
local SceneJson = require("./lib/SceneJson")
local Fk = require("./lib/Fk")
local serde = require("@lune/serde")
local fs = require("@lune/fs")
local r = require("@lune/roblox")
local emu = Project.emulator({ meshes = true })
SceneJson.data = emu.data
local M = emu.modules
local ws = emu.service("Workspace")
local Kit = emu.require(M.Util.Kit)
local Factory, Catalog = emu.require(M.Character.CharacterFactory), emu.require(M.Character.CharacterCatalog)
local Poses, Animator = emu.require(M.Character.Poses), emu.require(M.Character.RigAnimator)
local BC, BF = emu.require(M.Bike.BikeCatalog), emu.require(M.Bike.BikeFactory)
local V, CF = r.Vector3, emu.CFrame
Kit.new(CF.new(), ws):box(0, -1, 10, 90, 1, 60, r.Color3.fromRGB(150, 150, 156))
local function put(look, x, z, pose, humanoid)
	local m = Factory.build(look, { humanoid = humanoid })
	local fk = Fk.capture(m)
	m.PrimaryPart.CFrame = CF.new(x, 3, z)
	if pose then
		for _, d in m:GetDescendants() do
			if d:IsA("Motor6D") and pose[d.Name] then d.Transform = pose[d.Name] end
		end
	end
	Fk.solve(fk)
	m.Parent = ws
	return m, fk
end
local function outfit(over)
	local a = Catalog.starter(over.gender or "chico")
	for k, v in over do a[k] = v end
	return a
end
put(outfit({}), -14, 0, Poses.idle(1))
put(outfit({ gender = "chica" }), -10.5, 0, Poses.wave(0.2))
put(outfit({ helmet = "open", gloves = "black", shoes = "boots" }), -7, 0, Poses.carry(Poses.walk(0, 0.9, 0.3)))
put(outfit({ helmet = "racer", top = "racing", gloves = "red", backpack = "rocket", shoes = "boots" }), -3.5, 0, Poses.ring(1))
put(outfit({ gender = "chica", helmet = "pizza", top = "leather", hair = "long", backpack = "courier" }), 0, 0, Poses.cheer(0.2))
put(outfit({ hair = "curly", accessory = "moustache", top = "chef", skin = "s5" }), 3.5, 0, Poses.deliver(0.6))
put(outfit({ gender = "chica", hair = "bob", hairColor = "pink", accessory = "headphones", top = "hoodie", skin = "s4" }), 7, 0, Poses.wait(1))
put(outfit({ helmet = "neon", top = "gold", accessory = "wings", pants = "shorts" }), 10.5, 0, Poses.thumbs(1))
put(outfit({ helmet = "crown", accessory = "scarf", skin = "s6" }), 14, 0, Poses.lean(1))
for i = 1, 10 do put(Catalog.citizen(i * 977), -17 + i * 3.1, 9, Poses.idle(i)) end
for i, b in BC.BIKES do
	local bike = BF.build(b.id, BC.defaultLoadout(b.id), ws)
	bike:PivotTo(CF.new((i - 4) * 6, 0, 22) * CF.Angles(0, if i % 2 == 0 then -1.2 else -0.9, 0) * bike.PrimaryPart.CFrame)
	local a = outfit({ gender = if i % 2 == 0 then "chica" else "chico", helmet = "open" })
	local m, fk = put(a, 0, 0, nil, true)
	local seat = bike:FindFirstChild("RiderSeat", true)
	m.PrimaryPart.CFrame = seat.CFrame * CF.new(0, 1.6, 0)
	Animator.rigs[m] = nil
	local rig = { model = m, root = m.PrimaryPart, humanoid = nil, joints = {}, current = {}, armX = 0.76 * 1.04, legX = 0.27 * 1.04, offset = 0, phase = 0, speed = 0, last = V.zero }
	Animator.rigs[m] = rig
	Animator.setBike(m, bike)
	Animator.bikeInfo[bike] = { lean = 0, speed = if i > 4 then 90 else 0, steer = 0 }
	local pose = Animator.pose(rig, 1, 1 / 60)
	for _, d in m:GetDescendants() do
		if d:IsA("Motor6D") and pose[d.Name] then d.Transform = pose[d.Name] end
	end
	Fk.solve(fk)
end
local Mesh = emu.require(emu.service("StarterPlayer").StarterPlayerScripts.MeshController)
Mesh.start()
emu.run(2)
local Library = emu.require(M.Mesh.MeshLibrary)
assert(not Library.failure, Library.failure)
fs.writeDir("tools/preview/out")
fs.writeFile("tools/preview/out/characters.json", serde.encode("json", SceneJson.collect(ws)))
