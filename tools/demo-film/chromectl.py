# Opens a URL in a new window of Rayan's Chrome and drives only that window: wheel scrolls and clicks are
# posted to its own handle, frames are read with PrintWindow (no other window can appear in them).
import ctypes, ctypes.wintypes as wt, subprocess, time
from pw import snap
u32 = ctypes.windll.user32
CHROME = r'C:\Program Files\Google\Chrome\Application\chrome.exe'

def titles():
    out = []
    @ctypes.WINFUNCTYPE(ctypes.c_bool, wt.HWND, wt.LPARAM)
    def cb(h, _):
        if u32.IsWindowVisible(h):
            n = u32.GetWindowTextLengthW(h)
            if n:
                b = ctypes.create_unicode_buffer(n + 1); u32.GetWindowTextW(h, b, n + 1); out.append((h, b.value))
        return True
    u32.EnumWindows(cb, 0)
    return out

def open_window(url, w=1920, h=1520):
    before = {x for x, _ in titles()}
    subprocess.Popen([CHROME, '--new-window', url])
    for _ in range(60):
        time.sleep(0.25)
        new = [x for x, t in titles() if x not in before and t.endswith('Google Chrome')]
        if new:
            hw = new[0]
            u32.ShowWindow(hw, 9); u32.SetWindowPos(hw, 0, 0, 0, w, h, 0x40)
            return hw
    return None

def rect(hw):
    r = wt.RECT(); u32.GetWindowRect(hw, ctypes.byref(r)); return r.left, r.top, r.right, r.bottom

def wheel(hw, x, y, delta=-120):
    """x, y are window-relative pixels; WM_MOUSEWHEEL takes screen coordinates."""
    l, t, _, _ = rect(hw)
    sx, sy = l + x, t + y
    u32.PostMessageW(hw, 0x020A, (delta & 0xFFFF) << 16, ((sy & 0xFFFF) << 16) | (sx & 0xFFFF))

def click(hw, x, y):
    lp = ((y & 0xFFFF) << 16) | (x & 0xFFFF)
    u32.PostMessageW(hw, 0x0200, 0, lp); time.sleep(0.05)
    u32.PostMessageW(hw, 0x0201, 1, lp); time.sleep(0.06)
    u32.PostMessageW(hw, 0x0202, 0, lp)

def close(hw):
    u32.PostMessageW(hw, 0x0010, 0, 0)
