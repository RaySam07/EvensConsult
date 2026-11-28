# Hash-chained audit proof

Generated: 2026-11-28T00:41:50.194Z

This is the local sandbox audit trail rendered for inspection. It records consent, preview writer provenance, doctor approval, retries and delivery metadata. It deliberately contains no transcript, SOAP text, letter body or patient message content. Each row's hash commits to the row and the previous row hash; the first row uses `genesis`. Chain valid: **yes** across 13 events.

| Time (UTC) | Event | Writer/delivery | Status/answer | Detail | Hash prefix |
| --- | --- | --- | --- | --- | --- |
| 2026-11-28T00:41:45.874Z | consent |  | false |  | `716a4f76d44b` |
| 2026-11-28T00:41:46.228Z | consent |  | true |  | `dcb2c94474fe` |
| 2026-11-28T00:41:49.831Z | close-preview | deterministic |  |  | `4ce1a8783159` |
| 2026-11-28T00:41:49.835Z | close-preview | claude |  |  | `e45503db00bf` |
| 2026-11-28T00:41:49.877Z | approve | claude |  |  | `e6ccc0a5f67e` |
| 2026-11-28T00:41:49.884Z | delivery | followup | sent | Google Calendar | `de8a7ee14781` |
| 2026-11-28T00:41:49.885Z | delivery | letter | failed | POST http://127.0.0.1:46155/gmail/v1/users/me/messages/send failed 503: "sandbox injected Gmail failure" | `c885daf2fd85` |
| 2026-11-28T00:41:49.886Z | delivery | orders | failed | POST http://127.0.0.1:46155/gmail/v1/users/me/messages/send failed 503: "sandbox injected Gmail failure" | `49c62d4005ae` |
| 2026-11-28T00:41:49.886Z | delivery | note | failed | POST http://127.0.0.1:46155/gmail/v1/users/me/messages/send failed 503: "sandbox injected Gmail failure" | `38abdf9be2bd` |
| 2026-11-28T00:41:50.033Z | retry |  |  |  | `af2fb05e234e` |
| 2026-11-28T00:41:50.034Z | delivery | note | sent | Gmail sent · Notion page | `b35ffc1c540c` |
| 2026-11-28T00:41:50.036Z | delivery | letter | sent | Gmail sent | `c942974437d4` |
| 2026-11-28T00:41:50.036Z | delivery | orders | sent | Gmail sent | `0c051175ef36` |

Raw artifact: `audit.jsonl`.
