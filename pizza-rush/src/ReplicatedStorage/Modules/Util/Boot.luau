--!strict
-- Arranque por pasos: si uno falla, el resto sigue y el motivo queda a la vista en lugar de dejar
-- al jugador para siempre en la pantalla de carga.
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local RunService = game:GetService("RunService")

local Boot = {}
Boot.failures = {} :: { string }

function Boot.step(name: string, fn: () -> ()): boolean
	local ok, err = (xpcall :: any)(fn, function(e)
		return debug.traceback(tostring(e), 2)
	end)
	if not ok then
		local text = `{name}: {err}`
		table.insert(Boot.failures, text)
		warn(`[Arranque] Falla {text}`)
		if RunService:IsServer() then
			-- El cliente lo enseña en Studio
			ReplicatedStorage:SetAttribute("ServerFailure", string.sub(Boot.failures[1], 1, 400))
		end
	end
	return ok
end

return Boot
