# Hash-chained audit proof

Generated: 2026-11-28T00:35:42.409Z

This is the local sandbox audit trail rendered for inspection. It records consent, preview writer provenance, doctor approval, retries and delivery metadata. It deliberately contains no transcript, SOAP text, letter body or patient message content. Each row's hash commits to the row and the previous row hash; the first row uses `genesis`. Chain valid: **yes** across 13 events.

| Time (UTC) | Event | Writer/delivery | Status/answer | Detail | Hash prefix |
| --- | --- | --- | --- | --- | --- |
| 2026-11-28T00:35:38.083Z | consent |  | false |  | `7c91e60fd69a` |
| 2026-11-28T00:35:38.437Z | consent |  | true |  | `d7dce61e4617` |
| 2026-11-28T00:35:42.038Z | close-preview | deterministic |  |  | `de999b6da0dc` |
| 2026-11-28T00:35:42.042Z | close-preview | claude |  |  | `3ef06f1d6788` |
| 2026-11-28T00:35:42.082Z | approve | claude |  |  | `945701d3d094` |
| 2026-11-28T00:35:42.099Z | delivery | followup | sent | Google Calendar | `97b6720ebe9c` |
| 2026-11-28T00:35:42.101Z | delivery | letter | failed | POST http://127.0.0.1:43005/gmail/v1/users/me/messages/send failed 503: "sandbox injected Gmail failure" | `4cbe6dece1d7` |
| 2026-11-28T00:35:42.101Z | delivery | orders | failed | POST http://127.0.0.1:43005/gmail/v1/users/me/messages/send failed 503: "sandbox injected Gmail failure" | `70622eba3c86` |
| 2026-11-28T00:35:42.101Z | delivery | note | failed | POST http://127.0.0.1:43005/gmail/v1/users/me/messages/send failed 503: "sandbox injected Gmail failure" | `87159eace75d` |
| 2026-11-28T00:35:42.248Z | retry |  |  |  | `741c992f853b` |
| 2026-11-28T00:35:42.250Z | delivery | note | sent | Gmail sent · Notion page | `8b56010a3ed5` |
| 2026-11-28T00:35:42.251Z | delivery | letter | sent | Gmail sent | `193efa879883` |
| 2026-11-28T00:35:42.251Z | delivery | orders | sent | Gmail sent | `9d79d9cb0e52` |

Raw artifact: `audit.jsonl`.
