# Consult · server

Runs the visit. Audio comes in from the glasses (or the studio), speech becomes corrected sentences, sentences become facts, facts become three short lines and at most one suggestion on the lens. At the end, one tap writes the visit out.

```
audio ─► Whisper worker ─► recalibrate ─► extract ─► rules ─► LensState ─► glasses / studio
         (apps/stt)        fix mishearings  symptoms,   Note > Check > Ask
                                            medicines,  one at a time
                                            plans
```

| File | What it does |
|---|---|
| `src/index.ts` | HTTP + WebSocket (`/ws`, `/state`, `/outputs`, `/health`); routes audio to Whisper, gestures and menu actions to the session |
| `src/session.ts` | One consultation from brief to sent: timeline, speaker guess, instant notes from partials, doctor corrections, strike, memory |
| `src/engine/recalibrate.ts` | Fixes what speech-to-text mishears: learned fixes first, then sounds-like matching against every medicine name, with the patient's own medicines favoured |
| `src/engine/extract.ts` | Deterministic extraction: symptom tags with negation, durations, revisions ("more like a week"), medicines taken vs. merely mentioned, plans, orders, follow-up, blood pressure |
| `src/engine/safety.ts` | Turns facts into candidates (drug pairs, allergies, warning signs, missing questions) and picks the one that may show |
| `src/memory.ts` | Past visits per patient and the doctor's learned fixes and habits, as JSON on the clinic machine (`.local/memory`) |
| `src/outputs.ts` | The one-tap outputs: SOAP note with codes, follow-up, the patient's letter, the nurse's order |
| `src/stt.ts` | Spawns and restarts the Whisper worker |
| `src/connectors/` | One tap → Telegram, Slack, Notion, Google Docs, Calendar, Gmail. `deliver.ts` routes each part to the connected apps (or previews it), runs them in parallel and reports per app; one file per service |

## Run

```bash
npm install
npx tsx src/index.ts                 # live: local Whisper listens
STT=off npx tsx src/index.ts         # no GPU: starting a visit replays eval/visits/menon.json
npm test                             # vitest: engine + connectors (against a local stand-in for each API)
npx tsx scripts/connectors-test.ts   # checks the apps in .env
MEMORY=off node --import tsx scripts/bench.ts   # the bench in the main README
npx tsx scripts/voice-test.ts file.pcm auto     # stream a 16 kHz PCM file through the live path
```

| Variable | Default | |
|---|---|---|
| `PORT` | `8787` | |
| `STT` | on | `off` replays a scripted visit instead of listening |
| `REPLAY` / `SPEED` | `menon` when STT is off / `1` | which visit in `eval/visits`, and how fast |
| `SPEAKER` | `auto` | `auto` decides doctor or patient per sentence; `doctor` / `patient` force it |
| `MEMORY` / `MEMORY_DIR` | on / `.local/memory` | `off` for tests and benches |
| `DEBUG_INPUT` | off | log every message the server receives |
| Connector keys | | see [`.env.example`](.env.example); read from `apps/server/.env` at start |
