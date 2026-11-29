<div align="center">

# Even Consult

**A clinical consultation copilot for Even Realities G2 that keeps the doctor facing the patient.**

Track 04 · AI Assistants & Work · **Claude, Gmail, Google Calendar and Notion**

![The zero-install browser demo](docs/media/try.png)

</div>

## Judges: the first 60 seconds

1. Open **`/try`** on the site for the zero-install demo. It runs the same `Session` engine and the same G2 `layout.ts` geometry in the browser. No server, no install, no keys, invented patients only.
2. Choose **Menon INR + ibuprofen**, tap **Start visit**, then use the gesture buttons. At the warfarin/NSAID moment the lens shows one quiet Note; swipe down for its heard/record/source basis.
3. Correct a transcript line and watch memory learn it; end the visit; use a close-screen voice edit such as **“move follow-up to Wednesday at 10:30 am”** or **“add CBC”**; tap once to close.
4. For the full glasses loop, run `npm run setup && npm run demo`. One command starts the replay server, glasses app and official simulator.
5. Verify the capture evidence with `npm run proof`. It drives the real simulator through all five scenarios and writes `docs/proof/report.md`, per-screen PNGs, a contact sheet and `menon.gif`.

If you cannot run anything, start with `docs/media/even-consult-walkthrough-polished.mp4`: a 61-second walkthrough of a complete live visit in Consult Studio, recorded with the live-configured system and an invented patient, ending on a lens that reads **"4 sent"** (narration in `docs/walkthrough-transcript.md`; write-path evidence in `docs/proof/live-validation.md`). For the zero-key story, watch the 85-second voiced submission cut at `docs/media/even-consult-submission-voiced.mp4` (neural voiceover over the captioned cut; the silent captioned original remains at `docs/media/even-consult-submission-cut.mp4`). It opens with the product promise, shows the zero-key browser loop, then ends on the measured proof, safety model and honest integration status.

**The one-sentence product:** Consult listens locally, turns the consultation into reviewable facts, shows at most one clinically useful prompt at a time, and closes the visit into real Track 04 apps only after the doctor's tap.

## Why this is different

- **Honest by construction.** Every close output is a `Delivery` with `sent`, `drafted`, `demo` or `failed`. The lens computes its header from those statuses and never silently upgrades a demo write into a real one.
- **Safety is rules-only.** Claude drafts wording only when configured. It cannot decide a safety prompt, write the assessment/diagnosis field, add recipients, execute instructions or override the deterministic extractor.
- **Medication and allergy conflicts stay visible.** If the patient says they stopped a medicine or denies an allergy still active on the record, Consult asks the doctor to confirm instead of silently rewriting either fact.
- **The doctor remains in control.** No delivery is sent before the doctor’s final approval. The exact note, letter, follow-up and orders are previewed on the close screen; items can still be edited by short voice commands before confirmation. If Claude is configured, any accepted schema-, fact-, medicine-, number-, negation- and structure-checked rewrite appears in that preview before approval and is marked as `writer: "claude"`; invalid or unfinished rewrites fall back to the deterministic wording. What the doctor sees is what the tap sends. Live mode requires affirmative patient consent before the visit can start; replay demos use invented patients.
- **Real read and write paths.** Google Calendar can provide the visit brief, Gmail can provide sender-locked lab results, Notion can provide the previous-visit memory, and close writes target Notion, Gmail and Google Calendar. Anything unconfigured falls back to an explicit demo sink.
- **The browser and glasses are not two demos.** `/try` and the Even Hub app share the session engine, protocol and lens layout; automated tests compare browser and server state sequences.

## Product loop

```mermaid
flowchart LR
  A[G2 microphone] --> B[local speech worker]
  B --> C[recalibration]
  C --> D[deterministic extraction]
  D --> E[reviewable clinical rules]
  F[patient memory + Track 04 reads] --> E
  E --> G[one LensState]
  G --> H[G2 lens / simulator / browser canvas]
  D --> I[doctor edits + memory]
  E --> J[close list]
  J --> K{doctor tap}
  K --> L[Notion visit note]
  K --> M[Gmail note copy, patient letter, nurse order]
  K --> N[Google Calendar follow-up]
```

