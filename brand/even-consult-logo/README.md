# Even Consult · logo

The word is set in Outfit Light, outlined to paths, so the SVGs need no font.
The "o" of consult is the G2 lens: a soft rounded rectangle with one green line inside, the lens listening.
Everything else is monochrome.

| File | Use |
| --- | --- |
| `lockup.svg` / `.png` | the logo on light backgrounds |
| `lockup-dark.svg` / `.png` | the logo on dark backgrounds |
| `mark.svg` / `mark-dark.svg` | the lens on its own (favicons, small spaces) |
| `app-icon.svg` / `.png` | the lens on a deep green rounded square |
| `square-icon.png` | square avatar: the lens on the matte |
| `square-wordmark.png` | square avatar: the wordmark on the matte |
| `square-stacked.png` | square avatar: lens over wordmark |
| `preview.png`, `square-preview.png` | every version side by side |

The square PNGs here are 1024 px.

## Colours

| | Light | Dark |
| --- | --- | --- |
| Ink ("consult", the lens) | `#111314` | `#f3f3ef` |
| Quiet ("even") | `#8d9296` | `#9ea59d` |
| The line | `#24b24f` | `#7dff6e` |

## Rebuild

```
pip install fonttools
# put Outfit's variable font at font/Outfit.ttf (Google Fonts, SIL Open Font License)
python build.py .
```

`build.py` writes the five SVGs. The PNGs are rendered from those SVGs.
