# Hash-chained audit proof

Generated: 2026-11-28T00:58:35.343Z

This is the local sandbox audit trail rendered for inspection. It records consent, preview writer provenance, doctor approval, retries and delivery metadata. It deliberately contains no transcript, SOAP text, letter body or patient message content. Each row's hash commits to the row and the previous row hash; the first row uses `genesis`. Chain valid: **yes** across 13 events.

| Time (UTC) | Event | Writer/delivery | Status/answer | Detail | Hash prefix |
| --- | --- | --- | --- | --- | --- |
| 2026-11-28T00:58:31.018Z | consent |  | false |  | `921cfa484963` |
| 2026-11-28T00:58:31.372Z | consent |  | true |  | `ca49a53edd7b` |
| 2026-11-28T00:58:34.975Z | close-preview | deterministic |  |  | `69ad768ce4d7` |
| 2026-11-28T00:58:34.980Z | close-preview | claude |  |  | `059fe9464d64` |
| 2026-11-28T00:58:35.026Z | approve | claude |  |  | `3c3b980352c2` |
| 2026-11-28T00:58:35.034Z | delivery | followup | sent | Google Calendar | `5621a76e1946` |
| 2026-11-28T00:58:35.036Z | delivery | letter | failed | provider error detail withheld | `0b08e09260bc` |
| 2026-11-28T00:58:35.036Z | delivery | orders | failed | provider error detail withheld | `6fdd598f73e9` |
| 2026-11-28T00:58:35.037Z | delivery | note | failed | provider error detail withheld | `964e6ce96103` |
| 2026-11-28T00:58:35.183Z | retry |  |  |  | `68853d2ebc46` |
| 2026-11-28T00:58:35.185Z | delivery | note | sent | Gmail sent · Notion page | `a98eccf25ed2` |
| 2026-11-28T00:58:35.186Z | delivery | letter | sent | Gmail sent | `120a92db74cf` |
| 2026-11-28T00:58:35.186Z | delivery | orders | sent | Gmail sent | `066af0007d78` |

Raw artifact: `audit.jsonl`.
