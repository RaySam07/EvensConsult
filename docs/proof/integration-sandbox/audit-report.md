# Hash-chained audit proof

Generated: 2026-11-28T01:03:10.686Z

This is the local sandbox audit trail rendered for inspection. It records consent, preview writer provenance, doctor approval, retries and delivery metadata. It deliberately contains no transcript, SOAP text, letter body or patient message content. Each row's hash commits to the row and the previous row hash; the first row uses `genesis`. Chain valid: **yes** across 13 events.

| Time (UTC) | Event | Writer/delivery | Status/answer | Detail | Hash prefix |
| --- | --- | --- | --- | --- | --- |
| 2026-11-28T01:03:06.363Z | consent |  | false |  | `a76650ca7a84` |
| 2026-11-28T01:03:06.716Z | consent |  | true |  | `a0ec717a6922` |
| 2026-11-28T01:03:10.321Z | close-preview | deterministic |  |  | `cfd181d5b1fd` |
| 2026-11-28T01:03:10.325Z | close-preview | claude |  |  | `83e0bf0fff34` |
| 2026-11-28T01:03:10.371Z | approve | claude |  |  | `301a5a2baff6` |
| 2026-11-28T01:03:10.378Z | delivery | followup | sent | Google Calendar | `1efc6372afd6` |
| 2026-11-28T01:03:10.380Z | delivery | letter | failed | provider error detail withheld | `3858e3bb864c` |
| 2026-11-28T01:03:10.380Z | delivery | orders | failed | provider error detail withheld | `9b5970e6480e` |
| 2026-11-28T01:03:10.381Z | delivery | note | failed | provider error detail withheld | `b348cf8b3584` |
| 2026-11-28T01:03:10.527Z | retry |  |  |  | `bbffcaa9ad78` |
| 2026-11-28T01:03:10.529Z | delivery | note | sent | Gmail sent · Notion page | `9957c00779e2` |
| 2026-11-28T01:03:10.529Z | delivery | letter | sent | Gmail sent | `a04290c20e5e` |
| 2026-11-28T01:03:10.530Z | delivery | orders | sent | Gmail sent | `8c5854bb2cc1` |

Raw artifact: `audit.jsonl`.
