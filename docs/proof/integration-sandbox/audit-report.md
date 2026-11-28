# Hash-chained audit proof

Generated: 2026-11-28T00:38:19.510Z

This is the local sandbox audit trail rendered for inspection. It records consent, preview writer provenance, doctor approval, retries and delivery metadata. It deliberately contains no transcript, SOAP text, letter body or patient message content. Each row's hash commits to the row and the previous row hash; the first row uses `genesis`. Chain valid: **yes** across 13 events.

| Time (UTC) | Event | Writer/delivery | Status/answer | Detail | Hash prefix |
| --- | --- | --- | --- | --- | --- |
| 2026-11-28T00:38:15.190Z | consent |  | false |  | `4237f94e6cfb` |
| 2026-11-28T00:38:15.543Z | consent |  | true |  | `e66e477bccfd` |
| 2026-11-28T00:38:19.147Z | close-preview | deterministic |  |  | `cf377e5fd663` |
| 2026-11-28T00:38:19.150Z | close-preview | claude |  |  | `16b3cbd0cf82` |
| 2026-11-28T00:38:19.194Z | approve | claude |  |  | `500f72864371` |
| 2026-11-28T00:38:19.201Z | delivery | followup | sent | Google Calendar | `ad03439d75f2` |
| 2026-11-28T00:38:19.202Z | delivery | letter | failed | POST http://127.0.0.1:34585/gmail/v1/users/me/messages/send failed 503: "sandbox injected Gmail failure" | `7adc2986b902` |
| 2026-11-28T00:38:19.203Z | delivery | orders | failed | POST http://127.0.0.1:34585/gmail/v1/users/me/messages/send failed 503: "sandbox injected Gmail failure" | `418dd814c85a` |
| 2026-11-28T00:38:19.203Z | delivery | note | failed | POST http://127.0.0.1:34585/gmail/v1/users/me/messages/send failed 503: "sandbox injected Gmail failure" | `42ebd951cfe4` |
| 2026-11-28T00:38:19.349Z | retry |  |  |  | `53dd169c6bea` |
| 2026-11-28T00:38:19.351Z | delivery | note | sent | Gmail sent · Notion page | `10ec76b2f593` |
| 2026-11-28T00:38:19.351Z | delivery | letter | sent | Gmail sent | `4da50f1445be` |
| 2026-11-28T00:38:19.352Z | delivery | orders | sent | Gmail sent | `cb5ff50b8455` |

Raw artifact: `audit.jsonl`.
