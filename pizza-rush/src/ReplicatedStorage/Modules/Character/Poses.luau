--!strict
-- Animaciones procedurales: cada pose devuelve el Transform de las articulaciones en función del
-- tiempo. Son funciones puras, sin recursos externos que subir.
local Poses = {}
local A = CFrame.Angles
local sin, cos, pi = math.sin, math.cos, math.pi

export type Pose = { [string]: CFrame }

local function base(t: number, breath: number?): Pose
	local b = sin(t * 2) * (breath or 0.03)
	return {
		Root = CFrame.new(0, b * 0.4, 0), Waist = A(b * 0.6, 0, 0), Neck = A(-b * 0.5, sin(t * 0.7) * 0.12, 0),
		LeftShoulder = A(b, 0, -0.1), RightShoulder = A(-b, 0, 0.1), LeftElbow = A(0.18, 0, 0), RightElbow = A(0.18, 0, 0),
		LeftHip = A(0, 0, -0.04), RightHip = A(0, 0, 0.04), LeftKnee = CFrame.identity, RightKnee = CFrame.identity,
		LeftAnkle = CFrame.identity, RightAnkle = CFrame.identity, LeftWrist = CFrame.identity, RightWrist = CFrame.identity,
	}
end

function Poses.idle(t: number): Pose
	return base(t)
end

-- `phase` avanza con la distancia recorrida; `run` 0..1
function Poses.walk(t: number, phase: number, run: number): Pose
	local p = base(t, 0)
	local s, amp = sin(phase), 0.62 + run * 0.38
	p.Root = CFrame.new(0, math.abs(cos(phase)) * 0.1 * (1 + run), 0) * A(-0.06 - run * 0.14, s * 0.08, 0)
	p.Waist = A(0, -s * 0.16, 0)
	p.LeftHip, p.RightHip = A(s * amp, 0, 0), A(-s * amp, 0, 0)
	p.LeftKnee = A(-math.max(0, cos(phase)) * (0.75 + run * 0.6) - 0.08, 0, 0)
	p.RightKnee = A(-math.max(0, -cos(phase)) * (0.75 + run * 0.6) - 0.08, 0, 0)
	p.LeftShoulder, p.RightShoulder = A(-s * amp * 0.85, 0, -0.1), A(s * amp * 0.85, 0, 0.1)
	p.LeftElbow, p.RightElbow = A(0.35 + run * 0.9, 0, 0), A(0.35 + run * 0.9, 0, 0)
	return p
end

function Poses.air(t: number): Pose
	local p = base(t, 0)
	p.LeftShoulder, p.RightShoulder = A(0.5, 0, -1.1), A(0.5, 0, 1.1)
	p.LeftHip, p.RightHip = A(0.7, 0, 0), A(0.2, 0, 0)
	p.LeftKnee, p.RightKnee = A(-1, 0, 0), A(-0.5, 0, 0)
	return p
end

function Poses.sit(t: number): Pose
	local p = base(t)
	p.Root = CFrame.new(0, -1.05, 0)
	p.LeftHip, p.RightHip = A(1.5, 0, -0.1), A(1.5, 0, 0.1)
	p.LeftKnee, p.RightKnee = A(-1.5, 0, 0), A(-1.5, 0, 0)
	-- Se lleva una porción a la boca de vez en cuando
	local bite = math.max(0, sin(t * 0.9)) ^ 2
	p.RightShoulder, p.RightElbow = A(0.7 + bite * 0.35, 0, -0.15), A(1 + bite * 1.1, 0, 0)
	p.LeftShoulder, p.LeftElbow = A(0.75, 0, 0.1), A(0.9, 0, 0)
	p.Neck = A(-0.12 + bite * 0.1, sin(t * 0.5) * 0.3, 0)
	return p
end

