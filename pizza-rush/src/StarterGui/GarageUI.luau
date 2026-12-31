--!strict
-- Garaje: comprar garajes (cinco plazas cada uno), motos y piezas, configuraciones y prueba.
-- También el selector que se abre en la puerta de un garaje propio de la ciudad.
-- Lo que se señala se ve al instante en 3D; solo se guarda al comprar o equipar.
local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local Modules = ReplicatedStorage:WaitForChild("Modules")
local BikeCatalog = require(Modules.Bike.BikeCatalog)
local Economy = require(Modules.Game.Economy)
local Estate = require(Modules.Game.Estate)
local Net = require(Modules.Game.Net)
local Ui = require(Modules.UI.Ui)
local Scripts = Players.LocalPlayer:WaitForChild("PlayerScripts")
local ActionController = require(Scripts:WaitForChild("ActionController"))
local ClientState = require(Scripts:WaitForChild("ClientState"))
local SceneController = require(Scripts:WaitForChild("SceneController"))
local SoundController = require(Scripts:WaitForChild("SoundController"))
local ShopUI = require(script.Parent:WaitForChild("ShopUI"))

local GarageUI = {}
local C = Ui.COLORS

GarageUI.tab = "motos" -- garajes | motos | piezas
GarageUI.bike = "scooter_classic"
GarageUI.slot = "paint"
GarageUI.garage = Estate.DEFAULT_GARAGE
GarageUI.pick = nil :: string? -- artículo señalado
local busy = false
local refresh: () -> ()

local function profileOf(): any
	return ClientState.profile
end

-- Equipamiento que se está viendo: el guardado más la pieza señalada
function GarageUI.preview(): { [string]: string }
	local l = table.clone(Economy.loadout(profileOf(), GarageUI.bike))
	if GarageUI.tab == "piezas" and GarageUI.pick then
		l[GarageUI.slot] = GarageUI.pick
	end
	return l
end

local function show3d()
	SceneController.setGarage(GarageUI.garage)
	if GarageUI.tab == "garajes" then
		SceneController.focus("bays")
	else
		SceneController.setBike(GarageUI.bike, GarageUI.preview())
		SceneController.focus("bike")
	end
end

-- Llama al servidor; el perfil nuevo llega solo por el evento Profile
function GarageUI.request(remote: string, action: string, a: string, b: string, c: string?): boolean
	if busy then
		return false
	end
	busy = true
	local ok, reason
	if remote == "Garage" then
		ok, reason = Net.func(remote):InvokeServer(action, a, b, c or "")
	else
		ok, reason = Net.func(remote):InvokeServer(action, a, b)
	end
	busy = false
	if ok then
		SoundController.play(if string.sub(action, 1, 3) == "buy" then "buy" else "wrench")
	else
		ClientState.toast:fire(reason or "No se pudo completar", "warn")
	end
	return ok == true
end

function GarageUI.main()
	local p = profileOf()
	local tab = GarageUI.tab
	if tab == "garajes" then
		if GarageUI.request("Shop", "buy", "garage", GarageUI.garage) then
			ClientState.toast:fire(`🔑 {Estate.garageById[GarageUI.garage].name}: tienes {Estate.CAPACITY} plazas más`, "goal")
		end
	elseif tab == "motos" then
		if Economy.owns(p, "bike", "", GarageUI.bike) then
			GarageUI.request("Garage", "selectBike", GarageUI.bike, "")
		elseif GarageUI.request("Garage", "buyBike", GarageUI.bike, "") then
			GarageUI.request("Garage", "selectBike", GarageUI.bike, "")
		end
	elseif GarageUI.pick then
		if tab == "piezas" then
			local owned = Economy.owns(p, "part", GarageUI.slot, GarageUI.pick) or BikeCatalog.defaultLoadout(GarageUI.bike)[GarageUI.slot] == GarageUI.pick
			GarageUI.request("Garage", if owned then "equipPart" else "buyPart", GarageUI.bike, GarageUI.slot, GarageUI.pick)
		end
	end
