--!strict
-- Personajes no jugadores: clientes que abren la puerta, cocineros, encargado y comensales.
-- El servidor decide quién sale y cuándo; el movimiento lo anima cada cliente.
local CollectionService = game:GetService("CollectionService")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local Modules = ReplicatedStorage:WaitForChild("Modules")
local CharacterCatalog = require(Modules.Character.CharacterCatalog)
local CharacterFactory = require(Modules.Character.CharacterFactory)
local Config = require(Modules.Game.Config)
local PizzaBox = require(Modules.Character.PizzaBox)

local CustomerManager = {}
local folder: Folder

local GREETINGS = {
	"¡Hola! ¡Qué bien huele!", "¡Por fin, me muero de hambre!", "¡Buenas! ¿Es la mía?", "¡Oh, la pizza!", "¡Qué rapidez!", "Hola, hola… ¡pepperoni!",
	"¡Justo a tiempo para el partido!", "¡Buenas noches… o días!", "¿Ya? ¡Si acabo de colgar!", "¡Bienvenido a casa, pizza!",
}
local THANKS = {
	fast = { "¡Increíble, aún quema! ¡Gracias!", "¡Eres un rayo!", "¡El mejor repartidor de la ciudad!" },
	normal = { "¡Muchas gracias!", "¡Gracias, que tengas buen día!", "¡Perfecta! Hasta la próxima.", "¡Mmm, gracias!" },
	late = { "Uf, ya era hora… ¡gracias!", "Está tibia, pero gracias.", "¿Había mucho tráfico, eh?" },
	golden = { "¡¿Una pizza DORADA?! ¡Alucino!", "¡Es demasiado bonita para comérsela!" },
}
local REACTIONS = { fast = { "cheer", "clap", "cheer" }, normal = { "wave", "bow", "thumbs" }, late = { "wait", "bow" }, golden = { "cheer" } }

-- `place`: puesto en el umbral; en las carreras varios repartidores llaman a la misma casa
export type Scene = { address: Model, npc: Model?, open: boolean, seed: number, place: number }
local atDoor: { [Model]: { [number]: boolean? } } = {}

local addresses: { [number]: Model } = {}

function CustomerManager.address(id: number): Model?
	return addresses[id]
end

local function part(model: Model, name: string): BasePart
	return model:FindFirstChild(name) :: BasePart
end

local function standing(cf: CFrame, height: number): CFrame
	return CFrame.lookAlong(cf.Position + Vector3.new(0, 2.9 * height, 0), cf.LookVector)
end

local function walk(npc: Model, from: CFrame, to: CFrame, seconds: number)
	npc:SetAttribute("WalkFrom", from)
	npc:SetAttribute("WalkTo", to)
	npc:SetAttribute("WalkTime", seconds)
	npc:SetAttribute("WalkAt", workspace:GetServerTimeNow())
	npc:PivotTo(to)
end

