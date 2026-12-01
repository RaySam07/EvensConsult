"""V2's timeline, built from its narration: the narrator says each headline, never the drug names.

python scripts/timeline_v2.py [--voice am_michael] [--speed 1.0]

Speaks the lines with Kokoro (local), times each word with faster-whisper, lays the scenes out around the
real speech, and writes src/v2/cues.json. The reasoning ("Warfarin + clarithromycin + bleeding") and the
answer card are not spoken: the music carries them.
"""
import argparse
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.argv = [sys.argv[0]] + [a for a in sys.argv[1:]]
ap = argparse.ArgumentParser()
ap.add_argument("--voice", default="am_michael")
ap.add_argument("--speed", type=float, default=1.0)
ARGS = ap.parse_args()

# reuse the speaking and aligning from the first timeline, with V2's own lines
import importlib.util  # noqa: E402

spec = importlib.util.spec_from_file_location("t1", os.path.join(HERE, "timeline.py"))
sys_argv = sys.argv
sys.argv = [sys.argv[0], "--voice", ARGS.voice, "--speed", str(ARGS.speed)]
t1 = importlib.util.module_from_spec(spec)
spec.loader.exec_module(t1)
sys.argv = sys_argv

ROOT = os.path.dirname(HERE)
CUES = os.path.join(ROOT, "src", "v2", "cues.json")
t1.OUT = os.path.join(ROOT, "out", "vo-v2-" + ARGS.voice)
t1.LINES = {
    "q1": ("What gets missed when a screen sits between you and your patient?", None),
    "q2": ("What if your glasses could listen, read and think?", "What if your glasses could listen, read, and think?"),
    "listens": ("It listens.", None),
    "reads": ("It reads.", None),
    "thinks": ("It thinks, like a doctor.", None),
    "lens": ("One line on your lens. When it matters.", None),
    "writes": ("And writes the rest.", None),
    "az1": ("We’re with you.", "We're with you."),
    "az2": ("Every patient, valued. From A to Z.", "Every patient, valued. From eh to zee."),  # said as the letters "ay ... zee"
    "plus": ("+1 Doctor.", "Plus one doctor."),
    "plus2": ("A second mind in every visit.", None),
    "welcome": ("Welcome to Even Consult.", None),
    "tagline": ("Look at the patient.", None),
}
REASON = ["Warfarin", "+", "clarithromycin", "+", "bleeding"]


def main():
    t1.speak()
    A = t1.align()
    lines, vo = {}, []

    def say(i, at):
        info = A[i]
        lines[i] = {"text": t1.LINES[i][0], "at": round(at, 3), "dur": info["dur"], "words": t1.word_times(i, info, at)}
        vo.append({"id": i, "text": t1.LINES[i][1] or t1.LINES[i][0], "at": round(at, 3)})
        return at + info["dur"]

    r = lambda x: round(x, 3)  # noqa: E731
    q1_end = say("q1", 0.9)
    q2_at = q1_end + 0.6
    q2_end = say("q2", q2_at)
    questions = [{"id": "q1", "at": 0.9, "out": r(q2_at - 0.2)}, {"id": "q2", "at": r(q2_at), "out": r(q2_end + 0.35)}]

    # the warp: the stars stretch into light, and we arrive inside the product
    warp = [r(q2_end + 0.15), r(q2_end + 1.05)]

    # each head arrives big, then the camera flies through it into the scene
    L_at = warp[1] - 0.1
    h = say("listens", L_at + 0.15)
    words = [{"w": w, "at": r(h + 0.8 + 0.38 * k)} for k, w in enumerate(["nosebleeds", "gums bleed", "clarithromycin"])]
    listens = {"at": r(L_at), "through": r(h + 0.05), "words": words, "out": r(words[-1]["at"] + 0.95)}

    R_at = listens["out"] - 0.15
    h = say("reads", R_at + 0.15)
    sweep = [r(h + 0.85), r(h + 1.55)]
    reads = {"at": r(R_at), "through": r(h + 0.05), "doc": r(h + 0.7), "sweep": sweep, "rows": [r(sweep[0] + 0.3 + 0.13 * k) for k in range(3)], "value": r(sweep[1] + 0.05), "out": r(sweep[1] + 0.95)}

    # it thinks: the head is said; the reasoning and the answer are shown, not said
    C_at = reads["out"] - 0.15
    h = say("thinks", C_at + 0.15)
    items = [r(h + 0.8 + 0.32 * k) for k in range(len(REASON))]
    card = r(items[-1] + 0.5)
    morph = [r(card + 1.75), r(card + 2.45)]  # the card becomes the lens
    connects = {"at": r(C_at), "through": r(h + 0.05), "reason": REASON, "items": items, "card": card, "morph": morph, "out": morph[1]}

    land = morph[1] + 0.15
    l_end = say("lens", land + 0.35)
    lens = {"at": morph[0], "land": r(land), "out": r(l_end + 0.45)}

    W_at = lens["out"] - 0.15
    h = say("writes", W_at + 0.15)
    cards = [r(h + 0.1 + 0.42 * k) for k in range(4)]
    writes = {"at": r(W_at), "cards": cards, "sent": [r(c + 0.6) for c in cards], "out": r(cards[-1] + 0.95)}

    Z_at = writes["out"] - 0.1
    e1 = say("az1", Z_at + 0.3)
    e2 = say("az2", e1 + 0.3)
    az = {"at": r(Z_at), "note": r(e2 + 0.05), "out": r(e2 + 1.45)}

    P_at = az["out"] - 0.05
    hit = P_at + 0.4  # an iris of light opens onto it
    e = say("plus", hit)
    e2 = say("plus2", e + 0.25)
    plus = {"at": r(P_at), "hit": r(hit), "out": r(e2 + 0.6)}

    Wl_at = plus["out"] - 0.25
    e = say("welcome", Wl_at + 0.5)
    ww = lines["welcome"]["words"]
    e2 = say("tagline", e + 0.35)
    welcome = {"at": r(Wl_at), "line1": ww[0], "lockup": ww[2] if len(ww) > 2 else r(Wl_at + 1.0), "fine": r(e2 + 0.3), "fade": [r(e2 + 1.5), r(e2 + 2.1)]}

    q = {
        "fps": 30,
        "seconds": round(welcome["fade"][1], 2),
        "voice": {"engine": "kokoro", "name": ARGS.voice, "speed": ARGS.speed, "under_music_db": -2.0, "dir": os.path.relpath(t1.OUT, ROOT).replace("\\", "/")},
        "lines": lines,
        "questions": questions,
        "warp": warp,
        "listens": listens,
        "reads": reads,
        "connects": connects,
        "lens": lens,
        "writes": writes,
        "az": az,
        "plus": plus,
        "welcome": welcome,
        "demo": {"file": None, "seconds": 120, "bridge": r(e2 + 0.5)},
        "vo": vo,
    }
    os.makedirs(os.path.dirname(CUES), exist_ok=True)
    json.dump(q, open(CUES, "w", encoding="utf-8"), indent=2, ensure_ascii=False)
    for i, info in A.items():
        print(f"{i:8s} {lines[i]['at']:6.2f}s +{info['dur']:.2f}  heard: {info['heard']}")
    print("length", q["seconds"], "s")


main()
