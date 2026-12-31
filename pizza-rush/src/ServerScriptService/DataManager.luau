--!strict
-- Guardado de perfiles con bloqueo de sesión: un perfil solo puede estar abierto en un servidor,
-- así que salir y entrar rápido no duplica ni pierde monedas.
local DataStoreService = game:GetService("DataStoreService")
local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local RunService = game:GetService("RunService")
local Modules = ReplicatedStorage:WaitForChild("Modules")
local Net = require(Modules.Game.Net)
local Profile = require(Modules.Game.Profile)

local DataManager = {}

DataManager.STORE = "PizzaRush_Perfiles_v1"
DataManager.AUTOSAVE = 90
DataManager.LOCK_SECONDS = 300 -- un bloqueo sin renovar caduca (servidor caído)
local RETRIES = 5

type Session = { data: any, temporary: boolean, dirty: boolean, notify: boolean, saving: boolean, closed: boolean }
local sessions: { [Player]: Session } = {}
local store: any = nil
local STUDIO = RunService:IsStudio()
local jobId = if game.JobId ~= "" and not STUDIO then game.JobId else `studio-{math.random(1, 1e9)}`
DataManager.STUDIO_LIMIT = 6 -- en Studio no se espera más que esto por los datos

-- Motivo por el que en Studio no hay datos que esperar; nil si puede haberlos.
-- Un servidor de verdad siempre tiene GameId y nunca recibe estos errores: allí se reintenta.
local function hopeless(err: any): string?
	if not STUDIO then
		return nil
	end
	local text = string.lower(tostring(err))
	for _, sign in { "publish", "403", "studio access", "studioaccess", "not allowed", "forbidden" } do
		if string.find(text, sign, 1, true) then
			return tostring(err)
		end
	end
	return nil
end

local function getStore(): any
	if not store then
		store = DataStoreService:GetDataStore(DataManager.STORE)
	end
	return store
end

local function keyOf(player: Player): string
	return `jugador_{player.UserId}`
end

local function attempt(fn: () -> any): (boolean, any)
	local delayTime = 1
	local lastError
	for i = 1, RETRIES do
		local ok, result = pcall(fn)
		if ok then
			return true, result
		end
		lastError = result
		if hopeless(result) then
			break -- reintentar no arregla un lugar sin publicar ni un permiso apagado
		end
		if i < RETRIES then
			task.wait(delayTime)
			delayTime = math.min(delayTime * 2, 8)
		end
	end
	return false, lastError
end

-- Sin DataStore se juega con un perfil temporal que nunca se guarda: jamás se pisan datos reales
-- con un perfil vacío.
local function temporary(player: Player, reason: string): any
	warn(`[Datos] {player.UserId} juega con datos temporales: {reason}`)
	local session: Session = { data = Profile.reconcile(nil), temporary = true, dirty = false, notify = true, saving = false, closed = false }
	sessions[player] = session
	player:SetAttribute("TemporaryData", true)
	return session.data
end

local load: (Player) -> any?

-- Abre el perfil. Devuelve nil si el jugador se fue o si otro servidor lo tiene abierto.
function DataManager.open(player: Player): any?
	if sessions[player] then
		return sessions[player].data
	end
	if not STUDIO then
		return load(player)
	end
	if game.GameId == 0 then
		return temporary(player, "el lugar no está publicado")
	end
	-- En Studio nunca se deja la pantalla de carga puesta: pasado el límite se sigue con temporales
	task.spawn(load, player)
	local limit = os.clock() + DataManager.STUDIO_LIMIT
	while player.Parent and not sessions[player] and os.clock() < limit do
		task.wait(0.1)
	end
	if player.Parent and not sessions[player] then
		return temporary(player, "Roblox no contesta")
	end
	return DataManager.get(player)
end

local function unlock(player: Player)
	attempt(function()
		return getStore():UpdateAsync(keyOf(player), function(saved: any)
			if type(saved) == "table" and saved.lock and saved.lock.job == jobId then
				saved.lock = nil
			end
			return saved
		end)
	end)
end

