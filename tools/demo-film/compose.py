# The film from take 7: studio (left) + the real G2 simulator window (right) with the two ElevenLabs voices,
# his blood test attached as they talk, End visit, Send all, then the Notion page scrolled (PDF attached),
# the saved Google Calendar event, Rayan's own walkthrough of the dashboard, and an end card. ≤ 1:45.
import array, bisect, json, subprocess, textwrap, wave
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter, ImageFont
import fitz

here = Path(__file__).parent
add = here.parent / 'add'
rec = json.loads((here / 'take.json').read_text())
tl = json.loads((here / 'timeline.json').read_text())
M = rec['marks']
MIC = M['mic']
FPS = 30
W, H = 1920, 1080
BG = (15, 16, 17)
PAPER = (233, 232, 228)
WHITE = (240, 241, 238)
GREY = (139, 143, 148)
GREEN = (125, 255, 110)
F = 'C:/Windows/Fonts/'
font = lambda name, size: ImageFont.truetype(F + name, size)
f_small, f_label = font('seguisb.ttf', 17), font('seguisb.ttf', 18)
f_line, f_title, f_sub, f_credit = font('segoeui.ttf', 29), font('seguisb.ttf', 34), font('segoeui.ttf', 23), font('segoeui.ttf', 16)
f_toast = font('seguisb.ttf', 20)

segments = [('studio', 2.6, 75.4), ('studio', 76.8, 79.3), ('studio', 84.0, 88.6), ('notion', 0.9, 6.5), ('calendar', 0.8, 4.0), ('add', 14.6), ('end', 1.6)]

studio_t = rec['frames']
lens_t = rec['lens']
cache = {}


def img(path, size=None):
    k = (str(path), size)
    if k not in cache:
        if len(cache) > 16:
            cache.clear()
        im = Image.open(path).convert('RGB')
        cache[k] = im.resize(size, Image.LANCZOS) if size else im
    return cache[k]


def at(times, t):
    return max(0, bisect.bisect_right(times, t) - 1)


LENS_SIZE = (592, round(727 * 592 / 1178))


def lens_frame(t):
    return img(here / 'lensf' / f'{at(lens_t, t):05d}.jpg', LENS_SIZE)


def caption_for(t):
    c = t - MIC
    if t < M['start']:
        return ('step', 'Before the visit', "Rayan's slot is on the lens. No report on file yet: he brings his own.")
    if t >= M['sent']:
        return ('step', 'Sent', 'The note and its PDF are in Notion. The follow-up goes to the calendar.')
    if t >= M['send']:
        return ('step', 'One tap · Send all', 'The same tap as the R1 ring. Everything the doctor approved goes out.')
    if t >= M['end']:
        return ('step', 'End visit', 'The note writes itself: what he said, his results, the likely cause, the plan, the follow-up.')
    last = None
    for ln in tl['lines']:
        if ln['start'] - 0.15 <= c:
            last = ln
    if last is None:
        return ('step', 'Listening', 'Whisper on this laptop. Nothing leaves the room until the doctor sends.')
    return ('line', last['who'], last['text'], c <= last['end'] + 0.25)


panel_cache = {}


def panel(cap):
    if cap in panel_cache:
        return panel_cache[cap]
    im = Image.new('RGB', (640, 380), BG)
    d = ImageDraw.Draw(im)
    if cap[0] == 'line':
        _, who, text, speaking = cap
        d.text((32, 6), 'DOCTOR' if who == 'doctor' else 'RAYAN · PATIENT', font=f_label, fill=GREEN if speaking else GREY)
        y = 42
        for row in textwrap.wrap(text, 38):
            d.text((32, y), row, font=f_line, fill=WHITE if speaking else (150, 153, 157))
            y += 40
    else:
        _, title, sub = cap
        d.text((32, 0), title, font=f_title, fill=WHITE)
        y = 56
        for row in textwrap.wrap(sub, 44):
            d.text((32, y), row, font=f_sub, fill=(178, 181, 185))
            y += 33
    panel_cache[cap] = im
    return im


def base():
    im = Image.new('RGB', (W, H), BG)
    d = ImageDraw.Draw(im)
    d.ellipse((1312, 44, 1324, 56), fill=GREEN)
    d.text((1334, 38), 'EVEN G2  ·  SIMULATOR  ·  LIVE', font=f_small, fill=GREY)
    for i, row in enumerate(['Recorded live on the Consult server. Speech: Whisper on this laptop.', 'Reasoning: Claude. Voices of doctor and patient: ElevenLabs.', 'Invented patient and report: no real data.']):
        d.text((1312, 984 + i * 22), row, font=f_credit, fill=(108, 112, 117))
    return im


BASE = base()

