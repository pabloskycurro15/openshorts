--!strict
-- Misiones diarias, logros y recompensas de conexión. Funciones puras sobre el perfil.
local Rng = require(script.Parent.Parent.Util.Rng)

local Progress = {}

export type Goal = { id: string, name: string, stat: string, goal: number, coins: number, best: boolean? }

-- Estadísticas que guardan el mejor valor en vez de sumar
local BEST = { bestStreak = true, districts = true, wheelie = true }

Progress.MISSIONS = {
	{ id = "deliver3", name = "Entrega 3 pizzas", stat = "deliveries", goal = 3, coins = 200 },
	{ id = "deliver8", name = "Entrega 8 pizzas", stat = "deliveries", goal = 8, coins = 450 },
	{ id = "far1", name = "Completa 1 pedido lejano", stat = "far", goal = 1, coins = 250 },
	{ id = "special1", name = "Completa un pedido especial a tiempo", stat = "special", goal = 1, coins = 300 },
	{ id = "urgent1", name = "Llega a tiempo a 1 pedido con prisa", stat = "urgent", goal = 1, coins = 250 },
	{ id = "tip3", name = "Consigue 3 propinas", stat = "tips", goal = 3, coins = 300 },
	{ id = "jump8", name = "Suma 8 segundos en el aire", stat = "airTime", goal = 8, coins = 250 },
	{ id = "spin2", name = "Haz 2 giros o mortales en el aire", stat = "flips", goal = 2, coins = 300 },
	{ id = "drift3", name = "Consigue 3 turbos derrapando", stat = "drifts", goal = 3, coins = 200 },
	{ id = "wheelie3", name = "Aguanta un caballito 3 segundos", stat = "wheelie", goal = 3, coins = 250, best = true },
	{ id = "km8", name = "Recorre 8.000 studs repartiendo", stat = "distance", goal = 8000, coins = 200 },
	{ id = "streak3", name = "Racha de 3 entregas a tiempo", stat = "bestStreak", goal = 3, coins = 350, best = true },
	{ id = "match1", name = "Termina 1 partida", stat = "matches", goal = 1, coins = 250 },
	{ id = "deco3", name = "Coloca 3 muebles en tu casa", stat = "furniture", goal = 3, coins = 250 },
} :: { Goal }

Progress.ACHIEVEMENTS = {
	{ id = "primera", name = "Primera pizza", stat = "deliveries", goal = 1, coins = 200 },
	{ id = "turno", name = "Primer turno completo", stat = "shifts", goal = 1, coins = 500 },
	{ id = "repartidor", name = "Repartidor de barrio (15 entregas)", stat = "deliveries", goal = 15, coins = 800 },
	{ id = "veterano", name = "Veterano (60 entregas)", stat = "deliveries", goal = 60, coins = 2500 },
	{ id = "leyenda", name = "Leyenda (150 entregas) · desbloquea Golden Rush", stat = "deliveries", goal = 150, coins = 8000 },
	{ id = "campeon", name = "Gana una partida con rivales", stat = "wins", goal = 1, coins = 800 },
	{ id = "dinastia", name = "Gana 5 partidas con rivales", stat = "wins", goal = 5, coins = 3000 },
	{ id = "acrobata", name = "10 giros o mortales", stat = "flips", goal = 10, coins = 800 },
	{ id = "volador", name = "Un minuto en el aire", stat = "airTime", goal = 60, coins = 1000 },
	{ id = "caballito", name = "Caballito de 6 segundos", stat = "wheelie", goal = 6, coins = 900, best = true },
	{ id = "dorada", name = "Entrega una pizza dorada", stat = "golden", goal = 1, coins = 600 },
	{ id = "simpatico", name = "25 propinas", stat = "tips", goal = 25, coins = 1200 },
	{ id = "imparable", name = "Racha de 6 entregas a tiempo", stat = "bestStreak", goal = 6, coins = 1200, best = true },
	{ id = "viajero", name = "Reparte en 6 zonas distintas", stat = "districts", goal = 6, coins = 1000, best = true },
	{ id = "explorador", name = "Reparte en 10 zonas distintas", stat = "districts", goal = 10, coins = 3000, best = true },
	{ id = "decorador", name = "Coloca 25 muebles", stat = "furniture", goal = 25, coins = 1500 },
} :: { Goal }

Progress.DAILY = { 150, 250, 400, 600, 900, 1300, 2000 }

local missionById: { [string]: Goal } = {}
for _, m in Progress.MISSIONS do
	missionById[m.id] = m
end
Progress.missionById = missionById
local achievementById: { [string]: Goal } = {}
for _, a in Progress.ACHIEVEMENTS do
	achievementById[a.id] = a
end
Progress.achievementById = achievementById

function Progress.day(unixTime: number): number
	return math.floor(unixTime / 86400)
end

-- Tres misiones por día y jugador; al cambiar el día se renuevan
function Progress.refreshMissions(profile: any, day: number, userId: number): boolean
	if profile.missions.day == day then
		return false
	end
	local rng = Rng.new(day * 7919 + userId % 100003)
	local pool = rng:shuffle(table.clone(Progress.MISSIONS))
	profile.missions = { day = day, list = {} }
	for i = 1, 3 do
		table.insert(profile.missions.list, { id = pool[i].id, value = 0, claimed = false })
	end
	return true
end

-- Suma un avance a estadísticas y misiones. Devuelve lo que acaba de completarse.
function Progress.bump(profile: any, stat: string, amount: number): { Goal }
	local done: { Goal } = {}
	local before = profile.stats[stat] or 0
	local best = (BEST :: any)[stat] == true
	local after = if best then math.max(before, amount) else before + amount
	profile.stats[stat] = after
	for _, a in Progress.ACHIEVEMENTS do
		if a.stat == stat and before < a.goal and after >= a.goal then
			table.insert(done, a)
		end
	end
	for _, m in profile.missions.list do
		local goal = missionById[m.id]
		if goal and goal.stat == stat then
			local old = m.value
			m.value = math.min(if best then math.max(old, amount) else old + amount, goal.goal)
			if old < goal.goal and m.value >= goal.goal then
				table.insert(done, goal)
			end
		end
	end
	return done
end

function Progress.achieved(profile: any, id: string): boolean
	local a = achievementById[id]
	return a ~= nil and (profile.stats[a.stat] or 0) >= a.goal
end

-- Recompensa diaria: días seguidos suben el premio; saltarse un día reinicia la cuenta
function Progress.dailyAvailable(profile: any, day: number): (boolean, number, number)
	local d = profile.daily
	if d.day == day then
		return false, d.streak, 0
	end
	local streak = if d.day == day - 1 then d.streak % #Progress.DAILY + 1 else 1
	return true, streak, Progress.DAILY[streak]
end

return Progress
