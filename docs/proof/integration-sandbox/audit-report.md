# Hash-chained audit proof

Generated: 2026-11-27T23:41:48.664Z

This is the local sandbox audit trail rendered for inspection. It records consent, preview writer provenance, doctor approval, retries and delivery metadata. It deliberately contains no transcript, SOAP text, letter body or patient message content. Each row's hash commits to the row and the previous row hash; the first row uses `genesis`. Chain valid: **yes** across 13 events.

| Time (UTC) | Event | Writer/delivery | Status/answer | Detail | Hash prefix |
| --- | --- | --- | --- | --- | --- |
| 2026-11-27T23:41:44.342Z | consent |  | false |  | `6c73225a640f` |
| 2026-11-27T23:41:44.695Z | consent |  | true |  | `7cac0bb82c96` |
| 2026-11-27T23:41:48.298Z | close-preview | deterministic |  |  | `c95b008d093d` |
| 2026-11-27T23:41:48.302Z | close-preview | claude |  |  | `f00134831d44` |
| 2026-11-27T23:41:48.347Z | approve | claude |  |  | `449a647a7aef` |
| 2026-11-27T23:41:48.355Z | delivery | followup | sent | Google Calendar | `f713798e94ed` |
| 2026-11-27T23:41:48.357Z | delivery | letter | failed | POST http://127.0.0.1:33885/gmail/v1/users/me/messages/send failed 503: "sandbox injected Gmail failure" | `1f82299b019e` |
| 2026-11-27T23:41:48.357Z | delivery | orders | failed | POST http://127.0.0.1:33885/gmail/v1/users/me/messages/send failed 503: "sandbox injected Gmail failure" | `fef7a43577ad` |
| 2026-11-27T23:41:48.357Z | delivery | note | failed | POST http://127.0.0.1:33885/gmail/v1/users/me/messages/send failed 503: "sandbox injected Gmail failure" | `6d5785a03850` |
| 2026-11-27T23:41:48.504Z | retry |  |  |  | `1f6f2d790b04` |
| 2026-11-27T23:41:48.507Z | delivery | note | sent | Gmail sent · Notion page | `8b9de6590791` |
| 2026-11-27T23:41:48.508Z | delivery | letter | sent | send | `ab71b8570501` |
| 2026-11-27T23:41:48.508Z | delivery | orders | sent | send | `7ecb41420738` |

Raw artifact: `audit.jsonl`.