# his blood test, the actual file attached in the take, shown sliding in at the moment it is added
rp = fitz.open(here / 'rayan-blood-test.pdf')[0]
z = 430 / rp.rect.width
pix = rp.get_pixmap(matrix=fitz.Matrix(z, z), clip=fitz.Rect(0, 0, rp.rect.width, rp.rect.height * 0.62))
REPORT = Image.frombytes('RGB', (pix.width, pix.height), pix.samples)
card = Image.new('RGB', (REPORT.width + 24, REPORT.height + 64), (255, 255, 255))
cd = ImageDraw.Draw(card)
cd.text((12, 10), "HIS BLOOD TEST · ATTACHED AS THEY TALK", font=f_small, fill=(40, 120, 40))
card.paste(REPORT, (12, 40))
shadow = Image.new('RGBA', (card.width + 40, card.height + 40), (0, 0, 0, 0))
ImageDraw.Draw(shadow).rounded_rectangle((20, 24, card.width + 20, card.height + 24), radius=8, fill=(0, 0, 0, 110))
shadow = shadow.filter(ImageFilter.GaussianBlur(10))


def report_overlay(im, t):
    u = t - M['upload']
    if not (-0.2 <= u <= 5.2):
        return
    e = min(1.0, max(0.0, (u + 0.2) / 0.5)) * min(1.0, max(0.0, (5.2 - u) / 0.5))
    x = round(1260 - card.width - 10 + (1 - e) * 140)
    y = 1080 - card.height - 30
    layer = Image.new('RGBA', im.size, (0, 0, 0, 0))
    layer.paste(shadow, (x - 20, y - 20))
    c = card.convert('RGBA')
    c.putalpha(round(255 * e))
    layer.alpha_composite(c, (x, y))
    im.paste(Image.alpha_composite(im.convert('RGBA'), layer).convert('RGB'))


def toast(im, t):
    """a small line under the caption once the report has been read: what Claude took from it"""
    if t >= M['upload'] + 1.0 and t < M['end']:
        d = ImageDraw.Draw(im)
        d.ellipse((1312, 900, 1322, 910), fill=GREEN)
        d.text((1332, 893), 'Blood test read by Claude · H. pylori positive · Ferritin 9 low', font=f_toast, fill=(196, 222, 190))


def even_mark(d, x, y, s, fill):
    rows = [((0, 2.8), [(0.5, 3.3), (6.1, 17.3)]), ((2.8, 5.6), [(0.5, 6.1)]), ((5.6, 8.4), [(0.5, 3.3), (6.1, 17.3)]), ((8.4, 11.2), [(0.5, 6.1)]), ((11.2, 14), [(0.5, 3.3), (6.1, 17.3)])]
    for (y0, y1), spans in rows:
        for x0, x1 in spans:
            d.rectangle((x + x0 * s, y + y0 * s, x + x1 * s - 1, y + y1 * s - 1), fill=fill)


def end_card():
    im = Image.new('RGB', (W, H), BG)
    d = ImageDraw.Draw(im)
    big = font('segoeui.ttf', 64)
    x0 = 560
    even_mark(d, x0, 436, 4.4, WHITE)
    d.text((x0 + 98, 420), 'Even Realities', font=big, fill=WHITE)
    tx = x0 + 98 + d.textlength('Even Realities', font=big) + 34
    d.text((tx, 428), '×', font=font('segoeui.ttf', 50), fill=GREY)
    gx = tx + 64
    d.rounded_rectangle((gx, 446, gx + 84, 488), radius=11, outline=WHITE, width=4)
    d.rectangle((gx + 17, 464, gx + 51, 470), fill=GREEN)
    d.text((gx + 112, 420), 'Consult', font=big, fill=WHITE)
    tag = 'Talk. The lens listens. One tap sends.'
    d.text(((W - d.textlength(tag, font=f_title)) / 2, 560), tag, font=f_title, fill=(190, 193, 196))
    return im


END = end_card()
last_lens = lens_frame(rec['lens'][-1])
notion_t = json.loads((here / 'notionf2' / 'stamps.json').read_text())
cal_t = json.loads((here / 'calf2' / 'stamps.json').read_text())


def proof(kind, u):
    im = BASE.copy()
    im.paste(PAPER, (0, 0, 1280, 1080))
    folder, times = ('notionf2', notion_t) if kind == 'notion' else ('calf2', cal_t)
    im.paste(img(here / folder / f'{at(times, u):05d}.jpg', (1280, 1013)), (0, 33))
    cap = ('step', 'Notion · the note, PDF attached', 'Sent live at Send all: the PDF on the page, then the note itself, section by section.') if kind == 'notion' else \
          ('step', 'Google Calendar · Fri 4 Dec, 10:00', 'The follow-up they agreed, saved in the calendar.')
    im.paste(last_lens, (1304, 84))
    im.paste(panel(cap), (1280, 500))
    return im


