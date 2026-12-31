--!strict
-- Reglas y números del juego en un solo sitio.
local Config = {}

-- Moneda del juego
Config.COIN = { one = "pepperón", many = "pepperones", icon = "🪙" }

Config.MAX_PLAYERS = 12
Config.SHIFT_PIZZAS = 10 -- pizzas de un turno normal
Config.ORDER_SECONDS = 120 -- cronómetro de cada casa
Config.FREE_SECONDS = 60 -- paseo libre cuando ya han acabado todos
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
Config.HOUSE_DISTANCE = 16 -- puerta de tu casa o de tu garaje
Config.TEST_SECONDS = 60 -- prueba de moto desde el garaje

-- Pedidos: `coins` es lo que se paga por el viaje, además del precio de la pizza.
-- La distancia es la de la ruta por carretera, en studs.
Config.ORDERS = {
	near = { label = "Cercano", coins = 50, points = 100, min = 150, max = 900, weight = 40 },
	normal = { label = "Normal", coins = 100, points = 160, min = 900, max = 1700, weight = 38 },
	far = { label = "Lejano", coins = 175, points = 260, min = 1700, max = 3400, weight = 14 },
	special = { label = "Especial", coins = 250, points = 360, min = 1200, max = 3000, weight = 8 },
} :: { [string]: { label: string, coins: number, points: number, min: number, max: number, weight: number } }
Config.LATE_PAY = 0.5 -- fuera de tiempo se cobra la mitad del viaje; la pizza, entera
-- Bonificación por acabar el turno, según el puesto. En solitario cuenta el tiempo empleado.
Config.FINISH_BONUS = { 1000, 700, 500, 350, 250 }
Config.FINISH_REST = 150
Config.TIP_CHANCE = { golden = 0.95, fast = 0.75, normal = 0.45, late = 0.1 } :: { [string]: number }
Config.REST_TIP = 0.15 -- tras dormir en casa, más propinas en el siguiente turno
Config.URGENT_BONUS = 0.5
Config.URGENT_LEFT = 0.4 -- con prisa: hay que llegar cuando aún queda este tramo del cronómetro
Config.GOLDEN_CHANCE = 0.05
Config.GOLDEN_MULT = 3
Config.STREAK_STEP = 0.1
Config.STREAK_MAX = 0.5
Config.FIRST_COOK = 8 -- la primera pizza del turno ya está casi hecha
Config.STUNT_COINS_CAP = 1500 -- por partida, en los modos que pagan las acrobacias
Config.STUNT_POINTS_CAP = 60 -- por reparto: las entregas mandan siempre en la clasificación
-- Ningún trayecto legítimo puede durar menos que la línea recta a esta velocidad
Config.MAX_TRAVEL_SPEED = 150

-- Mundo
Config.DAY_SECONDS = 12 * 60 -- un día completo del juego
Config.TRAFFIC_CARS = 150

return Config
