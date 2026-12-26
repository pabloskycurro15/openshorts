--!strict
-- Empaqueta los coches cercanos: 13 bytes por coche, muy por debajo del límite de 1.000 por mensaje
local TrafficCodec = {}

export type Packed = { id: number, type: number, x: number, y: number, z: number, yaw: number, speed: number, flags: number }

TrafficCodec.MAX_CARS = 60
TrafficCodec.BRAKE, TrafficCodec.LEFT, TrafficCodec.RIGHT, TrafficCodec.HORN = 1, 2, 4, 8
local HEADER, SIZE = 8, 13
local TAU = 2 * math.pi

function TrafficCodec.encode(time: number, cars: { Packed }): buffer
	local n = math.min(#cars, TrafficCodec.MAX_CARS)
	local b = buffer.create(HEADER + n * SIZE)
	buffer.writef64(b, 0, time)
	for i = 1, n do
		local c, o = cars[i], HEADER + (i - 1) * SIZE
		buffer.writeu16(b, o, c.id)
		buffer.writeu8(b, o + 2, c.type)
		buffer.writei16(b, o + 3, math.clamp(math.round(c.x * 16), -32768, 32767))
		buffer.writei16(b, o + 5, math.clamp(math.round(c.z * 16), -32768, 32767))
		buffer.writei16(b, o + 7, math.clamp(math.round(c.y * 64), -32768, 32767))
		buffer.writeu16(b, o + 9, math.floor(c.yaw % TAU / TAU * 65535 + 0.5))
		buffer.writeu8(b, o + 11, math.clamp(math.round(c.speed * 2), 0, 255))
		buffer.writeu8(b, o + 12, c.flags)
	end
	return b
end

function TrafficCodec.decode(b: buffer): (number, { Packed })
	local out = {}
	for o = HEADER, buffer.len(b) - SIZE, SIZE do
		table.insert(out, {
			id = buffer.readu16(b, o), type = buffer.readu8(b, o + 2), x = buffer.readi16(b, o + 3) / 16, z = buffer.readi16(b, o + 5) / 16,
			y = buffer.readi16(b, o + 7) / 64, yaw = buffer.readu16(b, o + 9) / 65535 * TAU, speed = buffer.readu8(b, o + 11) / 2, flags = buffer.readu8(b, o + 12),
		})
	end
	return buffer.readf64(b, 0), out
end

return TrafficCodec