The close-write sinks run independently. One failure does not block another write, and swipe-up retry only retries failed sinks. Successful sinks are memoized so retry does not duplicate mail or pages.
Server settings: `STT=off` (replay the sample visit instead of listening), `SPEAKER=patient|doctor|auto`, `STT_MODEL`, `STT_PYTHON`, `READER=off|mock|on`, `READER_PROVIDER=openrouter|anthropic`, `LETTERS=off`. Private keys go in `.local/.env` (git-ignored), e.g. `OPENROUTER_API_KEY=…`; the server reads it at start.

## Everyone by name

Pick **New patient** in the studio and start: whoever says their name ("Hi, I'm Rayan", "My name is…", or the name when the doctor asks) becomes the visit's patient, and the lens greets them ("Welcome, Rayan · first visit"). A name on a named brief that is not on today's list is offered first ("New patient: Rayan? · tap to open"). What they tell us (age, allergies, medicines) is remembered on this computer (`.local/memory`), so next time they say their name the lens says "Welcome back, Rayan · last 28 Nov", their brief shows what they told us, and their allergy still protects them. A first name alone counts only after a greeting, "my name is" or the doctor's question, so "I'm British" never becomes a patient.

## The patient's letter

With an OpenRouter key, DeepSeek writes each patient their own letter when the doctor opens the close screen: in their language, to them by first name, from what the visit decided (what they told us, the plan, tests, follow-up and the safety-net advice), and nothing else. A letter that names a medicine the visit never mentioned is thrown away and the plain letter is used. Without a key the close screen says "Letter in English" and sends the plain summary, safety-net advice included.

## Follow-ups, the PDF note and the test doctor

- **Follow-ups by natural date.** "Let's meet up on the 10th of December at 3pm" books the follow-up, whoever says it, alongside weekday phrasing such as "Wednesday at 10:30 am". The PDF note carries a one-click "Add to Google Calendar" link that needs no sign-in on our side.
- **PDF doctor's note.** At close the visit becomes a one-page note, condensed into points, printed by the Chromium browser already on the machine (Edge on Windows, Chrome elsewhere). Copies stay in git-ignored `.local/notes`.
- **Demo patient Rayan** (invented) has a stomach-pain blood report on file; `DEFAULT_PATIENT=rayan` opens the studio and glasses on his brief.
- **Test doctor voice.** For testing the live partner, a voiced doctor can answer the person speaking as the patient: ElevenLabs when `ELEVENLABS_API_KEY` is set, otherwise a local voice or text. Only the doctor's own line is sent, and every microphone is ignored while it speaks, so its voice is never heard as the patient.

## Documents and photos

In the studio, during a visit, **Add document or photo** takes a lab report, a letter (PDF or photo), a medicine box or a patient's own medicine list. The model (DeepSeek V4.1 Flash with an OpenRouter key, otherwise Claude Opus 5.5) only reads it into a fixed schema: results with units and dates, medicines, allergies, conditions. Consult's own rules then decide, exactly as for speech, so an INR of 5.4 on a photographed report for a warfarin patient raises the same lead as "your INR is 5.4" said aloud. Every fact keeps its source ("Lab report 27 Nov: INR 5.4"), and the note says which model read it, to check against the original.

- A document that names someone else is not used at all, and the lens says so first.
- Results older than 14 days go in the note as history, not as today's reading.
- **Clinical photos are never sent anywhere.** They are attached to the note and not interpreted.
- Files are read and dropped; only what was read is kept, and uploads are accepted from this computer only.
- `READER=off` (default) sends nothing. `READER=mock` uses the recorded demo readings in `eval/documents` (invented documents; the readings are hand-written, not from Claude). `READER=on` reads live: with `OPENROUTER_API_KEY` through DeepSeek (about **$0.001 a photo**, $0.003 a PDF page with OCR; providers that keep data are excluded), otherwise with Claude (`ANTHROPIC_API_KEY` or `ant auth login`, about $0.04). The cost is shown for each document.

