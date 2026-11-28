# Hash-chained audit proof

Generated: 2026-11-28T01:25:46.325Z

This is the local sandbox audit trail rendered for inspection. It records consent, preview writer provenance, doctor approval, retries and delivery metadata. It deliberately contains no transcript, SOAP text, letter body or patient message content. Each row's hash commits to the row and the previous row hash; the first row uses `genesis`. Chain valid: **yes** across 13 events.

| Time (UTC) | Event | Writer/delivery | Status/answer | Detail | Hash prefix |
| --- | --- | --- | --- | --- | --- |
| 2026-11-28T01:25:42.001Z | consent |  | false |  | `77ce19bbd7bd` |
| 2026-11-28T01:25:42.354Z | consent |  | true |  | `e05a856c2449` |
| 2026-11-28T01:25:45.958Z | close-preview | deterministic |  |  | `509287b8cf4a` |
| 2026-11-28T01:25:45.962Z | close-preview | claude |  |  | `5bd9aa02ac22` |
| 2026-11-28T01:25:46.008Z | approve | claude |  |  | `7488756ac89f` |
| 2026-11-28T01:25:46.015Z | delivery | followup | sent | Google Calendar | `02f6f73244b4` |
| 2026-11-28T01:25:46.017Z | delivery | letter | failed | provider error detail withheld | `399f8df971a7` |
| 2026-11-28T01:25:46.017Z | delivery | orders | failed | provider error detail withheld | `d75bbf667cb6` |
| 2026-11-28T01:25:46.018Z | delivery | note | failed | provider error detail withheld | `1613d049d4f4` |
| 2026-11-28T01:25:46.164Z | retry |  |  |  | `b3345d1f415e` |
| 2026-11-28T01:25:46.166Z | delivery | note | sent | Gmail sent · Notion page | `e1744e000f25` |
| 2026-11-28T01:25:46.167Z | delivery | letter | sent | Gmail sent | `f458ffb59a10` |
| 2026-11-28T01:25:46.167Z | delivery | orders | sent | Gmail sent | `4ee0c936151d` |

Raw artifact: `audit.jsonl`.
