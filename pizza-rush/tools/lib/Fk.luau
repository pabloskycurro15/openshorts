-- Cinemática directa: recoloca las piezas de un modelo emulado según sus Motor6D y soldaduras.
-- El emulador no simula físicas; esto permite ver y medir poses reales.
local Fk = {}
function Fk.capture(model)
	local fk = { root = model.PrimaryPart, links = {} }
	for _, d in model:GetDescendants() do
		if d:IsA("Motor6D") then
			fk.links[d.Part0] = fk.links[d.Part0] or {}
			table.insert(fk.links[d.Part0], { to = d.Part1, motor = d })
		elseif d:IsA("WeldConstraint") then
			fk.links[d.Part0] = fk.links[d.Part0] or {}
			table.insert(fk.links[d.Part0], { to = d.Part1, offset = d.Part0.CFrame:ToObjectSpace(d.Part1.CFrame) })
		end
	end
	return fk
end
function Fk.solve(fk)
	local function walk(p)
		for _, l in fk.links[p] or {} do
			l.to.CFrame = if l.motor then p.CFrame * l.motor.C0 * l.motor.Transform * l.motor.C1:Inverse() else p.CFrame * l.offset
			walk(l.to)
		end
	end
	walk(fk.root)
end
return Fk
