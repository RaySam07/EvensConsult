# Hash-chained audit proof

Generated: 2026-11-28T01:20:52.109Z

This is the local sandbox audit trail rendered for inspection. It records consent, preview writer provenance, doctor approval, retries and delivery metadata. It deliberately contains no transcript, SOAP text, letter body or patient message content. Each row's hash commits to the row and the previous row hash; the first row uses `genesis`. Chain valid: **yes** across 13 events.

| Time (UTC) | Event | Writer/delivery | Status/answer | Detail | Hash prefix |
| --- | --- | --- | --- | --- | --- |
| 2026-11-28T01:20:47.790Z | consent |  | false |  | `be3e8232f4cf` |
| 2026-11-28T01:20:48.142Z | consent |  | true |  | `445d1df1c14e` |
| 2026-11-28T01:20:51.745Z | close-preview | deterministic |  |  | `55d0aceda971` |
| 2026-11-28T01:20:51.749Z | close-preview | claude |  |  | `2e588a275437` |
| 2026-11-28T01:20:51.791Z | approve | claude |  |  | `d34c39ddba3d` |
| 2026-11-28T01:20:51.798Z | delivery | followup | sent | Google Calendar | `52f0d5f1292f` |
| 2026-11-28T01:20:51.799Z | delivery | letter | failed | provider error detail withheld | `475d1fb564fa` |
| 2026-11-28T01:20:51.800Z | delivery | orders | failed | provider error detail withheld | `2216adcf310f` |
| 2026-11-28T01:20:51.800Z | delivery | note | failed | provider error detail withheld | `68ef172ef6e4` |
| 2026-11-28T01:20:51.948Z | retry |  |  |  | `f923fa7107d9` |
| 2026-11-28T01:20:51.949Z | delivery | note | sent | Gmail sent · Notion page | `b2bf6a62e840` |
| 2026-11-28T01:20:51.950Z | delivery | letter | sent | Gmail sent | `944a902e01ab` |
| 2026-11-28T01:20:51.950Z | delivery | orders | sent | Gmail sent | `ef680ec1f52d` |

Raw artifact: `audit.jsonl`.