end

function GarageUI.open(tab: string)
	local p = profileOf()
	if not p or not p.character then
		return
	end
	GarageUI.tab = tab
	GarageUI.bike = p.selectedBike
	GarageUI.pick = nil
	ClientState.setScreen("garage")
	refresh()
	show3d()
end

function GarageUI.start()
	local screen = Ui.screen("GarageUI", 8)
	local root = screen.root
	local panel = Ui.frame({ AnchorPoint = Vector2.new(1, 0.5), Position = UDim2.new(1, -20, 0.5, 0), Size = UDim2.new(0, 520, 1, -36), BackgroundTransparency = 0.05, Corner = 24, Stroke = { C.line, 2 }, Parent = root })
	local tabs = Ui.box({ Position = UDim2.fromOffset(18, 14), Size = UDim2.new(1, -36, 0, 46), List = { "x", 8 }, Parent = panel })
	local tabButtons: { [string]: TextButton } = {}
	for i, t in { { "garajes", "GARAJES" }, { "motos", "MOTOS" }, { "piezas", "PIEZAS" } } do
		tabButtons[t[1]] = Ui.button(t[2], { Size = UDim2.fromOffset(156, 46), LayoutOrder = i, Parent = tabs }, { color = C.panel2, size = 18, font = Ui.BLACK }, function()
			GarageUI.tab, GarageUI.pick = t[1], nil
			refresh()
			show3d()
		end)
	end
	local slots: ScrollingFrame = Ui.make("ScrollingFrame", { Position = UDim2.fromOffset(18, 68), Size = UDim2.new(1, -36, 0, 44), BackgroundTransparency = 1, ScrollBarThickness = 4, ScrollBarImageColor3 = C.amber, CanvasSize = UDim2.new(), AutomaticCanvasSize = Enum.AutomaticSize.X, ScrollingDirection = Enum.ScrollingDirection.X, Parent = panel })
	Ui.list("x", 6).Parent = slots
	local grid = Ui.scroll({ Position = UDim2.fromOffset(18, 120), Size = UDim2.new(1, -30, 1, -330), Parent = panel }, Ui.grid(150, 108, 8))
	local layout = grid:FindFirstChildOfClass("UIGridLayout") :: UIGridLayout
	Ui.make("UIPadding", { PaddingTop = UDim.new(0, 4), PaddingLeft = UDim.new(0, 4), Parent = grid })

	-- Ficha
	local card = Ui.box({ AnchorPoint = Vector2.new(0, 1), Position = UDim2.new(0, 22, 1, -14), Size = UDim2.new(1, -44, 0, 190), Parent = panel })
	local name = Ui.text("", 22, { Size = UDim2.new(1, 0, 0, 28), FontFace = Ui.BLACK, Parent = card })
	local detail = Ui.text("", 14, { Position = UDim2.fromOffset(0, 28), Size = UDim2.fromScale(1, 0.2), TextColor3 = C.grey, TextYAlignment = Enum.TextYAlignment.Top, Parent = card })
	local stats = Ui.box({ Position = UDim2.fromOffset(0, 58), Size = UDim2.new(1, 0, 0, 76), Parent = card })
	Ui.make("UIGridLayout", { CellSize = UDim2.fromOffset(232, 22), CellPadding = UDim2.fromOffset(10, 3), SortOrder = Enum.SortOrder.LayoutOrder, Parent = stats })
	local main = Ui.button("", { AnchorPoint = Vector2.new(0, 1), Position = UDim2.fromScale(0, 1), Size = UDim2.new(1, 0, 0, 52), Parent = card }, { color = C.green, size = 20, font = Ui.BLACK }, GarageUI.main)

	-- Izquierda: salir, monedas, prueba y configuraciones
	Ui.button("‹ SALIR", { Position = UDim2.fromOffset(24, 66), Size = UDim2.fromOffset(130, 50), Parent = root }, { color = C.panel, size = 20 }, function()
		ClientState.setScreen("menu")
	end)
	local wallet = Ui.text("", 24, { Position = UDim2.fromOffset(168, 66), Size = UDim2.fromOffset(250, 50), BackgroundTransparency = 0.2, BackgroundColor3 = C.ink, TextXAlignment = Enum.TextXAlignment.Center, FontFace = Ui.BLACK, TextColor3 = C.amber, Corner = 14, Parent = root })
	local bench = Ui.box({ AnchorPoint = Vector2.new(0, 1), Position = UDim2.new(0, 24, 1, -22), Size = UDim2.fromOffset(520, 120), Parent = root })
	Ui.button("PROBAR MOTO", { Size = UDim2.fromOffset(250, 54), Parent = bench }, { color = C.blue, size = 20, font = Ui.BLACK }, function()
		Net.event("TestRide"):FireServer(GarageUI.bike)
	end)
	local presets: { { save: TextButton, load: TextButton } } = {}
	Ui.text("CONFIGURACIONES", 13, { Position = UDim2.fromOffset(264, 0), Size = UDim2.fromOffset(240, 20), FontFace = Ui.BOLD, TextColor3 = C.grey, Parent = bench })
	for i = 1, Economy.PRESETS do
		local x = (i - 1) * 172
		presets[i] = {
			load = Ui.button(`CARGAR {i}`, { Position = UDim2.fromOffset(x, 64), Size = UDim2.fromOffset(106, 46), Parent = bench }, { color = C.panel2, size = 15 }, function()
				if GarageUI.request("Garage", "loadPreset", GarageUI.bike, tostring(i)) then
					ClientState.toast:fire(`Configuración {i} cargada`, "info")
				end
			end),
			save = Ui.button("💾", { Position = UDim2.fromOffset(x + 110, 64), Size = UDim2.fromOffset(50, 46), Parent = bench }, { color = C.panel, size = 18 }, function()
				if GarageUI.request("Garage", "savePreset", GarageUI.bike, tostring(i)) then
					ClientState.toast:fire(`Configuración {i} guardada`, "info")
				end
			end),
		}
	end

	refresh = function()
		local p = profileOf()
		if not p or not p.character or ClientState.screen ~= "garage" then
			return
		end
		local used, total = Economy.parking(p)
		wallet.Text = `🪙 {Ui.coins(p.coins)}   ·   🅿️ {used}/{total}`
		for id, b in tabButtons do
			Ui.recolor(b, if id == GarageUI.tab then C.red else C.panel2)
		end
		local tab = GarageUI.tab
		local owned = Economy.owns(p, "bike", "", GarageUI.bike)
		bench.Visible = tab ~= "garajes"
		for i, preset in presets do
			Ui.setDisabled(preset.save, not owned)
			Ui.setDisabled(preset.load, not (owned and p.presets[GarageUI.bike] and p.presets[GarageUI.bike][`p{i}`]))
		end
		-- Categorías
		Ui.clear(slots)
		slots.Visible = tab == "piezas"
		layout.CellSize = if tab == "garajes" then UDim2.fromOffset(478, 84) else UDim2.fromOffset(150, 108)
		grid.Position = UDim2.fromOffset(18, if tab ~= "piezas" then 70 else 120)
		grid.Size = UDim2.new(1, -30, 1, if tab ~= "piezas" then -280 else -330)
		local current = GarageUI.slot
		for i, s in BikeCatalog.SLOTS do
			if tab == "piezas" then
				Ui.button(s.name, { Size = UDim2.fromOffset(math.max(74, utf8.len(s.name) :: number * 9 + 22), 36), LayoutOrder = i, Parent = slots }, { color = if s.id == current then C.amber else C.panel2, textColor = if s.id == current then C.ink else C.white, size = 14 }, function()
					GarageUI.slot, GarageUI.pick = s.id, nil
					refresh()
					show3d()
				end)
			end
		end
		Ui.clear(grid)
		stats.Visible = tab ~= "garajes"
		if tab == "garajes" then
			local inside = Economy.garages(p)
			for i, g in Estate.GARAGES do
				local mine = inside[g.id]
				local b = Ui.button("", { Name = g.id, LayoutOrder = i, Parent = grid }, { color = C.panel2, corner = 14 }, function()
					GarageUI.garage = g.id
					refresh()
					show3d()
				end)
				Ui.text(if mine then "🏍️" else "🔒", 32, { Size = UDim2.new(0, 66, 1, 0), TextXAlignment = Enum.TextXAlignment.Center, Parent = b })
				Ui.text(g.name, 18, { Position = UDim2.fromOffset(70, 10), Size = UDim2.new(1, -210, 0, 26), FontFace = Ui.BLACK, Parent = b })
				Ui.text(`{g.zone} · {Estate.CAPACITY} plazas`, 14, { Position = UDim2.fromOffset(70, 40), Size = UDim2.new(1, -210, 0, 24), TextColor3 = C.grey, Parent = b })
				Ui.text(if mine then `{#mine}/{Estate.CAPACITY} motos` else `🪙 {Ui.coins(g.price)}`, 14, { AnchorPoint = Vector2.new(1, 0.5), Position = UDim2.new(1, -10, 0.5, 0), Size = UDim2.fromOffset(122, 34), BackgroundTransparency = 0, BackgroundColor3 = if mine then C.blue elseif p.coins >= g.price then C.amber else C.redDark, TextColor3 = if mine or p.coins < g.price then C.white else C.ink, TextXAlignment = Enum.TextXAlignment.Center, FontFace = Ui.BLACK, Corner = 9, Parent = b })
				if g.id == GarageUI.garage then
					Ui.make("UIStroke", { Color = C.amber, Thickness = 3, ApplyStrokeMode = Enum.ApplyStrokeMode.Border, Parent = b })
					name.Text = g.name
					detail.Text = g.about
					local reason = Economy.blocked(p, "garage", "", g.id)
					main.Text = if mine then "YA ES TUYO" else reason or `COMPRAR · 🪙 {Ui.coins(g.price)}`
					Ui.recolor(main, C.amber)
					main.TextColor3 = if reason then C.white else C.ink
					Ui.setDisabled(main, reason ~= nil)
				end
			end
			return
		end
		-- Artículos
		local kind = if tab == "motos" then "bike" else "part"
		local slot = if tab == "motos" then "" else current
		local equipped = if tab == "motos" then p.selectedBike else Economy.loadout(p, GarageUI.bike)[slot]
		local list: { any } = if tab == "motos" then BikeCatalog.BIKES else {}
		for _, s in BikeCatalog.SLOTS do
			if tab == "piezas" and s.id == slot then
				list = s.parts
			end
		end
		local selected = if tab == "motos" then GarageUI.bike else GarageUI.pick or equipped
		for i, entry in list do
			local e = entry
			if tab == "motos" then
				e = table.clone(entry)
				e.look = { color = BikeCatalog.partById.paint[entry.paint].look.color }
			end
			ShopUI.tile(grid, i, p, { entry = e, equipped = entry.id == equipped, selected = entry.id == selected, kind = kind, slot = slot }, function()
				if tab == "motos" then
					GarageUI.bike = entry.id
				else
					GarageUI.pick = entry.id
				end
				refresh()
				show3d()
			end)
			if entry.id == selected then
				name.Text = entry.name
				detail.Text = entry.description or (if tab == "piezas" and not owned then "Vista previa: compra primero esta moto" else "")
				local text, enabled, buying = ShopUI.purchase(p, kind, slot, entry, entry.id == equipped, if tab == "motos" then "ELEGIR ESTA MOTO" else "PONER")
				-- La pintura de serie siempre se puede volver a montar
				if tab == "piezas" and entry.id ~= equipped and BikeCatalog.defaultLoadout(GarageUI.bike)[slot] == entry.id then
					text, enabled, buying = "PONER", true, false
				end
				if tab == "piezas" and not owned then
					text, enabled = "NECESITAS ESTA MOTO", false
				end
				main.Text = text
				Ui.recolor(main, if buying then C.amber else C.green)
				main.TextColor3 = if buying and enabled then C.ink else C.white
				Ui.setDisabled(main, not enabled)
			end
		end
		local now = BikeCatalog.tuned(GarageUI.bike, GarageUI.preview())
		local base = if tab == "motos" then BikeCatalog.tuned(p.selectedBike, Economy.loadout(p, p.selectedBike)) else BikeCatalog.tuned(GarageUI.bike, Economy.loadout(p, GarageUI.bike))
		ShopUI.stats(stats, now, base)
	end

	-- Puerta de un garaje propio en la ciudad: qué moto sacar
	local door = Ui.screen("GarageDoor", 21)
	Ui.make("TextButton", { Size = UDim2.fromScale(1, 1), BackgroundColor3 = C.ink, BackgroundTransparency = 0.45, Text = "", Parent = door.root })
	local sheet = Ui.frame({ AnchorPoint = Vector2.new(0.5, 0.5), Position = UDim2.fromScale(0.5, 0.5), Size = UDim2.fromOffset(560, 470), Corner = 22, Pad = 22, Stroke = { C.amber, 2 }, Active = true, Parent = door.root })
	local doorTitle = Ui.text("", 26, { Size = UDim2.new(1, -56, 0, 40), FontFace = Ui.TITLE, TextColor3 = C.amber, Parent = sheet })
	local rows = Ui.scroll({ Position = UDim2.fromOffset(0, 50), Size = UDim2.new(1, 0, 1, -50), Parent = sheet }, Ui.list("y", 8))
	local function closeDoor()
		if door.visible() then
			door.show(false)
			if ClientState.modal == "garaje" then
				ClientState.modal = nil
			end
		end
	end
	Ui.button("✕", { AnchorPoint = Vector2.new(1, 0), Position = UDim2.fromScale(1, 0), Size = UDim2.fromOffset(44, 44), Parent = sheet }, { size = 20, corner = 22 }, closeDoor)
	ActionController.handlers.garagedoor = function(action: any)
		local p = profileOf()
		local id = action.target :: string
		doorTitle.Text = Ui.upper(Estate.garageById[id].name)
		Ui.clear(rows)
		local list = Economy.garages(p)[id] or {}
		if #list == 0 then
			Ui.text("Este garaje está vacío. Compra más motos en el menú, en GARAJE.", 17, { Size = UDim2.new(1, -10, 0, 60), Parent = rows })
		end
		for i, bikeId in list do
			local bike = BikeCatalog.bikeById[bikeId]
			Ui.button(`🏍️  {bike.name}{if bikeId == p.selectedBike then "  ·  en uso" else ""}`, { Name = bikeId, Size = UDim2.new(1, -10, 0, 62), LayoutOrder = i, Parent = rows }, { color = if bikeId == p.selectedBike then C.blue else C.panel2, size = 20 }, function()
				Net.event("UseGarage"):FireServer(id, bikeId)
				closeDoor()
				ClientState.toast:fire(`{bike.name} te espera en la puerta`, "info")
			end)
		end
		ClientState.modal = "garaje"
		door.show(true)
	end
	ClientState.screenChanged:connect(closeDoor)

	ClientState.profileChanged:connect(function()
		if ClientState.screen == "garage" then
			refresh()
			show3d()
		end
	end)
	ClientState.screenChanged:connect(function(s)
		screen.show(s == "garage")
	end)
end

return GarageUI
