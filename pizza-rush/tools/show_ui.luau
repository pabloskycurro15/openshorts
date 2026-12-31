-- lune run tools/show_ui [pc|movil|tablet] [pantallas...]: recorre el juego pulsando botones y guarda cada pantalla
-- (interfaz + escena 3D que ve la cámara). Después: node tools/preview/ui.mjs pc
local fs = require("@lune/fs")
local process = require("@lune/process")
local serde = require("@lune/serde")
local roblox = require("@lune/roblox")
local Harness = require("./lib/Harness")
local GuiHtml = require("./lib/GuiHtml")
local SceneJson = require("./lib/SceneJson")
local Fk = require("./lib/Fk")
local V = roblox.Vector3
local SIZE = { pc = { 1280, 720 }, movil = { 844, 390 }, tablet = { 1024, 768 } }
local device = process.args[1] or "pc"
local emu = Harness.boot({ touch = device ~= "pc", size = roblox.Vector2.new(SIZE[device][1], SIZE[device][2]) })
local ana = emu.join("Ana", 11)
emu.run(0.8)
local ws = emu.service("Workspace")
fs.writeDir("tools/preview/out")
local names = {}

local function snap(name)
	local out = `tools/preview/out/ui_{device}_{name}`
	fs.writeFile(out .. ".html", GuiHtml.page(ana))
	local cam = ws.CurrentCamera
	-- A pie manda la cámara de Roblox, que el emulador no tiene: se imita detrás del personaje
	if cam.CameraType.Name == "Custom" and ana.player.Character then
		local r = ana.player.Character.HumanoidRootPart.CFrame
		cam.CFrame = emu.CFrame.lookAt(r * V.new(2.5, 3.4, 9), r * V.new(0.6, 1.2, -4))
	end
	-- Coloca las piezas soldadas y articuladas, que el emulador no mueve
	local moving = {}
	for _, f in { "ClientScenes", "ClientHome", "ClientTraffic", "PlayerBikes", "Characters", "Npcs" } do
		local folder = ws:FindFirstChild(f)
		for _, m in if folder then folder:GetDescendants() else {} do
			if m:IsA("Model") and m.PrimaryPart and (m.PrimaryPart.Position - cam.CFrame.Position).Magnitude < 420 then
				local fk = Fk.capture(m, emu.data)
				Fk.solve(fk)
			end
		end
	end
	local eye = cam.CFrame.Position
	local scene = { parts = {}, signs = {} }
	SceneJson.collect(ws, scene, function(p) return (p.Position - eye).Magnitude - p.Size.Magnitude / 2 < 420 end)
	local look = eye + cam.CFrame.LookVector * 30
	scene.view = { eye = { eye.X, eye.Y, eye.Z }, at = { look.X, look.Y, look.Z }, fov = cam.FieldOfView, night = ana.require("BikeVisuals").night, size = SIZE[device], indoor = ana.require("SceneController").indoor() }
	fs.writeFile(out .. ".json", serde.encode("json", scene))
	table.insert(names, name)
	print("captura", name)
end
local want = {}
for i = 2, #process.args do want[process.args[i]] = true end
-- Noche de tormenta para ver luces y asfalto mojado
if want.noche then
	want.conduciendo = true
end
local function shot(name) if next(want) == nil or want[name] then snap(name) end end
local function click(t) assert(ana.click(t)) end

shot("creador")
click("¡A REPARTIR!")
emu.run(4)
shot("menu")
local Data = emu.srv("DataManager")
local p = Data.get(ana.player)
p.coins = 86400
Data.touch(ana.player)
emu.run(0.5)
click("PROGRESO") shot("progreso") click("✕")
click("AJUSTES") shot("ajustes") click("LISTO")
if next(want) == nil or want.garaje_garajes or want.garaje_motos or want.garaje_piezas then
	click("GARAJE") emu.run(1) shot("garaje_motos")
	click("GARAJES") emu.run(2) shot("garaje_garajes")
	click("PIEZAS") click("Llantas") emu.run(2) shot("garaje_piezas")
	click("SALIR")
end
if next(want) == nil or want.tienda_casas or want.tienda_chefs or want.tienda_ropa then
	click("TIENDA") emu.run(1)
	assert(ana.click("Adosado Jazmín") or true)
	emu.run(1) shot("tienda_casas")
	click("CHEFS") emu.run(1) shot("tienda_chefs")
	click("ROPA") emu.run(1) shot("tienda_ropa")
	click("SALIR")
