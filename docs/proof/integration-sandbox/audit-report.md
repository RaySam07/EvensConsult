# Hash-chained audit proof

Generated: 2026-11-28T01:22:00.775Z

This is the local sandbox audit trail rendered for inspection. It records consent, preview writer provenance, doctor approval, retries and delivery metadata. It deliberately contains no transcript, SOAP text, letter body or patient message content. Each row's hash commits to the row and the previous row hash; the first row uses `genesis`. Chain valid: **yes** across 13 events.

| Time (UTC) | Event | Writer/delivery | Status/answer | Detail | Hash prefix |
| --- | --- | --- | --- | --- | --- |
| 2026-11-28T01:21:56.452Z | consent |  | false |  | `242ae4d24b0b` |
| 2026-11-28T01:21:56.806Z | consent |  | true |  | `8eecceaa46b8` |
| 2026-11-28T01:22:00.409Z | close-preview | deterministic |  |  | `964732477a24` |
| 2026-11-28T01:22:00.413Z | close-preview | claude |  |  | `270f385c5562` |
| 2026-11-28T01:22:00.457Z | approve | claude |  |  | `81bd1d1148ed` |
| 2026-11-28T01:22:00.463Z | delivery | followup | sent | Google Calendar | `8e401d93669c` |
| 2026-11-28T01:22:00.465Z | delivery | letter | failed | provider error detail withheld | `81b3da507600` |
| 2026-11-28T01:22:00.466Z | delivery | orders | failed | provider error detail withheld | `94ed008425c1` |
| 2026-11-28T01:22:00.466Z | delivery | note | failed | provider error detail withheld | `76585246552f` |
| 2026-11-28T01:22:00.613Z | retry |  |  |  | `968a81807eb0` |
| 2026-11-28T01:22:00.615Z | delivery | note | sent | Gmail sent · Notion page | `0397a05b223e` |
| 2026-11-28T01:22:00.616Z | delivery | letter | sent | Gmail sent | `561bee18b2c5` |
| 2026-11-28T01:22:00.616Z | delivery | orders | sent | Gmail sent | `496a7033e990` |

Raw artifact: `audit.jsonl`.
