"""The green matte film's sound: music, sound design and a clean narration, all on src/matte/cues.json.

python scripts/score_matte.py public/score-matte.wav

- Music: a cinematic score synthesized from scratch (no samples, nothing to license): strings, a choir pad,
  piano, taiko and timpani. Wonder under the questions; a drum-and-ostinato build (B minor, G, D, A) through
  listens, reads and thinks; a breath for "We're with you"; full strings, brass and choir for "+1 Doctor";
  home in D major for "Welcome to Even Consult". Impacts and swells only, no interface blips.
- Voice: Kokoro (scripts/timeline.py, local, Apache-2.0), saying exactly what is on screen. It leads: a touch
  above the music, warm, in a short plate; the music leans back under each line and swells between them.
"""
import json
import os
import subprocess
import sys

import numpy as np
import soundfile as sf
from scipy.io import wavfile
from scipy.signal import butter, sosfilt

SR = 48000
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
Q = json.load(open(os.path.join(ROOT, "src", "matte", "cues.json"), encoding="utf-8"))
N = int(Q["seconds"] * SR)
rng = np.random.default_rng(21)
music = np.zeros((2, N))
sfx = np.zeros((2, N))
voice = np.zeros((2, N))


def secs(s):
    return np.arange(int(s * SR)) / SR


def put(sig, at, gain=1.0, pan=0.0, bus=None):
    bus = music if bus is None else bus
    if sig.ndim == 1:
        sig = np.vstack([sig * np.sqrt(1 - pan), sig * np.sqrt(1 + pan)])
    i = int(round(at * SR))
    if i >= N or i + sig.shape[1] <= 0:
        return
    j = min(N, i + sig.shape[1])
    bus[:, max(0, i):j] += sig[:, max(0, -i): j - i] * gain


def filt(kind, x, f, order=2):
    return sosfilt(butter(order, f, kind, fs=SR, output="sos"), x, axis=-1)


def hz(n):
    names = {"C": -9, "C#": -8, "D": -7, "D#": -6, "E": -5, "F": -4, "F#": -3, "G": -2, "G#": -1, "A": 0, "Bb": 1, "B": 2}
    return 440.0 * 2 ** ((names[n[:-1]] + 12 * (int(n[-1]) - 4)) / 12)


def env(n, a, r):
    e = np.ones(n)
    na, nr = min(n, int(a * SR)), min(n, int(r * SR))
    if na:
        e[:na] = np.linspace(0, 1, na) ** 2
    if nr:
        e[-nr:] *= np.linspace(1, 0, nr) ** 2
    return e


# ================================================================ music
def pad(names, dur, bright=1100, gain=1.0, a=1.4, r=1.6):
    t = secs(dur)
    out = np.zeros((2, len(t)))
    for name in names:
        f = hz(name)
        for ch in (0, 1):
            for d in (-6, 0, 6):
                ff = f * 2 ** ((d + (2.5 if ch else -2.5)) / 1200)
                out[ch] += (2 * ((ff * t + rng.uniform()) % 1) - 1) * 0.6 + np.sin(2 * np.pi * ff * t + rng.uniform(0, 6)) * 0.5
    out = filt("low", out, bright) * (1 + 0.1 * np.sin(2 * np.pi * 0.18 * t))
    return out * env(len(t), a, r) / (3 * len(names)) * gain


def piano(f, dur=2.6, vel=1.0):
    t = secs(dur)
    s = np.zeros(len(t))
    for k, amp in enumerate((1.0, 0.45, 0.22, 0.12, 0.06), 1):
        s += amp * np.sin(2 * np.pi * f * k * (1 + 0.0004 * k * k) * t) * np.exp(-t * (1.1 + 1.6 * k))
    s += filt("low", rng.standard_normal(len(t)), 900) * np.exp(-t * 60) * 0.08
    return filt("low", s, 3200) * env(len(t), 0.006, 0.4) * vel



