--!strict
-- Semáforos como función pura de la hora del servidor: coches y luces siempre coinciden.
local Signals = {}

Signals.GREEN, Signals.AMBER, Signals.CLEAR = 12, 2.5, 1
Signals.HALF = Signals.GREEN + Signals.AMBER + Signals.CLEAR
Signals.CYCLE = Signals.HALF * 2

-- group 1 = accesos este-oeste, 2 = norte-sur
function Signals.color(nodeId: number, group: number, t: number): string
	local at = (t + nodeId * 7.3) % Signals.CYCLE
	if group == 2 then
		at = (at + Signals.HALF) % Signals.CYCLE
	end
	return if at < Signals.GREEN then "green" elseif at < Signals.GREEN + Signals.AMBER then "amber" else "red"
end

function Signals.group(dir: Vector3): number
	return if math.abs(dir.X) > math.abs(dir.Z) then 1 else 2
end

return Signals
