--!strict
-- Piezas de interfaz: tema, botones con respuesta, pantallas que se adaptan a PC, tableta y móvil.
-- Las pantallas se diseñan para un lienzo mínimo de 1180 x 560 y se escalan enteras.
local GuiService = game:GetService("GuiService")
local Players = game:GetService("Players")
local TweenService = game:GetService("TweenService")
local UserInputService = game:GetService("UserInputService")

local Ui = {}
local rgb = Color3.fromRGB

Ui.COLORS = {
	red = rgb(220, 42, 34), redDark = rgb(150, 24, 22), cream = rgb(255, 244, 222), ink = rgb(20, 18, 24), panel = rgb(30, 27, 36), panel2 = rgb(44, 40, 52),
	amber = rgb(255, 186, 56), green = rgb(54, 178, 98), blue = rgb(58, 128, 240), grey = rgb(150, 146, 158), white = rgb(255, 255, 255), line = rgb(70, 64, 82),
}
local C = Ui.COLORS
Ui.TITLE = Font.fromEnum(Enum.Font.LuckiestGuy)
Ui.BOLD = Font.fromEnum(Enum.Font.GothamBold)
Ui.BLACK = Font.fromEnum(Enum.Font.GothamBlack)
Ui.BODY = Font.fromEnum(Enum.Font.GothamMedium)

-- SoundController lo sustituye; así la interfaz no depende de los controladores
Ui.sound = function(_name: string) end

export type Props = { [string]: any }

-- Atajos: Corner (px), Stroke {color, grosor}, Pad (px), Aspect (n), List {sentido, hueco, alineación}, Gradient {c1, c2, giro}
function Ui.make(class: string, props: Props, children: { Instance }?): any
	local inst: any = Instance.new(class :: any)
	if inst:IsA("GuiObject") then
		inst.BorderSizePixel = 0
	end
	if inst:IsA("GuiButton") then
		inst.AutoButtonColor = false
	end
	for key, value in props do
		if key == "Corner" then
			local c = Instance.new("UICorner")
			c.CornerRadius = if value == "full" then UDim.new(1, 0) else UDim.new(0, value)
			c.Parent = inst
		elseif key == "Stroke" then
			local s = Instance.new("UIStroke")
			s.Color = value[1]
			s.Thickness = value[2]
			s.ApplyStrokeMode = if value[3] then Enum.ApplyStrokeMode.Contextual else Enum.ApplyStrokeMode.Border
			s.Parent = inst
		elseif key == "Pad" then
			local p = Instance.new("UIPadding")
			local u = UDim.new(0, value)
			p.PaddingLeft, p.PaddingRight, p.PaddingTop, p.PaddingBottom = u, u, u, u
			p.Parent = inst
		elseif key == "Aspect" then
			local a = Instance.new("UIAspectRatioConstraint")
			a.AspectRatio = value
			a.Parent = inst
		elseif key == "List" then
			local l = Instance.new("UIListLayout")
			l.FillDirection = if value[1] == "x" then Enum.FillDirection.Horizontal else Enum.FillDirection.Vertical
			l.Padding = UDim.new(0, value[2] or 8)
			l.SortOrder = Enum.SortOrder.LayoutOrder
			if value[1] == "x" then
				l.VerticalAlignment = Enum.VerticalAlignment.Center
				l.HorizontalAlignment = value[3] or Enum.HorizontalAlignment.Left
			else
				l.HorizontalAlignment = value[3] or Enum.HorizontalAlignment.Left
			end
			l.Parent = inst
		elseif key == "Gradient" then
			local g = Instance.new("UIGradient")
			g.Color = ColorSequence.new(value[1], value[2])
			g.Rotation = value[3] or 90
			g.Parent = inst
		elseif key ~= "Parent" then
			inst[key] = value
		end
	end
	for _, c in children or {} do
		c.Parent = inst
	end
	if props.Parent then
		inst.Parent = props.Parent
	end
	return inst
end

local function merge(base: Props, extra: Props?): Props
	for k, v in extra or {} do
		base[k] = v
	end
	return base
