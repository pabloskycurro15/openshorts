-- THE CURRO CATS - Mascotas (servidor)
-- ModuleScript en ServerScriptService. Huevos con rarezas, sacar/guardar mascota,
-- COGER en brazos, dar de comer y acariciar (crecen: Bebe -> Joven -> Adulto).
-- El servidor valida todo; los clientes dibujan las mascotas de todos (atributos del jugador).

local HttpService = game:GetService("HttpService")

local Pets = {}
local ctx
local Config

local function ageOf(xp)
	local age = Config.PetAges[1]
	for _, a in ipairs(Config.PetAges) do
		if xp >= a.xp then
			age = a
		end
	end
	return age
end

local function findPet(d, uid)
	for _, pet in ipairs(d.pets) do
		if pet.uid == uid then
			return pet
		end
	end
	return nil
end

function Pets.sync(p)
	local d = ctx.sessions[p]
	if not d then
		return
	end
	local out = d.petOut and findPet(d, d.petOut)
	if out and Config.Pets[out.kind] then
		local age = ageOf(out.xp or 0)
		p:SetAttribute("PetKind", out.kind)
		p:SetAttribute("PetUid", out.uid)
		p:SetAttribute("PetScale", age.scale)
		p:SetAttribute("PetName", Config.Pets[out.kind].name .. " (" .. age.name .. ")")
	else
		d.petOut = nil
		p:SetAttribute("PetKind", "")
		p:SetAttribute("PetUid", "")
		p:SetAttribute("PetHold", false)
	end
	local list = {}
	for _, pet in ipairs(d.pets) do
		table.insert(list, { uid = pet.uid, kind = pet.kind, xp = pet.xp or 0 })
	end
	pcall(function()
		p:SetAttribute("Pets", HttpService:JSONEncode(list))
	end)
end

local function rollKind(egg)
	local total = 0
	for _, w in pairs(egg.odds) do
		total += w
	end
	local r = math.random() * total
	local rarity = "Comun"
	for _, rar in ipairs({ "Comun", "Raro", "Epico", "Legendario" }) do
		local w = egg.odds[rar] or 0
		if r <= w then
			rarity = rar
			break
		end
		r -= w
	end
	local pool = {}
	for _, id in ipairs(Config.PetOrder) do
		if Config.Pets[id].rarity == rarity then
			table.insert(pool, id)
		end
	end
	if #pool == 0 then
		pool = { Config.PetOrder[1] }
	end
	return pool[math.random(#pool)]
end

function Pets.handle(p, kind, a)
	local d = ctx.sessions[p]
	if not d then
		return
	end
	local now = os.clock()
	if kind == "BuyEgg" then
		local egg = type(a) == "string" and Config.Eggs[a]
		if not egg then
			return
		end
		if not ctx.isOnline(p) then
			ctx.toast(p, "Los huevos de mascota se compran en el modo ONLINE")
			return
		end
		if #d.pets >= Config.MaxPets then
			ctx.toast(p, "Ya tienes " .. Config.MaxPets .. " mascotas. No caben mas!")
			return
		end
		if (d._cooldowns.egg or 0) > now then
			return
		end
		d._cooldowns.egg = now + 2
		if not ctx.spend(p, egg.price) then
			return
		end
		local petKind = rollKind(egg)
		d.petSeq = (d.petSeq or 0) + 1
		local uid = "p" .. d.petSeq
		table.insert(d.pets, { uid = uid, kind = petKind, xp = 0 })
		d.petOut = uid
		Pets.sync(p)
		ctx.Notify:FireClient(p, "pet_hatch", petKind, a)
		ctx.addXP(p, 20)
		ctx.requestSave(p)
	elseif kind == "PetEquip" then
		if a == nil or a == "" then
			d.petOut = nil
			p:SetAttribute("PetHold", false)
		elseif type(a) == "string" and findPet(d, a) then
			d.petOut = a
		end
		Pets.sync(p)
		ctx.requestSave(p)
	elseif kind == "PetHold" then
		if d.petOut then
			p:SetAttribute("PetHold", a == true)
		end
	elseif kind == "PetFeed" or kind == "PetPet" then
		local pet = d.petOut and findPet(d, d.petOut)
		if not pet then
			ctx.toast(p, "Primero saca una mascota")
			return
		end
		local key = kind == "PetFeed" and "petFeed" or "petPet"
		local wait = kind == "PetFeed" and 20 or 8
		if (d._cooldowns[key] or 0) > now then
			ctx.toast(p, kind == "PetFeed" and "Tu mascota esta llena. Espera un poco." or "Ya la has acariciado. Espera un poco.")
			return
		end
		d._cooldowns[key] = now + wait
		local before = ageOf(pet.xp or 0)
		pet.xp = (pet.xp or 0) + (kind == "PetFeed" and 1 or 0.5)
		local after = ageOf(pet.xp)
		local name = Config.Pets[pet.kind].name
		p:SetAttribute("PetFx", (kind == "PetFeed" and "food" or "heart") .. ":" .. now)
		if after ~= before then
			ctx.Notify:FireClient(p, "toast", "Tu " .. name .. " ha crecido! Ahora es " .. after.name)
			ctx.addXP(p, 40)
		else
			ctx.toast(p, kind == "PetFeed" and (name .. ": Nam nam! Que rico") or (name .. " ronronea feliz"))
		end
		ctx.addXP(p, 3)
		Pets.sync(p)
		ctx.requestSave(p)
	end
end

function Pets.init(c)
	ctx = c
	Config = c.Config
end

return Pets
