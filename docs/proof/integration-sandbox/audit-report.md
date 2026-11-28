# Hash-chained audit proof

Generated: 2026-11-28T00:53:05.175Z

This is the local sandbox audit trail rendered for inspection. It records consent, preview writer provenance, doctor approval, retries and delivery metadata. It deliberately contains no transcript, SOAP text, letter body or patient message content. Each row's hash commits to the row and the previous row hash; the first row uses `genesis`. Chain valid: **yes** across 13 events.

| Time (UTC) | Event | Writer/delivery | Status/answer | Detail | Hash prefix |
| --- | --- | --- | --- | --- | --- |
| 2026-11-28T00:53:00.845Z | consent |  | false |  | `6ce0ae28af9c` |
| 2026-11-28T00:53:01.198Z | consent |  | true |  | `e16c5c1e6857` |
| 2026-11-28T00:53:04.801Z | close-preview | deterministic |  |  | `29dfed856c7e` |
| 2026-11-28T00:53:04.805Z | close-preview | claude |  |  | `7cb3b6bac142` |
| 2026-11-28T00:53:04.848Z | approve | claude |  |  | `659f4b4c85c3` |
| 2026-11-28T00:53:04.855Z | delivery | followup | sent | Google Calendar | `ea6b4a14e29e` |
| 2026-11-28T00:53:04.857Z | delivery | letter | failed | provider error detail withheld | `3814ee72332c` |
| 2026-11-28T00:53:04.857Z | delivery | orders | failed | provider error detail withheld | `e979f4cfc830` |
| 2026-11-28T00:53:04.857Z | delivery | note | failed | provider error detail withheld | `4752865eb9ce` |
| 2026-11-28T00:53:05.004Z | retry |  |  |  | `c62cecbff66a` |
| 2026-11-28T00:53:05.006Z | delivery | note | sent | Gmail sent · Notion page | `7a143709fa4a` |
| 2026-11-28T00:53:05.006Z | delivery | letter | sent | Gmail sent | `d8d98110b893` |
| 2026-11-28T00:53:05.006Z | delivery | orders | sent | Gmail sent | `b75b25075b30` |

Raw artifact: `audit.jsonl`.
