# Live validation evidence — Gmail/SMTP + Notion write paths

**2026-11-28 · validated against real production infrastructure with clinic-controlled test accounts and invented patients only.**

## What was proven live

A complete Menon visit was run against the real server (`STT=off REPLAY=menon`),
closed, approved and sent with one tap. The Gmail deliveries used the real
production Gmail SMTP endpoint (`smtp.gmail.com:465`) with an app-password-controlled
test account. Delivery was verified independently by reading the inbox over IMAP —
not merely trusting the SMTP accept response.

| Output | Transport | Evidence |
|---|---|---|
| Patient letter ("Summary of today's visit") | real Gmail SMTP | IMAP INBOX message 18828, full body retrieved |
| Nurse orders ("Orders · …") | real Gmail SMTP | IMAP INBOX message 18829 |
| Follow-up `.ics` invite ("Follow-up …") | real Gmail SMTP | IMAP INBOX message 18830 |

The retrieved letter body (quoted-printable decoded):

```text
Dear R. Menon,

Here is a summary of today's visit:
• Chest tightness, 3 days
• Worse on stairs
• Eases with rest
• No spread to arm or jaw
• Breathing fine
• Took ibuprofen this week
• BP 138/86, was 138/86
• Stop ibuprofen
• Paracetamol if needed
• ECG today
• Next visit: Tuesday morning
```

The safety-critical content is present and correct: stop ibuprofen (the
warfarin/NSAID interaction the visit surfaced), paracetamol as the safer
alternative, the ECG order, and the follow-up time.

## Honest delivery states during the run

The sent screen read **"3 sent · 1 demo"**:

- Follow-up · Gmail — done (real)
- Letter · Gmail — done (real)
- ECG order · Gmail — done (real)
- Visit note · Notion + Gmail — **demo**, because no Notion token was configured
  for the run; the combined delivery is conservatively labelled demo rather than
  claiming a partial success as full. This is the product's honesty model working
  as designed, visible in production use.

## Notion write validation (same day, second run)

A second complete visit ran with a live Notion internal integration against a
controlled personal workspace. The sent screen read **"4 sent"** — every delivery
real, zero demo labels. Independently verified by Notion API query: the database
contains `Visit · R. Menon · 28 Nov` written by the product, with correct SOAP
structure — Subjective chest-tightness narrative, Objective BP 138/86, Plan
"Stop ibuprofen; paracetamol if needed; ECG today; review Tuesday morning",
ICD-10-CM R07.89 and RxNorm codes — alongside the seeded 12 Nov prior-visit page.

## What remains sandbox-proven rather than live-proven

- **Google OAuth path (Gmail API + Calendar API insert)** — sandbox-proven; the live
  run used the SMTP fallback transport, which is itself a designed production path
  (`GMAIL_TRANSPORT=smtp`), not a workaround.
- **Claude rewriting** — deterministic writer used; no Anthropic key configured.
- **Paths added after this run** — report reading and reasoning (Claude or DeepSeek), the
  live partner, Telegram report intake and the ElevenLabs test-doctor voice were not part of
  this validation; they are wired, need their own keys and are at most fake-fetch tested.

## Recorded walkthrough

`docs/media/even-consult-walkthrough-polished.mp4` (61 s) records a complete visit in
Consult Studio with the same live-configured system and invented patient; its final lens
frame reads **"4 sent"**. Narration: `docs/walkthrough-transcript.md`.

## Safety constraints observed

- Invented patient only (R. Menon is a scripted fictional patient).
- Every email went to the single controlled test inbox (`PATIENT_EMAIL_OVERRIDE`);
  nothing was sent to any real patient, clinician or nurse address.
- The validation database/seed mistakenly created in a non-throwaway Notion
  workspace earlier were trashed within minutes and the token scrubbed; nothing
  remains there.
- No credentials appear in this repository; `.env` is gitignored and permission-hardened.
