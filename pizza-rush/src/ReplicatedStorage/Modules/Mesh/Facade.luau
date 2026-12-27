--!nonstrict
--!native
--!optimize 2
-- Arquitectura: paños de fachada con ventanas, escaparates, toldos y piezas de casa y azotea.
-- Origen: pie del muro, centrado; el muro es el plano Z = 0 y la calle queda en -Z.
local Shape = require(script.Parent.Shape)

local Facade = {}
type Shape = Shape.Shape
type Set = { [string]: Shape }
local CF = CFrame.new
local ANG = CFrame.Angles
local PI = math.pi
local sin, cos, abs, max, min = math.sin, math.cos, math.abs, math.max, math.min

-- Módulo de fachada: cada hueco mide 10 × 11 antes de escalar
Facade.CELL = Vector2.new(10, 11)

local function set(): Set
	return setmetatable({}, {
		__index = function(self: any, name: string)
			local s = Shape.new()
			rawset(self, name, s)
			return s
		end,
	}) :: any
end

-- Azar repetible por hueco
local function roll(c: number, r: number, k: number): number
	local v = sin(c * 12.9898 + r * 78.233 + k * 37.719) * 43758.5453
	return v - math.floor(v)
end

-- Marco rectangular visto desde la calle
local function ring(s: Shape, x0: number, y0: number, x1: number, y1: number, t: number, z: number, zb: number?)
	local b = zb or 0
	s:block(x0, y0, z, x0 + t, y1, b, "b")
	s:block(x1 - t, y0, z, x1, y1, b, "b")
	s:block(x0 + t, y0, z, x1 - t, y0 + t, b, "blr")
	s:block(x0 + t, y1 - t, z, x1 - t, y1, b, "blr")
end
local function pane(s: Shape, x0: number, y0: number, x1: number, y1: number, z: number)
	s:block(x0, y0, z, x1, y1, z + 0.02, "blrud")
end
-- Estores y cortinas a distinta altura: que no parezcan todas iguales
local function blind(s: Shape, x0: number, y0: number, x1: number, y1: number, c: number, r: number)
	local v = roll(c, r, 1)
	if v < 0.3 then
		pane(s, x0, y1 - (y1 - y0) * (0.25 + v), x1, y1, -0.075)
	elseif v < 0.5 then
		local w = (x1 - x0) * 0.2
		pane(s, x0, y0, x0 + w, y1, -0.075)
		pane(s, x1 - w, y0, x1, y1, -0.075)
	end
end

local CELLS: { [string]: (s: Set, x: number, y: number, c: number, r: number) -> () } = {}
local LINES: { [string]: (s: Set, w: number, cols: number, rows: number) -> () } = {}

-- Ventana de guillotina con alféizar y dintel de piedra
function CELLS.sash(s, x, y, c, r)
	s.trim:block(x - 2.75, y + 2.15, -0.6, x + 2.75, y + 2.6, 0, "b")
	s.trim:block(x - 2.65, y + 8.9, -0.32, x + 2.65, y + 9.6, 0, "b")
	s.trim:block(x - 0.45, y + 8.9, -0.46, x + 0.45, y + 9.8, 0, "b")
	ring(s.frame, x - 2.25, y + 2.6, x + 2.25, y + 8.9, 0.26, -0.24)
	s.frame:block(x - 2, y + 5.6, -0.2, x + 2, y + 5.9, 0, "blr")
	s.frame:block(x - 0.08, y + 5.9, -0.16, x + 0.08, y + 8.64, 0, "bud")
	pane(s.glass, x - 2, y + 2.8, x + 2, y + 8.7, -0.05)
	blind(s.shade, x - 2, y + 2.8, x + 2, y + 8.7, c, r)
end
-- Balconera con contraventanas y barandilla de forja
function CELLS.french(s, x, y, c, r)
	s.trim:block(x - 2.3, y + 0.75, -0.95, x + 2.3, y + 1.1, 0, "b")
	s.trim:block(x - 2.2, y + 9.1, -0.4, x + 2.2, y + 9.55, 0, "b")
	ring(s.frame, x - 1.75, y + 1.1, x + 1.75, y + 9.1, 0.24, -0.22)
	s.frame:block(x - 0.14, y + 1.1, -0.2, x + 0.14, y + 8.9, 0, "bud")
	for _, h in { 3.4, 5.4, 7.4 } do
		s.frame:block(x - 1.5, y + h, -0.14, x + 1.5, y + h + 0.12, 0, "blr")
	end
	pane(s.glass, x - 1.55, y + 1.3, x + 1.55, y + 8.9, -0.05)
	blind(s.shade, x - 1.55, y + 1.3, x + 1.55, y + 8.9, c, r)
	for _, sx in { -1, 1 } do
		local a, b = x + sx * 1.8, x + sx * 3.35
		local x0, x1 = min(a, b), max(a, b)
		ring(s.shutter, x0, y + 1.15, x1, y + 9.05, 0.2, -0.26)
		-- Lamas inclinadas
		for i = 0, 5 do
			local h = y + 1.5 + i * 1.23
			s.shutter:block(x0 + 0.2, h, -0.2, x1 - 0.2, h + 0.9, 0, "blrd")
		end
	end
	s.rail:block(x - 2.2, y + 4.1, -0.92, x + 2.2, y + 4.24, -0.78)
	s.rail:block(x - 2.2, y + 1.3, -0.9, x + 2.2, y + 1.38, -0.8, "lr")
	for i = 0, 8 do
		local h = x - 2.12 + i * 0.53
		s.rail:block(h - 0.03, y + 1.1, -0.88, h + 0.03, y + 4.1, -0.82, "udb")
	end
	for _, sx in { -1, 1 } do
		s.rail:block(x + sx * 2.17 - 0.04, y + 4.1, -0.85, x + sx * 2.17 + 0.04, y + 4.22, 0, "fb")
	end
