# Consult · glasses app

The Even Hub plugin that runs on **Even G2**. It draws the lens, streams the glasses microphone while a visit is listening, and sends ring and touch gestures back to the server. It holds no clinical logic: the server owns the visit, and this app only renders `LensState`.

| File | What it does |
|---|---|
| `src/main.ts` | Connects the bridge, the server link and the phone view; maps G2 events to gestures and menu actions; the mic is on only while listening |
| `src/lens/layout.ts` | `LensState` → the exact text containers G2 draws (576 × 288, brightness 0–4, at most 8 containers, one capturing input) |
| `src/lens/renderer.ts` | Rebuilds a page only when its structure changes; otherwise updates text in place, so the lens never flickers |
| `src/link.ts` | WebSocket to the server (`VITE_SERVER_URL`, default `ws://<host>:8787/ws`), reconnecting on its own |
| `src/phone.ts` | The companion view in the Even app: live transcript, the outputs, and their honest delivery state |
| `app.json` | Manifest: `g2-microphone` and `network` (whitelisted to the Consult server) |

## Run in the simulator

```bash
npm install
npm run dev            # http://localhost:5173
npm run simulate       # evenhub-simulator on the dev server
```

The simulator has an automation API (`--automation-port 9898`): `POST /api/input {"action":"click"|"double_click"|"up"|"down"}` and `GET /api/screenshot/glasses`. The lens images in [`docs/media`](../../docs/media) were captured this way.

## Run on real glasses

```bash
npx evenhub qr --url http://<your-computer-ip>:5173   # scan it in the Even app
npm run pack                                           # builds dist/ and the .ehpk for Even Hub
```

## Gestures

| Screen | Tap | Double tap | Swipe up | Swipe down | Long press |
|---|---|---|---|---|---|
| Brief | Start the visit | Exit | | | |
| Listening | Suggestion handled | Exit | | Why this suggestion | Pause |
| Why | Handled | Back | | | |
| Close | Send all | Back | | | |
| Sent | Next patient | Exit | Retry failed deliveries | | |

The ring menu adds **Strike last line**, **Pause listening** and **End visit**.

Started from Even Realities' `asr` template (MIT).
