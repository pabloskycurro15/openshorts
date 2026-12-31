--!strict
-- Personajes R15 construidos con piezas: jugadores, clientes, cocineros y mecánico comparten
-- esqueleto, así que cualquier pose sirve para todos.
-- Para sustituir un accesorio por un modelo propio: poner en ReplicatedStorage.CharacterAssets un
-- Model llamado "<ranura>_<id>" (p. ej. helmet_full) con PrimaryPart centrada en la cabeza/torso.
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local CharacterCatalog = require(script.Parent.CharacterCatalog)
local Kit = require(script.Parent.Parent.Util.Kit)

local CharacterFactory = {}
local M = Enum.Material
local rgb = Color3.fromRGB
local DECO = Kit.DECO
local UP = CFrame.Angles(0, 0, math.pi / 2) -- cilindro (eje X) puesto en vertical

CharacterFactory.HIP_HEIGHT = 2

export type Bones = { [string]: BasePart }

-- hueso, padre, articulación, C0 (posición en el padre), C1 (posición en el hueso)
local function skeleton(w: number): { { any } }
	local arm, leg = 0.76 * w, 0.27 * w
	return {
		{ "LowerTorso", "HumanoidRootPart", "Root", Vector3.new(0, -0.3, 0), Vector3.zero },
		{ "UpperTorso", "LowerTorso", "Waist", Vector3.new(0, 0.25, 0), Vector3.new(0, -0.75, 0) },
		{ "Head", "UpperTorso", "Neck", Vector3.new(0, 0.8, 0), Vector3.new(0, -0.7, 0) },
		{ "LeftUpperArm", "UpperTorso", "LeftShoulder", Vector3.new(-arm, 0.5, 0), Vector3.new(0, 0.4, 0) },
		{ "LeftLowerArm", "LeftUpperArm", "LeftElbow", Vector3.new(0, -0.45, 0), Vector3.new(0, 0.42, 0) },
		{ "LeftHand", "LeftLowerArm", "LeftWrist", Vector3.new(0, -0.45, 0), Vector3.new(0, 0.12, 0) },
		{ "RightUpperArm", "UpperTorso", "RightShoulder", Vector3.new(arm, 0.5, 0), Vector3.new(0, 0.4, 0) },
		{ "RightLowerArm", "RightUpperArm", "RightElbow", Vector3.new(0, -0.45, 0), Vector3.new(0, 0.42, 0) },
		{ "RightHand", "RightLowerArm", "RightWrist", Vector3.new(0, -0.45, 0), Vector3.new(0, 0.12, 0) },
		{ "LeftUpperLeg", "LowerTorso", "LeftHip", Vector3.new(-leg, -0.25, 0), Vector3.new(0, 0.5, 0) },
		{ "LeftLowerLeg", "LeftUpperLeg", "LeftKnee", Vector3.new(0, -0.55, 0), Vector3.new(0, 0.5, 0) },
		{ "LeftFoot", "LeftLowerLeg", "LeftAnkle", Vector3.new(0, -0.55, 0), Vector3.new(0, 0.17, 0) },
		{ "RightUpperLeg", "LowerTorso", "RightHip", Vector3.new(leg, -0.25, 0), Vector3.new(0, 0.5, 0) },
		{ "RightLowerLeg", "RightUpperLeg", "RightKnee", Vector3.new(0, -0.55, 0), Vector3.new(0, 0.5, 0) },
		{ "RightFoot", "RightLowerLeg", "RightAnkle", Vector3.new(0, -0.55, 0), Vector3.new(0, 0.17, 0) },
	}
end
CharacterFactory.ARM = { upper = 0.85, lower = 0.99 } -- hombro-codo y codo-centro de la mano

local function lookOf(slot: string, id: any): { [string]: any }
	local set = CharacterCatalog.itemById[slot]
	local found = set and set[id]
	return if found then found.look else {}
end

-- Traduce una apariencia de jugador o de vecino a colores y piezas concretas
local function resolve(a: { [string]: any }): { [string]: any }
	local out: { [string]: any } = {}
	out.female = a.gender == "chica"
	out.skin = lookOf("skin", a.skin).color or rgb(244, 200, 164)
	out.hairStyle = lookOf("hair", a.hair).style
	out.hairColor = lookOf("hairColor", a.hairColor).color or rgb(92, 58, 36)
	out.helmet = lookOf("helmet", a.helmet)
	out.accessory = lookOf("accessory", a.accessory)
	out.backpack = lookOf("backpack", a.backpack)
	if a.topColor then
		out.top = { color = a.topColor, sleeve = a.sleeveColor or a.topColor, trim = a.trimColor or a.topColor:Lerp(rgb(255, 255, 255), 0.55), short = a.shortSleeve, stripes = a.pattern == "stripes", buttons = a.pattern == "buttons", hood = a.pattern == "hood", apron = a.pattern == "apron", logo = a.pattern == "logo" }
	else
		out.top = lookOf("top", a.top)
	end
	out.pants = if a.pantsColor then { color = a.pantsColor, skirt = a.skirt } else lookOf("pants", a.pants)
	out.gloves = lookOf("gloves", a.gloves)
	out.shoes = if a.shoeColor or a.topColor then { color = a.shoeColor or rgb(40, 36, 36), sole = rgb(30, 30, 32) } else lookOf("shoes", a.shoes)
	out.older = a.older == true
	out.beard = a.beard == true
	out.chef = a.chef == true
	out.width = (a.width or 1) * (if out.female then 0.92 else 1.04)
	out.height = a.height or 1
	out.ids = { helmet = a.helmet, hair = a.hair, accessory = a.accessory, backpack = a.backpack }
	return out