end
if next(want) == nil or want.casa or want.casa_cat or want.casa_tipos or want.casa_muebles or want.casa_acabados or want.casa_plantas or want.casa_mano then
	click("MI CASA") emu.run(1.5) shot("casa")
	click("DECORAR") emu.run(1) shot("casa_cat")
	local UI = ana.ui("HomeUI")
	local HC = ana.require("HomeController")
	emu.context = ana.context
	UI.cat = "dormitorio" HC.changed:fire() shot("casa_tipos")
	UI.kind = "*" HC.changed:fire() shot("casa_muebles")
	HC.pick("cama_doble") emu.run(0.3) shot("casa_mano")
	HC.cancel()
	HC.select(3) UI.tab = "acabados" HC.changed:fire() shot("casa_acabados")
	UI.tab = "plantas" HC.changed:fire() shot("casa_plantas")
	UI.tab = "muebles"
	HC.setEditing(false)
	click("SALIR") emu.run(1)
end
if want.resultados or want.votacion then emu.mod("Game", "Modes").byId.clasico.seconds = 40 end
click("EMPEZAR") emu.run(1.5) shot("cuenta")
local State = emu.mod("Game", "State")
emu.waitFor(function() return State.get("Phase") == "playing" end, 40, 1 / 20)
local pickup = emu.service("CollectionService"):GetTagged("PickupPoint")[1].Position
ana.player.Character.HumanoidRootPart.CFrame = emu.CFrame.new(pickup)
emu.srv("SecurityManager").allowTeleport(ana.player, emu.CFrame.new(pickup))
emu.run(10) shot("mostrador")
click("RECOGER PIZZA")
local bot = require("./lib/Bot").new(emu, ana)
bot.mount()
local order = emu.srv("DeliveryManager").order(ana.player)
if next(want) == nil or want.conduciendo then
	if want.noche then emu.srv("WeatherManager").setHour(22) emu.srv("WeatherManager").setWeather("rain") end
	bot.drive(order.address.curb, 20, 9, function(e) return e.id == order.address.edge end)
	snap(if want.noche then "noche" else "conduciendo")
end
if next(want) == nil or want.puerta or want.recompensa then
	bot.stop()
	local model = emu.srv("CustomerManager").address(order.address.id)
	local at = emu.CFrame.lookAt(model.PlayerSpot.Position + V.new(0, 3, 0), model.Door.PrimaryPart.Position * V.new(1, 0, 1) + V.new(0, model.PlayerSpot.Position.Y + 3, 0))
	emu.srv("SecurityManager").allowTeleport(ana.player, at)
	ana.player.Character.HumanoidRootPart.CFrame = at
	emu.run(30, 1 / 20) -- el servidor exige un trayecto creíble
	click("TOCAR TIMBRE")
	emu.waitFor(function() return order.stage == "door" end, 6)
	emu.run(1.2) shot("puerta")
	click("ENTREGAR PIZZA") emu.run(0.5) shot("recompensa")
end
local function key(name)
	emu.context = ana.context
	ana.require("InputController").action:fire(name)
	emu.run(0.4)
end
if next(want) == nil or want.pedidos then
	key("orders") shot("pedidos") key("orders")
end
if next(want) == nil or want.aire then
	local ride = ana.require("BikeController").ride
	print("moto", ride ~= nil)
	if ride then
		local c = ride.chassis
		c.CFrame = c.CFrame + V.new(0, 22, 0)
		emu.run(0.35) shot("aire") emu.run(2)
	end
end
if next(want) == nil or want.turno then
	emu.context = emu.server
	emu.mod("Game", "Net").event("ShiftDone"):FireClient(ana.player, { position = 1, rank = 1, bonus = 1000, seconds = 684, out = false, pizzas = 10 })
	emu.run(3) shot("turno")
	assert(ana.click("DAR VUELTAS"))
end
if next(want) == nil or want.mapa or want.pausa then
	emu.context = ana.context
	key("map") shot("mapa") key("map")
	key("pause") shot("pausa") key("pause")
end
if next(want) == nil or want.resultados or want.votacion then
	emu.waitFor(function() return State.get("Phase") == "results" end, 1000, 1 / 5)
	emu.run(1) shot("resultados")
	emu.waitFor(function() return State.get("Phase") == "voting" end, 40, 1 / 20)
	emu.run(0.5) shot("votacion")
end
fs.writeFile(`tools/preview/out/ui_{device}.json`, serde.encode("json", names))
