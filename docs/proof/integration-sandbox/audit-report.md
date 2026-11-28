# Hash-chained audit proof

Generated: 2026-11-28T00:46:24.445Z

This is the local sandbox audit trail rendered for inspection. It records consent, preview writer provenance, doctor approval, retries and delivery metadata. It deliberately contains no transcript, SOAP text, letter body or patient message content. Each row's hash commits to the row and the previous row hash; the first row uses `genesis`. Chain valid: **yes** across 13 events.

| Time (UTC) | Event | Writer/delivery | Status/answer | Detail | Hash prefix |
| --- | --- | --- | --- | --- | --- |
| 2026-11-28T00:46:20.126Z | consent |  | false |  | `d215f059a1c9` |
| 2026-11-28T00:46:20.480Z | consent |  | true |  | `45ccd7091efd` |
| 2026-11-28T00:46:24.082Z | close-preview | deterministic |  |  | `3c25666ac928` |
| 2026-11-28T00:46:24.086Z | close-preview | claude |  |  | `89b9caf46116` |
| 2026-11-28T00:46:24.128Z | approve | claude |  |  | `cddc7c7ed3a5` |
| 2026-11-28T00:46:24.135Z | delivery | followup | sent | Google Calendar | `538104a710aa` |
| 2026-11-28T00:46:24.137Z | delivery | letter | failed | POST http://127.0.0.1:37431/gmail/v1/users/me/messages/send failed 503: "sandbox injected Gmail failure" | `ecfd21356dc1` |
| 2026-11-28T00:46:24.137Z | delivery | orders | failed | POST http://127.0.0.1:37431/gmail/v1/users/me/messages/send failed 503: "sandbox injected Gmail failure" | `415393e35846` |
| 2026-11-28T00:46:24.138Z | delivery | note | failed | POST http://127.0.0.1:37431/gmail/v1/users/me/messages/send failed 503: "sandbox injected Gmail failure" | `927c054fe9e5` |
| 2026-11-28T00:46:24.284Z | retry |  |  |  | `9e60a34e9d39` |
| 2026-11-28T00:46:24.286Z | delivery | note | sent | Gmail sent · Notion page | `79137d4582e1` |
| 2026-11-28T00:46:24.286Z | delivery | letter | sent | Gmail sent | `cdf3b9ef8531` |
| 2026-11-28T00:46:24.287Z | delivery | orders | sent | Gmail sent | `e218e092e34d` |

Raw artifact: `audit.jsonl`.
