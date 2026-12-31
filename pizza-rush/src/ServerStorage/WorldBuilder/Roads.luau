--!strict
-- Calzadas, cruces, rotondas, puentes, túnel, marcas viales, semáforos, farolas y rampas.
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local Modules = ReplicatedStorage:WaitForChild("Modules")
local CityLayout = require(Modules.World.CityLayout)
local CityPlan = require(Modules.World.CityPlan)
local RoadNetwork = require(Modules.World.RoadNetwork)
local Kit = require(Modules.Util.Kit)
local Rng = require(Modules.Util.Rng)
local Props = require(script.Parent.Props)

local Roads = {}
local M = Enum.Material
local rgb = Color3.fromRGB
local DECO = Kit.DECO
type K = Kit.Kit
type Edge = RoadNetwork.Edge

-- Todo asfalto, oscuro y neutro: se distingue de la acera y del césped de un vistazo
local SURFACE = {
	highway = { rgb(44, 45, 48), M.Asphalt },
	skyway = { rgb(58, 59, 62), M.Asphalt },
	avenue = { rgb(49, 50, 53), M.Asphalt },
	street = { rgb(54, 55, 58), M.Asphalt },
	mountain = { rgb(52, 53, 56), M.Asphalt },
	alley = { rgb(60, 61, 64), M.Asphalt },
}
local WHITE, YELLOW = rgb(222, 220, 210), rgb(224, 176, 64)

local function road(k: K, cf: CFrame, size: Vector3, class: string): Part
	local s = (SURFACE :: any)[class]
	local p = k:boxAt(cf, size, s[1], s[2], { CastShadow = false })
	p.Name = "Road"
	p:AddTag("Road")
	return p
end

local function mark(k: K, cf: CFrame, w: number, l: number, color: Color3)
	k:boxAt(cf * CFrame.new(0, 0.03, 0), Vector3.new(w, 0.06, l), color, M.SmoothPlastic, DECO)
end

-- Marco local de una calle recta: origen en el punto medio, -Z = sentido a→b
local function frameAt(e: Edge, s: number): CFrame
	local p, dir = RoadNetwork.sample(e, s)
	return CFrame.lookAt(p, p + dir)
end

