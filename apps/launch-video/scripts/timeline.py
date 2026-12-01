"""Build the film's timeline from its narration, so what is said is exactly what is on screen, word for word.

python scripts/timeline.py [--voice am_michael|af_heart] [--speed 0.97]

1. Speak every line with Kokoro (local, Apache-2.0) into out/vo-clean/<id>.wav, silence trimmed.
2. Find when each word starts with faster-whisper (word timestamps), so words appear on screen as they are said.
3. Lay the scenes out one after another around the real speech, and write src/matte/cues.json.
Then: python scripts/score_matte.py public/score-matte.wav, and render.
"""
import importlib.util
import json
import os

import numpy as np
import soundfile as sf
from scipy.signal import resample_poly

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
CUES = os.path.join(ROOT, "src", "matte", "cues.json")
SR = 48000

import argparse

ap = argparse.ArgumentParser()
ap.add_argument("--voice", default="am_michael", help="a Kokoro voice: am_michael (male), af_heart (female), ...")
ap.add_argument("--speed", type=float, default=0.97)
ARGS = ap.parse_args()
VOICE = {"engine": "kokoro", "name": ARGS.voice, "speed": ARGS.speed}
OUT = os.path.join(ROOT, "out", "vo-" + ARGS.voice)

# id: (what is on screen, what is said when it differs)
LINES = {
    "q1": ("What gets missed when a screen sits between you and your patient?", None),
    "q2": ("What if your glasses could listen, read and think?", "What if your glasses could listen, read, and think?"),
    "listens": ("It listens.", None),
    "reads": ("It reads.", None),
    "thinks": ("It thinks, like a doctor.", None),
    "reason": ("Warfarin + clarithromycin + bleeding", "Warfarin, plus clarithromycin, plus bleeding."),
    "answer": ("Stop warfarin. Give vitamin K.", None),
    "lens": ("One line on your lens. When it matters.", None),
    "writes": ("And writes the rest.", None),
    "az1": ("We’re with you.", "We're with you."),
    "az2": ("Every patient, valued. From A to Z.", None),
    "plus": ("+1 Doctor.", "Plus one doctor."),
    "plus2": ("A second mind in every visit.", None),
    "welcome": ("Welcome to Even Consult.", None),
    "tagline": ("Look at the patient.", None),
}


def trim(x, thr=0.015):
    e = np.convolve(np.abs(x), np.ones(480) / 480, "same")
    idx = np.where(e > thr * e.max())[0]
    return x[max(0, idx[0] - 480): idx[-1] + 1440] if len(idx) else x


def speak():
    from kokoro_onnx import Kokoro

    d = os.environ.get("KOKORO_DIR", os.path.expanduser("~/.cache/consult/kokoro"))
    k = Kokoro(os.path.join(d, "kokoro-v1.0.onnx"), os.path.join(d, "voices-v1.0.bin"))
    os.makedirs(OUT, exist_ok=True)
    for i, (screen, said) in LINES.items():
        s, sr = k.create(said or screen, voice=VOICE["name"], speed=VOICE["speed"], lang="en-us")
        s = np.asarray(s, dtype=np.float64)
        s = resample_poly(s, 2, 1) if sr == 24000 else s
        sf.write(os.path.join(OUT, i + ".wav"), trim(s), SR)


def align():
    """Word start times (seconds into each trimmed line), from Whisper."""
    spec = importlib.util.find_spec("torch")
    if spec and spec.submodule_search_locations and os.name == "nt":
        lib = os.path.join(list(spec.submodule_search_locations)[0], "lib")
        os.add_dll_directory(lib)
        os.environ["PATH"] = lib + os.pathsep + os.environ["PATH"]
    from faster_whisper import WhisperModel

    m = WhisperModel("mobiuslabsgmbh/faster-whisper-large-v3-turbo", device="cuda", compute_type="float16")
    out = {}
    for i in LINES:
        x, _ = sf.read(os.path.join(OUT, i + ".wav"))
        a = resample_poly(x, 1, 3).astype(np.float32)
        segs, _ = m.transcribe(a, language="en", word_timestamps=True, vad_filter=False, condition_on_previous_text=False)
        words = [w for s in segs for w in (s.words or [])]
        out[i] = {"dur": round(len(x) / SR, 3), "heard": " ".join(w.word.strip() for w in words), "starts": [round(w.start, 3) for w in words]}
    return out


def word_times(i, info, at):
    """When each on-screen word appears: Whisper's word starts when the counts match, else spread by letters."""
    screen = LINES[i][0].split(" ")
    st = info["starts"]
    if len(st) == len(screen):
        return [round(at + s, 3) for s in st]
    total = sum(len(w) + 1 for w in screen)
    acc, times = 0, []
    for w in screen:
        times.append(round(at + info["dur"] * acc / total, 3))
        acc += len(w) + 1
    return times


