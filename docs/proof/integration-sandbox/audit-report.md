# Hash-chained audit proof

Generated: 2026-11-28T01:12:50.902Z

This is the local sandbox audit trail rendered for inspection. It records consent, preview writer provenance, doctor approval, retries and delivery metadata. It deliberately contains no transcript, SOAP text, letter body or patient message content. Each row's hash commits to the row and the previous row hash; the first row uses `genesis`. Chain valid: **yes** across 13 events.

| Time (UTC) | Event | Writer/delivery | Status/answer | Detail | Hash prefix |
| --- | --- | --- | --- | --- | --- |
| 2026-11-28T01:12:46.569Z | consent |  | false |  | `151b30faeff1` |
| 2026-11-28T01:12:46.923Z | consent |  | true |  | `018dab1a1970` |
| 2026-11-28T01:12:50.527Z | close-preview | deterministic |  |  | `8cae722d345e` |
| 2026-11-28T01:12:50.531Z | close-preview | claude |  |  | `adc137132150` |
| 2026-11-28T01:12:50.584Z | approve | claude |  |  | `f3ff2b23d768` |
| 2026-11-28T01:12:50.591Z | delivery | followup | sent | Google Calendar | `088a851441ac` |
| 2026-11-28T01:12:50.593Z | delivery | letter | failed | provider error detail withheld | `d28f9c33e7e0` |
| 2026-11-28T01:12:50.593Z | delivery | orders | failed | provider error detail withheld | `1bbaf9911225` |
| 2026-11-28T01:12:50.594Z | delivery | note | failed | provider error detail withheld | `a2bf2e0a2d7c` |
| 2026-11-28T01:12:50.740Z | retry |  |  |  | `72a75b68b8c5` |
| 2026-11-28T01:12:50.742Z | delivery | note | sent | Gmail sent · Notion page | `90941e579c6e` |
| 2026-11-28T01:12:50.743Z | delivery | letter | sent | Gmail sent | `22d15120cfc8` |
| 2026-11-28T01:12:50.743Z | delivery | orders | sent | Gmail sent | `25be26f81401` |

Raw artifact: `audit.jsonl`.
