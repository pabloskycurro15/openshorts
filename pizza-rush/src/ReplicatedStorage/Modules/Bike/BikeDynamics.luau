--!strict
-- Física arcade de la moto. Módulo puro: recibe estado + contactos con el suelo y devuelve la
-- fuerza y la orientación deseadas. El cliente propietario la aplica con VectorForce y
-- AlignOrientation; las pruebas la integran sobre la ciudad real.
local BikeCatalog = require(script.Parent.BikeCatalog)

local BikeDynamics = {}

export type Contact = { dist: number, normal: Vector3, grip: number, boost: number? }
-- `drift` derrapa en el suelo y da mortales en el aire; `jump` salta, y en el aire da un giro completo;
-- `wheelie` levanta la rueda delantera mientras se mantenga
export type Input = { throttle: number, steer: number, drift: boolean, jump: boolean?, wheelie: boolean? }
export type State = {
	yaw: number,
	pitch: number,
	up: Vector3,
	steer: number,
	lean: number,
	yawRate: number,
	grounded: boolean,
	airTime: number,
	flip: number,
	spin: number,
	drifting: boolean,
	driftSide: number,
	driftCharge: number,
	turbo: number,
	compressionF: number,
	compressionR: number,
	speed: number,
	landing: number,
	boostCooldown: number,
	jumpHeld: boolean,
	jumpCooldown: number,
	twist: number, -- lo que falta del giro en el aire
	tumble: number, -- lo que falta del mortal pedido con el botón
	wheelie: number, -- ángulo del caballito
	wheelieTime: number,
}
export type Output = {
	accel: Vector3, -- aceleración total a aplicar (sin contar la gravedad)
	target: CFrame, -- orientación deseada del chasis
	setVelocity: Vector3?,
	landed: { airTime: number, impact: number, flips: number, spins: number }?,
	turboStart: number?,
	wheelieEnd: number?, -- segundos que ha durado el caballito
	jumped: boolean?,
	tricked: string?, -- "spin" o "flip"
}

BikeDynamics.GRAVITY = 196.2
BikeDynamics.RIDE_HEIGHT = 2.1 -- del centro del chasis al suelo
BikeDynamics.RAY_UP = 0.6
BikeDynamics.RAY_LENGTH = 4.4
BikeDynamics.AXLE = 2.15
BikeDynamics.AIR_GRAVITY = 0.36 -- en el aire cae mucho más despacio: saltos altos, largos y controlables
BikeDynamics.JUMP = 36 -- impulso del salto desde el suelo
BikeDynamics.KICK = 0.22 -- empujón extra hacia arriba al salir de una rampa
BikeDynamics.TWIST = 11 -- rad/s del giro en el aire: una vuelta en poco más de medio segundo
BikeDynamics.WHEELIE = 0.72 -- ángulo del caballito
BikeDynamics.REVERSE = 18

local OMEGA = 2 * math.pi * 2.5 -- frecuencia propia de la suspensión
local DAMPING = 0.62

function BikeDynamics.newState(yaw: number): State
	return {
		yaw = yaw, pitch = 0, up = Vector3.yAxis, steer = 0, lean = 0, yawRate = 0, grounded = false, airTime = 0,
		flip = 0, spin = 0, drifting = false, driftSide = 0, driftCharge = 0, turbo = 0, compressionF = 0,
		compressionR = 0, speed = 0, landing = 0, boostCooldown = 0, jumpHeld = false, jumpCooldown = 0, twist = 0,
		tumble = 0, wheelie = 0, wheelieTime = 0,
	}
end

local function approach(current: number, target: number, rate: number, dt: number): number
	return target + (current - target) * math.exp(-rate * dt)
end

-- Giro máximo (rad/s) según la velocidad: cerrado en ciudad, progresivo en autopista.
function BikeDynamics.maxYawRate(speed: number, handling: number): number
	return math.min(speed / 10.5, 3.1 / (1 + speed / 42)) * handling
end