-- Brazos al frente sujetando la caja de pizza (se combina con caminar)
function Poses.carry(p: Pose): Pose
	p.LeftShoulder, p.RightShoulder = A(0.75, 0, 0.12), A(0.75, 0, -0.12)
	p.LeftElbow, p.RightElbow = A(0.8, 0, 0), A(0.8, 0, 0)
	return p
end

function Poses.ring(t: number): Pose
	local p = base(t)
	local press = if t < 0.35 then t / 0.35 else 1 - 0.12 * math.max(0, sin((t - 0.35) * 14))
	p.RightShoulder = A(1.45 * press, 0, -0.12)
	p.RightElbow = A(0.25 + (1 - press) * 0.6, 0, 0)
	p.LeftShoulder, p.LeftElbow = A(0.75, 0, 0.12), A(0.9, 0, 0)
	p.Waist = A(-0.05, 0.2 * press, 0)
	return p
end

function Poses.deliver(t: number): Pose
	local p = base(t)
	local reach = math.clamp(t / 0.4, 0, 1) * (if t > 1.1 then math.clamp(1 - (t - 1.1) / 0.4, 0, 1) else 1)
	p.LeftShoulder, p.RightShoulder = A(0.75 + reach * 0.65, 0, 0.1), A(0.75 + reach * 0.65, 0, -0.1)
	p.LeftElbow, p.RightElbow = A(0.8 - reach * 0.65, 0, 0), A(0.8 - reach * 0.65, 0, 0)
	p.Waist = A(-0.12 * reach, 0, 0)
	return p
end
Poses.receive = Poses.deliver

function Poses.pickup(t: number): Pose
	local p = base(t)
	local down = sin(math.clamp(t / 0.8, 0, 1) * pi)
	p.Waist = A(-0.45 * down, 0, 0)
	p.LeftShoulder, p.RightShoulder = A(0.75 + down * 0.4, 0, 0.12), A(0.75 + down * 0.4, 0, -0.12)
	p.LeftElbow, p.RightElbow = A(0.8 - down * 0.5, 0, 0), A(0.8 - down * 0.5, 0, 0)
	return p
end

function Poses.wave(t: number): Pose
	local p = base(t)
	p.RightShoulder = A(0, 0, 2.5 + sin(t * 9) * 0.18)
	p.RightElbow = A(0, 0, 0.3 + sin(t * 9) * 0.35)
	p.Neck = A(0.05, 0, sin(t * 4) * 0.08)
	return p
end

function Poses.cheer(t: number): Pose
	local p = base(t)
	local hop = math.abs(sin(t * 6))
	p.Root = CFrame.new(0, hop * 0.45, 0)
	p.LeftShoulder, p.RightShoulder = A(0, 0, -2.7 + hop * 0.25), A(0, 0, 2.7 - hop * 0.25)
	p.LeftKnee, p.RightKnee = A(-0.5 * (1 - hop), 0, 0), A(-0.5 * (1 - hop), 0, 0)
	p.LeftHip, p.RightHip = A(0.25 * (1 - hop), 0, 0), A(0.25 * (1 - hop), 0, 0)
	return p
end

function Poses.bow(t: number): Pose
	local p = base(t)
	local d = sin(math.clamp(t / 1.4, 0, 1) * pi)
	p.Waist = A(-0.75 * d, 0, 0)
	p.RightShoulder, p.RightElbow = A(0.6 * d, 0, -0.5 * d), A(1.2 * d, 0, 0)
	return p
end

function Poses.clap(t: number): Pose
	local p = base(t)
	local c = math.abs(sin(t * 9)) * 0.32
	p.LeftShoulder, p.RightShoulder = A(1.05, 0, 0.42 - c), A(1.05, 0, -0.42 + c)
	p.LeftElbow, p.RightElbow = A(0.75, 0, 0), A(0.75, 0, 0)
	return p
end

function Poses.thumbs(t: number): Pose
	local p = base(t)
	local k = math.clamp(t / 0.3, 0, 1)
	p.RightShoulder, p.RightElbow = A(1.1 * k, 0, 0.1), A(0.75 * k, 0, 0)
	p.Neck = A(-0.12 * math.max(0, sin(t * 7)), 0, 0.08)
	return p
