--!strict
-- Niveles de calidad. «auto» parte del dispositivo y baja o sube según los fotogramas reales.
local Lighting = game:GetService("Lighting")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local RunService = game:GetService("RunService")
local UserInputService = game:GetService("UserInputService")
local Modules = ReplicatedStorage:WaitForChild("Modules")
local RigAnimator = require(Modules.Character.RigAnimator)
local Signal = require(Modules.Util.Signal)
local ClientState = require(script.Parent.ClientState)

local QualityController = {}

export type Level = {
	name: string, cars: number, carBeams: boolean, shadows: boolean, lights: number, lightRange: number, rain: number, effects: boolean, rigs: number, reflections: boolean, arrows: number,
	detail: number, leaves: number, -- distancia a la que se ven las mallas detalladas y cantidad de hojas
}
local LEVELS: { [string]: Level } = {
	low = { name = "low", cars = 22, carBeams = false, shadows = false, lights = 16, lightRange = 240, rain = 140, effects = false, rigs = 120, reflections = false, arrows = 14, detail = 130, leaves = 0.4 },
	medium = { name = "medium", cars = 38, carBeams = false, shadows = true, lights = 40, lightRange = 360, rain = 320, effects = true, rigs = 190, reflections = true, arrows = 20, detail = 260, leaves = 0.75 },
	high = { name = "high", cars = 60, carBeams = true, shadows = true, lights = 80, lightRange = 480, rain = 620, effects = true, rigs = 260, reflections = true, arrows = 26, detail = 420, leaves = 1 },
}
QualityController.LEVELS = LEVELS
QualityController.changed = Signal.new()

local current = LEVELS.medium
local automatic = true

function QualityController.level(): Level
	return current
end

local function apply(name: string)
	local level = LEVELS[name]
	if current == level then
		return
	end
	current = level
	Lighting.GlobalShadows = level.shadows
	RigAnimator.maxDistance = level.rigs
	QualityController.changed:fire(level)
end

local ORDER = { "low", "medium", "high" }
-- Decide el siguiente nivel automático a partir de los fotogramas medios
function QualityController.decide(name: string, fps: number, stableFor: number): string
	local i = table.find(ORDER, name) or 2
	if fps < 32 and i > 1 then
		return ORDER[i - 1]
	elseif fps > 56 and stableFor > 25 and i < 3 then
		return ORDER[i + 1]
	end
	return name
end

function QualityController.start()
	local touch = UserInputService.TouchEnabled and not UserInputService.MouseEnabled
	current = LEVELS.high
	apply(if touch then "low" else "medium")
	local function settings()
		local q = ClientState.setting("quality") or "auto"
		automatic = q == "auto"
		if LEVELS[q] then
			apply(q)
		end
	end
	ClientState.profileChanged:connect(settings)
	local frames, since, stable, drops = 0, os.clock(), 0, 0
	RunService.PreRender:Connect(function()
		frames += 1
		local now = os.clock()
		if now - since >= 5 then
			local fps = frames / (now - since)
			frames, since = 0, now
			stable += 5
			if automatic then
				local nextLevel = QualityController.decide(current.name, fps, stable)
				-- Tras dos bajadas deja de intentar subir: evita oscilar
				local up = table.find(ORDER, nextLevel) :: number > table.find(ORDER, current.name) :: number
				if nextLevel ~= current.name and not (up and drops >= 2) then
					drops += if up then 0 else 1
					stable = 0
					apply(nextLevel)
				end
			end
		end
	end)
end

return QualityController
