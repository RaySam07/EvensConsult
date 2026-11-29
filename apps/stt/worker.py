"""Local speech-to-text for Consult: faster-whisper on the GPU, fed raw audio on stdin.

stdin : raw PCM, signed 16-bit little-endian, 16 kHz, mono (exactly what G2 and the browser send)
stdout: one JSON object per line
        {"type":"ready","model":...}
        {"type":"speech"}                       speech started
        {"type":"partial","text":...}           running guess while someone is still talking
        {"type":"final","text":...,"ms":...}    finished sentence, with transcription time

No audio is written to disk. Everything stays on this machine.
"""
import json
import os
import queue
import re
import sys
import threading
import time

import importlib.util

import numpy as np


def _cuda_dlls():
    """On Windows, CTranslate2 needs cuBLAS/cuDNN. PyTorch ships them; borrow its folder."""
    if os.name != "nt":
        return
    spec = importlib.util.find_spec("torch")
    if spec and spec.submodule_search_locations:
        lib = os.path.join(list(spec.submodule_search_locations)[0], "lib")
        if os.path.isdir(lib):
            os.add_dll_directory(lib)
            os.environ["PATH"] = lib + os.pathsep + os.environ.get("PATH", "")


_cuda_dlls()
from faster_whisper import WhisperModel  # noqa: E402

RATE = 16000
FRAME = 320  # 20 ms
MODEL = os.environ.get("STT_MODEL", "mobiuslabsgmbh/faster-whisper-large-v3-turbo")
DEVICE = os.environ.get("STT_DEVICE", "cuda")
LANG = os.environ.get("STT_LANG", "en") or None

# Biases Whisper toward the spellings a clinic needs. Kept short: Whisper reads ~224 prompt tokens.
PROMPT = (
    "A doctor and a patient in a clinic consultation. "
    "Medicines: warfarin, apixaban, rivaroxaban, ibuprofen, naproxen, diclofenac, aspirin, clopidogrel, "
    "paracetamol, amlodipine, atorvastatin, simvastatin, metformin, sertraline, fluoxetine, citalopram, "
    "tramadol, codeine, sumatriptan, sildenafil, lisinopril, ramipril, losartan, spironolactone, "
    "amoxicillin, clarithromycin, methotrexate, lithium, digoxin, amiodarone, Panadol, Brufen. "
    "Symptoms: chest tightness, shortness of breath, palpitations, dizziness, nausea."
)
PROMPT_FILE = os.environ.get("STT_PROMPT_FILE", "")
_extra = {"mtime": 0.0, "text": ""}


def prompt():
    """The base prompt plus what the server knows about this visit (patient's medicines, doctor's words)."""
    if PROMPT_FILE:
        try:
            m = os.path.getmtime(PROMPT_FILE)
            if m != _extra["mtime"]:
                with open(PROMPT_FILE, encoding="utf-8") as f:
                    _extra["text"] = f.read().strip()[:400]
                _extra["mtime"] = m
        except OSError:
            pass
    return (_extra["text"] + " " + PROMPT).strip() if _extra["text"] else PROMPT


HALLUCINATIONS = {"thank you.", "thanks for watching!", "thank you for watching.", "you", ".", "bye.", "okay."}
DEBUG = os.environ.get("STT_DEBUG") == "1"  # report every candidate sentence, kept or dropped, with its numbers


def emit(obj):
    sys.stdout.write(json.dumps(obj, ensure_ascii=False) + "\n")
    sys.stdout.flush()


def log(msg):
    emit({"type": "log", "message": msg})


try:
    model = WhisperModel(MODEL, device=DEVICE, compute_type="float16" if DEVICE == "cuda" else "int8")
except Exception as e:  # no GPU: fall back so the demo still runs
    log(f"GPU load failed ({e}); using CPU int8")
    DEVICE = "cpu"
    model = WhisperModel(MODEL, device="cpu", compute_type="int8")


from faster_whisper.vad import get_vad_model  # noqa: E402

silero = get_vad_model()  # Silero VAD, bundled with faster-whisper; CPU, ~10 ms for a 3 s sentence

