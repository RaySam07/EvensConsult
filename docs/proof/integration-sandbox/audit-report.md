# Hash-chained audit proof

Generated: 2026-11-28T00:08:33.166Z

This is the local sandbox audit trail rendered for inspection. It records consent, preview writer provenance, doctor approval, retries and delivery metadata. It deliberately contains no transcript, SOAP text, letter body or patient message content. Each row's hash commits to the row and the previous row hash; the first row uses `genesis`. Chain valid: **yes** across 13 events.

| Time (UTC) | Event | Writer/delivery | Status/answer | Detail | Hash prefix |
| --- | --- | --- | --- | --- | --- |
| 2026-11-28T00:08:28.834Z | consent |  | false |  | `bb2577e19a46` |
| 2026-11-28T00:08:29.188Z | consent |  | true |  | `311800fbac4c` |
| 2026-11-28T00:08:32.791Z | close-preview | deterministic |  |  | `0935c31f46ae` |
| 2026-11-28T00:08:32.795Z | close-preview | claude |  |  | `9f52c8266ecf` |
| 2026-11-28T00:08:32.849Z | approve | claude |  |  | `b1c54cbc9435` |
| 2026-11-28T00:08:32.856Z | delivery | followup | sent | Google Calendar | `3d56dadb7d89` |
| 2026-11-28T00:08:32.858Z | delivery | letter | failed | POST http://127.0.0.1:44163/gmail/v1/users/me/messages/send failed 503: "sandbox injected Gmail failure" | `86bf367cdcfc` |
| 2026-11-28T00:08:32.858Z | delivery | orders | failed | POST http://127.0.0.1:44163/gmail/v1/users/me/messages/send failed 503: "sandbox injected Gmail failure" | `8599dc7aaa0b` |
| 2026-11-28T00:08:32.859Z | delivery | note | failed | POST http://127.0.0.1:44163/gmail/v1/users/me/messages/send failed 503: "sandbox injected Gmail failure" | `73be7f95b8e6` |
| 2026-11-28T00:08:33.005Z | retry |  |  |  | `2857667418ab` |
| 2026-11-28T00:08:33.007Z | delivery | note | sent | Gmail sent · Notion page | `b40a47ea4fc8` |
| 2026-11-28T00:08:33.008Z | delivery | letter | sent | send | `46b3367cc716` |
| 2026-11-28T00:08:33.008Z | delivery | orders | sent | send | `eefc1a05fcfa` |

Raw artifact: `audit.jsonl`.
