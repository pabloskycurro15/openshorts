--!strict
-- Tipos de partida que se votan. Comparten ciudad, pero cada uno cambia las reglas del turno de verdad.
local Config = require(script.Parent.Config)

local Modes = {}

export type Mode = {
	id: string, name: string, icon: string, description: string,
	rule: string, -- la regla que lo hace distinto, en una línea
	hour: number, weather: string?, traffic: number, weights: { [string]: number }?, districts: { string }?,
	urgent: number, golden: number, stunt: number, events: number,
	pizzas: number, -- pizzas del turno
	seconds: number, -- duración máxima de la partida
	orderSeconds: number, -- cronómetro de cada casa
	pay: number, -- multiplica lo que se cobra por el viaje
	endless: boolean?, -- sin turno cerrado: gana quien más entregue
	lives: number?, -- llegar tarde quita una vida
	teams: boolean?, -- dos equipos que suman pizzas
	same: boolean?, -- todos reparten en las mismas casas y en el mismo orden
	hot: boolean?, -- la paga baja mientras la pizza se enfría
	stuntCoins: number?, -- pepperones por cada punto de acrobacia
	players: number?, -- mínimo de jugadores para salir en la votación
}

local function mode(m: { [string]: any }): Mode
	local out: any = { traffic = 1, urgent = 0.12, golden = Config.GOLDEN_CHANCE, stunt = 1, events = 1, pizzas = Config.SHIFT_PIZZAS, seconds = 900, orderSeconds = Config.ORDER_SECONDS, pay = 1 }
	for k, v in m do
		out[k] = v
	end
	return out
end

Modes.LIST = {
	mode({ id = "clasico", name = "Turno clásico", icon = "🍕", hour = 9, description = "Diez pizzas por toda la ciudad. Acaba antes que nadie.", rule = "10 pizzas · 2 min por casa" }),
	mode({ id = "expres", name = "Turno exprés", icon = "⚡", hour = 12, description = "Solo cinco pizzas y todas cerca. Un sprint.", rule = "5 pizzas cercanas", pizzas = 5, seconds = 480, weights = { near = 70, normal = 30, far = 0, special = 0 } }),
	mode({ id = "contrarreloj", name = "Contrarreloj", icon = "⏱️", hour = 15, description = "El cronómetro corre más, pero el viaje se paga el doble.", rule = "75 s por casa · viaje x2", orderSeconds = 75, pay = 2, urgent = 0.25, weights = { near = 55, normal = 40, far = 0, special = 5 } }),
	mode({ id = "vidas", name = "Sin fallos", icon = "❤️", hour = 18, description = "Tres vidas. Cada pizza tarde quita una; sin vidas, se acabó el turno.", rule = "3 vidas · 90 s por casa", lives = 3, orderSeconds = 90, pay = 1.5 }),
	mode({ id = "equipos", name = "Rojos contra Verdes", icon = "🤝", hour = 11, description = "Pepperoni contra Albahaca: gana el equipo que más pizzas entregue.", rule = "Por equipos · premio para todos", teams = true, players = 2 }),
	mode({ id = "carrera", name = "Carrera de barrios", icon = "🏁", hour = 16.5, description = "Las mismas seis casas, en el mismo orden, para todos.", rule = "6 casas iguales para todos", same = true, pizzas = 6, seconds = 600, players = 2 }),
	mode({ id = "caliente", name = "Pizza ardiendo", icon = "🔥", hour = 13, description = "Recién salida se paga el triple. Cada segundo vale menos.", rule = "El viaje baja de x3 a x1", hot = true }),
	mode({ id = "acrobacias", name = "Fiesta de acrobacias", icon = "🤸", hour = 10.5, description = "Saltos, giros, caballitos y derrapes dan pepperones al momento.", rule = "Los trucos pagan", traffic = 0.55, stunt = 2, stuntCoins = 2, events = 0.7, pizzas = 8 }),
	mode({ id = "maraton", name = "Maratón sin fin", icon = "♾️", hour = 8, description = "Sin turno cerrado: ocho minutos para entregar todas las que puedas.", rule = "8 minutos · pizzas ilimitadas", endless = true, pizzas = 40, seconds = 480 }),
	mode({ id = "neon", name = "Hora punta neón", icon = "🌃", hour = 20.5, description = "Noche, neones y mucho tráfico. Se paga mejor.", rule = "Noche · viaje +30 %", traffic = 1.35, urgent = 0.2, events = 1.3, pay = 1.3 }),
	mode({ id = "tormenta", name = "Tormenta", icon = "⛈️", hour = 16, weather = "storm", description = "Asfalto mojado y rayos. El valiente cobra más.", rule = "Resbala · viaje +50 %", traffic = 0.85, urgent = 0.3, pay = 1.5, pizzas = 8 }),
	mode({ id = "dorada", name = "Fiebre dorada", icon = "✨", hour = 13, description = "Una de cada cuatro pizzas es dorada y se paga el triple.", rule = "Muchas pizzas doradas", traffic = 1.1, golden = 0.25, events = 1.2 }),
	mode({ id = "largo", name = "Gran reparto", icon = "🛣️", hour = 7, description = "Seis pedidos lejanos: carretera, autopista y zonas nuevas.", rule = "6 pedidos lejanos", weights = { near = 0, normal = 25, far = 50, special = 25 }, pizzas = 6, traffic = 0.9 }),
	mode({ id = "costa", name = "Ruta de la costa", icon = "🏖️", hour = 17.5, description = "Playa, puerto y tiendas al atardecer.", rule = "Solo zonas de costa", districts = { "beach", "commercial", "harbor" }, pizzas = 8 }),
	mode({ id = "sierra", name = "Sierra y bosque", icon = "⛰️", hour = 6.5, weather = "fog", description = "Curvas de montaña, bosque y niebla.", rule = "Solo sierra, bosque y barrio", districts = { "mountain", "forest", "residential" }, traffic = 0.8, events = 0.8, pizzas = 8, pay = 1.2 }),
} :: { Mode }

local byId: { [string]: Mode } = {}
for _, m in Modes.LIST do
	byId[m.id] = m
end
Modes.byId = byId

-- Opciones de la votación: distintas entre sí, sin repetir el modo recién jugado y jugables con los que hay
function Modes.options(current: string, count: number, random: () -> number, players: number?): { string }
	local pool = {}
	for _, m in Modes.LIST do
		if m.id ~= current and (players or 99) >= (m.players or 1) then
			table.insert(pool, m.id)
		end
	end
	for i = #pool, 2, -1 do
		local j = math.floor(random() * i) + 1
		pool[i], pool[j] = pool[j], pool[i]
	end
	return table.move(pool, 1, count, 1, {})
end

-- Gana la más votada; los empates (también sin votos) se sortean solo entre las empatadas
function Modes.winner(options: { string }, votes: { number }, random: () -> number): string
	local top = 0
	for i in options do
		top = math.max(top, votes[i] or 0)
	end
	local tied = {}
	for i, id in options do
		if (votes[i] or 0) == top then
			table.insert(tied, id)
		end
	end
	return tied[math.floor(random() * #tied) + 1]
end

return Modes