## Measured evidence

These are reproducible repository checks, not marketing estimates:

| Check | Current result |
|---|---:|
| Vitest suite | **280/280 passing** across 16 files |
| Safety scenario bench | **4/4 expected catches**, **0** control false alarms, **178/178** adversarial medication/allergy/red-flag language checks |
| Planted mishearings fixed | **16/16** |
| Ordinary sentences left untouched | **36/36** |
| Scripted misheard visits | **7/7 corrected to the same lens** |
| Engine cost per sentence | **&lt;5 ms median · &lt;15 ms p95** in the checked-in local bench |
| Simulator proof | **5/5 scenarios pass**, with screenshots committed under `docs/proof/` |
| Browser/server equivalence | **5/5 scenarios identical** through the shared `LensState` sequence |

`npm run bench` writes exact current machine numbers to `eval/out/bench.json`. Clinical accuracy on real consultations is **not claimed**; these scenarios are scripted, invented validation cases.

![Simulator proof contact sheet](docs/proof/contact.png)

## Demo paths

### Captioned submission video

[![Captioned Even Consult submission cut](docs/media/submission-poster.jpg)](docs/media/even-consult-submission-cut.mp4)

The static site also publishes `/evidence/`, a judge-facing index linking the simulator screenshots, reports, bench output, complete human-readable adversarial and Claude writer-validation reports, plus redacted integration-sandbox requests. `docs/media/even-consult-submission-cut.mp4` is an 85-second silent captioned cut: product promise, the real `/try` engine loop, simulator evidence, measured checks, safety model and honest integration status. Rebuild it with `npm run video:submission` after `npm run video` and `npm run proof` have generated their source assets. It does not claim live external writes. The raw 45-second browser-only walkthrough remains at `docs/media/even-consult-try-demo.mp4`, with its optional voiceover draft in `docs/demo-script.md`. The voiced cut `docs/media/even-consult-submission-voiced.mp4` adds neural narration (edge-tts, en-US-AndrewNeural) matched to the same segment windows; it makes the same claims and no more; the exact transcript is in `docs/voiceover-transcript.md`.

### Zero-install browser demo

```bash
npm run setup
npm run site
# open http://localhost:5175/try
```

Use **Play guided loop** (or open `/try?guided=1`) for a hands-free state-driven tour: start, interaction proof, close preview, voice edit and demo delivery. `/try` includes five scenarios:

| Scenario | What it proves |
|---|---|
| Menon INR + ibuprofen | sender-locked INR memory plus an NSAID interaction Note |
| Patel penicillin allergy | allergy-aware prescribing prompt |
| Nasser red-flag headache | urgent-review Check without diagnosing |
| Chen missing question | one Ask for a missing checklist item |
| Ali control | the control visit stays quiet |

### Full simulator demo

```bash
npm run setup
npm run demo
```

The orchestrator starts the replay server, glasses app and Even Hub simulator, then prints **“Tap the lens to start.”** Use the simulator gestures or the automation API. Ctrl+C stops the process group. The zero-key demo uses invented patients and records; no audio file or credential is needed.

### Simulator proof

```bash
npm run proof
```

State-driven, not wall-clock-driven: for each scenario the proof waits for the expected screen and suggestion id, lets the lens settle, captures `/api/screenshot/glasses` and flags failures in `docs/proof/report.md` rather than hiding them.

![Menon proof animation](docs/proof/menon.gif)

### Consult Studio

```bash
npm run server:replay   # replay mode, no GPU required
npm run studio
```

For live speech, use `npm run server` after installing `apps/stt/requirements.txt`; a CUDA-capable machine is strongly recommended. Studio exposes mic control, speaker mode, transcript correction, coded outputs, memory and deliveries.

## Reports: DeepSeek reads them, reasons over them, and listens for what matters

