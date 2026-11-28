# Hash-chained audit proof

Generated: 2026-11-28T00:54:58.064Z

This is the local sandbox audit trail rendered for inspection. It records consent, preview writer provenance, doctor approval, retries and delivery metadata. It deliberately contains no transcript, SOAP text, letter body or patient message content. Each row's hash commits to the row and the previous row hash; the first row uses `genesis`. Chain valid: **yes** across 13 events.

| Time (UTC) | Event | Writer/delivery | Status/answer | Detail | Hash prefix |
| --- | --- | --- | --- | --- | --- |
| 2026-11-28T00:54:53.751Z | consent |  | false |  | `133f2760e2c8` |
| 2026-11-28T00:54:54.102Z | consent |  | true |  | `ec699848ad18` |
| 2026-11-28T00:54:57.705Z | close-preview | deterministic |  |  | `22cd86ef0ecb` |
| 2026-11-28T00:54:57.709Z | close-preview | claude |  |  | `48f8f4843570` |
| 2026-11-28T00:54:57.748Z | approve | claude |  |  | `5da69b9372f7` |
| 2026-11-28T00:54:57.754Z | delivery | followup | sent | Google Calendar | `958e8ef3578f` |
| 2026-11-28T00:54:57.756Z | delivery | letter | failed | provider error detail withheld | `f079eba23ab3` |
| 2026-11-28T00:54:57.757Z | delivery | orders | failed | provider error detail withheld | `103d359ef6ca` |
| 2026-11-28T00:54:57.757Z | delivery | note | failed | provider error detail withheld | `1af0251a7934` |
| 2026-11-28T00:54:57.905Z | retry |  |  |  | `93f431a9726e` |
| 2026-11-28T00:54:57.907Z | delivery | note | sent | Gmail sent · Notion page | `893f0e745cd3` |
| 2026-11-28T00:54:57.908Z | delivery | letter | sent | Gmail sent | `d8ea2babbcb3` |
| 2026-11-28T00:54:57.908Z | delivery | orders | sent | Gmail sent | `4cb7e985c761` |

Raw artifact: `audit.jsonl`.