def braam(dur=2.6):
    """The trailer swell: a low, wide, brassy chord whose filter opens on the attack."""
    t = secs(dur)
    out = np.zeros((2, len(t)))
    for name in ("D1", "A1", "D2", "F2"):
        f = hz(name)
        for ch in (0, 1):
            for d in (-9, -3, 3, 9):
                ff = f * 2 ** ((d + (4 if ch else -4)) / 1200)
                out[ch] += 2 * ((ff * t + rng.uniform()) % 1) - 1
    cut = 300 + 2200 * np.exp(-t * 2.2)
    y = np.zeros_like(out)
    blocks = 40
    for b in range(blocks):
        i, j = b * len(t) // blocks, (b + 1) * len(t) // blocks
        y[:, i:j] = filt("low", out, cut[i])[:, i:j]
    return np.tanh(y / 6) * env(len(t), 0.06, 1.6)

def heart():
    t = secs(0.5)
    out = np.zeros(len(t))
    for off, g in ((0, 1.0), (0.16, 0.6)):
        s = np.sin(2 * np.pi * np.cumsum(55 * (1 + 0.5 * np.exp(-t * 30))) / SR) * np.exp(-t * 14)
        i = int(off * SR)
        out[i:] += s[: len(t) - i] * g
    return out


def tick(f=3200):
    t = secs(0.04)
    return np.sin(2 * np.pi * f * t) * np.exp(-t * 140)


# ================================================================ sound design
def sparkle(dur, density=60, lo=3000, hi=9000, decay=40):
    """Glitter: many tiny high grains, scattered across the stereo field."""
    n = int(dur * SR)
    out = np.zeros((2, n))
    for _ in range(int(density * dur)):
        i = int(rng.uniform(0, max(1, n - 2400)))
        f = rng.uniform(lo, hi)
        t = secs(0.05)
        g = np.sin(2 * np.pi * f * t) * np.exp(-t * decay * rng.uniform(0.6, 1.6)) * rng.uniform(0.2, 1)
        p = rng.uniform(-1, 1)
        out[0, i: i + len(t)] += g * np.sqrt((1 - p) / 2)
        out[1, i: i + len(t)] += g * np.sqrt((1 + p) / 2)
    return out * env(n, dur * 0.3, dur * 0.5)


def air(dur, lo=250, hi=4000, rising=True, q=0.7):
    """A swell of air: band-passed noise that sweeps, for moving between moments."""
    t = secs(dur)
    x = rng.standard_normal(len(t))
    out = np.zeros(len(t))
    k = 32
    for b in range(k):
        i, j = b * len(t) // k, (b + 1) * len(t) // k
        p = b / k if rising else 1 - b / k
        c = lo * (hi / lo) ** p
        out[i:j] = filt("band", x, [c * (1 - q / 2), min(c * (1 + q / 2), SR / 2 - 100)])[i:j]
    shape = (t / dur) ** 2 if rising else np.sin(np.pi * t / dur) ** 1.5
    return out * shape


def glass(f, dur=2.0):
    """A struck glass: a pure tone with inharmonic partials that die fast."""
    t = secs(dur)
    s = np.sin(2 * np.pi * f * t) + 0.35 * np.sin(2 * np.pi * f * 2.32 * t) * np.exp(-t * 8) + 0.18 * np.sin(2 * np.pi * f * 4.25 * t) * np.exp(-t * 16)
    return s * np.exp(-t * 2.4) * env(len(t), 0.002, 0.3)


def sweep(dur, f0=600, f1=4800):
    """A scan: a tone gliding up through filtered air."""
    t = secs(dur)
    tone = np.sin(2 * np.pi * np.cumsum(f0 * (f1 / f0) ** (t / dur)) / SR) * 0.25
    return (tone + air(dur, f0, f1) * 0.5) * np.sin(np.pi * t / dur) ** 0.8


def suck(dur):
    """Everything pulled into a point: a reverse swell that stops dead."""
    t = secs(dur)
    s = air(dur, 400, 7000) * 0.8 + np.sin(2 * np.pi * np.cumsum(120 + 900 * (t / dur) ** 2) / SR) * 0.3
    return s * (t / dur) ** 3


def boom(depth=1.0, tail=3.5):
    """A cinematic hit: a sub drop, a noise body, a long dark tail."""
    t = secs(tail)
    f = 34 + 70 * np.exp(-t * 8)
    s = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 1.2)
    s += filt("low", rng.standard_normal(len(t)), 700) * np.exp(-t * 5) * 0.5
    s += filt("band", rng.standard_normal(len(t)), [2000, 8000]) * np.exp(-t * 9) * 0.12
    return np.tanh(s * 1.4) * depth


