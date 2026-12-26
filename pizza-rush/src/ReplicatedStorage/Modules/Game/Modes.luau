--!strict
-- Mapas y modos que se votan al acabar cada partida. Todos usan la misma ciudad: cambian la zona
-- de reparto, la hora, el tiempo, el tráfico y las reglas de los pedidos.
local Modes = {}

export type Mode = {
	id: string, name: string, icon: string, description: string, hour: number, weather: string?, traffic: number,
	weights: { [string]: number }?, districts: { string }?, urgent: number, golden: number, stunt: number, events: number,
}

Modes.LIST = {
	{ id = "clasico", name = "Ciudad completa", icon = "🍕", description = "Toda la ciudad, pedidos de todo tipo.", hour = 9, traffic = 1, urgent = 0.12, golden = 0.05, stunt = 1, events = 1 },
	{ id = "neon", name = "Hora punta neón", icon = "🌃", description = "Noche cerrada, neones y mucho tráfico.", hour = 20.5, traffic = 1.35, urgent = 0.2, golden = 0.05, stunt = 1, events = 1.3 },
	{ id = "tormenta", name = "Tormenta", icon = "⛈️", description = "Lluvia y asfalto resbaladizo. Más urgentes.", hour = 16, weather = "storm", traffic = 0.85, urgent = 0.35, golden = 0.06, stunt = 1, events = 1 },
	{ id = "rampas", name = "Fiesta de rampas", icon = "🏁", description = "Las acrobacias puntúan el doble y hay menos coches.", hour = 11, traffic = 0.55, urgent = 0.1, golden = 0.05, stunt = 2, events = 0.7 },
	{ id = "largo", name = "Gran reparto", icon = "🛣️", description = "Pedidos lejanos y especiales por toda la ciudad.", hour = 7, traffic = 0.9, weights = { near = 8, normal = 32, far = 40, special = 20 }, urgent = 0.05, golden = 0.06, stunt = 1, events = 1 },
	{ id = "costa", name = "Ruta de la costa", icon = "🏖️", description = "Solo playa y distrito comercial al atardecer.", hour = 17.5, traffic = 1, districts = { "beach", "commercial" }, urgent = 0.15, golden = 0.05, stunt = 1, events = 1 },
	{ id = "sierra", name = "Sierra y barrio", icon = "⛰️", description = "Curvas de montaña y calles residenciales con niebla.", hour = 6.5, weather = "fog", traffic = 0.8, districts = { "mountain", "residential" }, urgent = 0.1, golden = 0.05, stunt = 1, events = 0.8 },
	{ id = "dorada", name = "Fiebre dorada", icon = "✨", description = "Una de cada cuatro pizzas es dorada.", hour = 13, traffic = 1.1, urgent = 0.1, golden = 0.25, stunt = 1, events = 1.2 },
} :: { Mode }

local byId: { [string]: Mode } = {}
for _, m in Modes.LIST do
	byId[m.id] = m
end
Modes.byId = byId

-- Opciones de la votación: distintas entre sí y sin repetir el modo recién jugado
function Modes.options(current: string, count: number, random: () -> number): { string }
	local pool = {}
	for _, m in Modes.LIST do
		if m.id ~= current then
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
