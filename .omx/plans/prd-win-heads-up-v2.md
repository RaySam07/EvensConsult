# PRD v2: Even Consult, "singularity" edition (deliberate mode)
Builds on prd-win-heads-up.md (v1, approved). v1 PR1-PR5 remain the foundation; v2 adds the wow layer, the proof layer and the judge-ease layer, then cuts everything to a 48h budget.

## New evidence
- `evenhub-simulator --aid <device>` takes a real audio input, so live speech can be proven *inside the simulator*. A virtual cable can play a recorded consultation into it.
- `--automation-port`: POST /api/input, GET /api/screenshot/glasses. Fully scripted, screenshot-verified runs.
- The engine (extract/recalibrate/safety) is pure TS; only engine/rules.ts and memory.ts use node:fs, so a browser build is feasible.
- Competitor: Wingman (Gmail + Calendar + Gemini meeting/inbox copilot, repo since 2026-10-09) sits in Track 04. Generic "Gmail on glasses" is taken; the vertical safety moment plus real reads is our moat.

## RALPLAN-DR
**Principles**
1. Every claim on screen, in the video or in the README is reproducible by a judge, ideally in one click.
2. Each judging criterion gets a deliberate, visible proof artifact, not prose.
3. Zero fear: a judge never needs a GPU, keys, glasses or a terminal to see it work; the terminal path is one command.
4. Safety stays rules-only; AI drafts and reads, never decides.
5. Ship tiers: S must land, A should, B only if S and A are green. Cut from the bottom.

**Drivers**: (1) 48h and one implementer lane plus the user; (2) judges spend minutes, not hours, per project; (3) differentiation against Wingman-style generalists.

**Options**
- A. *Depth on one visit*: perfect the Menon visit, real integrations, a cinematic video. Cheap, but "one scripted demo" invites the "is it canned?" doubt.
- B. *Proof-first*: a scenario suite (several visits, each a different safety catch) run through the real simulator by automation, plus a zero-install browser demo, plus real reads from Gmail, Calendar and Notion. More work, but answers "is it real, does it generalise, can I try it" in one go.
- C. *Feature breadth*: add "Ask your notes" chat, multi-patient day view, IMU gestures. Spreads thin; each piece is shallow.
**Chosen: B, with A's cinematic video as its output.** C is rejected except one item (answers from your own notes, as part of the brief, not a chat).

## The wow, in one sentence
The lab emails an INR result to the doctor's Gmail before the visit; the patient then mentions ibuprofen; the lens escalates "INR 3.8 + ibuprofen" before the sentence ends; one tap writes Notion, Gmail and Calendar, and the video cuts to all three, live.

