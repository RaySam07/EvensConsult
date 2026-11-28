# Hash-chained audit proof

Generated: 2026-11-28T01:19:28.444Z

This is the local sandbox audit trail rendered for inspection. It records consent, preview writer provenance, doctor approval, retries and delivery metadata. It deliberately contains no transcript, SOAP text, letter body or patient message content. Each row's hash commits to the row and the previous row hash; the first row uses `genesis`. Chain valid: **yes** across 13 events.

| Time (UTC) | Event | Writer/delivery | Status/answer | Detail | Hash prefix |
| --- | --- | --- | --- | --- | --- |
| 2026-11-28T01:19:24.122Z | consent |  | false |  | `d8a5bab04475` |
| 2026-11-28T01:19:24.476Z | consent |  | true |  | `614b92591b7d` |
| 2026-11-28T01:19:28.079Z | close-preview | deterministic |  |  | `8995aeae65f9` |
| 2026-11-28T01:19:28.083Z | close-preview | claude |  |  | `ca9d5406f840` |
| 2026-11-28T01:19:28.127Z | approve | claude |  |  | `8acadb5dba43` |
| 2026-11-28T01:19:28.134Z | delivery | followup | sent | Google Calendar | `c22714c7bc89` |
| 2026-11-28T01:19:28.136Z | delivery | letter | failed | provider error detail withheld | `f5f8bee970ef` |
| 2026-11-28T01:19:28.136Z | delivery | orders | failed | provider error detail withheld | `1da888d272af` |
| 2026-11-28T01:19:28.137Z | delivery | note | failed | provider error detail withheld | `3ee0bf420314` |
| 2026-11-28T01:19:28.284Z | retry |  |  |  | `0274a4a09a22` |
| 2026-11-28T01:19:28.286Z | delivery | note | sent | Gmail sent · Notion page | `736843bc5576` |
| 2026-11-28T01:19:28.286Z | delivery | letter | sent | Gmail sent | `d775081b638c` |
| 2026-11-28T01:19:28.287Z | delivery | orders | sent | Gmail sent | `e82ad6066bca` |

Raw artifact: `audit.jsonl`.
