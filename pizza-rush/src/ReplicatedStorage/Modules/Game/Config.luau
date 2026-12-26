--!strict
-- Reglas y números del juego en un solo sitio.
local Config = {}

Config.MAX_PLAYERS = 12
Config.MATCH_SECONDS = 8 * 60
Config.COUNTDOWN_SECONDS = 15
Config.READY_SECONDS = 4
Config.RESULTS_SECONDS = 14
Config.VOTING_SECONDS = 14

-- Interacción
Config.MOUNT_DISTANCE = 13
Config.PICKUP_DISTANCE = 15
Config.BELL_DISTANCE = 13
Config.DOOR_DISTANCE = 13
Config.RECOVER_COOLDOWN = 4
Config.HORN_COOLDOWN = 0.6
Config.TEST_SECONDS = 60 -- prueba de moto desde el garaje

-- Pedidos: la distancia es la de la ruta por carretera, en studs
Config.ORDERS = {
	near = { label = "Cercano", coins = 50, points = 100, min = 150, max = 850, weight = 34 },
	normal = { label = "Normal", coins = 100, points = 160, min = 850, max = 1500, weight = 38 },
	far = { label = "Lejano", coins = 175, points = 260, min = 1500, max = 3000, weight = 18 },
	special = { label = "Especial", coins = 250, points = 360, min = 1100, max = 3000, weight = 10 },
} :: { [string]: { label: string, coins: number, points: number, min: number, max: number, weight: number } }
-- Tiempo de los pedidos con límite (especiales y urgentes): holgado conduciendo bien
Config.TIMED_SPEED = 34
Config.TIMED_EXTRA = 25
Config.URGENT_BONUS = 0.5
Config.GOLDEN_CHANCE = 0.05
Config.GOLDEN_MULT = 3
Config.STREAK_STEP = 0.1
Config.STREAK_MAX = 0.5
Config.STUNT_POINTS_CAP = 60 -- por reparto: las entregas mandan siempre en la clasificación
-- Ningún trayecto legítimo puede durar menos que la línea recta a esta velocidad
Config.MAX_TRAVEL_SPEED = 150

-- Mundo
Config.DAY_SECONDS = 12 * 60 -- un día completo del juego
Config.TRAFFIC_CARS = 150

return Config
