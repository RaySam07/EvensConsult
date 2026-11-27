<div align="center">

<img src="docs/media/hero.webp" alt="Even Consult: the doctor's lens floating over a consultation with an elderly patient" width="100%">

<br>

# Even Consult

### Look at the patient. Not the screen.

A clinical mode for **Even Realities G2**. While the patient talks, the doctor's lens keeps three short lines of what was said and, only when it matters, one suggestion. One tap on the R1 ring closes the visit: the note, the follow-up, the patient's letter and the nurse's order.

<br>

![Even G2](https://img.shields.io/badge/Even_G2-576%C3%97288_lens-7dff6e?style=flat-square&labelColor=0d0d0c)
![Track](https://img.shields.io/badge/Heads_Up-AI_Assistants_%26_Work-232323?style=flat-square)
![Speech](https://img.shields.io/badge/speech-local_Whisper_on_GPU-232323?style=flat-square)
![Tests](https://img.shields.io/badge/tests-26_passing-232323?style=flat-square)
![Connectors](https://img.shields.io/badge/one_tap-Telegram_·_Slack_·_Notion_·_Google-232323?style=flat-square)
![Bench](https://img.shields.io/badge/mishearings_fixed-16%2F16-232323?style=flat-square)

**[even-consult.vercel.app](https://even-consult.vercel.app)**

[What it does](#what-it-does) · [See it run](#see-it-run) · [How it works](#how-it-works) · [Measured](#measured) · [Run it](#run-it) · [Connect your apps](#connect-your-apps) · [Repo map](#repo-map) · [Safety](#safety-and-privacy)

<sub>A concept built for the <b>Heads Up</b> hackathon by Even Realities × TVM Ventures × Daos Hub. Not an official Even Realities product. Not a medical device. Every patient in this repo is invented.</sub>

</div>

<br>

## The moment

A patient on warfarin says, in passing, *"I took ibuprofen a few times this week."* Nobody types it, so the record's interaction alert never fires. On a blood thinner, that sentence matters.

The record checks what is typed. **Consult catches what is said**, and it does it without pulling the doctor's eyes off the patient: the display sits in ordinary-looking glasses, only the doctor can see it, and nothing on it needs reading for more than a glance.

**Who it's for:** doctors in private clinics and GP practices, where every visit ends in typing.

<br>

## What it does

<table>
<tr>
<td width="50%" valign="top">

**Live symptoms**<br>
<sub>What the patient says becomes three short lines on the lens, newest brightest. "Chest tightness · 3 days", "Worse on stairs". Nothing to type.</sub>

</td>
<td width="50%" valign="top">

**Catches what is said**<br>
<sub>A medicine said aloud is checked against the record: 15 high-risk pairs and allergies. One Note, with what was heard, the record line and the source.</sub>

</td>
</tr>
<tr>
<td valign="top">

**Asks what is missing**<br>
<sub>Warning signs suggest one exam (Check), and a key question still unasked gets one quiet prompt (Ask). Asked already, it never appears. Never a diagnosis.</sub>

</td>
<td valign="top">

**Hears it right**<br>
<sub>"ibu profane" becomes ibuprofen before anyone sees it. Fix a transcript line once and Consult remembers the fix for every visit after.</sub>

</td>
</tr>
<tr>
<td valign="top">

**Remembers the patient**<br>
<sub>The brief shows the last visit; the lens puts today's reading next to the last one ("BP 138/86 · was 152/94"). Each closed visit stays on the clinic's machine.</sub>

</td>
<td valign="top">

**One tap sends it all**<br>
<sub>The SOAP note with ICD-10-CM and RxNorm codes to Google Docs and Notion, the follow-up to Calendar, the patient's summary on Telegram or Gmail, the order to the nurse on Slack or the care-team Telegram group.</sub>

</td>
</tr>
</table>

<br>

## See it run

Real captures from the **Even Hub simulator**, driven through its automation API while the sample visit plays (`apps/glasses`, 576 × 288, as drawn on G2):

<img src="docs/media/lens-flow.png" alt="Eight lens screens: brief, listening, check, note, why this note, memory, close, sent" width="100%">

**Consult Studio** (`apps/web`) runs the same visit in a browser: speak with the laptop mic, watch the lens, see what was understood and coded, and fix any line of the transcript.

<img src="docs/media/studio.webp" alt="Consult Studio: the lens mirror, the live transcript, findings with ICD-10-CM and RxNorm codes, and patient memory" width="100%">

<br>

## How it works

```mermaid
flowchart LR
  subgraph G2["Even G2 + R1 ring"]
    MIC["Microphone<br/>16 kHz PCM"]
    LENS["Lens<br/>576 × 288"]
    RING["Taps · ring"]
  end
  subgraph APP["Glasses app · Even Hub WebView"]
    UI["layout.ts<br/>LensState → text containers"]
  end
  subgraph SRV["Consult server · Node"]
    STT["Whisper worker<br/>faster-whisper large-v3-turbo"]
    FIX["Recalibrate<br/>sounds-like + learned fixes"]
    EXT["Extract<br/>symptoms · medicines · plans"]
    RULES["Rules<br/>Note › Check › Ask"]
    MEM[("Memory<br/>visits · fixes · habits")]
    OUT["One-tap outputs"]
  end
  MIC --> UI
  RING --> UI
  UI -- audio + gestures --> STT
  STT --> FIX --> EXT --> RULES
  MEM <--> RULES
  RULES -- LensState --> UI --> LENS
  RULES --> OUT
  OUT --> DOCS["Docs · Notion · Calendar"]
  OUT --> MSG["Telegram · Gmail · Slack"]
```

1. **Hear.** The glasses stream the mic over a WebSocket. A local Whisper worker on the clinic's GPU sends a running guess every second and a finished sentence after 700 ms of quiet. No audio is written to disk.
2. **Correct.** Every sentence is recalibrated before anything reads it: the doctor's past corrections first, then sounds-like matching against 113 medicine names, with this patient's own medicines trusted most. Whisper itself is primed with the patient's medicines and allergies.
3. **Understand.** A deterministic extractor turns sentences into facts: symptom tags with negation ("No, it stays in my chest"), durations and their revisions ("more like a week"), medicines taken vs. merely mentioned ("allergic to", "never take"), plans, orders, follow-up, blood pressure.
4. **Decide.** Fixed, reviewable rules turn facts into candidates, each with a source: drug pairs, allergies, warning signs, missing questions. Only one shows at a time, by priority **Note › Check › Ask**; a handled one never returns. A Note can fire from the running guess, before the sentence ends.
5. **Close.** One tap writes the SOAP note (with ICD-10-CM and RxNorm codes from the U.S. National Library of Medicine), books the follow-up, sends the patient's summary and posts the order, through every app the clinic connected, in parallel; the lens shows what reached where. Then the visit is saved to memory.

### The intelligence, honestly

| Layer | What runs today |
|---|---|
| **Safety decisions** | Rules only, never a model. `packages/rules`: 36 medicines (113 generic and brand names), 15 high-severity pairs, allergy checks, 8 warning signs, 4 checklist questions, each with its source. |
| **Speech** | Whisper large-v3-turbo through faster-whisper, run as published. **No model is trained or fine-tuned on patient data.** |
| **Learning** | Per doctor, not per model: the fixes they make to the transcript, the words they use, and which checklist prompts they always dismiss (those come later; safety Notes never do). Stored as JSON on the clinic machine. |
| **LLM** | Claude is the planned writer: the SOAP note in the doctor's style and a real translation of the patient's letter. It only drafts; it never decides a suggestion. It is off in this build because it needs an API key. |

<br>

## Measured

Numbers from `npm run bench` and `npm test` on this repo, plus one live run through the microphone path:

| What | Result |
|---|---|
| Planted mishearings fixed ("ibu profane", "war farin", "para set a mall"…) | **16 / 16** |
| Ordinary sentences left untouched | **34 / 34** |
| Misheard copy of the sample visit | same lens, same notes, same plan as the clean one |
| Suggestions in the sample visit | Check ECG at 0:15 · Note warfarin + ibuprofen at 0:40 |
| Engine time per sentence (recalibrate + extract + rules) | **≈ 4 ms median · 6–10 ms p95** across runs |
| Live voice: warfarin Note shown before the sentence ended | **1.5 s early** |
| One tap through the simulator → stand-ins for every API | **7 of 7 deliveries** in the same second; lens shows "4 of 4 sent" |
| Automated tests | **26 passing** (21 engine, 5 connectors) |

<sub>The bench sentences are hand-written; accuracy on real clinic audio is not measured yet.</sub>

<br>

## Run it

**Needs:** Node 20+ · the Even Hub simulator · for live speech, Python 3.10+ and an NVIDIA GPU (a CPU works, slower).

```bash
git clone https://github.com/RaySam07/EvensConsult.git && cd EvensConsult
npm run setup            # installs every app
npm i -g @evenrealities/evenhub-simulator
```

Then, each in its own terminal:

```bash
npm run server:replay    # no GPU needed: starting a visit replays the sample consultation
npm run glasses          # glasses app on http://localhost:5173
npm run simulator        # Even Hub simulator on the glasses app: tap to start
npm run studio           # Consult Studio on http://localhost:5174
npm run site             # the website on http://localhost:5175
```

**Live speech instead of the replay:**

```bash
pip install -r apps/stt/requirements.txt   # plus the CUDA build of torch on Windows (see the file)
npm run server                              # Whisper loads, then the mic in the studio or on G2 is live
```

**On real G2:** `npx evenhub qr --url http://<your-ip>:5173`, scan it in the Even app. `npm run pack` builds the `.ehpk`.

<details>
<summary><b>Every script and setting</b></summary>

| Script | |
|---|---|
| `npm run setup` | `npm ci` in every app |
| `npm run server` / `server:replay` | the visit server, live or replaying `eval/visits/menon.json` |
| `npm run glasses` / `simulator` / `pack` | the G2 app, the simulator on it, the Even Hub package |
| `npm run studio` / `site` | Consult Studio, the website |
| `npm test` / `npm run bench` | 26 tests / the bench above |
| `npm run connectors:test` | checks every connected app (one short hello to Telegram and Slack) |
| `npm run telegram:chats` / `google:auth` | find your Telegram chat ids / connect Google once |
| `npm run codes` | rebuilds `packages/rules/terminology.json` from NLM RxNav and Clinical Tables |
| `npm run build` | type-checks and builds the glasses app, studio and site |

Server settings (`apps/server`): `PORT` (8787), `STT=off`, `REPLAY` / `SPEED`, `SPEAKER=auto|doctor|patient`, `MEMORY=off`, `MEMORY_DIR`, `DEBUG_INPUT=1`. Whisper settings (`apps/stt`): `STT_MODEL`, `STT_DEVICE`, `STT_LANG`, `STT_PYTHON`. Glasses: `VITE_SERVER_URL`.

</details>

<br>

## Connect your apps

One tap sends each part of the visit to every app the clinic connects. Copy [`apps/server/.env.example`](apps/server/.env.example) to `apps/server/.env` (git-ignored; keys stay on the server, never in the glasses or the browser) and fill in what you use. **Anything not connected is shown as a preview of exactly what would be sent**, so nothing is ever faked as sent.

| App | What it gets | Keys | Set up |
|---|---|---|---|
| **Telegram** | The patient's visit summary in their own chat; the order in the care-team group | `TELEGRAM_BOT_TOKEN`, `TELEGRAM_PATIENT_CHAT`, `TELEGRAM_TEAM_CHAT` | Create a bot with [@BotFather](https://t.me/BotFather), send it `/start`, add it to the team group, then `npm run telegram:chats` |
| **Slack** | The nurse's order, e.g. in `#nurse-station` | `SLACK_WEBHOOK_URL` | Your Slack app → Incoming Webhooks → Add to a channel |
| **Notion** | The visit note as a page in the clinic's visit-notes database | `NOTION_TOKEN`, `NOTION_DATABASE_ID` | Create an internal integration, then connect it to the database (••• → Connections) |
| **Google Docs** | The visit note as a Google Doc | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | A "Desktop app" OAuth client with the Drive, Calendar and Gmail APIs on, then `npm run google:auth` once |
| **Google Calendar** | The follow-up ("Tuesday morning" → Tue 09:00, 20 min) | same sign-in | |
| **Gmail** | The patient's summary by email | same sign-in, `GMAIL_PATIENT_TO` | The patients here are invented, so their letters go to `GMAIL_PATIENT_TO` instead; invented addresses are never emailed |

```bash
cp apps/server/.env.example apps/server/.env   # then fill it in
npm run connectors:test                         # ● connected · ○ not connected · × failed
```

The lens shows where everything went: **Close** lists each part with its apps, **Sent** shows ● sent, ○ preview or × failed per part. One app failing never blocks the others.

<br>

## Repo map

```
apps/
  glasses/     Even Hub plugin: lens layout, gestures, mic stream          → apps/glasses/README.md
  server/      the visit: speech → facts → lens, memory, one-tap outputs   → apps/server/README.md
  stt/         local Whisper worker (Python, faster-whisper)               → apps/stt/README.md
  web/         Consult Studio: browser mic, live transcript, fix a line, outputs
  site/        the Even Consult website
packages/
  protocol/    every message between server, glasses and studio
  rules/       medicines, interactions, warning signs, NLM code tables
  fixtures/    invented patients and their visit history
eval/visits/   scripted consultations for the tests, the bench and the demo
tools/         terminology builder (NLM), cross-platform env helper
docs/media/    the images in this README
```

<br>

## Safety and privacy

- **No diagnosis.** Consult says Ask, Check or Note, from fixed rules a clinician can read, each with its source. The doctor decides and confirms everything before it leaves the room.
- **Quiet unless sure.** One suggestion at a time; what was heard, the record line and the source are one swipe away ("Why this note").
- **Consent first, nothing kept.** Speech is recognised on the clinic's own machine and no audio is written to disk. Memory is local JSON in `.local/` (git-ignored).
- **Invented data only.** Every patient, visit and record here is made up. Not for clinical use.
- **Connectors carry invented data here.** With real patients, only channels covered by a BAA should carry health data (Google Workspace and Slack offer one; Telegram bots and Notion are for the demo and non-clinical messages), and the patient opts in to messages.
- **The real path:** a scribe that drafts notes, with reference-only safety cues that show their source, plus BAAs with every vendor (speech, LLM, Google, Slack) and health data kept in-country.

<br>

## Built during the hackathon

Everything in this repo was written from **27 Nov 2026**, inside the build week (see the commit history). What existed before 23 Nov and is used here:

- Even Realities' official `asr` template (MIT), the starting point for `apps/glasses`; the Even Hub SDK, CLI and simulator
- [faster-whisper](https://github.com/SYSTRAN/faster-whisper) and the Whisper large-v3-turbo weights (MIT)
- RxNorm (via RxNav) and ICD-10-CM (via NLM Clinical Tables) from the U.S. National Library of Medicine
- Open-source libraries: TypeScript, Vite, ws, tsx, Vitest, NumPy
- Fonts: Hanken Grotesk, Oxanium, Doto (Google Fonts, OFL)

**Tracks:** 04 · AI Assistants & Work (Google Workspace: Docs, Calendar, Gmail; Notion) and 01 · Messaging (Telegram bot for patients and the care team; Slack).

<details>
<summary><b>Feature requests for the Even Hub SDK</b></summary>

1. Keep the microphone and lens alive while the Even app is in the background: a consultation outlives a phone screen lock.
2. A sign-in flow inside the WebView for Google and Slack, so a clinic can connect its accounts without a separate page.
3. Access to the second depth layer the G2 OS already has, so an urgent note can sit in front of the running lines.
4. IMU in the simulator, to test head-tilt gestures without glasses.
5. A text fade or highlight transition on containers, so a new line can arrive without a full redraw.

</details>

<br>

## Credits

- Product imagery on the website: **Even Realities**, linked from their site, not copied into this repo.
- Photos: [Unsplash](https://unsplash.com) (the patient portrait and the hand on the arm); the doctor wearing G2 was supplied by the team.
- This product uses publicly available data from the U.S. National Library of Medicine (NLM), National Institutes of Health, Department of Health and Human Services; NLM is not responsible for the product and does not endorse or recommend this or any other product.

<div align="center">
<br>
<sub>Even Consult · a concept for Even Realities G2 · built for Heads Up 2026</sub>
</div>
