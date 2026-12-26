--!strict
-- Peinados, ropa y complementos. `look` alimenta a CharacterFactory; los precios, a la tienda.
local Rng = require(script.Parent.Parent.Util.Rng)

local CharacterCatalog = {}
local rgb = Color3.fromRGB

export type Item = { id: string, name: string, price: number, level: number, look: { [string]: any } }
export type Slot = { id: string, name: string, shop: boolean, items: { Item } }
export type Appearance = { [string]: string }

local function item(id: string, name: string, price: number, level: number, look: { [string]: any }): Item
	return { id = id, name = name, price = price, level = level, look = look }
end

CharacterCatalog.SLOTS = {
	{ id = "skin", name = "Piel", shop = false, items = {
		item("s1", "Porcelana", 0, 1, { color = rgb(255, 224, 200) }),
		item("s2", "Clara", 0, 1, { color = rgb(244, 200, 164) }),
		item("s3", "Canela", 0, 1, { color = rgb(222, 168, 122) }),
		item("s4", "Dorada", 0, 1, { color = rgb(196, 136, 90) }),
		item("s5", "Morena", 0, 1, { color = rgb(150, 98, 64) }),
		item("s6", "Oscura", 0, 1, { color = rgb(98, 62, 42) }),
	} },
	{ id = "hair", name = "Pelo", shop = false, items = {
		item("short", "Corto", 0, 1, { style = "short" }),
		item("quiff", "Tupé", 0, 1, { style = "quiff" }),
		item("curly", "Rizado", 0, 1, { style = "curly" }),
		item("buzz", "Rapado", 0, 1, { style = "buzz" }),
		item("long", "Melena", 0, 1, { style = "long" }),
		item("ponytail", "Coleta", 0, 1, { style = "ponytail" }),
		item("bun", "Moño", 0, 1, { style = "bun" }),
		item("bob", "Bob", 0, 1, { style = "bob" }),
		item("braids", "Trenzas", 0, 1, { style = "braids" }),
		item("mohawk", "Cresta", 0, 1, { style = "mohawk" }),
	} },
	{ id = "hairColor", name = "Color de pelo", shop = false, items = {
		item("black", "Negro", 0, 1, { color = rgb(30, 26, 26) }),
		item("brown", "Castaño", 0, 1, { color = rgb(92, 58, 36) }),
		item("blonde", "Rubio", 0, 1, { color = rgb(232, 190, 104) }),
		item("ginger", "Pelirrojo", 0, 1, { color = rgb(196, 88, 40) }),
		item("grey", "Plateado", 0, 1, { color = rgb(198, 200, 206) }),
		item("pink", "Rosa", 0, 1, { color = rgb(250, 110, 176) }),
		item("blue", "Azul", 0, 1, { color = rgb(54, 120, 236) }),
		item("green", "Verde", 0, 1, { color = rgb(56, 178, 110) }),
	} },
	{ id = "helmet", name = "Cascos", shop = true, items = {
		item("none", "Sin casco", 0, 1, {}),
		item("open", "Jet clásico", 0, 1, { style = "open", color = rgb(206, 40, 34), stripe = rgb(250, 240, 220) }),
		item("cap", "Gorra Pizza Rush", 120, 1, { style = "cap", color = rgb(206, 40, 34) }),
		item("full", "Integral negro", 350, 2, { style = "full", color = rgb(30, 31, 36), stripe = rgb(255, 180, 50) }),
		item("racer", "Integral carreras", 600, 5, { style = "full", color = rgb(30, 98, 210), stripe = rgb(255, 255, 255) }),
		item("retro", "Jet crema", 280, 3, { style = "open", color = rgb(246, 230, 196), stripe = rgb(124, 76, 44) }),
		item("pizza", "Casco Pepperoni", 1200, 8, { style = "pizza", color = rgb(250, 206, 96), stripe = rgb(196, 40, 32) }),
		item("neon", "Visor neón", 1800, 12, { style = "full", color = rgb(24, 24, 30), stripe = rgb(60, 240, 230), neon = true }),
		item("crown", "Corona de leyenda", 5000, 20, { style = "crown", color = rgb(244, 186, 56) }),
	} },
	{ id = "top", name = "Uniformes y chaquetas", shop = true, items = {
		item("uniform", "Uniforme Pizza Rush", 0, 1, { color = rgb(206, 40, 34), sleeve = rgb(206, 40, 34), trim = rgb(250, 240, 220), logo = true }),
		item("tee", "Camiseta", 0, 1, { color = rgb(240, 240, 236), trim = rgb(30, 98, 210), short = true }),
		item("hoodie", "Sudadera", 220, 1, { color = rgb(70, 78, 96), sleeve = rgb(70, 78, 96), trim = rgb(40, 44, 56), hood = true }),
		item("leather", "Chaqueta de cuero", 650, 4, { color = rgb(34, 32, 34), sleeve = rgb(34, 32, 34), trim = rgb(190, 194, 200), zip = true }),
		item("racing", "Mono de carreras", 900, 6, { color = rgb(30, 98, 210), sleeve = rgb(250, 250, 250), trim = rgb(214, 38, 32), zip = true, stripes = true }),
		item("reflective", "Chaleco reflectante", 300, 2, { color = rgb(214, 240, 40), trim = rgb(220, 224, 230), short = true, stripes = true }),
		item("chef", "Chaquetilla de chef", 450, 3, { color = rgb(248, 248, 244), sleeve = rgb(248, 248, 244), trim = rgb(34, 34, 40), buttons = true }),
		item("gold", "Traje dorado", 4000, 18, { color = rgb(244, 186, 56), sleeve = rgb(244, 186, 56), trim = rgb(255, 240, 190), zip = true, shiny = true }),
	} },
	{ id = "pants", name = "Pantalones", shop = true, items = {
		item("jeans", "Vaqueros", 0, 1, { color = rgb(52, 82, 130) }),
		item("black", "Negros", 0, 1, { color = rgb(38, 38, 44) }),
		item("beige", "Chinos", 120, 1, { color = rgb(200, 176, 136) }),
		item("cargo", "Cargo", 200, 2, { color = rgb(92, 100, 70) }),
		item("red", "De uniforme", 150, 1, { color = rgb(160, 32, 28) }),
		item("shorts", "Cortos", 100, 1, { color = rgb(70, 110, 160), short = true }),
	} },
	{ id = "gloves", name = "Guantes", shop = true, items = {
		item("none", "Sin guantes", 0, 1, {}),
		item("black", "De moto", 150, 1, { color = rgb(30, 30, 34) }),
		item("red", "Rojos", 180, 2, { color = rgb(196, 36, 30) }),
		item("oven", "De horno", 260, 3, { color = rgb(240, 150, 60) }),
		item("neon", "Neón", 900, 9, { color = rgb(60, 240, 230), neon = true }),
	} },
	{ id = "shoes", name = "Calzado", shop = true, items = {
		item("sneakers", "Deportivas", 0, 1, { color = rgb(244, 244, 244), sole = rgb(206, 40, 34) }),
		item("boots", "Botas de moto", 260, 2, { color = rgb(36, 32, 32), sole = rgb(20, 20, 20), high = true }),
		item("canvas", "Lona", 120, 1, { color = rgb(40, 70, 150), sole = rgb(250, 250, 250) }),
		item("gold", "Doradas", 1500, 11, { color = rgb(244, 186, 56), sole = rgb(255, 255, 255) }),
	} },
	{ id = "backpack", name = "Mochilas", shop = true, items = {
		item("none", "Sin mochila", 0, 1, {}),
		item("courier", "Mensajero", 300, 2, { color = rgb(206, 40, 34) }),
		item("hiker", "Travesía", 350, 3, { color = rgb(54, 96, 72) }),
		item("rocket", "Cohete", 1400, 10, { color = rgb(230, 232, 238), rocket = true }),
	} },
	{ id = "accessory", name = "Accesorios", shop = true, items = {
		item("none", "Sin accesorio", 0, 1, {}),
		item("glasses", "Gafas", 100, 1, { style = "glasses", color = rgb(30, 30, 34) }),
		item("shades", "Gafas de sol", 220, 2, { style = "shades", color = rgb(20, 20, 24) }),
		item("headphones", "Auriculares", 300, 3, { style = "headphones", color = rgb(250, 190, 50) }),
		item("scarf", "Bufanda", 200, 2, { style = "scarf", color = rgb(34, 138, 78) }),
		item("moustache", "Bigote italiano", 350, 4, { style = "moustache", color = rgb(40, 28, 24) }),
		item("wings", "Alas de reparto", 3500, 16, { style = "wings", color = rgb(255, 255, 255) }),
	} },
} :: { Slot }