end
-- Hueco cuadrado con marco profundo de hormigón
function CELLS.punched(s, x, y, c, r)
	ring(s.trim, x - 3.6, y + 2.2, x + 3.6, y + 9.2, 0.42, -0.75)
	ring(s.frame, x - 3.18, y + 2.62, x + 3.18, y + 8.78, 0.18, -0.2)
	s.frame:block(x + 0.95, y + 2.8, -0.18, x + 1.13, y + 8.6, 0, "bud")
	s.frame:block(x - 3, y + 4.1, -0.16, x + 0.95, y + 4.26, 0, "blr")
	pane(s.glass, x - 3.1, y + 2.7, x + 3.1, y + 8.7, -0.05)
	blind(s.shade, x - 3.1, y + 2.7, x + 0.95, y + 8.7, c, r)
end
-- Banda corrida de oficina
function CELLS.ribbon(s, x, y, c, r)
	s.frame:block(x - 5.09, y + 3, -0.34, x - 4.91, y + 9, 0, "bud")
	s.frame:block(x - 1.76, y + 3, -0.2, x - 1.64, y + 9, 0, "bud")
	s.frame:block(x + 1.64, y + 3, -0.2, x + 1.76, y + 9, 0, "bud")
	blind(s.shade, x - 4.9, y + 3.2, x - 1.8, y + 8.8, c, r)
	blind(s.shade, x - 1.6, y + 3.2, x + 1.6, y + 8.8, c, r + 17)
end
function LINES.ribbon(s, w, _, rows)
	for r = 0, rows - 1 do
		local y = r * 11
		pane(s.glass, -w / 2, y + 3.1, w / 2, y + 8.9, -0.05)
		s.frame:block(-w / 2 - 0.1, y + 2.8, -0.42, w / 2 + 0.1, y + 3.1, 0, "b")
		s.frame:block(-w / 2, y + 8.9, -0.3, w / 2, y + 9.1, 0, "b")
		-- Juntas del panel de antepecho
		s.trim:block(-w / 2, y + 0.55, -0.12, w / 2, y + 2.5, 0, "b")
		s.trim:block(-w / 2 - 0.15, y + 9.4, -0.55, w / 2 + 0.15, y + 9.75, 0, "b")
	end
end
-- Muro cortina: montantes, travesaños y antepecho opaco en cada forjado
function CELLS.curtain(s, x, y, c, r)
	s.frame:block(x - 0.07, y, -0.16, x + 0.07, y + 11, 0, "bud")
	blind(s.shade, x - 4.8, y + 2.7, x - 0.1, y + 10.7, c, r)
	blind(s.shade, x + 0.1, y + 2.7, x + 4.8, y + 10.7, c, r + 29)
end
function LINES.curtain(s, w, cols, rows)
	for c = 0, cols do
		local x = -w / 2 + c * 10
		s.frame:block(x - 0.12, 0, -0.75, x + 0.12, rows * 11, 0, "bud")
	end
	for r = 0, rows - 1 do
		local y = r * 11
		pane(s.trim, -w / 2, y + 0.1, w / 2, y + 2.4, -0.07)
		s.frame:block(-w / 2, y - 0.1, -0.3, w / 2, y + 0.1, 0, "blr")
		s.frame:block(-w / 2, y + 2.4, -0.2, w / 2, y + 2.56, 0, "blr")
	end
end
-- Rascacielos clásico: pilastras de piedra y paños metálicos entre plantas
function CELLS.deco(s, x, y, c, r)
	for _, o in { -2, 2 } do
		ring(s.frame, x + o - 1.45, y + 2.9, x + o + 1.45, y + 10.4, 0.2, -0.2)
		s.frame:block(x + o - 1.25, y + 6.6, -0.16, x + o + 1.25, y + 6.8, 0, "blr")
		pane(s.glass, x + o - 1.3, y + 3, x + o + 1.3, y + 10.3, -0.05)
		blind(s.shade, x + o - 1.25, y + 3.1, x + o + 1.25, y + 10.2, c + o, r)
		-- Relieve en abanico del antepecho
		s.metal:block(x + o - 1.45, y + 0.2, -0.14, x + o + 1.45, y + 2.7, 0, "b")
		for i = -1, 1 do
			s.metal:block(x + o + i * 0.75 - 0.16, y + 0.5, -0.34, x + o + i * 0.75 + 0.16, y + 2.2 - abs(i) * 0.5, -0.14, "bd")
		end
	end
end
function LINES.deco(s, w, cols, rows)
	for c = 0, cols do
		local x = -w / 2 + c * 10
		s.trim:block(x - 1.1, 0, -1, x + 1.1, rows * 11, 0, "bud")
		s.trim:block(x - 0.5, 0, -1.4, x + 0.5, rows * 11, -1, "bud")
		if c < cols then
			s.trim:block(x + 4.65, 0, -0.6, x + 5.35, rows * 11, 0, "bud")
		end
	end
