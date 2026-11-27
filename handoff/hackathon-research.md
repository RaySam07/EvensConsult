# Heads Up Hackathon (Even Realities x TVM Ventures x Daos Hub) - Research

Researched 2026-11-26. Deadline: **Nov 29, 23:59 Dubai (19:59 UTC)**. About 3 days left.

## Scoring (what judges weigh)
| Criterion | Weight | What wins it |
|---|---|---|
| Usefulness on G2 | 30% | One real everyday moment, readable at a glance, hands-free |
| Read and write | 25% | Acting takes one tap, the ring or a short phrase. AI drafts and smart defaults, not dictation |
| Technical execution | 20% | Works end to end, reliable, clean code |
| UX for display/voice | 15% | Legible on 576x288 mono, natural voice |
| Business and safety | 10% | Real demand, careful with data and money |

The organizers say "read and write" is what they judge first.

## Prizes and rules that matter
- Grand $2,000 + 2 G2. 1st in each of 4 tracks $1,250. 2nd $375. Best Telegram $1,000.
- **A project wins at most one cash prize** (the highest one it places in).
- You can enter a second track (2 max) only if the app really connects apps from both tracks, e.g. Telegram + Hyperliquid.
- Money: testnet, paper trading or read-only only. No custody, no financial advice, no secrets in the repo.
- Must submit: public repo with a setup README, a demo video of 3 minutes or less (simulator is fine), and a description covering the problem, users, how it works and the track. Optional: up to 5 API feature requests and an `.ehpk` build.
- The README must say what existed before Nov 23. Code built before then is allowed, but say so (one competitor does).

## Platform facts (hub.evenrealities.com/docs)
- Display: 576x288, 4-bit greyscale rendered green, **no background fill** (only borders, text and images).
- **Max 4 image containers + 8 other containers. Only ONE event-capturing container.**
- One LVGL font, no monospace, no font sizes. Use `>` for cursor/buttons, toggle `borderWidth` for selection, `━─█▇▆▅▄▃▂▁` for bars.
- `textContainerUpgrade` takes up to 2000 chars. Paginate at about 400-500 chars.
- Input: press, double press, swipe up/down, long press and release. The R1 ring has the same gestures.
- Mic: 4-mic array, one 16 kHz PCM stream. Bring your own STT (Whisper, Deepgram, Groq). The `asr` template has the wiring.
- No camera or speaker on the glasses. The phone camera and album are reachable via the SDK.
- SDK `@evenrealities/even_hub_sdk` (0.0.14 is documented; one competitor uses 0.0.16). Match `min_sdk_version` in `app.json`.
- Network: the domain must be on the `app.json` whitelist AND return correct CORS headers. Route calls through your own backend.
- Android may suspend the WebView. Persist state to `localStorage`, reconnect WebSockets and re-arm the mic on foreground.
- Known bug (templates#3): `.ehpk` sideload may ignore double/long press and the storage API on real glasses. Test in the simulator and don't let the demo depend on long press.
- Templates: `npx degit even-realities/evenhub-templates/{minimal|asr|image|text-heavy}`.
- Tools: `npm i -g @evenrealities/evenhub-cli @evenrealities/evenhub-simulator`, then `evenhub-simulator http://localhost:5173`.
- Official repo `even-realities/everything-evenhub` includes Claude Code skills/tooling.
- Figma design guidelines are linked from /docs/build/design-guidelines.

## Competitive landscape
**Telegram digest + AI reply is crowded.**
- Hackathon builds already seen: "Heads Up" (DeusAcc: group digest, tap sends AI draft, hold to speak and rewrite with Whisper, Groq), "Heads-Up Digest" (Telegram digest + read-only OKX watchlist; it existed before Nov 23).
- Already in the catalogue or community: Message Lens (WhatsApp/Signal/Telegram via Beeper, needs a desktop), TeleGlance, TG Glance (AI-drafted Telegram replies), VozGram (voice to Telegram/WhatsApp), Telegram HUD, even-matrix, Reddit client, news apps.
- Popular in the catalogue: Weather, OcuClaw (AI agent), Navigaze, Music, Books, Live News, Aside, IRIS, Notes, Pomodoro.
- 121 builds and about 559 hackers. Most will cluster in Track 01.

**Likely less contested:** Track 02 (Polymarket/Hyperliquid/Gram Wallet testnet with voice + tap confirm), Track 03 (exchange PnL/alerts + Yes/No confirm), and Track 04 (meeting brief from Calendar + Gmail).

## Judge context (inference)
- TVM Ventures' name and the USDT-on-TON payout suggest a TON/Telegram lean. Gram Wallet (TON) is listed in Track 02, so a Telegram + TON or Telegram + trading flow probably fits the sponsor's interests.
- Even Realities judges care about following the platform: one thing on screen, sensible gestures, surviving lock/suspend, clean `app.json`.

## Strategy recommendations
1. **Don't build another plain Telegram digest.** Either go cross-track (Telegram + Crypto) or pick a less crowded track.
2. Strongest candidate: **a Telegram signal becomes a one-tap testnet trade.** The app reads the Telegram channels/groups you pick, an LLM pulls out an actionable call (e.g. "Long ETH, SL 3,100"), and the glasses show `Long ETH 0.1 @ mkt? > Yes  No`. A tap places it on the Hyperliquid testnet (or a Polymarket bet). Swipe for live position PnL. Voice can change it: "half size". This enters Track 01 + 02 and is eligible for Best Telegram, so it has three ways to win.
3. Lower-risk alternative: **"Next meeting" brief** (Calendar + Gmail + Telegram DMs from that person), tap to send "running 5 min late", voice to reschedule. Track 04.
4. Whatever you build, nail these:
   - At most 3 lines per screen, and every screen has one obvious tap action.
   - AI draft by default, then tap to send. Voice edits only. Nothing is sent without an explicit tap.
   - **Demo Mode with bundled data and zero keys**, so judges can run it in the simulator in 1 minute.
   - Backend holds all keys. Messages kept in memory with a TTL. Prompt-injection guard. Testnet banner on screen.
   - Handle Android suspend: persist state, reconnect.
   - Video: open on the real-life problem in 10 seconds, show the read->write loop end to end in under 60 seconds, then cover safety and business.
   - Fill in the optional "5 API feature requests" (cheap goodwill), and ship an `.ehpk`.
   - Name a community in "How did you hear" (Community Partner Award).
