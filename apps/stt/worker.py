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


def transcribe(audio: np.ndarray, final: bool):
    t0 = time.perf_counter()
    segments, info = model.transcribe(
        audio,
        language=LANG,
        beam_size=3 if final else 1,
        initial_prompt=prompt(),
        condition_on_previous_text=False,
        without_timestamps=True,
        vad_filter=False,
    )
    parts, bad = [], 0
    for s in segments:
        if s.no_speech_prob > 0.6 and s.avg_logprob < -0.8:
            bad += 1
            continue
        parts.append(s.text.strip())
    text = " ".join(p for p in parts if p).strip()
    ms = int((time.perf_counter() - t0) * 1000)
    if text.lower() in HALLUCINATIONS and len(audio) < RATE * 1.5:
        text = ""
    return text, ms


# Warm up both decoding paths on a voice-like signal, so the GPU kernels are loaded
# before the first real sentence (a silent warm-up skips the decoder and costs ~4 s later).
_t = np.arange(RATE * 2) / RATE
_warm = (0.2 * np.sin(2 * np.pi * 180 * _t) * (1 + np.sin(2 * np.pi * 3 * _t)) + 0.02 * np.random.randn(len(_t))).astype(np.float32)
transcribe(_warm, True)
transcribe(_warm, False)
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


def finish():
    global in_speech, speech, voiced, silent
    audio = np.concatenate(speech).astype(np.float32) / 32768.0 if speech else None
    in_speech, speech, voiced, silent = False, [], 0, 0
    if audio is None or len(audio) < RATE * 0.35:
        return
    text, ms = transcribe(audio, True)
    if text:
        emit({"type": "final", "text": text, "ms": ms, "seconds": round(len(audio) / RATE, 2)})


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
                pre_roll = []
                emit({"type": "speech"})
            continue
        speech.append(f)
        silent = 0 if loud else silent + 1
        if silent >= END_FRAMES or len(speech) >= MAX_FRAMES:
            finish()
        elif time.monotonic() - last_partial > 1.0 and len(speech) > 40:
            last_partial = time.monotonic()
            text, _ = transcribe(np.concatenate(speech).astype(np.float32) / 32768.0, False)
            if text:
                emit({"type": "partial", "text": text})
