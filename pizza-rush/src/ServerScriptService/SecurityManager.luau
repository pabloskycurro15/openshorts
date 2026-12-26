--!strict
-- Puerta única de entrada para lo que mandan los clientes: tipos, límites de frecuencia y
-- vigilancia de desplazamientos imposibles.
local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local Modules = ReplicatedStorage:WaitForChild("Modules")
local Config = require(Modules.Game.Config)
local Net = require(Modules.Game.Net)

local SecurityManager = {}

type Bucket = { tokens: number, at: number }
local buckets: { [Player]: { [string]: Bucket } } = {}
local strikes: { [Player]: number } = {}

SecurityManager.MAX_STRIKES = 40

function SecurityManager.strike(player: Player, amount: number, reason: string)
	strikes[player] = (strikes[player] or 0) + amount
	if strikes[player] >= SecurityManager.MAX_STRIKES then
		warn(`[Seguridad] {player.UserId} expulsado: {reason}`)
		player:Kick("Se ha detectado una actividad no permitida. Vuelve a entrar para seguir repartiendo.")
	end
end

-- Cubo de fichas por jugador y remoto
function SecurityManager.allow(player: Player, name: string, rate: number, burst: number): boolean
	local set = buckets[player]
	if not set then
		set = {}
		buckets[player] = set
	end
	local now = os.clock()
	local b = set[name]
	if not b then
		b = { tokens = burst, at = now }
		set[name] = b
	end
	b.tokens = math.min(burst, b.tokens + (now - b.at) * rate)
	b.at = now
	if b.tokens < 1 then
		SecurityManager.strike(player, 0.25, `exceso de mensajes {name}`)
		return false
	end
	b.tokens -= 1
	return true
end

export type Check = (any) -> boolean
local checks: { [string]: Check } = {
	id = function(v)
		return type(v) == "string" and #v > 0 and #v <= 40
	end,
	int = function(v)
		return type(v) == "number" and v == v and v % 1 == 0 and math.abs(v) < 1e6
	end,
	number = function(v)
		return type(v) == "number" and v == v and math.abs(v) < 1e6
	end,
	bool = function(v)
		return type(v) == "boolean"
	end,
	table = function(v)
		return type(v) == "table"
	end,
	any = function()
		return true
	end,
}

local function validate(types: { string }, args: { any }): boolean
	for i, t in types do
		if not checks[t](args[i]) then
			return false
		end
	end
	return true
end

function SecurityManager.on(name: string, types: { string }, rate: number, burst: number, handler: (Player, ...any) -> ())
	Net.event(name).OnServerEvent:Connect(function(player: Player, ...: any)
		if not SecurityManager.allow(player, name, rate, burst) then
			return
		end
		local args = { ... }
		if not validate(types, args) then
			SecurityManager.strike(player, 4, `argumentos no válidos en {name}`)
			return
		end
		handler(player, table.unpack(args, 1, #types))
	end)
end

function SecurityManager.serve(name: string, types: { string }, rate: number, burst: number, handler: (Player, ...any) -> ...any)
	Net.func(name).OnServerInvoke = function(player: Player, ...: any): ...any
		if not SecurityManager.allow(player, name, rate, burst) then
			return false, "Demasiado rápido, espera un momento"
		end
		local args = { ... }
		if not validate(types, args) then
			SecurityManager.strike(player, 4, `argumentos no válidos en {name}`)
			return false, "Petición no válida"
		end
		return handler(player, table.unpack(args, 1, #types))
	end
end

------------------------------------------------------------------ movimiento
type Track = { good: CFrame, at: number, strikes: number, graceUntil: number }
local tracks: { [Player]: Track } = {}

-- El servidor llama a esto justo después de mover él mismo a un jugador
function SecurityManager.allowTeleport(player: Player, cf: CFrame)
	tracks[player] = { good = cf, at = os.clock(), strikes = 0, graceUntil = os.clock() + 1.5 }
end

SecurityManager.MAX_SPEED = Config.MAX_TRAVEL_SPEED * 1.25

-- Devuelve true si la posición es creíble. Tras tres muestras imposibles seguidas, false.
function SecurityManager.checkMovement(player: Player, cf: CFrame): (boolean, CFrame?)
	local now = os.clock()
	local t = tracks[player]
	if not t then
		tracks[player] = { good = cf, at = now, strikes = 0, graceUntil = 0 }
		return true, nil
	end
	local dt = now - t.at
	local d = cf.Position - t.good.Position
	local horizontal = Vector3.new(d.X, 0, d.Z).Magnitude
	if now < t.graceUntil or horizontal <= SecurityManager.MAX_SPEED * dt + 25 then
		t.good, t.at, t.strikes = cf, now, 0
		return true, nil
	end
	t.strikes += 1
	if t.strikes >= 3 then
		local back = t.good
		t.at, t.strikes = now, 0
		SecurityManager.strike(player, 6, "desplazamiento imposible")
		return false, back
	end
	return true, nil
end

Players.PlayerRemoving:Connect(function(player)
	buckets[player], strikes[player], tracks[player] = nil, nil, nil
end)

return SecurityManager
