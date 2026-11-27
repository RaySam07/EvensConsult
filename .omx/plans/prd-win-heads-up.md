# PRD: Even Consult -> winning Track 04 submission (deliberate mode)

## RALPLAN-DR summary
**Principles**
1. Eligible first: only Track 04 apps (Claude, Gmail, Google Calendar, Notion) in the shipped product and copy.
2. Honest by construction: the lens never claims an action that did not happen. Every output reports `sent | drafted | demo | failed`.
3. Zero-key Demo Mode always works (judges run it in 1 minute); real integrations switch on purely from env.
4. Safety stays rules-only; Claude only drafts text. Nothing leaves without the doctor's tap.
5. Small, mergeable PRs against a moving main.

**Decision drivers**: (1) rule compliance + read&write score (55% of judging touches it), (2) 48h deadline with no credentials yet, (3) reliability of the demo video.

**Options**
- A. *Real integrations via raw `fetch` to REST APIs + server-side Google OAuth (loopback /connect page, refresh token in `.local/`)*. Pros: no heavy deps (repo uses ws/tsx only), fully testable with a stubbed fetch, matches the "pairing/separate login page" platform guidance. Cons: we hand-write the request shapes (Gmail RFC 2822 base64url, Calendar event, Notion blocks).
- B. *Official SDKs (`googleapis`, `@notionhq/client`, `@anthropic-ai/sdk`)*. Pros: typed, less request-shape code. Cons: `googleapis` is a ~huge dependency, slower installs, harder to stub; three new deps on a hackathon repo with a moving main.
- C. *Keep outputs simulated, just rename to Track 04 apps*. Pros: fastest. Cons: fails "real working integration" + read&write; judges explicitly reward real writes. Invalidated.
**Chosen: A** (B kept as fallback only for Anthropic if fetch streaming proves awkward; not expected).

## Scope (ordered PRs)

### PR1 - Track compliance + honest outputs (no network)
- Remap outputs: note -> **Notion page** AND **Gmail to the clinic inbox** (user asked for both); follow-up -> **Google Calendar**; patient letter -> **Gmail**; nurse order -> **Gmail to the nurse** + a to-do block on the Notion page. Delete every Google Docs / Slack reference (session.ts close items + sent lines, phone.ts, web/main.ts, site index.html/main.ts, all READMEs, badge/track line).
- Protocol: add `Delivery { id: CloseItem['id'] | 'note-mail'; app: 'Notion'|'Gmail'|'Google Calendar'; status: 'sent'|'drafted'|'demo'|'failed'; detail?: string; url?: string }` and `ServerMsg { type:'deliveries'; items: Delivery[] }`; `LensState.sent` becomes derived from deliveries ("Note in Notion", "Demo: letter not sent", "Calendar failed - retry").
- `send()` becomes async: renders "Sending..." then results. Failure of one sink never blocks others; double tap on `sent` with a failure = retry failed only.
- Letter language: `letter.language` = 'English' unless the writer produced a translation; close label reads "Letter in English" when no translator. Fix hard-coded consent language ('Hindi') to come from the patient record.
- Demo sink: writes each would-be request to `.local/outbox/<visit>/<sink>.json` and returns `demo`.

### PR2 - Real integrations (`apps/server/src/integrations/`)
- `http.ts` (fetch wrapper with timeout 8s, one retry on 5xx/429, injectable for tests), `google.ts` (OAuth: `/connect` -> Google consent with scopes `gmail.send calendar.events calendar.readonly`, `/oauth/callback` stores refresh token at `.local/google.json`; access-token refresh), `gmail.ts` (build RFC 2822 UTF-8 message, base64url, `users.messages.send` or `drafts.create` per `GMAIL_MODE=send|draft`, default `draft`), `calendar.ts` (insert follow-up event resolving "Tuesday morning" -> next Tuesday 09:00 local `CLINIC_TZ`; list next events for PR4), `notion.ts` (create page in `NOTION_DATABASE_ID`: title, SOAP headings, codes, to-do for orders; Notion-Version 2022-06-28), `writer.ts` (Claude via Messages API, model from `ANTHROPIC_MODEL`: rewrite SOAP S/O/P strictly from given facts + translate letter to patient language; JSON output validated; on any error fall back to deterministic text and mark `detail:'deterministic'`).
- Registry decides per sink: env present + connected -> real; else demo. `/health` reports which sinks are live (no secrets).
- `.env.example` at apps/server with every variable, `PATIENT_EMAIL_OVERRIDE` / `NURSE_EMAIL` / `CLINIC_EMAIL` so demos never mail invented addresses.

