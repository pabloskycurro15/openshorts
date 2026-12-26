--!strict
-- Garaje privado: catálogo de motos, piezas por categoría, vestuario, configuraciones y prueba.
-- Lo que se señala se ve al instante en 3D; solo se guarda al comprar o equipar.
local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local Modules = ReplicatedStorage:WaitForChild("Modules")
local BikeCatalog = require(Modules.Bike.BikeCatalog)
local CharacterCatalog = require(Modules.Character.CharacterCatalog)
local Economy = require(Modules.Game.Economy)
local Net = require(Modules.Game.Net)
local Ui = require(Modules.UI.Ui)
local Scripts = Players.LocalPlayer:WaitForChild("PlayerScripts")
local ClientState = require(Scripts:WaitForChild("ClientState"))
local SceneController = require(Scripts:WaitForChild("SceneController"))
local SoundController = require(Scripts:WaitForChild("SoundController"))
local ShopUI = require(script.Parent:WaitForChild("ShopUI"))

local GarageUI = {}
local C = Ui.COLORS

GarageUI.tab = "motos" -- motos | piezas | ropa
GarageUI.bike = "scooter_classic"
GarageUI.slot = "paint"
GarageUI.wear = "helmet"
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
	local p = profileOf()
	if GarageUI.tab == "ropa" then
		local look = table.clone(p.character)
		if GarageUI.pick then
			look[GarageUI.wear] = GarageUI.pick
		end
		SceneController.setCharacter(look)
		SceneController.focus("character")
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
	if tab == "motos" then
		if Economy.owns(p, "bike", "", GarageUI.bike) then
			GarageUI.request("Garage", "selectBike", GarageUI.bike, "")
		elseif GarageUI.request("Garage", "buyBike", GarageUI.bike, "") then
			GarageUI.request("Garage", "selectBike", GarageUI.bike, "")
		end
	elseif GarageUI.pick then
		if tab == "piezas" then
			local owned = Economy.owns(p, "part", GarageUI.slot, GarageUI.pick) or BikeCatalog.defaultLoadout(GarageUI.bike)[GarageUI.slot] == GarageUI.pick
			GarageUI.request("Garage", if owned then "equipPart" else "buyPart", GarageUI.bike, GarageUI.slot, GarageUI.pick)
		else
			local owned = Economy.owns(p, "item", GarageUI.wear, GarageUI.pick)
			GarageUI.request("Character", if owned then "equip" else "buy", GarageUI.wear, GarageUI.pick)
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
	for i, t in { { "motos", "MOTOS" }, { "piezas", "PIEZAS" }, { "ropa", "ROPA" } } do
		tabButtons[t[1]] = Ui.button(t[2], { Size = UDim2.fromOffset(156, 46), LayoutOrder = i, Parent = tabs }, { color = C.panel2, size = 18, font = Ui.BLACK }, function()
			GarageUI.tab, GarageUI.pick = t[1], nil
			refresh()
			show3d()
		end)
	end
	local slots: ScrollingFrame = Ui.make("ScrollingFrame", { Position = UDim2.fromOffset(18, 68), Size = UDim2.new(1, -36, 0, 44), BackgroundTransparency = 1, ScrollBarThickness = 4, ScrollBarImageColor3 = C.amber, CanvasSize = UDim2.new(), AutomaticCanvasSize = Enum.AutomaticSize.X, ScrollingDirection = Enum.ScrollingDirection.X, Parent = panel })
	Ui.list("x", 6).Parent = slots
	local grid = Ui.scroll({ Position = UDim2.fromOffset(18, 120), Size = UDim2.new(1, -30, 1, -330), Parent = panel }, Ui.grid(150, 108, 8))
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
		wallet.Text = `🪙 {Ui.coins(p.coins)}   ·   Nv {Economy.level(p.xp)}`
		for id, b in tabButtons do
			Ui.recolor(b, if id == GarageUI.tab then C.red else C.panel2)
		end
		local tab = GarageUI.tab
		local owned = Economy.owns(p, "bike", "", GarageUI.bike)
		bench.Visible = tab ~= "ropa"
		for i, preset in presets do
			Ui.setDisabled(preset.save, not owned)
			Ui.setDisabled(preset.load, not (owned and p.presets[GarageUI.bike] and p.presets[GarageUI.bike][`p{i}`]))
		end
		-- Categorías
		Ui.clear(slots)
		slots.Visible = tab ~= "motos"
		grid.Position = UDim2.fromOffset(18, if tab == "motos" then 70 else 120)
		grid.Size = UDim2.new(1, -30, 1, if tab == "motos" then -280 else -330)
		local current = if tab == "piezas" then GarageUI.slot else GarageUI.wear
		for i, s in (if tab == "piezas" then BikeCatalog.SLOTS else CharacterCatalog.SLOTS) :: { any } do
			if tab ~= "motos" then
				Ui.button(s.name, { Size = UDim2.fromOffset(math.max(74, utf8.len(s.name) :: number * 9 + 22), 36), LayoutOrder = i, Parent = slots }, { color = if s.id == current then C.amber else C.panel2, textColor = if s.id == current then C.ink else C.white, size = 14 }, function()
					if tab == "piezas" then
						GarageUI.slot = s.id
					else
						GarageUI.wear = s.id
					end
					GarageUI.pick = nil
					refresh()
					show3d()
				end)
			end
		end
		-- Artículos
		Ui.clear(grid)
		local kind = if tab == "motos" then "bike" elseif tab == "piezas" then "part" else "item"
		local slot = if tab == "motos" then "" else current
		local equipped = if tab == "motos" then p.selectedBike elseif tab == "piezas" then Economy.loadout(p, GarageUI.bike)[slot] else p.character[slot]
		local list: { any } = if tab == "motos" then BikeCatalog.BIKES elseif tab == "piezas" then {} else CharacterCatalog.slotById[slot].items
		if tab == "piezas" then
			for _, s in BikeCatalog.SLOTS do
				if s.id == slot then
					list = s.parts
				end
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
		stats.Visible = tab ~= "ropa"
		if tab ~= "ropa" then
			local now = BikeCatalog.tuned(GarageUI.bike, GarageUI.preview())
			local base = if tab == "motos" then BikeCatalog.tuned(p.selectedBike, Economy.loadout(p, p.selectedBike)) else BikeCatalog.tuned(GarageUI.bike, Economy.loadout(p, GarageUI.bike))
			ShopUI.stats(stats, now, base)
		end
	end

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
