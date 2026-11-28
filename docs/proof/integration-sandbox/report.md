# Local integration sandbox proof

Generated: 2026-11-28T08:07:09.009Z
Command: `npm run integration:sandbox` · replay speed 20x

**This is not live validation.** The real Consult server and delivery pipeline ran against localhost fakes for Google, Notion and Claude. No real external service, patient or account was contacted. It proves the exact request wiring end-to-end while keeping the live-integration boundary honest.

## End-to-end result

| Check | Result |
| --- | --- |
| Token gate rejects unauthenticated health | pass |
| Token gate rejects unauthenticated state | pass |
| Token gate rejects unauthenticated websocket | pass |
| Token gate rejects unauthenticated integrations | pass |
| Token gate rejects unauthenticated audit API | pass |
| Authorized audit API returns verified hash-chained events | pass |
| Google token file is owner-only | pass |
| Audit log file is owner-only | pass |
| Google demo before OAuth | pass |
| OAuth redirect issued | pass |
| OAuth redirect targets local callback | pass |
| OAuth authorization-code exchange | pass |
| OAuth refresh-token exchange | pass |
| Calendar read | pass |
| Gmail lab read | pass |
| Notion history read | pass |
| No delivery writes before approval | pass |
| Claude rewrites initial preview and doctor text-input edit | pass |
| Notion page write | pass |
| Calendar write | pass |
| Gmail failure, HTTP retry and recovery attempts recorded | pass |
| Initial Gmail failure visible | pass |
| Calendar still succeeds during partial failure | pass |
| Swipe-up retry recovers all failed writes | pass |
| Google marked connected | pass |
| Notion marked connected | pass |
| All four deliveries sent with explicit Gmail detail | pass |
| Brief used Calendar | pass |
| Brief used Gmail lab | pass |
| Brief used Notion memory | pass |
| Claude-translated letter relabelled | pass |
| Claude writer provenance marked | pass |
| Audit hash chain valid | pass |
| Audit records consent decisions | pass |
| Audit records pre-approval Claude preview | pass |
| Doctor text-input voice edit audited | pass |
| Audit records approval retry and delivery outcomes without provider error details | pass |

## Injected Gmail failure before retry

| Output | Apps | Status | Detail |
| --- | --- | --- | --- |
| Visit note | Notion + Gmail | failed | POST http://127.0.0.1:63926/gmail/v1/users/me/messages/send failed 503: "sandbox injected Gmail failure" |
| Follow-up Tuesday am | Calendar | sent | Google Calendar |
| Letter in Hindi | Gmail | failed | POST http://127.0.0.1:63926/gmail/v1/users/me/messages/send failed 503: "sandbox injected Gmail failure" |
| ECG order | Gmail · nurse | failed | POST http://127.0.0.1:63926/gmail/v1/users/me/messages/send failed 503: "sandbox injected Gmail failure" |

## Deliveries after swipe-up retry

| Output | Apps | Status | Detail |
| --- | --- | --- | --- |
| Visit note | Notion + Gmail | sent | Gmail sent · Notion page |
| Follow-up Tuesday am | Calendar | sent | Google Calendar |
| Letter in Hindi | Gmail | sent | Gmail sent |
| ECG order | Gmail · nurse | sent | Gmail sent |

## Recorded request volume

| Service | Shape | Count |
| --- | --- | ---: |
| Google read | GET /calendar events + GET /gmail messages | 11 |
| Google write | POST /calendar events + POST /gmail send | 10 |
| Notion read | POST /databases/query + GET /blocks children | 20 |
| Notion write | POST /pages | 1 |
| Claude write assist | POST /v1/messages | 2 |

Artifacts: `requests.json` records every localhost request with credentials redacted; `final-state.json` keeps the final lens state, outputs and delivery statuses; `audit.jsonl` is the hash-chained local audit proof without transcript content.

No failures. The sandbox harness exits nonzero if any expected read/write or consent behavior is absent.
