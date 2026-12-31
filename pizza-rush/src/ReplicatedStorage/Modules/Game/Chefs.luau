--!strict
-- Pizzeros que se contratan, de peor a mejor. `seconds` es lo que tardan en hornear cada pizza;
-- `quality` multiplica lo que se cobra por ella y anima las propinas.
local Pizzas = require(script.Parent.Pizzas)

local Chefs = {}
local rgb = Color3.fromRGB

export type Chef = {
	id: string, name: string, price: number, seconds: number, quality: number, tip: number, rank: string,
	good: { string }, bad: { string }, about: string, pro: string, con: string, look: { [string]: any },
}

Chefs.GOOD = 1.2 -- lo que se cobra de más por su especialidad
Chefs.BAD = 0.8 -- y de menos por lo que se le da mal

local WHITE, BLACK = rgb(248, 248, 244), rgb(38, 38, 44)
Chefs.LIST = {
	{ id = "paco", name = "Paco Quemado", price = 0, seconds = 42, quality = 0.8, tip = -0.1, rank = "Aprendiz", good = {}, bad = { "gourmet", "mar" },
		about = "Es su primera semana. Se le olvida el horno, pero trabaja gratis.", pro = "No cuesta nada.", con = "El más lento y quema los bordes: cobras menos por cada pizza.",
		look = { skin = "s2", hair = "curly", hairColor = "ginger", topColor = rgb(214, 206, 190), pattern = "apron", pantsColor = BLACK } },
	{ id = "lola", name = "Lola Harina", price = 900, seconds = 34, quality = 0.92, tip = 0, rank = "Ayudante", good = { "clasica" }, bad = { "picante" },
		about = "Masa casera y mucha paciencia. Las de siempre le salen redondas.", pro = "Clásicas baratas y bien hechas.", con = "Va tranquila y no aguanta el picante.",
		look = { gender = "chica", skin = "s3", hair = "bun", hairColor = "brown", topColor = WHITE, pattern = "apron", pantsColor = BLACK, chef = true } },
	{ id = "nico", name = "Nico Relámpago", price = 2600, seconds = 16, quality = 0.9, tip = 0, rank = "Pizzero", good = {}, bad = { "gourmet", "dulce" },
		about = "Lanza la masa sin mirar. Lo suyo es la velocidad, no la decoración.", pro = "Muy rápido para su precio: ideal para ganar por tiempo.", con = "Poco cuidadoso: algo menos de dinero por pizza.",
		look = { skin = "s4", hair = "quiff", hairColor = "black", topColor = rgb(250, 200, 60), pattern = "logo", pantsColor = BLACK, helmet = "cap" } },
	{ id = "carmen", name = "Carmen Guindilla", price = 4800, seconds = 25, quality = 1.05, tip = 0.05, rank = "Pizzera", good = { "picante" }, bad = { "dulce" },
		about = "Cultiva sus propias guindillas en la terraza.", pro = "La mejor para Diávola, Mexicana y Volcán.", con = "Le echa picante hasta a la de chocolate.",
		look = { gender = "chica", skin = "s5", hair = "braids", hairColor = "black", topColor = rgb(190, 34, 28), pattern = "buttons", pantsColor = BLACK, chef = true } },
	{ id = "marino", name = "Marino Salinas", price = 7500, seconds = 24, quality = 1.12, tip = 0.05, rank = "Chef", good = { "mar" }, bad = { "clasica" },
		about = "Compra en la lonja a las cinco de la mañana.", pro = "Marinera y Atún se pagan como en un restaurante.", con = "Las clásicas le aburren y se nota.",
		look = { skin = "s3", hair = "short", hairColor = "grey", topColor = rgb(30, 78, 130), pattern = "stripes", pantsColor = WHITE, chef = true, beard = true, older = true } },
	{ id = "azucar", name = "Dulce Amparo", price = 11000, seconds = 22, quality = 1.18, tip = 0.15, rank = "Chef repostera", good = { "dulce", "clasica" }, bad = { "mar" },
		about = "Fue pastelera de bodas. Los clientes sonríen antes de abrir la caja.", pro = "Muchas más propinas, y borda dulces y clásicas.", con = "El pescado no es lo suyo.",
		look = { gender = "chica", skin = "s1", hair = "bob", hairColor = "pink", topColor = rgb(250, 180, 206), pattern = "buttons", pantsColor = WHITE, chef = true } },
	{ id = "gianni", name = "Gianni Trufato", price = 19000, seconds = 19, quality = 1.32, tip = 0.1, rank = "Chef con estrella", good = { "gourmet", "mar" }, bad = {},
		about = "Llegó de Nápoles con su propio horno de leña.", pro = "Pizzas carísimas: las gourmet disparan lo que cobras.", con = "No es el más rápido de la cocina.",
		look = { skin = "s2", hair = "short", hairColor = "black", topColor = WHITE, pattern = "buttons", pantsColor = BLACK, chef = true, accessory = "moustache" } },
	{ id = "turbo", name = "La Máquina Rossi", price = 30000, seconds = 8, quality = 1.2, tip = 0.05, rank = "Maestra", good = { "clasica", "picante" }, bad = {},
		about = "Récord mundial: 214 pizzas en una hora.", pro = "Casi nunca esperas en el mostrador.", con = "Sin puntos flojos, pero Gianni cobra más por pizza.",
		look = { gender = "chica", skin = "s6", hair = "ponytail", hairColor = "black", topColor = rgb(24, 24, 30), pattern = "stripes", pantsColor = rgb(190, 34, 28), chef = true } },
	{ id = "leyenda", name = "Nonna Leyenda", price = 60000, seconds = 5, quality = 1.5, tip = 0.25, rank = "Leyenda", good = { "clasica", "gourmet", "dulce", "picante", "mar" }, bad = {},
		about = "Nadie sabe su edad. Todos los demás aprendieron de ella.", pro = "La mejor en todo: rápida, perfecta y con propina casi segura.", con = "Solo su precio.",
		look = { gender = "chica", skin = "s2", hair = "bun", hairColor = "grey", topColor = rgb(120, 40, 90), pattern = "apron", pantsColor = BLACK, chef = true, older = true, accessory = "glasses" } },
} :: { Chef }

local byId: { [string]: Chef } = {}
for _, c in Chefs.LIST do
	byId[c.id] = c
end
Chefs.byId = byId
Chefs.DEFAULT = Chefs.LIST[1].id

-- Lo que vale una pizza hecha por este chef
function Chefs.price(chef: Chef, pizza: Pizzas.Pizza): number
	local m = chef.quality
	if table.find(chef.good, pizza.family) then
		m *= Chefs.GOOD
	elseif table.find(chef.bad, pizza.family) then
		m *= Chefs.BAD
	end
	return math.floor(pizza.price * m + 0.5)
end

local function names(list: { string }): string
	local out = {}
	for _, f in list do
		table.insert(out, Pizzas.FAMILIES[f])
	end
	return table.concat(out, ", ")
end
function Chefs.goodAt(chef: Chef): string
	return if #chef.good == 5 then "Todo" elseif #chef.good > 0 then names(chef.good) else "Nada en especial"
end
function Chefs.badAt(chef: Chef): string
	return if #chef.bad > 0 then names(chef.bad) else "Nada"
end

return Chefs
