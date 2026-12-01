"""The launch film's score: a 120 BPM electronic track, synthesized from scratch and cut to src/cues.json.

python scripts/score.py src/film/cues.json public/score-punchy.wav

No samples and no loops from anywhere, so nothing to license. Structure:
  0-3    a wall of screens: ticking 16ths, pops, a rising drone; everything is sucked back; one beat of silence
  3-6    the drop: four-on-the-floor, claps, sidechained sub, supersaw stabs (Am F C G)
  6-10   reads: the groove, a scan sweep, a snap per value pulled out
  10-14  listens: half-time, room for the words
  14-19  thinks: a 16th arp opens up, a snare roll, the impact as the Note lands, then half-time weight
  19-26  on the lens, writes: full groove, plucks as each thing is sent, a riser
  26-30  the end: the last hit, the chord rings out
"""
import json
import os
import sys

import numpy as np
from scipy.io import wavfile
from scipy.signal import butter, sosfilt

SR = 48000
HERE = os.path.dirname(os.path.abspath(__file__))
Q = json.load(open(sys.argv[1] if len(sys.argv) > 2 else os.path.join(HERE, "..", "src", "film", "cues.json"), encoding="utf-8"))
N = int(Q["seconds"] * SR)
BEAT = 60 / Q["bpm"]
rng = np.random.default_rng(5)

drums = np.zeros((2, N))
music = np.zeros((2, N))
fx = np.zeros((2, N))
side = np.zeros(N)  # kick trigger envelope for the sidechain


def secs(s):
    return np.arange(int(s * SR)) / SR


def put(bus, sig, at, gain=1.0, pan=0.0):
    if sig.ndim == 1:
        sig = np.vstack([sig * np.sqrt(1 - pan), sig * np.sqrt(1 + pan)])
    i = int(round(at * SR))
    if i >= N or i + sig.shape[1] <= 0:
        return
    j = min(N, i + sig.shape[1])
    bus[:, i:j] += sig[:, : j - i] * gain


def filt(kind, x, f, order=2):
    return sosfilt(butter(order, f, kind, fs=SR, output="sos"), x, axis=-1)


def hz(n):
    names = {"C": -9, "C#": -8, "D": -7, "D#": -6, "E": -5, "F": -4, "F#": -3, "G": -2, "G#": -1, "A": 0, "A#": 1, "B": 2}
    return 440.0 * 2 ** ((names[n[:-1]] + 12 * (int(n[-1]) - 4)) / 12)


def adsr(n, a, d, s, r):
    e = np.full(n, s, dtype=float)
    na = min(int(a * SR), n)
    if na:
        e[:na] = np.linspace(0, 1, na)
    nd = min(int(d * SR), n - na)
    if nd:
        e[na: na + nd] = np.linspace(1, s, nd)
    nr = int(r * SR)
    if 0 < nr < n:
        e[-nr:] *= np.linspace(1, 0, nr)
    return e


# ---------- drums ----------
def kick():
    t = secs(0.42)
    f = 48 + 110 * np.exp(-t * 38)
    s = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 7.5)
    s += filt("high", rng.standard_normal(len(t)), 2500) * np.exp(-t * 300) * 0.35  # the click
    return np.tanh(s * 1.6)


def clap():
    t = secs(0.3)
    n = filt("band", rng.standard_normal(len(t)), [900, 5200])
    e = np.zeros(len(t))
    for k, off in enumerate((0, 0.011, 0.022)):
        i = int(off * SR)
        e[i:] += np.exp(-(t[: len(t) - i]) * (220 if k < 2 else 26)) * (0.8 if k < 2 else 1)
    return n * e * 0.9


def hat(open_=False):
    t = secs(0.25 if open_ else 0.06)
    return filt("high", rng.standard_normal(len(t)), 7500) * np.exp(-t * (14 if open_ else 75))


def snare():
    t = secs(0.22)
    return filt("band", rng.standard_normal(len(t)), [1200, 7000]) * np.exp(-t * 22) * 0.7 + np.sin(2 * np.pi * 190 * t) * np.exp(-t * 30) * 0.5


def kick_at(at, g=1.0):
    put(drums, kick(), at, g)
    i = int(at * SR)
    k = np.exp(-secs(0.32) * 9) * g
    j = min(N, i + len(k))
    side[i:j] = np.maximum(side[i:j], k[: j - i])


