--!strict
-- Datos que comparten los controladores y las pantallas del cliente
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local Signal = require(ReplicatedStorage:WaitForChild("Modules").Util.Signal)

local ClientState = {}

ClientState.profile = nil :: any
ClientState.profileChanged = Signal.new()
ClientState.order = nil :: any
ClientState.orderChanged = Signal.new()
ClientState.shift = nil :: any -- «tus pedidos»: lista de pizzas del turno
ClientState.shiftChanged = Signal.new()
ClientState.screen = "loading" -- loading | creator | menu | garage | shop | home | city
ClientState.screenChanged = Signal.new()
ClientState.toast = Signal.new() -- (texto, tipo)
ClientState.action = nil :: any -- acción contextual disponible { id, label, run }
ClientState.actionChanged = Signal.new()
ClientState.modal = nil :: string? -- pausa, mapa... mientras haya una, no se conduce

function ClientState.setting(name: string): any
	local p = ClientState.profile
	return p and p.settings[name]
end

function ClientState.setScreen(name: string)
	if ClientState.screen ~= name then
		ClientState.screen = name
		ClientState.screenChanged:fire(name)
	end
end

return ClientState
