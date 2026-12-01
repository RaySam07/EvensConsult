import json, shutil, time
from pathlib import Path
from chromectl import open_window, wheel, click, close, snap
here = Path('.')

def run(name, url, steps, settle=6.5):
    d = here / name; shutil.rmtree(d, ignore_errors=True); d.mkdir()
    hw = open_window(url); time.sleep(settle)
    t0 = time.time(); stamps = []
    def cap():
        snap(hw).save(d / f'{len(stamps):05d}.jpg', quality=92); stamps.append(round(time.time() - t0, 3))
    for at, act in steps:
        while time.time() - t0 < at:
            cap(); time.sleep(0.03)
        if act: act(hw)
    close(hw)
    (d / 'stamps.json').write_text(json.dumps(stamps))
    print(name, len(stamps), 'frames over', stamps[-1], 's')

notion = json.load(open('take.json'))['notion_url']
page = lambda hw: wheel(hw, 1790, 700)
pdf = lambda hw: wheel(hw, 1200, 1100)
steps = [(1.0, None)]
t = 1.0
for _ in range(4): steps.append((t, page)); t += 0.2      # bring the PDF into view
t += 1.0                                                   # rest on it
for _ in range(7): steps.append((t, pdf)); t += 0.2       # scroll inside the PDF: results, plan, follow-up
t += 0.8
for _ in range(7): steps.append((t, page)); t += 0.2      # on to the note itself: reported, results
steps.append((t + 1.2, None))
run('notionf2', notion, steps)

run('calf2', 'https://calendar.google.com/calendar/u/0/r/search?q=Follow-up%20Rayan', [(1.4, lambda hw: click(hw, 1368, 350)), (4.2, None)])