end

local function hairOn(k: Kit.Kit, style: string, c: Color3)
	local function ball(x: number, y: number, z: number, r: number): Part
		return k:ball(x, y, z, r, c, M.Fabric, DECO)
	end
	if style == "buzz" then
		ball(0, 0.07, 0.05, 0.755)
		return
	end
	if style == "mohawk" then
		ball(0, 0.05, 0.05, 0.745)
		for i = 0, 5 do
			local t = -0.9 + i * 0.42
			k:boxAt(CFrame.Angles(t, 0, 0) * CFrame.new(0, 0.95, 0), Vector3.new(0.22, 0.55, 0.42), c, M.Fabric, DECO)
		end
		return
	end
	if style == "curly" then
		for i = 0, 6 do
			local an = i / 7 * math.pi * 2
			ball(math.cos(an) * 0.52, 0.42, math.sin(an) * 0.5 + 0.1, 0.36)
		end
		ball(0, 0.72, 0.05, 0.5)
		ball(0, 0.1, 0.42, 0.58)
		return
	end
	-- Casquete común: deja libre la cara
	ball(0, 0.16, 0.14, 0.76)
	k:boxAt(CFrame.new(0.05, 0.56, -0.5) * CFrame.Angles(-0.85, 0, 0.1), Vector3.new(0.95, 0.2, 0.42), c, M.Fabric, DECO)
	if style == "quiff" then
		k:boxAt(CFrame.new(0, 0.86, -0.42) * CFrame.Angles(-0.5, 0, 0), Vector3.new(0.8, 0.44, 0.66), c, M.Fabric, DECO)
	elseif style == "long" then
		k:boxAt(CFrame.new(0, -0.5, 0.5) * CFrame.Angles(0.08, 0, 0), Vector3.new(1.3, 1.5, 0.42), c, M.Fabric, DECO)
		for _, s in { -1, 1 } do
			k:boxAt(CFrame.new(s * 0.68, -0.3, 0.16), Vector3.new(0.2, 1.2, 0.6), c, M.Fabric, DECO)
		end
	elseif style == "ponytail" then
		ball(0, 0.42, 0.82, 0.24)
		k:boxAt(CFrame.new(0, -0.1, 1) * CFrame.Angles(0.22, 0, 0), Vector3.new(0.36, 1.15, 0.32), c, M.Fabric, DECO)
	elseif style == "bun" then
		ball(0, 0.86, 0.32, 0.36)
	elseif style == "bob" then
		for _, s in { -1, 1 } do
			k:boxAt(CFrame.new(s * 0.68, -0.16, 0.1), Vector3.new(0.22, 0.95, 0.8), c, M.Fabric, DECO)
		end
		k:boxAt(CFrame.new(0, -0.16, 0.56), Vector3.new(1.35, 0.95, 0.34), c, M.Fabric, DECO)
	elseif style == "braids" then
		for _, s in { -1, 1 } do
			for i = 0, 3 do
				ball(s * 0.72, -0.2 - i * 0.3, 0.22, 0.2 - i * 0.02)
			end
		end
	end
end

