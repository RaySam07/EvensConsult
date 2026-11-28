# Local SMTP fallback sandbox proof

Generated: 2026-11-28T01:20:16.864Z
Command: `node tools/smtp-fallback-sandbox.mjs` · replay speed 20x

**This is not live validation.** The real Consult server ran with Google OAuth absent, Gmail transport forced to SMTP, a localhost SMTP server, and localhost Notion/Claude fakes. It proves the fallback path end-to-end without contacting Gmail, Google, Notion, Anthropic or any external network.

## Checks

| Check | Result |
| --- | --- |
| Four SMTP messages accepted | pass |
| SMTP recipients match clinic and patient boundaries | pass |
| Follow-up uses clinic-only .ics invite | pass |
| ICS attachment is a METHOD:REQUEST in clinic timezone | pass |
| Notion page write | pass |
| Claude rewrite | pass |
| All four deliveries sent | pass |
| SMTP delivery details are honest | pass |
| Calendar detail is SMTP fallback | pass |
| Google remains honestly demo | pass |
| Claude writer provenance marked | pass |
| Visit reaches sent state | pass |

## Final deliveries

| Delivery | Apps | Status | Detail |
| --- | --- | --- | --- |
| Visit note | Notion + Gmail | sent | SMTP sent · Notion page |
| Follow-up Tuesday am | Calendar | sent | SMTP .ics invite |
| Letter in Hindi | Gmail | sent | SMTP sent |
| ECG order | Gmail · nurse | sent | SMTP sent |

Artifacts: `messages.json` records the exact localhost SMTP message bodies; `final-state.json` keeps outputs, integrations and delivery statuses.

No failures. The harness exits nonzero if any expected fallback behavior is absent.
