--!strict
-- Crea en este dispositivo las mallas que describen Cars, Bikes, People, Nature, Street y Facade.
-- No necesita subir nada a Roblox. Si el juego publicado no tiene activado «Allow Mesh / Image APIs»
-- (o falta memoria), `supported()` es falso y se siguen viendo las piezas provisionales.
local AssetService = game:GetService("AssetService")
local Shape = require(script.Parent.Shape)

local MeshLibrary = {}
type Set = { [string]: Shape.Shape }
export type Template = { part: MeshPart, offset: Vector3, size: Vector3 }
export type Templates = { [string]: Template }

local Bikes = require(script.Parent.Bikes)
local Cars = require(script.Parent.Cars)
-- Familia → tabla de constructores, o función que interpreta el resto del nombre ("wheel_1.18_0.7_5")
local FAMILIES: { [string]: any } = {
	car = Cars,
	wheels = Cars.wheels,
	bike = Bikes.body,
	fork = Bikes.fork,
	case = Bikes.case,
	bar = Bikes.bar,
	wheel = Bikes.wheel,
	pipe = Bikes.pipe,
	vinyl = Bikes.vinyl,
}
local Nature = require(script.Parent.Nature)
FAMILIES.tree = Nature.tree
for _, module in { require(script.Parent.People), require(script.Parent.Street), require(script.Parent.Facade) } :: { any } do
	for family, builders in module do
		if type(builders) == "table" or type(builders) == "function" then
			FAMILIES[family] = builders
		end
	end
end
-- Menos hojas por árbol en dispositivos modestos. Vale para los conjuntos que aún no se han creado.
function MeshLibrary.setFoliage(k: number)
	Nature.detail = k
end
MeshLibrary.FAMILIES = FAMILIES

local ready: { [string]: Templates } = {}
local waiting: { [string]: { (Templates) -> () } } = {}
local queue: { string } = {}
local working = false
local supported: boolean? = nil
MeshLibrary.failure = nil :: string?
MeshLibrary.budget = 0.005 -- segundos de trabajo por fotograma
MeshLibrary.built = 0

local function builderOf(name: string): (() -> Set)?
	local family, item = string.match(name, "^(%a+)_(.+)$")
	local set: any = if family then FAMILIES[family] else nil
	if type(set) == "function" then
		local fn = set :: (string?) -> Set
		return function()
			return fn(item)
		end
	end
	return if set then set[item] else nil
end

local function upload(shape: Shape.Shape): Template
	local b = shape:bounds()
	local mesh = AssetService:CreateEditableMesh()
	if not mesh then
		error("sin memoria para mallas")
	end
	local m: any = mesh
	local cx, cy, cz = b.cx, b.cy, b.cz
	local vertices, normals = table.create(#shape.px), table.create(#shape.nx)
	for i = 1, #shape.px do
		vertices[i] = m:AddVertex(Vector3.new(shape.px[i] - cx, shape.py[i] - cy, shape.pz[i] - cz))
	end
	Shape.breathe()
	for i = 1, #shape.nx do
		normals[i] = m:AddNormal(Vector3.new(shape.nx[i], shape.ny[i], shape.nz[i]))
	end
	Shape.breathe()
	local tp, tn = shape.tp, shape.tn
	for i = 1, #tp, 3 do
		local face = m:AddTriangle(vertices[tp[i]], vertices[tp[i + 1]], vertices[tp[i + 2]])
		m:SetFaceNormals(face, { normals[tn[i]], normals[tn[i + 1]], normals[tn[i + 2]] })
		if i % 600 == 1 then
			Shape.breathe()
		end
	end
	m:RemoveUnused()
	local content = Content.fromObject(mesh)
	-- Contenido compacto: libera la memoria de edición. Si la versión de Roblox no lo tiene, se usa la malla editable.
	local okay, result, compact = pcall(function()
		return (AssetService :: any):CreateDataModelContentAsync(content)
	end)
	local options = { CollisionFidelity = Enum.CollisionFidelity.Box, RenderFidelity = Enum.RenderFidelity.Automatic }
	local part: MeshPart? = nil
	if okay and compact and tostring(result) == "Enum.CreateContentResult.Success" then
		local made, value = pcall(function()
			return AssetService:CreateMeshPartAsync(compact, options)
		end)
		if made then
			part = value
			mesh:Destroy()
		end
	end
	local p = part or AssetService:CreateMeshPartAsync(content, options)
	p.Name = "Mesh"
	p.CanCollide, p.CanQuery, p.CanTouch = false, false, false
	p.Massless = true
	return { part = p, offset = Vector3.new(cx, cy, cz), size = Vector3.new(b.sx, b.sy, b.sz) }
end

-- ¿Deja Roblox crear mallas aquí? Se prueba una vez con un triángulo.
function MeshLibrary.supported(): boolean
	if supported == nil then
		local ok, err = pcall(function()
			local s = Shape.new()
			s:box(CFrame.new(), 1, 1, 1, 0, 1)
			upload(s).part:Destroy()
		end)
		supported = ok
		if not ok then
			MeshLibrary.failure = tostring(err)
			warn("[Pizza Rush] Modelos detallados desactivados. Actívalos en Configuración del juego → Seguridad → «Allow Mesh / Image APIs». Motivo: " .. tostring(err))
		end
	end
	return supported :: boolean
end

local function work()
	while #queue > 0 do
		local name = table.remove(queue, 1) :: string
		local builder = builderOf(name)
		local out: Templates = {}
		local ok, err = pcall(function()
			for slot, shape in (builder :: any)() do
				if #shape.tp > 0 then
					out[slot] = upload(shape)
				end
			end
		end)
		local callbacks = waiting[name] or {}
		waiting[name] = nil
		if ok then
			ready[name] = out
			MeshLibrary.built += 1
			for _, fn in callbacks do
				task.spawn(fn, out)
			end
		else
			-- Se quedan las piezas provisionales de este modelo
			MeshLibrary.failure = `{name}: {err}`
			warn("[Pizza Rush] No se pudo crear la malla " .. name .. ": " .. tostring(err))
		end
		Shape.breathe()
	end
	working = false
end

function MeshLibrary.exists(name: string): boolean
	return builderOf(name) ~= nil
end

function MeshLibrary.get(name: string): Templates?
	return ready[name]
end

-- Llama a fn cuando el conjunto esté listo (enseguida si ya lo está). `first`: se adelanta en la cola.
function MeshLibrary.request(name: string, fn: (Templates) -> (), first: boolean?)
	local done = ready[name]
	if done then
		fn(done)
		return
	end
	if not builderOf(name) or not MeshLibrary.supported() then
		return
	end
	if waiting[name] then
		table.insert(waiting[name], fn)
		return
	end
	waiting[name] = { fn }
	table.insert(queue, if first then 1 else #queue + 1, name)
	if not working then
		working = true
		local since = os.clock()
		local worker: thread
		Shape.breathe = function()
			-- Solo cede el hilo de trabajo: quien use Shape desde otro sitio no se detiene
			if coroutine.running() == worker and os.clock() - since > MeshLibrary.budget then
				task.wait()
				since = os.clock()
			end
		end
		worker = task.defer(work)
	end
end

return MeshLibrary
