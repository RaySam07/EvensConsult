# Hash-chained audit proof

Generated: 2026-11-28T01:24:45.787Z

This is the local sandbox audit trail rendered for inspection. It records consent, preview writer provenance, doctor approval, retries and delivery metadata. It deliberately contains no transcript, SOAP text, letter body or patient message content. Each row's hash commits to the row and the previous row hash; the first row uses `genesis`. Chain valid: **yes** across 13 events.

| Time (UTC) | Event | Writer/delivery | Status/answer | Detail | Hash prefix |
| --- | --- | --- | --- | --- | --- |
| 2026-11-28T01:24:41.418Z | consent |  | false |  | `caf17a0cb67d` |
| 2026-11-28T01:24:41.773Z | consent |  | true |  | `4312f07c1c26` |
| 2026-11-28T01:24:45.381Z | close-preview | deterministic |  |  | `2ab2dfd14444` |
| 2026-11-28T01:24:45.385Z | close-preview | claude |  |  | `e45f5af378c2` |
| 2026-11-28T01:24:45.470Z | approve | claude |  |  | `6425879ce81c` |
| 2026-11-28T01:24:45.476Z | delivery | followup | sent | Google Calendar | `c281c872c444` |
| 2026-11-28T01:24:45.478Z | delivery | letter | failed | provider error detail withheld | `15b711c124d2` |
| 2026-11-28T01:24:45.479Z | delivery | orders | failed | provider error detail withheld | `555837f3d137` |
| 2026-11-28T01:24:45.479Z | delivery | note | failed | provider error detail withheld | `b4c915e0fca9` |
| 2026-11-28T01:24:45.627Z | retry |  |  |  | `0519b69baf52` |
| 2026-11-28T01:24:45.629Z | delivery | note | sent | Gmail sent · Notion page | `59bb3f9b672d` |
| 2026-11-28T01:24:45.629Z | delivery | letter | sent | Gmail sent | `77d600549fe7` |
| 2026-11-28T01:24:45.630Z | delivery | orders | sent | Gmail sent | `9969a2ac6a12` |

Raw artifact: `audit.jsonl`.
