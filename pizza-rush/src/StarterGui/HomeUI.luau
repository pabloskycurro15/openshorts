--!strict
-- Pantalla de la casa: botones al pasear y, al decorar, el catálogo por fases (habitación → tipo →
-- mueble) con buscador, los acabados de cada planta y las plantas nuevas.
local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local RunService = game:GetService("RunService")
local Modules = ReplicatedStorage:WaitForChild("Modules")
local Economy = require(Modules.Game.Economy)
local HomeCatalog = require(Modules.Home.HomeCatalog)
local HomeRules = require(Modules.Home.HomeRules)
local Kit = require(Modules.Util.Kit)
local Ui = require(Modules.UI.Ui)
local Scripts = Players.LocalPlayer:WaitForChild("PlayerScripts")
local ActionController = require(Scripts:WaitForChild("ActionController"))
local ClientState = require(Scripts:WaitForChild("ClientState"))
local HomeController = require(Scripts:WaitForChild("HomeController"))
local SoundController = require(Scripts:WaitForChild("SoundController"))

local HomeUI = {}
local C = Ui.COLORS
local CENTER = Enum.TextXAlignment.Center

HomeUI.tab = "muebles" -- muebles | acabados | plantas
HomeUI.cat = nil :: string?
HomeUI.kind = nil :: string?
HomeUI.text = ""
HomeUI.stock = false -- viendo el trastero
HomeUI.slot = "wall"

-- Miniatura 3D del mueble
local function preview(parent: Instance, item: HomeCatalog.Item)
	local view: ViewportFrame = Ui.make("ViewportFrame", { Position = UDim2.fromOffset(6, 6), Size = UDim2.new(1, -12, 0, 74), BackgroundColor3 = Color3.fromRGB(206, 214, 226), Ambient = Color3.fromRGB(190, 190, 196), LightColor = Color3.fromRGB(255, 250, 240), LightDirection = Vector3.new(-0.4, -1, 0.6), Corner = 9, Parent = parent })
	local model = Instance.new("Model")
	model.Parent = view
	item.build(Kit.new(CFrame.new(), model), item.colors[1])
	local size = math.max(item.w, item.h, item.d)
	local middle = Vector3.new(0, if item.mount == "ceiling" then -item.h / 2 else item.h / 2, 0)
	local camera = Instance.new("Camera")
	camera.FieldOfView = 30
	camera.CFrame = CFrame.lookAt(middle + Vector3.new(-0.62, 0.5, -1).Unit * (size * 2.1 + 2.4), middle)
	camera.Parent = view
	view.CurrentCamera = camera
end