# Whisper writes a sentence for almost any sound, and the clinic prompt makes it a plausible one
# ("Aisha Rahman." from a fan, the last name on today's list). A phantom on the lens is a false fact,
# so a sentence must pass every check below. Measured on noise (clicks, hum, breath, speech-shaped
# noise, steps) and on the 137 spoken lines of the live test bank: see the commit message.
MIN_SPEECH_MS = 160  # Silero must hear this much human voice; noise measured 0 ms, the shortest real word 256 ms (a quiet "Good.")
MIN_LOGPROB = -1.0  # Whisper's own threshold for words it is not sure of; real lines measured -0.67 at worst (far from the mic), phantoms -0.52 to -2.4
# A real person on a laptop or glasses mic: when Silero hears plenty of voice, a less certain stretch of the sentence
# is still them talking. Dropping it cut sentences in half ("Around my spine."). Noise never reaches this much voice.
CLEAR_VOICE_MS = 500
MIN_LOGPROB_VOICED = -1.5
# Not used, because measured useless: no_speech_prob (with an initial prompt it reads 0.00 on noise and
# speech alike), and a minimum of loud frames (noise 4-750, a quiet real "Good." only 6).
PHANTOMS = re.compile(
    r"thanks? (you )?(so much |very much )?for watching|\bsubscribe\b|\b(subtitles?|captions?|transcri\w+) (by|from)\b"
    r"|amara\.org|to be continued|see you (in the )?next (one|video|time)",
    re.I,
)


def speech_ms(audio: np.ndarray) -> int:
    """How much of this audio Silero hears as a human voice (32 ms windows above 0.5)."""
    pad = (-len(audio)) % 512
    probs = np.asarray(silero(np.pad(audio, (0, pad)))).reshape(-1)
    return int((probs > 0.5).sum()) * 32


def whisper(audio: np.ndarray, final: bool):
    segments, _ = model.transcribe(
        audio,
        language=LANG,
        beam_size=3 if final else 1,
        initial_prompt=prompt(),
        condition_on_previous_text=False,
        without_timestamps=True,
        vad_filter=False,
    )
    return list(segments)


def transcribe(audio: np.ndarray, final: bool, voiced: int, at: float = 0.0):
    """The words in this audio and the time taken, or "" when it is not someone speaking."""
    t0 = time.perf_counter()
    why, segs, text = "", [], ""
    sp = speech_ms(audio)
    if sp < MIN_SPEECH_MS:
        why = "no voice"
    if not why or DEBUG:  # no voice: skip Whisper, so noise costs the GPU nothing (debug still asks, to report it)
        segs = whisper(audio, final)
    floor = MIN_LOGPROB_VOICED if sp >= CLEAR_VOICE_MS else MIN_LOGPROB
    parts = [s.text.strip() for s in segs if s.avg_logprob >= floor and not (s.no_speech_prob > 0.6 and s.avg_logprob < -0.8)]
    raw = " ".join(s.text.strip() for s in segs).strip()
    text = " ".join(p for p in parts if p).strip()
    if not why:
        if not text:
            why = "unsure" if raw else "empty"
        elif not re.search(r"[a-z0-9]", text, re.I):  # ". . ." (a reading such as "38.4." is words)
            why = "no words"
        elif (text.lower() in HALLUCINATIONS and len(audio) < RATE * 1.5) or PHANTOMS.search(text):
            why = "phantom"
        elif looped(text):
            why = "loop"
    if why:
        text = ""
    ms = int((time.perf_counter() - t0) * 1000)
    if DEBUG:
        emit({
            "type": "cand", "final": final, "text": raw, "kept": bool(text), "why": why, "t0": at,
            "seconds": round(len(audio) / RATE, 2), "voiced": voiced, "speech_ms": sp, "ms": ms,
            "segs": [{"text": s.text.strip(), "nsp": round(s.no_speech_prob, 3), "lp": round(s.avg_logprob, 3),
                      "cr": round(s.compression_ratio, 2)} for s in segs],
        })
    return text, ms


def looped(text: str) -> bool:
    """Whisper's loop on noise: one word or one short phrase over and over ("Mamma, mamma, mamma, mamma.")."""
    words = [w.strip(".,!?;:'\"").lower() for w in text.split()]
    words = [w for w in words if w]
    if len(words) < 4:
        return False
    top = max(words.count(w) for w in set(words))
    if top / len(words) >= 0.6 or len(set(words)) / len(words) < 0.3:
        return True
    # a phrase on repeat, back to back: "the sound of the sound of the sound of the sound" (four or more times,
    # half the sentence). Speech repeats with changes ("when I eat dairy, when I eat cheese"), so that stays.
    for n in (2, 3, 4):
        for i in range(len(words) - n * 4 + 1):
            g = words[i:i + n]
            run = 1
            while words[i + run * n:i + (run + 1) * n] == g:
                run += 1
            if run >= 4 and run * n >= len(words) * 0.5:
                return True
    return False


