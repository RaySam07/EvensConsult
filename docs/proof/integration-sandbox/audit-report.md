# Hash-chained audit proof

Generated: 2026-11-28T03:50:40.650Z

This is the local sandbox audit trail rendered for inspection. It records consent, preview writer provenance, doctor approval, retries and delivery metadata. It deliberately contains no transcript, SOAP text, letter body or patient message content. Each row's hash commits to the row and the previous row hash; the first row uses `genesis`. Chain valid: **yes** across 13 events.

| Time (UTC) | Event | Writer/delivery | Status/answer | Detail | Hash prefix |
| --- | --- | --- | --- | --- | --- |
| 2026-11-28T03:50:36.323Z | consent |  | false |  | `01bb745f1c17` |
| 2026-11-28T03:50:36.676Z | consent |  | true |  | `81576200aede` |
| 2026-11-28T03:50:40.279Z | close-preview | deterministic |  |  | `4bf353fa77da` |
| 2026-11-28T03:50:40.283Z | close-preview | claude |  |  | `48bd32b6ae36` |
| 2026-11-28T03:50:40.335Z | approve | claude |  |  | `cefff743697c` |
| 2026-11-28T03:50:40.342Z | delivery | followup | sent | Google Calendar | `31f0f55f0a14` |
| 2026-11-28T03:50:40.343Z | delivery | letter | failed | provider error detail withheld | `95d216c18525` |
| 2026-11-28T03:50:40.344Z | delivery | orders | failed | provider error detail withheld | `16125d9d6c6d` |
| 2026-11-28T03:50:40.344Z | delivery | note | failed | provider error detail withheld | `551d87093be3` |
| 2026-11-28T03:50:40.491Z | retry |  |  |  | `abdf03ad46ab` |
| 2026-11-28T03:50:40.493Z | delivery | note | sent | Gmail sent · Notion page | `6ea157947343` |
| 2026-11-28T03:50:40.493Z | delivery | letter | sent | Gmail sent | `e6798fd347b6` |
| 2026-11-28T03:50:40.494Z | delivery | orders | sent | Gmail sent | `38963567438b` |

Raw artifact: `audit.jsonl`.