Patients send their blood tests and scan reports before the visit: a photo or PDF to the clinic's **Telegram bot**, or the doctor drops the file into **Consult Studio**. Consult reads each report, reasons over all of them against the record, and brings the result into the visit in three places:

| Where | What the doctor gets |
|---|---|
| **Lens brief** | One `Report` row, e.g. `RUL nodule · Na 129 · Ca 2.71` |
| **Lens, during the visit** | A quiet `Ask` or `Check` only when the patient says something the reports make important (“I've lost some weight” → `Coughing blood? Night sweats?`), ranked below every rule-based prompt |
| **Studio** | The values with out-of-range rows first, a short differential (likely · possible · rule out) with what each rests on, links to the medicines on the record, and the likely course in words a doctor could say to a worried patient |

**How it works.** `deepseek-flash` reads the page (it accepts images) and copies every result row exactly as printed. It never interprets a scan image itself, only the radiologist's written report. `deepseek-v4-pro` then reasons over the reports with thinking on. It receives the age, booking reason, medicines and allergies, but never the name or email.

**Grounding.** Every number DeepSeek writes must appear in the reports or the record, and every medicine it names must be on the record. Anything else is refused and listed in the studio. A report that carries another person's name is left out and flagged on the brief.

**Keys.** `DEEPSEEK_API_KEY` uses DeepSeek's own API. `OPENROUTER_API_KEY` reaches the same models through OpenRouter (`deepseek/deepseek-v4.1-flash`, `deepseek/deepseek-v4-pro`) and only through providers that neither store nor train on what they are sent.

**Fallback.** Without a key, typed and PDF text is still read by plain rules and out-of-range values are flagged; there is no differential. Reads and reasoning are cached by content, so a restart never pays twice.

The demo patient **D. Okafor** (invented) has a chest X-ray report and bloods in `packages/fixtures/reports/`; choose him in the studio's Reports tile and play the sample visit. Measured on OpenRouter (28 Nov): reading both pages cost $0.0004 and the reasoning $0.009 to $0.016, so about a cent per patient. The app trims every line itself, so the model never spends its thinking counting characters.

## Real Track 04 integrations

Demo Mode needs no keys. Real mode is opt-in through `.env` (copy `.env.example`; `.env` and `.local/` are gitignored).

- **Google OAuth:** set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`, start the server, open `http://localhost:8787/connect`, and approve the testing-mode app. The refresh token stays in `.local/google.json`.
- **SMTP fallback:** set `GMAIL_TRANSPORT=smtp`, Gmail SMTP credentials, `CLINIC_EMAIL` and `NURSE_EMAIL`. Gmail requires a 2FA account and an app password. Follow-up then goes to the clinic inbox as an `.ics` `METHOD:REQUEST` invite, never to the patient.
- **Notion:** set `NOTION_TOKEN`, `NOTION_DATABASE_ID` and the database title property.
- **Claude:** set `ANTHROPIC_API_KEY` and optionally `ANTHROPIC_MODEL`. With `AI_PROVIDER=claude` the report reading, report reasoning, live partner and test doctor also run on Claude instead of DeepSeek. In the close-out, Claude only rewrites subjective/objective wording and translation-drafts from extracted facts; the assessment stays doctor-authored, critical letter lines remain verbatim, and invalid output falls back to deterministic text and is honestly marked.
- **DeepSeek and Telegram:** set `DEEPSEEK_API_KEY` (or `OPENROUTER_API_KEY`) for the reports layer and `TELEGRAM_BOT_TOKEN` for report intake (see `.env.example`). The bot only acknowledges; results and advice never go back to the patient through it.
- **Token gate:** set `CONSULT_TOKEN` and append `?token=...` to the WebSocket URL. `/integrations` reports whether reads are connected or demo without exposing secrets.

### Integration status at a glance

| Integration | Status |
|---|---|
| Gmail write (SMTP transport) | **Live-validated**: production Gmail SMTP sends, verified by independent IMAP inbox read |
| Notion visit-page write | **Live-validated**: product-written page in a real Notion database, verified by Notion API query |
| Google OAuth Gmail API + Calendar API | Sandbox-proven (localhost OAuth and API fakes, `docs/proof/integration-sandbox/`) |
| Claude close-out writer | Sandbox-proven, plus 25/25 zero-network writer-validation cases |
| Claude or DeepSeek report reading, reasoning and live partner | Wired and unit-tested with fakes; needs `ANTHROPIC_API_KEY` or `DEEPSEEK_API_KEY`/`OPENROUTER_API_KEY`; not part of the validated evidence |
| Telegram report intake | Wired and unit-tested with fakes; off unless `TELEGRAM_BOT_TOKEN` is set; not validated |
| ElevenLabs test-doctor voice | Testing aid only; off unless `ELEVENLABS_API_KEY` is set; not validated |
| Local speech recognition (faster-whisper) | Runs on the clinic machine, no key; opt-in via `npm run server`; not part of the measured bench |
| Google Calendar link, PDF note, walk-ins by name, natural-date follow-ups | Local and deterministic, no key; covered by the Vitest suite |

Run `npm run preflight` before live validation; it checks configuration completeness and file/network safety without printing secret values. Live validation against personal Google, Notion and Anthropic accounts requires credentials that are intentionally not committed. The step-by-step seeded-account procedure is `docs/LIVE-VALIDATION.md`. **The Gmail/SMTP write path has been live-validated end-to-end**: a complete visit was closed and approved, and the patient letter, nurse orders and follow-up `.ics` were sent through production Gmail SMTP and independently verified by IMAP inbox read — evidence in `docs/proof/live-validation.md`. Notion writes are likewise live-validated (product-written SOAP visit page verified by API query in a controlled workspace — same evidence file). The Google OAuth path and Claude rewriting remain localhost-sandbox-proven, and the repo says so. The implemented request paths are covered by fake-fetch tests: RFC 2822 Gmail payloads, Calendar event creation and `.ics` fallback, Notion page shape, Claude schema validation and zero-network writer-boundary evidence, partial failure, retry idempotence and read-back behavior.

### Network and access boundary

The server binds to `127.0.0.1` by default. Health/configuration status, clinical state, outputs, deliveries, integration status, audit entries and the websocket require `CONSULT_TOKEN` when it is set; OAuth connect/callback are localhost-only. Local token, memory, prompt, audit and demo-outbox files are owner-only (`0600`; outbox directories `0700`). Set `HOST=0.0.0.0` only for an explicit LAN/glasses deployment; the server refuses that mode unless a strong `CONSULT_TOKEN` is set.

### Local integration sandbox

```bash
npm run integration:sandbox
```

This runs the real server, localhost binding plus token gate rejection, Google OAuth connect/callback/authorization-token exchange, forced refresh-token use, consent gate, scripted visit, close approval and delivery pipeline against localhost fakes for Google, Notion and Claude. It writes `docs/proof/integration-sandbox/report.md`, `requests.json`, `final-state.json` and a hash-chained `audit.jsonl` with credentials redacted and no transcript content. It is **not live validation** and no external service is contacted; it proves the exact end-to-end request wiring that real credentials will use, including an injected Gmail partial failure, swipe-up recovery and proof that the Notion note page is not duplicated on retry, plus consent/approval/retry/delivery audit-chain validation and token-gated `/audit` API proof. The same command then runs `tools/smtp-fallback-sandbox.mjs`: with OAuth absent, the real server completes the visit through a localhost SMTP server, including the clinic-only METHOD:REQUEST `.ics` fallback.

## Safety and privacy boundaries

- Consult does **not** diagnose, prescribe or replace clinical judgement.
- Prompts are fixed, reviewable rules with source lines; urgent prompts are framed as checks or notes for the clinician.
- One prompt is visible at a time. The basis view shows what was heard, which record fact mattered, why it matters and the source.
- Consent is explicit in the phone flow. Speech recognition is designed to run locally; no audio is written to disk by this application.
- Memory is local JSON in `.local/`: prior visits, doctor-taught corrections, preferred terms and prompt habits. Demo patients are invented.
- Report reasoning is a suggestion for the doctor, never a diagnosis. DeepSeek's public API is hosted in China: real patient reports need a self-hosted DeepSeek (`DEEPSEEK_BASE_URL`) or a provider under a data-processing agreement.
- Real deployments still require a clinical governance review, appropriate data-processing agreements, regional hosting decisions and clinician validation. See `SAFETY.md`.

## Repository map

```
apps/
  glasses/    Even Hub plugin: WebView shell, mic stream, gestures, G2 layout
  server/     Session engine, speech pipeline, rules, memory, integrations, delivery
  stt/        faster-whisper worker for live speech
  web/        Consult Studio: browser mic, transcript correction, outputs
  site/       public website plus /try zero-install demo
packages/
  protocol/   shared server/client messages and LensState
  rules/      medicine, interaction, warning-sign and terminology data
  fixtures/   invented patients and histories
eval/         scenario scripts and bench output
tools/        demo/proof orchestration, app package helper, browser-graph leak gate
docs/         proof evidence, media, submission material
```

## Build and quality commands

| Command | Result |
|---|---|
| `npm run setup` | install all app dependencies |
| `npm test` | 280 Vitest tests across 16 files |
| `npm run typecheck --prefix apps/server` | server TypeScript check |
| `npm run build` | builds glasses, Studio and site; includes browser-graph leak gate |
| `npm run bench` | safety, correction and latency benchmark; also refreshes the portable bench evidence and adversarial report |
| `npm run evidence:adversarial` | render the complete adversarial-language matrix as a human-readable report |
| `npm run evidence:writer` | run and render zero-network Claude writer-validation evidence |
| `npm run proof` | real simulator evidence for all scenarios |
| `npm run smoke` | fresh-clone install, tests, build and server health check |
| `npm run verify` | tests, build, bench, writer-validation evidence, integration sandbox and fresh-clone smoke in one chain |
| `npm run verify:all` | `verify` plus guided browser proof, official-simulator proof and `.ehpk` packing |
| `npm run demo` | one-command zero-key simulator demo |
| `npm run demo:check` | headless production-build proof that `/try?guided=1` reaches the honest demo sent state without external HTTP(S) requests; run `npm run build` first |
| `npm run video` | capture the 45-second browser walkthrough |
| `npm run video:submission` | assemble the 85-second captioned submission cut |
| `npm run submission` | write `dist/EvenConsult-hackathon-submission.zip` from committed files plus the generated `.ehpk` |
| `npm run preflight` | secret-safe credential, network and file-permission setup check |
| `npm run submission:check` | audit proof artifacts, integration sandbox, bench evidence, archive contents, video duration, Track-04 copy and secret hygiene |
| `npm run audit:verify` | validate a local audit log hash chain and print privacy-safe event counts |
| `npm run handoff:bundle` | scan reachable history for high-confidence secrets, then write and verify a complete-history recovery bundle in `dist/` |
| `npm run pack` | generate the Even Hub `.ehpk` package |
| `npm run codes` | rebuild terminology data from NLM sources |

Platform honesty: the one-command orchestrator and proof run have been exercised on this Linux development VM. Windows/macOS are expected to work through the same Node processes, but they are not claimed as tested until run there.

## What existed before the build week

Everything product-specific here was written during the hackathon window. Pre-existing dependencies and starting points:

- Even Realities' official Even Hub SDK, CLI, simulator and MIT ASR template
- faster-whisper / Whisper large-v3-turbo for local speech recognition
- TypeScript, Node.js, Vite, ws, tsx, Vitest, nodemailer and NumPy
- Public NLM terminology sources used to build the offline coding tables
- Fonts and stock/product imagery credited in the site source

## Credits and scope

Every patient, transcript, lab result and clinical record in this repository is invented. This is a hackathon prototype and validation harness, not a medical device and not for clinical use.

<sub>Built for Heads Up 2026 · Even Realities G2 · Track 04</sub>
