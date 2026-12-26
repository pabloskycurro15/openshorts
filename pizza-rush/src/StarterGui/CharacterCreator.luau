--!strict
-- Primera entrada: «¿Eres chico o chica?» y después piel, pelo y color, con vista previa real.
local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local Modules = ReplicatedStorage:WaitForChild("Modules")
local CharacterCatalog = require(Modules.Character.CharacterCatalog)
local Net = require(Modules.Game.Net)
local Ui = require(Modules.UI.Ui)
local Scripts = Players.LocalPlayer:WaitForChild("PlayerScripts")
local ClientState = require(Scripts:WaitForChild("ClientState"))
local SceneController = require(Scripts:WaitForChild("SceneController"))

local CharacterCreator = {}
local C = Ui.COLORS

function CharacterCreator.start()
	local screen = Ui.screen("CharacterCreator", 10)
	local panel = Ui.frame({ AnchorPoint = Vector2.new(1, 0.5), Position = UDim2.new(1, -40, 0.5, 0), Size = UDim2.fromOffset(480, 510), BackgroundTransparency = 0.06, Corner = 24, Pad = 26, Stroke = { C.line, 2 }, Parent = screen.root })
	local busy = false

	local step1 = Ui.box({ Size = UDim2.fromScale(1, 1), Parent = panel })
	Ui.text("BIENVENIDO A PIZZA RUSH", 27, { Size = UDim2.new(1, 0, 0, 40), FontFace = Ui.TITLE, TextColor3 = C.amber, TextXAlignment = Enum.TextXAlignment.Center, Parent = step1 })
	Ui.text("¿Eres chico o chica?", 30, { Position = UDim2.fromOffset(0, 70), Size = UDim2.new(1, 0, 0, 50), FontFace = Ui.BLACK, TextXAlignment = Enum.TextXAlignment.Center, Parent = step1 })
	local step2 = Ui.box({ Size = UDim2.fromScale(1, 1), Visible = false, Parent = panel })
	Ui.text("TU ASPECTO", 27, { Size = UDim2.new(1, 0, 0, 36), FontFace = Ui.TITLE, TextColor3 = C.amber, Parent = step2 })
	local list = Ui.scroll({ Position = UDim2.fromOffset(0, 42), Size = UDim2.new(1, 0, 1, -112), Parent = step2 }, Ui.list("y", 8))

	local function rebuild()
		local p = ClientState.profile
		Ui.clear(list)
		if not p or not p.character then
			return
		end
		for i, id in { "skin", "hair", "hairColor" } do
			local slot = CharacterCatalog.slotById[id]
			Ui.text(string.upper(slot.name), 15, { Size = UDim2.new(1, -10, 0, 22), FontFace = Ui.BOLD, TextColor3 = C.grey, LayoutOrder = i * 2 - 1, Parent = list })
			local n = #slot.items
			local cell = if slot.items[1].look.color then 60 else 98
			local rows = math.ceil(n / math.floor(420 / (cell + 6)))
			local grid = Ui.box({ Size = UDim2.new(1, -10, 0, rows * 54), LayoutOrder = i * 2, Parent = list })
			Ui.grid(cell, 48, 6).Parent = grid
			for k, item in slot.items do
				local on = p.character[id] == item.id
				local color: Color3? = item.look.color
				local b = Ui.button(if color then (if on then "✓" else "") else item.name, { LayoutOrder = k, Parent = grid }, { color = color or (if on then C.red else C.panel2), size = 15 }, function()
					if busy then
						return
					end
					busy = true
					local ok, reason = Net.func("Character"):InvokeServer("equip", id, item.id)
					busy = false
					if ok then
						p.character[id] = item.id
						SceneController.setCharacter(p.character)
						rebuild()
					else
						ClientState.toast:fire(reason, "warn")
					end
				end)
				if on then
					Ui.make("UIStroke", { Color = C.cream, Thickness = 3, ApplyStrokeMode = Enum.ApplyStrokeMode.Border, Parent = b })
				end
			end
		end
	end

	local function choose(gender: string)
		if busy then
			return
		end
		busy = true
		local ok, reason = Net.func("Character"):InvokeServer("create", gender, "")
		busy = false
		if not ok then
			ClientState.toast:fire(reason or "Inténtalo de nuevo", "warn")
			return
		end
		ClientState.profile.character = CharacterCatalog.starter(gender)
		SceneController.setCharacter(ClientState.profile.character)
		step1.Visible, step2.Visible = false, true
		rebuild()
	end
	for i, g in { { "chico", "CHICO", "🧑" }, { "chica", "CHICA", "👩" } } do
		local b = Ui.button("", { Position = UDim2.fromOffset((i - 1) * 220, 150), Size = UDim2.fromOffset(208, 230), Parent = step1 }, { color = if i == 1 then C.blue else Color3.fromRGB(226, 76, 140), corner = 24 }, function()
			choose(g[1])
		end)
		Ui.text(g[3], 90, { Size = UDim2.new(1, 0, 0.7, 0), TextXAlignment = Enum.TextXAlignment.Center, Parent = b })
		Ui.text(g[2], 28, { Position = UDim2.fromScale(0, 0.7), Size = UDim2.fromScale(1, 0.24), TextXAlignment = Enum.TextXAlignment.Center, FontFace = Ui.TITLE, Parent = b })
		b.MouseEnter:Connect(function()
			SceneController.setCharacter(CharacterCatalog.starter(g[1]))
		end)
	end
	Ui.text("Podrás cambiarlo todo después en el garaje.", 15, { Position = UDim2.fromOffset(0, 400), Size = UDim2.new(1, 0, 0, 26), TextColor3 = C.grey, TextXAlignment = Enum.TextXAlignment.Center, Parent = step1 })
	Ui.button("¡LISTO!", { AnchorPoint = Vector2.new(0, 1), Position = UDim2.fromScale(0, 1), Size = UDim2.new(1, 0, 0, 60), Parent = step2 }, { color = C.green, size = 26, font = Ui.TITLE }, function()
		ClientState.setScreen("menu")
	end)

	ClientState.screenChanged:connect(function(name)
		screen.show(name == "creator")
		if name == "creator" then
			step1.Visible, step2.Visible = true, false
			SceneController.setCharacter(CharacterCatalog.starter("chica"))
		end
	end)
end

return CharacterCreator