# ---------- tonal ----------
CHORDS = [("A", ["A3", "C4", "E4", "A4"]), ("F", ["F3", "A3", "C4", "F4"]), ("C", ["C4", "E4", "G4", "C5"]), ("G", ["G3", "B3", "D4", "G4"])]
ROOT = {"A": "A1", "F": "F1", "C": "C2", "G": "G1"}


def chord_at(t):
    """The progression moves every bar (2 s) from the drop."""
    k = int(max(0, t - Q["drop"]) // (4 * BEAT)) % 4
    return CHORDS[k]


def supersaw(f, dur, cutoff=2400, voices=7, spread=18):
    t = secs(dur)
    out = np.zeros((2, len(t)))
    for v in range(voices):
        det = (v - (voices - 1) / 2) / ((voices - 1) / 2) * spread
        ff = f * 2 ** (det / 1200)
        saw = 2 * ((ff * t + rng.uniform(0, 1)) % 1) - 1
        pan = (v / (voices - 1)) * 2 - 1
        out[0] += saw * np.sqrt((1 - pan * 0.8) / 2)
        out[1] += saw * np.sqrt((1 + pan * 0.8) / 2)
    return filt("low", out, min(cutoff, SR / 2 - 200)) / voices


def stab(names, dur, cutoff, gain):
    n = int(dur * SR)
    s = sum(supersaw(hz(x), dur, cutoff) for x in names) / len(names)
    return s * adsr(n, 0.005, 0.18, 0.35, 0.08) * gain


def pad(names, dur, cutoff=1400, gain=0.5):
    n = int(dur * SR)
    s = sum(supersaw(hz(x), dur, cutoff, 5, 12) for x in names) / len(names)
    return s * adsr(n, 0.35, 0.3, 0.8, min(0.6, dur / 3)) * gain


def bass(note, dur):
    t = secs(dur)
    f = hz(note)
    s = np.sin(2 * np.pi * f * t) + 0.35 * np.sin(2 * np.pi * 2 * f * t)
    return np.tanh(s * 1.4) * adsr(len(t), 0.004, 0.08, 0.85, 0.03) * 0.8


def pluck(f, dur=0.35, bright=4500):
    t = secs(dur)
    s = 2 * ((f * t) % 1) - 1 + 0.5 * (2 * ((f * 1.005 * t) % 1) - 1)
    s = filt("low", s, min(bright, SR / 2 - 200))
    return s * np.exp(-t * 11) * adsr(len(t), 0.002, 0.0, 1.0, 0.02)


def bell(f, dur=1.2):
    t = secs(dur)
    s = np.sin(2 * np.pi * f * t) + 0.3 * np.sin(2 * np.pi * f * 2.76 * t) * np.exp(-t * 7)
    return s * np.exp(-t * 3.5) * adsr(len(t), 0.002, 0, 1, 0.2)


# ---------- effects ----------
def noise_sweep(dur, lo, hi, rising=True, q=0.5):
    t = secs(dur)
    x = rng.standard_normal(len(t))
    out = np.zeros(len(t))
    k = 32
    for b in range(k):
        i, j = b * len(t) // k, (b + 1) * len(t) // k
        p = b / k if rising else 1 - b / k
        c = lo * (hi / lo) ** p
        out[i:j] = filt("band", x, [c * (1 - q / 2), min(c * (1 + q / 2), SR / 2 - 100)])[i:j]
    return out


def riser(dur):
    t = secs(dur)
    tone = np.sin(2 * np.pi * np.cumsum(220 * 2 ** (2.5 * t / dur)) / SR) * 0.3
    return (noise_sweep(dur, 400, 9000) * 0.7 + tone) * (t / dur) ** 2.2


def suck(dur):
    """A reverse swell that stops dead: everything pulled back into one point."""
    t = secs(dur)
    return (noise_sweep(dur, 300, 6000) * 0.8 + np.sin(2 * np.pi * np.cumsum(90 + 600 * (t / dur) ** 2) / SR) * 0.4) * (t / dur) ** 3


def whoosh(dur=0.45):
    t = secs(dur)
    return noise_sweep(dur, 5000, 300, rising=False, q=0.8) * np.sin(np.pi * t / dur) ** 2


def impact(big=1.0):
    t = secs(3.0)
    f = 40 + 90 * np.exp(-t * 10)
    s = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 1.6)
    s += filt("low", rng.standard_normal(len(t)), 1200) * np.exp(-t * 7) * 0.45
    s += filt("high", rng.standard_normal(len(t)), 4000) * np.exp(-t * 3) * 0.12 * big
    return np.tanh(s * 1.3) * big