local byId: { [string]: { [string]: Item } } = {}
CharacterCatalog.slotById = {} :: { [string]: Slot }
for _, slot in CharacterCatalog.SLOTS do
	byId[slot.id] = {}
	CharacterCatalog.slotById[slot.id] = slot
	for _, i in slot.items do
		byId[slot.id][i.id] = i
	end
end
CharacterCatalog.itemById = byId

-- Primer personaje según la respuesta a «¿Eres chico o chica?»
function CharacterCatalog.starter(gender: string): Appearance
	local a: Appearance = {
		gender = if gender == "chica" then "chica" else "chico",
		skin = "s2", hair = "short", hairColor = "brown", helmet = "none", top = "uniform", pants = "jeans",
		gloves = "none", shoes = "sneakers", backpack = "none", accessory = "none",
	}
	if a.gender == "chica" then
		a.hair = "ponytail"
		a.pants = "black"
	end
	return a
end

function CharacterCatalog.valid(slot: string, id: string): boolean
	return byId[slot] ~= nil and byId[slot][id] ~= nil
end

-- Vecinos: combinaciones reproducibles a partir de una semilla
local MALE_HAIR = { "short", "quiff", "curly", "buzz", "mohawk", "bun", "none" }
local FEMALE_HAIR = { "long", "ponytail", "bun", "bob", "braids", "curly", "short" }
local TOPS = {
	rgb(230, 92, 80), rgb(64, 128, 190), rgb(90, 160, 110), rgb(240, 196, 90), rgb(150, 110, 180), rgb(236, 236, 230),
	rgb(60, 66, 80), rgb(244, 150, 170), rgb(110, 180, 190), rgb(180, 120, 80), rgb(40, 90, 80), rgb(214, 130, 50),
}
local PANTS = { rgb(52, 82, 130), rgb(38, 38, 44), rgb(200, 176, 136), rgb(120, 90, 70), rgb(92, 100, 70), rgb(170, 170, 176) }

