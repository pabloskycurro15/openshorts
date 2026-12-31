--!strict
-- Solo la primera vez que se entra: monta tu repartidor con vista previa real y a jugar.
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
	local panel = Ui.frame({ AnchorPoint = Vector2.new(1, 0.5), Position = UDim2.new(1, -40, 0.5, 0), Size = UDim2.fromOffset(500, 530), BackgroundTransparency = 0.06, Corner = 24, Pad = 24, Stroke = { C.line, 2 }, Parent = screen.root })
	Ui.text("CREA TU REPARTIDOR", 30, { Size = UDim2.new(1, 0, 0, 38), FontFace = Ui.TITLE, TextColor3 = C.amber, Parent = panel })
	Ui.text("Solo te lo preguntamos esta vez. La ropa está en la tienda.", 14, { Position = UDim2.fromOffset(0, 38), Size = UDim2.new(1, 0, 0, 22), TextColor3 = C.grey, Parent = panel })
	local list = Ui.scroll({ Position = UDim2.fromOffset(0, 66), Size = UDim2.new(1, 0, 1, -136), Parent = panel }, Ui.list("y", 8))
	local busy = false
	local draft = CharacterCatalog.starter()

	local function rebuild()
		Ui.clear(list)
		for i, id in { "skin", "hair", "hairColor", "gender" } do
			local slot = CharacterCatalog.slotById[id]
			Ui.text(Ui.upper(slot.name), 15, { Size = UDim2.new(1, -10, 0, 22), FontFace = Ui.BOLD, TextColor3 = C.grey, LayoutOrder = i * 2 - 1, Parent = list })
			local n = #slot.items
			local cell = if slot.items[1].look.color then 60 else 98
			local rows = math.ceil(n / math.floor(436 / (cell + 6)))
			local grid = Ui.box({ Size = UDim2.new(1, -10, 0, rows * 54), LayoutOrder = i * 2, Parent = list })
			Ui.grid(cell, 48, 6).Parent = grid
			for k, item in slot.items do
				local on = draft[id] == item.id
				local color: Color3? = item.look.color
				local b = Ui.button(if color then (if on then "✓" else "") else item.name, { Name = item.id, LayoutOrder = k, Parent = grid }, { color = color or (if on then C.red else C.panel2), size = 15 }, function()
					draft[id] = item.id
					SceneController.setCharacter(draft)
					rebuild()
				end)
				if on then
					Ui.make("UIStroke", { Color = C.cream, Thickness = 3, ApplyStrokeMode = Enum.ApplyStrokeMode.Border, Parent = b })
				end
			end
		end
	end

	Ui.button("¡A REPARTIR!", { AnchorPoint = Vector2.new(0, 1), Position = UDim2.fromScale(0, 1), Size = UDim2.new(1, 0, 0, 60), Parent = panel }, { color = C.green, size = 26, font = Ui.TITLE }, function()
		if busy then
			return
		end
		busy = true
		local ok, reason = Net.func("Character"):InvokeServer("create", "todo", draft)
		busy = false
		if not ok then
			ClientState.toast:fire(reason or "Inténtalo de nuevo", "warn")
			return
		end
		ClientState.profile.character = table.clone(draft)
		ClientState.setScreen("menu")
	end)

	ClientState.screenChanged:connect(function(name)
		screen.show(name == "creator")
		if name == "creator" then
			rebuild()
			SceneController.setCharacter(draft)
		end
	end)
end

return CharacterCreator
