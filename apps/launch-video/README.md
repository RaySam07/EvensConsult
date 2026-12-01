# Even Consult · launch film

Made in [Remotion](https://www.remotion.dev): every frame is React, so words, timing and colour are code.

## What it is
A green matte, cinematic launch film of about 40 s. A narrator says exactly what is on screen, and each word appears as it is spoken.

1. A speck of light opens into a slowly turning galaxy, inside a letterbox: "What gets missed when a screen sits between you and your patient?" "What if your glasses could listen, read and think?"
2. **It listens. It reads. It thinks, like a doctor.** "Warfarin + clarithromycin + bleeding" → "Stop warfarin. Give vitamin K."
3. "One line on your lens. When it matters." This is the only green type in the film: G2's own display.
4. "And writes the rest." The visit flies on comet trails into Notion, Telegram, Calendar and Slack.
5. "We're with you. Every patient, valued. From A to Z." A quiet note on safety and privacy follows: speech stays on this computer, no audio kept, every line cites its source, the doctor decides.
6. "+1 Doctor. A second mind in every visit." "Welcome to Even Consult. Look at the patient."

The score is synthesized from scratch (no samples, nothing to license): strings, a choir pad, piano, taiko and timpani.
- Wonder under the questions.
- A drum-and-ostinato build through listens, reads and thinks.
- A breath for "We're with you".
- Full strings, brass and choir for "+1 Doctor".
- Home in D major.

## LaunchV2: the same story with real motion design (`src/v2`)
- Brighter green galaxy with real stars: round points in depth, the brightest with soft diffraction spikes.
- A warp jump at "What if your glasses…".
- Each "It listens / reads / thinks" arrives big, then the camera flies through it into the scene.
- The answer is a glass card that morphs into the lens.
- "+1 Doctor" letters flip in under a running light.
- App marks appear only as the visit is sent.
- The narrator says every headline, never the drug names. The reasoning plays silently under a warm ambient score (pads, felt piano, a heartbeat, swells and impacts only).

```
python scripts/timeline_v2.py --voice am_michael     # speak, time, lay out → src/v2/cues.json
python scripts/score_v2.py public/score-v2.wav
npx remotion render LaunchV2 out/even-consult-launch-v2.mp4
```

## Compositions
- **Launch**: the film.
- **LaunchAndDemo**: the film, handing straight over to the 2-minute demo. Until the recording exists, the demo slot is a slate. To fill it, put the file in `public/`, then set `demo.file` (and `demo.seconds`) in `src/matte/cues.json`.
- **LaunchV2**: the motion-design version (see above).
- **LaunchPunchy**: an earlier fast, beat-cut alternate (`src/film`). Not polished.

## How it is built
- First `npm install`, then `npm run score`: it synthesizes the three scores into `public/` (they are made, not stored, so they are not in git).
- `scripts/timeline.py --voice am_michael` (male) or `--voice af_heart` (female):
  - speaks every line with Kokoro (local, Apache-2.0);
  - finds each word's start time with faster-whisper;
  - lays the scenes out around the real speech;
  - writes `src/matte/cues.json`, plus a copy per voice (`cues-am_michael.json`, `cues-af_heart.json`).
- The lines live at the top of `scripts/timeline.py`. Change the words there and everything re-times.
- `scripts/score_matte.py public/score-matte.wav`: the score, the narration mix, and the light impacts.
  - The voice sits a touch above the music.
  - The music leans back 4.5 dB under each line.
- `bash scripts/render_version.sh am_michael male`: score and render one version, plus a 12 Mbps web copy:
  - `out/even-consult-launch-male.mp4`
  - `out/even-consult-launch-male-web.mp4`
- `src/matte/Matte.tsx`: the film.
- `node scripts/stills.mjs 8 13.6 18.6`: review frames. Set `COMP=LaunchAndDemo` for the long one.

Kokoro's model files are read from `~/.cache/consult/kokoro` (or `KOKORO_DIR`). Rendering uses the Chrome installed on this computer (set `REMOTION_BROWSER` to use another).

## Notes
- App logos come from Simple Icons, drawn white. Slack's logo is not in that set, so the Slack mark is a simple white pinwheel drawn here.
- The integrations shown (Notion, Telegram, Calendar, Slack) are the connectors on the `feat/connectors` branch.
- The lab report is the test document in `eval/documents` (invented data).
- The end card keeps the site's line: a concept for Even G2, not an official Even Realities product.