function CharacterCatalog.citizen(seed: number): { [string]: any }
	local r = Rng.new(seed)
	local female = r:chance(0.5)
	local older = r:chance(0.3)
	local hair = r:pick(if female then FEMALE_HAIR else MALE_HAIR)
	return {
		gender = if female then "chica" else "chico",
		older = older,
		skin = `s{r:int(1, 6)}`,
		hair = hair,
		hairColor = if older then "grey" else r:pick({ "black", "black", "brown", "brown", "blonde", "ginger", "pink", "blue" }),
		topColor = r:pick(TOPS),
		sleeveColor = r:pick(TOPS),
		pattern = r:pick({ "plain", "plain", "stripes", "buttons", "apron", "hood" }),
		shortSleeve = r:chance(0.45),
		pantsColor = r:pick(PANTS),
		skirt = female and r:chance(0.35),
		shoeColor = r:pick({ rgb(40, 36, 36), rgb(240, 240, 240), rgb(150, 60, 50), rgb(90, 64, 44) }),
		accessory = r:pick({ "none", "none", "none", "glasses", "headphones", "scarf", if female then "glasses" else "moustache" }),
		beard = not female and r:chance(0.3),
		height = r:range(0.93, 1.07),
		width = r:range(0.92, 1.16),
	}
end

return CharacterCatalog
