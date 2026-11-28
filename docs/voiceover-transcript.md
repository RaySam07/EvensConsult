# Voiceover transcript — even-consult-submission-voiced.mp4

This is the exact narration heard in the shipped 84.8-second voiced submission cut
(`docs/media/even-consult-submission-voiced.mp4`). It is neural TTS (edge-tts,
`en-US-AndrewNeural`), fitted segment by segment to the captioned cut's fixed windows.
It makes the same claims as the captions and no more. `docs/demo-script.md` remains
the script for a future longer live recording and is not what the video says.

| Window | Narration |
|---|---|
| 0:00–0:04 | Look at the patient. Not the screen. |
| 0:04–0:09 | Consult turns the consultation into reviewable facts, right on the lens. |
| 0:09–0:54 | The brief is ready before the patient sits down: medicines, allergies, the last visit, a lab result pulled from the inbox. During the visit the lens stays minimal — a few short bullets, never a chatbot. When the patient mentions ibuprofen, a quiet note appears before the sentence ends: INR three point eight, on warfarin, bleeding risk. One swipe shows exactly what was heard, which record fact mattered, and where the rule came from. If speech recognition mishears a medicine, one correction rebuilds the visit and teaches the doctor's memory. At close, short commands still edit the outputs: move follow-up to Wednesday at ten thirty. Then one tap writes the note, the follow-up, the letter, and the nurse order — and the lens reports honestly what happened. |
| 0:54–1:00 | The proof harness drives the official simulator state by state. Five scenarios, five passes. |
| 1:00–1:07 | Four of four dangers caught. Zero false alarms. One hundred and twenty-eight automated tests. One hundred and seventy-eight adversarial language checks. |
| 1:07–1:14 | Safety decisions are deterministic rules — never the language model. Claude only drafts, and every rewrite is validated before preview. |
| 1:14–1:20 | Demo is labelled demo. The lens never claims a write that did not happen. |
| 1:20–1:24 | Close the visit before the patient leaves. Try the real engine in your browser. |

Every sentence is backed by a proof artifact a judge can regenerate: the warfarin/ibuprofen
Note and the four-fields-down basis (`npm run proof`), the exact-time voice edit
(`apps/server/test/voice-edit.test.ts`), the adversarial matrix
(`npm run evidence:adversarial`), and the honest delivery states
(`npm run integration:sandbox`).