## Tier S (must; about 26h)
**S1 = v1 PR1** (Track compliance, honest Delivery model, swipe-up retry, consent language). 4h.
**S2 = v1 PR2+PR3** (real Gmail, Calendar, Notion, Claude writer, token, app.json tool, demo outbox, SMTP/.ics fallback). 8h.
**S3 Three real READS: one per Track 04 read example**, all folded into the brief (one screen, at most 4 rows, no new navigation). 5h.
- *Brief before your next meeting*: Google Calendar's next `Consult · <patient>` event gives the slot and the reason.
- *Inbox triage*: Gmail search `from:(lab) newer_than:7d "<patient>"` gives the latest lab line, parsed deterministically (`INR 3.8`, `eGFR 42`, `K 5.9`). It becomes a record fact feeding the rules: new pair rules `anticoagulant + INR>3 + NSAID said` escalate the Note text ("INR 3.8 · on warfarin · bleeding risk").
- *Answers from your own notes*: the Notion Visits DB last page for the patient gives the "Last visit" row; it replaces local JSON memory as the source when Notion is configured (local JSON is the fallback).
- Each row carries a tiny source tag on the phone/studio view ("Calendar", "Gmail", "Notion"); the lens stays clean.
- Demo mode: the same three reads come from `packages/fixtures/inbox/*.json` (shapes identical to the API responses), so the escalation also happens with zero keys.
**S4 Scenario suite: "it generalises"**. 4h. Five scripted visits in eval/visits, invented patients, each a different catch, and one control:
1. menon: warfarin + ibuprofen, INR from Gmail (Note), chest pain (Check ECG).
2. allergy: penicillin allergy + "the dentist gave me amoxicillin" (Note).
3. redflag: headache + "worst of my life, sudden" (Check, urgent).
4. missing: cough 3 weeks, the doctor never asks about blood/weight loss (Ask).
5. control: a sprained ankle, nothing risky. **Lens must stay silent** (0 false alarms).
Plus misheard copies of each (the recalibration proof). `npm run bench` prints a table: catches 4/4, false alarms 0, mishearings fixed N/N, median engine ms.
**S5 Simulator proof reel: "it's real, not a mockup"**. 3h. `npm run proof` starts server (replay) + glasses + simulator (automation port) and plays every scenario through the real simulator: it drives gestures via /api/input and grabs /api/screenshot/glasses at each state change. It writes `docs/proof/<scenario>/NN-<screen>.png`, a contact sheet `docs/proof/contact.png`, an animated `docs/proof/menon.gif`, and `docs/proof/report.md` (per scenario: expected vs shown suggestion, times, pass/fail). It runs in GitHub Actions headless only if the simulator supports it; otherwise it runs locally and its artifacts are committed. The README embeds the GIF and the contact sheet.
**S6 One-command judge path**. 2h. `npm run demo` installs if needed and starts server:replay + glasses + simulator together (a tiny Node orchestrator in tools/, no new deps), prints "Tap the lens to start". It is tested on Windows (this machine) and the README notes macOS. A "Judges: 60 seconds" box at the very top of the README: 1) watch the 3-min video, 2) open the browser demo, 3) `npm run demo`.

## Tier A (should; about 14h)
**A1 Zero-install browser demo** (the biggest judge-ease item). 5h. The site gets a `/try` page (Vercel, already deployed) that runs the engine in the browser: split rules.ts into `rules-data.ts` (JSON imports, isomorphic) + a Node loader; a browser Session drives the *same* `apps/glasses/src/lens/layout.ts`, rendered to a 576x288 canvas in the G2 green with the same container geometry. Buttons: Tap, Swipe ↓, Swipe ↑, End visit; a scenario picker (the five visits); speed 1x/3x. It shows "This is the real engine and lens layout from the repo, running in your browser. The real G2 build is identical." No server, no keys.
**A2 Live speech proven in the simulator**. 3h. TTS-generated two-voice recordings of menon and allergy (`eval/audio/*.wav`, generated once, committed, invented content). `npm run proof:live` plays a WAV into a virtual audio device (VB-Cable on Windows; documented) with `evenhub-simulator --aid`, so the real Whisper worker hears it through the G2 audio path, and the report records the measured early-Note lead time and the transcript WER against the script. It falls back to the studio mic if no virtual device is present.
**A3 Cinematic 3-minute video** (script in v1 PR5, now concrete). 4h including recording.
- 0:00-0:12 cold open: a real doctor's eyes on the screen, not the patient (stock/team photo); text: "Every visit ends in typing."
- 0:12-0:25 the same doctor wearing G2 (team photo) and the lens composited, "Look at the patient. Not the screen."
- 0:25-1:25 the full live loop in the **real simulator**, picture-in-picture with Gmail (lab email arrives), the lens brief (Calendar + Gmail + Notion rows), live speech, the Note before the sentence ends (on-screen timer "1.5 s early"), swipe ↓ for why, a voice edit "move follow-up to Wednesday" (if A4 landed), one tap, then the sent lines filling live, then a hard cut to the real Notion page, the Hindi Gmail letter and the Calendar event.
- 1:25-1:55 the proof: contact sheet of 5 scenarios, "4/4 caught, 0 false alarms", 21+ tests green, the "try it in your browser" link.
- 1:55-2:30 safety: rules-only, why-this-note sources, local Whisper, consent screen, nothing stored, invented data, not a diagnosis.
- 2:30-2:55 business: who pays (private clinics/GP practices), why G2 (eye contact; scribe market), path (scribe first, cues reference-only, BAAs).
- Captions burned in; chapters in the description.
**A4 Voice edit on close** (v1 PR4b, now A). 2h. "Move follow-up to Wednesday", "no letter", "add CBC", with the command gate.

