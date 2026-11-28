# Hash-chained audit proof

Generated: 2026-11-28T00:20:29.659Z

This is the local sandbox audit trail rendered for inspection. It records consent, preview writer provenance, doctor approval, retries and delivery metadata. It deliberately contains no transcript, SOAP text, letter body or patient message content. Each row's hash commits to the row and the previous row hash; the first row uses `genesis`. Chain valid: **yes** across 13 events.

| Time (UTC) | Event | Writer/delivery | Status/answer | Detail | Hash prefix |
| --- | --- | --- | --- | --- | --- |
| 2026-11-28T00:20:25.330Z | consent |  | false |  | `80d415aa65d8` |
| 2026-11-28T00:20:25.684Z | consent |  | true |  | `a20e7a9c06e7` |
| 2026-11-28T00:20:29.288Z | close-preview | deterministic |  |  | `a09377899b27` |
| 2026-11-28T00:20:29.293Z | close-preview | claude |  |  | `9f7320bb42b3` |
| 2026-11-28T00:20:29.342Z | approve | claude |  |  | `1815cad38832` |
| 2026-11-28T00:20:29.349Z | delivery | followup | sent | Google Calendar | `249a9dbef9ef` |
| 2026-11-28T00:20:29.351Z | delivery | letter | failed | POST http://127.0.0.1:43065/gmail/v1/users/me/messages/send failed 503: "sandbox injected Gmail failure" | `975d57a69842` |
| 2026-11-28T00:20:29.352Z | delivery | orders | failed | POST http://127.0.0.1:43065/gmail/v1/users/me/messages/send failed 503: "sandbox injected Gmail failure" | `d663ca38cb8d` |
| 2026-11-28T00:20:29.352Z | delivery | note | failed | POST http://127.0.0.1:43065/gmail/v1/users/me/messages/send failed 503: "sandbox injected Gmail failure" | `2e7ef197b4a6` |
| 2026-11-28T00:20:29.499Z | retry |  |  |  | `c1699a4ed67b` |
| 2026-11-28T00:20:29.500Z | delivery | note | sent | Gmail sent · Notion page | `4fcf0632507f` |
| 2026-11-28T00:20:29.501Z | delivery | letter | sent | send | `10fca71f00a3` |
| 2026-11-28T00:20:29.501Z | delivery | orders | sent | send | `0615bae172c0` |

Raw artifact: `audit.jsonl`.
