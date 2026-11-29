# DoraHacks submission draft

## Project name

Even Consult — the consultation, closed before the next patient sits down.

## One-line description

A privacy-first clinical copilot for Even Realities G2 that keeps the doctor facing the patient, shows only reviewable safety-relevant prompts, and closes the visit into Claude-assisted text, Gmail, Google Calendar and Notion after one doctor-controlled tap.

## Problem

Clinicians lose eye contact and time to documentation. Typing during a consultation makes care feel transactional; typing after it creates backlog, omissions and delayed follow-up. Existing ambient-scribe tools often behave like black boxes: they generate long notes, hide provenance, and make it hard to tell what was actually sent.

The result is a trust problem as much as a workflow problem. A doctor cannot safely delegate documentation to a system that cannot explain why it interrupted, what it heard, or whether an external write really happened.

## Who it is for

The first users are busy primary-care and outpatient clinicians using lightweight wearable displays. The patient benefits because the doctor stays present; the clinic benefits because notes, follow-up, patient instructions and nurse orders are prepared before the next consultation begins.

## What we built

Even Consult is an Even Hub application plus a local consultation server:

1. G2 captures the consultation audio and shows only the minimum useful lens state.
2. Local speech recognition produces running and final transcript segments.
3. Deterministic recalibration corrects medicine names using the doctor's own correction history and the patient's medication context.
4. A deterministic extractor turns sentences into clinical facts: symptoms, negations, medicines, allergies, orders, measurements, follow-up and plan.
5. Reviewable rules produce at most one Note, Check or Ask prompt. Swipe-down shows exactly what was heard, which record fact mattered, why it matters and the source.
6. The doctor controls the visit with taps, double taps, swipes and the ring. Transcript corrections rebuild the visit state and teach future corrections.
7. At close, the exact outputs are previewed before approval — including any accepted fact-grounded Claude rewrite — and only recognized doctor-attributed voice commands such as “move follow-up to Wednesday at 10:30 am”, “no letter” or “add CBC” can still edit the close outputs.
8. After the doctor taps, Consult writes the visit note to Notion and Gmail, the follow-up to Google Calendar, the patient letter to Gmail and the nurse order to Gmail. Unconfigured sinks remain explicitly marked as demo output.

Also in this build (each item states its honest status):

- **Follow-ups by natural date** ("let's meet on the 10th of December at 3pm"), from either speaker, with a one-click "Add to Google Calendar" link on the PDF note. Deterministic and unit-tested; the link needs no key.
- **One-page PDF doctor's note**, condensed into points, printed locally by the browser already on the machine. No key; copies stay in git-ignored `.local/notes`.
- **Walk-in patients by name**: whoever says their name becomes the visit's patient, and what they told us is remembered locally for the next visit. Deterministic and unit-tested. An invented demo patient, Rayan, ships with a report on file (`DEFAULT_PATIENT=rayan`).
- **Reports and documents**: a lab report, letter or medicine list is read into a fixed schema and Consult's own rules decide what matters; reasoning over reports adds a grounded differential in the studio. The zero-key demo uses recorded readings (`READER=mock`); live reading and reasoning are wired for DeepSeek (`DEEPSEEK_API_KEY` or `OPENROUTER_API_KEY`) or Claude (`AI_PROVIDER=claude` + `ANTHROPIC_API_KEY`) and need a key. Not part of the live-validated evidence.
- **Live partner**: after each patient sentence, the configured model may surface one grounded connection to the reports, ranked below every rule-based prompt. Wired; needs a DeepSeek or Claude key. Not live-validated.
- **Report intake by Telegram bot**: patients send a photo or PDF of a report; the bot only acknowledges. Wired, off unless `TELEGRAM_BOT_TOKEN` is set. Not live-validated.
- **Live speech** uses a local faster-whisper worker (no cloud audio, no key; a GPU is recommended). For testing, a voiced "test doctor" can answer out loud through ElevenLabs when `ELEVENLABS_API_KEY` is set; only the doctor's own line is sent. Both are optional and outside the validated evidence.

