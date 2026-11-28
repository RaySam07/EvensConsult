# Hash-chained audit proof

Generated: 2026-11-28T01:26:27.272Z

This is the local sandbox audit trail rendered for inspection. It records consent, preview writer provenance, doctor approval, retries and delivery metadata. It deliberately contains no transcript, SOAP text, letter body or patient message content. Each row's hash commits to the row and the previous row hash; the first row uses `genesis`. Chain valid: **yes** across 13 events.

| Time (UTC) | Event | Writer/delivery | Status/answer | Detail | Hash prefix |
| --- | --- | --- | --- | --- | --- |
| 2026-11-28T01:26:22.949Z | consent |  | false |  | `24ea23c5781f` |
| 2026-11-28T01:26:23.302Z | consent |  | true |  | `0f0949f5211e` |
| 2026-11-28T01:26:26.905Z | close-preview | deterministic |  |  | `ecdf6b2f756f` |
| 2026-11-28T01:26:26.909Z | close-preview | claude |  |  | `6b6456abba48` |
| 2026-11-28T01:26:26.952Z | approve | claude |  |  | `2be67fa18021` |
| 2026-11-28T01:26:26.960Z | delivery | followup | sent | Google Calendar | `51cd7b5b60f2` |
| 2026-11-28T01:26:26.962Z | delivery | letter | failed | provider error detail withheld | `cbb79beb00a3` |
| 2026-11-28T01:26:26.963Z | delivery | orders | failed | provider error detail withheld | `6e701e81cbed` |
| 2026-11-28T01:26:26.963Z | delivery | note | failed | provider error detail withheld | `0358cba958a2` |
| 2026-11-28T01:26:27.111Z | retry |  |  |  | `3dbf44e0c8f3` |
| 2026-11-28T01:26:27.113Z | delivery | note | sent | Gmail sent · Notion page | `9504a9500a5a` |
| 2026-11-28T01:26:27.113Z | delivery | letter | sent | Gmail sent | `2d643292aad9` |
| 2026-11-28T01:26:27.114Z | delivery | orders | sent | Gmail sent | `5aa0e9f34eb7` |

Raw artifact: `audit.jsonl`.
