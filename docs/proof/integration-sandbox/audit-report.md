# Hash-chained audit proof

Generated: 2026-11-28T00:48:39.289Z

This is the local sandbox audit trail rendered for inspection. It records consent, preview writer provenance, doctor approval, retries and delivery metadata. It deliberately contains no transcript, SOAP text, letter body or patient message content. Each row's hash commits to the row and the previous row hash; the first row uses `genesis`. Chain valid: **yes** across 13 events.

| Time (UTC) | Event | Writer/delivery | Status/answer | Detail | Hash prefix |
| --- | --- | --- | --- | --- | --- |
| 2026-11-28T00:48:34.972Z | consent |  | false |  | `d77b575f565d` |
| 2026-11-28T00:48:35.324Z | consent |  | true |  | `b369a0a2b30b` |
| 2026-11-28T00:48:38.927Z | close-preview | deterministic |  |  | `e2a0f609893d` |
| 2026-11-28T00:48:38.931Z | close-preview | claude |  |  | `20a176a6a63c` |
| 2026-11-28T00:48:38.972Z | approve | claude |  |  | `716cfb9b3b00` |
| 2026-11-28T00:48:38.978Z | delivery | followup | sent | Google Calendar | `a09570681607` |
| 2026-11-28T00:48:38.980Z | delivery | letter | failed | POST http://127.0.0.1:34255/gmail/v1/users/me/messages/send failed 503: "sandbox injected Gmail failure" | `0fc7760fd83d` |
| 2026-11-28T00:48:38.981Z | delivery | orders | failed | POST http://127.0.0.1:34255/gmail/v1/users/me/messages/send failed 503: "sandbox injected Gmail failure" | `24ac516c81ca` |
| 2026-11-28T00:48:38.982Z | delivery | note | failed | POST http://127.0.0.1:34255/gmail/v1/users/me/messages/send failed 503: "sandbox injected Gmail failure" | `a71495381fa9` |
| 2026-11-28T00:48:39.128Z | retry |  |  |  | `564bc75b70f6` |
| 2026-11-28T00:48:39.130Z | delivery | note | sent | Gmail sent · Notion page | `9825994525f7` |
| 2026-11-28T00:48:39.131Z | delivery | letter | sent | Gmail sent | `05cb5041a0ef` |
| 2026-11-28T00:48:39.131Z | delivery | orders | sent | Gmail sent | `2de5e8459cc2` |

Raw artifact: `audit.jsonl`.