def riser(dur):
    t = secs(dur)
    tone = sum(np.sin(2 * np.pi * np.cumsum(f * 2 ** (1.5 * t / dur)) / SR) for f in (220, 330.5)) * 0.15
    return (air(dur, 300, 8000) * 0.6 + tone) * (t / dur) ** 2.5


def comet(dur, pan_to):
    """A swoosh that travels from the middle toward one side."""
    t = secs(dur)
    s = air(dur, 3000, 600, rising=False, q=0.9) * np.sin(np.pi * t / dur) ** 2
    p = np.linspace(0, pan_to, len(t))
    return np.vstack([s * np.sqrt((1 - p) / 2), s * np.sqrt((1 + p) / 2)])


def ping(f):
    """Arrival: a soft mallet with a glassy top."""
    t = secs(1.2)
    return (np.sin(2 * np.pi * f * t) + 0.3 * np.sin(2 * np.pi * f * 3.0 * t) * np.exp(-t * 20)) * np.exp(-t * 4.5) * env(len(t), 0.002, 0.2)


def click():
    t = secs(0.012)
    return filt("high", rng.standard_normal(len(t)), 3000) * np.exp(-t * 600)


# ================================================================ the orchestra (synthesized)
def strings(names, dur, a=0.8, r=1.2, bright=2200, gain=1.0):
    """An ensemble: detuned saws per note with a slow vibrato, low-passed, wide."""
    t = secs(dur)
    vib = 1 + 0.0035 * np.sin(2 * np.pi * 5.3 * t) * np.clip((t - 0.25) / 0.5, 0, 1)
    out = np.zeros((2, len(t)))
    for name in names:
        f = hz(name)
        for ch in (0, 1):
            for d in (-11, -5, 0, 5, 11):
                ff = f * 2 ** ((d + (3 if ch else -3)) / 1200)
                ph = np.cumsum(ff * vib) / SR + rng.uniform()
                out[ch] += 2 * (ph % 1) - 1
    out = filt("low", out, min(bright, SR / 2 - 500), 2)
    out = filt("high", out, 60)
    return out * env(len(t), a, r) / (5 * len(names)) * gain


def stacc(name, dur=0.22, bright=2600):
    """A short, bowed note for the ostinato."""
    t = secs(dur)
    f = hz(name)
    x = sum(2 * ((f * 2 ** (d / 1200) * t + rng.uniform()) % 1) - 1 for d in (-8, 0, 8)) / 3
    x = filt("low", x, bright)
    return x * np.exp(-t * 9) * env(len(t), 0.012, 0.05)


def choir(names, dur, a=1.2, r=1.6, gain=1.0):
    """An 'ah' pad: buzzy sources through vowel formants."""
    t = secs(dur)
    out = np.zeros((2, len(t)))
    for name in names:
        f = hz(name)
        for ch in (0, 1):
            ph = np.cumsum(f * (1 + 0.004 * np.sin(2 * np.pi * (4.7 + ch * 0.4) * t))) / SR + rng.uniform()
            src = (2 * (ph % 1) - 1) + 0.3 * rng.standard_normal(len(t))
            v = sum(filt("band", src, [fc * 0.85, fc * 1.15]) * g for fc, g in ((700, 1.0), (1220, 0.6), (2600, 0.25)))
            out[ch] += v
    return out * env(len(t), a, r) / len(names) * gain


def taiko(depth=1.0):
    t = secs(1.6)
    f = 42 + 50 * np.exp(-t * 25)
    s = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 3.2)
    s += filt("low", rng.standard_normal(len(t)), 500) * np.exp(-t * 18) * 0.6
    return np.tanh(s * 1.6) * depth


def tom(f0=95, depth=1.0):
    t = secs(0.6)
    f = f0 * (1 + 0.5 * np.exp(-t * 30))
    s = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 7)
    s += filt("band", rng.standard_normal(len(t)), [150, 900]) * np.exp(-t * 30) * 0.3
    return s * depth


