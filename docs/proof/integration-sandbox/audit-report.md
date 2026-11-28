# Hash-chained audit proof

Generated: 2026-11-28T00:50:20.244Z

This is the local sandbox audit trail rendered for inspection. It records consent, preview writer provenance, doctor approval, retries and delivery metadata. It deliberately contains no transcript, SOAP text, letter body or patient message content. Each row's hash commits to the row and the previous row hash; the first row uses `genesis`. Chain valid: **yes** across 13 events.

| Time (UTC) | Event | Writer/delivery | Status/answer | Detail | Hash prefix |
| --- | --- | --- | --- | --- | --- |
| 2026-11-28T00:50:15.926Z | consent |  | false |  | `b359184340b0` |
| 2026-11-28T00:50:16.279Z | consent |  | true |  | `3e6dfddf6806` |
| 2026-11-28T00:50:19.883Z | close-preview | deterministic |  |  | `2cd13db3a6a8` |
| 2026-11-28T00:50:19.887Z | close-preview | claude |  |  | `91d4c6d0eceb` |
| 2026-11-28T00:50:19.929Z | approve | claude |  |  | `1a89f14d6d0b` |
| 2026-11-28T00:50:19.936Z | delivery | followup | sent | Google Calendar | `71747570e91e` |
| 2026-11-28T00:50:19.938Z | delivery | letter | failed | POST http://127.0.0.1:37615/gmail/v1/users/me/messages/send failed 503: "sandbox injected Gmail failure" | `da9872ac4de2` |
| 2026-11-28T00:50:19.938Z | delivery | orders | failed | POST http://127.0.0.1:37615/gmail/v1/users/me/messages/send failed 503: "sandbox injected Gmail failure" | `ceb574fbfa2c` |
| 2026-11-28T00:50:19.939Z | delivery | note | failed | POST http://127.0.0.1:37615/gmail/v1/users/me/messages/send failed 503: "sandbox injected Gmail failure" | `658040be2370` |
| 2026-11-28T00:50:20.084Z | retry |  |  |  | `4435f3b129d1` |
| 2026-11-28T00:50:20.085Z | delivery | note | sent | Gmail sent · Notion page | `915e4fbdd0a8` |
| 2026-11-28T00:50:20.086Z | delivery | letter | sent | Gmail sent | `9d324e5c63f5` |
| 2026-11-28T00:50:20.086Z | delivery | orders | sent | Gmail sent | `49184ef1ea97` |

Raw artifact: `audit.jsonl`.
