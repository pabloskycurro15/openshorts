#!/usr/bin/env python3
"""Sintetiza todo el sonido original del juego en audio/*.ogg.  Uso: python3 tools/audio/synth.py [nombre...]
Necesita numpy y ffmpeg. No usa muestras de terceros: todo sale de osciladores y ruido."""
import subprocess, sys, wave
from pathlib import Path
import numpy as np

SR = 44100
OUT = Path(__file__).resolve().parents[2] / "audio"
rng = np.random.default_rng(7)
T = lambda s: np.arange(int(SR * s)) / SR
sin = lambda f, t: np.sin(2 * np.pi * f * t)

def noise(s): return rng.standard_normal(int(SR * s))
def band(x, lo, hi, soft=0.25):
    """Filtro paso banda en frecuencia; es circular, así que no rompe los bucles."""
    X, f = np.fft.rfft(x), np.fft.rfftfreq(len(x), 1 / SR)
    g = 1 / (1 + (f / hi) ** (2 / soft)) if hi else np.ones_like(f)
    if lo: g = g * (1 - 1 / (1 + (f / lo) ** (2 / soft)))
    return np.fft.irfft(X * g, len(x))
def env(n, a=0.005, d=None, hold=0.0):
    t = np.arange(n) / SR; e = np.minimum(t / a, 1)
    return e * np.exp(-np.maximum(t - a - hold, 0) / d) if d else e * np.minimum((n / SR - t) / 0.02, 1)
def tone(f, s, d, harm=(1,), a=0.004):
    t = T(s); return sum(g * sin(f * (i + 1), t) for i, g in enumerate(harm)) * env(len(t), a, d)
def put(buf, x, at, g=1.0, wrap=True):
    i = int(at * SR)
    idx = np.arange(i, i + len(x))
    if wrap: np.add.at(buf, idx % len(buf), x * g)
    else:
        k = idx < len(buf); buf[idx[k]] += x[k] * g
def sweep(f0, f1, s, curve=1.0):
    t = T(s); f = f0 + (f1 - f0) * (t / s) ** curve
    return np.sin(2 * np.pi * np.cumsum(f) / SR)

# ---------------------------------------------------------------- bucles (la duración contiene ciclos enteros)
def engine(fire, uneven=0.0, bright=1800, rough=0.25, s=2.0):
    n = int(SR * s); x = np.zeros(n); count = int(round(fire * s)); per = s / count
    pulse_t = T(min(0.09, per * 3))
    for i in range(count):
        p = np.exp(-pulse_t * 60) * sin(fire * 2.02, pulse_t) + 0.6 * np.exp(-pulse_t * 120) * rng.standard_normal(len(pulse_t)) * rough
        put(x, p, i * per + (per * uneven if i % 2 else 0), 1 + 0.12 * rng.standard_normal())
    return band(x, 28, bright)
def electric():
    t = T(2.0); x = sum(g * sin(f, t) for f, g in ((220, .5), (440, .35), (661, .3), (1320, .12), (1984, .06)))
    return x * (1 + 0.12 * sin(11, t)) + band(noise(2), 300, 2500) * 0.12
def rain():
    x = band(noise(6), 700, 9000) * 0.5 + band(noise(6), 90, 500) * 0.5
    for _ in range(420): put(x, tone(rng.uniform(1500, 5200), 0.03, 0.006), rng.uniform(0, 6), rng.uniform(.2, .9))
    return x
def surf():
    t = T(12); a = 0.35 + 0.65 * (0.5 - 0.5 * np.cos(2 * np.pi * t / 6)) ** 2
    return band(noise(12), 120, 1400) * a + band(noise(12), 1500, 6000) * a ** 3 * 0.35
def city():
    t = T(12); x = band(noise(12), 50, 420) * (1 + 0.3 * sin(1 / 6, t)) + band(noise(12), 500, 1800) * 0.12
    for at, f in ((2.2, 392), (7.6, 330), (7.95, 330)): put(x, band(tone(f, .5, .2, (1, .5, .4)), 150, 900), at, .25)
    for at in (4.4, 10.1):
        s = T(1.8); put(x, band(noise(1.8), 100, 900) * np.sin(np.pi * s / 1.8) ** 2, at, .9)
    return x