def pop(f):
    t = secs(0.07)
    return np.sin(2 * np.pi * f * t * (1 + 0.6 * np.exp(-t * 60))) * np.exp(-t * 55)


def tick(f=2600):
    t = secs(0.05)
    return np.sin(2 * np.pi * f * t) * np.exp(-t * 120) + filt("high", rng.standard_normal(len(t)), 3000) * np.exp(-t * 300) * 0.3


def snap(f1=1320, f2=1980):
    return np.concatenate([pop(f1) * 0.8, pop(f2)])


def scan(dur):
    t = secs(dur)
    s = np.sin(2 * np.pi * np.cumsum(500 + 2200 * t / dur) / SR) * 0.25 + filt("band", rng.standard_normal(len(t)), [2000, 6000]) * 0.15
    return s * np.sin(np.pi * t / dur) ** 0.6


# ---------- the arrangement ----------
S = Q["sections"]
drop = Q["drop"]
G = Q["graph"]

# 0-3: the wall of screens
for i, at in enumerate(Q["chaos"]):
    put(fx, pop(rng.uniform(900, 2600)), at, 0.16 + 0.12 * i / len(Q["chaos"]), pan=rng.uniform(-0.7, 0.7))
for k in range(int(2.25 / (BEAT / 4))):
    at = k * BEAT / 4
    put(drums, hat(), at, 0.05 + 0.22 * (at / 2.25) ** 2, pan=0.2)
put(music, pad(["A2", "E3", "A3"], 2.4, cutoff=500, gain=0.35), 0.0)
put(fx, riser(1.4), 0.9, 0.18)
a, b = Q["implode"]
put(fx, suck(b - a), a, 0.55)

# 3-26: the groove, bar by bar
bar = 4 * BEAT
t = drop
while t < Q["final"] - 1e-6:
    chord_name, notes = chord_at(t)

    def within(s, x=t):
        return S[s][0] <= x < S[s][1]

    for beat in range(4):
        bt = t + beat * BEAT
        if bt >= Q["final"]:
            break
        half = within("listens", bt) or (G["lead"] <= bt < S["thinks"][1])
        if not half or beat in (0, 2):
            kick_at(bt, 1.0)
        if beat in (1, 3) and not (G["roll"][0] <= bt < G["lead"]):
            put(drums, clap(), bt, 0.45 if half else 0.55, pan=0.05)
        big = within("title", bt) or within("lens", bt) or within("writes", bt)
        for e in range(2):  # 8th hats, open on the off-beat in the big sections
            put(drums, hat(open_=(e == 1 and big)), bt + e * BEAT / 2, 0.16 if e else 0.1, pan=-0.25)
        for e in range(2):  # bass on the off-beats, under the kick when half-time
            if e == 1 or half:
                put(music, bass(ROOT[chord_name], BEAT / 2 * 0.9), bt + e * BEAT / 2, 0.55)
    bright = 1800
    if within("thinks"):
        bright = 1400 + 3200 * (t - S["thinks"][0]) / (S["thinks"][1] - S["thinks"][0])
    put(music, stab(notes, 0.45, bright, 0.55), t)
    put(music, stab(notes, 0.3, bright, 0.35), t + 1.5 * BEAT)
    if within("listens") or within("reads"):
        put(music, pad(notes, bar, cutoff=1100, gain=0.22), t)
    t += bar

