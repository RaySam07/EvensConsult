# Hash-chained audit proof

Generated: 2026-11-28T01:20:12.767Z

This is the local sandbox audit trail rendered for inspection. It records consent, preview writer provenance, doctor approval, retries and delivery metadata. It deliberately contains no transcript, SOAP text, letter body or patient message content. Each row's hash commits to the row and the previous row hash; the first row uses `genesis`. Chain valid: **yes** across 13 events.

| Time (UTC) | Event | Writer/delivery | Status/answer | Detail | Hash prefix |
| --- | --- | --- | --- | --- | --- |
| 2026-11-28T01:20:08.449Z | consent |  | false |  | `7e79a46a5d9b` |
| 2026-11-28T01:20:08.801Z | consent |  | true |  | `0e4b9ae2ca2a` |
| 2026-11-28T01:20:12.404Z | close-preview | deterministic |  |  | `c41661bd9c4c` |
| 2026-11-28T01:20:12.408Z | close-preview | claude |  |  | `41ebf64e549f` |
| 2026-11-28T01:20:12.449Z | approve | claude |  |  | `c66bab885d91` |
| 2026-11-28T01:20:12.457Z | delivery | followup | sent | Google Calendar | `169f2e448c8d` |
| 2026-11-28T01:20:12.458Z | delivery | letter | failed | provider error detail withheld | `d876742349ae` |
| 2026-11-28T01:20:12.459Z | delivery | orders | failed | provider error detail withheld | `9786fa45388b` |
| 2026-11-28T01:20:12.459Z | delivery | note | failed | provider error detail withheld | `7f0bc09db68d` |
| 2026-11-28T01:20:12.607Z | retry |  |  |  | `77a5dd680937` |
| 2026-11-28T01:20:12.608Z | delivery | note | sent | Gmail sent · Notion page | `c0d2c60abfb7` |
| 2026-11-28T01:20:12.609Z | delivery | letter | sent | Gmail sent | `77fc23d25c7a` |
| 2026-11-28T01:20:12.609Z | delivery | orders | sent | Gmail sent | `371079dd5146` |

Raw artifact: `audit.jsonl`.