def kitchen():
    x = band(noise(8), 100, 700) * 0.25 + band(noise(8), 2500, 8000) * 0.12
    for _ in range(9):
        f = rng.uniform(1800, 3800); put(x, tone(f, .3, .06, (1, 0, .5, 0, .3)), rng.uniform(0, 8), rng.uniform(.15, .5))
    for b in range(10): put(x, tone(150, .12, .03) + band(noise(.12), 300, 1800) * env(int(SR * .12), .002, .02), 1 + b * .22, .5)
    return x
def oven():
    x = band(noise(4), 40, 300)
    for _ in range(30): put(x, band(noise(.04), 800, 5000) * env(int(SR * .04), .001, .008), rng.uniform(0, 4), rng.uniform(.5, 2))
    return x
def skid():
    t = T(1.0); return band(noise(1), 700, 2600) * .7 + sum(sin(f, t) for f in (911, 1187, 1423)) * .12 * (1 + .6 * sin(23, t))

# ---------------------------------------------------------------- efectos
def bell():
    x = np.zeros(int(SR * 1.7))
    put(x, tone(1318.5, 1.6, .38, (1, .35, .12, .2)), 0, wrap=False); put(x, tone(1046.5, 1.2, .5, (1, .35, .12, .2)), .38, wrap=False); return x
def horn(f, s, h=(1, .7, .6, .5, .35, .25)): return sum(sum(g * sin(b * (i + 1), T(s)) for i, g in enumerate(h)) for b in f) * env(int(SR * s), .012)
def door(opening):
    x = np.zeros(int(SR * .8)); put(x, tone(230, .1, .02, (1, .6, .4)) + band(noise(.1), 900, 4000) * env(int(SR * .1), .001, .012), 0 if opening else .32, 1.4, False)
    creak = band(noise(.4), 300, 900) * (1 + sin(31, T(.4))) * np.sin(np.pi * T(.4) / .4); put(x, creak, .1 if opening else 0, .25, False)
    if not opening: put(x, tone(85, .3, .07, (1, .5)), .33, 1.6, False)
    return x
def voice(notes):
    """Saludo tarareado: formantes de vocal sobre un tono, sin palabras."""
    x = np.zeros(int(SR * (.17 * len(notes) + .15)))
    for i, (f, f1, f2) in enumerate(notes):
        t = T(.2); g = f * (1 + .02 * sin(6, t)); ph = 2 * np.pi * np.cumsum(g) / SR
        src = sum(np.sin(k * ph) / k for k in range(1, 22))
        put(x, (band(src, f1 * .8, f1 * 1.25) + .6 * band(src, f2 * .85, f2 * 1.2)) * np.sin(np.pi * t / .2) ** .6, i * .17, 1, False)
    return x
def arp(fs, step, d, harm=(1, .4, .2)):
    x = np.zeros(int(SR * (step * len(fs) + d * 4)))
    for i, f in enumerate(fs): put(x, tone(f, d * 4, d, harm), i * step, 1, False)
    return x
def thunder():
    x = band(noise(5), 25, 260) * env(SR * 5, .02, 1.3) * 2.2
    for at in (0, .22, .5, 1.1): put(x, band(noise(1.2), 60, 1500) * env(int(SR * 1.2), .004, .16), at, .8, False)
    return x
def hit(f, s, d, lo, hi, mix): return tone(f, s, d, (1, .4)) * mix + band(noise(s), lo, hi) * env(int(SR * s), .002, d * .6) * (1 - mix) * 1.6
def swoosh(s, lo, hi): t = T(s); return band(noise(s), lo, hi) * np.sin(np.pi * (t / s) ** .6) ** 2