local function helmetOn(k: Kit.Kit, h: { [string]: any })
	local c: Color3, s: Color3 = h.color, h.stripe or h.color
	local glossy = { CanCollide = false, CanQuery = false, Reflectance = 0.12 }
	if h.style == "cap" then
		k:ball(0, 0.2, 0.06, 0.8, c, M.Fabric, DECO)
		k:boxAt(CFrame.new(0, 0.28, -0.9) * CFrame.Angles(-0.12, 0, 0), Vector3.new(1.05, 0.1, 0.8), c, M.Fabric, DECO)
		k:boxAt(CFrame.new(0, 0.52, -0.68) * CFrame.Angles(0.4, 0, 0), Vector3.new(0.5, 0.34, 0.12), rgb(250, 240, 220), M.SmoothPlastic, DECO)
	elseif h.style == "crown" then
		k:cyl(0, 0.55, 0, 0.66, 0.34, c, M.Metal, glossy)
		for i = 0, 5 do
			local a = i / 6 * math.pi * 2
			k:boxAt(CFrame.new(math.cos(a) * 0.58, 1.05, math.sin(a) * 0.58) * CFrame.Angles(0, -a, 0.1), Vector3.new(0.16, 0.42, 0.3), c, M.Metal, glossy)
			k:ball(math.cos(a) * 0.6, 1.32, math.sin(a) * 0.6, 0.1, rgb(214, 40, 60), M.Glass, DECO)
		end
	else
		k:ball(0, 0.16, 0.12, 0.92, c, M.SmoothPlastic, glossy)
		if h.style == "pizza" then
			for _, p in { { -0.4, 0.82, 0 }, { 0.42, 0.78, 0.25 }, { 0, 0.95, 0.42 }, { 0.1, 0.86, -0.36 }, { -0.5, 0.5, 0.62 } } do
				k:ball(p[1], p[2], p[3], 0.22, s, M.SmoothPlastic, DECO)
			end
		else
			k:boxAt(CFrame.new(0, 0.2, 0.12), Vector3.new(0.26, 1.88, 1.86), s, if h.neon then M.Neon else M.SmoothPlastic, { CanCollide = false, CanQuery = false, CastShadow = false, Shape = Enum.PartType.Block, Transparency = 1 })
			for i = 0, 6 do
				local a = -0.6 + i * 0.36
				k:boxAt(CFrame.new(0, 0.16, 0.12) * CFrame.Angles(a, 0, 0) * CFrame.new(0, 0.91, 0), Vector3.new(0.3, 0.06, 0.36), s, if h.neon then M.Neon else M.SmoothPlastic, DECO)
			end
		end
		if h.style == "full" then
			k:boxAt(CFrame.new(0, -0.5, -0.5), Vector3.new(1.2, 0.5, 0.75), c, M.SmoothPlastic, glossy)
			k:boxAt(CFrame.new(0, 0.05, -0.72), Vector3.new(1.3, 0.56, 0.42), if h.neon then s else rgb(26, 30, 40), if h.neon then M.Neon else M.Glass, { CanCollide = false, CanQuery = false, Transparency = 0.15, Reflectance = 0.2 })
		else
			k:boxAt(CFrame.new(0, 0.5, -0.82) * CFrame.Angles(-0.25, 0, 0), Vector3.new(1.2, 0.08, 0.5), s, M.SmoothPlastic, DECO)
			k:boxAt(CFrame.new(0, -0.62, 0.02), Vector3.new(1.42, 0.1, 0.2), rgb(40, 34, 32), M.Leather, DECO)
		end
	end
end

local function faceOn(k: Kit.Kit, o: { [string]: any })
	local dark = rgb(34, 26, 26)
	for _, s in { -1, 1 } do
		k:ball(s * 0.27, 0.06, -0.64, 0.12, rgb(250, 250, 250), M.SmoothPlastic, DECO)
		k:ball(s * 0.27, 0.05, -0.71, 0.075, dark, M.SmoothPlastic, DECO)
		k:boxAt(CFrame.new(s * 0.27, 0.26, -0.68) * CFrame.Angles(0.2, 0, s * -0.24), Vector3.new(0.26, 0.06, 0.08), if o.older then rgb(190, 190, 194) else o.hairColor:Lerp(dark, 0.4), M.Fabric, DECO)
		k:ball(s * 0.74, 0, 0.02, 0.15, o.skin, M.SmoothPlastic, DECO)
		if o.female then
			k:boxAt(CFrame.new(s * 0.4, 0.12, -0.67) * CFrame.Angles(0, 0, s * 0.35), Vector3.new(0.1, 0.035, 0.05), dark, M.SmoothPlastic, DECO)
		end
	end
	k:ball(0, -0.08, -0.77, 0.09, o.skin:Lerp(rgb(190, 90, 70), 0.2), M.SmoothPlastic, DECO)
	local lip = if o.female then rgb(200, 70, 80) else rgb(120, 48, 44)
	k:boxAt(CFrame.new(0, -0.32, -0.7) * CFrame.Angles(-0.25, 0, 0), Vector3.new(0.24, 0.07, 0.08), lip, M.SmoothPlastic, DECO)
	for _, s in { -1, 1 } do -- comisuras hacia arriba: sonrisa
		k:boxAt(CFrame.new(s * 0.17, -0.28, -0.68) * CFrame.Angles(-0.25, s * -0.2, s * 0.6), Vector3.new(0.16, 0.06, 0.08), lip, M.SmoothPlastic, DECO)
	end
	if o.beard then
		k:ball(0, -0.38, -0.2, 0.56, if o.older then rgb(198, 200, 206) else o.hairColor, M.Fabric, DECO)
	end
end