end

function Poses.wait(t: number): Pose
	local p = base(t)
	p.LeftShoulder, p.RightShoulder = A(0.65, 0, 0.5), A(0.65, 0, -0.5)
	p.LeftElbow, p.RightElbow = A(1.7, 0, 0), A(1.7, 0, 0)
	p.RightAnkle = A(math.max(0, sin(t * 7)) * 0.4, 0, 0)
	p.Neck = A(0, sin(t * 1.1) * 0.4, 0.06)
	return p
end

function Poses.dough(t: number): Pose
	local p = base(t)
	local s = sin(t * 5)
	p.Waist = A(-0.35 - s * 0.08, 0, 0)
	p.LeftShoulder, p.RightShoulder = A(1 + s * 0.22, 0, 0.12), A(1 - s * 0.22, 0, -0.12)
	p.LeftElbow, p.RightElbow = A(0.3 - s * 0.2, 0, 0), A(0.3 + s * 0.2, 0, 0)
	p.Neck = A(-0.3, 0, 0)
	return p
end

function Poses.oven(t: number): Pose
	local p = base(t)
	local s = sin(t * 1.6)
	p.Waist = A(-0.15 - s * 0.12, s * 0.35, 0)
	p.LeftShoulder, p.RightShoulder = A(1.1 + s * 0.3, 0, 0.3), A(0.75 + s * 0.3, 0, -0.1)
	p.LeftElbow, p.RightElbow = A(0.35 - s * 0.25, 0, 0), A(0.9 - s * 0.3, 0, 0)
	return p
end

function Poses.counter(t: number): Pose
	local p = base(t)
	local tap = math.max(0, sin(t * 3)) * 0.2
	p.LeftShoulder, p.RightShoulder = A(0.85, 0, 0.2), A(0.85 + tap, 0, -0.2)
	p.LeftElbow, p.RightElbow = A(0.7, 0, 0), A(0.7 - tap, 0, 0)
	p.Waist = A(-0.1, sin(t * 0.8) * 0.2, 0)
	return p
end

function Poses.mechanic(t: number): Pose
	local p = base(t)
	local s = sin(t * 4)
	p.Root = CFrame.new(0, -1.25, 0)
	p.LeftHip, p.RightHip = A(1.55, 0, 0), A(0.05, 0, 0)
	p.LeftKnee, p.RightKnee = A(-1.55, 0, 0), A(-1.6, 0, 0)
	p.RightAnkle = A(-0.6, 0, 0)
	p.Waist = A(-0.2, 0, 0)
	p.RightShoulder, p.RightElbow = A(1.3, 0, s * 0.25), A(0.4, 0, 0)
	p.LeftShoulder, p.LeftElbow = A(1, 0, 0.1), A(0.9, 0, 0)
	return p
end

-- Posado en el menú: recostado en la moto, piernas cruzadas, mira alrededor y se ajusta el casco
function Poses.lean(t: number): Pose
	local p = base(t)
	p.Root = CFrame.new(0, -0.3, 0) * A(0.24, 0, 0.03)
	p.LeftShoulder, p.LeftElbow = A(-0.55, 0, -0.45), A(0.35, 0, 0)
	p.LeftHip, p.LeftKnee = A(0.2, 0, 0.04), A(-0.08, 0, 0)
	p.RightHip, p.RightKnee = A(0.34, 0, -0.3), A(-0.3, 0, 0)
	p.RightShoulder, p.RightElbow = A(0.3, 0, 0.55), A(1.3, 0, -0.3)
	p.Neck = A(sin(t * 0.9) * 0.05, sin(t * 0.55) * 0.55, 0)
	local cycle = t % 9
	if cycle > 6 then
		local k = sin(math.clamp((cycle - 6) / 2.4, 0, 1) * pi)
		p.RightShoulder = A(0.3 + k * 1.2, 0, 0.55 - k * 0.8)
		p.RightElbow = A(1.3 + k * 0.7, 0, -0.3 + k * 0.3)
	end
	return p