# ---------------------------------------------------------------- música original
NOTE = {n: i for i, n in enumerate("C C# D D# E F F# G G# A A# B".split())}
def hz(n): return 440 * 2 ** ((NOTE[n[:-1]] + 12 * (int(n[-1]) + 1) - 69) / 12)
def kick(): return sweep(130, 46, .22, .35) * env(int(SR * .22), .002, .07)
def snare(): return band(noise(.2), 900, 7000) * env(int(SR * .2), .001, .05) * .8 + tone(190, .2, .04) * .6
def hat(d=.018): return band(noise(.09), 6500, 15000) * env(int(SR * .09), .001, d)
def pluck(f, s, d=.18, h=(1, .5, .33, .2, .12)): return tone(f, s, d, h)
def organ(f, s): t = T(s); return sum(g * sin(f * k, t) for k, g in ((1, 1), (2, .5), (3, .3), (4, .12))) * env(len(t), .02) * (1 + .05 * sin(5.5, t))
def song(bpm, chords, bass, lead, groove, swing=0.0, pad=.10):
    beat = 60 / bpm; x = np.zeros(int(round(SR * beat * 4 * len(chords))))
    for b, ch in enumerate(chords):
        at = b * 4 * beat
        for n in ch: put(x, organ(hz(n), beat * 3.9), at, pad)
        for off in groove["stab"]:
            for n in ch: put(x, pluck(hz(n) * 2, .3, .07), at + off * beat, .16)
        root = hz(bass[b % len(bass)])
        for off, k in groove["bass"]: put(x, pluck(root * 2 ** (k / 12), .4, .16, (1, .6, .2)), at + off * beat, .62)
        for off in groove["kick"]: put(x, kick(), at + off * beat, .95)
        for off in groove["snare"]: put(x, snare(), at + off * beat, .42)
        for i in range(groove["hats"]):
            o = i * 4 / groove["hats"]; put(x, hat(.05 if i % 4 == 2 else .015), at + (o + (swing if i % 2 else 0)) * beat, .22)
    for at, n, d in lead: put(x, pluck(hz(n), max(d * beat, .25), .22, (1, .25, .3, .08, .1)), at * beat, .34)
    return np.tanh(x * .8)
def tune(phrases):
    out, at = [], 0
    for p in phrases:
        for n, d in p:
            if n != "-": out.append((at, n, d))
            at += d
    return out
def music_menu():  # tarantela perezosa a la italiana, 104 bpm
    A = [("E5", 1), ("A5", .5), ("B5", .5), ("C6", 1), ("B5", .5), ("A5", .5)]; B = [("G#5", 1), ("B5", .5), ("G#5", .5), ("E5", 2)]
    D = [("F5", 1), ("A5", .5), ("C6", .5), ("D6", 1), ("C6", .5), ("A5", .5)]; E = [("B5", .5), ("C6", .5), ("B5", .5), ("G#5", .5), ("A5", 2)]
    return song(104, [("A3", "C4", "E4"), ("E3", "G#3", "B3"), ("D3", "F3", "A3"), ("E3", "G#3", "B3")] * 2, ["A2", "E2", "D2", "E2"], tune([A, B, D, E, A, B, D, E]),
        dict(stab=(.5, 1.5, 2.5, 3.5), bass=((0, 0), (2, 7)), kick=(0, 2), snare=(1, 3), hats=8), .06)
def music_garage():  # funk relajado, 92 bpm
    L = tune([[("-", 2), ("G4", .5), ("A#4", .5), ("C5", 1)], [("-", 1), ("D#5", .5), ("C5", .5), ("A#4", 1), ("G4", 1)], [("-", 2), ("F4", .5), ("G4", .5), ("A#4", 1)], [("G4", 3), ("-", 1)]] * 2)
    return song(92, [("C3", "D#3", "G3", "A#3"), ("C3", "D#3", "G3", "A#3"), ("F3", "G#3", "C4", "D#4"), ("G3", "A#3", "D4", "F4")] * 2, ["C2", "C2", "F2", "G2"], L,
        dict(stab=(.75, 2.5), bass=((0, 0), (.75, 12), (1.5, 0), (2.75, 10), (3.5, 7)), kick=(0, 1.75, 2.5), snare=(1, 3), hats=16), .04, .07)
