# Hash-chained audit proof

Generated: 2026-11-28T00:26:17.511Z

This is the local sandbox audit trail rendered for inspection. It records consent, preview writer provenance, doctor approval, retries and delivery metadata. It deliberately contains no transcript, SOAP text, letter body or patient message content. Each row's hash commits to the row and the previous row hash; the first row uses `genesis`. Chain valid: **yes** across 13 events.

| Time (UTC) | Event | Writer/delivery | Status/answer | Detail | Hash prefix |
| --- | --- | --- | --- | --- | --- |
| 2026-11-28T00:26:13.180Z | consent |  | false |  | `ff3bf0b7b009` |
| 2026-11-28T00:26:13.534Z | consent |  | true |  | `a2471dd9b929` |
| 2026-11-28T00:26:17.138Z | close-preview | deterministic |  |  | `7d5515120af1` |
| 2026-11-28T00:26:17.142Z | close-preview | claude |  |  | `2a6bed1f744c` |
| 2026-11-28T00:26:17.192Z | approve | claude |  |  | `be26dcddd8a2` |
| 2026-11-28T00:26:17.203Z | delivery | followup | sent | Google Calendar | `97335c8e67bf` |
| 2026-11-28T00:26:17.205Z | delivery | letter | failed | POST http://127.0.0.1:36263/gmail/v1/users/me/messages/send failed 503: "sandbox injected Gmail failure" | `dac075a610d8` |
| 2026-11-28T00:26:17.205Z | delivery | orders | failed | POST http://127.0.0.1:36263/gmail/v1/users/me/messages/send failed 503: "sandbox injected Gmail failure" | `0dcd519560e5` |
| 2026-11-28T00:26:17.206Z | delivery | note | failed | POST http://127.0.0.1:36263/gmail/v1/users/me/messages/send failed 503: "sandbox injected Gmail failure" | `d57daec26476` |
| 2026-11-28T00:26:17.350Z | retry |  |  |  | `4181ea171a72` |
| 2026-11-28T00:26:17.352Z | delivery | note | sent | Gmail sent · Notion page | `e751c5056cd7` |
| 2026-11-28T00:26:17.352Z | delivery | letter | sent | send | `2144c1cdc74a` |
| 2026-11-28T00:26:17.353Z | delivery | orders | sent | send | `005ed4620c4b` |

Raw artifact: `audit.jsonl`.
