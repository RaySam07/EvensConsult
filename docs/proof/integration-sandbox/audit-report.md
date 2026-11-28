# Hash-chained audit proof

Generated: 2026-11-28T05:55:03.196Z

This is the local sandbox audit trail rendered for inspection. It records consent, preview writer provenance, doctor approval, retries and delivery metadata. It deliberately contains no transcript, SOAP text, letter body or patient message content. Each row's hash commits to the row and the previous row hash; the first row uses `genesis`. Chain valid: **yes** across 13 events.

| Time (UTC) | Event | Writer/delivery | Status/answer | Detail | Hash prefix |
| --- | --- | --- | --- | --- | --- |
| 2026-11-28T05:54:58.873Z | consent |  | false |  | `830ab5f7ceb0` |
| 2026-11-28T05:54:59.226Z | consent |  | true |  | `e25f4cfbdf88` |
| 2026-11-28T05:55:02.830Z | close-preview | deterministic |  |  | `2254785d47f5` |
| 2026-11-28T05:55:02.840Z | close-preview | claude |  |  | `8a5c65df61f2` |
| 2026-11-28T05:55:02.880Z | approve | claude |  |  | `8c916a49ab67` |
| 2026-11-28T05:55:02.886Z | delivery | followup | sent | Google Calendar | `8fdd11db6e65` |
| 2026-11-28T05:55:02.888Z | delivery | letter | failed | provider error detail withheld | `812b81f6a346` |
| 2026-11-28T05:55:02.889Z | delivery | orders | failed | provider error detail withheld | `8f9248f3af78` |
| 2026-11-28T05:55:02.889Z | delivery | note | failed | provider error detail withheld | `5b65c299c627` |
| 2026-11-28T05:55:03.036Z | retry |  |  |  | `80476152a572` |
| 2026-11-28T05:55:03.037Z | delivery | note | sent | Gmail sent · Notion page | `bedeb2d8bd39` |
| 2026-11-28T05:55:03.038Z | delivery | letter | sent | Gmail sent | `f277c4d50a2b` |
| 2026-11-28T05:55:03.038Z | delivery | orders | sent | Gmail sent | `6cf6033d7975` |

Raw artifact: `audit.jsonl`.
