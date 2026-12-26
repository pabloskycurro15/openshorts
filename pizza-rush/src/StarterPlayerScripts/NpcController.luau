--!strict
-- Lado visible de los personajes no jugadores: caminar, puertas que giran, timbre, frases y voces.
local CollectionService = game:GetService("CollectionService")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local RunService = game:GetService("RunService")
local TweenService = game:GetService("TweenService")
local Ui = require(ReplicatedStorage:WaitForChild("Modules").UI.Ui)
local SoundController = require(script.Parent.SoundController)

local NpcController = {}
local walkers: { [Model]: boolean } = {}

local function say(npc: Model, text: string)
	local head = npc:FindFirstChild("Head")
	if not head then
		return
	end
	local old = head:FindFirstChild("Speech")
	if old then
		old:Destroy()
	end
	if text == "" then
		return
	end
	local gui: BillboardGui = Ui.make("BillboardGui", { Name = "Speech", Size = UDim2.fromOffset(250, 64), StudsOffsetWorldSpace = Vector3.new(0, 2.3, 0), MaxDistance = 90, AlwaysOnTop = true, LightInfluence = 0 })
	local bubble = Ui.frame({ Size = UDim2.fromScale(1, 1), BackgroundColor3 = Ui.COLORS.cream, Corner = 14, Pad = 8, Parent = gui })
	Ui.text(text, 18, { Size = UDim2.fromScale(1, 1), TextColor3 = Ui.COLORS.ink, TextXAlignment = Enum.TextXAlignment.Center, FontFace = Ui.BOLD, Parent = bubble })
	gui.Parent = head
end

local function addNpc(instance: Instance)
	local npc = instance :: Model
	local root = npc:WaitForChild("HumanoidRootPart", 5)
	if not root then
		return
	end
	local function speech()
		local text = (npc:GetAttribute("Speech") or "") :: string
		say(npc, text)
		if text ~= "" then
			local anim = npc:GetAttribute("Anim")
			SoundController.play(if anim == "wave" or anim == "wait" then "hello" else "thanks", root, (npc:GetAttribute("Voice") or 1) :: number)
		end
	end
	npc:GetAttributeChangedSignal("Speech"):Connect(speech)
	if npc:GetAttribute("Speech") then
		speech()
	end
	npc:GetAttributeChangedSignal("WalkAt"):Connect(function()
		walkers[npc] = true
	end)
	if npc:GetAttribute("WalkAt") then
		walkers[npc] = true
	end
end

function NpcController.step()
	local now = workspace:GetServerTimeNow()
	for npc in walkers do
		local root = npc:FindFirstChild("HumanoidRootPart") :: BasePart?
		if not root or not npc.Parent then
			walkers[npc] = nil
			continue
		end
		local from, to = npc:GetAttribute("WalkFrom") :: CFrame, npc:GetAttribute("WalkTo") :: CFrame
		local a = math.clamp((now - (npc:GetAttribute("WalkAt") :: number)) / (npc:GetAttribute("WalkTime") :: number), 0, 1)
		local p = from.Position:Lerp(to.Position, a)
		local d = (to.Position - from.Position) * Vector3.new(1, 0, 1)
		-- Camina mirando hacia donde va y al llegar se gira
		root.CFrame = if a < 1 and d.Magnitude > 0.1 then CFrame.lookAlong(p, d.Unit) else to
		if a >= 1 then
			walkers[npc] = nil
		end
	end
end

local function addHouse(house: Instance)
	house:GetAttributeChangedSignal("Open"):Connect(function()
		local door = house:FindFirstChild("Door") :: Model?
		local hinge = door and door:FindFirstChild("Hinge")
		if not door or not hinge or not hinge:IsA("BasePart") then
			return
		end
		local open = house:GetAttribute("Open") == true
		local base = hinge:GetAttribute("Closed") :: CFrame?
		if not base then
			base = hinge.CFrame
			hinge:SetAttribute("Closed", hinge.CFrame)
		end
		SoundController.play(if open then "door_open" else "door_close", hinge)
		local goal = (base :: CFrame) * (if open then CFrame.Angles(0, math.rad(-105), 0) else CFrame.new())
		-- La puerta gira hacia dentro alrededor de su bisagra
		local value = Instance.new("CFrameValue")
		value.Value = hinge.CFrame
		value.Changed:Connect(function(cf)
			door:PivotTo(cf)
		end)
		local t = TweenService:Create(value, TweenInfo.new(0.55, Enum.EasingStyle.Quad, Enum.EasingDirection.InOut), { Value = goal })
		t.Completed:Once(function()
			door:PivotTo(goal)
			value:Destroy()
		end)
		t:Play()
	end)
	house:GetAttributeChangedSignal("BellAt"):Connect(function()
		local bell = house:FindFirstChild("Bell")
		if bell and bell:IsA("BasePart") then
			SoundController.play("bell", bell)
			task.delay(0.35, function()
				SoundController.play("bell", bell, 0.8)
			end)
			local color = bell.Color
			bell.Color = Color3.fromRGB(120, 255, 140)
			task.delay(0.9, function()
				bell.Color = color
			end)
		end
	end)
end

function NpcController.start()
	for tag, fn in { Npc = addNpc, DeliveryHouse = addHouse } :: { [string]: (Instance) -> () } do
		CollectionService:GetInstanceAddedSignal(tag):Connect(fn)
		for _, i in CollectionService:GetTagged(tag) do
			task.spawn(fn, i)
		end
	end
	RunService.PreSimulation:Connect(NpcController.step)
end

return NpcController
