--!strict
-- Tienda: casas, chefs y ropa. Lo que se señala se ve en 3D; el servidor cobra y entrega.
local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local Modules = ReplicatedStorage:WaitForChild("Modules")
local CharacterCatalog = require(Modules.Character.CharacterCatalog)
local Chefs = require(Modules.Game.Chefs)
local Economy = require(Modules.Game.Economy)
local Estate = require(Modules.Game.Estate)
local Net = require(Modules.Game.Net)
local Ui = require(Modules.UI.Ui)
local Scripts = Players.LocalPlayer:WaitForChild("PlayerScripts")
local ClientState = require(Scripts:WaitForChild("ClientState"))
local HomeController = require(Scripts:WaitForChild("HomeController"))
local SceneController = require(Scripts:WaitForChild("SceneController"))
local SoundController = require(Scripts:WaitForChild("SoundController"))
local ShopUI = require(script.Parent:WaitForChild("ShopUI"))

local StoreUI = {}
local C = Ui.COLORS
local CENTER = Enum.TextXAlignment.Center

StoreUI.tab = "casas" -- casas | chefs | ropa
StoreUI.house = Estate.DEFAULT_HOUSE
StoreUI.chef = Chefs.DEFAULT
StoreUI.wear = "helmet"
StoreUI.pick = nil :: string?
local busy = false
local refresh: () -> () = function() end

local function ask(remote: string, action: string, a: string, b: string): boolean
	if busy then
		return false
	end
	busy = true
	local ok, reason = Net.func(remote):InvokeServer(action, a, b)
	busy = false
	if ok then
		SoundController.play(if action == "buy" then "buy" else "wrench")
	else
		ClientState.toast:fire(reason or "No se pudo completar", "warn")
	end
	return ok == true
end

local function show3d()
	local p = ClientState.profile
	if StoreUI.tab == "casas" then
		SceneController.setHouse(StoreUI.house)
		SceneController.focus("house")
	elseif StoreUI.tab == "chefs" then
		SceneController.setCharacter(Chefs.byId[StoreUI.chef].look)
		SceneController.focus("character")
	else
		local look = table.clone(p.character)
		if StoreUI.pick then
			look[StoreUI.wear] = StoreUI.pick
		end
		SceneController.setCharacter(look)
		SceneController.focus("character")
	end
end

function StoreUI.open(tab: string)
	local p = ClientState.profile
	if not p or not p.character then
		return
	end
	StoreUI.tab, StoreUI.pick = tab, nil
	StoreUI.house, StoreUI.chef = p.home, p.chef
	ClientState.setScreen("shop")
	refresh()
	show3d()
end

function StoreUI.main()
	local p = ClientState.profile
	if StoreUI.tab == "casas" then
		if Economy.owns(p, "house", "", StoreUI.house) then
			ask("Shop", "setHome", "house", StoreUI.house)
		elseif ask("Shop", "buy", "house", StoreUI.house) then
			ClientState.toast:fire(`🔑 ¡{Estate.houseById[StoreUI.house].name} es tuya! Entra y decórala`, "goal")
		end
	elseif StoreUI.tab == "chefs" then
		if Economy.owns(p, "chef", "", StoreUI.chef) then
			ask("Shop", "hire", "chef", StoreUI.chef)
		elseif ask("Shop", "buy", "chef", StoreUI.chef) then
			ClientState.toast:fire(`👨‍🍳 {Chefs.byId[StoreUI.chef].name} ya cocina para ti`, "goal")
		end
	elseif StoreUI.pick then
		local owned = Economy.owns(p, "item", StoreUI.wear, StoreUI.pick)
		ask("Character", if owned then "equip" else "buy", StoreUI.wear, StoreUI.pick)
	end
end