end

function Ui.frame(props: Props, children: { Instance }?): Frame
	return Ui.make("Frame", merge({ BackgroundColor3 = C.panel }, props), children)
end

-- Marco invisible para agrupar
function Ui.box(props: Props, children: { Instance }?): Frame
	return Ui.make("Frame", merge({ BackgroundTransparency = 1 }, props), children)
end

function Ui.text(text: string, size: number, props: Props?): TextLabel
	return Ui.make("TextLabel", merge({
		BackgroundTransparency = 1, Text = text, TextSize = size, TextColor3 = C.cream, FontFace = Ui.BODY,
		TextXAlignment = Enum.TextXAlignment.Left, TextYAlignment = Enum.TextYAlignment.Center, TextWrapped = true,
	}, props))
end

function Ui.tween(inst: Instance, time: number, goal: { [string]: any }, style: Enum.EasingStyle?): Tween
	local t = TweenService:Create(inst, TweenInfo.new(time, style or Enum.EasingStyle.Quad, Enum.EasingDirection.Out), goal)
	t:Play()
	return t
end

export type ButtonOptions = { color: Color3?, textColor: Color3?, size: number?, font: Font?, corner: number? }

-- Botón: siempre exige una función. `disabled` (atributo) lo apaga de verdad.
function Ui.button(text: string, props: Props, options: ButtonOptions?, onClick: () -> ()): TextButton
	local o: ButtonOptions = options or {}
	local color = o.color or C.red
	local b: TextButton = Ui.make("TextButton", merge({
		BackgroundColor3 = color, Text = text, TextColor3 = o.textColor or C.white, TextSize = o.size or 20, FontFace = o.font or Ui.BOLD,
		Corner = o.corner or 12, TextWrapped = true,
	}, props))
	local scale = Instance.new("UIScale")
	scale.Parent = b
	b:SetAttribute("Color", color)
	local function base(): Color3
		return (b:GetAttribute("Color") or color) :: Color3
	end
	b.MouseEnter:Connect(function()
		if not b:GetAttribute("Disabled") then
			Ui.sound("hover")
			Ui.tween(b, 0.12, { BackgroundColor3 = base():Lerp(C.white, 0.16) })
			Ui.tween(scale, 0.12, { Scale = 1.03 })
		end
	end)
	b.MouseLeave:Connect(function()
		Ui.tween(b, 0.15, { BackgroundColor3 = base() })
		Ui.tween(scale, 0.15, { Scale = 1 })
	end)
	local last = -1
	b.Activated:Connect(function()
		if b:GetAttribute("Disabled") or os.clock() - last < 0.15 then
			return
		end
		last = os.clock()
		Ui.sound("click")
		scale.Scale = 0.94
		Ui.tween(scale, 0.18, { Scale = 1 }, Enum.EasingStyle.Back)
		onClick()
	end)
	return b
end

function Ui.setDisabled(b: GuiButton, disabled: boolean)
	b:SetAttribute("Disabled", disabled)
	b.BackgroundTransparency = if disabled then 0.55 else 0
	if b:IsA("TextButton") then
		b.TextTransparency = if disabled then 0.4 else 0
	end
end

function Ui.recolor(b: GuiObject, color: Color3)
	b:SetAttribute("Color", color)
	b.BackgroundColor3 = color
end

export type Screen = { gui: ScreenGui, root: Frame, show: (boolean) -> (), visible: () -> boolean }

function Ui.isTouch(): boolean
	return UserInputService.TouchEnabled and not UserInputService.MouseEnabled
end

function Ui.scaleFor(size: Vector2, touch: boolean): number
	return math.clamp(math.min(size.X / 1180, size.Y / (if touch then 560 else 680)), 0.45, 2.2)
end

