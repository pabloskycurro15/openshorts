--!strict
-- Recursos externos. `id` se rellena al subir el audio propio (audio/*.ogg, ver docs/AUDIO.md);
-- mientras esté vacío suena `fallback`, incluido en el propio Roblox.
local AssetIds = {}

export type SoundInfo = { id: string, fallback: string, volume: number, loop: boolean?, speed: number?, group: string? }

local S = "rbxasset://sounds/"
AssetIds.SOUNDS = {
	engine_scooter = { id = "", fallback = S .. "action_falling.ogg", volume = 0.35, loop = true, speed = 1.5 },
	engine_sport = { id = "", fallback = S .. "action_falling.ogg", volume = 0.4, loop = true, speed = 1.2 },
	engine_electric = { id = "", fallback = S .. "action_falling.ogg", volume = 0.22, loop = true, speed = 2.2 },
	engine_cruiser = { id = "", fallback = S .. "action_falling.ogg", volume = 0.45, loop = true, speed = 0.8 },
	skid = { id = "", fallback = S .. "action_get_up.ogg", volume = 0.3, loop = true },
	wind = { id = "", fallback = S .. "action_falling.ogg", volume = 0.25, loop = true },
	jump = { id = "", fallback = S .. "swoosh.wav", volume = 0.5 },
	land = { id = "", fallback = S .. "action_jump_land.ogg", volume = 0.7 },
	turbo = { id = "", fallback = S .. "swordlunge.wav", volume = 0.5 },
	horn = { id = "", fallback = S .. "electronicpingshort.wav", volume = 0.7, speed = 0.55 },
	car_horn = { id = "", fallback = S .. "electronicpingshort.wav", volume = 0.6, speed = 0.35 },
	bump = { id = "", fallback = S .. "collide.wav", volume = 0.6 },
	bell = { id = "", fallback = S .. "electronicpingshort.wav", volume = 0.9, speed = 1.4 },
	door_open = { id = "", fallback = S .. "switch.wav", volume = 0.7, speed = 0.7 },
	door_close = { id = "", fallback = S .. "switch.wav", volume = 0.7, speed = 0.5 },
	pickup = { id = "", fallback = S .. "snap.wav", volume = 0.7 },
	coins = { id = "", fallback = S .. "electronicpingshort.wav", volume = 0.6, speed = 2 },
	success = { id = "", fallback = S .. "victory.wav", volume = 0.6 },
	fail = { id = "", fallback = S .. "uuhhh.mp3", volume = 0.4 },
	hello = { id = "", fallback = S .. "bass.wav", volume = 0.4, speed = 1.6 },
	thanks = { id = "", fallback = S .. "bass.wav", volume = 0.4, speed = 2 },
	click = { id = "", fallback = S .. "clickfast.wav", volume = 0.5 },
	hover = { id = "", fallback = S .. "clickfast.wav", volume = 0.15, speed = 1.6 },
	buy = { id = "", fallback = S .. "electronicpingshort.wav", volume = 0.6, speed = 1.7 },
	wrench = { id = "", fallback = S .. "unsheath.wav", volume = 0.5 },
	countdown = { id = "", fallback = S .. "electronicpingshort.wav", volume = 0.6, speed = 0.9 },
	go = { id = "", fallback = S .. "electronicpingshort.wav", volume = 0.8, speed = 1.8 },
	thunder = { id = "", fallback = S .. "impact_explosion_03.mp3", volume = 0.5, speed = 0.5 },
	splash = { id = "", fallback = S .. "impact_water.mp3", volume = 0.7 },
	oven = { id = "", fallback = S .. "action_falling.ogg", volume = 0.2, loop = true, speed = 0.5 },
	kitchen = { id = "", fallback = "", volume = 0.35, loop = true },
	city = { id = "", fallback = "", volume = 0.35, loop = true },
	rain = { id = "", fallback = S .. "action_falling.ogg", volume = 0.4, loop = true, speed = 0.6 },
	traffic = { id = "", fallback = S .. "action_falling.ogg", volume = 0.25, loop = true, speed = 0.7 },
	sea = { id = "", fallback = "", volume = 0.4, loop = true },
	music_menu = { id = "", fallback = "", volume = 0.5, loop = true, group = "music" },
	music_garage = { id = "", fallback = "", volume = 0.5, loop = true, group = "music" },
	music_city = { id = "", fallback = "", volume = 0.35, loop = true, group = "music" },
	music_final = { id = "", fallback = "", volume = 0.45, loop = true, group = "music" },
} :: { [string]: SoundInfo }

return AssetIds
