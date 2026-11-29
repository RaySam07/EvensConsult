"""Phantom-sentence bench for worker.py: does it stay silent on noise, and still hear every real line?

Audio is built or captured in memory and fed to the worker exactly as the server does (16 kHz PCM on
stdin, 100 ms chunks). Nothing is written to disk except the JSON result (text and numbers, no audio).

  python apps/stt/bench.py noise                 synthetic noise: clicks, hum, breath, speech-shaped noise, steps
  python apps/stt/bench.py mic 180               this computer's microphone, idle (what the Even simulator streams)
  python apps/stt/bench.py speech [quiet|noisy|room]   the live test bank's spoken lines (.local/voice)
  python apps/stt/bench.py ab 300 old_worker.py  the same idle mic audio to an older worker and this one, side by side

Options: --worker <path> (default: worker.py beside this file), --out <file.json>, --realtime (needed for partials).
The microphone is the default capture device, or BENCH_MIC="<DirectShow name>" (ffmpeg -list_devices true -f dshow -i dummy).
"""
import argparse
import glob
import json
import os
import re
import subprocess
import sys
import tempfile
import threading
import time

import numpy as np

RATE = 16000
HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(os.path.dirname(HERE))
# a visit's prompt, as the server writes it: the day's names are what Whisper likes to invent from noise
PROMPT = ("Patient: Ravi Menon. Today's list: Ravi Menon, Joseph Okafor, Layla Haddad, Ingrid Lindqvist, Emil Novak, "
          "Aisha Rahman. This patient takes Warfarin, Amlodipine. Allergic to penicillin.")
rng = np.random.default_rng(7)


def n(s):
    return int(round(s * RATE))


def white(rms, s):
    return rng.standard_normal(n(s)) * rms


def shaped(rms, s, centre=None):
    """Pink noise, or with `centre` a speech-band noise (around 900 Hz) with a 3-6 Hz syllable rhythm. Not speech."""
    k = n(s)
    f = np.fft.rfftfreq(k, 1 / RATE)
    spec = rng.standard_normal(len(f)) + 1j * rng.standard_normal(len(f))
    spec *= np.exp(-(((np.log(np.maximum(f, 1)) - np.log(centre)) / 0.9) ** 2)) if centre else 1 / np.sqrt(np.maximum(f, 20))
    x = np.fft.irfft(spec, k)
    if centre:
        t = np.arange(k) / RATE
        x *= np.clip(np.sin(2 * np.pi * rng.uniform(3, 6) * t + rng.uniform(0, 6)) + 0.3, 0, None)
    return x / (np.sqrt(np.mean(x**2)) + 1e-9) * rms


def bursts(s, make, gap):
    x = white(30, s)
    i = n(0.3)
    while i < len(x):
        b = make()
        j = min(len(x), i + len(b))
        x[i:j] += b[: j - i]
        i = j + n(rng.uniform(*gap))
    return x


def click():
    k = n(rng.uniform(0.04, 0.16))
    return rng.standard_normal(k) * rng.uniform(2000, 6000) * np.exp(-np.arange(k) / (k / 4))


def breath():
    k = n(rng.uniform(0.4, 0.9))
    x = np.convolve(rng.standard_normal(k), np.ones(12) / 12, "same")
    return x / np.sqrt(np.mean(x**2)) * rng.uniform(500, 1200) * np.hanning(k)


def hum(rms, s):
    t = np.arange(n(s)) / RATE
    x = sum(np.sin(2 * np.pi * h * t + rng.uniform(0, 6)) / k for k, h in enumerate([50, 100, 150, 200, 250], 1))
    x = x * (1 + 0.6 * np.sin(2 * np.pi * 0.2 * t))
    return x / np.sqrt(np.mean(x**2)) * rms + white(30, s)