local function accessoryOn(head: Kit.Kit, torso: Kit.Kit, a: { [string]: any })
	local c: Color3 = a.color
	if a.style == "glasses" or a.style == "shades" then
		for _, s in { -1, 1 } do
			head:boxAt(CFrame.new(s * 0.28, 0.06, -0.8), Vector3.new(0.4, 0.3, 0.05), if a.style == "shades" then c else rgb(200, 226, 236), M.Glass, { CanCollide = false, CanQuery = false, Transparency = if a.style == "shades" then 0 else 0.6 })
			head:boxAt(CFrame.new(s * 0.28, 0.23, -0.81), Vector3.new(0.44, 0.05, 0.06), c, M.SmoothPlastic, DECO)
			head:boxAt(CFrame.new(s * 0.62, 0.1, -0.4) * CFrame.Angles(0, s * 0.35, 0), Vector3.new(0.05, 0.06, 0.85), c, M.SmoothPlastic, DECO)
		end
		head:boxAt(CFrame.new(0, 0.12, -0.82), Vector3.new(0.18, 0.05, 0.05), c, M.SmoothPlastic, DECO)
	elseif a.style == "headphones" then
		for _, s in { -1, 1 } do
			head:rod(CFrame.new(s * 0.84, 0, 0.02), 0.3, 0.24, c, M.SmoothPlastic, DECO)
		end
		for i = -3, 3 do
			head:boxAt(CFrame.Angles(0, 0, i * 0.42) * CFrame.new(0, 0.98, 0.02), Vector3.new(0.44, 0.1, 0.22), rgb(34, 34, 40), M.SmoothPlastic, DECO)
		end
	elseif a.style == "scarf" then
		torso:rod(CFrame.new(0, 0.82, 0) * UP, 0.58, 0.32, c, M.Fabric, DECO)
		torso:boxAt(CFrame.new(0.3, 0.3, -0.52), Vector3.new(0.34, 1, 0.12), c, M.Fabric, DECO)
	elseif a.style == "moustache" then
		for _, s in { -1, 1 } do
			head:boxAt(CFrame.new(s * 0.17, -0.22, -0.76) * CFrame.Angles(0, 0, s * 0.35), Vector3.new(0.34, 0.12, 0.1), c, M.Fabric, DECO)
		end
	elseif a.style == "wings" then
		for _, s in { -1, 1 } do
			for i = 0, 3 do
				torso:boxAt(CFrame.new(s * (0.5 + i * 0.36), 0.5 - i * 0.16, 0.62 + i * 0.08) * CFrame.Angles(0, s * -0.3, s * (0.5 - i * 0.1)), Vector3.new(0.34, 1.5 - i * 0.24, 0.1), c, M.Fabric, DECO)
			end
		end
	end
end

local function backpackOn(k: Kit.Kit, b: { [string]: any })
	local c: Color3 = b.color
	if b.rocket then
		k:rod(CFrame.new(0, 0, 0.85) * UP, 0.42, 1.5, c, M.Metal, DECO)
		k:ball(0, 0.76, 0.85, 0.42, rgb(214, 38, 32), M.SmoothPlastic, DECO)
		for _, s in { -1, 1 } do
			k:boxAt(CFrame.new(s * 0.5, -0.6, 0.85) * CFrame.Angles(0, 0, s * 0.4), Vector3.new(0.12, 0.7, 0.4), rgb(214, 38, 32), M.SmoothPlastic, DECO)
		end
		k:rod(CFrame.new(0, -0.9, 0.85) * UP, 0.26, 0.3, rgb(255, 150, 40), M.Neon, DECO)
	else
		k:boxAt(CFrame.new(0, 0.05, 0.78), Vector3.new(1.25, 1.45, 0.66), c, M.Fabric, DECO)
		k:boxAt(CFrame.new(0, -0.2, 1.14), Vector3.new(0.9, 0.7, 0.16), c:Lerp(rgb(0, 0, 0), 0.25), M.Fabric, DECO)
	end
	for _, s in { -1, 1 } do
		k:boxAt(CFrame.new(s * 0.45, 0.2, -0.5), Vector3.new(0.16, 1.2, 0.06), c:Lerp(rgb(0, 0, 0), 0.3), M.Fabric, DECO)
	end
end

------------------------------------------------------------------ mallas detalladas
local HEAD_SCALE = 0.62 / 0.75
local EYES = { rgb(92, 58, 34), rgb(66, 44, 30), rgb(70, 110, 140), rgb(86, 116, 74), rgb(110, 78, 44) }

