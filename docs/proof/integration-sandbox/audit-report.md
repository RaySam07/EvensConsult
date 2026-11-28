# Hash-chained audit proof

Generated: 2026-11-28T00:40:01.011Z

This is the local sandbox audit trail rendered for inspection. It records consent, preview writer provenance, doctor approval, retries and delivery metadata. It deliberately contains no transcript, SOAP text, letter body or patient message content. Each row's hash commits to the row and the previous row hash; the first row uses `genesis`. Chain valid: **yes** across 13 events.

| Time (UTC) | Event | Writer/delivery | Status/answer | Detail | Hash prefix |
| --- | --- | --- | --- | --- | --- |
| 2026-11-28T00:39:56.696Z | consent |  | false |  | `cc5b0261c24b` |
| 2026-11-28T00:39:57.047Z | consent |  | true |  | `3029343928cb` |
| 2026-11-28T00:40:00.651Z | close-preview | deterministic |  |  | `a3a73fb5338b` |
| 2026-11-28T00:40:00.655Z | close-preview | claude |  |  | `edaae46c83bb` |
| 2026-11-28T00:40:00.696Z | approve | claude |  |  | `e369cedd1429` |
| 2026-11-28T00:40:00.702Z | delivery | followup | sent | Google Calendar | `11a416ee15c9` |
| 2026-11-28T00:40:00.704Z | delivery | letter | failed | POST http://127.0.0.1:34613/gmail/v1/users/me/messages/send failed 503: "sandbox injected Gmail failure" | `4eb79368b3f6` |
| 2026-11-28T00:40:00.704Z | delivery | orders | failed | POST http://127.0.0.1:34613/gmail/v1/users/me/messages/send failed 503: "sandbox injected Gmail failure" | `b99a1bebc030` |
| 2026-11-28T00:40:00.705Z | delivery | note | failed | POST http://127.0.0.1:34613/gmail/v1/users/me/messages/send failed 503: "sandbox injected Gmail failure" | `9728ee11e6be` |
| 2026-11-28T00:40:00.852Z | retry |  |  |  | `85577a723389` |
| 2026-11-28T00:40:00.854Z | delivery | note | sent | Gmail sent · Notion page | `9a09c6419f4b` |
| 2026-11-28T00:40:00.854Z | delivery | letter | sent | Gmail sent | `d69e96a361c9` |
| 2026-11-28T00:40:00.855Z | delivery | orders | sent | Gmail sent | `e80ea6479b61` |

Raw artifact: `audit.jsonl`.