def crash(dur=3.0, reverse=False):
    t = secs(dur)
    x = filt("high", rng.standard_normal(len(t)), 3500) * np.exp(-t * 1.6)
    x = x * env(len(t), 0.003, 0.4)
    return x[::-1] if reverse else x


def timpani_roll(dur):
    t_end = int(dur * SR)
    out = np.zeros(t_end)
    at = 0.0
    while at < dur:
        p = at / dur
        h = taiko(0.25 + 0.75 * p ** 2)[: t_end - int(at * SR)]
        out[int(at * SR): int(at * SR) + len(h)] += h * 0.5
        at += 0.11 - 0.06 * p
    return out


def braam_chord(names, dur=2.6):
    t = secs(dur)
    out = np.zeros((2, len(t)))
    for name in names:
        f = hz(name)
        for ch in (0, 1):
            for d in (-9, -3, 3, 9):
                ff = f * 2 ** ((d + (4 if ch else -4)) / 1200)
                out[ch] += 2 * ((ff * t + rng.uniform()) % 1) - 1
    cut = 300 + 2600 * np.exp(-t * 1.8)
    y = np.zeros_like(out)
    for k in range(40):
        i, j = k * len(t) // 40, (k + 1) * len(t) // 40
        y[:, i:j] = filt("low", out, cut[i])[:, i:j]
    return np.tanh(y / 5) * env(len(t), 0.05, 1.6)


# ================================================================ the arrangement: wonder, build, breath, triumph, home
QS, L, R, Cn, Ln, Wr, P, Wl = Q["questions"], Q["listens"], Q["reads"], Q["connects"], Q["lens"], Q["writes"], Q["plus"], Q["welcome"]
AZ = Q["az"]
END = Q["seconds"]
BEAT = 60 / 90  # the drums' pulse
PROG = [("B", ["B2", "F#3", "B3", "D4"], "B1"), ("G", ["G2", "D3", "G3", "B3"], "G1"), ("D", ["D3", "A3", "D4", "F#4"], "D2"), ("A", ["A2", "E3", "A3", "C#4"], "A1")]
ARP = {"B": ["B4", "D5", "F#5", "D5"], "G": ["G4", "B4", "D5", "B4"], "D": ["A4", "D5", "F#5", "D5"], "A": ["A4", "C#5", "E5", "C#5"]}

# --- wonder: the first speck, soft strings, a piano motif
put(sparkle(1.4, 50, 5000, 11000), 0.05, 0.12, bus=sfx)
put(strings(["D3", "A3", "E4", "F#4"], QS[1]["at"] + 0.4, a=2.2, r=1.0, bright=1400, gain=0.9), 0.1)
for k, (n, dt) in enumerate((("F#5", 0.0), ("A5", 0.55), ("D6", 1.1), ("C#6", 2.0), ("A5", 2.7))):
    put(piano(hz(n), dur=3.0, vel=0.55), 0.9 + dt, 0.45, pan=-0.15 + 0.07 * k)
# the turn into "What if": a timpani swell and a reverse cymbal, landing on a low hit
put(timpani_roll(1.3), QS[1]["at"] - 1.3, 0.55)
put(crash(1.5, reverse=True), QS[1]["at"] - 1.5, 0.22)
put(taiko(1.0), QS[1]["at"], 0.7)
put(crash(2.5), QS[1]["at"], 0.12)
put(strings(["B2", "F#3", "D4", "F#4"], L["at"] - QS[1]["at"] + 0.4, a=0.9, r=0.6, bright=1900, gain=1.0), QS[1]["at"])
put(choir(["B3", "D4", "F#4"], L["at"] - QS[1]["at"] + 0.4, a=1.5, r=0.6, gain=0.35), QS[1]["at"])

