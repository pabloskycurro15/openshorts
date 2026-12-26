--!strict
-- Rejilla de artículos y ficha de compra. La usan las pestañas del garaje: motos, piezas y ropa.
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local Modules = ReplicatedStorage:WaitForChild("Modules")
local Economy = require(Modules.Game.Economy)
local Progress = require(Modules.Game.Progress)
local Ui = require(Modules.UI.Ui)

local ShopUI = {}
local C = Ui.COLORS

-- Estado de un artículo para este perfil
function ShopUI.status(profile: any, kind: string, slot: string, entry: any, equipped: boolean): (string, Color3)
	if equipped then
		return "EN USO", C.green
	elseif Economy.owns(profile, kind, slot, entry.id) then
		return "TUYO", C.blue
	elseif entry.achievement then
		return "🏆 LOGRO", C.panel
	elseif Economy.level(profile.xp) < entry.level then
		return `🔒 NIVEL {entry.level}`, C.panel
	end
	return `🪙 {Ui.coins(entry.price)}`, if profile.coins >= entry.price then C.amber else C.redDark
end

export type Tile = { entry: any, equipped: boolean, selected: boolean, kind: string, slot: string }

function ShopUI.tile(parent: Instance, order: number, profile: any, t: Tile, onClick: () -> ())
	local color: Color3? = t.entry.look and t.entry.look.color
	local b = Ui.button("", { LayoutOrder = order, Parent = parent }, { color = C.panel2, corner = 14 }, onClick)
	Ui.frame({ Position = UDim2.fromOffset(8, 8), Size = UDim2.new(1, -16, 0, 34), BackgroundColor3 = color or C.panel, Corner = 9, Gradient = { Color3.new(1, 1, 1), Color3.fromRGB(190, 190, 200), 90 }, Parent = b })
	Ui.text(t.entry.name, 14, { Position = UDim2.fromOffset(6, 44), Size = UDim2.new(1, -12, 0, 32), TextXAlignment = Enum.TextXAlignment.Center, FontFace = Ui.BOLD, Parent = b })
	local text, tag = ShopUI.status(profile, t.kind, t.slot, t.entry, t.equipped)
	Ui.text(text, 13, { AnchorPoint = Vector2.new(0.5, 1), Position = UDim2.new(0.5, 0, 1, -7), Size = UDim2.new(1, -16, 0, 22), BackgroundTransparency = 0, BackgroundColor3 = tag, TextColor3 = if tag == C.amber then C.ink else C.white, TextXAlignment = Enum.TextXAlignment.Center, FontFace = Ui.BLACK, Corner = 8, Parent = b })
	if t.selected then
		Ui.make("UIStroke", { Color = C.amber, Thickness = 3, ApplyStrokeMode = Enum.ApplyStrokeMode.Border, Parent = b })
	end
end

local STAT = { { "topSpeed", "Velocidad", 80, 98 }, { "accel", "Aceleración", 34, 54 }, { "brake", "Frenada", 80, 112 }, { "grip", "Agarre", 120, 146 }, { "handling", "Manejo", 0.85, 1.2 }, { "suspension", "Suspensión", 0.8, 1.6 } }

-- Barras de rendimiento con la mejora o pérdida respecto a lo equipado
function ShopUI.stats(parent: Instance, now: any, before: any)
	Ui.clear(parent)
	for i, s in STAT do
		local f = Ui.box({ Size = UDim2.new(1, 0, 0, 20), LayoutOrder = i, Parent = parent })
		Ui.text(s[2] :: string, 13, { Size = UDim2.fromScale(0.34, 1), TextColor3 = C.grey, Parent = f })
		local a, b = now[s[1]], before[s[1]]
		local color = if a > b + 1e-6 then C.green elseif a < b - 1e-6 then C.red else C.amber
		local _, set = Ui.bar({ AnchorPoint = Vector2.new(0, 0.5), Position = UDim2.fromScale(0.36, 0.5), Size = UDim2.new(0.5, 0, 0, 9), Parent = f }, color)
		set((a - (s[3] :: number)) / ((s[4] :: number) - (s[3] :: number)))
		local change = (a / b - 1) * 100
		if math.abs(change) >= 0.5 then
			Ui.text(string.format("%+.0f%%", change), 13, { AnchorPoint = Vector2.new(1, 0), Position = UDim2.fromScale(1, 0), Size = UDim2.fromScale(0.12, 1), TextXAlignment = Enum.TextXAlignment.Right, TextColor3 = color, FontFace = Ui.BOLD, Parent = f })
		end
	end
end

-- Texto y estado del botón principal
function ShopUI.purchase(profile: any, kind: string, slot: string, entry: any, equipped: boolean, equipText: string): (string, boolean, boolean)
	if equipped then
		return "EN USO", false, false
	elseif Economy.owns(profile, kind, slot, entry.id) then
		return equipText, true, false
	end
	local reason = Economy.blocked(profile, kind, slot, entry.id)
	if entry.achievement then
		local a = Progress.achievementById[entry.achievement]
		return `Logro: {a.name}`, false, false
	end
	return reason or `COMPRAR · 🪙 {Ui.coins(entry.price)}`, reason == nil, true
end

return ShopUI
