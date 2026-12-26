--!strict
-- Misiones diarias, logros y recompensas de conexión. Funciones puras sobre el perfil.
local Rng = require(script.Parent.Parent.Util.Rng)

local Progress = {}

export type Goal = { id: string, name: string, stat: string, goal: number, coins: number, xp: number, best: boolean? }

-- `best` = cuenta el mejor valor en una sola partida, no la suma
Progress.MISSIONS = {
	{ id = "deliver5", name = "Entrega 5 pizzas", stat = "deliveries", goal = 5, coins = 150, xp = 80 },
	{ id = "deliver12", name = "Entrega 12 pizzas", stat = "deliveries", goal = 12, coins = 350, xp = 180 },
	{ id = "far2", name = "Completa 2 pedidos lejanos", stat = "far", goal = 2, coins = 250, xp = 120 },
	{ id = "special1", name = "Completa un pedido especial a tiempo", stat = "special", goal = 1, coins = 250, xp = 120 },
	{ id = "urgent2", name = "Llega a tiempo a 2 urgentes", stat = "urgent", goal = 2, coins = 250, xp = 120 },
	{ id = "jump15", name = "Suma 15 segundos en el aire", stat = "airTime", goal = 15, coins = 200, xp = 90 },
	{ id = "flip2", name = "Haz 2 mortales con la moto", stat = "flips", goal = 2, coins = 250, xp = 120 },
	{ id = "drift5", name = "Consigue 5 turbos derrapando", stat = "drifts", goal = 5, coins = 180, xp = 80 },
	{ id = "km10", name = "Recorre 20.000 studs repartiendo", stat = "distance", goal = 20000, coins = 200, xp = 90 },
	{ id = "streak4", name = "Racha de 4 entregas", stat = "bestStreak", goal = 4, coins = 300, xp = 150, best = true },
	{ id = "match2", name = "Termina 2 partidas", stat = "matches", goal = 2, coins = 200, xp = 100 },
} :: { Goal }

Progress.ACHIEVEMENTS = {
	{ id = "primera", name = "Primera pizza", stat = "deliveries", goal = 1, coins = 100, xp = 50 },
	{ id = "repartidor", name = "Repartidor de barrio (25 entregas)", stat = "deliveries", goal = 25, coins = 400, xp = 200 },
	{ id = "veterano", name = "Veterano (100 entregas)", stat = "deliveries", goal = 100, coins = 1200, xp = 600 },
	{ id = "leyenda", name = "Leyenda (500 entregas) · desbloquea Golden Rush", stat = "deliveries", goal = 500, coins = 5000, xp = 2000 },
	{ id = "campeon", name = "Gana una partida con rivales", stat = "wins", goal = 1, coins = 500, xp = 250 },
	{ id = "dinastia", name = "Gana 10 partidas con rivales", stat = "wins", goal = 10, coins = 2500, xp = 1000 },
	{ id = "acrobata", name = "10 mortales", stat = "flips", goal = 10, coins = 600, xp = 300 },
	{ id = "volador", name = "2 minutos en el aire", stat = "airTime", goal = 120, coins = 800, xp = 400 },
	{ id = "dorada", name = "Entrega una pizza dorada", stat = "golden", goal = 1, coins = 500, xp = 250 },
	{ id = "imparable", name = "Racha de 8 entregas", stat = "bestStreak", goal = 8, coins = 1000, xp = 500, best = true },
	{ id = "viajero", name = "Reparte en los 6 distritos", stat = "districts", goal = 6, coins = 600, xp = 300, best = true },
} :: { Goal }

Progress.DAILY = { 50, 75, 100, 150, 200, 300, 500 }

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
	local best = stat == "bestStreak" or stat == "districts"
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
			m.value = if best then math.max(old, amount) else math.min(old + amount, goal.goal)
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
