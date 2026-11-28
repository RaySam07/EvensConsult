# Hash-chained audit proof

Generated: 2026-11-28T01:23:08.373Z

This is the local sandbox audit trail rendered for inspection. It records consent, preview writer provenance, doctor approval, retries and delivery metadata. It deliberately contains no transcript, SOAP text, letter body or patient message content. Each row's hash commits to the row and the previous row hash; the first row uses `genesis`. Chain valid: **yes** across 13 events.

| Time (UTC) | Event | Writer/delivery | Status/answer | Detail | Hash prefix |
| --- | --- | --- | --- | --- | --- |
| 2026-11-28T01:23:04.031Z | consent |  | false |  | `54a4a3bd906e` |
| 2026-11-28T01:23:04.385Z | consent |  | true |  | `e7b31ddd1738` |
| 2026-11-28T01:23:07.988Z | close-preview | deterministic |  |  | `3ac86eb5a12d` |
| 2026-11-28T01:23:07.992Z | close-preview | claude |  |  | `1bf7a00e8397` |
| 2026-11-28T01:23:08.057Z | approve | claude |  |  | `3c8b47ba3035` |
| 2026-11-28T01:23:08.063Z | delivery | followup | sent | Google Calendar | `7f4c93ab4fd0` |
| 2026-11-28T01:23:08.075Z | delivery | letter | failed | provider error detail withheld | `7263389d3201` |
| 2026-11-28T01:23:08.076Z | delivery | orders | failed | provider error detail withheld | `8b41bb53e472` |
| 2026-11-28T01:23:08.076Z | delivery | note | failed | provider error detail withheld | `15dddc516ae1` |
| 2026-11-28T01:23:08.213Z | retry |  |  |  | `090cf453af34` |
| 2026-11-28T01:23:08.215Z | delivery | note | sent | Gmail sent · Notion page | `d9219da1a224` |
| 2026-11-28T01:23:08.216Z | delivery | letter | sent | Gmail sent | `d08fbbc4691d` |
| 2026-11-28T01:23:08.216Z | delivery | orders | sent | Gmail sent | `f454bf967aaf` |

Raw artifact: `audit.jsonl`.
