-- La casa: entrar, comprar y colocar muebles, acabados, plantas, dormir, trampas y guardado
local T = require("./T")
local Harness = require("../tools/lib/Harness")
local emu = Harness.boot()
local Data, State = emu.srv("DataManager"), emu.mod("Game", "State")
local Catalog, Rules, Estate = emu.mod("Home", "HomeCatalog"), emu.mod("Home", "HomeRules"), emu.mod("Game", "Estate")
local ana = emu.join("Ana", 71)
emu.run(1)
local me = ana.player
local profile
local function home(...) emu.run(0.3) return ana.invoke("Home", ...) end
local function click(t) T.ok(ana.click(t), "no está el botón " .. t) end
local function current() return profile.homes[me:GetAttribute("HomeId")] end
-- Primer hueco libre para un mueble
local function spot(id, p, c)
	local house = Estate.houseById[me:GetAttribute("HomeId")]
	for z = -house.d / 2 + 1, house.d / 2 - 1 do
		for x = -house.w / 2 + 1, house.w / 2 - 1 do
			for r = 0, 3 do
				local v = { i = id, p = p or 1, x = x, z = z, r = r, c = c or 1 }
				if Rules.fits(house, current(), v) then return v end
			end
		end
	end
	error("no cabe " .. id)
end