function StoreUI.start()
	local screen = Ui.screen("StoreUI", 8)
	local root = screen.root
	local panel = Ui.frame({ AnchorPoint = Vector2.new(1, 0.5), Position = UDim2.new(1, -20, 0.5, 0), Size = UDim2.new(0, 560, 1, -36), BackgroundTransparency = 0.05, Corner = 24, Stroke = { C.line, 2 }, Parent = root })
	local tabs = Ui.box({ Position = UDim2.fromOffset(18, 14), Size = UDim2.new(1, -36, 0, 46), List = { "x", 8 }, Parent = panel })
	local tabButtons: { [string]: TextButton } = {}
	for i, t in { { "casas", "🏠 CASAS" }, { "chefs", "👨‍🍳 CHEFS" }, { "ropa", "🧢 ROPA" } } do
		tabButtons[t[1]] = Ui.button(t[2], { Size = UDim2.fromOffset(169, 46), LayoutOrder = i, Parent = tabs }, { color = C.panel2, size = 18, font = Ui.BLACK }, function()
			StoreUI.tab, StoreUI.pick = t[1], nil
			refresh()
			show3d()
		end)
	end
	local slots: ScrollingFrame = Ui.make("ScrollingFrame", { Position = UDim2.fromOffset(18, 68), Size = UDim2.new(1, -36, 0, 44), BackgroundTransparency = 1, ScrollBarThickness = 4, ScrollBarImageColor3 = C.amber, CanvasSize = UDim2.new(), AutomaticCanvasSize = Enum.AutomaticSize.X, ScrollingDirection = Enum.ScrollingDirection.X, Parent = panel })
	Ui.list("x", 6).Parent = slots
	local list = Ui.scroll({ Position = UDim2.fromOffset(18, 70), Size = UDim2.new(1, -28, 1, -150), Parent = panel }, Ui.grid(520, 100, 8))
	local layout = list:FindFirstChildOfClass("UIGridLayout") :: UIGridLayout
	Ui.make("UIPadding", { PaddingTop = UDim.new(0, 3), PaddingLeft = UDim.new(0, 3), Parent = list })
	local main = Ui.button("", { AnchorPoint = Vector2.new(0, 1), Position = UDim2.new(0, 18, 1, -14), Size = UDim2.new(1, -36, 0, 56), Parent = panel }, { color = C.green, size = 20, font = Ui.BLACK }, StoreUI.main)

	Ui.button("‹ SALIR", { Position = UDim2.fromOffset(24, 66), Size = UDim2.fromOffset(130, 50), Parent = root }, { color = C.panel, size = 20 }, function()
		ClientState.setScreen("menu")
	end)
	local wallet = Ui.text("", 22, { Position = UDim2.fromOffset(168, 66), Size = UDim2.fromOffset(280, 50), BackgroundTransparency = 0.2, BackgroundColor3 = C.ink, TextXAlignment = CENTER, FontFace = Ui.BLACK, TextColor3 = C.amber, Corner = 14, Parent = root })
	-- Ficha de lo señalado, sobre la escena 3D
	local card = Ui.frame({ AnchorPoint = Vector2.new(0, 1), Position = UDim2.new(0, 24, 1, -20), Size = UDim2.new(1, -628, 0, 0), AutomaticSize = Enum.AutomaticSize.Y, BackgroundTransparency = 0.12, Corner = 20, Pad = 16, Stroke = { C.line, 2 }, Parent = root })
	Ui.list("y", 5).Parent = card
	local enter = Ui.button("🚪 ENTRAR Y DECORAR", { Size = UDim2.new(1, 0, 0, 50), LayoutOrder = 20, Visible = false, Parent = card }, { color = C.blue, size = 18, font = Ui.BLACK }, function()
		HomeController.enter(StoreUI.house)
	end)
	local function line(order: number, text: string, size: number, color: Color3?, bold: boolean?)
		local rows = math.ceil(utf8.len(text) :: number * size * 0.56 / 500)
		Ui.text(text, size, { Name = "Line", Size = UDim2.new(1, 0, 0, rows * (size + 6)), LayoutOrder = order, TextColor3 = color or C.cream, FontFace = if bold then Ui.BLACK else Ui.BODY, Parent = card })
	end

	local function row(order: number, id: string, selected: boolean, icon: string, name: string, about: string, tag: string, tagColor: Color3, fn: () -> ()): TextButton
		local b = Ui.button("", { Name = id, LayoutOrder = order, Parent = list }, { color = C.panel2, corner = 16 }, fn)
		Ui.text(icon, 40, { Position = UDim2.fromOffset(8, 0), Size = UDim2.new(0, 64, 1, 0), TextXAlignment = CENTER, Parent = b })
		Ui.text(name, 18, { Position = UDim2.fromOffset(80, 8), Size = UDim2.new(1, -220, 0, 26), FontFace = Ui.BLACK, TextTruncate = Enum.TextTruncate.AtEnd, TextWrapped = false, Parent = b })
		Ui.text(about, 13, { Position = UDim2.fromOffset(80, 34), Size = UDim2.new(1, -224, 0, 58), TextColor3 = C.grey, TextYAlignment = Enum.TextYAlignment.Top, Parent = b })
		Ui.text(tag, 14, { AnchorPoint = Vector2.new(1, 0.5), Position = UDim2.new(1, -12, 0.5, 0), Size = UDim2.fromOffset(120, 34), BackgroundTransparency = 0, BackgroundColor3 = tagColor, TextColor3 = if tagColor == C.amber then C.ink else C.white, TextXAlignment = CENTER, FontFace = Ui.BLACK, Corner = 10, Parent = b })
		if selected then
			Ui.make("UIStroke", { Color = C.amber, Thickness = 3, ApplyStrokeMode = Enum.ApplyStrokeMode.Border, Parent = b })
		end
		return b
	end
	local function setMain(kind: string, slot: string, entry: any, equipped: boolean, use: string, using: string)
		local text, enabled, buying = ShopUI.purchase(ClientState.profile, kind, slot, entry, equipped, use)
		main.Text = if equipped then using else text
		Ui.recolor(main, if buying then C.amber else C.green)
		main.TextColor3 = if buying and enabled then C.ink else C.white
		Ui.setDisabled(main, not enabled)
	end

	refresh = function()
		local p = ClientState.profile
		if not p or not p.character or ClientState.screen ~= "shop" then
			return
		end
		wallet.Text = `🪙 {Economy.money(p.coins)}`
		for id, b in tabButtons do
			Ui.recolor(b, if id == StoreUI.tab then C.red else C.panel2)
		end
		Ui.clear(slots)
		Ui.clear(list)
		for _, c in card:GetChildren() do
			if c.Name == "Line" then
				c:Destroy()
			end
		end
		local tab = StoreUI.tab
		slots.Visible = tab == "ropa"
		list.Position = UDim2.fromOffset(18, if tab == "ropa" then 120 else 70)
		list.Size = UDim2.new(1, -28, 1, if tab == "ropa" then -200 else -150)
		enter.Visible = false
		if tab == "casas" then
			layout.CellSize = UDim2.fromOffset(520, 96)
			for i, h in Estate.HOUSES do
				local owned = Economy.owns(p, "house", "", h.id)
				local text, color = ShopUI.status(p, "house", "", h, p.home == h.id)
				row(i, h.id, h.id == StoreUI.house, h.icon, h.name, `{h.zone} · hasta {h.floors} {if h.floors == 1 then "planta" else "plantas"} · {h.w}×{h.d}\n{h.about}`, if p.home == h.id then "TU HOGAR" else text, color, function()
					StoreUI.house = h.id
					refresh()
					show3d()
				end)
				if h.id == StoreUI.house then
					line(1, `{h.icon} {h.name}`, 24, C.amber, true)
					line(2, h.about, 16)
					line(3, `📍 {h.zone}   ·   🏗️ Hasta {h.floors} {if h.floors == 1 then "planta" else "plantas"}`, 15, C.grey, true)
					enter.Visible = owned
					setMain("house", "", h, p.home == h.id, "VIVIR AQUÍ", "ESTE ES TU HOGAR")
				end
			end
		elseif tab == "chefs" then
			layout.CellSize = UDim2.fromOffset(520, 92)
			for i, c in Chefs.LIST do
				local text, color = ShopUI.status(p, "chef", "", c, p.chef == c.id)
				row(i, c.id, c.id == StoreUI.chef, if c.look.beard or c.id == "gianni" then "👨‍🍳" else "🧑‍🍳", c.name, `{c.rank} · ⏱ {c.seconds} s por pizza · 💰 x{c.quality}\nBorda: {Chefs.goodAt(c)}`, if p.chef == c.id then "COCINANDO" else text, color, function()
					StoreUI.chef = c.id
					refresh()
					show3d()
				end)
				if c.id == StoreUI.chef then
					line(1, `{c.name} · {c.rank}`, 24, C.amber, true)
					line(2, c.about, 15)
					line(3, `⏱ {c.seconds} s por pizza   💰 x{c.quality} por pizza   🎁 propinas {if c.tip >= 0 then "+" else ""}{math.floor(c.tip * 100 + 0.5)} %`, 15, C.cream, true)
					line(4, `👍 Vale para: {Chefs.goodAt(c)}`, 15, Color3.fromRGB(130, 230, 150), true)
					line(5, `👎 No vale para: {Chefs.badAt(c)}`, 15, Color3.fromRGB(255, 140, 130), true)
					line(6, `✔ {c.pro}`, 14)
					line(7, `✘ {c.con}`, 14)
					setMain("chef", "", c, p.chef == c.id, "PONER A COCINAR", "YA COCINA PARA TI")
				end
			end
		else
			layout.CellSize = UDim2.fromOffset(165, 108)
			for i, s in CharacterCatalog.SLOTS do
				local on = s.id == StoreUI.wear
				Ui.button(s.name, { Size = UDim2.fromOffset(math.max(74, utf8.len(s.name) :: number * 9 + 22), 36), LayoutOrder = i, Parent = slots }, { color = if on then C.amber else C.panel2, textColor = if on then C.ink else C.white, size = 14 }, function()
					StoreUI.wear, StoreUI.pick = s.id, nil
					refresh()
					show3d()
				end)
			end
			local worn = p.character[StoreUI.wear]
			local selected = StoreUI.pick or worn
			for i, item in CharacterCatalog.slotById[StoreUI.wear].items do
				ShopUI.tile(list, i, p, { entry = item, equipped = item.id == worn, selected = item.id == selected, kind = "item", slot = StoreUI.wear }, function()
					StoreUI.pick = item.id
					refresh()
					show3d()
				end)
				if item.id == selected then
					line(1, item.name, 24, C.amber, true)
					setMain("item", StoreUI.wear, item, item.id == worn, "PONER", "PUESTO")
				end
			end
		end
	end
	ClientState.profileChanged:connect(function()
		if ClientState.screen == "shop" then
			refresh()
			show3d()
		end
	end)
	ClientState.screenChanged:connect(function(s)
		screen.show(s == "shop")
	end)
end

return StoreUI
