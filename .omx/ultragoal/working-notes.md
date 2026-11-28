# EvensConsult working notes (continuation aid)

Current main is local-only because RaySam07/EvensConsult remains inaccessible through the git proxy and direct GitHub. G001-G008 are locally complete and checkpointed in `.omx/ultragoal/ledger.jsonl`; local `--no-ff` merges are a temporary approximation of the requested PR workflow, not real GitHub PRs.

Current validation baseline: `npm run verify` passes (74/74 tests, build, bench, OAuth integration sandbox, SMTP fallback sandbox and fresh-clone smoke); OAuth sandbox is 35/35; SMTP fallback sandbox is 12/12; simulator proof is 5/5; `npm run submission:check` is 44/44. The submission video is the regenerated 85.7-second captioned cut and `dist/EvenConsult-hackathon-submission.zip` is regenerated after each merge with `npm run submission`.

Recent hardening beyond G008: exact pre-approval Claude/deterministic writer provenance; grounding rejection for ungrounded clinical rewrites; injected Gmail failure plus swipe-up retry and Notion idempotence proof; hash-chained local audit trail with provider-error minimization; owner-only local token/memory/prompt/audit files; localhost default binding; token-gated state/outputs/deliveries/integrations/audit/websocket; LAN binding refused without `CONSULT_TOKEN`; concurrent Google refresh deduplication; end-to-end localhost SMTP fallback proof; rendered audit report linked from `/evidence`; Studio-visible server-verified audit panel; setup preflight command; safer medication-negation handling; reversed-interaction wording; doctor-authored assessment guard for Claude rewrites; MIME/header/ICS hardening; conservative soundalike learning; adversarial clinical-language matrix 41/41; portable archive-carried bench evidence; exact follow-up time parsing and valid after-midnight Calendar ends; guided /try loop verified end-to-end; bare allergy-answer coreference; medication-use and spoken-allergy retraction; record-vs-patient medication and allergy reconciliation prompts; direct allergy-question/bare-answer coreference without treating the question as an allergy; final-clause allergy polarity; explicit symptom corrections and contradictory negative/positive symptom bullets reconcile; third-party symptom attribution guard; patient symptom-question/uncertainty guard; prescription-plan extraction with clause-scoped rejected-alternative/prior-prescription guards; amoxycillin/plural penicillin recognition; exact medicine identities for grouped aliases.

Useful next improvements:
- Restore GitHub access, push branches, open real PRs and attach `.ehpk` to a release.
- Obtain clinic-controlled Google OAuth or Gmail app-password, Notion and Anthropic credentials; run live validation and record the real-integration segment before 2026-11-28 22:00 UTC if possible.
- Consider stronger rewrite validation for plan/letter content and additional clinical adversarial tests.
- Consider accessibility/performance polish and another Studio/browser evidence audit after any UX change.
- Keep evidence metrics and the submission video synchronized after any user-visible proof change.

Do not commit secrets. `.env`, `.local/`, tokens and real clinic addresses stay out of the repository.