The zero-key demo always works with invented patients; its automated production-build guided-loop proof also records that the browser run makes no external HTTP(S) requests. The same engine and lens layout also run directly in the browser at `/try`, so judges can test the interaction without installing anything.

## Why it fits Track 04

- **Claude:** optional writer for subjective/objective wording and patient-letter language, constrained to extracted facts with schema, medicine, number, negation, instruction, grounding, letter-length and letter-structure checks; the assessment/diagnosis field remains doctor-authored and critical patient-instruction lines stay verbatim.
- **Gmail:** sender-locked lab-result reads; visit-note copy, patient letter and nurse order writes; SMTP fallback with `.ics` follow-up invite when OAuth is unavailable.
- **Google Calendar:** read the next matching consultation for the brief and write the follow-up event.
- **Notion:** read previous-visit memory and write the structured visit page.

The important point is not the number of API calls. It is the loop: read context before the visit, assist quietly during it, and write only after clinician confirmation.

## Demo instructions

**Recommended video:** `docs/media/even-consult-walkthrough-polished.mp4`, a 61-second walkthrough of a complete live visit in Consult Studio, recorded with the live-configured system and an invented patient. The final lens frame reads **"4 sent"**: visit note (Notion + Gmail), follow-up invite, patient letter and nurse order all genuinely delivered. Narration: `docs/walkthrough-transcript.md`.

An 85-second submission cut is also included: the voiced version at `docs/media/even-consult-submission-voiced.mp4` or the silent captioned original at `docs/media/even-consult-submission-cut.mp4`. It combines the zero-key browser loop, official-simulator evidence, measured checks, safety model and honest integration status, and it does not claim live external writes.

Integration status: the **Gmail/SMTP write path is live-validated** (real production sends, verified by independent IMAP inbox read) and **Notion writes are live-validated** (a product-written visit page in a real Notion database, verified by Notion API query); both are documented in `docs/proof/live-validation.md`. The Google OAuth Gmail/Calendar API path and Claude rewriting remain sandbox-proven and are labelled as such. The raw 45-second browser walkthrough remains at `docs/media/even-consult-try-demo.mp4`, with an optional voiceover draft in `docs/demo-script.md`.

1. Open the site `/try` page and choose **Menon INR + ibuprofen** — or press **Play guided loop** / open `/try?guided=1` for the same state-driven tour automatically.
2. Start the visit and wait for the warfarin/NSAID Note.
3. Swipe down to inspect the basis.
4. Correct a transcript line, then watch the correction appear in memory.
5. End the visit, use a close-screen voice edit, and tap once to send.
6. Confirm that demo deliveries are honestly labelled as demo.

For the full simulator run:

```bash
npm run setup
npm run demo
```

For reproducible proof:

```bash
npm run verify      # tests, build, bench, writer-validation evidence, integration sandbox and fresh-clone smoke
npm run verify:all  # adds official-simulator proof and .ehpk packing
npm run submission  # write the upload archive
npm run submission:check  # audit the package, evidence, copy and secret hygiene
```

## Evidence

The static site exposes `/evidence/` as a judge-facing artifact index: simulator screenshots/reports, bench output, the complete human-readable adversarial clinical-language and Claude writer-validation case reports, integration-sandbox request logs and the captioned submission cut are all inspectable without running the app.