# thinks: a 16th arp that opens up, a snare roll, then the Note lands
th0, th1 = S["thinks"]
k, at = 0, th0
while at < G["lead"]:
    _, notes = chord_at(at)
    seq = [hz(n) * 2 for n in notes]
    f = seq[k % len(seq)] * (2 if (k // 4) % 2 else 1)
    p = (at - th0) / (G["lead"] - th0)
    put(music, pluck(f, 0.22, 1500 + 6000 * p), at, 0.16 + 0.12 * p, pan=0.35 * np.sin(k))
    at += BEAT / 4
    k += 1
r0, r1 = G["roll"]
for i in range(16):
    x = i / 16
    put(drums, snare(), r0 + (r1 - r0) * (1 - (1 - x) ** 1.6), 0.18 + 0.5 * x)
put(fx, riser(r1 - r0 + 0.3), r0 - 0.3, 0.3)
put(fx, impact(1.0), G["lead"], 0.85)
put(music, pad(["D3", "A3", "F4", "C5", "E5"], th1 - G["lead"] + 0.2, cutoff=2600, gain=0.5), G["lead"])
put(fx, bell(hz("E6")), G["lead"], 0.18, pan=-0.3)
put(fx, bell(hz("B5")), G["lead"] + 0.12, 0.14, pan=0.3)

# transitions
for at in (S["reads"][0], S["listens"][0], S["thinks"][0], S["lens"][0], S["writes"][0]):
    put(fx, whoosh(0.45), at - 0.32, 0.32)
put(fx, impact(0.9), drop, 0.8)

# UI sounds on their cues
for at in Q["verbs"]:
    put(fx, snap(1760, 2640), at, 0.14)
put(fx, impact(0.35), Q["docLand"], 0.45)
put(fx, scan(Q["scan"][1] - Q["scan"][0]), Q["scan"][0], 0.35)
for at in Q["chips"]:
    put(fx, snap(), at, 0.22, pan=0.4)
for at in Q["flick"]:
    put(fx, whoosh(0.25), at, 0.18, pan=0.5)
for h in Q["heard"]:
    put(fx, tick(2200), h["at"], 0.18)
    put(fx, snap(1480, 2220), h["fact"], 0.2, pan=0.4)
for i, at in enumerate(G["edges"]):
    put(fx, tick(1800 + 220 * i), at, 0.16, pan=-0.3 + 0.12 * i)
for at in G["infer"]:
    put(fx, bell(hz("A5"), 0.6), at, 0.12)
put(fx, impact(0.5), Q["lensLand"], 0.4)
put(fx, bell(hz("C6"), 1.0), Q["lensLand"] + 0.05, 0.12)
for i, at in enumerate(Q["outputs"]):
    put(fx, pop(1200 + 240 * i), at, 0.2, pan=-0.4 + 0.27 * i)
put(fx, tick(900), Q["tap"], 0.5)
put(fx, impact(0.25), Q["tap"], 0.35)
for at, n in zip(Q["sent"], ("C6", "D6", "E6", "G6")):
    put(fx, pluck(hz(n), 0.6, 7000), at, 0.32, pan=0.2)
put(fx, riser(Q["riser"][1] - Q["riser"][0]), Q["riser"][0], 0.35)

# 26-30: the last hit and the chord rings out
fin = Q["final"]
put(fx, impact(1.1), fin, 0.95)
put(music, pad(["A2", "E3", "A3", "C4", "E4", "B4"], 30 - fin, cutoff=2200, gain=0.6), fin)
put(fx, bell(hz("A5"), 3.0), fin, 0.14, pan=-0.2)
put(fx, bell(hz("E6"), 3.0), fin + 0.08, 0.1, pan=0.2)
kick_at(fin + 1.5, 0.5)
kick_at(fin + 1.67, 0.35)


# ---------- mix ----------
music *= 1 - 0.62 * side  # sidechain: the music breathes with the kick


def hall(seconds=1.8):
    k = int(seconds * SR)
    ir = rng.standard_normal((2, k)) * np.exp(-np.arange(k) / SR * 6.9 / seconds)
    ir = filt("low", ir, 7000)
    ir[:, : int(0.01 * SR)] = 0
    return ir / np.sqrt(np.sum(ir**2, axis=1, keepdims=True))


ir = hall()
L = 1 << int(np.ceil(np.log2(N + ir.shape[1])))
wet = np.fft.irfft(np.fft.rfft(music * 0.5 + fx, L) * np.fft.rfft(ir, L), L)[:, :N]
out = drums * 0.9 + music * 0.75 + fx + 0.22 * wet
out = filt("high", out, 25)
out[:, -int(0.9 * SR):] *= np.linspace(1, 0, int(0.9 * SR)) ** 1.5
out = out / np.max(np.abs(out))
out = np.tanh(out * 1.7) / np.tanh(1.7) * 0.74  # about -14 LUFS, true peak under -1 dB
wavfile.write(sys.argv[-1] if len(sys.argv) > 1 else "score-punchy.wav", SR, (out.T * 32767).astype(np.int16))
print("score written")