ADD_CAPS = [(0.0, 'The main dashboard: your reasoning for the possible diagnosis,'), (3.03, 'alongside your reports: your blood tests, X-rays,'),
            (5.66, 'and Claude reads through them, analyses them and sorts them into categories:'), (9.58, 'possible suggestions for the diagnosis, and further steps in the consultation.')]
add_n = len(list((add / 'addf').glob('*.jpg')))


def add_frame(u):
    # the two panels he talks about, side by side: Reports (left column) and Reasoning (right column).
    # His recording was made during an earlier take whose lens panel says "Paused", so the middle is left out.
    im = Image.new('RGB', (W, H), BG)
    src = img(add / 'addf' / f'{min(add_n, int(u * FPS) + 1):05d}.jpg')
    im.paste(PAPER, (0, 0, W, 906))
    left, right = src.crop((0, 0, 430, 906)), src.crop((1305, 0, 1920, 906))
    x0 = (W - (430 + 24 + 615)) // 2
    im.paste(left, (x0, 0)); im.paste(right, (x0 + 430 + 24, 0))
    d = ImageDraw.Draw(im)
    d.text((48, 930), 'RAYAN  ·  HOW THE DASHBOARD WORKS', font=f_label, fill=GREEN)
    text = [c for s, c in ADD_CAPS if u >= s][-1]
    d.text((48, 964), text, font=font('segoeui.ttf', 34), fill=WHITE)
    return im


# --- audio ---
with wave.open(str(here / 'conv.wav')) as w:
    RATE = w.getframerate()
    conv = array.array('h'); conv.frombytes(w.readframes(w.getnframes()))
with wave.open(str(add / 'add.wav')) as w:
    addpcm = array.array('h'); addpcm.frombytes(w.readframes(w.getnframes()))
audio = array.array('h')
for seg in segments:
    if seg[0] == 'studio':
        a, b = seg[1], seg[2]
        n = round((b - a) * RATE)
        s0 = round((a - MIC) * RATE)
        part = array.array('h', [0] * n)
        lo, hi = max(0, s0), min(len(conv), s0 + n)
        if hi > lo:
            part[lo - s0:hi - s0] = conv[lo:hi]
        audio.extend(part)
    elif seg[0] in ('notion', 'calendar'):
        audio.extend([0] * round((seg[2] - seg[1]) * RATE))
    elif seg[0] == 'add':
        n = round(seg[1] * RATE)
        part = addpcm[:n]
        audio.extend(part); audio.extend([0] * (n - len(part)))
    else:
        audio.extend([0] * round(seg[1] * RATE))
with wave.open(str(here / 'film2-audio.wav'), 'wb') as w:
    w.setnchannels(1); w.setsampwidth(2); w.setframerate(RATE); w.writeframes(audio.tobytes())

out = here / 'even-consult-film.mp4'
ff = subprocess.Popen(['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{W}x{H}', '-r', str(FPS), '-i', '-',
                       '-i', str(here / 'film2-audio.wav'), '-c:v', 'libx264', '-preset', 'medium', '-crf', '17', '-pix_fmt', 'yuv420p',
                       '-c:a', 'aac', '-b:a', '192k', '-shortest', '-movflags', '+faststart', str(out)], stdin=subprocess.PIPE)
n_out = 0
for seg in segments:
    kind = seg[0]
    if kind == 'studio':
        a, b = seg[1], seg[2]
        for k in range(round((b - a) * FPS)):
            t = a + k / FPS
            im = BASE.copy()
            im.paste(img(here / 'frames' / f'{at(studio_t, t):05d}.jpg'), (0, 0))
            report_overlay(im, t)
            im.paste(lens_frame(t), (1304, 84))
            im.paste(panel(caption_for(t)), (1280, 500))
            toast(im, t)
            ff.stdin.write(im.tobytes()); n_out += 1
    elif kind in ('notion', 'calendar'):
        a, b = seg[1], seg[2]
        for k in range(round((b - a) * FPS)):
            ff.stdin.write(proof(kind, a + k / FPS).tobytes()); n_out += 1
    elif kind == 'add':
        for k in range(round(seg[1] * FPS)):
            ff.stdin.write(add_frame(k / FPS).tobytes()); n_out += 1
    else:
        for k in range(round(seg[1] * FPS)):
            ff.stdin.write(END.tobytes()); n_out += 1
    print(kind, 'to', round(n_out / FPS, 1), 's', flush=True)
ff.stdin.close(); ff.wait()
print('film', out, round(n_out / FPS, 1), 's')
