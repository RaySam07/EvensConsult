# Hash-chained audit proof

Generated: 2026-11-28T00:51:26.948Z

This is the local sandbox audit trail rendered for inspection. It records consent, preview writer provenance, doctor approval, retries and delivery metadata. It deliberately contains no transcript, SOAP text, letter body or patient message content. Each row's hash commits to the row and the previous row hash; the first row uses `genesis`. Chain valid: **yes** across 13 events.

| Time (UTC) | Event | Writer/delivery | Status/answer | Detail | Hash prefix |
| --- | --- | --- | --- | --- | --- |
| 2026-11-28T00:51:22.625Z | consent |  | false |  | `546e528be3e5` |
| 2026-11-28T00:51:22.979Z | consent |  | true |  | `71ead85eff7a` |
| 2026-11-28T00:51:26.583Z | close-preview | deterministic |  |  | `21c118af24bc` |
| 2026-11-28T00:51:26.588Z | close-preview | claude |  |  | `4748a31afb5c` |
| 2026-11-28T00:51:26.629Z | approve | claude |  |  | `8c5dc17716c2` |
| 2026-11-28T00:51:26.635Z | delivery | followup | sent | Google Calendar | `a88fcb674348` |
| 2026-11-28T00:51:26.637Z | delivery | letter | failed | POST http://127.0.0.1:38551/gmail/v1/users/me/messages/send failed 503: "sandbox injected Gmail failure" | `98478c5195f1` |
| 2026-11-28T00:51:26.637Z | delivery | orders | failed | POST http://127.0.0.1:38551/gmail/v1/users/me/messages/send failed 503: "sandbox injected Gmail failure" | `677952b1d994` |
| 2026-11-28T00:51:26.638Z | delivery | note | failed | POST http://127.0.0.1:38551/gmail/v1/users/me/messages/send failed 503: "sandbox injected Gmail failure" | `395109f38561` |
| 2026-11-28T00:51:26.787Z | retry |  |  |  | `40a3e910d50a` |
| 2026-11-28T00:51:26.789Z | delivery | note | sent | Gmail sent · Notion page | `4d5a83cac845` |
| 2026-11-28T00:51:26.789Z | delivery | letter | sent | Gmail sent | `993ae8239a80` |
| 2026-11-28T00:51:26.790Z | delivery | orders | sent | Gmail sent | `c8fcfe5f1d06` |

Raw artifact: `audit.jsonl`.