-- Pantalla completa con escala automática
function Ui.screen(name: string, order: number): Screen
	local gui: ScreenGui = Ui.make("ScreenGui", {
		Name = name, DisplayOrder = order, ResetOnSpawn = false, IgnoreGuiInset = true, Enabled = false, ZIndexBehavior = Enum.ZIndexBehavior.Sibling,
	})
	local root = Ui.box({ Name = "Root", Size = UDim2.fromScale(1, 1), Parent = gui })
	local scale = Instance.new("UIScale")
	scale.Parent = root
	local function fit()
		local camera = workspace.CurrentCamera
		local s = Ui.scaleFor(if camera then camera.ViewportSize else Vector2.new(1280, 720), Ui.isTouch())
		scale.Scale = s
		root.Size = UDim2.fromScale(1 / s, 1 / s)
	end
	fit()
	workspace.CurrentCamera:GetPropertyChangedSignal("ViewportSize"):Connect(fit)
	gui.Parent = Players.LocalPlayer:WaitForChild("PlayerGui")
	return {
		gui = gui,
		root = root,
		show = function(on: boolean)
			gui.Enabled = on
			-- Con mando, el foco va al primer botón visible
			if on and UserInputService.GamepadEnabled then
				for _, d in root:GetDescendants() do
					if d:IsA("TextButton") and d.Visible then
						GuiService.SelectedObject = d
						break
					end
				end
			end
		end,
		visible = function(): boolean
			return gui.Enabled
		end,
	}
end

function Ui.scroll(props: Props, layout: Instance): ScrollingFrame
	local s: ScrollingFrame = Ui.make("ScrollingFrame", merge({
		BackgroundTransparency = 1, ScrollBarThickness = 6, ScrollBarImageColor3 = C.amber, CanvasSize = UDim2.new(),
		AutomaticCanvasSize = Enum.AutomaticSize.Y, ScrollingDirection = Enum.ScrollingDirection.Y,
	}, props))
	layout.Parent = s
	return s
end

function Ui.grid(cellW: number, cellH: number, gap: number): UIGridLayout
	return Ui.make("UIGridLayout", { CellSize = UDim2.fromOffset(cellW, cellH), CellPadding = UDim2.fromOffset(gap, gap), SortOrder = Enum.SortOrder.LayoutOrder })
end

function Ui.list(direction: string, gap: number, align: Enum.HorizontalAlignment?): UIListLayout
	local l = Instance.new("UIListLayout")
	l.FillDirection = if direction == "x" then Enum.FillDirection.Horizontal else Enum.FillDirection.Vertical
	l.Padding = UDim.new(0, gap)
	l.SortOrder = Enum.SortOrder.LayoutOrder
	if align then
		l.HorizontalAlignment = align
	end
	return l
end

-- Vacía un contenedor sin tocar su maquetación
function Ui.clear(parent: Instance)
	for _, c in parent:GetChildren() do
		if c:IsA("GuiObject") then
			c:Destroy()
		end
	end
end

function Ui.bar(props: Props, color: Color3): (Frame, (number) -> ())
	local fill = Ui.frame({ Name = "Fill", Size = UDim2.fromScale(0, 1), BackgroundColor3 = color, Corner = "full" })
	local bar = Ui.frame(merge({ BackgroundColor3 = C.ink, Corner = "full" }, props), { fill })
	return bar, function(v: number)
		fill.Size = UDim2.fromScale(math.clamp(v, 0, 1), 1)
	end
end

function Ui.coins(n: number): string
	local s = tostring(math.floor(n))
	local out = string.gsub(string.reverse(s), "(%d%d%d)", "%1.")
	out = string.reverse(out)
	return (string.gsub(out, "^%.", ""))
end

-- string.upper no toca las letras con acento
function Ui.upper(s: string): string
	s = string.upper(s)
	local accents: { [string]: string } = { ["á"] = "Á", ["é"] = "É", ["í"] = "Í", ["ó"] = "Ó", ["ú"] = "Ú", ["ñ"] = "Ñ", ["ü"] = "Ü" }
	for low, high in accents do
		s = string.gsub(s, low, high)
	end
	return s
end

function Ui.clock(seconds: number): string
	seconds = math.max(0, math.ceil(seconds))
	return string.format("%d:%02d", seconds // 60, seconds % 60)
end

return Ui