end
-- Nave de ladrillo: ventanal de acero de muchos cristales
function CELLS.steel(s, x, y, c, r)
	s.trim:block(x - 3.9, y + 1.1, -0.5, x + 3.9, y + 1.55, 0, "b")
	s.trim:block(x - 3.8, y + 9.7, -0.3, x + 3.8, y + 10.4, 0, "b")
	ring(s.frame, x - 3.5, y + 1.55, x + 3.5, y + 9.7, 0.2, -0.22)
	for i = 1, 4 do
		s.frame:block(x - 3.5 + i * 1.4 - 0.05, y + 1.7, -0.14, x - 3.5 + i * 1.4 + 0.05, y + 9.6, 0, "bud")
		s.frame:block(x - 3.4, y + 1.55 + i * 1.63 - 0.05, -0.14, x + 3.4, y + 1.55 + i * 1.63 + 0.05, 0, "blr")
	end
	-- Hoja basculante entreabierta
	if roll(c, r, 3) < 0.4 then
		ring(s.frame, x - 0.75, y + 4.8, x + 0.75, y + 6.4, 0.12, -0.5, -0.3)
	end
	pane(s.glass, x - 3.4, y + 1.7, x + 3.4, y + 9.6, -0.05)
end
-- Terraza: corredera, forjado, separadores y barandilla de cristal o barrotes
local function terrace(s: Set, x: number, y: number, c: number, r: number)
	ring(s.frame, x - 4.1, y + 0.6, x + 4.1, y + 9, 0.24, -0.2)
	s.frame:block(x - 0.16, y + 0.8, -0.2, x + 0.16, y + 8.8, 0, "bud")
	pane(s.glass, x - 3.9, y + 0.8, x + 3.9, y + 8.8, -0.05)
	blind(s.shade, x - 3.86, y + 0.84, x - 0.16, y + 8.76, c, r)
	s.trim:block(x - 5.2, y + 0.5, -4.4, x - 4.8, y + 10.5, 0, "bu")
	-- Sillas y plantas en algunas terrazas
	local v = roll(c, r, 5)
	if v < 0.35 then
		s.shade:block(x + 1.2, y + 0.5, -2.8, x + 2.6, y + 1.9, -1.4, "d")
		s.shade:block(x + 1.2, y + 1.9, -1.7, x + 2.6, y + 3.4, -1.4, "d")
	elseif v < 0.6 then
		s.pot:block(x - 3.6, y + 0.5, -4.2, x - 1.6, y + 1.6, -3.3, "d")
		for i = 0, 6 do
			local a = i * 2.4
			s.plant:leaf(x - 2.6 + 0.6 * cos(a), y + 1.5, -3.75, Vector3.new(cos(a) * 0.5, 1.6, sin(a) * 0.4), Vector3.new(-sin(a), 0, cos(a)) * 0.3, Vector3.new(cos(a), 0.5, sin(a)).Unit, 0.1)
		end
	end
end
function CELLS.balcony(s, x, y, c, r)
	terrace(s, x, y, c, r)
	s.rail:block(x - 0.07, y + 0.5, -4.82, x + 0.07, y + 3.9, -4.7, "ud")
	s.rail:block(x + 4.93, y + 0.5, -4.82, x + 5.07, y + 3.9, -4.7, "ud")
end
function CELLS.iron(s, x, y, c, r)
	terrace(s, x, y, c, r)
	for i = 0, 15 do
		local h = x - 4.7 + i * 0.627
		s.rail:block(h - 0.035, y + 0.7, -4.8, h + 0.035, y + 3.8, -4.72, "ud")
	end
end
local function slabs(s: Set, w: number, rows: number, glass: boolean)
	for r = 0, rows - 1 do
		local y = r * 11
		s.trim:block(-w / 2 - 0.2, y - 0.35, -5, w / 2 + 0.2, y + 0.5, 0, "b")
		s.trim:block(w / 2 - 0.2, y + 0.5, -4.4, w / 2 + 0.2, y + 10.5, 0, "bu")
		s.rail:block(-w / 2, y + 3.8, -4.86, w / 2, y + 3.98, -4.64)
		for _, sx in { -1, 1 } do
			s.rail:block(sx * w / 2 - 0.08, y + 3.8, -4.7, sx * w / 2 + 0.08, y + 3.98, 0, "b")
		end
		if glass then
			s.panel:block(-w / 2, y + 0.75, -4.79, w / 2, y + 3.7, -4.73)
		else
			s.rail:block(-w / 2, y + 0.68, -4.82, w / 2, y + 0.8, -4.7)
		end
	end
end
function LINES.balcony(s, w, _, rows)
	slabs(s, w, rows, true)
end
function LINES.iron(s, w, _, rows)
	slabs(s, w, rows, false)
end

-- facade_estilo_columnas_plantas
function Facade.facade(item: string): Set
	local p = string.split(item, "_")
	local style, cols, rows = p[1], tonumber(p[2]) :: number, tonumber(p[3]) :: number
	local s = set()
	local w = cols * 10
	if LINES[style] then
		LINES[style](s, w, cols, rows)
	end
	local cell = CELLS[style]
	for r = 0, rows - 1 do
		for c = 0, cols - 1 do
			cell(s, -w / 2 + 5 + c * 10, r * 11, c, r)
		end
		Shape.breathe()
	end
	return s