# --- the build: drums and an ostinato climbing through listens, reads, thinks
build0, build1 = L["at"], Cn["converge"]
t = build0
bar = 4 * BEAT
k = 0
while t < build1 - 0.05:
    name, chord, root = PROG[k % 4]
    p = (t - build0) / (build1 - build0)
    span = min(bar, build1 - t)
    put(strings(chord, span + 0.25, a=0.25, r=0.3, bright=1600 + 2400 * p, gain=0.75 + 0.35 * p), t)
    put(strings([root], span + 0.2, a=0.1, r=0.25, bright=500, gain=0.8), t)
    for b in range(4):
        bt = t + b * BEAT
        if bt >= build1:
            break
        put(taiko(0.55 + 0.45 * p), bt, 0.55 if b in (0, 2) else 0.3)
        if p > 0.3:
            put(tom(120, 0.6), bt + BEAT / 2, 0.25 * p)
        for e in range(2):  # the ostinato, in eighths, rising with the scene
            nt = bt + e * BEAT / 2
            if nt < build1:
                note = ARP[name][(b * 2 + e) % 4]
                put(stacc(note, bright=2000 + 3000 * p), nt, 0.16 + 0.12 * p, pan=0.3 * (1 if e else -1))
    t += bar
    k += 1
# the answer is held up by the choir; then everything gathers into a point
put(choir(["D4", "F#4", "A4"], build1 - Cn["conclude"] + 0.2, a=0.5, r=0.3, gain=0.5), Cn["conclude"])
put(riser(1.2), build1 - 1.2, 0.22, bus=sfx)
put(suck(0.8), build1 - 0.8, 0.28, bus=sfx)
put(boom(0.9, 3.5), build1, 0.75, bus=sfx)
put(crash(3.0), build1, 0.18)

# --- the lens and what it writes: lighter, warm, moving
put(strings(["D3", "A3", "D4", "F#4", "A4"], Ln["out"] - build1 + 0.2, a=0.4, r=0.6, bright=1700, gain=0.85), build1 + 0.05)
put(piano(hz("A5"), dur=3.0, vel=0.5), Ln["land"], 0.4)
put(piano(hz("F#5"), dur=3.0, vel=0.45), Ln["land"] + 0.5, 0.35)
t = Wr["at"]
k = 0
while t < Wr["out"]:
    name, chord, root = PROG[(k + 1) % 4]
    span = min(bar, Wr["out"] - t)
    put(strings(chord, span + 0.25, a=0.2, r=0.3, bright=2800, gain=1.0), t)
    for e in range(int(span / (BEAT / 2))):
        put(stacc(ARP[name][e % 4], bright=3500), t + e * BEAT / 2, 0.22, pan=0.3 * (1 if e % 2 else -1))
    for b in range(int(span / BEAT) + 1):
        if t + b * BEAT < Wr["out"]:
            put(taiko(0.6), t + b * BEAT, 0.42 if b % 2 == 0 else 0.3)
    t += bar
    k += 1
for at in Wr["sent"]:  # each part leaves on a soft swell of air, not a ping
    put(air(0.5, 3000, 600, rising=False, q=0.9), at - 0.42, 0.12, bus=sfx)

# --- the breath: "We're with you"
put(strings(["G2", "D3", "B3", "D4", "G4"], AZ["out"] - AZ["at"] + 0.4, a=0.9, r=0.8, bright=1500, gain=0.95), AZ["at"])
# piano only between the words, so the voice stays clear
for n, at in (("B5", AZ["line1"] - 0.05), ("G5", AZ["line2"] - 0.25), ("D6", AZ["note"] + 0.05), ("A5", AZ["note"] + 0.6)):
    put(piano(hz(n), dur=3.2, vel=0.5), at, 0.42)

# --- triumph: "+1 Doctor"
put(timpani_roll(1.2), P["hit"] - 1.2, 0.6)
put(crash(1.4, reverse=True), P["hit"] - 1.4, 0.3)
put(riser(1.2), P["hit"] - 1.2, 0.2, bus=sfx)
put(taiko(1.2), P["hit"], 0.9)
put(boom(1.0, 4.0), P["hit"], 0.7, bus=sfx)
put(crash(3.5), P["hit"], 0.28)
climax = P["out"] - P["hit"] + 0.8
put(braam_chord(["D2", "A2", "D3", "F#3"], min(3.0, climax)), P["hit"], 0.45)
put(strings(["D3", "A3", "D4", "F#4", "A4", "D5"], climax, a=0.05, r=0.8, bright=4200, gain=1.15), P["hit"])
put(choir(["D4", "F#4", "A4", "D5"], climax, a=0.15, r=0.8, gain=0.6), P["hit"])
for b in range(int(climax / BEAT)):
    put(taiko(0.7), P["hit"] + (b + 1) * BEAT, 0.42 if b % 2 == 0 else 0.25)