function Roads.build(folder: Instance, obstacles: Instance, rampFolder: Instance, plan: CityPlan.Plan)
	local net = RoadNetwork.get()
	local world = CFrame.new()
	local rng = Rng.new(CityLayout.SEED + 5)
	local river = CityLayout.RIVER

	local function rampNear(p: Vector3, radius: number): boolean
		for _, r in plan.ramps do
			if (r.cf.Position - p).Magnitude < radius then
				return true
			end
		end
		return false
	end

	for _, e in net.edges do
		local k, _ = Kit.model(`{e.class}_{e.id}`, world, folder)
		local s0, s1 = e.trimA, e.length - e.trimB
		local len = s1 - s0
		local info = CityLayout.CLASSES[e.class]

		if e.straight then
			local mid = frameAt(e, (s0 + s1) / 2)
			road(k, mid * CFrame.new(0, -1, 0), Vector3.new(e.width, 2, len), e.class)
		else
			for i = 1, #e.points - 1 do
				local a, b = math.max(e.cum[i], s0), math.min(e.cum[i + 1], s1)
				if b - a > 0.5 then
					local p, q = RoadNetwork.sample(e, a), RoadNetwork.sample(e, b)
					local before = if i > 1 then (e.points[i] - e.points[i - 1]).Unit else (q - p).Unit
					local turn = math.acos(math.clamp(before:Dot((q - p).Unit), -1, 1))
					local extra = e.width * math.tan(math.min(turn, 0.9) / 2) + 0.8
					local cf = CFrame.lookAt(p:Lerp(q, 0.5), q)
					road(k, cf * CFrame.new(0, -1 - (i % 2) * 0.015, extra / 4), Vector3.new(e.width, 2, (q - p).Magnitude + extra), e.class)
				end
			end
		end

		-- Marcas viales
		if e.class == "avenue" or e.class == "highway" then
			local half = e.width / 2
			if e.straight then
				local mid = frameAt(e, (s0 + s1) / 2)
				for _, sx in { -1, 1 } do
					mark(k, mid * CFrame.new(sx * (half - 3), 0, 0), 0.45, len, WHITE)
				end
			end
			for s = s0 + 14, s1 - 14, 32 do
				local cf = frameAt(e, s)
				local lane = (info.laneOffsets[1] + info.laneOffsets[2]) / 2
				mark(k, cf * CFrame.new(lane, 0, 0), 0.45, 11, WHITE)
				mark(k, cf * CFrame.new(-lane, 0, 0), 0.45, 11, WHITE)
			end
			-- Mediana
			local step = 40
			for s = s0 + step / 2 + 2, s1 - step / 2, step do
				local cf = frameAt(e, s)
				local free = rampNear(cf.Position, 96)
				if e.class == "avenue" then
					k:boxAt(cf * CFrame.new(0, 0.05, 0), Vector3.new(6.4, 0.7, step + 0.4), rgb(188, 184, 176), M.Concrete, { CastShadow = false })
					k:boxAt(cf * CFrame.new(0, 0.42, 0), Vector3.new(5.2, 0.12, step - 1), rgb(150, 144, 134), M.Pavement, DECO)
					if not free then
						local m = k:at(cf)
						if math.floor(s / step) % 2 == 0 then
							Props.streetLight(m:at(CFrame.Angles(0, math.pi / 2, 0)), 22, 9, true)
						else
							m:deco(0, 0.4, 0, 3.4, 0.7, 3.4, rgb(104, 78, 56), M.Ground)
							local kind = if e.district == "beach" or e.name == "Paseo Marítimo" then "palm" elseif e.district == "industrial" then "cypress" else "round"
							Props.tree(m, rng, kind)
						end
					end
				elseif not free then
					k:boxAt(cf * CFrame.new(0, 1.2, 0), Vector3.new(1.6, 2.6, step - 6), rgb(196, 194, 188), M.Concrete, { CastShadow = false })
					if math.floor(s / step) % 3 == 0 then
						Props.streetLight(k:at(cf * CFrame.Angles(0, math.pi / 2, 0)), 27, 12, true)
					end
				end
			end
		elseif e.class ~= "alley" then
			for s = s0 + 10, s1 - 8, 26 do
				mark(k, frameAt(e, s), 0.45, 10, if e.class == "street" then WHITE else YELLOW)
			end
			if e.class ~= "street" then
				for i = 1, #e.points - 1 do
					local a, b = math.max(e.cum[i], s0), math.min(e.cum[i + 1], s1)
					if b - a > 1 then
						local cf = frameAt(e, (a + b) / 2)
						for _, sx in { -1, 1 } do
							mark(k, cf * CFrame.new(sx * (e.width / 2 - 2), 0, 0), 0.4, b - a, WHITE)
						end
					end
				end
			end
		end
		-- Tapas de registro sobre la rodada
		if (e.class == "street" or e.class == "avenue") and e.straight then
			for s = s0 + 47, s1 - 20, 118 do
				local hole, model = Kit.model("Manhole", frameAt(e, s) * CFrame.new(e.width * 0.17, 0.02, 0), folder)
				Kit.wear(hole:cyl(0, 0, 0, 1.5, 0.05, rgb(62, 60, 58), M.DiamondPlate, DECO), "street_manhole/metal", hole.cf)
				Kit.detailed(model)
			end
		end
		-- Farolas de acera en calles y de cuneta en la montaña
		if e.class == "street" or e.class == "mountain" then
			local i = 0
			for s = s0 + 24, s1 - 14, if e.district == "forest" or e.district == "farmland" then 120 elseif e.class == "street" then 74 else 96 do
				i += 1
				local side = if i % 2 == 0 then 1 else -1
				local hidden = e.tunnel and s > e.tunnel[1] - 10 and s < e.tunnel[2] + 10
				if not hidden and e.width > 30 then
					local cf = frameAt(e, s)
					local flat = CFrame.lookAt(cf.Position, cf.Position + Vector3.new(cf.LookVector.X, 0, cf.LookVector.Z))
					Props.streetLight(k:at(flat * CFrame.new(side * (e.width / 2 + 1.6), 0.2, 0) * CFrame.Angles(0, side * math.pi / 2, 0)), 17, 6)
				end
			end
		end

		-- Tramos elevados: pretiles y pilares
		if e.bridge then
			for s = e.bridge[1], e.bridge[2] - 1, 20 do
				local b = math.min(s + 20, e.bridge[2])
				local p, q = RoadNetwork.sample(e, s), RoadNetwork.sample(e, b)
				local cf = CFrame.lookAt(p:Lerp(q, 0.5), q)
				local l = (q - p).Magnitude + 0.6
				for _, sx in { -1, 1 } do
					k:boxAt(cf * CFrame.new(sx * (e.width / 2 + 0.4), 1.1, 0), Vector3.new(0.9, 3.4, l), rgb(204, 202, 196), M.Concrete)
					k:boxAt(cf * CFrame.new(sx * (e.width / 2 + 0.4), 3.3, 0), Vector3.new(0.4, 0.4, l), rgb(70, 74, 82), M.Metal, DECO)
				end
				k:boxAt(cf * CFrame.new(0, -3, 0), Vector3.new(e.width * 0.7, 2.2, l), rgb(150, 148, 142), M.Concrete, { CastShadow = false })
			end
			for s = e.bridge[1] + 30, e.bridge[2] - 20, 60 do
				local p, dir = RoadNetwork.sample(e, s)
				if p.Y > 10 then
					local clear = true
					for _, o in { -14, 0, 14 } do
						local c = p + RoadNetwork.right(dir) * o
						for _, other in net.edges do
							if other ~= e and other.straight then
								local a, b = other.points[1], other.points[2]
								local f = b - a
								local t = math.clamp((c - a):Dot(f) / f:Dot(f), 0, 1)
								local d = Vector3.new(c.X - a.X - f.X * t, 0, c.Z - a.Z - f.Z * t).Magnitude
								clear = clear and d > other.width / 2 + 5
							end
						end
					end
					if clear then
						local h = if e.class == "mountain" then p.Y + 10 else p.Y
						local f = k:at(CFrame.lookAt(p, p + Vector3.new(dir.X, 0, dir.Z)))
						for _, sx in { -1, 1 } do
							f:cyl(sx * e.width * 0.28, -h - 3, 0, 2.4, h, rgb(170, 168, 162), M.Concrete)
						end
						f:box(0, -6.2, 0, e.width * 0.86, 2.4, 5, rgb(158, 156, 150), M.Concrete)
					end
				end
			end
		end
		-- Puentes sobre el río
		local a, b = e.points[1], e.points[#e.points]
		if e.straight and math.abs(a.Z - b.Z) < 1 and math.min(a.X, b.X) < river.x0 and math.max(a.X, b.X) > river.x1 and a.Z > river.z0 then
			local cx, span = (river.x0 + river.x1) / 2, river.x1 - river.x0
			local g = k:at(CFrame.new(cx, 0, a.Z))
			local stone = if e.width < 30 then rgb(176, 92, 70) else rgb(206, 200, 188)
			for _, sz in { -1, 1 } do
				g:box(0, -0.4, sz * (e.width / 2 + 0.7), span + 16, 3.6, 1.4, stone, M.Brick)
				for i = -2, 2 do
					g:cyl(i * span / 4, 3.2, sz * (e.width / 2 + 0.7), 0.7, 1.4, rgb(255, 226, 176), M.Glass, DECO):AddTag("NightWindow")
				end
			end
			g:box(0, -4, 0, span + 10, 2.2, e.width + 1, stone, M.Concrete, { CastShadow = false })
			for _, x in { -span / 4, span / 4 } do
				g:box(x, -20, 0, 7, 16, e.width - 2, stone, M.Brick)
			end
			if e.width >= 60 then -- tirantes en los puentes grandes
				for _, sz in { -1, 1 } do
					g:box(0, 0, sz * (e.width / 2 + 2.4), 3, 44, 3, rgb(236, 238, 240), M.Metal)
					for _, o in { -46, -30, -15, 15, 30, 46 } do
						local top, foot = Vector3.new(0, 42, sz * (e.width / 2 + 2.4)), Vector3.new(o, 1, sz * (e.width / 2 + 1))
						g:rod(CFrame.lookAt(top:Lerp(foot, 0.5), foot) * CFrame.Angles(0, math.pi / 2, 0), 0.22, (top - foot).Magnitude, rgb(226, 230, 234), M.Metal, DECO)
					end
				end
				g:box(0, 40, 0, 3, 2.6, e.width + 6, rgb(236, 238, 240), M.Metal)
			end
		end
		-- Túnel
		if e.tunnel then
			local t0, t1 = e.tunnel[1] - 22, e.tunnel[2] + 22
			local n = 0
			for s = t0, t1 - 1, 20 do
				n += 1
				local p, q = RoadNetwork.sample(e, s), RoadNetwork.sample(e, math.min(s + 20, t1))
				local cf = CFrame.lookAt(p:Lerp(q, 0.5), q)
				local l = (q - p).Magnitude + 1.2
				for _, sx in { -1, 1 } do
					k:boxAt(cf * CFrame.new(sx * 18.6, 9, 0), Vector3.new(2, 22, l), rgb(168, 164, 156), M.Concrete)
					k:boxAt(cf * CFrame.new(sx * 17.5, 3, 0), Vector3.new(0.3, 5, l), rgb(236, 226, 196), M.CeramicTiles, DECO)
				end
				k:boxAt(cf * CFrame.new(0, 20.6, 0), Vector3.new(39, 2, l), rgb(150, 146, 140), M.Concrete)
				if n % 2 == 0 then
					local lamp = k:boxAt(cf * CFrame.new(0, 19.4, 0), Vector3.new(3, 0.4, 8), rgb(255, 224, 170), M.Neon, DECO)
					k:light(lamp, 40, 1.6, rgb(255, 214, 150), "InteriorLight")
				end
			end
			for i, s in { t0, t1 } do
				local cf = frameAt(e, s)
				k:boxAt(cf * CFrame.new(0, 24, 0), Vector3.new(50, 9, 5), rgb(196, 188, 172), M.Cobblestone)
				for _, sx in { -1, 1 } do
					k:boxAt(cf * CFrame.new(sx * 22, 9, 0), Vector3.new(7, 24, 5), rgb(196, 188, 172), M.Cobblestone)
				end
				k:at(cf):sign(0, 21.6, if i == 1 then 2.8 else -2.8, 30, 4.4, "TÚNEL DE LA SIERRA", { yaw = if i == 1 then 180 else 0, back = rgb(24, 66, 128), glow = true })
			end
		end
	end

	-- Cruces y rotondas
	for _, node in net.nodes do
		local k, _ = Kit.model(`node_{node.id}`, CFrame.new(node.pos), folder)
		if node.kind == "roundabout" then
			local R, island = node.radius, RoadNetwork.ROUNDABOUT_ISLAND
			local disc = k:cyl(0, -1.5, 0, R, 2, rgb(49, 50, 53), M.Asphalt, { CastShadow = false })
			disc.Name = "Road"
			disc:AddTag("Road")
			for i = 1, 24 do
				local a = i / 24 * math.pi * 2
				mark(k, CFrame.Angles(0, a, 0) * CFrame.new(0, 0.5, -(island + 11.5)) * CFrame.Angles(0, math.pi / 2, 0), 0.4, 5, WHITE)
			end
			k:cyl(0, 0, 0, island, 1.1, rgb(196, 192, 184), M.Concrete)
			k:cyl(0, 1, 0, island - 1.4, 0.4, rgb(92, 120, 62), M.Grass)
			-- Monumento distinto en cada rotonda
			local kind = node.id % 3
			if kind == 0 then
				k:cyl(0, 1.2, 0, 7, 3, rgb(210, 204, 192), M.Marble)
				k:cyl(0, 4.2, 0, 1.6, 22, rgb(210, 204, 192), M.Marble)
				k:boxAt(CFrame.new(0, 31, 0) * CFrame.Angles(0, 0.6, 0), Vector3.new(16, 1.6, 16), rgb(244, 190, 78), M.Metal, { Shape = Enum.PartType.Block })
				for i = 1, 6 do
					local a = i / 6 * 6.28
					k:cyl(math.cos(a) * 4.6, 32, math.sin(a) * 4.6, 1.3, 0.6, rgb(214, 48, 40), M.Neon, DECO)
				end
			elseif kind == 1 then
				Props.fountain(k:at(CFrame.new(0, 1.2, 0)), 1.2)
			else
				for i = 0, 4 do
					k:boxAt(CFrame.new(0, 5 + i * 5, 0) * CFrame.Angles(0, i * 0.45, 0), Vector3.new(9 - i, 5, 9 - i), rgb(236, 70 + i * 30, 60), M.Metal)
				end
			end
			for i = 1, 8 do
				local a = i / 8 * 6.28
				Props.tree(k:at(CFrame.new(math.cos(a) * (island - 6), 1.2, math.sin(a) * (island - 6))), rng, if node.pos.X > 480 and node.pos.Z > 0 then "palm" else "cypress")
			end
		elseif node.kind == "joint" then
			local disc = k:cyl(0, -2.03, 0, node.radius + 3, 2, rgb(52, 53, 56), M.Asphalt, { CastShadow = false })
			disc.Name = "Road"
			disc:AddTag("Road")
		else
			local cls = "street"
			for _, id in node.edges do
				local c = net.edges[id].class
				if c == "highway" or (c == "avenue" and cls ~= "highway") then
					cls = c
				end
			end
			road(k, CFrame.new(0, -1.01, 0), Vector3.new(node.halfX * 2, 2, node.halfZ * 2), cls)
			for _, id in node.edges do
				local e = net.edges[id]
				if e.class ~= "alley" and e.class ~= "skyway" then
					local dir = RoadNetwork.directionAtNode(net, e, node.id)
					local dist = if math.abs(dir.X) > math.abs(dir.Z) then node.halfX else node.halfZ
					local cf = CFrame.lookAt(dir * dist, dir * (dist + 1)) -- -Z sale del cruce
					if node.signal then
						local n = math.floor(e.width / 5)
						for i = 1, n do
							local x = -e.width / 2 + e.width * (i - 0.5) / n
							if e.class == "street" or math.abs(x) > 3.4 then
								mark(k, cf * CFrame.new(x, 0, -6), 2.2, 6.4, WHITE)
							end
						end
						-- Línea de detención en los carriles que llegan (mano izquierda saliendo)
						mark(k, cf * CFrame.new(-e.width / 4, 0, -11.4), e.width / 2 - 4, 1.1, WHITE)
						local group = if math.abs(dir.X) > math.abs(dir.Z) then 1 else 2
						Props.trafficLight(k:at(cf * CFrame.new(-e.width / 2 - 2, 0.4, -10) * CFrame.Angles(0, math.pi, 0)), node.id, group, math.min(e.width / 2 - 3, 20))
					elseif e.class == "street" or e.class == "mountain" then
						mark(k, cf * CFrame.new(-e.width / 4, 0, -4), e.width / 2 - 3, 0.9, WHITE)
					end
				end
			end
			-- Rótulos de calle
			local e1 = net.edges[node.edges[1]]
			local e2 = net.edges[node.edges[#node.edges]]
			if node.pos.Y < 4 and e1.name ~= e2.name then
				local s = k:at(CFrame.new(node.halfX + 3, 0.4, node.halfZ + 3))
				s:cyl(0, 0, 0, 0.2, 11, rgb(70, 74, 80), M.Metal, DECO)
				s:sign(0, 9.6, 0, 8, 1.3, e1.name, { back = rgb(20, 74, 140), depth = 0.2 })
				s:sign(0, 8.1, 0, 8, 1.3, e2.name, { back = rgb(20, 74, 140), depth = 0.2, yaw = 90 })
			end
		end
	end

	-- Rampas: cuña con flechas; las de turbo llevan panel luminoso y atributo Boost
	for i, r in plan.ramps do
		local k, model = Kit.model(`Ramp_{i}`, r.cf * CFrame.new(0, if r.kind == "small" or r.kind == "big" then 0.3 else 0, 0), rampFolder)
		local boost = r.boost ~= nil
		local color = if boost then rgb(44, 48, 64) elseif r.kind == "landing" then rgb(120, 124, 130) else rgb(190, 104, 62)
		local w = k:wedge(0, 0, 0, r.w, r.h, r.l, 180, color, if boost then M.DiamondPlate else M.WoodPlanks)
		w.Name = "Ramp"
		if r.boost then
			w:SetAttribute("Boost", r.boost)
		end
		local slope = CFrame.new(0, r.h / 2 + 0.05, 0) * CFrame.Angles(math.atan2(r.h, r.l), 0, 0)
		if r.kind ~= "landing" then
			for a = -1, 1 do
				for _, sx in { -1, 1 } do
					local chevron = k:boxAt(slope * CFrame.new(sx * r.w * 0.13, 0.02, a * r.l * 0.27) * CFrame.Angles(0, sx * -0.7, 0), Vector3.new(r.w * 0.34, 0.1, 0.9), if boost then rgb(80, 255, 220) else rgb(255, 226, 90), if boost then M.Neon else M.SmoothPlastic, DECO)
					chevron.Name = "Chevron"
				end
			end
		end
		model.PrimaryPart = w
	end

	-- Badenes, baches y conos fijos
	for _, b in plan.bumps do
		local k, _ = Kit.model("SpeedBump", b.cf, obstacles)
		k:wedge(0, 0, 1.6, 34, 0.55, 2, 180, rgb(238, 190, 60), M.Rubber).Name = "Bump"
		k:box(0, 0, 0, 34, 0.55, 1.2, rgb(40, 40, 42), M.Rubber).Name = "Bump"
		k:wedge(0, 0, -1.6, 34, 0.55, 2, 0, rgb(238, 190, 60), M.Rubber).Name = "Bump"
	end
	for _, b in plan.potholes do
		local k, _ = Kit.model("Pothole", b.cf, obstacles)
		local r = Rng.new(b.seed)
		local rad = r:range(1.8, 3)
		local hole = k:cyl(0, 0, 0, rad, 0.08, rgb(44, 42, 40), M.Pebble, { CastShadow = false, CanCollide = false, CanQuery = false })
		hole:SetAttribute("Radius", rad)
		hole:AddTag("Pothole")
		k:cyl(0.5, 0, 0.4, rad * 1.35, 0.05, rgb(64, 62, 60), M.Asphalt, DECO)
	end
	for _, b in plan.puddles do
		local r = Rng.new(b.seed)
		local rad = r:range(3, 6)
		local k, _ = Kit.model("Puddle", b.cf, obstacles)
		local p = k:cyl(0, 0.01, 0, rad, 0.05, rgb(62, 78, 92), M.Glass, { CastShadow = false, CanCollide = false, CanQuery = false, Reflectance = 0.35, Transparency = 1 })
		p:SetAttribute("Radius", rad)
		p:AddTag("Puddle")
	end
end

return Roads