function HomeUI.start()
	local touch = Ui.isTouch()
	local screen = Ui.screen("HomeUI", 9)
	local root = screen.root

	-- Paseando por casa
	local walk = Ui.box({ Size = UDim2.fromScale(1, 1), Parent = root })
	local plate = Ui.frame({ AnchorPoint = Vector2.new(0.5, 0), Position = UDim2.new(0.5, 0, 0, 14), Size = UDim2.fromOffset(430, 62), BackgroundColor3 = C.ink, BackgroundTransparency = 0.15, Corner = 20, Stroke = { C.amber, 2 }, Parent = walk })
	local houseName = Ui.text("", 22, { Position = UDim2.fromOffset(0, 5), Size = UDim2.new(1, 0, 0, 30), TextXAlignment = CENTER, FontFace = Ui.TITLE, TextColor3 = C.amber, Parent = plate })
	local houseInfo = Ui.text("", 14, { Position = UDim2.fromOffset(0, 34), Size = UDim2.new(1, 0, 0, 20), TextXAlignment = CENTER, TextColor3 = C.grey, FontFace = Ui.BOLD, Parent = plate })
	local side = Ui.box({ AnchorPoint = Vector2.new(1, 0), Position = UDim2.new(1, -24, 0, 20), Size = UDim2.fromOffset(210, 200), Parent = walk })
	Ui.list("y", 10).Parent = side
	Ui.button("🛋️ DECORAR", { Size = UDim2.fromOffset(210, 66), LayoutOrder = 1, Parent = side }, { color = C.green, size = 24, font = Ui.BLACK, corner = 18 }, function()
		HomeController.setEditing(true)
	end)
	Ui.button("🚪 SALIR", { Size = UDim2.fromOffset(210, 50), LayoutOrder = 2, Parent = side }, { color = C.redDark, size = 18, corner = 16 }, function()
		HomeController.leave()
	end)
	local act = Ui.button("", { AnchorPoint = Vector2.new(0.5, 1), Position = UDim2.new(0.5, 0, 1, if touch then -96 else -70), Size = UDim2.fromOffset(300, 62), Visible = false, Parent = walk }, { size = 22, font = Ui.BLACK, corner = 31 }, ActionController.run)
	ClientState.actionChanged:connect(function(a: any)
		act.Visible = a ~= nil
		if a then
			act.Text = if touch then a.label else `[E]  {a.label}`
		end
	end)

	-- Decorando
	local edit = Ui.box({ Size = UDim2.fromScale(1, 1), Visible = false, Parent = root })
	local panel = Ui.frame({ AnchorPoint = Vector2.new(1, 0.5), Position = UDim2.new(1, -14, 0.5, 0), Size = UDim2.new(0, 420, 1, -28), BackgroundTransparency = 0.04, Corner = 22, Stroke = { C.line, 2 }, Active = true, Parent = edit })
	local tabs = Ui.box({ Position = UDim2.fromOffset(14, 12), Size = UDim2.new(1, -28, 0, 42), List = { "x", 6 }, Parent = panel })
	local tabButtons: { [string]: TextButton } = {}
	local search: TextBox = Ui.make("TextBox", { Position = UDim2.fromOffset(14, 62), Size = UDim2.new(1, -140, 0, 40), BackgroundColor3 = C.ink, Text = "", PlaceholderText = "🔎 Busca: cama, mesa…", PlaceholderColor3 = C.grey, TextColor3 = C.cream, TextSize = 17, FontFace = Ui.BOLD, TextXAlignment = Enum.TextXAlignment.Left, ClearTextOnFocus = false, Corner = 12, Parent = panel })
	Ui.make("UIPadding", { PaddingLeft = UDim.new(0, 12), Parent = search })
	local store: TextButton
	local crumb = Ui.box({ Position = UDim2.fromOffset(14, 108), Size = UDim2.new(1, -28, 0, 34), List = { "x", 6 }, Parent = panel })
	local content = Ui.scroll({ Position = UDim2.fromOffset(14, 146), Size = UDim2.new(1, -20, 1, -200), Parent = panel }, Ui.grid(122, 134, 8))
	Ui.make("UIPadding", { PaddingTop = UDim.new(0, 3), PaddingLeft = UDim.new(0, 3), Parent = content })
	local layout = content:FindFirstChildOfClass("UIGridLayout") :: UIGridLayout
	local purse = Ui.text("", 18, { AnchorPoint = Vector2.new(0, 1), Position = UDim2.new(0, 16, 1, -10), Size = UDim2.fromOffset(180, 36), FontFace = Ui.BLACK, TextColor3 = C.amber, Parent = panel })
	Ui.button("✓ TERMINAR", { AnchorPoint = Vector2.new(1, 1), Position = UDim2.new(1, -14, 1, -9), Size = UDim2.fromOffset(180, 38), Parent = panel }, { color = C.green, size = 17, font = Ui.BLACK }, function()
		HomeController.setEditing(false)
	end)

	-- Selector de planta
	local floors = Ui.frame({ AnchorPoint = Vector2.new(0, 0), Position = UDim2.fromOffset(18, 62), Size = UDim2.fromOffset(112, 0), AutomaticSize = Enum.AutomaticSize.Y, BackgroundTransparency = 0.15, Corner = 16, Pad = 8, Parent = edit })
	Ui.list("y", 6).Parent = floors

	-- Mueble en la mano o señalado
	local bar = Ui.frame({ AnchorPoint = Vector2.new(0.5, 1), Position = UDim2.new(0.5, -217, 1, -16), Size = UDim2.fromOffset(600, 116), BackgroundTransparency = 0.05, Corner = 20, Stroke = { C.amber, 2 }, Active = true, Visible = false, Parent = edit })
	local itemName = Ui.text("", 19, { Position = UDim2.fromOffset(18, 8), Size = UDim2.fromOffset(330, 26), FontFace = Ui.BLACK, TextTruncate = Enum.TextTruncate.AtEnd, TextWrapped = false, Parent = bar })
	local itemInfo = Ui.text("", 14, { AnchorPoint = Vector2.new(1, 0), Position = UDim2.new(1, -18, 0, 8), Size = UDim2.fromOffset(236, 26), TextXAlignment = Enum.TextXAlignment.Right, FontFace = Ui.BOLD, TextColor3 = C.amber, Parent = bar })
	local swatches = Ui.box({ Position = UDim2.fromOffset(18, 36), Size = UDim2.new(1, -36, 0, 26), List = { "x", 7 }, Parent = bar })
	local buttons = Ui.box({ Position = UDim2.fromOffset(18, 66), Size = UDim2.new(1, -36, 0, 42), List = { "x", 8 }, Parent = bar })
	local help = Ui.text(if touch then "Toca un mueble para señalarlo · arrastra para girar la vista · pellizca para acercarte" else "Clic en un mueble para señalarlo · botón derecho gira la vista · rueda acerca · WASD mueve", 14, { AnchorPoint = Vector2.new(0.5, 1), Position = UDim2.new(0.5, -217, 1, -20), Size = UDim2.fromOffset(740, 34), TextXAlignment = CENTER, TextColor3 = C.cream, BackgroundColor3 = C.ink, BackgroundTransparency = 0.3, FontFace = Ui.BOLD, Corner = "full", Parent = edit })

	local refresh: () -> ()
	local function chip(parent: Instance, order: number, text: string, on: boolean, fn: () -> ())
		Ui.button(text, { Size = UDim2.fromOffset(math.min(190, utf8.len(text) :: number * 9 + 24), 32), LayoutOrder = order, Parent = parent }, { color = if on then C.amber else C.panel2, textColor = if on then C.ink else C.white, size = 14 }, fn)
	end

	local function itemCard(order: number, profile: any, item: HomeCatalog.Item)
		local b = Ui.button("", { LayoutOrder = order, Parent = content }, { color = C.panel2, corner = 12 }, function()
			HomeController.pick(item.id)
		end)
		b.Name = item.id
		preview(b, item)
		Ui.text(item.name, 12, { Position = UDim2.fromOffset(4, 80), Size = UDim2.new(1, -8, 0, 28), TextXAlignment = CENTER, FontFace = Ui.BOLD, Parent = b })
		local n = profile.furniture[item.id] or 0
		local can = n > 0 or profile.coins >= item.price
		Ui.text(if n > 0 then `GUARDADO x{n}` else `🪙 {Ui.coins(item.price)}`, 13, { AnchorPoint = Vector2.new(0.5, 1), Position = UDim2.new(0.5, 0, 1, -5), Size = UDim2.new(1, -14, 0, 20), BackgroundTransparency = 0, BackgroundColor3 = if n > 0 then C.blue elseif can then C.amber else C.redDark, TextColor3 = if n > 0 or not can then C.white else C.ink, TextXAlignment = CENTER, FontFace = Ui.BLACK, Corner = 7, Parent = b })
	end

	local function furniture(profile: any)
		local searching = HomeUI.text ~= ""
		if HomeUI.stock then
			chip(crumb, 1, "‹ Volver", false, function()
				HomeUI.stock = false
				refresh()
			end)
			layout.CellSize = UDim2.fromOffset(122, 134)
			local n = 0
			for _, item in HomeCatalog.ITEMS do
				if (profile.furniture[item.id] or 0) > 0 then
					n += 1
					itemCard(n, profile, item)
				end
			end
			Ui.text(if n == 0 then "Trastero vacío" else "Trastero: ponerlos es gratis", 15, { Size = UDim2.fromOffset(260, 32), LayoutOrder = 2, FontFace = Ui.BOLD, TextColor3 = C.grey, Parent = crumb })
			return
		end
		if not HomeUI.cat and not searching then
			-- Fase 1: las 12 habitaciones
			Ui.text("1 · ¿Qué quieres montar?", 17, { Size = UDim2.fromOffset(360, 32), FontFace = Ui.BLACK, Parent = crumb })
			layout.CellSize = UDim2.fromOffset(122, 86)
			for i, c in HomeCatalog.CATEGORIES do
				local b = Ui.button("", { Name = c.id, LayoutOrder = i, Parent = content }, { color = C.panel2, corner = 14 }, function()
					HomeUI.cat, HomeUI.kind = c.id, nil
					refresh()
				end)
				Ui.text(c.icon, 34, { Position = UDim2.fromOffset(0, 6), Size = UDim2.new(1, 0, 0, 44), TextXAlignment = CENTER, Parent = b })
				Ui.text(c.name, 14, { Position = UDim2.fromOffset(4, 50), Size = UDim2.new(1, -8, 0, 32), TextXAlignment = CENTER, FontFace = Ui.BOLD, Parent = b })
			end
			return
		end
		chip(crumb, 1, "‹ Volver", false, function()
			if HomeUI.kind then
				HomeUI.kind = nil
			else
				HomeUI.cat = nil
			end
			if searching then
				search.Text = ""
			end
			refresh()
		end)
		local cat = if HomeUI.cat then HomeCatalog.categoryById[HomeUI.cat] else nil
		if cat and not HomeUI.kind and not searching then
			-- Fase 2: qué tipo de cosa
			Ui.text(`2 · {cat.icon} {cat.name}`, 17, { Size = UDim2.fromOffset(280, 32), LayoutOrder = 2, FontFace = Ui.BLACK, Parent = crumb })
			layout.CellSize = UDim2.fromOffset(188, 56)
			for i, kind in table.move(cat.kinds, 1, #cat.kinds, 2, { "Ver todo" }) do
				local found = HomeCatalog.search(cat.id, if i > 1 then kind else nil, nil)
				Ui.button(`{kind}  ({#found})`, { LayoutOrder = i, Parent = content }, { color = if i == 1 then C.red else C.panel2, size = 16, corner = 14 }, function()
					HomeUI.kind = if i == 1 then "*" else kind
					refresh()
				end)
			end
			return
		end
		-- Fase 3: los muebles
		local kind = if HomeUI.kind == "*" then nil else HomeUI.kind
		local found = HomeCatalog.search(HomeUI.cat, kind, HomeUI.text)
		Ui.text(if #found == 0 then "Nada con ese nombre" else `3 · {if cat then cat.name else "Toda la tienda"}{if kind then ` › {kind}` else ""} ({#found})`, 15, { Size = UDim2.fromOffset(280, 32), LayoutOrder = 2, FontFace = Ui.BLACK, TextTruncate = Enum.TextTruncate.AtEnd, TextWrapped = false, Parent = crumb })
		layout.CellSize = UDim2.fromOffset(122, 134)
		for i, item in found do
			if i > 60 then
				break
			end
			itemCard(i, profile, item)
		end
	end

	local SLOT_NAMES = { { "wall", "Paredes" }, { "floor", "Suelos" }, { "window", "Ventanas" } }
	local function finishes(profile: any, home: HomeRules.Home)
		local p = math.max(1, HomeController.level)
		for i, s in SLOT_NAMES do
			chip(crumb, i, s[2], HomeUI.slot == s[1], function()
				HomeUI.slot = s[1]
				refresh()
			end)
		end
		layout.CellSize = UDim2.fromOffset(122, 104)
		local now = HomeRules.finish(home, HomeUI.slot, p)
		for i, f in HomeCatalog.FINISHES[HomeUI.slot] do
			local b = Ui.button("", { Name = f.id, LayoutOrder = i, Parent = content }, { color = C.panel2, corner = 12 }, function()
				if HomeController.setFinish(HomeUI.slot, f.id) then
					SoundController.play("wrench")
				end
			end)
			Ui.frame({ Position = UDim2.fromOffset(6, 6), Size = UDim2.new(1, -12, 0, 42), BackgroundColor3 = f.color, Corner = 9, Gradient = { Color3.new(1, 1, 1), Color3.fromRGB(196, 196, 204), 60 }, Parent = b })
			Ui.text(f.name, 12, { Position = UDim2.fromOffset(4, 48), Size = UDim2.new(1, -8, 0, 28), TextXAlignment = CENTER, FontFace = Ui.BOLD, Parent = b })
			local owned = Economy.owns(profile, "finish", HomeUI.slot, f.id)
			Ui.text(if f == now then "PUESTO" elseif owned then "TUYO" else `🪙 {Ui.coins(f.price)}`, 13, { AnchorPoint = Vector2.new(0.5, 1), Position = UDim2.new(0.5, 0, 1, -5), Size = UDim2.new(1, -14, 0, 20), BackgroundTransparency = 0, BackgroundColor3 = if f == now then C.green elseif owned then C.blue elseif profile.coins >= f.price then C.amber else C.redDark, TextColor3 = if not owned and profile.coins >= f.price then C.ink else C.white, TextXAlignment = CENTER, FontFace = Ui.BLACK, Corner = 7, Parent = b })
		end
	end

	local function levels(profile: any, house: any, home: HomeRules.Home)
		layout.CellSize = UDim2.fromOffset(386, 78)
		Ui.text(`Plantas: {home.floors} de {house.floors}`, 17, { Size = UDim2.fromOffset(360, 32), FontFace = Ui.BLACK, Parent = crumb })
		for p = house.floors, 1, -1 do
			local built, coming = p <= home.floors, p == home.floors + 1
			local price = if coming then Economy.floorPrice(profile, house.id) else nil
			local b = Ui.button(if built then `✓ PLANTA {p}` elseif price then `CONSTRUIR PLANTA {p}  ·  🪙 {Ui.coins(price)}` else `PLANTA {p}`, { LayoutOrder = house.floors - p, Parent = content }, { color = if built then C.panel2 else C.amber, textColor = if built then C.white else C.ink, size = 18, font = Ui.BLACK, corner = 14 }, function()
				if built then
					HomeController.setLevel(p)
				elseif HomeController.addFloor() then
					HomeController.setLevel(p)
				end
			end)
			Ui.setDisabled(b, not built and not coming)
		end
	end

	local shownBar = ""
	local function paintBar()
		local held = HomeController.held
		local v = held or HomeController.item(HomeController.selected)
		bar.Visible = v ~= nil
		help.Visible = v == nil
		if not v then
			shownBar = ""
			return
		end
		local item = HomeCatalog.itemById[v.i]
		local profile = ClientState.profile
		local stock = profile.furniture[v.i] or 0
		itemName.Text = item.name
		itemInfo.Text = if held and not HomeController.valid then HomeController.reason or "" elseif held and not v.n then (if stock > 0 then "Del trastero: gratis" else `🪙 {Ui.coins(item.price)}`) else HomeCatalog.categoryById[item.cat].name
		itemInfo.TextColor3 = if held and not HomeController.valid then Color3.fromRGB(255, 120, 110) else C.amber
		local want = `{held ~= nil}/{v.n}/{v.i}/{v.c}`
		if want == shownBar then
			return
		end
		shownBar = want
		Ui.clear(swatches)
		for i, color in item.colors do
			local s = Ui.button("", { Size = UDim2.fromOffset(40, 24), LayoutOrder = i, Parent = swatches }, { color = color, corner = 8 }, function()
				HomeController.paint(i)
			end)
			s.Name = `Color{i}`
			Ui.make("UIStroke", { Color = if i == v.c then C.amber else C.line, Thickness = if i == v.c then 3 else 1, ApplyStrokeMode = Enum.ApplyStrokeMode.Border, Parent = s })
		end
		Ui.clear(buttons)
		local function key(text: string, k: string): string
			return if touch then text else `{text} [{k}]`
		end
		local list: { any } = if held
			then { { "✓ PONER", C.green, HomeController.confirm, 160 }, { key("↻ GIRAR", "R"), C.blue, HomeController.rotate, 150 }, { "✕ CANCELAR", C.panel2, HomeController.cancel, 150 } }
			else {
				{ key("✥ MOVER", "G"), C.green, function()
					HomeController.grab(HomeController.selected)
				end, 140 }, { key("↻ GIRAR", "R"), C.blue, HomeController.rotate, 140 }, { key("🗄 GUARDAR", "X"), C.panel2, HomeController.store, 160 }, { "✕", C.panel2, function()
					HomeController.select(nil)
				end, 50 },
			}
		for i, b in list do
			Ui.button(b[1], { Size = UDim2.fromOffset(b[4], 42), LayoutOrder = i, Parent = buttons }, { color = b[2] :: Color3, size = 16, font = Ui.BLACK }, b[3])
		end
	end

	local shownList = ""
	refresh = function()
		local profile = ClientState.profile
		local house, home = HomeController.house()
		if ClientState.screen ~= "home" or not profile or not house or not home then
			return
		end
		local editing = HomeController.editing
		walk.Visible, edit.Visible = not editing, editing
		houseName.Text = Ui.upper(house.name)
		houseInfo.Text = `{home.floors} de {house.floors} plantas · {#home.items} muebles`
		if not editing then
			shownList = ""
			return
		end
		paintBar()
		-- El catálogo solo se rehace si cambia algo que se vea en él
		local signature = `{HomeUI.tab}/{HomeUI.cat}/{HomeUI.kind}/{HomeUI.text}/{HomeUI.stock}/{HomeUI.slot}/{HomeController.level}/{home.floors}/{profile.coins}/{#home.items}/{HomeRules.finish(home, HomeUI.slot, math.max(1, HomeController.level)).id}`
		if signature == shownList then
			return
		end
		shownList = signature
		purse.Text = `🪙 {Ui.coins(profile.coins)}`
		for id, b in tabButtons do
			Ui.recolor(b, if id == HomeUI.tab then C.red else C.panel2)
		end
		search.Visible, store.Visible = HomeUI.tab == "muebles", HomeUI.tab == "muebles"
		crumb.Position = UDim2.fromOffset(14, if HomeUI.tab == "muebles" then 108 else 62)
		content.Position = UDim2.fromOffset(14, if HomeUI.tab == "muebles" then 146 else 102)
		content.Size = UDim2.new(1, -20, 1, if HomeUI.tab == "muebles" then -200 else -156)
		Ui.clear(crumb)
		Ui.clear(content)
		content.CanvasPosition = Vector2.zero
		if HomeUI.tab == "muebles" then
			furniture(profile)
		elseif HomeUI.tab == "acabados" then
			finishes(profile, home)
		else
			levels(profile, house, home)
		end
		Ui.clear(floors)
		for p = home.floors, 0, -1 do
			Ui.button(if p == 0 then "🌳 JARDÍN" else `PLANTA {p}`, { Size = UDim2.new(1, 0, 0, 40), LayoutOrder = home.floors - p, Parent = floors }, { color = if p == HomeController.level then C.red else C.panel2, size = 14 }, function()
				HomeController.setLevel(p)
			end)
		end
	end

	for i, t in { { "muebles", "MUEBLES" }, { "acabados", "ACABADOS" }, { "plantas", "PLANTAS" } } do
		tabButtons[t[1]] = Ui.button(t[2], { Size = UDim2.fromOffset(126, 42), LayoutOrder = i, Parent = tabs }, { color = C.panel2, size = 16, font = Ui.BLACK }, function()
			HomeUI.tab = t[1]
			refresh()
		end)
	end
	store = Ui.button("🗄 TRASTERO", { AnchorPoint = Vector2.new(1, 0), Position = UDim2.new(1, -14, 0, 62), Size = UDim2.fromOffset(102, 40), Parent = panel }, { color = C.panel2, size = 13 }, function()
		HomeUI.stock = not HomeUI.stock
		refresh()
	end)
	search:GetPropertyChangedSignal("Text"):Connect(function()
		if search.Text ~= HomeUI.text then
			HomeUI.text = string.sub(search.Text, 1, 40)
			HomeUI.stock = false
			refresh()
		end
	end)

	-- Dormir: fundido a negro y buenos días
	local night = Ui.screen("Sleep", 45)
	local black = Ui.frame({ Size = UDim2.fromScale(1, 1), BackgroundColor3 = Color3.fromRGB(8, 8, 20), BackgroundTransparency = 1, Parent = night.root })
	local dream = Ui.text("💤", 90, { AnchorPoint = Vector2.new(0.5, 0.5), Position = UDim2.fromScale(0.5, 0.5), Size = UDim2.fromOffset(500, 160), TextXAlignment = CENTER, TextTransparency = 1, Parent = night.root })
	HomeUI.sleep = function()
		if night.visible() then
			return
		end
		night.show(true)
		Ui.tween(black, 0.8, { BackgroundTransparency = 0 })
		Ui.tween(dream, 0.8, { TextTransparency = 0 })
		task.wait(1.6)
		HomeController.sleep()
		Ui.tween(black, 1, { BackgroundTransparency = 1 })
		Ui.tween(dream, 0.6, { TextTransparency = 1 })
		task.wait(1)
		night.show(false)
	end
	ActionController.handlers.sleep = HomeUI.sleep

	HomeController.changed:connect(refresh)
	ClientState.profileChanged:connect(refresh)
	ClientState.screenChanged:connect(function(s: string)
		screen.show(s == "home")
		HomeUI.cat, HomeUI.kind, HomeUI.stock = nil, nil, false
		refresh()
	end)
	-- Decorando no hace falta la palanca de andar
	local gui = game:GetService("GuiService")
	RunService.Heartbeat:Connect(function()
		if touch and ClientState.screen == "home" and gui.TouchControlsEnabled == HomeController.editing then
			gui.TouchControlsEnabled = not HomeController.editing
		end
	end)
end

HomeUI.sleep = function() end

return HomeUI
