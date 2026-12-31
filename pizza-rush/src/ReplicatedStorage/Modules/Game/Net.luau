--!strict
-- Remotos del juego. El servidor los crea al arrancar; el cliente espera a que existan.
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local RunService = game:GetService("RunService")

local Net = {}

Net.EVENTS = {
	-- cliente -> servidor
	"Play", "LeaveToMenu", "Mount", "Dismount", "Recover", "Horn", "Stunt", "Pickup", "RingBell", "HandOver", "Vote", "SaveSettings", "TestRide", "UseGarage", "Wheelie",
	-- servidor -> cliente
	"Order", "Shift", "ShiftDone", "Toast", "Reward", "StuntPay", "Profile", "Results", "HornFx",
}
Net.UNRELIABLE = { "Traffic" }
Net.FUNCTIONS = { "GetProfile", "Garage", "Character", "Claim", "Shop", "Home" }

local folder: Folder? = nil

function Net.init(): Folder
	assert(RunService:IsServer(), "Net.init solo se llama en el servidor")
	local f = Instance.new("Folder")
	f.Name = "Remotes"
	for _, name in Net.EVENTS do
		local r = Instance.new("RemoteEvent")
		r.Name = name
		r.Parent = f
	end
	for _, name in Net.UNRELIABLE do
		local r = Instance.new("UnreliableRemoteEvent")
		r.Name = name
		r.Parent = f
	end
	for _, name in Net.FUNCTIONS do
		local r = Instance.new("RemoteFunction")
		r.Name = name
		r.Parent = f
	end
	f.Parent = ReplicatedStorage
	folder = f
	return f
end

local function get(name: string): any
	local f = folder or ReplicatedStorage:WaitForChild("Remotes") :: Folder
	folder = f
	return f:WaitForChild(name)
end

function Net.event(name: string): RemoteEvent
	return get(name)
end

function Net.unreliable(name: string): UnreliableRemoteEvent
	return get(name)
end

function Net.func(name: string): RemoteFunction
	return get(name)
end

return Net
