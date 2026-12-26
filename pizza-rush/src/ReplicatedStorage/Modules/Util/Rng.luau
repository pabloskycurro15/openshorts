--!strict
-- Generador pseudoaleatorio determinista (Park-Miller). El mundo se planifica con él en el
-- build, en el servidor y en cada cliente, y los tres deben obtener exactamente lo mismo.
local Rng = {}
Rng.__index = Rng

export type Rng = typeof(setmetatable({} :: { state: number }, Rng))

function Rng.new(seed: number): Rng
	local s = math.floor(math.abs(seed)) % 2147483646 + 1
	local self = setmetatable({ state = s }, Rng)
	for _ = 1, 4 do
		self:next()
	end
	return self
end

function Rng.next(self: Rng): number
	self.state = (self.state * 48271) % 2147483647
	return (self.state - 1) / 2147483646
end

function Rng.range(self: Rng, a: number, b: number): number
	return a + (b - a) * self:next()
end

function Rng.int(self: Rng, a: number, b: number): number
	return math.min(b, a + math.floor(self:next() * (b - a + 1)))
end

function Rng.chance(self: Rng, p: number): boolean
	return self:next() < p
end

function Rng.pick<T>(self: Rng, list: { T }): T
	return list[self:int(1, #list)]
end

function Rng.shuffle<T>(self: Rng, list: { T }): { T }
	for i = #list, 2, -1 do
		local j = self:int(1, i)
		list[i], list[j] = list[j], list[i]
	end
	return list
end

return Rng
