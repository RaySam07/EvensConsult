# Hash-chained audit proof

Generated: 2026-11-29T19:12:40.952Z

This is the local sandbox audit trail rendered for inspection. It records consent, preview writer provenance, doctor approval, retries and delivery metadata. It deliberately contains no transcript, SOAP text, letter body or patient message content. Each row's hash commits to the row and the previous row hash; the first row uses `genesis`. Chain valid: **yes** across 16 events.

| Time (UTC) | Event | Writer/delivery | Status/answer | Detail | Hash prefix |
| --- | --- | --- | --- | --- | --- |
| 2026-11-29T19:12:35.815Z | consent |  | false |  | `ab78f59a62cf` |
| 2026-11-29T19:12:36.192Z | consent |  | true |  | `9b9a031860ae` |
| 2026-11-29T19:12:39.814Z | close-preview | deterministic |  |  | `d0834028cf8f` |
| 2026-11-29T19:12:39.840Z | close-preview | claude |  |  | `11ff1d18193c` |
| 2026-11-29T19:12:40.218Z | voice-edit |  |  | restore or add outputs | `fb3818347092` |
| 2026-11-29T19:12:40.234Z | close-preview | deterministic |  |  | `89a84c728511` |
| 2026-11-29T19:12:40.264Z | close-preview | claude |  |  | `d4976969f561` |
| 2026-11-29T19:12:40.435Z | approve | claude |  |  | `3f78c7d7888f` |
| 2026-11-29T19:12:40.480Z | delivery | followup | sent | Google Calendar | `c858bdf73b92` |
| 2026-11-29T19:12:40.498Z | delivery | letter | failed | provider error detail withheld | `88d8d1545505` |
| 2026-11-29T19:12:40.515Z | delivery | orders | failed | provider error detail withheld | `d785d2600285` |
| 2026-11-29T19:12:40.531Z | delivery | note | failed | provider error detail withheld | `39dbc3b9cb15` |
| 2026-11-29T19:12:40.651Z | retry |  |  |  | `337418a0abaa` |
| 2026-11-29T19:12:40.681Z | delivery | note | sent | Gmail sent · Notion page | `e7a40abeb9a7` |
| 2026-11-29T19:12:40.701Z | delivery | letter | sent | Gmail sent | `20828aee5861` |
| 2026-11-29T19:12:40.721Z | delivery | orders | sent | Gmail sent | `0d8f1f903c6e` |

Raw artifact: `audit.jsonl`.
