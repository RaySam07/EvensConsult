# Captures a window's own pixels with PrintWindow (works when other windows cover it).
import ctypes, ctypes.wintypes as wt, sys, time
from PIL import Image
ctypes.windll.shcore.SetProcessDpiAwareness(2)
u32, g32 = ctypes.windll.user32, ctypes.windll.gdi32

def find(title):
    out = []
    @ctypes.WINFUNCTYPE(ctypes.c_bool, wt.HWND, wt.LPARAM)
    def cb(h, _):
        n = u32.GetWindowTextLengthW(h)
        if n:
            b = ctypes.create_unicode_buffer(n + 1); u32.GetWindowTextW(h, b, n + 1)
            if b.value == title: out.append(h)
        return True
    u32.EnumWindows(cb, 0)
    return out[0] if out else None

class BMI(ctypes.Structure):
    _fields_ = [('biSize', wt.DWORD), ('biWidth', wt.LONG), ('biHeight', wt.LONG), ('biPlanes', wt.WORD), ('biBitCount', wt.WORD), ('biCompression', wt.DWORD), ('biSizeImage', wt.DWORD), ('biXPelsPerMeter', wt.LONG), ('biYPelsPerMeter', wt.LONG), ('biClrUsed', wt.DWORD), ('biClrImportant', wt.DWORD)]

def snap(h):
    r = wt.RECT(); u32.GetWindowRect(h, ctypes.byref(r))
    w, hh = r.right - r.left, r.bottom - r.top
    wdc = u32.GetWindowDC(h); mdc = g32.CreateCompatibleDC(wdc); bmp = g32.CreateCompatibleBitmap(wdc, w, hh)
    g32.SelectObject(mdc, bmp)
    u32.PrintWindow(h, mdc, 2)
    bmi = BMI(); bmi.biSize = ctypes.sizeof(BMI); bmi.biWidth = w; bmi.biHeight = -hh; bmi.biPlanes = 1; bmi.biBitCount = 32
    buf = ctypes.create_string_buffer(w * hh * 4)
    g32.GetDIBits(mdc, bmp, 0, hh, buf, ctypes.byref(bmi), 0)
    g32.DeleteObject(bmp); g32.DeleteDC(mdc); u32.ReleaseDC(h, wdc)
    return Image.frombuffer('RGBA', (w, hh), buf, 'raw', 'BGRA', 0, 1).convert('RGB')

if __name__ == '__main__':
    h = find('Glasses Display')
    t = time.time(); n = 0
    while time.time() - t < 2:
        im = snap(h); n += 1
    im.save('pw-sim.png'); print('fps', n / 2, im.size, 'mean', sum(im.convert('L').resize((50, 30)).getdata()) / 1500)