# --- home: "Welcome to Even Consult"
put(strings(["D3", "A3", "E4", "F#4", "A4"], END - Wl["at"] + 0.3, a=0.6, r=2.4, bright=2200, gain=1.0), Wl["at"])
put(choir(["A3", "D4", "F#4"], END - Wl["at"] + 0.3, a=1.0, r=2.4, gain=0.4), Wl["at"])
put(taiko(0.8), Wl["lockup"], 0.55)
put(boom(0.4, 3.0), Wl["lockup"], 0.4, bus=sfx)
for n, dt in (("F#5", 0.0), ("A5", 0.55), ("D6", 1.1), ("E6", 1.9), ("D6", 2.6)):
    put(piano(hz(n), dur=3.4, vel=0.55), Wl["lockup"] + dt, 0.45)

# ================================================================ the room
k = int(3.4 * SR)
ir = rng.standard_normal((2, k)) * np.exp(-np.arange(k) / SR * 6.9 / 3.4)
ir = filt("low", ir, 5000)
ir[:, : int(0.02 * SR)] = 0
ir /= np.sqrt(np.sum(ir**2, axis=1, keepdims=True))
ks = int(0.5 * SR)  # a small room, for the voice
room = rng.standard_normal((2, ks)) * np.exp(-np.arange(ks) / SR * 6.9 / 0.5)
room = filt("low", room, 6000)
room /= np.sqrt(np.sum(room**2, axis=1, keepdims=True))
L2 = 1 << int(np.ceil(np.log2(N + k)))


def conv(x, kernel, amt):
    return np.fft.irfft(np.fft.rfft(x, L2) * np.fft.rfft(kernel, L2), L2)[:, :N] * amt


bed = filt("high", music + conv(music, ir, 0.38) + sfx + conv(sfx, ir, 0.3), 30)

# ================================================================ the voice
vo_dir = os.path.join(ROOT, "out", "vo-" + Q["voice"]["name"])
if not all(os.path.exists(os.path.join(vo_dir, v["id"] + ".wav")) for v in Q["vo"]):
    raise SystemExit("voice takes missing: run scripts/timeline.py first")


def clean(x):
    """A clean, close voice: no rumble, a little presence, gently levelled."""
    x = filt("high", x, 80)
    x = x + 0.22 * filt("band", x, [140, 320]) + 0.22 * filt("band", x, [2500, 5000])  # warmth, presence
    x = x / (np.max(np.abs(x)) + 1e-9)
    return np.tanh(x * 1.8) / np.tanh(1.8)


duck = np.ones(N)
under = Q["voice"]["under_music_db"]
for v in Q["vo"]:
    x, sr = sf.read(os.path.join(vo_dir, v["id"] + ".wav"))
    assert sr == SR
    w = clean(x)
    i0, i1 = int(v["at"] * SR), min(N, int(v["at"] * SR) + len(w))
    around = np.sqrt(np.mean(bed[:, i0:i1] ** 2)) + 1e-6
    level = np.sqrt(np.mean(w[: i1 - i0] ** 2)) + 1e-9
    put(w, v["at"], around / level * 10 ** (-under / 20), pan=0.0, bus=voice)
    # the music leans back 3 dB while she speaks, with soft edges
    e = np.zeros(N)
    e[max(0, i0 - 2400): i1 + 4800] = 1
    e = np.convolve(e, np.ones(4800) / 4800, "same")
    duck = np.minimum(duck, 1 - (1 - 10 ** (-4.5 / 20)) * e)
voice = voice + conv(voice, room, 0.16) + conv(voice, ir, 0.05)

out = bed * duck + voice
out[:, -int(0.8 * SR):] *= np.linspace(1, 0, int(0.8 * SR)) ** 1.5
out = out / np.max(np.abs(out))
out = np.tanh(out * 2.2) / np.tanh(2.2) * 0.78  # about -15 LUFS
wavfile.write(sys.argv[1] if len(sys.argv) > 1 else "score-matte.wav", SR, (out.T * 32767).astype(np.int16))
print("score written")
