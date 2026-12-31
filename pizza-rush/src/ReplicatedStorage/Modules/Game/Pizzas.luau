--!strict
-- La carta: 15 pizzas con nombre, precio y familia. Los chefs tienen familias que bordan y otras que no.
local Pizzas = {}
local rgb = Color3.fromRGB

export type Pizza = { id: string, name: string, icon: string, price: number, family: string, top: Color3, weight: number }

Pizzas.FAMILIES = { clasica = "Clásicas", picante = "Picantes", gourmet = "Gourmet", mar = "Del mar", dulce = "Dulces" } :: { [string]: string }

Pizzas.LIST = {
	{ id = "margarita", name = "Margarita del Barrio", icon = "🍅", price = 60, family = "clasica", top = rgb(214, 60, 46), weight = 10 },
	{ id = "pepperoni", name = "Pepperoni Turbo", icon = "🍕", price = 75, family = "clasica", top = rgb(190, 44, 34), weight = 12 },
	{ id = "jamon", name = "Jamón y Queso Clásica", icon = "🧀", price = 70, family = "clasica", top = rgb(244, 160, 150), weight = 10 },
	{ id = "hawaiana", name = "Hawaiana Polémica", icon = "🍍", price = 85, family = "dulce", top = rgb(250, 214, 80), weight = 8 },
	{ id = "cuatro", name = "Cuatro Quesos Fundidos", icon = "🧈", price = 95, family = "clasica", top = rgb(252, 226, 150), weight = 9 },
	{ id = "barbacoa", name = "Barbacoa Derrape", icon = "🍖", price = 105, family = "clasica", top = rgb(120, 62, 36), weight = 9 },
	{ id = "vegetal", name = "Huerta Verde", icon = "🥦", price = 90, family = "gourmet", top = rgb(96, 160, 70), weight = 8 },
	{ id = "diavola", name = "Diávola Infernal", icon = "🌶️", price = 115, family = "picante", top = rgb(226, 40, 20), weight = 7 },
	{ id = "mexicana", name = "Mexicana Explosiva", icon = "🌮", price = 125, family = "picante", top = rgb(232, 120, 40), weight = 7 },
	{ id = "carbonara", name = "Carbonara Nocturna", icon = "🥓", price = 110, family = "gourmet", top = rgb(250, 236, 200), weight = 8 },
	{ id = "marinera", name = "Marinera del Puerto", icon = "🦐", price = 140, family = "mar", top = rgb(250, 150, 120), weight = 6 },
	{ id = "atun", name = "Atún Ola Grande", icon = "🐟", price = 120, family = "mar", top = rgb(150, 176, 190), weight = 7 },
	{ id = "chocolate", name = "Choco Rush", icon = "🍫", price = 130, family = "dulce", top = rgb(92, 52, 32), weight = 6 },
	{ id = "trufa", name = "Trufa Imperial", icon = "🍄", price = 190, family = "gourmet", top = rgb(120, 100, 84), weight = 4 },
	{ id = "volcan", name = "Volcán de la Sierra", icon = "🌋", price = 220, family = "picante", top = rgb(255, 90, 20), weight = 3 },
} :: { Pizza }

local byId: { [string]: Pizza } = {}
for _, p in Pizzas.LIST do
	byId[p.id] = p
end
Pizzas.byId = byId

-- Pizza al azar según lo que más se pide; `roll` entre 0 y 1
function Pizzas.pick(roll: number): Pizza
	local total = 0
	for _, p in Pizzas.LIST do
		total += p.weight
	end
	local at = roll * total
	for _, p in Pizzas.LIST do
		at -= p.weight
		if at <= 0 then
			return p
		end
	end
	return Pizzas.LIST[1]
end

return Pizzas
