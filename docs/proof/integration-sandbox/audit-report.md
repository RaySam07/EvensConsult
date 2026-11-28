# Hash-chained audit proof

Generated: 2026-11-28T08:07:09.008Z

This is the local sandbox audit trail rendered for inspection. It records consent, preview writer provenance, doctor approval, retries and delivery metadata. It deliberately contains no transcript, SOAP text, letter body or patient message content. Each row's hash commits to the row and the previous row hash; the first row uses `genesis`. Chain valid: **yes** across 16 events.

| Time (UTC) | Event | Writer/delivery | Status/answer | Detail | Hash prefix |
| --- | --- | --- | --- | --- | --- |
| 2026-11-28T08:07:03.956Z | consent |  | false |  | `8f26f558209a` |
| 2026-11-28T08:07:04.329Z | consent |  | true |  | `921680c3ed20` |
| 2026-11-28T08:07:07.946Z | close-preview | deterministic |  |  | `ed58f6cf6b12` |
| 2026-11-28T08:07:07.968Z | close-preview | claude |  |  | `74b0ad6a861a` |
| 2026-11-28T08:07:08.259Z | voice-edit |  |  | restore or add outputs | `d33cbd58e3d8` |
| 2026-11-28T08:07:08.274Z | close-preview | deterministic |  |  | `de569fdca006` |
| 2026-11-28T08:07:08.292Z | close-preview | claude |  |  | `b3ce914a9681` |
| 2026-11-28T08:07:08.478Z | approve | claude |  |  | `701fb99d430f` |
| 2026-11-28T08:07:08.522Z | delivery | followup | sent | Google Calendar | `786bc36b8241` |
| 2026-11-28T08:07:08.538Z | delivery | letter | failed | provider error detail withheld | `3d2b4a8c85fa` |
| 2026-11-28T08:07:08.554Z | delivery | orders | failed | provider error detail withheld | `5fdff2ca9517` |
| 2026-11-28T08:07:08.568Z | delivery | note | failed | provider error detail withheld | `8559bad563a7` |
| 2026-11-28T08:07:08.692Z | retry |  |  |  | `fdceb55896be` |
| 2026-11-28T08:07:08.723Z | delivery | note | sent | Gmail sent · Notion page | `a08957d52a55` |
| 2026-11-28T08:07:08.738Z | delivery | letter | sent | Gmail sent | `b707c73d5241` |
| 2026-11-28T08:07:08.753Z | delivery | orders | sent | Gmail sent | `0f61c13854b9` |

Raw artifact: `audit.jsonl`.
