# Hash-chained audit proof

Generated: 2026-11-28T01:21:29.095Z

This is the local sandbox audit trail rendered for inspection. It records consent, preview writer provenance, doctor approval, retries and delivery metadata. It deliberately contains no transcript, SOAP text, letter body or patient message content. Each row's hash commits to the row and the previous row hash; the first row uses `genesis`. Chain valid: **yes** across 13 events.

| Time (UTC) | Event | Writer/delivery | Status/answer | Detail | Hash prefix |
| --- | --- | --- | --- | --- | --- |
| 2026-11-28T01:21:24.771Z | consent |  | false |  | `101ea4a7282e` |
| 2026-11-28T01:21:25.124Z | consent |  | true |  | `f7b61d334090` |
| 2026-11-28T01:21:28.727Z | close-preview | deterministic |  |  | `cbfecb9176b6` |
| 2026-11-28T01:21:28.730Z | close-preview | claude |  |  | `71e8b55d7c1f` |
| 2026-11-28T01:21:28.778Z | approve | claude |  |  | `734455ab53b9` |
| 2026-11-28T01:21:28.785Z | delivery | followup | sent | Google Calendar | `66444936a13e` |
| 2026-11-28T01:21:28.787Z | delivery | letter | failed | provider error detail withheld | `1e53704c2408` |
| 2026-11-28T01:21:28.787Z | delivery | orders | failed | provider error detail withheld | `9d00a35c4704` |
| 2026-11-28T01:21:28.787Z | delivery | note | failed | provider error detail withheld | `c90786a11a52` |
| 2026-11-28T01:21:28.935Z | retry |  |  |  | `09827a6c8d5f` |
| 2026-11-28T01:21:28.937Z | delivery | note | sent | Gmail sent · Notion page | `8634530b3ead` |
| 2026-11-28T01:21:28.938Z | delivery | letter | sent | Gmail sent | `293bbb341a6e` |
| 2026-11-28T01:21:28.938Z | delivery | orders | sent | Gmail sent | `8fbaf9ce6278` |

Raw artifact: `audit.jsonl`.
