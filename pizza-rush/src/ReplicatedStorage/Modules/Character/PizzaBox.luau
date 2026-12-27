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

-- Al montar, la caja va en el baúl: se oculta la que lleva en las manos
function PizzaBox.show(character: Model, visible: boolean)
	local box = character:FindFirstChild("PizzaBox")
	if box then
		for _, p in box:GetDescendants() do
			if p:IsA("BasePart") then
				if p:GetAttribute("Mesh") then
					p:SetAttribute("MeshAlpha", if visible then 0 else 1)
				else
					p.Transparency = if visible then 0 else 1
				end
			end
		end
	end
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
	local card = { if golden then rgb(255, 206, 84) else rgb(232, 206, 158), if golden then Enum.Material.Foil else Enum.Material.Cardboard }
	local slots: { [string]: { any } } = { box = card, print = { rgb(206, 40, 34), Enum.Material.SmoothPlastic }, dark = { rgb(120, 88, 56), Enum.Material.Cardboard } }
	for slot, c in slots do
		k:mesh("pizzabox_flat/" .. slot, CFrame.new(), c[1] :: Color3, c[2] :: Enum.Material, { MeshLive = true })
	end
	Kit.detailed(model)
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
