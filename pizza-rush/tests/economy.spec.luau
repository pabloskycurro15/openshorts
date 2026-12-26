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
	T.ok(wear("create", "chica", ""))
end)

T.test("pagos del enunciado: 50, 100, 175 y 250", function()
	T.eq(Config.ORDERS.near.coins, 50) T.eq(Config.ORDERS.normal.coins, 100) T.eq(Config.ORDERS.far.coins, 175) T.eq(Config.ORDERS.special.coins, 250)
	local base = { kind = "far", urgent = false, golden = false, onTime = true, timeLeft = 0, timeTotal = 0, streak = 1, double = false, stunt = 0 }
	T.eq(Economy.deliveryReward(base).coins, 175)
	base.double = true
	T.eq(Economy.deliveryReward(base).coins, 350)
	base.double, base.stunt = false, 1e9
	T.ok(Economy.deliveryReward(base).points <= 260 + Config.STUNT_POINTS_CAP, "las acrobacias mandan más que el reparto")
end)

T.test("la misma transacción no paga dos veces", function()
	T.ok(Eco.pay(ana.player, "x:1", 100, 10))
	T.ok(not Eco.pay(ana.player, "x:1", 100, 10))
	T.eq(profile.coins, 100)
end)

T.test("sin saldo, sin nivel o sin existir no se compra", function()
	T.ok(not garage("buyBike", "street_racer", "", ""))
	T.eq(profile.coins, 100)
	profile.coins = 1e6
	T.ok(not garage("buyBike", "night_beast", "", ""), "compra sin nivel")
	T.ok(not garage("buyBike", "golden_rush", "", ""), "compra la de logro")
	T.ok(not garage("buyBike", "nave_espacial", "", ""))
	T.ok(not garage("selectBike", "street_racer", "", ""), "usa una moto ajena")
	T.ok(not garage("inventada", "x", "", ""))
	T.ok(not garage("buyPart", "scooter_classic", { 1 }, "x"), "acepta una tabla")
	T.eq(profile.coins, 1e6)
end)

T.test("comprar cobra una vez, y repetir la petición no cobra más", function()
	profile.coins, profile.xp = 1e6, 1e6
	T.ok(garage("buyBike", "street_racer", "", ""))
	T.eq(profile.coins, 1e6 - BikeCatalog.bikeById.street_racer.price)
	for _ = 1, 4 do ana.invoke("Garage", "buyBike", "street_racer", "", "") end
	T.eq(profile.coins, 1e6 - BikeCatalog.bikeById.street_racer.price)
	emu.run(2)
	T.ok(garage("selectBike", "street_racer", "", ""))
	T.eq(profile.selectedBike, "street_racer")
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
	T.eq(slots, 13, "categorías de piezas") -- la mochila la lleva el piloto: es una prenda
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
	T.eq(profile.coins, before + 50)
	T.ok(not claim("daily", "hoy"))
	T.eq(profile.coins, before + 50)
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
	T.ok(ok) T.eq(streak, 7) T.eq(coins, 500)
	ok, streak = Progress.dailyAvailable({ daily = { day = day - 3, streak = 6 } }, day)
	T.eq(streak, 1)
end)

T.test("Golden Rush se desbloquea con 500 entregas", function()
	T.ok(not garage("selectBike", "golden_rush", "", ""))
	profile.stats.deliveries = 500
	T.ok(garage("selectBike", "golden_rush", "", ""))
end)

T.test("los ajustes se validan y se guardan", function()
	ana.fire("SaveSettings", { music = 7, effects = 0 / 0, quality = "low", coins = 1e9, shake = "no" })
	emu.run(0.3)
	T.eq(profile.settings.music, 1) T.eq(profile.settings.effects, 0) T.eq(profile.settings.quality, "low")
	T.eq(profile.settings.coins, nil) T.eq(profile.settings.shake, true)
end)

T.test("sin errores en ningún hilo", function() T.eq(#emu.errors, 0, emu.errors[1]) end)