end

-- Rotación de un hueso que cuelga hacia `down`, con su costado derecho lo más cerca de `right`
local function bone(down: Vector3, right: Vector3): CFrame
	local y = -down.Unit
	local x = right - y * right:Dot(y)
	x = if x.Magnitude > 1e-4 then x.Unit else Vector3.xAxis
	return CFrame.fromMatrix(Vector3.zero, x, y, x:Cross(y))
end

-- Cinemática inversa de dos huesos en el espacio del padre: devuelve hombro y codo (o cadera y rodilla)
function Poses.limb(joint: Vector3, target: Vector3, upper: number, lower: number, pole: Vector3): (CFrame, CFrame)
	local d = target - joint
	local dist = math.clamp(d.Magnitude, 0.2, (upper + lower) * 0.995)
	local dir = if d.Magnitude > 1e-4 then d.Unit else -Vector3.yAxis
	local side = pole - dir * pole:Dot(dir)
	side = if side.Magnitude > 1e-4 then side.Unit else Vector3.zAxis
	local c = math.clamp((upper * upper + dist * dist - lower * lower) / (2 * upper * dist), -1, 1)
	local u = dir * c + side * math.sqrt(1 - c * c)
	local first = bone(u, Vector3.xAxis)
	local second = bone(joint + dir * dist - u * upper - joint, Vector3.xAxis)
	return first, first:Inverse() * second
end

-- Conducción: la pelvis va al asiento, las manos a los puños y los pies a las estriberas.
-- Todo en coordenadas de mundo; `rig` son los CFrame de reposo de la raíz.
export type RideTargets = { root: CFrame, seat: CFrame, gripL: Vector3, gripR: Vector3, footL: Vector3, footR: Vector3, lean: number, crouch: number, look: number }

function Poses.ride(t: number, r: RideTargets, armX: number, legX: number): Pose
	local p = base(t, 0.012)
	local pelvis = r.seat * CFrame.new(0, 0.42, 0)
	p.Root = (r.root * CFrame.new(0, -0.3, 0)):Inverse() * pelvis
	local pitch = -0.22 - r.crouch * 0.5
	p.Waist = A(pitch, 0, r.lean * 0.25)
	p.Neck = A(-pitch * 0.8, r.look, -r.lean * 0.5)
	local torso = pelvis * CFrame.new(0, 0.25, 0) * p.Waist * CFrame.new(0, 0.75, 0)
	local gl, gr = torso:PointToObjectSpace(r.gripL), torso:PointToObjectSpace(r.gripR)
	p.LeftShoulder, p.LeftElbow = Poses.limb(Vector3.new(-armX, 0.5, 0), gl, 0.85, 0.99, Vector3.new(-0.7, -1, 0.3))
	p.RightShoulder, p.RightElbow = Poses.limb(Vector3.new(armX, 0.5, 0), gr, 0.85, 0.99, Vector3.new(0.7, -1, 0.3))
	local fl, fr = pelvis:PointToObjectSpace(r.footL), pelvis:PointToObjectSpace(r.footR)
	p.LeftHip, p.LeftKnee = Poses.limb(Vector3.new(-legX, -0.25, 0), fl, 1.05, 1.05, Vector3.new(-0.25, 0.4, -1))
	p.RightHip, p.RightKnee = Poses.limb(Vector3.new(legX, -0.25, 0), fr, 1.05, 1.05, Vector3.new(0.25, 0.4, -1))
	-- El pie queda paralelo al suelo de la moto
	local function ankle(hip: CFrame, knee: CFrame): CFrame
		return (hip.Rotation * knee.Rotation):Inverse()
	end
	p.LeftAnkle, p.RightAnkle = ankle(p.LeftHip, p.LeftKnee), ankle(p.RightHip, p.RightKnee)
	return p
end

return Poses