def noise_suite():
    return [
        ("zeros", np.zeros(n(30))), ("white-50", white(50, 20)), ("white-step-400", white(400, 20)),
        ("pink-900", shaped(900, 20)), ("zeros-2", np.zeros(n(5))), ("clicks", bursts(40, click, (0.5, 2.5))),
        ("hum-500", hum(500, 25)), ("breath", bursts(40, breath, (1.5, 4))),
        ("speech-shaped", bursts(60, lambda: shaped(rng.uniform(800, 2500), rng.uniform(1.2, 3.0), 900), (1.0, 3.0))),
        ("white-step-1500", white(1500, 20)), ("zeros-3", np.zeros(n(10))),
    ]


def mic(seconds):
    dev = os.environ.get("BENCH_MIC")
    if not dev:
        listing = subprocess.run(["ffmpeg", "-hide_banner", "-list_devices", "true", "-f", "dshow", "-i", "dummy"],
                                 capture_output=True, text=True, encoding="utf-8", errors="replace").stderr
        names = re.findall(r'"([^"]+)" \(audio\)', listing)
        if not names:
            raise SystemExit("no microphone found; set BENCH_MIC")
        dev = names[0]
    p = subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-f", "dshow", "-i", f"audio={dev}", "-t", str(seconds),
                        "-ac", "1", "-ar", str(RATE), "-f", "s16le", "-"], capture_output=True, timeout=seconds + 30)
    return np.frombuffer(p.stdout, dtype=np.int16).astype(np.float64)


