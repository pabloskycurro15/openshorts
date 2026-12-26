--!strict
-- Caja de pizza que llevan en las manos repartidores y clientes
local Kit = require(script.Parent.Parent.Util.Kit)

local PizzaBox = {}
local rgb = Color3.fromRGB

function PizzaBox.remove(character: Model)
	local old = character:FindFirstChild("PizzaBox")
	if old then
		old:Destroy()
	end
	character:SetAttribute("Carry", nil)
end

function PizzaBox.give(character: Model, golden: boolean)
	PizzaBox.remove(character)
	local torso = character:FindFirstChild("UpperTorso")
	if not torso or not torso:IsA("BasePart") then
		return
	end
	local model = Instance.new("Model")
	model.Name = "PizzaBox"
	local k = Kit.new(torso.CFrame * CFrame.new(0, -0.35, -1.75), model)
	local base = k:box(0, 0, 0, 2, 0.32, 2, if golden then rgb(255, 200, 60) else rgb(236, 214, 170), if golden then Enum.Material.Neon else Enum.Material.Cardboard, Kit.DECO)
	k:deco(0, 0.32, 0, 1.3, 0.02, 1.3, rgb(206, 40, 34), Enum.Material.SmoothPlastic)
	model.PrimaryPart = base
	for _, p in model:GetChildren() do
		if p:IsA("BasePart") then
			p.Anchored = false
			p.Massless = true
			local w = Instance.new("WeldConstraint")
			w.Part0 = torso
			w.Part1 = p
			w.Parent = p
		end
	end
	model.Parent = character
	character:SetAttribute("Carry", true)
end

return PizzaBox