T.test("doce categorías, muchos elementos y buscador por fases", function()
	T.eq(#Catalog.CATEGORIES, 12)
	local names = {}
	for _, c in Catalog.CATEGORIES do
		local n = 0
		for _, i in Catalog.ITEMS do if i.cat == c.id then n += 1 end end
		T.ok(n >= 8, `{c.name}: solo {n}`)
	end
	for _, i in Catalog.ITEMS do
		T.ok(not names[i.name], "nombre repetido: " .. i.name)
		names[i.name] = true
		T.ok(i.price > 0 and i.w > 0 and i.d > 0 and (i.h > 0 or i.mount == "rug"), i.id)
	end
	T.ok(#Catalog.ITEMS >= 120, `solo {#Catalog.ITEMS} elementos`)
	T.ok(#Catalog.FINISHES.wall >= 10 and #Catalog.FINISHES.floor >= 8, "pocas paredes o suelos")
end)

T.test("MI CASA lleva a tu casa y el menú se busca por fases", function()
	click("¡A REPARTIR!")
	profile = Data.get(me)
	profile.coins = 5000
	Data.touch(me)
	click("MI CASA")
	T.eq(me:GetAttribute("Activity"), "home")
	T.eq(me:GetAttribute("HomeId"), "estudio")
	click("DECORAR")
	for _, c in Catalog.CATEGORIES do T.ok(ana.texts("HomeUI"):find(c.name, 1, true), "falta " .. c.name) end
	click("Dormitorio")
	T.ok(ana.texts("HomeUI"):find("Armarios", 1, true) and not ana.texts("HomeUI"):find("Horno", 1, true), "la fase 2 no filtra")
	click("Camas")
	T.ok(ana.button("Cama doble") and not ana.button("Cómoda"), "la fase 3 no filtra")
end)

T.test("elegir y colocar desde la pantalla cobra y aparece en la casa", function()
	local HC = ana.require("HomeController")
	local before, n = profile.coins, #current().items
	click("Cama individual")
	T.ok(HC.held, "no queda en la mano")
	local v = spot("cama_individual")
	emu.context = ana.context
	HC.held.r = v.r
	HC.moveTo(v.x, v.z)
	emu.run(0.3)
	click("PONER")
	emu.run(0.5)
	T.eq(#current().items, n + 1)
	T.eq(profile.coins, before - Catalog.itemById.cama_individual.price)
	click("TERMINAR")
end)

T.test("el servidor rechaza lo que no cabe, lo que no existe y lo que no se paga", function()
	local n, coins = #current().items, profile.coins
	local good = spot("silla")
	for _, bad in {
		{ x = 500 }, { z = 0 / 0 }, { p = 2 }, { p = -1 }, { p = 1.5 }, { r = 0.3 }, { r = 9 }, { c = 99 }, { i = "castillo" }, { x = good.x + 0.123 }, { y = 90 },
	} do
		local v = table.clone(good)
		for k, x in bad do v[k] = x end
		home("place", v)
	end
	home("place", "x") home("place", nil) home("move", 1, { x = 1 }) home("store", 0 / 0) home("store", 9999) home("finish", "wall", 1, "oro") home("finish", "wall", 7, "crema") home("finish", "nada", 1, "x") home("inventada", 1)
	for i = n + 1, #current().items do T.ok(Rules.fits(Estate.houseById.estudio, current(), current().items[i]), "coloca algo imposible") end
	T.eq(#current().items, n, "aceptó un mueble imposible") T.eq(profile.coins, coins)
	T.ok(home("place", good))
	T.ok(not home("place", good), "dos muebles en el mismo sitio")
	profile.coins = 0
	T.ok(not home("place", spot("silla")), "fía")
end)

T.test("mover, guardar en el trastero y volver a ponerlo sin pagar", function()
	local n = #current().items
	T.eq(current().items[n].i, "silla")
	local v = spot("silla")
	T.ok(home("move", n, v))
	T.eq(current().items[n].x, v.x)
	T.ok(home("store", n))
	T.eq(#current().items, n - 1) T.eq(profile.furniture.silla, 1)
	T.ok(home("place", spot("silla")))
	T.eq(profile.coins, 0) T.eq(profile.furniture.silla or 0, 0)
end)

T.test("paredes y suelos por planta, y dormir", function()
	profile.coins = 5000
	local wall
	for _, f in Catalog.FINISHES.wall do if f.price > 0 then wall = f break end end
	T.ok(home("finish", "wall", 1, wall.id))
	T.eq(Rules.finish(current(), "wall", 1).id, wall.id)
	T.eq(profile.coins, 5000 - wall.price)
	T.ok(not profile.rested) T.ok(home("sleep")) T.eq(profile.rested, true)
	T.ok(not home("floor"), "el estudio solo tiene una planta")
end)

T.test("una casa grande crece planta a planta, con su escalera", function()
	T.ok(home("leave"))
	T.eq(me:GetAttribute("Activity"), "menu")
	T.ok(not home("enter", "playa"), "entra en una casa que no es suya")
	T.ok(not home("place", { i = "silla", p = 1, x = 0, z = 0, r = 0, c = 1 }), "decora desde fuera")
	profile.coins = 1e6
	T.ok(ana.invoke("Shop", "buy", "house", "playa"))
	T.ok(home("enter", "playa"))
	local floors = current().floors
	T.ok(not home("place", { i = "silla", p = floors + 1, x = 3, z = 3, r = 0, c = 1 }), "amuebla una planta sin construir")
	while current().floors < Estate.houseById.playa.floors do T.ok(home("floor")) end
	T.ok(not home("floor"), "más plantas de las posibles")
	T.eq(current().floors, 3)
	T.ok(home("place", spot("cama_doble", 3)))
	emu.run(1)
	local world = emu.service("Workspace")
	T.ok(#world:GetDescendants() > 0)
	T.ok(home("leave"))
end)

T.test("salir y volver conserva la casa tal cual", function()
	local playa, estudio = profile.homes.playa, profile.homes.estudio
	local a, b, wall = #playa.items, #estudio.items, Rules.finish(estudio, "wall", 1).id
	emu.removePlayer(me)
	emu.run(1)
	local again = emu.join("Ana", 71, { light = true })
	emu.run(1)
	local p = Data.get(again.player)
	T.eq(#p.homes.playa.items, a) T.eq(p.homes.playa.floors, 3) T.eq(#p.homes.estudio.items, b) T.eq(Rules.finish(p.homes.estudio, "wall", 1).id, wall)
	T.eq(p.home, "playa")
end)

T.test("sin errores en ningún hilo", function() T.eq(#emu.errors, 0, emu.errors[1]) end)
