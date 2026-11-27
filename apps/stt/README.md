# Consult · speech-to-text

`worker.py` is a local Whisper worker. The server starts it and feeds it raw audio; nothing leaves the machine and no audio is written to disk.

- **Model**: `mobiuslabsgmbh/faster-whisper-large-v3-turbo` through [faster-whisper](https://github.com/SYSTRAN/faster-whisper) (CTranslate2), on CUDA when available. It runs off the shelf: no model is trained or fine-tuned here.
- **In**: signed 16-bit PCM, 16 kHz, mono on stdin: exactly what G2 and the browser send.
- **Out**: one JSON line per event: `ready`, `speech`, `partial` (a running guess every second while someone talks), `final` (a finished sentence and how long it took).
- **Turn-taking**: an energy VAD starts after 80 ms of voice and ends a sentence after 700 ms of quiet (15 s cap).
- **Primed per visit**: the server writes the patient's medicines, allergies and the doctor's own words to `.local/stt-prompt.txt`; the worker re-reads it whenever it changes and puts it at the front of Whisper's prompt, so "warfarin" is heard as warfarin.
- **Filtered**: common Whisper hallucinations on silence ("Thank you.", "Thanks for watching!") are dropped.

```bash
pip install -r requirements.txt      # plus the CUDA build of torch on Windows; see the file
```

| Variable | Default | |
|---|---|---|
| `STT_MODEL` | `mobiuslabsgmbh/faster-whisper-large-v3-turbo` | any faster-whisper model id |
| `STT_DEVICE` | `cuda` | `cpu` works, slower |
| `STT_LANG` | `en` | empty = detect |
| `STT_PROMPT_FILE` | set by the server | per-visit vocabulary |
| `STT_PYTHON` (server side) | `python` | which interpreter the server spawns |
