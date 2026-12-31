-- Convierte la interfaz emulada en HTML con el mismo reparto (UDim2 = calc), para verla y detectar textos cortados.
local V, Color3 = require("@lune/roblox").Vector3, require("@lune/roblox").Color3
local GuiHtml = {}
local function n(v) return string.format("%.4g", v) end
local function rgba(c, t) return `rgba({math.round(c.R * 255)},{math.round(c.G * 255)},{math.round(c.B * 255)},{n(1 - (t or 0))})` end
local function calc(u) return if u.Scale == 0 then `{n(u.Offset)}px` else `calc({n(u.Scale * 100)}% + {n(u.Offset)}px)` end
local function esc(s) return (s:gsub("&", "&amp;"):gsub("<", "&lt;"):gsub("\n", "<br>")) end
local H = { Left = "flex-start", Center = "center", Right = "flex-end", Top = "flex-start", Bottom = "flex-end" }

local function gradient(g, base)
	local stops = {}
	for i = 0, 8 do
		local t = i / 8
		local function at(seq)
			local ks = seq.Keypoints
			for k = 1, #ks - 1 do
				if t <= ks[k + 1].Time then
					local f = (t - ks[k].Time) / math.max(ks[k + 1].Time - ks[k].Time, 1e-6)
					local a, b = ks[k].Value, ks[k + 1].Value
					return if type(a) == "number" then a + (b - a) * f else a:Lerp(b, f)
				end
			end
			return ks[#ks].Value
		end
		local c, tr = at(g.Color), at(g.Transparency)
		table.insert(stops, `rgba({math.round(c.R * base.R * 255)},{math.round(c.G * base.G * 255)},{math.round(c.B * base.B * 255)},{n(1 - tr)}) {n(t * 100)}%`)
	end
	return `linear-gradient({n(g.Rotation + 90)}deg,{table.concat(stops, ",")})`
end

local function viewport(v)
	local cam = v.CurrentCamera
	if not cam then return "" end
	local k = 1 / math.tan(math.rad(cam.FieldOfView / 2))
	local quads = {}
	for _, p in v:GetDescendants() do
		if p:IsA("BasePart") then
			-- Las caras que miran a la cámara, de atrás adelante
			local h = p.Size / 2
			for _, axis in { V.new(1, 0, 0), V.new(0, 1, 0), V.new(0, 0, 1) } do
				for _, side in { 1, -1 } do
					local normal = p.CFrame:VectorToWorldSpace(axis * side)
					local middle = p.CFrame * (axis * side * h)
					if (cam.CFrame.Position - middle):Dot(normal) > 0 then
						local a, b = V.new(axis.Y, axis.Z, axis.X), V.new(axis.Z, axis.X, axis.Y)
						local pts, z = {}, 0
						for _, s in { { -1, -1 }, { 1, -1 }, { 1, 1 }, { -1, 1 } } do
							local c = cam.CFrame:PointToObjectSpace(p.CFrame * (h * (axis * side + a * s[1] + b * s[2])))
							z += c.Z / 4
							table.insert(pts, `{n(c.X / -c.Z * k)},{n(-c.Y / -c.Z * k)}`)
						end
						local light = 0.72 + 0.28 * math.max(0, normal.Y) + 0.1 * math.max(0, -normal.X)
						local shade = Color3.new(math.min(1, p.Color.R * light), math.min(1, p.Color.G * light), math.min(1, p.Color.B * light))
						table.insert(quads, { z, `<polygon points="{table.concat(pts, " ")}" fill="{rgba(shade, p.Transparency)}"/>` })
					end
				end
			end
		end
	end
	table.sort(quads, function(a, b) return a[1] < b[1] end)
	local out = {}
	for _, q in quads do table.insert(out, q[2]) end
	return `<svg viewBox="-1 -1 2 2" style="position:absolute;inset:0;width:100%;height:100%">{table.concat(out)}</svg>`
end

local function render(g, layout)
	if not g.Visible then return "" end
	local st, scale = { "box-sizing:border-box" }, 1
	local function add(...) for _, s in { ... } do table.insert(st, s) end end
	local kids, pad, list, grad, stroke = {}, nil, nil, nil, nil
	for i, c in g:GetChildren() do
		if c:IsA("GuiObject") then table.insert(kids, { c, i })
		elseif c:IsA("UIPadding") then pad = c
		elseif c:IsA("UIListLayout") or c:IsA("UIGridLayout") then list = c
		elseif c:IsA("UIScale") then scale = c.Scale
		elseif c:IsA("UIGradient") then grad = c
		elseif c:IsA("UIStroke") then stroke = c
		elseif c:IsA("UICorner") then add(`border-radius:{if c.CornerRadius.Scale > 0 then "9999px" else c.CornerRadius.Offset .. "px"}`) end
	end
	local a = g.AnchorPoint
	local auto = g.AutomaticSize and g.AutomaticSize.Name or "None"
	if layout and layout:IsA("UIGridLayout") then
		add("position:relative", "flex:none", `width:{calc(layout.CellSize.X)}`, `height:{calc(layout.CellSize.Y)}`)
	else
		if layout then add("position:relative", "flex:none")
		else add("position:absolute", `left:{calc(g.Position.X)}`, `top:{calc(g.Position.Y)}`) end
		add(`width:{calc(g.Size.X)}`, if auto == "Y" or auto == "XY" then `min-height:{calc(g.Size.Y)}` else `height:{calc(g.Size.Y)}`)
	end
	add(`transform-origin:{n(a.X * 100)}% {n(a.Y * 100)}%`, `transform:{if layout then "" else `translate({n(-a.X * 100)}%,{n(-a.Y * 100)}%)`} rotate({n(g.Rotation)}deg) scale({n(scale)})`, `z-index:{g.ZIndex}`)
	local text = g:IsA("TextLabel") or g:IsA("TextButton")
	if grad and not (text and g.BackgroundTransparency >= 1) then add(`background:{gradient(grad, g.BackgroundColor3)}`)
	else add(`background:{rgba(g.BackgroundColor3, g.BackgroundTransparency)}`) end
	if stroke and stroke.ApplyStrokeMode.Name == "Border" then add(`box-shadow:0 0 0 {stroke.Thickness}px {rgba(stroke.Color, stroke.Transparency)}`) end
	if g.ClipsDescendants or g:IsA("ScrollingFrame") or g:IsA("CanvasGroup") then add("overflow:hidden") end
	if pad then add(`padding:{pad.PaddingTop.Offset}px {pad.PaddingRight.Offset}px {pad.PaddingBottom.Offset}px {pad.PaddingLeft.Offset}px`) end
	local inner = ""
	if text and g.Text ~= "" then
		local face = g.FontFace
		local lucky = tostring(face):find("Luckiest")
		local w = tostring(face.Weight)
		local ts = { `font-family:{if lucky then "Lucky" else "Mont"},"Noto Color Emoji"`, `font-weight:{if lucky then 400 elseif w:find("Heavy") or w:find("ExtraBold") then 900 elseif w:find("Bold") then 700 else 500}`, `font-size:{g.TextSize}px`, "line-height:1.2", `text-align:{g.TextXAlignment.Name:lower()}`, `white-space:{if g.TextWrapped then "normal" else "nowrap"}`, "max-width:100%" }
		if not g.TextWrapped then table.insert(ts, "overflow:hidden;text-overflow:ellipsis") end
		if stroke and stroke.ApplyStrokeMode.Name == "Contextual" then table.insert(ts, `-webkit-text-stroke:{stroke.Thickness * 2}px {rgba(stroke.Color)};paint-order:stroke fill`) end
		if g.TextStrokeTransparency < 1 then table.insert(ts, `text-shadow:0 0 3px {rgba(g.TextStrokeColor3, g.TextStrokeTransparency)},0 0 2px {rgba(g.TextStrokeColor3, g.TextStrokeTransparency)}`) end
		table.insert(ts, `color:{rgba(if grad then grad.Color.Keypoints[1].Value else g.TextColor3, g.TextTransparency)}`)
		inner = `<div class="t" style='position:absolute;inset:0;display:flex;justify-content:{H[g.TextXAlignment.Name]};align-items:{H[g.TextYAlignment.Name]}'><span style='{table.concat(ts, ";")}'>{esc(g.Text)}</span></div>`
	end
	if g:IsA("TextBox") and g.Text == "" then inner = `<div style="position:absolute;inset:0;display:flex;align-items:center;font:700 {g.TextSize}px Mont,'Noto Color Emoji';color:{rgba(g.PlaceholderColor3)}">{esc(g.PlaceholderText)}</div>` end
	if g:IsA("ViewportFrame") then inner ..= viewport(g) end
	local body = {}
	if list then
		table.sort(kids, function(x, y)
			if x[1].LayoutOrder ~= y[1].LayoutOrder then return x[1].LayoutOrder < y[1].LayoutOrder end
			return x[2] < y[2]
		end)
	end
	for _, k in kids do table.insert(body, render(k[1], list)) end
	if #kids > 0 then
		local css = { "position:relative", "width:100%", if auto == "Y" then "height:auto" else "height:100%" }
		if list then
			local isGrid = list:IsA("UIGridLayout")
			local row = isGrid or list.FillDirection.Name == "Horizontal"
			local gapX = if isGrid then list.CellPadding.X.Offset else list.Padding.Offset
			local gapY = if isGrid then list.CellPadding.Y.Offset else list.Padding.Offset
			table.insert(css, `display:flex;flex-direction:{if row then "row" else "column"};gap:{gapY}px {gapX}px`)
			if isGrid then table.insert(css, "flex-wrap:wrap;align-content:flex-start")
			else
				local hz, vt = H[list.HorizontalAlignment and list.HorizontalAlignment.Name or "Left"], H[list.VerticalAlignment and list.VerticalAlignment.Name or "Top"]
				table.insert(css, `justify-content:{if row then hz else vt};align-items:{if row then vt else hz}`)
			end
		end
		inner ..= `<div style="{table.concat(css, ";")}">{table.concat(body)}</div>`
	end
	return `<div data-n="{g:GetFullName():gsub("^.-PlayerGui%.", ""):gsub('"', "")}" style='{table.concat(st, ";")}'>{inner}</div>`
end

function GuiHtml.page(client)
	local screens = client.screens()
	local out = {}
	for i = #screens, 1, -1 do
		table.insert(out, `<section style="position:absolute;inset:0;overflow:hidden">`)
		for _, c in screens[i]:GetChildren() do
			if c:IsA("GuiObject") then table.insert(out, render(c, nil)) end
		end
		table.insert(out, "</section>")
	end
	return table.concat(out)
end
return GuiHtml
