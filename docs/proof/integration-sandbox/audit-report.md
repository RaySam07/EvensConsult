# Hash-chained audit proof

Generated: 2026-11-28T00:56:01.023Z

This is the local sandbox audit trail rendered for inspection. It records consent, preview writer provenance, doctor approval, retries and delivery metadata. It deliberately contains no transcript, SOAP text, letter body or patient message content. Each row's hash commits to the row and the previous row hash; the first row uses `genesis`. Chain valid: **yes** across 13 events.

| Time (UTC) | Event | Writer/delivery | Status/answer | Detail | Hash prefix |
| --- | --- | --- | --- | --- | --- |
| 2026-11-28T00:55:56.703Z | consent |  | false |  | `86f92ae2e965` |
| 2026-11-28T00:55:57.054Z | consent |  | true |  | `774f0bfe398e` |
| 2026-11-28T00:56:00.658Z | close-preview | deterministic |  |  | `fcf99753105b` |
| 2026-11-28T00:56:00.662Z | close-preview | claude |  |  | `201993a7e724` |
| 2026-11-28T00:56:00.707Z | approve | claude |  |  | `ef65dc1819d3` |
| 2026-11-28T00:56:00.714Z | delivery | followup | sent | Google Calendar | `2098fb58c3e4` |
| 2026-11-28T00:56:00.716Z | delivery | letter | failed | provider error detail withheld | `3250a044105a` |
| 2026-11-28T00:56:00.717Z | delivery | orders | failed | provider error detail withheld | `a526cb47c9d9` |
| 2026-11-28T00:56:00.717Z | delivery | note | failed | provider error detail withheld | `7d11feb98ed9` |
| 2026-11-28T00:56:00.864Z | retry |  |  |  | `26d4c6b7c1c4` |
| 2026-11-28T00:56:00.866Z | delivery | note | sent | Gmail sent · Notion page | `44c314761750` |
| 2026-11-28T00:56:00.866Z | delivery | letter | sent | Gmail sent | `66f11fc49deb` |
| 2026-11-28T00:56:00.867Z | delivery | orders | sent | Gmail sent | `79a4799a1b95` |

Raw artifact: `audit.jsonl`.
