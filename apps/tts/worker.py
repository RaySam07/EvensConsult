"""Local text-to-speech for the test doctor: Kokoro (82M, Apache-2.0) through onnxruntime on the GPU.

stdin : one JSON object per line   {"id": 1, "text": "...", "voice": "af_heart"}
stdout: one JSON object per line
        {"type":"ready","device":"cuda"|"cpu","model":...,"ms":...}
        {"type":"audio","id":1,"wav":"<base64 16-bit WAV>","ms":...,"seconds":...}
        {"type":"error","id":1,"message":...}

Nothing is written to disk and nothing leaves this machine. Runs in its own environment
(~/.venvs/consult-tts) so the GPU onnxruntime never touches the Whisper setup.
"""
import base64
import io
import json
import os
import subprocess
import sys
import time


def _cuda_dlls():
    """onnxruntime-gpu needs CUDA 12 and cuDNN 9. The Whisper Python's PyTorch ships them; borrow its folder."""
    if os.name != "nt":
        return
    dirs = [d for d in os.environ.get("TTS_CUDA_DLLS", "").split(os.pathsep) if d]
    if not dirs:
        probe = 'import importlib.util,os;s=importlib.util.find_spec("torch");print(os.path.join(list(s.submodule_search_locations)[0],"lib") if s else "")'
        try:
            found = subprocess.run([os.environ.get("STT_PYTHON", "python"), "-c", probe], capture_output=True, text=True, timeout=20).stdout.strip()
            if found:
                dirs.append(found)
        except Exception:
            pass
    for d in dirs:
        if os.path.isdir(d):
            os.add_dll_directory(d)
            os.environ["PATH"] = d + os.pathsep + os.environ.get("PATH", "")


_cuda_dlls()
import numpy as np  # noqa: E402
import onnxruntime as ort  # noqa: E402
import soundfile as sf  # noqa: E402
from kokoro_onnx import Kokoro  # noqa: E402

MODEL_DIR = os.environ.get("TTS_MODEL_DIR") or os.path.join(os.path.expanduser("~"), ".cache", "consult", "kokoro")
VOICE = os.environ.get("TTS_VOICE", "af_heart")
SPEED = float(os.environ.get("TTS_SPEED", "1.0"))


def emit(obj):
    sys.stdout.write(json.dumps(obj) + "\n")
    sys.stdout.flush()


def load():
    full = os.path.join(MODEL_DIR, "kokoro-v1.0.onnx")
    small = os.path.join(MODEL_DIR, "kokoro-v1.0.int8.onnx")
    gpu = "CUDAExecutionProvider" in ort.get_available_providers() and os.environ.get("TTS_DEVICE", "cuda") != "cpu"
    path = full if os.path.exists(full) else small
    so = ort.SessionOptions()
    so.log_severity_level = 3
    providers = ["CUDAExecutionProvider", "CPUExecutionProvider"] if gpu else ["CPUExecutionProvider"]
    sess = ort.InferenceSession(path, so, providers=providers)
    device = "cuda" if "CUDAExecutionProvider" in sess.get_providers() else "cpu"
    return Kokoro.from_session(sess, os.path.join(MODEL_DIR, "voices-v1.0.bin")), device, os.path.basename(path)


def lang_for(voice):
    return "en-gb" if voice.startswith("b") else "en-us"


def wav64(samples, rate):
    buf = io.BytesIO()
    sf.write(buf, np.asarray(samples, dtype=np.float32), rate, format="WAV", subtype="PCM_16")
    return base64.b64encode(buf.getvalue()).decode("ascii")


def main():
    t = time.perf_counter()
    kokoro, device, model = load()
    kokoro.create("Warm up.", voice=VOICE, speed=SPEED, lang=lang_for(VOICE))  # the first GPU run is slow
    emit({"type": "ready", "device": device, "model": model, "voice": VOICE, "ms": int((time.perf_counter() - t) * 1000)})
    for line in sys.stdin:
        try:
            req = json.loads(line)
        except Exception:
            continue
        rid = req.get("id")
        text = str(req.get("text") or "").strip()[:600]
        voice = req.get("voice") or VOICE
        if not text:
            continue
        try:
            t = time.perf_counter()
            samples, rate = kokoro.create(text, voice=voice, speed=SPEED, lang=lang_for(voice))
            ms = int((time.perf_counter() - t) * 1000)
            emit({"type": "audio", "id": rid, "wav": wav64(samples, rate), "ms": ms, "seconds": round(len(samples) / rate, 2)})
        except Exception as e:  # one bad line never stops the voice
            emit({"type": "error", "id": rid, "message": str(e)[:300]})


if __name__ == "__main__":
    main()
