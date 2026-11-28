# Hash-chained audit proof

Generated: 2026-11-28T01:27:15.858Z

This is the local sandbox audit trail rendered for inspection. It records consent, preview writer provenance, doctor approval, retries and delivery metadata. It deliberately contains no transcript, SOAP text, letter body or patient message content. Each row's hash commits to the row and the previous row hash; the first row uses `genesis`. Chain valid: **yes** across 13 events.

| Time (UTC) | Event | Writer/delivery | Status/answer | Detail | Hash prefix |
| --- | --- | --- | --- | --- | --- |
| 2026-11-28T01:27:11.534Z | consent |  | false |  | `bdbc54565ea3` |
| 2026-11-28T01:27:11.888Z | consent |  | true |  | `f92a928c6237` |
| 2026-11-28T01:27:15.491Z | close-preview | deterministic |  |  | `effbcf007369` |
| 2026-11-28T01:27:15.495Z | close-preview | claude |  |  | `29a3c34d998c` |
| 2026-11-28T01:27:15.540Z | approve | claude |  |  | `e8e2d323dddb` |
| 2026-11-28T01:27:15.547Z | delivery | followup | sent | Google Calendar | `bd0ad194b31a` |
| 2026-11-28T01:27:15.549Z | delivery | letter | failed | provider error detail withheld | `3c25a854f737` |
| 2026-11-28T01:27:15.549Z | delivery | orders | failed | provider error detail withheld | `1cce3867c768` |
| 2026-11-28T01:27:15.550Z | delivery | note | failed | provider error detail withheld | `d34b193cdbfa` |
| 2026-11-28T01:27:15.697Z | retry |  |  |  | `80b8fff8391e` |
| 2026-11-28T01:27:15.699Z | delivery | note | sent | Gmail sent · Notion page | `4f134d1b246a` |
| 2026-11-28T01:27:15.699Z | delivery | letter | sent | Gmail sent | `0e687ea785e6` |
| 2026-11-28T01:27:15.700Z | delivery | orders | sent | Gmail sent | `22f5bbccb34e` |

Raw artifact: `audit.jsonl`.