function load(player: Player): any?
	local deadline = os.clock() + 45
	local busy = false
	while player.Parent and os.clock() < deadline do
		busy = false
		local ok, result = attempt(function()
			return getStore():UpdateAsync(keyOf(player), function(saved: any)
				saved = if type(saved) == "table" then saved else {}
				local lock = saved.lock
				if type(lock) == "table" and lock.job ~= jobId and not (STUDIO and string.sub(tostring(lock.job), 1, 7) == "studio-") and os.time() - (lock.at or 0) < DataManager.LOCK_SECONDS then
					busy = true
					return nil -- no se escribe nada
				end
				busy = false
				saved.lock = { job = jobId, at = os.time() }
				return saved
			end)
		end)
		-- Se fue, o en Studio ya se decidió seguir con datos temporales: se suelta el bloqueo
		if not player.Parent or sessions[player] then
			if ok and not busy then
				unlock(player)
			end
			return DataManager.get(player)
		end
		if not ok then
			return temporary(player, tostring(result))
		end
		if not busy then
			local session: Session = { data = Profile.reconcile(result.data), temporary = false, dirty = true, notify = true, saving = false, closed = false }
			sessions[player] = session
			return session.data
		end
		task.wait(5)
	end
	if player.Parent then
		player:Kick("Tu partida sigue abierta en otro servidor. Espera un minuto y vuelve a entrar.")
	end
	return nil
end

function DataManager.get(player: Player): any?
	local s = sessions[player]
	return s and s.data
end

function DataManager.isTemporary(player: Player): boolean
	local s = sessions[player]
	return s ~= nil and s.temporary
end

-- Hay que llamarla tras cambiar el perfil: marca para guardar y avisa al cliente
function DataManager.touch(player: Player)
	local s = sessions[player]
	if s then
		s.dirty = true
		s.notify = true
	end
end

-- Copia que ve el cliente (sin datos internos)
function DataManager.view(player: Player): any?
	local data = DataManager.get(player)
	if not data then
		return nil
	end
	local out = table.clone(data)
	out.txn = nil
	-- Solo viaja la casa en la que está (o la principal): las demás se piden al entrar
	local house = (player:GetAttribute("HomeId") or data.home) :: string
	out.homes = { [house] = data.homes[house] }
	out.temporary = DataManager.isTemporary(player)
	return out
end

function DataManager.save(player: Player, release: boolean?): boolean
	local s = sessions[player]
	if not s or s.temporary then
		return false
	end
	while s.saving do
		task.wait(0.1)
	end
	if s.closed or (not s.dirty and not release) then
		return true
	end
	s.saving = true
	s.dirty = false
	local lost = false
	local ok, err = attempt(function()
		return getStore():UpdateAsync(keyOf(player), function(saved: any)
			saved = if type(saved) == "table" then saved else {}
			lost = type(saved.lock) == "table" and saved.lock.job ~= jobId
			if lost then
				return nil
			end
			saved.data = s.data
			saved.lock = if release then nil else { job = jobId, at = os.time() }
			return saved
		end)
	end)
	s.saving = false
	if not ok then
		s.dirty = true
		warn(`[Datos] No se pudo guardar a {player.UserId}: {tostring(err)}`)
	elseif lost then
		-- Otro servidor tomó el perfil: seguir aquí duplicaría monedas
		s.temporary = true
		player:Kick("Tu perfil se ha abierto en otro servidor.")
	elseif release then
		s.closed = true
	end
	return ok and not lost
end

function DataManager.close(player: Player)
	if sessions[player] then
		DataManager.save(player, true)
		sessions[player] = nil
	end
end

function DataManager.start()
	-- Autoguardado escalonado; también renueva el bloqueo
	task.spawn(function()
		while true do
			task.wait(DataManager.AUTOSAVE)
			for player, s in table.clone(sessions) do
				s.dirty = true
				task.spawn(function()
					DataManager.save(player)
				end)
				task.wait(0.3)
			end
		end
	end)
	-- Avisos al cliente agrupados
	RunService.Heartbeat:Connect(function()
		for player, s in sessions do
			if s.notify and player:GetAttribute("Ready") then
				s.notify = false
				Net.event("Profile"):FireClient(player, DataManager.view(player))
			end
		end
	end)
	game:BindToClose(function()
		local pending = 0
		for player in table.clone(sessions) do
			pending += 1
			task.spawn(function()
				DataManager.close(player)
				pending -= 1
			end)
		end
		local limit = os.clock() + 25
		while pending > 0 and os.clock() < limit do
			task.wait(0.1)
		end
	end)
	Players.PlayerRemoving:Connect(function(player)
		-- Los demás gestores liquidan antes (ver Main)
		task.defer(DataManager.close, player)
	end)
end

return DataManager