local function detail(model: Model, o: { [string]: any }, bones: Bones, frames: { [string]: CFrame })
	local w: number = o.width
	local wide = Vector3.new(w, 1, math.sqrt(w))
	local sex = if o.female then "f" else "m"
	local kits: { [string]: Kit.Kit } = {}
	local function put(bone: string, set: string, slots: { [string]: { any } }, scale: Vector3?)
		local k = kits[bone]
		if not k then
			local g = Instance.new("Model")
			g.Name = "Outfit_" .. bone
			g:SetAttribute("Bone", bone)
			g.Parent = model
			k = Kit.new(frames[bone], g)
			kits[bone] = k
		end
		for slot, s in slots do
			local p = k:mesh(set .. "/" .. slot, CFrame.new(), s[1], s[2], s[3])
			if scale then
				p:SetAttribute("MeshScale", scale)
			end
		end
	end
	-- Un modelo propio (CharacterAssets) sustituye a la malla de esa ranura
	local function taken(slot: string, id: any): boolean
		for _, folder in { "CharacterAssets", "CustomerAssets" } do
			local f = ReplicatedStorage:FindFirstChild(folder)
			if f and f:FindFirstChild(`{slot}_{tostring(id)}`) then
				return true
			end
		end
		return false
	end
	local cloth = if o.top.shiny then M.Metal elseif (o.top :: any).zip then M.Leather else M.Fabric
	local gloss = { Reflectance = if o.top.shiny then 0.25 else 0 }
	local top, sleeve, trim = { o.top.color, cloth, gloss }, { o.top.sleeve or o.top.color, cloth, gloss }, { o.top.trim or o.top.color, M.Fabric }
	local skin = { o.skin, M.SmoothPlastic }
	local pants, dark = { o.pants.color, M.Fabric }, { rgb(34, 33, 36), M.SmoothPlastic }
	local hair = { o.hairColor, M.SmoothPlastic }
	local steel = { rgb(196, 200, 208), M.Metal, { Reflectance = 0.25 } }
	local belt = { rgb(50, 38, 32), M.Leather }

	-- Cabeza
	local seed = math.floor(o.skin.R * 255 + o.hairColor.G * 255 + w * 100)
	put("Head", "head_" .. sex, {
		skin = skin, eye = { rgb(244, 243, 240), M.SmoothPlastic, { Reflectance = 0.05 } }, iris = { EYES[seed % #EYES + 1], M.SmoothPlastic, { Reflectance = 0.08 } },
		pupil = { rgb(22, 16, 16), M.SmoothPlastic }, lip = { o.skin:Lerp(if o.female then rgb(190, 62, 72) else rgb(160, 74, 66), if o.female then 0.6 else 0.38), M.SmoothPlastic },
		brow = { o.hairColor:Lerp(rgb(30, 22, 18), if o.older then 0.15 else 0.35), M.Fabric },
	})
	local helmet, style = o.helmet.style, o.hairStyle
	if o.chef then
		put("Head", "helmet_chef", { shell = { rgb(250, 250, 248), M.Fabric } })
	elseif helmet and not taken("helmet", o.ids.helmet) then
		local c: Color3, stripe: Color3 = o.helmet.color, o.helmet.stripe or rgb(250, 240, 220)
		local shell = { c, if helmet == "cap" then M.Fabric elseif helmet == "crown" then M.Metal else M.SmoothPlastic, { Reflectance = if helmet == "cap" then 0 elseif helmet == "crown" then 0.3 else 0.14 } }
		local band = { stripe, if o.helmet.neon then M.Neon else M.SmoothPlastic }
		if helmet == "full" then
			put("Head", "helmet_full", { shell = shell, stripe = band, black = dark, visor = if o.helmet.neon then { stripe, M.Neon, { MeshAlpha = 0.25 } } else { rgb(18, 22, 30), M.Glass, { MeshAlpha = 0.12, Reflectance = 0.35 } } })
		elseif helmet == "cap" then
			put("Head", "helmet_cap", { shell = shell, stripe = band, black = dark })
		elseif helmet == "crown" then
			put("Head", "helmet_crown", { shell = shell, stripe = { rgb(206, 30, 56), M.Glass, { Reflectance = 0.3 } } })
		elseif helmet == "pizza" then
			put("Head", "helmet_pizza", { shell = shell, stripe = band, black = dark, steel = steel, crust = { rgb(206, 140, 72), M.Sandstone } })
		else
			put("Head", "helmet_open", { shell = shell, stripe = band, black = dark, steel = steel })
		end
	end
	if style and not taken("hair", o.ids.hair) then
		local bare = not o.chef and (not helmet or helmet == "crown")
		if bare then
			put("Head", "hair_" .. style, { cap = hair })
		end
		if style == "long" or style == "ponytail" or style == "braids" then
			put("Head", "hair_" .. style, { fall = hair })
		end
		if style == "ponytail" or style == "braids" or (style == "bun" and bare) then
			put("Head", "hair_" .. style, { tie = { trim[1], M.Fabric } })
		end
	end
	if o.beard and helmet ~= "full" then
		put("Head", "beard_full", { hair = { if o.older then rgb(198, 200, 206) else o.hairColor, M.Fabric } })
	end
	local a = o.accessory
	if a.style and not taken("accessory", o.ids.accessory) then
		local main = { a.color, M.SmoothPlastic, { Reflectance = 0.06 } }
		if a.style == "glasses" or a.style == "shades" then
			put("Head", "accessory_" .. a.style, { frame = main, lens = if a.style == "shades" then { rgb(16, 18, 24), M.Glass, { MeshAlpha = 0.1, Reflectance = 0.3, MeshThin = true } } else { rgb(214, 230, 238), M.Glass, { MeshAlpha = 0.78, MeshThin = true, MeshShadow = false } } })
		elseif a.style == "headphones" then
			put("Head", "accessory_headphones", { main = main, black = dark })
		elseif a.style == "moustache" then
			put("Head", "accessory_moustache", { hair = { a.color, M.Fabric } })
		elseif a.style == "scarf" then
			put("UpperTorso", "accessory_scarf", { main = { a.color, M.Fabric } })
		elseif a.style == "wings" then
			put("UpperTorso", "accessory_wings", { main = { a.color, M.SmoothPlastic, { MeshThin = true } } })
		end
	end

	-- Torso y ropa
	put("UpperTorso", "torso_" .. sex, { top = top, trim = trim }, wide)
	local garment = "garment_" .. sex .. "_"
	if o.top.stripes then
		put("UpperTorso", garment .. "stripes", { trim = trim }, wide)
	end
	if o.top.zip then
		put("UpperTorso", garment .. "zip", { top = top, trim = { trim[1], M.Metal }, dark = dark }, wide)
	end
	if o.top.buttons then
		put("UpperTorso", garment .. "buttons", { top = top, trim = { trim[1], M.SmoothPlastic }, dark = { o.top.color:Lerp(rgb(0, 0, 0), 0.35), M.Fabric } }, wide)
	end
	if o.top.hood then
		put("UpperTorso", garment .. "hood", { top = top, trim = trim }, wide)
	end
	if o.top.apron then
		put("UpperTorso", garment .. "apron", { apron = { rgb(250, 246, 236), M.Fabric } }, wide)
	end
	if o.backpack.color and not taken("backpack", o.ids.backpack) then
		local c: Color3 = o.backpack.color
		local strap = { c:Lerp(rgb(0, 0, 0), 0.45), M.Fabric }
		if o.backpack.rocket then
			put("UpperTorso", "pack_rocket", { main = { c, M.Metal, { Reflectance = 0.15 } }, red = { rgb(214, 38, 32), M.SmoothPlastic, { Reflectance = 0.1 } }, dark = dark, flame = { rgb(255, 150, 40), M.Neon } })
		else
			put("UpperTorso", "pack_bag", { main = { c, M.Fabric }, dark = strap, steel = steel })
		end
	end
	put("LowerTorso", "pelvis_" .. sex, { pants = pants, belt = belt, buckle = steel }, wide)
	if o.pants.skirt then
		put("LowerTorso", "pelvis_skirt", { pants = { o.pants.color, M.Fabric, { MeshThin = true } } }, wide)
	end

	-- Brazos y piernas
	local thick = Vector3.new(math.sqrt(w), 1, math.sqrt(w))
	for _, side in { "Left", "Right" } do
		local short = o.top.short
		put(side .. "UpperArm", if short then "limb_armshort" else "limb_arm", if short then { skin = skin, sleeve = sleeve, trim = trim } else { sleeve = sleeve }, thick)
		put(side .. "LowerArm", if short then "limb_forearmshort" else "limb_forearm", if short then { skin = skin } else { skin = skin, sleeve = sleeve, trim = trim }, thick)
		local glove = o.gloves.color ~= nil
		local palm = if glove then { o.gloves.color, if o.gloves.neon then M.Neon else M.Leather } else skin
		put(side .. "Hand", `hand_{if side == "Left" then "L" else "R"}_{if glove then "glove" else "bare"}`, if glove then { hand = palm, black = dark } else { hand = palm })
		local thigh = if o.pants.skirt then "limb_thighbare" elseif o.pants.short then "limb_thighshort" else "limb_thigh"
		put(side .. "UpperLeg", thigh, if o.pants.skirt then { skin = skin } elseif o.pants.short then { skin = skin, pants = pants } else { pants = pants }, thick)
		if o.pants.skirt or o.pants.short then
			put(side .. "LowerLeg", "limb_shinbare", { skin = skin, sock = { rgb(240, 240, 240), M.Fabric } }, thick)
		else
			put(side .. "LowerLeg", "limb_shin", { pants = pants }, thick)
		end
		put(side .. "Foot", if o.shoes.high then "shoe_high" else "shoe_low", {
			shoe = { o.shoes.color, M.Leather }, sole = { o.shoes.sole, M.Rubber }, lace = if o.shoes.high then steel else { o.shoes.sole:Lerp(rgb(255, 255, 255), 0.5), M.Fabric },
		})
	end
	Kit.detailed(model)
end

export type Options = { humanoid: boolean?, name: string? }

function CharacterFactory.build(appearance: { [string]: any }, options: Options?): Model
	local opts: Options = options or {}
	local o = resolve(appearance)
	local model = Instance.new("Model")
	model.Name = opts.name or "Character"
	model:AddTag("Rig")
	local w: number = o.width
	local skin: Color3 = o.skin
	local top = o.top
	local shiny = if top.shiny then 0.25 else 0

	local root = Kit.new(CFrame.new(0, 3, 0), model):boxAt(CFrame.new(), Vector3.new(2, 2, 1), skin, M.SmoothPlastic, { Transparency = 1, CastShadow = false })
	root.Name = "HumanoidRootPart"
	model.PrimaryPart = root

	-- Huesos: la propia pieza es la carne; los cilindros llevan su eje girado a vertical
	local bones: Bones = { HumanoidRootPart = root }
	local frames: { [string]: CFrame } = { HumanoidRootPart = CFrame.new(0, 3, 0) }
	local rotation: { [string]: CFrame } = { HumanoidRootPart = CFrame.new() }
	local sleeve: Color3 = top.sleeve or top.color
	local pants: Color3 = o.pants.color
	local legSkin = o.pants.short or o.pants.skirt
	local hand: Color3 = o.gloves.color or skin
	local spec: { [string]: { any } } = {
		LowerTorso = { "box", Vector3.new(1.08 * w, 0.56, 0.7), pants },
		UpperTorso = { "box", Vector3.new(1.24 * w, 1.5, 0.74), top.color },
		Head = { "ball", 0.62, skin },
		UpperArm = { "cyl", 0.23, 0.95, sleeve },
		LowerArm = { "cyl", 0.18, 0.92, if top.short then skin else sleeve },
		Hand = { "ball", 0.2, hand },
		UpperLeg = { "cyl", 0.26, 1.12, pants },
		LowerLeg = { "cyl", 0.2, 1.1, if legSkin then skin else pants },
		Foot = { "box", Vector3.new(0.42, 0.34, 0.9), o.shoes.color },
	}
	for _, s in skeleton(w) do
		local name, parentName = s[1] :: string, s[2] :: string
		local kind = string.gsub(string.gsub(name, "^Left", ""), "^Right", "")
		local d = spec[kind]
		local frame = frames[parentName] * CFrame.new(s[4]) * CFrame.new(s[5]):Inverse()
		local k = Kit.new(frame, model)
		local rot = CFrame.new()
		local part: BasePart
		if d[1] == "box" then
			part = k:boxAt(if kind == "Foot" then CFrame.new(0, 0, -0.16) else CFrame.new(), d[2], d[3], M.SmoothPlastic)
			rot = if kind == "Foot" then CFrame.new(0, 0, -0.16) else CFrame.new()
		elseif d[1] == "ball" then
			part = k:ball(0, 0, 0, d[2], d[3], M.SmoothPlastic)
		else
			part = k:rod(UP, d[2], d[3], d[4], M.SmoothPlastic)
			rot = UP
		end
		part.Name = name
		part.CanCollide = kind == "UpperTorso" or kind == "Head"
		part.CanQuery = false
		if shiny > 0 and (kind == "UpperTorso" or kind == "UpperArm" or kind == "LowerArm") then
			part.Reflectance = shiny
		end
		if o.gloves.neon and kind == "Hand" then
			part.Material = M.Neon
		end
		bones[name], frames[name], rotation[name] = part, frame, rot
		local j = Instance.new("Motor6D")
		j.Name = s[3] :: string
		j.C0 = rotation[parentName]:Inverse() * CFrame.new(s[4])
		j.C1 = rot:Inverse() * CFrame.new(s[5])
		j.Part0 = bones[parentName]
		j.Part1 = part
		j.Parent = part
	end

	-- Complementos: se sueldan al hueso del que cuelgan
	local function on(bone: string): Kit.Kit
		local g = Instance.new("Model")
		g.Name = "Outfit_" .. bone
		g:SetAttribute("Bone", bone)
		g.Parent = model
		return Kit.new(frames[bone], g)
	end
	local function custom(slot: string, id: any, bone: string): boolean
		local name = `{slot}_{tostring(id)}`
		local players, others = ReplicatedStorage:FindFirstChild("CharacterAssets"), ReplicatedStorage:FindFirstChild("CustomerAssets")
		-- Clientes y trabajadores pueden tener su propia versión
		local asset = (not opts.humanoid and others and others:FindFirstChild(name)) or (players and players:FindFirstChild(name))
		if asset and asset:IsA("Model") and asset.PrimaryPart then
			local c = asset:Clone()
			c:PivotTo(frames[bone])
			c:SetAttribute("Bone", bone)
			c.Name = "Outfit_" .. bone
			for _, p in c:GetDescendants() do
				if p:IsA("BasePart") then
					p:SetAttribute("MeshKeep", true)
				end
			end
			c.Parent = model
			return true
		end
		return false
	end
	for _, side in { "Left", "Right" } do
		on(side .. "UpperArm"):ball(0, 0.4, 0, 0.26, sleeve, M.SmoothPlastic, DECO)
		on(side .. "LowerArm"):ball(0, 0.42, 0, 0.19, sleeve, M.SmoothPlastic, DECO)
		on(side .. "LowerLeg"):ball(0, 0.5, 0, 0.21, if o.pants.skirt then skin else pants, M.SmoothPlastic, DECO)
		on(side .. "Foot"):boxAt(CFrame.new(0, -0.14, -0.16), Vector3.new(0.46, 0.1, 0.96), o.shoes.sole, M.Rubber, DECO)
		if o.shoes.high then
			on(side .. "LowerLeg"):rod(CFrame.new(0, -0.25, 0) * UP, 0.23, 0.6, o.shoes.color, M.Leather, DECO)
		end
	end
	local t = on("UpperTorso")
	local trim: Color3 = top.trim
	t:rod(CFrame.new(0, 0.78, 0) * UP, 0.2, 0.3, skin, M.SmoothPlastic, DECO)
	if top.logo then
		t:sign(0.27 * w, 0.08, -0.4, 0.3, 0.26, "PR", { color = trim, back = top.color, depth = 0.05, font = Enum.Font.LuckiestGuy }):SetAttribute("MeshKeep", true)
		t:sign(0, -0.24, 0.355, 0.86, 0.56, "PIZZA\nRUSH", { color = trim, back = top.color, depth = 0.05, yaw = 180, font = Enum.Font.LuckiestGuy }):SetAttribute("MeshKeep", true)
	end
	if top.stripes then
		for _, y in { 0.1, -0.3 } do
			t:deco(0, y, 0, 1.26 * w, 0.16, 0.77, trim)
		end
	end
	if top.zip then
		t:deco(0, -0.72, -0.38, 0.07, 1.4, 0.04, trim, M.Metal)
	end
	if top.buttons then
		for i = 0, 2 do
			t:ball(0, 0.4 - i * 0.42, -0.38, 0.05, trim, M.SmoothPlastic, DECO)
		end
	end
	if top.hood then
		t:ball(0, 0.62, 0.34, 0.36, trim, M.Fabric, DECO)
	end
	if top.apron then
		t:deco(0, -1.1, -0.42, 1 * w, 1.6, 0.08, rgb(250, 246, 236), M.Fabric)
	end
	on("LowerTorso"):deco(0, 0.18, 0, 1.12 * w, 0.16, 0.74, rgb(44, 36, 34), M.Leather)
	if o.pants.skirt then
		on("LowerTorso"):boxAt(CFrame.new(0, -0.55, 0), Vector3.new(1.3 * w, 1, 0.95), pants, M.Fabric, DECO)
	end
	local h = on("Head")
	faceOn(h, o)
	local helmet = o.helmet
	if o.chef then
		h:cyl(0, 0.45, 0, 0.66, 0.5, rgb(250, 250, 248), M.Fabric, DECO)
		h:ball(0, 1.15, 0, 0.72, rgb(250, 250, 248), M.Fabric, DECO)
	elseif helmet.style then
		if not custom("helmet", appearance.helmet, "Head") then
			helmetOn(h, helmet)
		end
	end
	if o.hairStyle and not o.chef and (not helmet.style or helmet.style == "crown") then
		if not custom("hair", appearance.hair, "Head") then
			hairOn(h, o.hairStyle, o.hairColor)
		end
	elseif o.hairStyle and (o.hairStyle == "long" or o.hairStyle == "ponytail" or o.hairStyle == "braids") then
		h:boxAt(CFrame.new(0, -0.62, 0.62) * CFrame.Angles(0.1, 0, 0), Vector3.new(if o.hairStyle == "long" then 1.2 else 0.4, 1.1, 0.3), o.hairColor, M.Fabric, DECO)
	end
	if o.accessory.style and not custom("accessory", appearance.accessory, "Head") then
		accessoryOn(h, t, o.accessory)
	end
	if o.backpack.color and not custom("backpack", appearance.backpack, "UpperTorso") then
		backpackOn(t, o.backpack)
	end

	-- Los complementos provisionales de la cabeza están dibujados para un radio de 0,75
	for _, g in model:GetChildren() do
		if g.Name == "Outfit_Head" then
			for _, p in g:GetChildren() do
				if p:IsA("BasePart") then
					local rel = frames.Head:ToObjectSpace(p.CFrame)
					p.Size *= HEAD_SCALE
					p.CFrame = frames.Head * (rel.Rotation + rel.Position * HEAD_SCALE)
				end
			end
		end
	end
	detail(model, o, bones, frames)

	for _, g in model:GetChildren() do
		local bone: any = g:GetAttribute("Bone")
		if bone then
			for _, p in g:GetDescendants() do
				if p:IsA("BasePart") then
					local weld = Instance.new("WeldConstraint")
					weld.Part0 = bones[bone]
					weld.Part1 = p
					weld.Parent = p
				end
			end
		end
	end
	for _, p in model:GetDescendants() do
		if p:IsA("BasePart") then
			p.Anchored = p == root and not opts.humanoid
			p.Massless = p ~= root
			if p ~= root and not bones[p.Name] then
				p.CanCollide = false
			end
		end
	end
	if opts.humanoid then
		root.CanCollide = true
		local humanoid = Instance.new("Humanoid")
		humanoid.RigType = Enum.HumanoidRigType.R15
		humanoid.AutomaticScalingEnabled = false
		humanoid.HipHeight = CharacterFactory.HIP_HEIGHT
		humanoid.WalkSpeed = 24
		humanoid.UseJumpPower = false
		humanoid.JumpHeight = 6
		humanoid.BreakJointsOnDeath = false
		humanoid.DisplayDistanceType = Enum.HumanoidDisplayDistanceType.None
		humanoid.HealthDisplayType = Enum.HumanoidHealthDisplayType.AlwaysOff
		humanoid.Parent = model
	else
		root.CanCollide = false
		if o.height ~= 1 then
			model:ScaleTo(o.height)
		end
	end
	return model
end

return CharacterFactory