function BikeDynamics.step(
	state: State,
	input: Input,
	velocity: Vector3,
	front: Contact?,
	rear: Contact?,
	stats: BikeCatalog.Stats,
	weatherGrip: number,
	dt: number
): Output
	local g = BikeDynamics.GRAVITY
	local out: Output = { accel = Vector3.zero, target = CFrame.new() }
	local contacts = (if front then 1 else 0) + (if rear then 1 else 0)
	local grounded = contacts > 0
	state.boostCooldown = math.max(0, state.boostCooldown - dt)
	state.turbo = math.max(0, state.turbo - dt)
	state.jumpCooldown = math.max(0, state.jumpCooldown - dt)
	local press = input.jump == true and not state.jumpHeld
	state.jumpHeld = input.jump == true
	if state.jumpCooldown > 0.5 then
		grounded = false -- recién saltado: las ruedas ya no empujan
	end

	-- Aterrizaje: se cuentan las acrobacias completas
	if grounded and not state.grounded then
		-- Un giro a medias se completa al tocar suelo: la moto siempre cae mirando hacia delante
		state.yaw += state.twist
		state.spin += state.twist
		state.flip += state.tumble
		state.twist, state.tumble = 0, 0
		local impact = math.max(0, -velocity:Dot(state.up))
		if state.airTime > 0.25 then
			out.landed = {
				airTime = state.airTime,
				impact = impact,
				flips = math.floor((math.abs(state.flip) + 0.9) / (2 * math.pi)),
				spins = math.floor((math.abs(state.spin) + 0.6) / math.pi),
			}
		end
		state.landing = math.clamp(impact / 70, 0, 1)
		state.airTime, state.flip, state.spin = 0, 0, 0
		state.pitch = 0
	end
	-- Al salir de una rampa se gana altura
	if state.grounded and not grounded and state.jumpCooldown <= 0 and velocity.Y > 9 then
		out.setVelocity = velocity + Vector3.yAxis * math.min(velocity.Y * BikeDynamics.KICK, 14)
	end
	state.grounded = grounded
	state.landing = approach(state.landing, 0, 6, dt)

	-- Dirección suavizada
	state.steer = approach(state.steer, math.clamp(input.steer, -1, 1), if math.abs(input.steer) > 0.05 then 9 else 13, dt)

	if grounded then
		local normal = Vector3.zero
		if front then
			normal += front.normal
		end
		if rear then
			normal += rear.normal
		end
		normal = normal.Unit
		if front and rear then
			-- La inclinación real la marca la altura de los dos ejes
			local slope = (front.dist - rear.dist) / (BikeDynamics.AXLE * 2)
			local heading = Vector3.new(-math.sin(state.yaw), 0, -math.cos(state.yaw))
			local along = (heading - state.up * heading:Dot(state.up)).Unit
			normal = (normal + (state.up + along * slope).Unit).Unit
		end
		state.up = state.up:Lerp(normal, 1 - math.exp(-16 * dt)).Unit
	else
		state.airTime += dt
		-- Botón de giro: vuelta completa sobre sí misma; con el freno pulsado, mortal hacia atrás
		if press and state.airTime > 0.12 and state.twist == 0 and state.tumble == 0 then
			if input.throttle < -0.3 then
				state.tumble = 2 * math.pi
				out.tricked = "flip"
			else
				state.twist = 2 * math.pi * (if input.steer > 0.1 then -1 else 1)
				out.tricked = "spin"
			end
		end
		if state.twist ~= 0 then
			local turn = math.clamp(state.twist, -BikeDynamics.TWIST * dt, BikeDynamics.TWIST * dt)
			state.twist -= turn
			state.yaw += turn
			state.spin += turn
		end
		-- En el aire la moto se nivela sola; con el botón de derrape/truco pulsado, acelerar y
		-- frenar hacen mortales. Así mantener el gas en una rampa nunca acaba en voltereta.
		local pitchRate: number
		if state.tumble > 0 then
			pitchRate = math.min(BikeDynamics.TWIST, state.tumble / dt)
			state.tumble -= pitchRate * dt
			if state.tumble < 1e-4 then
				state.tumble = 0
			end
		elseif input.drift and math.abs(input.throttle) > 0.1 then
			pitchRate = -input.throttle * 6.4
		else
			local rest = math.round(state.pitch / (2 * math.pi)) * 2 * math.pi
			pitchRate = math.clamp((rest - state.pitch) * 7, -7, 7)
		end
		state.pitch += pitchRate * dt
		state.flip += pitchRate * dt
		state.up = state.up:Lerp(Vector3.yAxis, 1 - math.exp(-2.4 * dt)).Unit
	end
	local up = state.up

	local heading = Vector3.new(-math.sin(state.yaw), 0, -math.cos(state.yaw))
	local forward = (heading - up * heading:Dot(up)).Unit
	local right = forward:Cross(up)
	local vf = velocity:Dot(forward)
	local vl = velocity:Dot(right)
	local vn = velocity:Dot(up)
	local speed = math.abs(vf)
	state.speed = vf

	-- Salto desde el suelo
	if grounded and press and state.jumpCooldown <= 0 then
		state.jumpCooldown = 0.7
		out.setVelocity = velocity + Vector3.yAxis * (BikeDynamics.JUMP - math.min(vn, 0)) * math.sqrt(stats.suspension)
		out.jumped = true
	end

	-- Caballito: necesita algo de velocidad; se baja al soltar, al frenar o al despegar
	local up1 = input.wheelie == true and grounded and vf > 12 and input.throttle > -0.1 and not state.drifting
	if up1 then
		state.wheelieTime += dt
	elseif state.wheelieTime > 0 then
		if state.wheelieTime > 0.9 then
			out.wheelieEnd = state.wheelieTime
		end
		state.wheelieTime = 0
	end
	state.wheelie = approach(state.wheelie, if up1 then BikeDynamics.WHEELIE + math.sin(state.wheelieTime * 3.1) * 0.06 else 0, if up1 then 6 else 9, dt)

	-- Derrape: hay que ir rápido y girando; se mantiene mientras se pulse
	if input.drift and grounded and speed > 26 and (state.drifting or math.abs(state.steer) > 0.35) then
		if not state.drifting then
			state.drifting = true
			state.driftSide = math.sign(state.steer)
			state.driftCharge = 0
		end
		state.driftCharge = math.min(state.driftCharge + dt * (0.6 + math.abs(state.steer) * 0.6), 2)
	elseif state.drifting then
		if grounded and state.driftCharge > 0.7 then
			state.turbo = 0.45 + state.driftCharge * 0.45
			out.turboStart = state.driftCharge
		end
		state.drifting = false
		state.driftCharge = 0
	end

	-- Giro
	local grip = weatherGrip * (((front and front.grip or 1) + (rear and rear.grip or 1)) / 2)
	local driftPull = stats.grip * grip * (0.5 + 0.28 * state.steer * state.driftSide)
	local rate = BikeDynamics.maxYawRate(speed, stats.handling) * (1 - state.wheelie * 0.55)
	local wanted: number
	if grounded then
		if state.drifting then
			-- Se controla el ángulo de derrape, no el giro: así nunca trompea
			local side = state.driftSide
			local slip = math.atan2(-vl * side, math.max(vf, 1))
			local target = 0.42 + 0.2 * state.steer * side
			wanted = -side * (driftPull / math.max(speed, 20) + 5 * (target - slip))
		else
			wanted = -state.steer * rate * (if vf < -1 then -1 else 1)
		end
	else
		wanted = -state.steer * (if input.drift then 6 else 2)
		state.spin += state.yawRate * dt
	end
	state.yawRate = approach(state.yawRate, wanted, if grounded then 11 else 5, dt)
	state.yaw += state.yawRate * dt

	local accel = Vector3.zero
	if grounded then
		-- Suspensión: muelle amortiguado con tope progresivo
		local k, c = OMEGA * OMEGA / stats.suspension, 2 * DAMPING * OMEGA
		local ride = BikeDynamics.RIDE_HEIGHT
		local function wheel(contact: Contact?): (number, number)
			if not contact then
				return 0, 0
			end
			local x = ride - contact.dist
			local push = g * up.Y + k * x - c * vn
			if x > 0.85 then
				push += (x - 0.85) * k * 5
			end
			-- extendida del todo ya no empuja
			if x < -0.7 then
				push *= math.clamp(1 - (-0.7 - x) / 0.9, 0, 1)
			end
			return math.max(push, 0), x
		end
		local pf, xf = wheel(front)
		local pr, xr = wheel(rear)
		state.compressionF, state.compressionR = xf, xr
		accel += up * math.min((pf + pr) / contacts, g * 14)

		-- Motor y freno
		local top = stats.topSpeed * (if state.turbo > 0 then 1.22 else 1)
		local drive = 0
		if input.throttle > 0.02 then
			if vf < -2 then
				drive = stats.brake * input.throttle
			else
				local x = vf / top
				-- progresiva: empuja fuerte al salir y se va apagando hacia la punta
				drive = stats.accel * input.throttle * math.max(0, 1.12 - 0.35 * x - 0.77 * x * x * x)
				if state.turbo > 0 then
					drive += 46 * math.max(0, 1 - x)
				end
				if x > 1 then
					drive = -(vf - top) * 1.1
				end
			end
		elseif input.throttle < -0.02 then
			if vf > 2 then
				drive = stats.brake * input.throttle
			elseif vf > -BikeDynamics.REVERSE then
				drive = 30 * input.throttle
			end
		else
			drive = -math.clamp(vf * 1.6, -14, 14)
		end
		drive = math.clamp(drive, -stats.brake * grip, stats.accel * 2.4 * grip)
		accel += forward * drive
		-- Cuestas: se compensa casi toda la gravedad a lo largo de la pendiente (toda si está parada)
		local slope = Vector3.yAxis * -g - up * (Vector3.yAxis * -g):Dot(up)
		accel -= slope * (if speed < 3 and math.abs(input.throttle) < 0.05 then 1 else 0.78)

		if state.drifting then
			-- La trayectoria se curva hacia el interior y conserva la velocidad
			local planar = velocity - up * vn
			local inward = if planar.Magnitude > 1 then planar.Unit:Cross(up) * state.driftSide else right
			accel += inward * driftPull
		else
			-- Agarre lateral con límite: por encima, desliza
			local limit = stats.grip * grip
			accel += right * math.clamp(-vl * 14, -limit, limit)
		end

		-- Turbo de rampa
		local boost = (front and front.boost) or (rear and rear.boost)
		if boost and not out.jumped and vf > 12 and state.boostCooldown <= 0 then
			state.boostCooldown = 1.5
			out.setVelocity = forward * math.max(boost, vf) + up * math.max(vn, 0)
		end
		-- Inclinación visual: la de un cuerpo en equilibrio en esa curva
		local lateral = vf * state.yawRate
		state.lean = approach(state.lean, math.clamp(math.atan2(lateral, 105), -0.86, 0.86) * (if state.drifting then 1.12 else 1), 9, dt)
	else
		state.compressionF = approach(state.compressionF, -0.55, 12, dt)
		state.compressionR = approach(state.compressionR, -0.55, 12, dt)
		accel += Vector3.yAxis * g * (1 - BikeDynamics.AIR_GRAVITY)
		state.lean = approach(state.lean, -state.steer * 0.35, 5, dt)
	end

	out.accel = accel
	local h2 = Vector3.new(-math.sin(state.yaw), 0, -math.cos(state.yaw))
	local f2 = (h2 - up * h2:Dot(up)).Unit
	out.target = CFrame.lookAt(Vector3.zero, f2, up) * CFrame.Angles(state.pitch, 0, 0)
	return out
end

return BikeDynamics
