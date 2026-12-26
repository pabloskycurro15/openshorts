--!strict
-- Reproducción de efectos, bucles y música, con volúmenes de los ajustes del jugador
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local SoundService = game:GetService("SoundService")
local TweenService = game:GetService("TweenService")
local AssetIds = require(ReplicatedStorage:WaitForChild("Modules").Game.AssetIds)
local ClientState = require(script.Parent.ClientState)

local SoundController = {}

local groups: { [string]: SoundGroup } = {}
local function group(name: string): SoundGroup
	local g = groups[name]
	if not g then
		g = Instance.new("SoundGroup")
		g.Name = "PizzaRush_" .. name
		g.Volume = if name == "music" then 0.5 else 0.8
		g.Parent = SoundService
		groups[name] = g
	end
	return g
end

-- Crea un sonido del catálogo dentro de `parent`; nil si no hay ningún recurso disponible
function SoundController.create(name: string, parent: Instance): Sound?
	local info = AssetIds.SOUNDS[name]
	assert(info, `sonido desconocido: {name}`)
	local id = if info.id ~= "" then info.id else info.fallback
	if id == "" then
		return nil
	end
	local s = Instance.new("Sound")
	s.Name = name
	s.SoundId = id
	s.Volume = info.volume
	s.Looped = info.loop == true
	-- El tono solo se retoca en el recurso provisional: el audio propio ya viene afinado
	s.PlaybackSpeed = if info.id ~= "" then 1 else info.speed or 1
	s.RollOffMode = Enum.RollOffMode.InverseTapered
	s.RollOffMinDistance = 14
	s.RollOffMaxDistance = 220
	s.SoundGroup = group(info.group or "effects")
	s.Parent = parent
	return s
end

-- Tono base de un bucle, sobre el que se modula (motores)
function SoundController.basePitch(name: string): number
	local info = AssetIds.SOUNDS[name]
	return if info.id ~= "" then 1 else info.speed or 1
end

-- Efecto suelto. Sin `parent` suena en la interfaz.
function SoundController.play(name: string, parent: Instance?, pitch: number?)
	local s = SoundController.create(name, parent or SoundService)
	if s then
		if pitch then
			s.PlaybackSpeed *= pitch
		end
		s.Ended:Once(function()
			s:Destroy()
		end)
		task.delay(8, function()
			s:Destroy()
		end)
		s:Play()
	end
end

local current: Sound? = nil
local currentName = ""
function SoundController.music(name: string)
	if name == currentName then
		return
	end
	currentName = name
	if current then
		local old = current
		TweenService:Create(old, TweenInfo.new(1.2), { Volume = 0 }):Play()
		task.delay(1.3, function()
			old:Destroy()
		end)
		current = nil
	end
	if name ~= "" then
		local s = SoundController.create(name, SoundService)
		if s then
			local volume = s.Volume
			s.Volume = 0
			s:Play()
			TweenService:Create(s, TweenInfo.new(1.6), { Volume = volume }):Play()
			current = s
		end
	end
end

function SoundController.applySettings()
	group("music").Volume = ClientState.setting("music") or 0.5
	group("effects").Volume = ClientState.setting("effects") or 0.8
end

function SoundController.start()
	SoundController.applySettings()
	ClientState.profileChanged:connect(SoundController.applySettings)
end

return SoundController
