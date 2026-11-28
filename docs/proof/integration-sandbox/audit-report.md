# Hash-chained audit proof

Generated: 2026-11-28T01:24:07.055Z

This is the local sandbox audit trail rendered for inspection. It records consent, preview writer provenance, doctor approval, retries and delivery metadata. It deliberately contains no transcript, SOAP text, letter body or patient message content. Each row's hash commits to the row and the previous row hash; the first row uses `genesis`. Chain valid: **yes** across 13 events.

| Time (UTC) | Event | Writer/delivery | Status/answer | Detail | Hash prefix |
| --- | --- | --- | --- | --- | --- |
| 2026-11-28T01:24:02.727Z | consent |  | false |  | `29a252ca7c66` |
| 2026-11-28T01:24:03.079Z | consent |  | true |  | `973f572be5c2` |
| 2026-11-28T01:24:06.682Z | close-preview | deterministic |  |  | `01d1c11bfd0c` |
| 2026-11-28T01:24:06.686Z | close-preview | claude |  |  | `02e97a8dfe76` |
| 2026-11-28T01:24:06.733Z | approve | claude |  |  | `bcd5f5aec31b` |
| 2026-11-28T01:24:06.740Z | delivery | followup | sent | Google Calendar | `cc2930644f1f` |
| 2026-11-28T01:24:06.742Z | delivery | letter | failed | provider error detail withheld | `882f32e1007b` |
| 2026-11-28T01:24:06.742Z | delivery | orders | failed | provider error detail withheld | `ce4c07d24ce3` |
| 2026-11-28T01:24:06.743Z | delivery | note | failed | provider error detail withheld | `2a1332822f58` |
| 2026-11-28T01:24:06.892Z | retry |  |  |  | `856e6ca954f7` |
| 2026-11-28T01:24:06.894Z | delivery | note | sent | Gmail sent · Notion page | `68a705d6fcc5` |
| 2026-11-28T01:24:06.894Z | delivery | letter | sent | Gmail sent | `c9959b9b7ad4` |
| 2026-11-28T01:24:06.895Z | delivery | orders | sent | Gmail sent | `9e327f581f8d` |

Raw artifact: `audit.jsonl`.
