# Lays the voiced lines on one track with natural, varied turn gaps; writes conv.wav and timeline.json.
import json, subprocess, wave, array
from pathlib import Path
here = Path(__file__).parent
script = json.loads((here / 'script.json').read_text())
RATE = 48000
lead, tail = 1.6, 30.0
# a beat longer before the hard answers, shorter after quick questions
gaps = [1.0, 1.15, 1.0, 1.2, 1.0, 1.05, 1.0, 1.25, 1.1, 1.0, 1.0]
pcm = array.array('h', [0] * int(lead * RATE))
t = lead
lines = []
for i, (who, text) in enumerate(script['lines']):
    mp3 = here / 'lines' / f'{i:02d}-{who}.mp3'
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', str(mp3), '-ac', '1', '-ar', str(RATE), '-f', 's16le', '-'], capture_output=True, check=True).stdout
    a = array.array('h'); a.frombytes(raw)
    lines.append({'who': who, 'text': text.replace('[warmly] ', '').replace('[sighs] ', '').replace('[nervously] ', '').replace('[reassuring] ', '').replace('[relieved] ', ''), 'start': round(t, 3), 'end': round(t + len(a) / RATE, 3)})
    pcm.extend(a)
    t += len(a) / RATE
    pause = gaps[i] if i + 1 < len(script['lines']) else tail
    pcm.extend([0] * int(pause * RATE)); t += pause
with wave.open(str(here / 'conv.wav'), 'wb') as w:
    w.setnchannels(1); w.setsampwidth(2); w.setframerate(RATE); w.writeframes(pcm.tobytes())
(here / 'timeline.json').write_text(json.dumps({'seconds': round(t, 2), 'lines': lines}, indent=1))
for l in lines: print(f"{l['start']:6.1f}-{l['end']:5.1f} {l['who']:7} {l['text'][:60]}")