## Tier B (only if S and A are green)
- B1 Hosted live-write sandbox: on /try, "Send the demo letter to my email" (rate-limited 3/IP/hour, hCaptcha, fixed template, invented patient). Real Gmail send to a judge. Cut if any doubt about abuse.
- B2 A public read-only Notion page ("Clinic Visits, live") linked from the README, showing visits written by the demo.
- B3 GitHub Actions CI badge (tests + build + bench), plus a release with the `.ehpk` and the proof artifacts.
- B4 A real-G2 clip if the team owns glasses (the site has a photo of a doctor wearing G2, so ask Rayan).

## Criterion -> proof artifact map
| Criterion | Proof a judge sees |
|---|---|
| Usefulness 30 | The cold open + the INR/ibuprofen moment; the 5-scenario suite with a silent control; "documented 0.4 s after the last word" |
| Read & write 25 | Three real reads (Calendar, Gmail, Notion) on one brief; four real writes from one tap; a voice edit; the video cut to the real apps |
| Technical 20 | Simulator proof reel + report, the bench table, tests + CI badge, the one-command demo, honest Delivery states, retry/idempotency |
| UX 15 | GIF of every lens screen, a max of 3 lines + 1 suggestion, one obvious action per screen, gesture table, survives reconnect |
| Business & safety 10 | Safety section + hazard table (docs/SAFETY.md: each hazard, rule, mitigation), consent, local speech, business slide in the video and the README |

## Schedule (UTC; deadline 2026-11-29 19:59)
- Nov 27 20:00 - Nov 28 02:00: S1, S4 (scenarios), the S5 skeleton. The user sets up Notion and the Google OAuth app.
- Nov 28 02:00 - 12:00: S2 + S3 real; OAuth go/no-go at 12:00 (else the SMTP fallback).
- Nov 28 12:00 - 20:00: S5 proof reel, S6 one command, A1 browser demo.
- Nov 28 20:00 - Nov 29 08:00: A2 live proof, A4, rehearsal run of the video.
- Nov 29 08:00 - 15:00: A3 record + edit; README/SUBMISSION final; release + .ehpk.
- Nov 29 15:00 - 18:00: freeze. Fresh-clone test on a clean folder, submit by 18:00 (2h buffer). Tier B only inside gaps.

## Acceptance (adds to v1's 1-12)
13. `npm run bench`: 4/4 catches with the right verb and the expected time window, 0 suggestions in control, all misheard copies give the same lens as the clean ones.
14. `npm run proof` produces screenshots for all 5 scenarios from the real simulator; report.md all pass; the GIF is embedded in the README.
15. Fresh clone on Windows: `npm run demo` reaches a tappable brief in the simulator in under 3 min of install, with zero env vars.
16. /try loads in under 3 s on Vercel, runs all 5 scenarios, and its lens text equals the server's LensState for the same scenario (a test compares browser-session vs server-session state sequences).
17. With fixtures (no keys), the menon brief shows the Gmail-sourced INR row and the escalated Note; with real Gmail it shows the real email's value.
18. The video is 3:00 or less, captions burned in, and every app shown is a Track 04 app.

## Pre-mortem
1. *The proof reel is flaky* (simulator timing, screenshot before redraw). Mitigation: drive from server state, not wall clock: wait for `/state` to reach the expected screen and suggestion id, then 300 ms settle, then screenshot; 3 retries; the report flags but never hides a failure.
2. *The browser build diverges from the server* (two engines). Mitigation: one engine source; only the data loader differs; the equivalence test (16) runs in CI; /try imports from apps/server/src/engine directly via Vite alias.
3. *The INR escalation reads like medical advice*. Mitigation: the text stays a Note with a source ("INR 3.8 · lab email 26 Nov"), never "stop warfarin"; the rule lives in packages/rules with a cited source; SAFETY.md row; the parser only accepts lab emails from LAB_SENDER and exact `INR <number>` patterns.
4. *Time overrun* (the most likely). Mitigation: tiers; hard checkpoints at 12:00 Nov 28 (S2 go/no-go) and 08:00 Nov 29 (video starts regardless of A/B state); never start a B item after 08:00 Nov 29.

