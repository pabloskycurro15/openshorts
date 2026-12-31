-- Monedas, compras, configuraciones, misiones, logros y recompensa diaria (contra el servidor real)
local T = require("./T")
local Harness = require("../tools/lib/Harness")
local emu = Harness.boot()
local Economy, Progress, Config = emu.mod("Game", "Economy"), emu.mod("Game", "Progress"), emu.mod("Game", "Config")
local BikeCatalog, CharacterCatalog = emu.mod("Bike", "BikeCatalog"), emu.mod("Character", "CharacterCatalog")
local Data, Eco = emu.srv("DataManager"), emu.srv("EconomyManager")
local ana = emu.join("Ana", 21, { light = true })
emu.run(1)
local profile
local function garage(...) emu.run(0.3) return ana.invoke("Garage", ...) end
local function wear(...) emu.run(0.3) return ana.invoke("Character", ...) end

T.test("perfil inicial: 0 monedas, scooter y tres misiones", function()
	local seen = ana.invoke("GetProfile")
	profile = Data.get(ana.player)
	T.eq(seen.coins, 0)
	T.eq(seen.selectedBike, "scooter_classic")
	T.eq(#seen.missions.list, 3)
	T.eq(seen.txn, nil, "el cliente ve datos internos")
	T.ok(wear("create", "todo", { gender = "chica", hair = "curly", helmet = "x", top = 4 }))
	T.eq(profile.character.gender, "chica") T.eq(profile.character.hair, "curly") T.eq(profile.character.helmet, "none")
	T.ok(wear("create", "todo", { hair = "bob" }))
	T.eq(profile.character.hair, "curly", "el personaje se crea dos veces")
end)

local Pizzas, Chefs, Estate, Modes = emu.mod("Game", "Pizzas"), emu.mod("Game", "Chefs"), emu.mod("Game", "Estate"), emu.mod("Game", "Modes")
local function reward(extra)
	local r = { kind = "far", pizza = "pepperoni", chef = "carmen", mode = "clasico", urgent = false, golden = false, onTime = true, timeLeft = 0, timeTotal = 120, streak = 1, double = false, stunt = 0, tip = 0 }
	for k, v in extra or {} do r[k] = v end
	return Economy.deliveryReward(r)
end

T.test("cada entrega paga la pizza más el viaje: 50, 100, 175 y 250", function()
	T.eq(Config.ORDERS.near.coins, 50) T.eq(Config.ORDERS.normal.coins, 100) T.eq(Config.ORDERS.far.coins, 175) T.eq(Config.ORDERS.special.coins, 250)
	local price = Chefs.price(Chefs.byId.carmen, Pizzas.byId.pepperoni)
	T.eq(reward().coins, 175 + price)
	T.eq(reward({ double = true }).coins, 2 * (175 + price))
	T.eq(reward({ tip = 30 }).coins, 175 + price + 30)
	T.ok(reward({ onTime = false }).coins < reward().coins, "llegar tarde no cuesta nada")
	T.ok(reward({ golden = true }).coins > reward().coins * 1.4)
	T.ok(reward({ mode = "contrarreloj" }).coins > reward().coins, "el modo no cambia la paga")
	T.ok(reward({ stunt = 1e9 }).points <= 260 + Config.STUNT_POINTS_CAP, "las acrobacias mandan más que el reparto")
end)

T.test("quince pizzas con nombre y precio; el pepperón es la moneda", function()
	T.eq(#Pizzas.LIST, 15)
	local names, prices = {}, {}
	for _, p in Pizzas.LIST do
		T.ok(not names[p.name] and not prices[p.price], "nombre o precio repetido: " .. p.name)
		names[p.name], prices[p.price] = true, true
	end
	T.eq(Economy.money(1), "1 pepperón") T.eq(Economy.money(12500), "12.500 pepperones")
end)

T.test("chefs de peor a mejor: más caros, y cada uno con lo suyo", function()
	T.ok(#Chefs.LIST >= 8)
	local first, last = Chefs.LIST[1], Chefs.LIST[#Chefs.LIST]
	T.eq(first.price, 0)
	T.ok(last.seconds < first.seconds and last.quality > first.quality)
	for i, c in Chefs.LIST do
		T.ok(c.about ~= "" and c.pro ~= "" and c.con ~= "", c.id)
		if i > 1 then T.ok(c.price > Chefs.LIST[i - 1].price) end
	end
	T.ok(Chefs.price(Chefs.byId.marino, Pizzas.byId.marinera) > Chefs.price(Chefs.byId.marino, Pizzas.byId.margarita) * 2)
end)

T.test("propinas: unos dan y otros no; dormir y el buen chef ayudan", function()
	T.eq(Economy.tip("normal", "pepperoni", "paco", false, 0.99, 0.5), 0)
	T.ok(Economy.tip("fast", "pepperoni", "paco", false, 0.1, 0.5) > 0)
	local function odds(chef, rested)
		local n = 0
		for i = 0, 99 do if Economy.tip("normal", "pepperoni", chef, rested, i / 100, 0) > 0 then n += 1 end end
		return n
	end
	T.ok(odds("leyenda", false) > odds("paco", false)) T.ok(odds("paco", true) > odds("paco", false))
end)

T.test("bonificación por puesto: cuanto antes, más", function()
	for i = 2, 6 do T.ok((Economy.finishReward(i, 6, 60)) < (Economy.finishReward(i - 1, 6, 60)) or i > 5) end
	T.ok((Economy.finishReward(1, 1, 60)) > (Economy.finishReward(1, 1, 140)), "en solitario no cuenta el ritmo")
end)

T.test("tienda: chefs, casas y garajes se compran una vez y con dinero", function()
	local function shop(...) emu.run(0.3) return ana.invoke("Shop", ...) end
	profile.coins = 100
	T.ok(not shop("buy", "chef", "lola")) T.ok(not shop("buy", "house", "adosado")) T.ok(not shop("hire", "chef", "leyenda")) T.ok(not shop("setHome", "house", "mansion"))
	T.ok(not shop("buy", "bike", "street_racer"), "vende motos por la puerta de atrás")
	profile.coins = 1e6
	T.ok(shop("buy", "chef", "lola")) T.eq(profile.chef, "lola") T.eq(profile.coins, 1e6 - Chefs.byId.lola.price)
	T.ok(not shop("buy", "chef", "lola"))
	T.ok(shop("hire", "chef", "paco")) T.eq(profile.chef, "paco")
	T.ok(shop("buy", "house", "adosado")) T.eq(profile.home, "adosado")
	T.ok(shop("setHome", "house", "estudio")) T.eq(profile.home, "estudio")
	profile.coins = 0
end)

T.test("la misma transacción no paga dos veces", function()
	T.ok(Eco.pay(ana.player, "x:1", 100))
	T.ok(not Eco.pay(ana.player, "x:1", 100))
	T.eq(profile.coins, 100)
end)

T.test("sin saldo, sin logro o sin existir no se compra", function()
	T.ok(not garage("buyBike", "street_racer", "", ""))
	T.eq(profile.coins, 100)
	profile.coins = 1e6
	T.ok(not garage("buyBike", "golden_rush", "", ""), "compra la de logro")
	T.ok(not garage("buyBike", "nave_espacial", "", ""))
	T.ok(not garage("selectBike", "street_racer", "", ""), "usa una moto ajena")
	T.ok(not garage("inventada", "x", "", ""))
	T.ok(not garage("buyPart", "scooter_classic", { 1 }, "x"), "acepta una tabla")
	T.eq(profile.coins, 1e6)
end)

T.test("comprar cobra una vez, y repetir la petición no cobra más", function()
	profile.coins = 1e6
	T.ok(garage("buyBike", "street_racer", "", ""))
	T.eq(profile.coins, 1e6 - BikeCatalog.bikeById.street_racer.price)
	for _ = 1, 4 do ana.invoke("Garage", "buyBike", "street_racer", "", "") end
	T.eq(profile.coins, 1e6 - BikeCatalog.bikeById.street_racer.price)
	emu.run(2)
	T.ok(garage("selectBike", "street_racer", "", ""))
	T.eq(profile.selectedBike, "street_racer")
end)

T.test("cinco motos por garaje: para la sexta hace falta otro garaje", function()
	T.ok(#BikeCatalog.BIKES >= 12)
	profile.coins = 1e6
	local bought = 0
	for _, b in BikeCatalog.BIKES do
		if not b.achievement and not Economy.owns(profile, "bike", "", b.id) then
			emu.run(0.3)
			if garage("buyBike", b.id, "", "") then bought += 1 end
		end
	end
	local used, total = Economy.parking(profile)
	T.eq(used, 5) T.eq(total, 5) T.eq(bought, 3)
	emu.run(1)
	T.ok(ana.invoke("Shop", "buy", "garage", Estate.GARAGES[2].id))
	used, total = Economy.parking(profile)
	T.eq(total, 10)
	T.ok(garage("buyBike", "cyber_one", "", ""))
	T.eq(#Economy.garages(profile)[Estate.GARAGES[2].id], 1)
end)

T.test("todas las piezas y prendas de los catálogos se compran y equipan", function()
	local slots = 0
	for _, s in BikeCatalog.SLOTS do
		slots += 1
		for _, p in s.parts do
			profile.coins = 1e6
			if not Economy.owns(profile, "part", s.id, p.id) and not p.achievement then T.ok(garage("buyPart", "street_racer", s.id, p.id), s.id .. "/" .. p.id) end
			if not p.achievement then
				T.ok(garage("equipPart", "street_racer", s.id, p.id), s.id .. "/" .. p.id)
				T.eq(profile.bikes.street_racer[s.id], p.id)
			end
		end
	end
	T.ok(slots >= 20, `solo {slots} categorías de piezas`) -- la mochila la lleva el piloto: es una prenda
	T.ok(CharacterCatalog.slotById.backpack)
	for _, s in CharacterCatalog.SLOTS do
		for _, p in s.items do
			profile.coins = 1e6
			if not p.achievement then
				if not Economy.owns(profile, "item", s.id, p.id) then T.ok(wear("buy", s.id, p.id), s.id .. "/" .. p.id) end
				T.ok(wear("equip", s.id, p.id))
				T.eq(profile.character[s.id], p.id)
			end
		end
	end
end)

T.test("configuraciones: guardar, cambiar y recuperar", function()
	T.ok(not garage("loadPreset", "street_racer", "2", ""), "carga una vacía")
	garage("equipPart", "street_racer", "paint", "rojo")
	local was = profile.bikes.street_racer.paint
	T.ok(garage("savePreset", "street_racer", "2", ""))
	local other = was == "rojo" and "azul" or "rojo"
	garage("equipPart", "street_racer", "paint", other)
	T.ok(garage("loadPreset", "street_racer", "2", ""))
	T.eq(profile.bikes.street_racer.paint, was)
	T.ok(not garage("savePreset", "street_racer", "9", ""))
end)

T.test("equilibrio: la mejor moto no pasa del 25 % sobre la inicial", function()
	local base = BikeCatalog.tuned("scooter_classic", BikeCatalog.defaultLoadout("scooter_classic"))
	for _, b in BikeCatalog.BIKES do
		local l = BikeCatalog.defaultLoadout(b.id)
		for _, s in BikeCatalog.SLOTS do
			local best, top = l[s.id], 0
			for _, p in s.parts do
				l[s.id] = p.id
				local v = BikeCatalog.tuned(b.id, l).topSpeed
				if v > top then best, top = p.id, v end
			end
			l[s.id] = best
		end
		local r = BikeCatalog.tuned(b.id, l).topSpeed / base.topSpeed
		T.ok(r <= 1.25, `{b.id}: {r}`)
	end
end)

T.test("recompensa diaria una vez al día; misiones y logros solo si están completos", function()
	local before = profile.coins
	local function claim(...) emu.run(1) return ana.invoke("Claim", ...) end
	T.ok(claim("daily", "hoy"))
	T.eq(profile.coins, before + 150)
	T.ok(not claim("daily", "hoy"))
	T.eq(profile.coins, before + 150)
	T.ok(not claim("achievement", "primera"), "logro sin cumplir")
	T.ok(not claim("mission", profile.missions.list[1].id), "misión sin cumplir")
	Eco.track(ana.player, "deliveries", 1)
	T.ok(claim("achievement", "primera"))
	T.ok(not claim("achievement", "primera"), "logro cobrado dos veces")
	local m = profile.missions.list[1]
	Eco.track(ana.player, Progress.missionById[m.id].stat, Progress.missionById[m.id].goal)
	T.ok(claim("mission", m.id))
	T.ok(not claim("mission", m.id))
	-- Días seguidos
	local day = Progress.day(os.time())
	local ok, streak, coins = Progress.dailyAvailable({ daily = { day = day - 1, streak = 6 } }, day)
	T.ok(ok) T.eq(streak, 7) T.eq(coins, 2000)
	ok, streak = Progress.dailyAvailable({ daily = { day = day - 3, streak = 6 } }, day)
	T.eq(streak, 1)
end)

T.test("Golden Rush se desbloquea con 150 entregas", function()
	T.ok(not garage("selectBike", "golden_rush", "", ""))
	profile.stats.deliveries = 150
	T.ok(garage("selectBike", "golden_rush", "", ""))
end)

T.test("los ajustes se validan y se guardan", function()
	ana.fire("SaveSettings", { music = 7, effects = 0 / 0, quality = "low", coins = 1e9, shake = "no" })
	emu.run(0.3)
	T.eq(profile.settings.music, 1) T.eq(profile.settings.effects, 0) T.eq(profile.settings.quality, "low")
	T.eq(profile.settings.coins, nil) T.eq(profile.settings.shake, true)
end)

T.test("sin errores en ningún hilo", function() T.eq(#emu.errors, 0, emu.errors[1]) end)