### PR3 - Safety & deploy hardening
- `CONSULT_TOKEN`: when any real sink is enabled, `/ws`, `/state`, `/outputs` require `?token=` (glasses/studio read `VITE_CONSULT_TOKEN`); `/connect` only from localhost. CORS restricted to configured origins when token set.
- `tools/appjson.mjs`: writes `apps/glasses/app.json` network whitelist from `VITE_SERVER_URL` before `pack`; default stays localhost.
- Prompt-injection guard in writer: transcript passed as quoted data, output schema-checked, never executes instructions; Claude cannot add recipients.

### PR4 - Stronger read & write (Track 04 examples)
- **Read**: brief comes from Google Calendar's next event titled `Consult · <patient>` (or matching fixture name); shows "09:30 · from Calendar". Falls back to fixture slot.
- **Write by short phrase** on the close screen: mic stays on; "move follow-up to Wednesday", "no letter", "add CBC" edit the close list before the tap (reuse extractor followup/orders). Lens shows the change for confirmation.

### PR5 - Submission package
- README: track line "04 · AI Assistants & Work (Claude, Gmail, Google Calendar, Notion)", setup for Demo Mode + real mode, honest measured table, what existed before Nov 23, sink status screenshot.
- `docs/SUBMISSION.md`: DoraHacks description (problem, users, how, track), 5 SDK feature requests, "How did you hear".
- `docs/demo-script.md`: <=3:00 shot list - 0:00-0:10 warfarin moment; 0:10-1:10 full loop in simulator (brief from Calendar -> listening -> Note -> why -> voice edit -> one tap -> real Notion page, Gmail, Calendar event shown on screen); safety + business last.
- Build `.ehpk` (`npm run pack`), attach to a GitHub release (dist/ stays ignored). Site copy updated to the four apps.

## Acceptance criteria
1. `grep -riE "google docs|slack" -- apps packages README.md docs` returns nothing (except this rule noted in SUBMISSION if needed).
2. With no env: full replay visit ends with every Delivery `demo`, lens says "Demo" lines, outbox files exist; nothing claims "sent".
3. With env + stubbed fetch: Gmail receives a valid base64url RFC 2822 message (UTF-8 Hindi subject/body encoded), Calendar gets an event on the next Tuesday 09:00 in CLINIC_TZ, Notion gets a page with S/O/A/P + codes + order to-dos; statuses `sent`/`drafted`.
4. One sink failing (500 twice) -> that item `failed`, others `sent`; retry resends only the failed one, idempotently (no duplicate email).
5. Writer failure/timeout -> deterministic note, letter English, label honest.
6. Token set -> ws without token is rejected (close 4401); with token works.
7. Existing 21 tests still pass; `npm run build` passes.
8. Manual: one live run with real credentials produces a real Notion page, a Gmail message/draft and a Calendar event (recorded in video).

## Pre-mortem (deliberate)
1. *Google OAuth blocked at demo time* (unverified app, test-user not added, token expired). Mitigation: Demo Mode is the default; "testing" OAuth app with the demo account as a test user; record the real-integration segment early (by Nov 28 evening); refresh-token stored and health-checked at boot.
2. *Rayan's parallel pushes conflict with session.ts/outputs.ts refactors*. Mitigation: PR1 lands first and fast; tell Rayan the touched files; rebase before each PR; keep engine/ untouched.
3. *Claude hallucinates clinical content into the note/letter*. Mitigation: writer receives only extracted facts + transcript, must return JSON with fields restricted to those facts; validator rejects any medicine name not present in facts/record; on reject -> deterministic text.

