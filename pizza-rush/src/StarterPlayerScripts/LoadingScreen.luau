--!strict
-- Aviso de carga: dice qué se está esperando y, en Studio, qué ha fallado. No depende del resto de
-- la interfaz a propósito: tiene que verse aunque lo demás no arranque.
local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local RunService = game:GetService("RunService")
local Boot = require(ReplicatedStorage:WaitForChild("Modules"):WaitForChild("Util"):WaitForChild("Boot"))

local LoadingScreen = {}
LoadingScreen.SLOW = 12 -- segundos a partir de los cuales se explica la espera

local gui: ScreenGui? = nil
local label: TextLabel, detail: TextLabel
local message = "Cargando la ciudad"

local function text(y: number, height: number, size: number, bold: boolean, parent: Instance): TextLabel
	local t = Instance.new("TextLabel")
	t.AnchorPoint = Vector2.new(0.5, 1)
	t.Position = UDim2.new(0.5, 0, 1, y)
	t.Size = UDim2.new(0.9, 0, 0, height)
	t.BackgroundTransparency = 1
	t.TextColor3 = Color3.fromRGB(255, 244, 222)
	t.TextStrokeTransparency = 0.3
	t.TextSize = size
	t.TextWrapped = true
	t.FontFace = Font.fromEnum(if bold then Enum.Font.GothamBlack else Enum.Font.GothamMedium)
	t.Text = ""
	t.Parent = parent
	return t
end

function LoadingScreen.say(what: string)
	message = what
end

-- Lo que ha fallado, contando al servidor
function LoadingScreen.failure(): string?
	return Boot.failures[1] or ReplicatedStorage:GetAttribute("ServerFailure") :: string?
end

function LoadingScreen.show()
	local g = Instance.new("ScreenGui")
	g.Name = "Loading"
	g.DisplayOrder = 60
	g.ResetOnSpawn = false
	g.IgnoreGuiInset = true
	label = text(-70, 44, 32, true, g)
	detail = text(-14, 54, 16, false, g)
	g.Parent = Players.LocalPlayer:WaitForChild("PlayerGui")
	gui = g
	local began = os.clock()
	task.spawn(function()
		while gui == g do
			local waited = os.clock() - began
			label.Text = message .. string.rep(".", math.floor(waited * 2) % 4)
			local failure = LoadingScreen.failure()
			if failure and RunService:IsStudio() then
				detail.TextColor3 = Color3.fromRGB(255, 120, 100)
				detail.Text = failure
			elseif waited > LoadingScreen.SLOW then
				detail.Text = "Está tardando más de lo normal. Si no avanza, sal y vuelve a entrar."
			end
			task.wait(0.25)
		end
	end)
end

function LoadingScreen.hide()
	if gui then
		gui:Destroy()
		gui = nil
	end
end

return LoadingScreen
