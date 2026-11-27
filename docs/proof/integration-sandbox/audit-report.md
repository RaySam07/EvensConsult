# Hash-chained audit proof

Generated: 2026-11-27T23:40:48.443Z

This is the local sandbox audit trail rendered for inspection. It records consent, preview writer provenance, doctor approval, retries and delivery metadata. It deliberately contains no transcript, SOAP text, letter body or patient message content. Each row's hash commits to the row and the previous row hash; the first row uses `genesis`. Chain valid: **yes** across 13 events.

| Time (UTC) | Event | Writer/delivery | Status/answer | Detail | Hash prefix |
| --- | --- | --- | --- | --- | --- |
| 2026-11-27T23:40:44.110Z | consent |  | false |  | `470cfae7ef9f` |
| 2026-11-27T23:40:44.463Z | consent |  | true |  | `a571eca8c50d` |
| 2026-11-27T23:40:48.066Z | close-preview | deterministic |  |  | `8c372dee104d` |
| 2026-11-27T23:40:48.070Z | close-preview | claude |  |  | `098578537fba` |
| 2026-11-27T23:40:48.125Z | approve | claude |  |  | `559b368d340d` |
| 2026-11-27T23:40:48.133Z | delivery | followup | sent | Google Calendar | `78c90478c2cd` |
| 2026-11-27T23:40:48.135Z | delivery | letter | failed | POST http://127.0.0.1:35969/gmail/v1/users/me/messages/send failed 503: "sandbox injected Gmail failure" | `494088641d0b` |
| 2026-11-27T23:40:48.135Z | delivery | orders | failed | POST http://127.0.0.1:35969/gmail/v1/users/me/messages/send failed 503: "sandbox injected Gmail failure" | `f09a556e2e78` |
| 2026-11-27T23:40:48.136Z | delivery | note | failed | POST http://127.0.0.1:35969/gmail/v1/users/me/messages/send failed 503: "sandbox injected Gmail failure" | `c35481091f43` |
| 2026-11-27T23:40:48.282Z | retry |  |  |  | `77f1f4aef28a` |
| 2026-11-27T23:40:48.285Z | delivery | note | sent | Gmail sent · Notion page | `816154ee89f1` |
| 2026-11-27T23:40:48.285Z | delivery | letter | sent | send | `653f1c38e267` |
| 2026-11-27T23:40:48.286Z | delivery | orders | sent | send | `dc45389ec70f` |

Raw artifact: `audit.jsonl`.
