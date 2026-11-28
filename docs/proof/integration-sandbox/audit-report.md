# Hash-chained audit proof

Generated: 2026-11-28T08:41:26.125Z

This is the local sandbox audit trail rendered for inspection. It records consent, preview writer provenance, doctor approval, retries and delivery metadata. It deliberately contains no transcript, SOAP text, letter body or patient message content. Each row's hash commits to the row and the previous row hash; the first row uses `genesis`. Chain valid: **yes** across 16 events.

| Time (UTC) | Event | Writer/delivery | Status/answer | Detail | Hash prefix |
| --- | --- | --- | --- | --- | --- |
| 2026-11-28T08:41:20.988Z | consent |  | false |  | `1f112dab29d8` |
| 2026-11-28T08:41:21.360Z | consent |  | true |  | `5d82fb5316bb` |
| 2026-11-28T08:41:24.988Z | close-preview | deterministic |  |  | `76e85edee9ba` |
| 2026-11-28T08:41:25.013Z | close-preview | claude |  |  | `7bc7a0a0a330` |
| 2026-11-28T08:41:25.412Z | voice-edit |  |  | restore or add outputs | `79b4ffc56db9` |
| 2026-11-28T08:41:25.429Z | close-preview | deterministic |  |  | `f8aefa3658b9` |
| 2026-11-28T08:41:25.458Z | close-preview | claude |  |  | `eecccafe698d` |
| 2026-11-28T08:41:25.644Z | approve | claude |  |  | `ce3c7c752c66` |
| 2026-11-28T08:41:25.696Z | delivery | followup | sent | Google Calendar | `1b943884b400` |
| 2026-11-28T08:41:25.713Z | delivery | letter | failed | provider error detail withheld | `e2e5d051115c` |
| 2026-11-28T08:41:25.729Z | delivery | orders | failed | provider error detail withheld | `7c81c00ec2fd` |
| 2026-11-28T08:41:25.745Z | delivery | note | failed | provider error detail withheld | `313be1eaa7d8` |
| 2026-11-28T08:41:25.851Z | retry |  |  |  | `b31c2a56e4a9` |
| 2026-11-28T08:41:25.884Z | delivery | note | sent | Gmail sent · Notion page | `a5f5e9866261` |
| 2026-11-28T08:41:25.901Z | delivery | letter | sent | Gmail sent | `ca959244d05a` |
| 2026-11-28T08:41:25.918Z | delivery | orders | sent | Gmail sent | `4e765e33dfbe` |

Raw artifact: `audit.jsonl`.