-- Tras sonar el timbre: se abre la puerta y el cliente se asoma. Cede hasta que está listo.
function CustomerManager.answer(addressId: number, seed: number, stillWanted: () -> boolean): Scene?
	local model = addresses[addressId]
	if not model then
		return nil
	end
	model:SetAttribute("BellAt", workspace:GetServerTimeNow())
	local rng = Random.new(seed)
	task.wait(rng:NextNumber(0.9, 2.2))
	if not stillWanted() then
		return nil
	end
	local look = CharacterCatalog.citizen(seed)
	local npc = CharacterFactory.build(look, { name = "Customer" })
	npc:AddTag("Npc")
	npc:SetAttribute("Voice", if look.gender == "chica" then 1.25 else 0.9)
	local busy: { [number]: boolean? } = atDoor[model] or {}
	atDoor[model] = busy
	local place = 1
	while busy[place] do
		place += 1
	end
	busy[place] = true
	local side = CFrame.new(math.floor(place / 2) * (if place % 2 == 0 then 1.7 else -1.7), 0, 0)
	local back, front = standing(part(model, "BackSpot").CFrame, look.height), standing(part(model, "CustomerSpot").CFrame * side, look.height)
	-- Mira hacia la calle: el frente de la dirección es -Z
	walk(npc, back, front, 0.9)
	npc.Parent = folder
	model:SetAttribute("Open", true)
	task.wait(0.95)
	if not npc.Parent then
		busy[place] = nil
		return nil
	end
	npc:SetAttribute("Anim", rng:NextInteger(1, 3) == 1 and "wait" or "wave")
	npc:SetAttribute("Speech", GREETINGS[rng:NextInteger(1, #GREETINGS)])
	return { address = model, npc = npc, open = true, seed = seed, place = place }
end

function CustomerManager.close(scene: Scene)
	if not scene.open then
		return
	end
	scene.open = false
	local busy: { [number]: boolean? } = atDoor[scene.address] or {}
	busy[scene.place] = nil
	local npc = scene.npc
	if npc and npc.Parent then
		npc:SetAttribute("Anim", "")
		npc:SetAttribute("Speech", "")
		local back = part(scene.address, "BackSpot").CFrame
		walk(npc, npc:GetPivot(), CFrame.lookAlong(Vector3.new(back.X, npc:GetPivot().Y, back.Z), -back.LookVector), 0.9)
	end
	task.delay(0.6, function()
		if next(busy) == nil then
			scene.address:SetAttribute("Open", false)
		end
	end)
	task.delay(1.3, function()
		if npc then
			npc:Destroy()
		end
	end)
end

local TIPS = { "¡Toma, {x} de propina!", "Quédate {x}, te lo has ganado.", "¡Y {x} para ti!" }
local NO_TIP = { "No llevo suelto, ¡lo siento!", "Hoy no hay propina, perdona." }

-- Recoge la pizza, reacciona según el servicio, da propina o no y cierra
function CustomerManager.receive(scene: Scene, mood: string, tip: number)
	local npc = scene.npc
	if not npc then
		return
	end
	local rng = Random.new(scene.seed + 7)
	npc:SetAttribute("Anim", "receive")
	task.delay(0.55, function()
		if npc.Parent then
			PizzaBox.give(npc, mood == "golden")
		end
	end)
	task.delay(1.3, function()
		if npc.Parent then
			local set, texts = REACTIONS[mood], THANKS[mood]
			npc:SetAttribute("Anim", set[rng:NextInteger(1, #set)])
			npc:SetAttribute("Speech", texts[rng:NextInteger(1, #texts)])
		end
	end)
	task.delay(2.7, function()
		if npc.Parent and (tip > 0 or rng:NextNumber() < 0.4) then
			local set = if tip > 0 then TIPS else NO_TIP
			npc:SetAttribute("Speech", (string.gsub(set[rng:NextInteger(1, #set)], "{x}", `{tip} {Config.COIN.many}`)))
		end
	end)
	task.delay(4.6, function()
		CustomerManager.close(scene)
	end)
end

-- El encargado entrega la caja en el mostrador
function CustomerManager.counterServe()
	local npc = folder:FindFirstChild("Counter")
	if npc then
		npc:SetAttribute("Anim", "deliver")
		task.delay(1.6, function()
			npc:SetAttribute("Anim", "counter")
		end)
	end
end

local function staff()
	local LOOKS = {
		Dough = { gender = "chico", skin = "s3", hair = "short", hairColor = "black", topColor = Color3.fromRGB(248, 248, 244), pattern = "apron", pantsColor = Color3.fromRGB(38, 38, 44), chef = true, beard = true },
		Oven = { gender = "chica", skin = "s5", hair = "bun", hairColor = "black", topColor = Color3.fromRGB(248, 248, 244), pattern = "buttons", pantsColor = Color3.fromRGB(160, 32, 28), chef = true },
		Counter = { gender = "chica", skin = "s2", hair = "ponytail", hairColor = "ginger", topColor = Color3.fromRGB(206, 40, 34), pattern = "logo", trimColor = Color3.fromRGB(250, 240, 220), pantsColor = Color3.fromRGB(38, 38, 44), helmet = "cap" },
	}
	local shoe = Color3.fromRGB(34, 32, 34)
	local anims = { Dough = "dough", Oven = "oven", Counter = "counter" }
	for i, spot in CollectionService:GetTagged("WorkerSpot") do
		if spot:IsA("BasePart") then
			local role = (spot:GetAttribute("Role") or "Dough") :: string
			local look: any = table.clone((LOOKS :: any)[role])
			look.shoeColor = shoe
			if role == "Dough" and i % 2 == 0 then
				look.skin, look.beard, look.gender = "s1", false, "chica"
			end
			local npc = CharacterFactory.build(look, { name = role })
			npc:AddTag("Npc")
			npc:PivotTo(standing(spot.CFrame, 1))
			npc:SetAttribute("Anim", (anims :: any)[role])
			npc.Parent = folder
		end
	end
	for i, spot in CollectionService:GetTagged("GuestSpot") do
		if spot:IsA("BasePart") then
			local npc = CharacterFactory.build(CharacterCatalog.citizen(4000 + i * 37), { name = "Guest" })
			npc:AddTag("Npc")
			npc:PivotTo(CFrame.lookAlong(spot.Position + Vector3.new(0, 1.55, 0), spot.CFrame.LookVector))
			npc:SetAttribute("Anim", "sit")
			npc.Parent = folder
		end
	end
end

function CustomerManager.start()
	local f = Instance.new("Folder")
	f.Name = "Npcs"
	f.Parent = workspace
	folder = f
	for _, model in CollectionService:GetTagged("DeliveryHouse") do
		addresses[model:GetAttribute("AddressId") :: number] = model :: Model
	end
	staff()
end

return CustomerManager