## Test plan (expanded)
- **Unit** (vitest, apps/server/test/integrations.test.ts): gmail builder (headers, UTF-8 subject, base64url, no CRLF injection), calendar date resolution ("Tuesday morning" from Mon/Tue/Wed, CLINIC_TZ), notion blocks, writer validator (rejects unseen drug names, bad JSON), registry demo-vs-real, http retry/timeout.
- **Integration**: replay Session with injected fake fetch -> deliveries msg + lens sent lines; partial failure + idempotent retry; token gate on ws (ephemeral port).
- **E2E**: apps/glasses/scripts/e2e.mjs drives the simulator automation API (POST /api/input, GET /api/screenshot/glasses) brief->start->Note->tap->end->send, saves screenshots, asserts /state text has no Docs/Slack.
- **Observability**: one log line per delivery (sink, status, ms; no bodies/tokens/emails); /health lists sink modes.

## Out of scope
Outlook, ChatGPT/Gemini, multi-patient scheduling, real EHR, hosted GPU Whisper.

## Revision 1 (after Architect ITERATE)
Accepted, and they override the sections above:
- **R1 Retry gesture.** `sent` stays a root screen (double tap = system exit, Even rule). Retry failed sinks = **swipe up** on `sent`; tap = next patient (unchanged). Lens footer shows `> Tap next · ↑ retry 1` only when something failed.
- **R2 Honest sent screen.** The header is computed from Delivery statuses: "4 sent", "3 sent · 1 failed", "Demo · nothing sent". At most 4 lines: the note's Notion page and its Gmail copy are one line "Note · Notion + Gmail" with the worse of the two statuses. Lines fill in live as each sink resolves (parallel `Promise.allSettled`), with a `…` until done.
- **R3** `phone.ts` consent sends `patient.language` (from the brief/state), not the literal 'Hindi'.
- **R4 OAuth de-risk.** Notion = internal integration token (no OAuth). Google OAuth (testing-mode app, demo account added as a test user) is the **first action on Nov 28**. Fallback if OAuth fails by 12:00 UTC Nov 28: `GMAIL_TRANSPORT=smtp` (Gmail SMTP + app password, via `nodemailer`, a long-established dependency) for the note copy, letter and nurse order, and the follow-up is sent as a Gmail **.ics invite** (METHOD:REQUEST), so it lands in Google Calendar. The Calendar read brief then falls back to the fixture (honest label "from record").
- **R5 Test determinism.** `send()` emits `outputs` synchronously (existing tests unchanged), then starts deliveries and stores `this.delivering: Promise<void>`. The demo sink resolves synchronously in a microtask; tests `await s.delivering`. The `afterEach` in engine.test.ts awaits it before reset.
- **R6 PR4 split.** PR4a (must): Calendar-read brief, no protocol change beyond an optional `brief.source`. PR4b (stretch, cut first): voice edits on the close screen.
- **R7** PR4b only: mic on during `close`, plus a command gate (`/^(move|change|no|skip|add|cancel)\b/`). Command sentences edit the close list and never become bullets or transcript facts.
- **R8** PR1 updates every consumer: `phone.ts` renderSent, `web/main.ts` renderOutputs (lines ~321-333), `/outputs`, and adds `/deliveries`; no hard-coded app cards remain.
Steelman partially adopted: scope narrowed (PR4b is stretch; the demo shot list is written in PR1 so the video can be recorded any time after PR2). Four sinks are kept because note-mail, the letter and the nurse order share one Gmail builder (marginal cost ~zero), and the user explicitly asked for Notion + Gmail.
Updated acceptance additions: (9) the sent header never says "N of N sent" unless every Delivery is `sent`/`drafted`; (10) swipe up on `sent` retries only failed sinks, with no duplicate message for already-sent sinks (asserted on the fake fetch call count); (11) with OAuth unavailable but SMTP configured, the full visit still produces real Gmail messages and an .ics invite.

## Execution addendum (Critic APPROVE, non-blocking)
- E1 Add `g === 'up'` handling to the `sent` case in session.ts gesture(). The e2e test sends `{"action":"up"}`; if the simulator can't, cover it with a unit test.
- E2 The .ics fallback goes to `CLINIC_EMAIL` (the doctor's calendar), never to the patient. DTSTART uses TZID=`CLINIC_TZ`.
- E3 `.env.example` documents that SMTP needs a 2FA account plus an app password. Pin `nodemailer` to an exact version published more than 7 days ago.
- E4 Confirm `.local/` is git-ignored (it is) before every commit. The refresh token and outbox live only there.
- E5 Acceptance (12): the brief shows "from Calendar" when a matching event exists, else "from record"; covered by a fake-fetch test.
