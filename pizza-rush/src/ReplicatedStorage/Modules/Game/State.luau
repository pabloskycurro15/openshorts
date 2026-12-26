--!strict
-- Estado público de la partida: atributos de una carpeta replicada. Quien entra tarde lo recibe
-- entero sin mensajes adicionales.
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local RunService = game:GetService("RunService")

local State = {}
local folder: Folder? = nil

function State.folder(): Folder
	if not folder then
		if RunService:IsServer() then
			local existing = ReplicatedStorage:FindFirstChild("GameState")
			local f = existing or Instance.new("Folder")
			f.Name = "GameState"
			f.Parent = ReplicatedStorage
			folder = f :: Folder
		else
			folder = ReplicatedStorage:WaitForChild("GameState") :: Folder
		end
	end
	return folder :: Folder
end

function State.get(name: string): any
	return State.folder():GetAttribute(name)
end

function State.set(name: string, value: any)
	State.folder():SetAttribute(name, value)
end

function State.watch(name: string, fn: (any) -> ()): RBXScriptConnection
	fn(State.get(name))
	return State.folder():GetAttributeChangedSignal(name):Connect(function()
		fn(State.get(name))
	end)
end

return State
