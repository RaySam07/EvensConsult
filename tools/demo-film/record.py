# One take: the real visit end to end on the live server (8787).
#  - studio: frame by frame from a real Chromium; the two ElevenLabs voices are its microphone from Start visit
#  - lens: the real Even G2 simulator window, read with PrintWindow (its own pixels, whatever covers it)
#  - after Send all: the PDF the server made, then the Notion page and the Calendar event, each read from
#    its own Chrome window the same way (no other window can appear in the shot)
import ctypes, ctypes.wintypes as wt, json, re, shutil, subprocess, sys, threading, time, urllib.request
from pathlib import Path
from urllib.parse import quote
from playwright.sync_api import sync_playwright
from pw import snap, find

here = Path(__file__).parent
tl = json.loads((here / 'timeline.json').read_text())
envtxt = Path(__file__).resolve().parents[2] / 'apps' / 'server' / '.env'.read_text(encoding='utf8')
TOKEN = re.search(r'^CONSULT_TOKEN=(.*)$', envtxt, re.M).group(1).strip()
API = 'http://127.0.0.1:8787'
CHROME = r'C:\Program Files\Google\Chrome\Application\chrome.exe'
u32 = ctypes.windll.user32


def get(path):
    return urllib.request.urlopen(f'{API}{path}{"&" if "?" in path else "?"}token={TOKEN}', timeout=10).read()


def titles():
    out = []
    @ctypes.WINFUNCTYPE(ctypes.c_bool, wt.HWND, wt.LPARAM)
    def cb(h, _):
        if u32.IsWindowVisible(h):
            n = u32.GetWindowTextLengthW(h)
            if n:
                b = ctypes.create_unicode_buffer(n + 1); u32.GetWindowTextW(h, b, n + 1)
                out.append((h, b.value))
        return True
    u32.EnumWindows(cb, 0)
    return out


def reset(d):
    shutil.rmtree(d, ignore_errors=True); d.mkdir()
    return d


def chrome_show(url, name, seconds):
    """A new window of Rayan's Chrome on one URL: read its own pixels for a few seconds, then close only that window."""
    out = reset(here / name)
    before = {h for h, _ in titles()}
    subprocess.Popen([CHROME, '--new-window', url])
    h = None
    for _ in range(60):
        time.sleep(0.25)
        new = [w for w, t in titles() if w not in before and t.endswith('Google Chrome')]
        if new:
            h = new[0]; break
    if not h:
        return None
    u32.ShowWindow(h, 9)
    u32.SetWindowPos(h, 0, 0, 0, 1920, 1520, 0x40)
    time.sleep(5.0)
    title = dict(titles()).get(h, '')
    end = time.time() + seconds
    n = 0
    while time.time() < end:
        snap(h).save(out / f'{n:05d}.jpg', quality=92); n += 1
        time.sleep(1 / 15)
    u32.PostMessageW(h, 0x0010, 0, 0)  # WM_CLOSE: only the window opened here
    return {'title': title, 'frames': n}


st = json.loads(get('/state'))['state']
if st.get('screen') != 'brief':
    sys.exit(f'server is not on the brief (screen={st.get("screen")}); not recording')
sim = find('Glasses Display')
if not sim:
    sys.exit('Even G2 simulator window not found')

frames = reset(here / 'frames')
lensdir = reset(here / 'lensf')
log = {'frames': [], 'lens': [], 'marks': {}}
lens_abs = []
stop_lens = threading.Event()


def lens_loop():
    while not stop_lens.is_set():
        t = time.time()
        try:
            snap(sim).save(lensdir / f'{len(lens_abs):05d}.jpg', quality=90)
            lens_abs.append(t)
        except Exception:
            pass
        time.sleep(max(0.0, 1 / 20 - (time.time() - t)))