def speech_corpus(variant):
    import soundfile as sf

    files = sorted(glob.glob(os.path.join(REPO, ".local/voice/*/*.wav")))
    if not files:
        raise SystemExit("no voice clips: run apps/server/scripts/live-scenarios.ts once to speak them")
    parts, lines, t = [np.zeros(n(1))], [], 1.0
    for f in files:
        a, sr = sf.read(f, dtype="int16")
        assert sr == RATE
        lines.append({"text": open(f + ".txt", encoding="utf-8").read().strip(), "start": t, "end": t + len(a) / RATE})
        parts += [a.astype(np.float64), np.zeros(n(1.4))]
        t += len(a) / RATE + 1.4
    x = np.concatenate(parts)
    if variant == "quiet":
        x *= 0.12
    elif variant == "noisy":
        bed = np.concatenate([white(60, 7), shaped(150, 7)])
        x += np.tile(bed, len(x) // len(bed) + 1)[: len(x)]
    elif variant == "room":  # far from the mic: a 0.5 s room echo, 1/10 the level, over this computer's idle microphone
        k = n(0.5)
        rir = rng.standard_normal(k) * np.exp(-np.arange(k) / (k / 6.9))
        rir[0] = 8.0
        rir /= np.sqrt(np.sum(rir**2))
        L = 1 << int(np.ceil(np.log2(len(x) + k)))
        x = np.fft.irfft(np.fft.rfft(x, L) * np.fft.rfft(rir, L), L)[: len(x)] * 0.1
        bed = mic(30)
        x += np.tile(bed, len(x) // len(bed) + 1)[: len(x)]
    return x, lines


def run(worker, pcm, realtime, prompt_file):
    env = dict(os.environ, PYTHONIOENCODING="utf-8", STT_PROMPT_FILE=prompt_file, STT_DEBUG="1")
    p = subprocess.Popen([sys.executable, "-u", worker], stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, env=env)
    out, ready = [], threading.Event()

    def read():
        for line in p.stdout:
            try:
                m = json.loads(line)
            except ValueError:
                continue
            if m["type"] == "ready":
                ready.set()
            elif ready.is_set():
                out.append(m)

    th = threading.Thread(target=read, daemon=True)
    th.start()
    if not ready.wait(600):
        raise SystemExit("worker never became ready")
    b = np.clip(pcm, -32768, 32767).astype(np.int16).tobytes()
    t0 = time.monotonic()
    for i in range(0, len(b), 3200):
        p.stdin.write(b[i: i + 3200])
        if realtime and (d := t0 + (i + 3200) / 2 / RATE - time.monotonic()) > 0:
            time.sleep(d)
    p.stdin.close()
    p.wait(1200)
    th.join(5)
    return out


def words(s):
    return re.sub(r"[^a-z0-9' ]", " ", s.lower().replace("-", " ")).split()


def errors(ref, hyp):
    r, h = words(ref), words(hyp)
    d = list(range(len(h) + 1))
    for i in range(1, len(r) + 1):
        prev, d[0] = d[0], i
        for j in range(1, len(h) + 1):
            prev, d[j] = d[j], min(d[j] + 1, d[j - 1] + 1, prev + (r[i - 1] != h[j - 1]))
    return d[len(h)], len(r)


def summary(out):
    return {
        "finals": [m["text"] for m in out if m["type"] == "final"],
        "partials": [m["text"] for m in out if m["type"] == "partial"],
        "gate_opened": sum(1 for m in out if m["type"] == "speech"),
        "dropped": [{k: m.get(k) for k in ("final", "why", "text", "speech_ms", "voiced")} for m in out if m["type"] == "cand" and not m["kept"] and m["text"]],
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("corpus", choices=["noise", "mic", "speech", "ab"])
    ap.add_argument("arg", nargs="*")
    ap.add_argument("--worker", default=os.path.join(HERE, "worker.py"))
    ap.add_argument("--out", default="")
    ap.add_argument("--realtime", action="store_true")
    a = ap.parse_args()
    with tempfile.TemporaryDirectory() as tmp:
        prompt_file = os.path.join(tmp, "prompt.txt")
        with open(prompt_file, "w", encoding="utf-8") as f:
            f.write(PROMPT)
        if a.corpus == "ab":
            pcm, res = mic(float(a.arg[0])), {}
            jobs = {"old": a.arg[1], "new": a.worker}
            ths = [threading.Thread(target=lambda k=k, w=w: res.__setitem__(k, summary(run(w, pcm, True, prompt_file)))) for k, w in jobs.items()]
            for t in ths:
                t.start()
            for t in ths:
                t.join()
        elif a.corpus == "speech":
            pcm, lines = speech_corpus(a.arg[0] if a.arg else "clean")
            out = run(a.worker, pcm, a.realtime, prompt_file)
            finals = [m for m in out if m["type"] == "final"]
            near = lambda f, ln: f["t0"] < ln["end"] and f["t1"] > ln["start"] - 0.4  # noqa: E731
            e = t = 0
            for ln in lines:
                ln["heard"] = " ".join(f["text"] for f in finals if near(f, ln))
                de, dn = errors(ln["text"], ln["heard"])
                e, t = e + de, t + dn
            res = {"lines": len(lines), "lost": [ln["text"] for ln in lines if not ln["heard"]], "word_error_rate": round(e / t, 4),
                   "sentences": len(finals), "outside_any_line": [f["text"] for f in finals if not any(near(f, ln) for ln in lines)],
                   "median_ms": float(np.median([f["ms"] for f in finals])) if finals else None, **{k: v for k, v in summary(out).items() if k == "dropped"}}
        else:
            parts = noise_suite() if a.corpus == "noise" else [("mic", mic(float(a.arg[0]) if a.arg else 60))]
            out = run(a.worker, np.concatenate([x for _, x in parts]), a.realtime, prompt_file)
            res, t = summary(out), 0.0
            res["by_region"] = {}
            for name, x in parts:
                res["by_region"][name] = [m["text"] for m in out if m["type"] == "final" and t <= m["t0"] < t + len(x) / RATE]
                t += len(x) / RATE
    print(json.dumps(res, ensure_ascii=False, indent=1))
    if a.out:
        with open(a.out, "w", encoding="utf-8") as f:
            json.dump(res, f, ensure_ascii=False, indent=1)


if __name__ == "__main__":
    main()
