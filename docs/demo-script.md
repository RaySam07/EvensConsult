# Three-minute demo script

Target length: **2:45**. Use large type, no terminal noise, and keep the phone/simulator, `/try` browser page and delivery evidence visible. The demo patients are invented.

## 0:00-0:10 — the moment

**Visual:** freeze on the G2 lens at the Menon warfarin/NSAID Note.

**Narration:** “A patient on warfarin mentions ibuprofen. Consult does not diagnose and does not interrupt with a chatbot. It shows one quiet Note, with proof one swipe away.”

## 0:10-0:25 — why it is trusted

**Action:** swipe down.

**Visual:** `Heard`, `Record`, `Why`, `Source`.

**Narration:** “The doctor can inspect exactly what was heard, which record fact mattered, why it matters and where the rule came from. Safety decisions are deterministic rules — never the language model.”

## 0:25-0:50 — the full consultation loop

**Action:** restart the Menon visit in the simulator. Show brief, listening bullets, correction of a transcript line, memory learning, then end visit.

**Narration:** “The brief is ready before the patient sits down. During the visit, bullets stay minimal. If speech recognition mishears a medicine, one correction rebuilds the consultation state and teaches the doctor's correction memory.”

## 0:50-1:15 — close-screen voice edit

**Action:** on close, show the exact output preview, then say or type “move follow-up to Wednesday at 10:30 am” and “add CBC”. Show the close list and preview changing. Do not send yet.

**Narration:** “Even after the close list exists, the doctor can edit it with short gated commands. Only recognized doctor commands change the outputs; they never become transcript facts. Patient or clinical sentences beginning with the same words are not commands. Nothing leaves before the tap.”

## 1:15-1:40 — one tap and honest delivery

**Action:** tap once. Show `Sending…`, then computed status lines.

**Narration:** “One tap closes the visit into Track 04: the note to Notion and Gmail, the follow-up to Calendar, the patient letter and nurse order through Gmail. The lens reports sent, drafted, demo or failed — it never claims a write that did not happen.”

## 1:40-2:05 — real integration proof or honest fallback

If credentials are available:

**Visual:** split-screen the Notion page, Gmail draft/send view and Calendar event.

**Narration:** “These are the real writes from that same consultation.”

If credentials are not available:

**Visual:** `.local/outbox` files plus `/integrations` showing demo mode.

**Narration:** “The zero-key demo uses explicit demo writes. Real integration paths are implemented and fake-fetch tested; no external account is required for judges to verify the interaction.”

## 2:05-2:25 — measurable engineering proof

**Visual:** proof contact sheet, then the bench table.

**Narration:** “The proof harness drives the official simulator state-by-state: five scenarios, five passing captures. The bench catches four expected safety cases, produces zero control false alarms, fixes sixteen planted mishearings and leaves thirty-six ordinary sentences untouched.”

## 2:25-2:45 — why it wins

**Visual:** `/try` running beside the simulator lens.

**Narration:** “The browser page is not a mockup — it is the same session engine and the same lens layout. Consult is small enough to trust, honest enough to audit, and useful in the minute that matters: before the next patient sits down.”

## Recording checklist

- Start with a clean `.local/` if demo delivery lines should be reset.
- Use replay speed 1 for the emotional opening; speed 3 for retakes.
- Keep the `Why` screen visible for at least two seconds.
- Do not show real patient data, credentials or personal inboxes.
- If a live integration segment is unavailable, say exactly that; do not imply demo writes are real.

## 1:25 captioned submission cut — exact narration draft

Use this with `docs/media/even-consult-submission-cut.mp4`. The mp4 is intentionally silent; this is the voiceover if a narrated upload is required.

**0:00-0:04** “Even Consult keeps the doctor facing the patient, not the screen.”

**0:04-0:09** “The consultation becomes reviewable facts on the lens. One quiet prompt, with exact proof one swipe away.”

**0:09-0:13** “Invented patient. Zero keys. This is the real session engine and real lens layout running in a browser.”

**0:13-0:17** “Before the patient sits down, the brief is already there: allergy, medicines, INR and the last blood pressure.”

**0:17-0:25** “One tap starts the visit. Speech becomes short reviewable bullets, so the doctor keeps facing the patient.”

**0:25-0:30** “When the patient mentions ibuprofen on warfarin, Consult shows one quiet Note. It does not diagnose.”

**0:30-0:35** “Swipe down and the basis is exact: what was heard, the record fact, why it matters and the source.”

**0:35-0:39** “The doctor stays in control: inspect it, dismiss it, or keep listening.”

**0:39-0:44** “At close, the exact note, follow-up, letter and orders are previewed before any delivery leaves.”

**0:44-0:48** “A short doctor-attributed voice edit updates the preview without becoming a transcript fact.”

**0:48-0:54** “One tap closes the visit. In zero-key mode the delivery is honestly labelled demo; real writes require configured clinic accounts.”

**0:54-1:00** “The official-simulator proof harness drives five invented scenarios and captures what the glasses actually show.”

**1:00-1:07** “The measured result is four of four expected catches, zero control false alarms, the full automated test suite passing and a fresh-clone smoke test.”

**1:07-1:14** “Safety stays rules-only. Claude can draft when configured, but it never decides a safety prompt. No delivery write leaves before the doctor’s final approval. Claude drafting, when configured, is shown in the preview before that approval.”

**1:14-1:20** “The zero-key path never claims a real write. Gmail and Notion writes are live-validated with controlled test accounts; the Calendar API and Claude paths are sandbox-proven.”

**1:20-1:25** “Same engine. Same lens. Browser, simulator and glasses. Close the visit before the patient leaves.”

## 0:45 captioned browser cut — exact narration draft

Use this with `docs/media/even-consult-try-demo.mp4`. The mp4 is intentionally silent; this is the voiceover script if a narrated upload is required.

**0:00-0:04** “Invented patient. Zero keys. This is the real session engine and the real lens layout running in a browser.”

**0:04-0:08** “Before the patient sits down, the brief is already there: allergy, medicines, INR and the last blood pressure.”

**0:08-0:16** “One tap starts the visit. Speech becomes short reviewable bullets, so the doctor keeps facing the patient.”

**0:16-0:21** “When the patient mentions ibuprofen on warfarin, Consult shows one quiet Note. It does not diagnose.”

**0:21-0:26** “Swipe down and the basis is exact: what was heard, the record fact, why it matters and the source.”

**0:26-0:30** “The doctor stays in control: inspect it, dismiss it, or keep listening.”

**0:30-0:35** “At close, the exact note, follow-up, letter and orders are previewed before any delivery leaves.”

**0:35-0:39** “A short gated voice edit updates the preview without becoming a transcript fact.”

**0:39-0:44** “One tap closes the visit. In zero-key mode the delivery is honestly labelled demo; real writes require configured clinic accounts.”

**0:44-0:45** “Same engine. Same lens. Browser, simulator and glasses.”