def main():
    speak()
    A = align()
    lines, vo = {}, []
    t = 0.0

    def say(i, at):
        info = A[i]
        lines[i] = {"text": LINES[i][0], "at": round(at, 3), "dur": info["dur"], "words": word_times(i, info, at)}
        vo.append({"id": i, "text": LINES[i][1] or LINES[i][0], "at": round(at, 3)})
        return at + info["dur"]

    # the questions
    q1_end = say("q1", 0.95)
    q2_at = q1_end + 0.55
    q2_end = say("q2", q2_at)
    questions = [{"id": "q1", "text": LINES["q1"][0], "at": 0.95, "out": round(q2_at - 0.2, 3)}, {"id": "q2", "text": LINES["q2"][0], "at": round(q2_at, 3), "out": round(q2_end + 0.6, 3)}]

    # it listens: the head, then three words heard in the room
    L_at = q2_end + 0.5
    h = say("listens", L_at + 0.2)
    words = [{"w": w, "at": round(h + 0.15 + 0.35 * k, 3)} for k, w in enumerate(["nosebleeds", "gums bleed", "clarithromycin"])]
    L_out = words[-1]["at"] + 0.85
    listens = {"at": round(L_at, 3), "head": lines["listens"]["at"], "words": words, "out": round(L_out, 3)}

    # it reads: the scan, the rows, the value
    R_at = L_out - 0.15
    h = say("reads", R_at + 0.2)
    sweep = [round(h + 0.0, 3), round(h + 0.7, 3)]
    rows = [round(sweep[0] + 0.3 + 0.13 * k, 3) for k in range(3)]
    value = round(sweep[1] + 0.05, 3)
    reads = {"at": round(R_at, 3), "head": lines["reads"]["at"], "doc": round(R_at, 3), "sweep": sweep, "rows": rows, "value": value, "out": round(value + 0.85, 3)}

    # it thinks: the head, the reasoning said word by word, the answer, then it all becomes a point of light
    C_at = reads["out"] - 0.15
    h = say("thinks", C_at + 0.15)
    r_end = say("reason", h + 0.2)
    a_at = r_end + 0.3
    a_end = say("answer", a_at)
    items = lines["reason"]["words"][0::2]  # Warfarin, clarithromycin, bleeding (the "+" signs come with them)
    converge = a_end + 0.45
    connects = {"at": round(C_at, 3), "head": lines["thinks"]["at"], "items": lines["reason"]["words"], "lines": items, "conclude": round(a_at, 3), "converge": round(converge, 3), "out": round(converge + 0.4, 3)}

    # the lens
    Ln_at = converge + 0.2
    land = Ln_at + 0.65
    l_end = say("lens", land + 0.25)
    lens = {"at": round(Ln_at, 3), "land": round(land, 3), "head": lines["lens"]["at"], "out": round(l_end + 0.45, 3)}

    # it writes the rest: four parts of the visit, each to its app
    W_at = lens["out"] - 0.15
    h = say("writes", W_at + 0.2)
    cards = [round(h + 0.05 + 0.4 * k, 3) for k in range(4)]
    sent = [round(c + 0.6, 3) for c in cards]
    writes = {"at": round(W_at, 3), "head": lines["writes"]["at"], "cards": cards, "sent": sent, "out": round(sent[-1] + 0.3, 3)}

    # A to Z, with a quiet note on safety and privacy
    Z_at = writes["out"] - 0.1
    e1 = say("az1", Z_at + 0.3)
    e2 = say("az2", e1 + 0.3)
    az = {"at": round(Z_at, 3), "line1": lines["az1"]["at"], "line2": lines["az2"]["at"], "note": round(e2 + 0.05, 3), "out": round(e2 + 1.4, 3)}

    # +1 Doctor
    P_at = az["out"] - 0.05
    hit = P_at + 0.35
    e = say("plus", hit)
    e2 = say("plus2", e + 0.25)
    plus = {"at": round(P_at, 3), "hit": round(hit, 3), "sub": lines["plus2"]["at"], "out": round(e2 + 0.6, 3)}

    # welcome
    Wl_at = plus["out"] - 0.25
    e = say("welcome", Wl_at + 0.5)
    ww = lines["welcome"]["words"]
    e2 = say("tagline", e + 0.35)
    welcome = {"at": round(Wl_at, 3), "line1": ww[0], "lockup": ww[2] if len(ww) > 2 else round(Wl_at + 1.0, 3), "sub": lines["tagline"]["at"], "fine": round(e2 + 0.3, 3), "fade": [round(e2 + 1.5, 3), round(e2 + 2.1, 3)]}

    old = json.load(open(CUES, encoding="utf-8")) if os.path.exists(CUES) else {}
    q = {
        "fps": 30,
        "seconds": round(welcome["fade"][1], 2),
        "voice": {**VOICE, "under_music_db": -2.5},
        "lines": lines,
        "questions": questions,
        "listens": listens,
        "reads": reads,
        "connects": connects,
        "lens": lens,
        "writes": writes,
        "az": az,
        "plus": plus,
        "welcome": welcome,
        "demo": {**old.get("demo", {"file": None, "seconds": 120}), "bridge": round(e2 + 0.5, 3)},
        "vo": vo,
    }
    json.dump(q, open(CUES, "w", encoding="utf-8"), indent=2, ensure_ascii=False)
    json.dump(q, open(CUES.replace("cues.json", f"cues-{ARGS.voice}.json"), "w", encoding="utf-8"), indent=2, ensure_ascii=False)
    for i, info in A.items():
        print(f"{i:8s} {lines[i]['at']:6.2f}s +{info['dur']:.2f}  heard: {info['heard']}")
    print("length", q["seconds"], "s")


if __name__ == "__main__":
    main()