- 280/280 automated tests passing, including exact spoken-clock-time voice edits.
- 4/4 expected scenario catches; zero control false alarms.
- 16/16 planted mishearings corrected; 36/36 ordinary sentences untouched.
- 5/5 browser/server LensState equivalence scenarios.
- 178/178 adversarial clinical-language cases, with every case row inspectable in `docs/proof/adversarial-report.md`.
- 25/25 zero-network Claude writer-validation cases, covering compliant rewrites, protocol failure, transcript laundering, negation/number drift, clinical directives, critical-letter-line tampering and injection content.
- 5/5 official-simulator proof scenarios passing, with screenshots in `docs/proof/`.
- `npm run proof` is state-driven and reports failures rather than hiding them.
- `npm run integration:sandbox` runs the real server, Google OAuth flow and delivery pipeline against clearly labelled localhost Google/Notion/Claude fakes; artifacts in `docs/proof/integration-sandbox/` prove request wiring, concurrent OAuth refresh deduplication, partial-failure visibility, swipe-up retry recovery and Notion retry idempotence without claiming live external writes. It also runs `docs/proof/smtp-fallback-sandbox/`, proving the OAuth-absent SMTP fallback end-to-end through localhost SMTP, including a clinic-only METHOD:REQUEST calendar invite.

These results validate the engineering harness. They are not clinical validation.

## Honesty and safety

Consult does not diagnose or prescribe. Safety prompts come only from deterministic rules. Claude is not in the decision path. Nothing external is sent until the doctor taps. Live mode requires affirmative patient consent before the visit can start. Delivery status is computed as `sent`, `drafted`, `demo` or `failed`; partial failure remains visible and retryable. Every repository patient and transcript is invented.

## What is novel

The combination is the product: wearable-first interaction, one-at-a-time explainable prompts, doctor-taught speech correction, close-screen voice edits, and a delivery model that is honest down to the lens pixels. The browser demo is not a mockup: it runs the same session engine and layout code as the glasses build.

## Business path

The initial wedge is a clinician-controlled documentation copilot for small outpatient clinics. The first paid deployment would be a supervised pilot with local speech processing, clinic-controlled storage, audit logging and a narrow formulary/rule pack. Expansion comes from specialty-specific checklists, additional terminology packs and validated integration partners. Clinical governance and regulatory review are required before real patient use.

## What existed before the hackathon

The project builds on the official Even Hub SDK, CLI, simulator and MIT ASR template; faster-whisper; TypeScript/Node/Vite/ws/tsx/Vitest/nodemailer/NumPy; and public NLM terminology data. Product engine, scenario corpus, lens layout, browser demo, proof harness, integrations and submission materials were built during the hackathon window.

## Five Even Hub SDK feature requests

1. A supported background-audio lifecycle so a consultation can continue when the phone screen locks or the user briefly leaves the Even app.
2. A first-party WebView OAuth/connect flow for approved clinic services, with a clear callback contract.
3. Deterministic simulator input and screenshot APIs documented as stable SDK surfaces, including gesture timing and screen identifiers.
4. Layered lens containers or z-priority control so urgent notes can be visually separated from ordinary transcript lines without full redraw tricks.
5. A native text-input simulation path for tests and demos, letting automation reproduce short spoken commands without relying on a browser-only workaround.

## How did you hear about this hackathon?

Through the hackathon announcement shared with our team community.

## Repository disclosure / known limits

- Zero-key demo, simulator proof, tests, bench and browser demo are reproducible now.
- `npm run submission` writes `dist/EvenConsult-hackathon-submission.zip`, a clean source archive from committed files plus the generated `.ehpk`; `npm run submission:check` audits the archive, proof artifacts, video duration, Track-04 copy boundaries and high-confidence secret patterns.
- Real Google/Notion/Anthropic paths are implemented and fake-fetch tested. Gmail/SMTP and Notion writes have been live-validated with controlled test accounts (`docs/proof/live-validation.md`); the Google OAuth Gmail/Calendar API path and Claude remain sandbox-proven, and the DeepSeek, Telegram and ElevenLabs paths are wired but need keys and are not validated. Credentials are never committed to the repository.
- The one-command orchestrator and proof harness have been exercised on the Linux development VM. Other desktop platforms should work through the same Node processes but are not claimed as tested.
- No real patient data should ever be used with this prototype.