# Warm up both decoding paths on a voice-like signal, so the GPU kernels are loaded
# before the first real sentence (a silent warm-up skips the decoder and costs ~4 s later).
_t = np.arange(RATE * 2) / RATE
_warm = (0.2 * np.sin(2 * np.pi * 180 * _t) * (1 + np.sin(2 * np.pi * 3 * _t)) + 0.02 * np.random.randn(len(_t))).astype(np.float32)
whisper(_warm, True)  # straight to Whisper: the checks would (rightly) find no voice in a synthetic tone
whisper(_warm, False)
speech_ms(_warm)
emit({"type": "ready", "model": MODEL, "device": DEVICE})

chunks: "queue.Queue[bytes]" = queue.Queue()


def reader():
    src = sys.stdin.buffer
    while True:
        data = src.read1(6400) if hasattr(src, "read1") else src.read(6400)
        if not data:
            chunks.put(b"")
            return
        chunks.put(data)


threading.Thread(target=reader, daemon=True).start()

pending = b""
floor = 200.0  # adaptive noise floor (int16 RMS)
in_speech = False
voiced = 0
silent = 0
pre_roll: list = []
speech: list = []
last_partial = 0.0
last_audio = time.monotonic()

START_FRAMES = 4  # 80 ms of voice to start
END_FRAMES = max(15, int(os.environ.get("STT_END_MS", "700")) // 20)  # quiet that ends a sentence; 700 ms by default
MAX_FRAMES = 15 * 50  # 15 s cap


frame_no = 0  # 20 ms frames heard so far: the stream's own clock
seg_start = 0
loud_frames = 0  # frames above the energy gate in this sentence


def finish():
    global in_speech, speech, voiced, silent, loud_frames
    audio = np.concatenate(speech).astype(np.float32) / 32768.0 if speech else None
    # where the voice began and stopped, in stream seconds (the trailing quiet is not voice)
    t0, t1 = round(seg_start * 0.02, 2), round((frame_no - silent) * 0.02, 2)
    n_loud = loud_frames
    in_speech, speech, voiced, silent, loud_frames = False, [], 0, 0, 0
    text, ms = transcribe(audio, True, n_loud, t0) if audio is not None and len(audio) >= RATE * 0.35 else ("", 0)
    if text:
        emit({"type": "final", "text": text, "ms": ms, "seconds": round(len(audio) / RATE, 2), "t0": t0, "t1": t1})
    else:
        emit({"type": "end"})  # the sound that opened the gate was not speech: nothing to show


while True:
    try:
        data = chunks.get(timeout=0.3)
    except queue.Empty:
        # audio stopped mid-sentence (mic paused): close what we have
        if in_speech and time.monotonic() - last_audio > 1.0:
            finish()
        continue
    if data == b"":
        if in_speech:
            finish()
        break
    last_audio = time.monotonic()
    pending += data
    n = len(pending) // (FRAME * 2)
    if not n:
        continue
    frames = np.frombuffer(pending[: n * FRAME * 2], dtype=np.int16).reshape(n, FRAME)
    pending = pending[n * FRAME * 2 :]
    for f in frames:
        frame_no += 1
        rms = float(np.sqrt(np.mean(f.astype(np.float32) ** 2)))
        loud = rms > max(floor * 3.0, 250.0)
        if not loud:
            floor = 0.98 * floor + 0.02 * rms if rms < floor * 4 else floor
        if not in_speech:
            pre_roll.append(f)
            pre_roll = pre_roll[-15:]  # 300 ms
            voiced = voiced + 1 if loud else 0
            if voiced >= START_FRAMES:
                in_speech, speech, silent = True, list(pre_roll), 0
                seg_start = frame_no - START_FRAMES
                loud_frames = START_FRAMES
                pre_roll = []
                emit({"type": "speech"})
            continue
        speech.append(f)
        silent = 0 if loud else silent + 1
        loud_frames += 1 if loud else 0
        if silent >= END_FRAMES or len(speech) >= MAX_FRAMES:
            finish()
        # the running guess is a luxury: when audio is queuing up (a hot, throttled GPU), skip it so
        # finished sentences stay real time instead of falling further and further behind
        elif time.monotonic() - last_partial > 0.6 and len(speech) > 25 and chunks.qsize() < 4:
            last_partial = time.monotonic()
            text, _ = transcribe(np.concatenate(speech).astype(np.float32) / 32768.0, False, loud_frames, round(seg_start * 0.02, 2))
            if text:
                emit({"type": "partial", "text": text})
