# Handoff: Even Consult → win Heads Up (Track 04)

Written 2026-11-27 ~20:40 UTC. **Deadline 2026-11-29 19:59 UTC; aim to submit by 18:00 UTC.**
This branch (`handoff/ultragoal`) only carries planning files. Do not merge it. Work on feature branches from `main`.

## Read in this order
1. `brief.md`: the architecture invariants (non-negotiable) and the workflow.
2. `goals.json`: 8 stories (G001–G008) with their status. `ledger.jsonl` is the audit trail; append a checkpoint line per story.
3. `prd-win-heads-up.md` (v1) and `prd-win-heads-up-v2.md` (v2). Both were consensus-reviewed (Architect + Critic approved). **The "Revision N" sections at the bottom override earlier text.** v2 builds on v1.
4. `win-heads-up-20261127T1915Z.md`: verified facts, hackathon rules and repo gaps. `hackathon-research.md` covers platform facts and the competition.

## Hackathon essentials
- Track 04 allows ONLY: Claude, ChatGPT, Gemini, Perplexity, Gmail, Google Calendar, Outlook, Notion. We use **Claude, Gmail, Google Calendar, Notion**. No Google Docs, no Slack.
- Judging: usefulness 30, read & write 25 (judged first), technical 20, UX 15, business & safety 10.
- Submit: public repo + setup README, video of 3 minutes or less (the simulator is fine), and a description. Optional `.ehpk`. The README must state what existed before Nov 23.
- Google sign-in does not work inside the Even WebView, so use a server-side `/connect` page.

## Status
- **G001 done**: PR #1 merged (`2f838e3`). Outputs now map to Notion+Gmail / Calendar / Gmail / Gmail-nurse. There is a `Delivery` model (`pending|sent|drafted|demo|failed`), a computed honest sent title, and swipe-up retries only the failed deliveries (no retry while any are pending). The demo sinks write to `.local/outbox/`. 26 vitest tests pass. Code is in `apps/server/src/delivery.ts` and `session.ts` (`send`, `runSinks`, `retryFailed`, `sentTitle`).
- **G002 not started** (the working tree was clean when handed off). Its full spec is below.
- G003–G008 are pending; see goals.json and the plans.
- Root README.md and apps/site still mention Docs/Slack. That's intentional: G008 rewrites them.

## Credentials (none yet)
The user has not provided keys. Everything must work in zero-key Demo Mode; real integrations switch on from env (`apps/server/.env`, never committed). Needed for G004: a Notion integration token + a shared "Visits" DB; a Google OAuth client (testing mode; the demo account added as a test user) with the Gmail + Calendar APIs, OR a Gmail app password (SMTP fallback); an Anthropic API key; clinic/nurse/patient/lab email addresses. **The Google OAuth go/no-go is 2026-11-28 12:00 UTC**; if it isn't working by then, use the SMTP + .ics fallback.

## Workflow rules (agreed with the user)
- One branch + PR per story against `RaySam07/EvensConsult` `main`. You may merge your own PR when tests/build are green. Rebase on main first; the owner, Rayan, also pushes.
- Commit trailer: `Generated with [Devin](https://devin.ai)` / `Co-Authored-By: Devin <158243242+devin-ai-integration[bot]@users.noreply.github.com>`.
- Verify per story: `cd apps/server && npx vitest run && npx tsc --noEmit -p .`; `npm run build --prefix apps/glasses`; `npm run build --prefix apps/web`; `npm run bench`.
- Schedule checkpoints (UTC): Nov 28 12:00 OAuth go/no-go · Nov 28 22:00 the real-integration video segment recorded · Nov 29 08:00 the video starts regardless · Nov 29 18:00 fresh-clone test + submit.
- Cut order if late: G007 (voice edit) → the Notion read in G004 → the GIF in G005 → the CI badge.

## G002 spec: isomorphic engine refactor (next up)
Goal: Session + engine importable in a browser bundle with zero `node:` imports in their transitive graph, no behaviour change; `new Session()` / `new Session({replay,speed,sinks})` keep working; all 26 tests pass unmodified.
1. `apps/server/src/engine/rules-data.ts` (isomorphic): static JSON imports of packages/rules/*.json, packages/fixtures/patients.json and terminology. It exports everything rules.ts exports except `repoRoot` (the interfaces, drugs, pairs, allergyRules, redflags, askRules, patients, drugById, terminology), plus `visits: Record<string, Visit>` (explicit imports of eval/visits/menon.json and menon-misheard.json; new visits must be added here) and `visitData(name)`, which throws on unknown names. Check whether tsx/vitest need `with { type: 'json' }`.
2. `engine/rules.ts` keeps `repoRoot`, the fs `loadVisit`, and `export * from './rules-data'`.
3. engine/extract.ts, safety.ts, recalibrate.ts and session.ts import from rules-data. Session replay uses `visitData()`.
4. `memory-core.ts`: shortDate, the types, a `MemoryStore` interface with exactly the members Session uses (doctor.terms/habits/corrections, lastBp, learn, addVisit, habit, saveDoctor, lastVisit, patient), and `InMemoryStore` seeded from packages/fixtures/history.json. `memory.ts` keeps the Node `Memory implements MemoryStore` and re-exports the core.
5. `delivery-core.ts`: the `Sink` interface + a `demoSink(id, record?)` factory. `delivery.ts` (Node) keeps `demoSinks()` with the outbox writer.
6. `services.ts`: `interface SessionServices { env; memory: MemoryStore; writeSttPrompt(text): void; sinks(): Sink[] }`. `node-services.ts` owns `STT_PROMPT_FILE`, ONE module-level shared `Memory` (the doctor's memory outlives patients), `writeSttPrompt` (keep the `MEMORY==='off'` no-op) and the Node demoSinks, and exports `nodeServices()`. `platform-services.ts` does `export { nodeServices as defaultServices } from './node-services'`. `platform-services.browser.ts` gives env `{}`, an InMemoryStore singleton, a no-op prompt and in-memory demo sinks. (The browser alias comes in G006; no vite config now.)
7. `Session(opts = {}, services = defaultServices())`. Replace process.env.SPEAKER, every `memory.`, the writeSttPrompt file logic and the default sinks with the services. Timers become `ReturnType<typeof setTimeout>`. Remove the module-level `memory` and `STT_PROMPT_FILE` and the node:fs/path/repoRoot imports from session.ts.
8. stt.ts imports STT_PROMPT_FILE from `./node-services`. outputs.ts is already isomorphic (type-only Session import).
9. New `apps/server/test/browser-graph.test.ts`: walk static imports from src/session.ts and from apps/glasses/src/lens/layout.ts (skip `import type`), resolving `./platform-services` to `.browser.ts`. Assert no `node:`/builtin specifiers and that none of rules.ts, memory.ts, delivery.ts, node-services.ts, platform-services.ts, stt.ts or index.ts are reached. Sanity check: it must fail when `import 'node:fs'` is temporarily added to rules-data.ts.
Verify: vitest (26 + graph), tsc, `npm run bench`, `npm run server:replay` (/health ok, /state JSON, then stop it), the glasses + web builds.
