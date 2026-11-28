# Hash-chained audit proof

Generated: 2026-11-28T00:30:27.761Z

This is the local sandbox audit trail rendered for inspection. It records consent, preview writer provenance, doctor approval, retries and delivery metadata. It deliberately contains no transcript, SOAP text, letter body or patient message content. Each row's hash commits to the row and the previous row hash; the first row uses `genesis`. Chain valid: **yes** across 13 events.

| Time (UTC) | Event | Writer/delivery | Status/answer | Detail | Hash prefix |
| --- | --- | --- | --- | --- | --- |
| 2026-11-28T00:30:23.439Z | consent |  | false |  | `faf43b56bb8f` |
| 2026-11-28T00:30:23.793Z | consent |  | true |  | `dc69c5021aa5` |
| 2026-11-28T00:30:27.397Z | close-preview | deterministic |  |  | `2a41707e14e1` |
| 2026-11-28T00:30:27.402Z | close-preview | claude |  |  | `2322c11d0e18` |
| 2026-11-28T00:30:27.442Z | approve | claude |  |  | `bf21c3c4beb9` |
| 2026-11-28T00:30:27.449Z | delivery | followup | sent | Google Calendar | `5905743f7b3e` |
| 2026-11-28T00:30:27.451Z | delivery | letter | failed | POST http://127.0.0.1:44617/gmail/v1/users/me/messages/send failed 503: "sandbox injected Gmail failure" | `f28b322847bc` |
| 2026-11-28T00:30:27.451Z | delivery | orders | failed | POST http://127.0.0.1:44617/gmail/v1/users/me/messages/send failed 503: "sandbox injected Gmail failure" | `5e741e591ba9` |
| 2026-11-28T00:30:27.452Z | delivery | note | failed | POST http://127.0.0.1:44617/gmail/v1/users/me/messages/send failed 503: "sandbox injected Gmail failure" | `61ec4b68a958` |
| 2026-11-28T00:30:27.600Z | retry |  |  |  | `e40e8094dbbf` |
| 2026-11-28T00:30:27.601Z | delivery | note | sent | Gmail sent · Notion page | `527fac10c3e4` |
| 2026-11-28T00:30:27.601Z | delivery | letter | sent | Gmail sent | `d9726ad3b38a` |
| 2026-11-28T00:30:27.602Z | delivery | orders | sent | Gmail sent | `68839733e25e` |

Raw artifact: `audit.jsonl`.
