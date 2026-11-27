# Ultragoal brief: Even Consult wins Heads Up (Track 04)
Source plans (consensus-approved): .omx/plans/prd-win-heads-up.md (v1 + Revision 1 + addendum) and .omx/plans/prd-win-heads-up-v2.md (v2 + Revisions 1-6 + addendum). Revisions override earlier text.
Deadline: 2026-11-29 19:59 UTC. Submit by 18:00 UTC.
## Architecture invariants
1. Only Track 04 apps in product and copy: Claude, Gmail, Google Calendar, Notion. No Google Docs or Slack.
2. Honest by construction: no screen claims an action that did not happen (Delivery status sent/drafted/demo/failed).
3. Zero-key Demo Mode always works end to end.
4. Safety decisions are rules-only; the LLM only drafts. Nothing leaves without the doctor's tap.
5. The glasses app only renders LensState; the server owns the visit.
6. No secrets in the repo; .local/ and .env stay ignored.
7. The browser /try graph contains no node: imports (once G002 lands).
8. The existing 21 engine tests keep passing (except the intentional Last-row change).
## Workflow
One branch + PR per story against RaySam07/EvensConsult main; merge own PR when tests/build are green (user-approved). Rebase on main before each PR (Rayan is pushing).
