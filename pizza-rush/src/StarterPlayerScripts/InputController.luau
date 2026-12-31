--!strict
-- Entrada unificada: teclado, mando y táctil acaban en los mismos valores y acciones
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local UserInputService = game:GetService("UserInputService")
local Signal = require(ReplicatedStorage:WaitForChild("Modules").Util.Signal)
local ClientState = require(script.Parent.ClientState)

local InputController = {}

InputController.touch = { throttle = 0, steer = 0, drift = false, jump = false, wheelie = false } -- lo rellena MobileControls
InputController.action = Signal.new() -- (nombre)

local KEYS: { [Enum.KeyCode]: string } = {
	[Enum.KeyCode.E] = "interact",
	[Enum.KeyCode.F] = "mount",
	[Enum.KeyCode.R] = "recover",
	[Enum.KeyCode.H] = "horn",
	[Enum.KeyCode.C] = "camera",
	[Enum.KeyCode.M] = "map",
	[Enum.KeyCode.P] = "pause",
	[Enum.KeyCode.Tab] = "orders",
	[Enum.KeyCode.ButtonX] = "interact",
	[Enum.KeyCode.ButtonY] = "mount",
	[Enum.KeyCode.ButtonB] = "horn",
	[Enum.KeyCode.DPadUp] = "camera",
	[Enum.KeyCode.DPadDown] = "recover",
	[Enum.KeyCode.ButtonSelect] = "map",
	[Enum.KeyCode.DPadRight] = "pause",
}

local function down(...: Enum.KeyCode): boolean
	for _, key in { ... } do
		if UserInputService:IsKeyDown(key) then
			return true
		end
	end
	return false
end

-- Espacio salta y, en el aire, da el giro; Mayús derrapa; Q levanta la rueda
function InputController.read(): { throttle: number, steer: number, drift: boolean, jump: boolean, wheelie: boolean }
	if ClientState.modal or UserInputService:GetFocusedTextBox() then
		return { throttle = 0, steer = 0, drift = false, jump = false, wheelie = false }
	end
	local K = Enum.KeyCode
	local throttle = (if down(K.W, K.Up) then 1 else 0) - (if down(K.S, K.Down) then 1 else 0)
	local steer = (if down(K.D, K.Right) then 1 else 0) - (if down(K.A, K.Left) then 1 else 0)
	local drift, jump, wheelie = down(K.LeftShift, K.RightShift), down(K.Space), down(K.Q)
	for _, pad in UserInputService:GetConnectedGamepads() do
		for _, state in UserInputService:GetGamepadState(pad) do
			if state.KeyCode == K.ButtonR2 then
				throttle += state.Position.Z
			elseif state.KeyCode == K.ButtonL2 then
				throttle -= state.Position.Z
			elseif state.KeyCode == K.Thumbstick1 and math.abs(state.Position.X) > 0.15 then
				steer += state.Position.X
			end
		end
		drift = drift or UserInputService:IsGamepadButtonDown(pad, K.ButtonR1)
		jump = jump or UserInputService:IsGamepadButtonDown(pad, K.ButtonA)
		wheelie = wheelie or UserInputService:IsGamepadButtonDown(pad, K.ButtonL1)
	end
	local t = InputController.touch
	return {
		throttle = math.clamp(throttle + t.throttle, -1, 1),
		steer = math.clamp(steer + t.steer, -1, 1),
		drift = drift or t.drift,
		jump = jump or t.jump,
		wheelie = wheelie or t.wheelie,
	}
end

function InputController.start()
	UserInputService.InputBegan:Connect(function(input, processed)
		if processed then
			return
		end
		local name = KEYS[input.KeyCode]
		if name then
			InputController.action:fire(name)
		end
	end)
end

return InputController