end

-- Muro cortina de una torre redonda: radio 30, plantas de 12. drum_plantas
function Facade.drum(item: string): Set
	local rows = tonumber(item) :: number
	local s = set()
	local n = 48
	local function hoop(shape: Shape, r0: number, r1: number, y0: number, y1: number)
		shape:grid(n, 3, function(i, j)
			local a = i / n * PI * 2
			local r = if j == 1 or j == 2 then r1 else r0
			return cos(a) * r, if j < 2 then y0 else y1, sin(a) * r
		end)
		shape:close(false, 30)
	end
	for i = 0, n / 2 - 1 do
		local turn = ANG(0, i / n * PI * 4, 0)
		s.frame:box(turn * CF(0, rows * 6, -30.25), 0.3, rows * 12, 0.9, 0.02, 1)
	end
	for r = 0, rows - 1 do
		hoop(s.frame, 30, 30.55, r * 12 - 0.14, r * 12 + 0.14)
		hoop(s.trim, 30, 30.12, r * 12 + 0.14, r * 12 + 2.5)
		hoop(s.frame, 30, 30.3, r * 12 + 2.5, r * 12 + 2.68)
	end
	return s
end
-- Chapa grecada: clad_ondas, tramo de 10 × 10 (se estira a lo ancho del muro)
function Facade.clad(item: string): Set
	local waves = tonumber(item) :: number
	local s = set()
	s.body:grid(waves * 4, 1, function(i, j)
		local k = i % 4
		return -5 + 10 * (i // 4 + ({ 0, 0.32, 0.5, 0.82 })[k + 1]) / waves, 10 * j, if k < 2 then -0.05 else -0.35
	end)
	s.body:close(false, 10, true)
	return s
end

------------------------------------------------------------------ planta baja: tramo de 12 × 11
Facade.front = {}
local function shell(s: Set, base: number)
	-- Pilastras con basa y capitel
	for _, sx in { -1, 1 } do
		s.trim:block(sx * 5.6 - 0.4, 0, -0.5, sx * 5.6 + 0.4, 10.2, 0, "b")
		s.trim:block(sx * 5.6 - 0.52, 0, -0.62, sx * 5.6 + 0.52, 1.1, 0, "b")
		s.trim:block(sx * 5.6 - 0.52, 9.6, -0.64, sx * 5.6 + 0.52, 10.2, 0, "b")
	end
	s.trim:block(-6, 10.2, -0.55, 6, 10.7, 0, "b")
	s.trim:block(-6, 10.7, -0.9, 6, 11, 0, "b")
	if base > 0 then
		s.panel:block(-5.2, 0, -0.3, 5.2, base, 0, "blr")
	end
end
-- Escaparate: zócalo, luna grande y montante superior
function Facade.front.shop(): Set
	local s = set()
	shell(s, 1.5)
	for i = 0, 2 do
		ring(s.panel, -5 + i * 3.4, 0.25, -1.8 + i * 3.4, 1.25, 0.14, -0.38, -0.3)
	end
	ring(s.frame, -5.2, 1.5, 5.2, 9.6, 0.28, -0.3)
	s.frame:block(-5, 7.6, -0.26, 5, 7.8, 0, "blr")
	for _, x in { -1.75, 1.75 } do
		s.frame:block(x - 0.08, 1.7, -0.24, x + 0.08, 9.4, 0, "bud")
	end
	pane(s.glass, -5, 1.7, 5, 9.4, -0.06)
	return s
end
-- Puerta doble con escaparates estrechos
function Facade.front.door(): Set
	local s = set()
	shell(s, 0)
	s.panel:block(-5.2, 0, -0.3, -2.7, 1.5, 0, "bl")
	s.panel:block(2.7, 0, -0.3, 5.2, 1.5, 0, "br")
	for _, sx in { -1, 1 } do
		local a, b = min(sx * 5.2, sx * 2.7), max(sx * 5.2, sx * 2.7)
		ring(s.frame, a, 1.5, b, 9.6, 0.22, -0.3)
		pane(s.glass, a + 0.2, 1.7, b - 0.2, 9.4, -0.06)
		-- Hojas de la puerta con zócalo y tirador
		local c, d = min(sx * 0.03, sx * 2.6), max(sx * 0.03, sx * 2.6)
		ring(s.frame, c, 0.1, d, 7.7, 0.3, -0.26)
		s.frame:block(c + 0.3, 0.4, -0.22, d - 0.3, 1.3, 0, "blr")
		pane(s.glass, c + 0.2, 1.3, d - 0.2, 7.5, -0.06)
		s.metal:tube({ { sx * 0.5, 3, -0.26 }, { sx * 0.5, 3.05, -0.55 }, { sx * 0.5, 5.2, -0.55 }, { sx * 0.5, 5.25, -0.26 } }, 0.07, 6)
	end
	ring(s.frame, -2.7, 7.7, 2.7, 9.6, 0.2, -0.3)
	pane(s.glass, -2.5, 7.9, 2.5, 9.4, -0.06)
	s.trim:block(-3, 0, -0.9, 3, 0.12, 0, "bd")
	return s
end
-- Vestíbulo de oficinas: lunas de suelo a techo con marquesina fina
function Facade.front.lobby(): Set
	local s = set()
	for _, x in { -6, -2, 2, 6 } do
		s.frame:block(x - 0.12, 0, -0.42, x + 0.12, 10.4, 0, "bud")
	end
	for _, y in { 0, 7.6, 10.2 } do
		s.frame:block(-6, y, -0.34, 6, y + 0.24, 0, "b")
	end
	pane(s.glass, -6, 0.2, 6, 10.3, -0.06)
	s.trim:block(-6, 10.44, -0.8, 6, 11, 0, "b")
	return s
end
-- Portón de almacén enrollable con topes y foco
function Facade.front.dock(): Set
	local s = set()
	for i = 0, 18 do
		s.panel:block(-5, 0.2 + i * 0.52, -0.26, 5, 0.2 + i * 0.52 + 0.4, 0, "blr")
	end
	pane(s.dark, -5, 0, 5, 10.1, -0.08)
	for _, sx in { -1, 1 } do
		s.frame:block(sx * 5.25 - 0.3, 0, -0.5, sx * 5.25 + 0.3, 10.4, 0, "b")
		s.dark:block(sx * 4 - 0.45, 1.6, -0.95, sx * 4 + 0.45, 3.4, 0, "b")
	end
	s.frame:block(-5.6, 10.1, -1, 5.6, 11, 0, "b")
	s.dark:block(-5, 0, -0.34, 5, 0.22, 0, "b")
	return s
end

-- Toldo de lona de 10 de ancho con faldón ondulado; franjas a y b
Facade.awning = {}
function Facade.awning.striped(): Set
	local s = set()
	local n = 10
	for i = 0, n - 1 do
		local x0, x1 = -5 + i, -4 + i
		local shape = if i % 2 == 0 then s.a else s.b
		local function at(u: number, v: number): (number, number, number)
			local t = v
			return x0 + (x1 - x0) * u, 2.5 - 1.9 * t - 0.16 * sin(t * PI), -0.05 - 4.6 * t
		end
		shape:panel(1, 5, at, function(u, v)
			local x, y, z = at(u, v)
			return x, y - 0.05, z
		end, 60)
		shape:panel(5, 1, function(u, v)
			return x0 + u, 0.6 - v * (0.55 + 0.22 * sin(u * PI)), -4.65
		end, function(u, v)
			return x0 + u, 0.6 - v * (0.55 + 0.22 * sin(u * PI)), -4.6
		end, 60)
	end
	for _, sx in { -1, 1 } do
		s.arm:tube({ { sx * 4.8, 0.1, -0.1 }, { sx * 4.8, 0.55, -4.55 } }, 0.06, 5)
		s.arm:tube({ { sx * 4.8, 2.4, -0.1 }, { sx * 4.8, 0.62, -4.55 } }, 0.05, 5)
	end
	s.arm:tube({ { -4.95, 0.58, -4.58 }, { 4.95, 0.58, -4.58 } }, 0.06, 5)
	return s
end

------------------------------------------------------------------ casas
Facade.home = {}
-- Ventana de 5 × 5 con contraventanas; origen en el centro del alféizar
function Facade.home.window(): Set
	local s = set()
	s.trim:block(-2.95, -0.45, -0.62, 2.95, -0.05, 0, "b")
	ring(s.trim, -2.85, -0.1, 2.85, 5.45, 0.36, -0.26)
	s.trim:block(-3.05, 5.45, -0.42, 3.05, 5.75, 0, "b")
	ring(s.frame, -2.5, 0.2, 2.5, 5.1, 0.2, -0.2)
	s.frame:block(-0.12, 0.4, -0.2, 0.12, 4.9, 0, "bud")
	for _, sx in { -1, 1 } do
		local a, b = min(sx * 0.12, sx * 2.3), max(sx * 0.12, sx * 2.3)
		s.frame:block(a, 2.55, -0.14, b, 2.7, 0, "blr")
		s.frame:block((a + b) / 2 - 0.05, 0.4, -0.14, (a + b) / 2 + 0.05, 4.9, 0, "bud")
	end
	pane(s.glass, -2.4, 0.3, 2.4, 5, -0.05)
	pane(s.shade, -2.35, 0.4, -1.5, 4.95, -0.07)
	pane(s.shade, 1.5, 0.4, 2.35, 4.95, -0.07)
	return s
end
function Facade.home.shutters(): Set
	local s = set()
	for _, sx in { -1, 1 } do
		local x0, x1 = min(sx * 2.95, sx * 4.55), max(sx * 2.95, sx * 4.55)
		ring(s.shutter, x0, -0.05, x1, 5.45, 0.2, -0.28)
		s.shutter:block(x0 + 0.2, 2.6, -0.26, x1 - 0.2, 2.85, 0, "blr")
		for i = 0, 13 do
			local y = 0.2 + i * 0.36 + (if i > 6 then 0.18 else 0)
			local shape = s.shutter
			-- Lama inclinada
			local p = Shape.new()
			p:block(x0 + 0.2, 0, -0.2, x1 - 0.2, 0.28, 0, "blrd")
			for q = 1, #p.pz do
				if p.py[q] > 0.1 then
					p.pz[q] += 0.12
				end
				p.py[q] += y
			end
			shape:merge(p)
		end
	end
	return s
end
-- Jardinera con flores para colgar del alféizar
function Facade.home.flowers(): Set
	local s = set()
	s.pot:block(-2.4, -0.95, -1.25, 2.4, -0.1, -0.35, "")
	for i = 0, 46 do
		local x, z = -2.2 + 4.4 * roll(i, 1, 1), -0.8 + 0.35 * (roll(i, 2, 1) - 0.5)
		local a, lean = roll(i, 3, 1) * PI * 2, 0.25 + 0.6 * roll(i, 4, 1)
		local up = Vector3.new(cos(a) * lean, 0.75, sin(a) * lean - 0.2).Unit
		local side = up:Cross(Vector3.new(sin(a), 0.3, cos(a))).Unit
		s.plant:leaf(x, -0.15, z, up * (0.6 + 0.4 * roll(i, 5, 1)), side * 0.16, (up:Cross(side) + Vector3.new(0, 0.5, -0.5)).Unit, 0.03)
		if i % 2 == 0 then
			local p = Vector3.new(x, -0.1, z) + up * 0.7
			s.flower:ellipsoid(CF(p), 0.15, 0.12, 0.15, 6)
		end
	end
	return s
end
-- Puerta de casa con cuarterones, tejadillo sobre ménsulas y escalón; origen a ras de suelo
function Facade.home.door(): Set
	local s = set()
	s.trim:block(-2.65, 0, -0.34, -2.05, 8.2, 0, "b")
	s.trim:block(2.05, 0, -0.34, 2.65, 8.2, 0, "b")
	s.trim:block(-2.85, 8.2, -0.5, 2.85, 8.75, 0, "b")
	s.door:block(-2.05, 0.35, -0.12, 2.05, 8.2, 0, "b")
	for _, x in { -1.75, 0.15 } do
		for _, y in { { 0.75, 2.7 }, { 3.05, 5.5 } } do
			ring(s.door, x, y[1], x + 1.6, y[2], 0.16, -0.24, -0.12)
			s.door:block(x + 0.34, y[1] + 0.34, -0.2, x + 1.26, y[2] - 0.34, -0.12, "b")
		end
		ring(s.door, x, 5.85, x + 1.6, 7.85, 0.16, -0.24, -0.12)
		pane(s.glass, x + 0.14, 5.99, x + 1.46, 7.71, -0.15)
	end
	s.metal:lathe(CF(1.55, 4, -0.12) * ANG(-PI / 2, 0, 0), { { 0, 0 }, { 0.2, 0 }, { 0.2, 0.05 }, { 0.07, 0.08 }, { 0.07, 0.2 }, { 0.17, 0.27 }, { 0.17, 0.36 }, { 0, 0.42 } }, 12, 40)
	s.metal:block(-0.45, 2.75, -0.2, 0.45, 2.98, -0.12, "b")
	-- Tejadillo a dos aguas
	for _, sx in { -1, 1 } do
		s.trim:tube({ { sx * 2.4, 7.3, -0.1 }, { sx * 2.4, 7.7, -1.5 }, { sx * 2.4, 9, -2.2 } }, 0.13, 4)
		s.trim:block(sx * 2.4 - 0.14, 8.9, -2.6, sx * 2.4 + 0.14, 9.16, 0, "b")
		s.roof:plate(CF(0, 0, -1.3), { { 0, 10.9 }, { sx * 3.4, 9.1 }, { sx * 3.4, 9.35 }, { 0, 11.2 } }, 3, 0)
	end
	s.trim:plate(CF(0, 0, -2.45), { { -2.9, 9.12 }, { 2.9, 9.12 }, { 0, 10.75 } }, 0.16, 0)
	s.step:block(-2.9, 0, -2.6, 2.9, 0.35, 0, "bd")
	s.step:block(-3.3, 0, -3.6, 3.3, 0.17, -2.6, "bd")
	return s
end
-- Hoja de puerta de 4,5 × 7,9 con dos caras, centrada en el grosor. leaf_modelo
function Facade.leaf(item: string): Set
	local s = set()
	local design = tonumber(item) :: number
	-- Una cara; la otra es su reflejo girado media vuelta
	local function face(o: Set)
		local z = -0.17
		if design == 1 then
			ring(o.door, -1.5, 4.7, 1.5, 7.2, 0.2, z - 0.1, z)
			pane(o.glass, -1.3, 4.9, 1.3, 7, z - 0.03)
			o.door:block(-0.07, 4.9, z - 0.07, 0.07, 7, z, "bud")
			o.door:block(-1.3, 5.88, z - 0.07, 1.3, 6.02, z, "blr")
			for _, x in { -1.6, 0.15 } do
				ring(o.door, x, 0.9, x + 1.45, 4, 0.16, z - 0.09, z)
				o.door:block(x + 0.32, 1.22, z - 0.06, x + 1.13, 3.68, z, "b")
			end
		elseif design == 2 then
			for _, x in { -1.7, 0.15 } do
				for _, y in { { 0.7, 2.6 }, { 2.95, 5.4 }, { 5.75, 7.3 } } do
					ring(o.door, x, y[1], x + 1.55, y[2], 0.17, z - 0.09, z)
					o.door:block(x + 0.34, y[1] + 0.34, z - 0.07, x + 1.21, y[2] - 0.34, z, "b")
				end
			end
		elseif design == 3 then
			ring(o.door, 0.55, 1.2, 1.45, 7.1, 0.12, z - 0.08, z)
			pane(o.glass, 0.65, 1.3, 1.35, 7, z - 0.03)
			for i = 0, 5 do
				o.door:block(-2, 1.1 + i * 1.1, z - 0.05, 0.3, 1.16 + i * 1.1, z, "b")
			end
		else
			for i = 0, 5 do
				o.door:block(-2.1 + i * 0.7, 0.25, z - 0.05, -2.1 + i * 0.7 + 0.62, 7.75, z, "b")
			end
			ring(o.door, -0.75, 5.3, 0.75, 6.8, 0.2, z - 0.12, z)
			pane(o.glass, -0.6, 5.5, 0.6, 6.6, z - 0.08)
			for _, y in { 1.4, 6.9 } do
				o.metal:block(-2.2, y, z - 0.09, 0.4, y + 0.26, z, "b")
			end
		end
		-- Bocallave y manilla
		o.metal:block(1.64, 3.45, z - 0.06, 1.98, 4.45, z, "b")
		o.metal:tube({ { 1.81, 4.05, z - 0.02 }, { 1.81, 4.05, z - 0.3 }, { 1.7, 4.05, z - 0.34 }, { 1.1, 4.02, z - 0.34 } }, 0.06, 6)
		o.metal:cylinder(CF(1.81, 3.65, z - 0.08) * ANG(PI / 2, 0, 0), 0.05, 0.05, 8)
	end
	local one = set()
	face(one)
	s.door:block(-2.25, 0, -0.17, 2.25, 7.9, 0.17, "")
	for slot, shape in one :: any do
		s[slot]:merge(shape)
		-- Detrás: girada 180° y reflejada, para que la manilla quede en el mismo canto
		local back = Shape.new()
		back:merge(shape)
		for i = 1, #back.pz do
			back.pz[i] = -back.pz[i]
		end
		for i = 1, #back.nz do
			back.nz[i] = -back.nz[i]
		end
		for i = 1, #back.tp, 3 do
			back.tp[i + 1], back.tp[i + 2] = back.tp[i + 2], back.tp[i + 1]
			back.tn[i + 1], back.tn[i + 2] = back.tn[i + 2], back.tn[i + 1]
		end
		s[slot]:merge(back)
	end
	return s
end
-- Portón seccional de garaje de 9 × 8
function Facade.home.garage(): Set
	local s = set()
	ring(s.trim, -4.95, -0.1, 4.95, 8.5, 0.45, -0.3)
	for r = 0, 3 do
		local y = 0.05 + r * 2
		s.panel:block(-4.5, y, -0.16, 4.5, y + 1.92, 0, "b")
		for c = 0, 3 do
			local x = -4.35 + c * 2.2
			if r == 3 then
				ring(s.trim, x, y + 0.3, x + 2.05, y + 1.6, 0.14, -0.24)
				pane(s.glass, x + 0.1, y + 0.4, x + 1.95, y + 1.5, -0.18)
			else
				ring(s.panel, x, y + 0.3, x + 2.05, y + 1.6, 0.12, -0.22, -0.16)
				s.panel:block(x + 0.3, y + 0.6, -0.21, x + 1.75, y + 1.3, -0.16, "b")
			end
		end
	end
	s.metal:box(CF(0, 2.35, -0.3), 0.9, 0.14, 0.12, 0.04, 1)
	return s
end
-- Valla de tablas en punta: tramo de 8
function Facade.home.fence(): Set
	local s = set()
	for i = 0, 11 do
		local x = -3.67 + i * 0.667
		s.wood:block(x - 0.22, 0.15, -0.1, x + 0.22, 2.7, 0.02, "u")
		-- Remate en punta
		s.wood:plate(CF(x, 0, -0.04), { { -0.22, 2.7 }, { 0, 3.05 }, { 0.22, 2.7 } }, 0.12, 0)
	end
	for _, y in { 0.7, 2.05 } do
		s.wood:block(-4, y, 0.02, 4, y + 0.3, 0.16, "")
	end
	for _, x in { -3.9, 3.9 } do
		s.wood:block(x - 0.2, 0, -0.02, x + 0.2, 3, 0.38, "d")
		s.wood:block(x - 0.28, 3, -0.1, x + 0.28, 3.14, 0.46, "")
	end
	return s
end
-- Farol de pared
function Facade.home.lantern(): Set
	local s = set()
	s.metal:block(-0.2, -0.3, -0.1, 0.2, 0.7, 0, "b")
	s.metal:tube({ { 0, 0.5, -0.05 }, { 0, 0.72, -0.3 }, { 0, 0.62, -0.55 } }, 0.045, 5)
	s.metal:lathe(CF(0, 0.5, -0.55), { { 0.36, -0.1 }, { 0.34, 0 }, { 0.08, 0.2 }, { 0, 0.22 } }, 4, 20)
	s.metal:lathe(CF(0, 0.5, -0.55), { { 0, -0.96 }, { 0.2, -0.9 }, { 0.24, -0.82 }, { 0, -0.8 } }, 4, 20)
	s.lens:lathe(CF(0, 0.5, -0.55), { { 0, -0.82 }, { 0.2, -0.82 }, { 0.3, -0.1 }, { 0, -0.1 } }, 4, 20)
	return s
end
-- Buzón de jardín sobre poste
function Facade.home.mailbox(): Set
	local s = set()
	s.wood:block(-0.2, 0, -0.2, 0.2, 3.2, 0.2, "du")
	s.wood:block(-0.16, 2.95, -0.9, 0.16, 3.2, 0.9, "")
	-- Cuerpo de chapa con techo redondo
	local rings = {}
	for _, z in { -1, 1 } do
		local ring_ = {}
		for i = 0, 8 do
			local a = i / 8 * PI
			for _, v in { cos(a) * 0.5, 3.75 + sin(a) * 0.5, z } do
				table.insert(ring_, v)
			end
		end
		for _, x in { -0.5, 0.5 } do
			for _, v in { x, 3.2, z } do
				table.insert(ring_, v)
			end
		end
		table.insert(rings, ring_)
	end
	s.body:loft(rings, { crease = 35, caps = true })
	s.red:block(0.5, 3.6, -0.3, 0.58, 4.5, -0.1, "l")
	s.red:block(0.5, 4.25, -0.5, 0.58, 4.5, -0.1, "l")
	return s
end

------------------------------------------------------------------ azoteas
Facade.roof = {}
-- Climatizador: caja con rejillas y ventilador (8 × 4 × 6)
function Facade.roof.hvac(): Set
	local s = set()
	s.body:box(CF(0, 2.2, 0), 7.6, 3.6, 5.6, 0.12, 1)
	for _, sz in { -1, 1 } do
		for i = 0, 9 do
			s.dark:block(-3.4, 0.9 + i * 0.27, sz * 2.86 - 0.05, -0.3, 1.04 + i * 0.27, sz * 2.86 + 0.05, "lr")
		end
		s.body:block(0.2, 0.8, sz * 2.84 - 0.05, 3.4, 3.6, sz * 2.84 + 0.05, "")
	end
	for _, x in { -1.9, 1.9 } do
		s.dark:lathe(CF(x, 4, 0), { { 0, 0.02 }, { 1.5, 0.02 }, { 1.5, 0.42 }, { 1.62, 0.42 }, { 1.62, 0 } }, 20, 35)
		for i = 0, 5 do
			s.body:box(CF(x, 4.28, 0) * ANG(0, i * PI / 6, 0), 3.1, 0.04, 0.05, 0.01, 1)
		end
		s.body:cylinder(CF(x, 4.28, 0), 0.32, 0.14, 12, 0.03)
		for i = 0, 3 do
			s.body:box(CF(x, 4.12, 0) * ANG(0, i * PI / 2, 0) * CF(0.75, 0, 0) * ANG(0.5, 0, 0), 1.2, 0.05, 0.6, 0.02, 1)
		end
	end
	for _, x in { -3, 3 } do
		s.dark:block(x - 0.2, 0, -2.7, x + 0.2, 0.4, 2.7, "d")
	end
	return s
end
-- Extractor de seta
function Facade.roof.vent(): Set
	local s = set()
	s.body:lathe(CF(), { { 0, 0 }, { 0.7, 0 }, { 0.7, 0.2 }, { 0.5, 0.25 }, { 0.5, 2 }, { 0, 2 } }, 16, 35)
	s.body:lathe(CF(), { { 0, 1.9 }, { 1.05, 1.9 }, { 1.1, 2.1 }, { 0.7, 2.6 }, { 0, 2.75 } }, 16, 40)
	return s
end
-- Antena parabólica con mástil
function Facade.roof.dish(): Set
	local s = set()
	s.dark:lathe(CF(), { { 0, 0 }, { 0.5, 0 }, { 0.5, 0.1 }, { 0.1, 0.16 }, { 0.09, 2.4 }, { 0, 2.4 } }, 10, 35)
	local at = CF(0, 2.7, -0.2) * ANG(-0.95, 0, 0)
	s.body:lathe(at, { { 0, 0 }, { 0.6, 0.06 }, { 1.2, 0.26 }, { 1.62, 0.52 }, { 1.62, 0.46 }, { 1.2, 0.2 }, { 0.6, 0 }, { 0, -0.06 } }, 22, 50)
	s.dark:tube({ { 0, 2.0, -0.5 }, { 0, 2.55, -1.9 } }, 0.04, 5)
	s.dark:box(CF(0, 2.62, -1.95), 0.2, 0.2, 0.36, 0.04, 1)
	return s
end
-- Depósito de agua neoyorquino
function Facade.roof.tank(): Set
	local s = set()
	for _, x in { -1, 1 } do
		for _, z in { -1, 1 } do
			s.metal:tube({ { x * 3, 0, z * 3 }, { x * 2.6, 9, z * 2.6 } }, 0.2, 6)
		end
		s.metal:tube({ { x * 3, 0.6, -3 }, { x * 2.6, 8.6, 2.6 } }, 0.07, 4)
		s.metal:tube({ { -3, 0.6, x * 3 }, { 2.6, 8.6, x * 2.6 } }, 0.07, 4)
	end
	s.metal:block(-3.6, 8.8, -3.6, 3.6, 9.2, 3.6, "")
	-- Duelas
	for i = 0, 27 do
		local a = i / 28 * PI * 2
		s.wood:box(ANG(0, a, 0) * CF(0, 14.2, -4.45), 1.02, 10, 0.24, 0.05, 1)
	end
	for i = 0, 5 do
		s.metal:torus(CF(0, 10 + i * 1.7, 0), 4.62, 0.07, 28, 4)
	end
	s.metal:lathe(CF(0, 19, 0), { { 0, 0 }, { 5.1, 0 }, { 5.1, 0.15 }, { 0.5, 2.9 }, { 0.4, 3.3 }, { 0, 3.4 } }, 28, 30)
	return s
end

return Facade
