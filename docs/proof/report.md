# Simulator proof report

Generated: 2026-11-27T21:24:03.929Z
Command: `npm run proof` · replay speed 5x · state-driven screenshots after a 300 ms settle

| Scenario | Result | Expected | Shown | Time | Evidence |
| --- | --- | --- | --- | --- | --- |
| menon | pass | Note “INR 3.8 · on warfarin · bleeding risk” | Note “INR 3.8 · on warfarin · bleeding risk” | 00:41 lens · +8.0s wall | caught Note “INR 3.8 · on warfarin · bleeding risk” |
| allergy | pass | Note “Penicillin allergy · amoxicillin is a penicillin” | Note “Penicillin allergy · amoxicillin is a penicillin” | 00:19 lens · +3.6s wall | caught Note “Penicillin allergy · amoxicillin is a penicillin” |
| redflag | pass | Check “urgent same-day review” | Check “urgent same-day review” | 00:15 lens · +2.8s wall | caught Check “urgent same-day review” |
| missing | pass | Ask “Any blood or weight loss?” | Ask “Any blood or weight loss?” | 00:25 lens · +4.7s wall | caught Ask “Any blood or weight loss?” |
| control | pass | no suggestion | no suggestion | full scripted visit | zero suggestions in control |

## Screenshots
- menon/01-brief.png: brief
- menon/02-listening.png: listening
- menon/03-suggestion.png: Note: INR 3.8 · on warfarin · bleeding risk
- menon/04-basis.png: why screen
- menon/05-close.png: close visit
- menon/06-sent.png: honest delivery state

- allergy/01-brief.png: brief
- allergy/02-listening.png: listening
- allergy/03-suggestion.png: Note: Penicillin allergy · amoxicillin is a penicillin
- allergy/04-basis.png: why screen
- allergy/05-close.png: close visit
- allergy/06-sent.png: honest delivery state

- redflag/01-brief.png: brief
- redflag/02-listening.png: listening
- redflag/03-suggestion.png: Check: urgent same-day review
- redflag/04-basis.png: why screen
- redflag/05-close.png: close visit
- redflag/06-sent.png: honest delivery state

- missing/01-brief.png: brief
- missing/02-listening.png: listening
- missing/03-suggestion.png: Ask: Any blood or weight loss?
- missing/04-basis.png: why screen
- missing/05-close.png: close visit
- missing/06-sent.png: honest delivery state

- control/01-brief.png: brief
- control/02-listening.png: listening
- control/03-close.png: close visit
- control/04-sent.png: honest delivery state


## Simulator console
```
debug: [vite] connecting...
log: [EvenAppBridge] Bridge initialized
debug: [vite] connected.
debug: [ShadowTimers] setInterval id=1 delay=30000ms queued (queue=1)
```