## Test plan (expanded)
- Unit: lab-email parser (valid/invalid/other sender/HTML body), INR escalation rule, scenario expectations as table-driven tests, rules-data loader isomorphism, the orchestrator's arg parsing.
- Integration: server replay of each scenario with fake fetch for the reads; Notion memory fallback to JSON; the browser-vs-server state-sequence equivalence (Vitest + jsdom-free pure Session).
- E2E: `npm run proof` (simulator), `npm run proof:live` (simulator + audio device), plus a fresh-clone smoke script `tools/smoke.mjs` (temp dir clone, npm run setup, start replay, hit /health and /state).
- Observability: proof/report.md is the run log; server delivery logs (no PHI, no tokens); /health shows sink + read modes.

## Out of scope
Outlook, a chat "Ask" mode, IMU gestures, hosted GPU Whisper, real patient data.

## Revision 1 (after Architect ITERATE); overrides the sections above
- **R1 Tiering.** The browser demo moves from A1 to **S7** (it is the only zero-install path; Principle 3). Live speech via a virtual cable moves from A2 to **B5** (driver dependency, flaky, and it re-proves what the video shows).
- **R2 Browser split, corrected.** Three files touch Node: rules.ts, memory.ts **and session.ts** (fs/path for writeSttPrompt at :9-10/:497, process.env at :59/:497, NodeJS.Timeout at :55-56). Add a `SessionServices` seam passed to the Session constructor: `{ env: Record<string,string|undefined>; writeSttPrompt(text): void; memory: MemoryStore }`. Node supplies the fs versions; the browser supplies no-ops plus an in-memory store. rules.ts becomes `rules-data.ts` (static JSON imports, isomorphic) plus the existing Node path helpers. memory.ts seeds from an imported history JSON. Timers are typed `ReturnType<typeof setTimeout>`.
- **R3 Brief rows (4 max, 30 chars each).** Row 1 `When`: "09:30 · Chest tightness" (slot + reason, from Calendar or the record). Row 2 `Takes`: medicines, with the allergy appended ("Warfarin · Amlodipine · ⚠ penicillin" is too long, so allergy becomes its own short suffix "· no penicillin"; if over 30, `fit` truncates the medicines first). Row 3 `Lab`: "INR 3.8 · 26 Nov" (from Gmail or fixtures; the row is omitted when no lab). Row 4 `Last`: the last visit (from Notion or local memory). Source tags appear only on phone/studio. A unit test asserts every brief row is 30 chars or less for all 5 scenarios.
- **R4 INR rule.** It is not a Pair. Add `record.labs: { name: 'INR'|'eGFR'|'K'; value: number; date: string; source: string }[]` to VisitFacts and a new loop in candidates(): anticoagulant on record + INR > 3.0 + NSAID said gives a Note with id `lab-inr-nsaid`, priority above the plain pair, which it supersedes (same pair, so it doesn't double-show). Thresholds and the source citation live in `packages/rules/labs.json`. The parser is sender-locked (`LAB_SENDER`) and accepts only `\bINR[:\s]+(\d+(\.\d+)?)\b`.
- **R5 Budget.** S1 4 · S2 8 · S3 5 · S4 4 · S5 **5** · S6 2 · S7 **6** = 34h. A: A3 video 4 · A4 2 = 6h. Total 40h + a 3h freeze, inside 47h. **Cut order if late:** A4, then the Notion read in S3 (fall back to local memory, honestly labelled), then the GIF in S5 (keep the contact sheet + report), then the CI badge. The video starts at 08:00 UTC Nov 29 regardless.
- **R6 Honest platform claims.** README: "`npm run demo` tested on Windows 11"; macOS/Linux "should work, untested".
- **R7 Equivalence test** drives `Session.hear()` synchronously (as bench.ts does), never replay timers, and compares the `state()` sequence of server vs browser services.
- **R8 New acceptance 19.** The real-integration video segment (a real Gmail lab email read, plus real Notion/Gmail/Calendar writes) is recorded by **2026-11-28 22:00 UTC**; if OAuth failed, the SMTP/.ics segment is recorded instead and the README says so.
- Steelman (drop the reel) rejected, kernel accepted: the reel stays state-driven and capped at 5h; report.md is the one artifact tying each claim to a command.

## Revision 2 (after Critic ITERATE); overrides R3/R4
- **R3' Brief, exact rules (measured).**
  - The allergy moves to the **name line** (a 544px container, not fitted to 30): "R. Menon, 61 · allergy: penicillin" (34 chars, fits one line at the current font).
  - Row `When` = "<slot> · <reason>" (e.g. "09:30 · Chest tightness", 23).
  - Row `Takes` = medicines joined with " · " while the next one fits in 30, then " +N" (e.g. "Warfarin · Amlodipine", 21). Medicine names are never cut mid-word.
  - Row `Lab` = "<name> <value> · <d Mon>" (e.g. "INR 3.8 · 26 Nov", 16); omitted when there is no lab.
  - Row `Last` = "<d Mon> · <reading> · <change>", dropping parts from the right until it is 30 or less (e.g. "26 Nov · BP 152/94", 18). This also fixes today's 39-char last-visit row that `fit()` currently cuts with "…".
  - A unit test asserts every row is 30 or less and that no medicine is truncated mid-word, for all 5 scenarios.
- **R4' INR supersede semantics.** The lab rule has its own id `lab-inr-nsaid:<anticoagulant>:<nsaid>`. In `candidates()`, when the lab condition holds (anticoagulant on record + INR > threshold + NSAID said), emit the lab candidate **instead of** the plain pair candidate for the same two drugs (the pair is not generated, so the two can never both queue). It reuses the pair's `resolve` keywords, so `isResolved` behaves identically.
  - **Late upgrade:** if the plain pair Note was already handled and the INR becomes known later in the visit (e.g. a lab email arrives mid-visit), the lab candidate is new (its id is not in `handled`), so it shows once, which is intended: new information. Once handled, it never returns.
  - Tests: (a) INR known at brief, so only the lab Note shows; (b) pair handled, then INR arrives, so the lab Note shows once; (c) after the lab Note is handled, nothing re-queues; (d) INR at or below the threshold, so the plain pair Note shows.
- **R9 Browser fixtures.** `eval/visits/*.json`, `packages/fixtures/*.json` and `packages/fixtures/inbox/*.json` are imported statically in the browser build. `loadVisit` gets an isomorphic `visits` map; only the Node CLI keeps the fs path.
- **R10 Module-level Node touchpoints.** The module-level `export const memory = new Memory()` (session.ts:30) and `STT_PROMPT_FILE` (:33) move into the Node services factory (`apps/server/src/node-services.ts`). session.ts has no top-level Node imports; a build check (`vite build` of /try) fails if any `node:` import leaks into the browser graph.
- **R11** `npm run demo` sequences server:replay (wait for /health), then glasses vite (wait for :5173), then the local `evenhub-simulator` binary from apps/glasses/node_modules/.bin (a devDependency, no global install), with `--automation-port 9898`. `npm run bench` is extended to the 5-scenario table.
- **R12** SAFETY.md's INR row reads "reference cue with its source; the clinician decides". Video assets: the team photo, Unsplash (license-clean) and first-party generated TTS only; credits listed in the README.

## Revision 3 (Architect iteration 2, light ITERATE)
- **R3''** Name line = `fit(name + allergySuffix, 36)`, matching the 36-char ceiling `bullets()` already uses at width 544. If over 36, the allergy suffix shortens to "· ⚠ <first allergy>" before any truncation. The row-length test covers the name line (36 or less) and the rows (30 or less).
- **R4''** Lab candidate `createdAt = max(nsaid.at, labKnownAt)`, where `labKnownAt` is the visit time the lab fact entered VisitFacts (0 when known at brief). So a doctor line that resolved the plain pair *before* the INR arrived cannot suppress the late upgrade. Test (e): the doctor says "stop the ibuprofen" at 0:50, the INR arrives at 1:10, so the lab Note shows once; if the doctor repeats the resolution after 1:10, it resolves.
- **R10''** `stt.ts:6` imports `STT_PROMPT_FILE` from `./node-services` (not `./session`). The constructor becomes `Session(opts = {}, services: SessionServices = nodeServices())`, so `new Session()` in engine.test.ts and bench.ts is unchanged. `MEMORY=off` handling moves into the Node services (`writeSttPrompt` no-ops and the memory store is disabled). The 21 existing tests must pass unmodified, apart from the R3' Last-row expectation (engine.test.ts:214), which changes intentionally from the 39-char line to the fitted one.

## Revision 4 (Architect iteration 3)
- **R10''' Isomorphic default via a build alias.** session.ts imports `defaultServices` from `./platform-services`. In Node (server, vitest, bench, tsx) that resolves to `platform-services.ts` (re-exports `nodeServices()` from node-services.ts). The /try Vite config aliases `apps/server/src/platform-services` to `platform-services.browser.ts` (in-memory store, no-op STT prompt, `env = {}`). session.ts has **no** `node:` imports, direct or transitive, in the browser graph; the R10 check (`vite build` of /try plus a grep of the bundle graph for `node:`) proves it. Tests and bench stay `new Session()` with no setup changes.
- All ~10 `memory.` call sites in session.ts become `this.services.memory.`; the module-level `memory` export is removed (bench/test don't import it; verified only session.ts uses it).
- The engine.test.ts:214 expectation changes intentionally on both label and value: `['Last', '12 Nov · BP 152/94']`.

## Revision 5 (Architect iteration 4)
- **R13 Memory split.** memory.ts splits into `memory-core.ts` (isomorphic: `shortDate`, the types, the `MemoryStore` interface, `InMemoryStore`) and `memory.ts` (the Node JSON file store implementing `MemoryStore`, keeping `node:fs`/`node:path` and `repoRoot`). session.ts imports only from `memory-core.ts`; `repoRoot` leaves session.ts entirely.
- **R14 /try build config.** Add `apps/site/vite.config.ts` with: `resolve.alias` from the absolute path of `apps/server/src/platform-services.ts` to `platform-services.browser.ts`; `server.fs.allow: [repoRoot]`; and a `try.html` multi-page input. Add `apps/site/tsconfig.try.json` including only the engine, session, memory-core, protocol and browser services (not node-services/index/stt), so `tsc --noEmit` doesn't type-check Node-only files under DOM libs.
- **R15 Leak gate.** A tiny script `tools/check-browser-graph.mjs` runs after `vite build` of /try and fails if the build manifest or Rollup graph contains any `node:` specifier or the files node-services/memory.ts/stt/index. It is part of `npm run build`.

## Revision 6 (Architect iteration 5)
- **R16 Rules re-point.** session.ts, engine/extract.ts, engine/safety.ts and engine/recalibrate.ts import from `engine/rules-data.ts` (static JSON imports, no Node: drugs, pairs, redflags, askRules, allergyRules, terminology, patients, visits, labs). `engine/rules.ts` keeps only `repoRoot`, `loadVisit` and other Node fs helpers, and re-exports rules-data for Node callers (so tests importing `./rules` still work). `tsconfig.try.json` includes `rules-data.ts` and excludes `rules.ts`. The R15 gate fails if `rules.ts` appears in the /try graph.

## Execution addendum (Critic APPROVE, iteration 2)
- Binding tests (consolidated): the row-length test (rows 30 or less, name line 36 or less, no mid-word medicine cut); INR tests (a)–(e); the R15 leak gate in `npm run build`; the browser-vs-server equivalence test via `hear()`; the 5-scenario bench table; v1 tests 1–12.
- S7 degradation: if the equivalence test slips, ship a fixture-snapshot diff (server `state()` sequences saved as JSON, and /try asserts against them).
- The late-upgrade INR demo uses a scripted inbox event at a fixed visit time (fixtures) or a Gmail poll every 10 s during listening (real mode).
