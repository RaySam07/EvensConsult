# Hash-chained audit proof

Generated: 2026-11-28T06:58:52.710Z

This is the local sandbox audit trail rendered for inspection. It records consent, preview writer provenance, doctor approval, retries and delivery metadata. It deliberately contains no transcript, SOAP text, letter body or patient message content. Each row's hash commits to the row and the previous row hash; the first row uses `genesis`. Chain valid: **yes** across 16 events.

| Time (UTC) | Event | Writer/delivery | Status/answer | Detail | Hash prefix |
| --- | --- | --- | --- | --- | --- |
| 2026-11-28T06:58:47.954Z | consent |  | false |  | `e4c47a26a777` |
| 2026-11-28T06:58:48.307Z | consent |  | true |  | `92bad4c5e637` |
| 2026-11-28T06:58:51.911Z | close-preview | deterministic |  |  | `2e9ac2163e77` |
| 2026-11-28T06:58:51.919Z | close-preview | claude |  |  | `8a307e3e80eb` |
| 2026-11-28T06:58:52.230Z | voice-edit |  |  | restore or add outputs | `f8df2f0e4049` |
| 2026-11-28T06:58:52.230Z | close-preview | deterministic |  |  | `b741ab8e4ecc` |
| 2026-11-28T06:58:52.234Z | close-preview | claude |  |  | `b31e4d9ba937` |
| 2026-11-28T06:58:52.391Z | approve | claude |  |  | `b80a3ed50df6` |
| 2026-11-28T06:58:52.397Z | delivery | followup | sent | Google Calendar | `8688448a9cec` |
| 2026-11-28T06:58:52.399Z | delivery | letter | failed | provider error detail withheld | `310ffa776b2c` |
| 2026-11-28T06:58:52.400Z | delivery | orders | failed | provider error detail withheld | `2be26db0045c` |
| 2026-11-28T06:58:52.400Z | delivery | note | failed | provider error detail withheld | `9235bd2d6c43` |
| 2026-11-28T06:58:52.547Z | retry |  |  |  | `a96fb5bd81ef` |
| 2026-11-28T06:58:52.549Z | delivery | note | sent | Gmail sent · Notion page | `9ccb35b3456c` |
| 2026-11-28T06:58:52.550Z | delivery | letter | sent | Gmail sent | `014ed2800b59` |
| 2026-11-28T06:58:52.550Z | delivery | orders | sent | Gmail sent | `32e3ee3b2034` |

Raw artifact: `audit.jsonl`.
