# Demo film

These scripts made the demo film: a real visit recorded end to end on the live Consult server.
The studio and the Even G2 simulator play side by side, then Send all, then the proof (the PDF, the Notion page, the Calendar event).
The patient and his blood report are invented. No real data is used.

## Steps

1. **Voices**: `node voices.mjs .` reads `script.json`, the doctor and patient lines with ElevenLabs v3 tags.
   It voices each line with ElevenLabs (doctor: Sarah, patient: Will) into `lines/`.
   Only changed lines are voiced again.
   The key is `ELEVENLABS_API_KEY` from `apps/server/.env`.
2. **Timeline**: `python timeline.py` lays the lines out with human gaps into `conv.wav` and `timeline.json`.
3. **Record**: `python record.py` needs the server on 8787 showing the brief, the studio on 5174 and the simulator open.
   - It plays the studio in Chromium, with `conv.wav` as its microphone from Start visit.
   - At the third line it attaches the blood report, ends the visit and taps Send all.
   - It reads the simulator window with PrintWindow (`pw.py`), so only the simulator's own pixels are recorded, never a window above it.
   - Timings go to `take.json`.
4. **Proof**: `python proof.py` opens the Notion page and the Calendar event, each in a new Chrome window.
   - `chromectl.py` scrolls and clicks them with window messages, so the mouse is never moved.
   - It reads each window's own pixels, then closes only that window.
5. **Compose**: `python compose.py` cuts the film at 1920×1080, 30 fps: studio on the left, the lens on the right, captions for who is speaking, then the proof.
6. **Cards**: `card.sh <clip> <start> <end> <out> [gain_db]` puts a clip on the matte background as a rounded card that fades in and out.
   This is how the intro, demo and business parts were joined.
   It needs `bg.png`, `shadow.png` and `mask.png` in the current folder.

Everything these scripts write is ignored by git. The finished film is on YouTube.