def music_city(bpm=126, up=0):  # reparto: enérgica
    s = lambda n: n if not up else {"C": "D", "D": "E", "E": "F#", "F": "G", "G": "A", "A": "B", "B": "C#"}[n[0]] + str(int(n[-1]) + (n[0] == "B"))
    P = [[("A4", .5), ("C5", .5), ("E5", 1), ("D5", .5), ("C5", .5), ("D5", 1)], [("G4", .5), ("B4", .5), ("D5", 1), ("C5", .5), ("B4", .5), ("G4", 1)], [("F4", .5), ("A4", .5), ("C5", 1), ("E5", .5), ("D5", .5), ("C5", 1)], [("G4", .5), ("B4", .5), ("D5", .5), ("E5", .5), ("D5", 2)]]
    L = tune([[("-", 16)]] + [[(n if n == "-" else s(n), d) for n, d in p] for p in P] + [[("-", 16)]] + [[(n if n == "-" else s(n), d) for n, d in p] for p in P])
    ch = [("A3", "C4", "E4"), ("G3", "B3", "D4"), ("F3", "A3", "C4"), ("G3", "B3", "D4")]
    return song(bpm, [tuple(map(s, c)) for c in ch] * 4, [s(n) for n in ("A1", "G1", "F1", "G1")], L,
        dict(stab=(.5, 1.5, 2.5, 3.5), bass=tuple((i / 2, 12 if i % 2 else 0) for i in range(8)), kick=(0, 1, 2, 3), snare=(1, 3), hats=16), 0, .06)

LOOPS = dict(engine_scooter=lambda: engine(62, .04, 2200, .35), engine_sport=lambda: engine(96, 0, 3200, .3), engine_cruiser=lambda: engine(38, .22, 1300, .4), engine_electric=electric, traffic=lambda: engine(44, .03, 700, .3),
    skid=skid, wind=lambda: band(noise(4), 150, 900) * (1 + .3 * sin(.25, T(4))), rain=rain, sea=surf, city=city, kitchen=kitchen, oven=oven,
    music_menu=music_menu, music_garage=music_garage, music_city=music_city, music_final=lambda: music_city(142, 1))
SHOTS = dict(bell=bell, jump=lambda: swoosh(.45, 400, 2400), land=lambda: hit(70, .5, .09, 80, 900, .6), turbo=lambda: swoosh(.7, 500, 5000) + sweep(180, 720, .7) * .25 * env(int(SR * .7), .02, .3),
    horn=lambda: horn((523, 659), .35), car_horn=lambda: horn((349, 440), .5), bump=lambda: hit(110, .35, .05, 150, 1800, .5), door_open=lambda: door(True), door_close=lambda: door(False),
    pickup=lambda: arp((523, 784), .07, .07) + 0, coins=lambda: arp((1568, 2093, 2637), .06, .09, (1, 0, .3)), success=lambda: arp((523, 659, 784, 1047, 1319), .1, .16), fail=lambda: arp((392, 330, 262), .16, .14),
    hello=lambda: voice(((190, 480, 1300), (250, 700, 1200))), thanks=lambda: voice(((230, 700, 1200), (260, 450, 1900), (200, 480, 900))), click=lambda: tone(1400, .06, .012, (1, .3)), hover=lambda: tone(2100, .04, .008),
    buy=lambda: arp((784, 1175, 1568), .08, .12), wrench=lambda: arp((2300, 1900, 2300, 1900), .07, .02, (1, 0, .6, 0, .4)), countdown=lambda: tone(660, .25, .07, (1, .3)), go=lambda: tone(1320, .7, .2, (1, .4, .2)),
    thunder=thunder, splash=lambda: band(noise(1.2), 250, 5000) * env(int(SR * 1.2), .01, .22) + sweep(500, 120, 1.2, .3) * .2 * env(int(SR * 1.2), .01, .1))

def save(name, x, loop):
    x = np.asarray(x, float) - np.mean(x)
    if not loop:
        n = min(len(x), int(.012 * SR)); x[-n:] *= np.linspace(1, 0, n)
    x = x / np.max(np.abs(x)) * .84
    pcm = (x * 32767).astype("<i2"); tmp = OUT / f"{name}.wav"
    with wave.open(str(tmp), "wb") as w: w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes(pcm.tobytes())
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", tmp, "-c:a", "libvorbis", "-q:a", "4", OUT / f"{name}.ogg"], check=True); tmp.unlink()
    seam = abs(x[0] - x[-1]) / (np.std(np.diff(x)) + 1e-9)
    print(f"{name:16s} {len(x) / SR:6.2f} s  rms {np.sqrt(np.mean(x ** 2)):.3f}" + (f"  salto del bucle {seam:.1f}σ" if loop else ""))

OUT.mkdir(exist_ok=True)
want = sys.argv[1:]
for table, loop in ((SHOTS, False), (LOOPS, True)):
    for name, fn in table.items():
        if not want or name in want: save(name, fn(), loop)