W, H = 1280, 1080
with sync_playwright() as p:
    b = p.chromium.launch(args=['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'])
    ctx = b.new_context(viewport={'width': W, 'height': H}, device_scale_factor=1, permissions=['microphone'])
    ctx.add_init_script("""
      const orig = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices)
      navigator.mediaDevices.getUserMedia = async c => {
        if (!c || !c.audio) return orig(c)
        const ac = new AudioContext({ sampleRate: 48000 })
        const buf = await fetch('/__conv.wav').then(r => r.arrayBuffer()).then(x => ac.decodeAudioData(x))
        const src = ac.createBufferSource(); src.buffer = buf
        const dest = ac.createMediaStreamDestination(); src.connect(dest)
        await ac.resume(); src.start(); window.__micStart = Date.now()
        return dest.stream
      }""")
    ctx.route('**/__conv.wav', lambda r: r.fulfill(path=str(here / 'conv.wav'), content_type='audio/wav'))
    pg = ctx.new_page()
    pg.goto('http://localhost:5174/?record')
    pg.wait_for_selector('text=Patient agrees', timeout=20000)
    pg.wait_for_timeout(2500)
    lens_thread = threading.Thread(target=lens_loop, daemon=True); lens_thread.start()
    t0 = time.time()

    def shot():
        f = frames / f'{len(log["frames"]):05d}.jpg'
        pg.screenshot(path=str(f), type='jpeg', quality=88)
        log['frames'].append(round(time.time() - t0, 3))

    log['resumed'] = []
    last_watch = [0.0]

    def hold(seconds, until=None, every=0.0):
        end = time.time() + seconds
        last = 0.0
        while time.time() < end:
            shot()
            # a stray pause mid-visit is undone at once (and logged), so the conversation keeps flowing
            if 'start' in log['marks'] and 'end' not in log['marks'] and time.time() - last_watch[0] > 0.4:
                last_watch[0] = time.time()
                if json.loads(get('/state'))['state'].get('screen') == 'paused':
                    log['resumed'].append(round(time.time() - t0, 2))
                    pg.get_by_role('button', name='Resume').click()
            if until and time.time() - last > every:
                last = time.time()
                if until():
                    return True
        return False

    def mark(k):
        log['marks'][k] = round(time.time() - t0, 3)

    hold(3.0)
    fps = len(log['frames']) / log['frames'][-1]
    if fps < 12:
        stop_lens.set(); ctx.close(); b.close()
        sys.exit(f'studio frames too slow ({fps:.1f} fps): stopped before the visit')
    mark('agree'); pg.get_by_role('button', name='Patient agrees').click()
    hold(1.6)
    mark('start'); pg.get_by_role('button', name='Start visit').click()
    hold(1.0)
    mic = pg.evaluate('window.__micStart || 0')
    if not mic:
        hold(2.0); mic = pg.evaluate('window.__micStart || 0')
    log['marks']['mic'] = round(mic / 1000 - t0, 3) if mic else None
    mic_t = log['marks']['mic'] or (log['marks']['start'] + 0.5)
    # "Perfect, I'll add it now": the doctor drops Rayan's own blood test into the studio as they talk
    hold(max(0.0, mic_t + tl['lines'][2]['start'] + 0.4 - (time.time() - t0)))
    target = '#rinput' if pg.locator('#rinput').count() else '#docfile'
    log['upload_into'] = target
    mark('upload'); pg.set_input_files(target, str(here / 'rayan-blood-test.pdf'), timeout=5000)
    hold(max(0.0, mic_t + tl['lines'][-1]['end'] + 2.0 - (time.time() - t0)))
    mark('end'); pg.get_by_role('button', name='End visit').click()
    hold(7.0)
    mark('send'); pg.get_by_role('button', name='Send all').click()

    def delivered():
        d = json.loads(get('/deliveries'))
        return bool(d) and all(x.get('status') not in ('pending', 'sending', None) for x in d)
    hold(40, until=delivered, every=0.7)
    mark('sent')
    hold(4.5)
    ctx.close(); b.close()

stop_lens.set(); time.sleep(0.3)
log['lens'] = [round(t - t0, 3) for t in lens_abs]
deliveries = json.loads(get('/deliveries'))
log['deliveries'] = deliveries
(here / 'note.pdf').write_bytes(get('/note.pdf'))
log['calendar_url'] = ('https://calendar.google.com/calendar/render?action=TEMPLATE&text=' + quote('Follow-up · Rayan') +
                       '&dates=20261204T100000/20261204T110000&ctz=' + quote('Asia/Dubai', safe='') + '&details=' + quote('Booked during the consultation by Even Consult.'))
notion = next((d.get('url') for d in deliveries if d.get('id') == 'note' and d.get('url')), None)
log['notion_url'] = notion
(here / 'take.json').write_text(json.dumps(log, indent=1))
print({k: v for k, v in log.items() if k not in ('frames', 'lens', 'deliveries')})
print('deliveries', [(d.get('id'), d.get('status'), d.get('detail')) for d in deliveries])
print('studio', len(log['frames']), 'frames', round(len(log['frames']) / log['frames'][-1], 1), 'fps · lens', len(log['lens']), 'frames', round(len(log['lens']) / max(1, log['lens'][-1] - log['lens'][0]), 1), 'fps')
