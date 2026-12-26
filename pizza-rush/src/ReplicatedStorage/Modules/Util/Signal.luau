--!strict
-- Señal ligera entre módulos del mismo lado
local Signal = {}
Signal.__index = Signal

export type Signal = typeof(setmetatable({} :: { handlers: { [number]: (...any) -> () }, nextId: number }, Signal))

function Signal.new(): Signal
	return setmetatable({ handlers = {}, nextId = 0 }, Signal)
end

function Signal.connect(self: Signal, fn: (...any) -> ()): () -> ()
	self.nextId += 1
	local id = self.nextId
	self.handlers[id] = fn
	return function()
		self.handlers[id] = nil
	end
end

function Signal.fire(self: Signal, ...: any)
	for _, fn in table.clone(self.handlers) do
		task.spawn(fn, ...)
	end
end

return Signal
