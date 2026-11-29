# Safety case for Even Consult

Even Consult is a hackathon clinical-workflow concept. It is **not** a medical device, does not diagnose or prescribe, and must not be used for patient care. Its core design constraint is that the clinician remains the decision-maker.

## Hazard analysis

| Hazard | Product control | Evidence / residual risk |
|---|---|---|
| Unsafe suggestion or hallucinated advice | Safety suggestions are produced only by deterministic, reviewable rules. Claude is excluded from the decision path. | Rules are unit- and scenario-tested; coverage is limited to implemented medicines, interactions, allergies, warning signs and checklist questions. A clinician must still judge the case. |
| Automation bias | At most one suggestion is visible; it is compact and inspectable rather than a confident answer. Swipe-down exposes heard text, record fact, rationale and source. | UI design reduces but cannot remove over-reliance. Clinical validation is required before any real deployment. |
| Hidden provenance | Every basis view has explicit `Heard`, `Record`, `Why` and `Source` fields. The control scenario tests that quiet cases stay quiet. | Simulator proof covers the scripted scenarios, not arbitrary real speech. |
| False “sent” state | Close writes are represented as `Delivery` objects: `sent`, `drafted`, `demo` or `failed`. Headers are computed from those states. Partial failures remain visible and retryable. | Fake-fetch tests cover success, failure and retry idempotence. Gmail/SMTP and Notion writes have been live-validated with controlled test accounts (`docs/proof/live-validation.md`); the Google OAuth Gmail/Calendar API path still needs live validation. |
| Duplicate write on retry | Successful note subwrites and integration sink instances are memoized; swipe-up retries only failed sinks. | Covered by integration tests. External idempotency keys are not yet used for all services. |
| Speech misrecognition | Recalibration is deterministic, patient-aware and doctor-taught. It is tested against planted mishearings and ordinary sentences that must remain unchanged. | Real-accent, noisy-clinic and overlapping-speech performance is not measured. Transcript correction remains available. |
| Wrong patient context | The brief is tied to the selected/scheduled patient record; lab parsing is sender-locked and patient-name-matched. | No real EHR identity verification exists. This is not safe for production without stronger identity proofing. |
| Patient data leakage | Demo patients are invented. Live speech is intended to stay local. `.env`, `.local/`, tokens and the outbox are gitignored. Local token, memory, prompt and audit files are written owner-only (`0600`). The server binds to localhost by default; LAN exposure requires explicit configuration and `CONSULT_TOKEN`. No audio is written by this app. The Node service can keep a local hash-chained audit log of consent, close-preview, voice-edit, approval, correction, retry and delivery metadata; it deliberately excludes transcript content. | A real deployment needs a formal DPIA, retention policy, access control, access-control hardening, encryption review and vendor/data-processing agreements. |
| Prompt injection through transcript text | Claude receives transcript/facts as data, returns schema-checked JSON, cannot choose recipients, and is rejected on ungrounded clinical content/medicines, invented or dropped numbers/negations, clinical directives in subjective/objective text, unsafe links/markup, changed critical letter lines or altered letter structure; invalid content falls back to deterministic output. | Schema validation reduces risk but is not a complete security proof. No network-exposed deployment should run without the token gate and clinic network controls. |
| Urgent symptom missed | Red-flag wording can produce a Check prompt, but the product does not claim comprehensive triage. | Absence of a prompt must never be read as absence of risk. Clinicians use their normal judgement and protocols. |
| Unauthorized local access | `CONSULT_TOKEN` can gate the WebSocket. Google connection is initiated through the local server. | The token is optional for zero-key demo mode. Production deployment should require it and place the service behind clinic network controls. |

## Clinical logic boundaries

The rule layer may say **Note**, **Check** or **Ask**. It does not say what diagnosis the patient has or what treatment the doctor must give. Examples:

- an anticoagulant plus NSAID exposure can create a bleeding-risk Note;
- a documented allergy plus a matching medicine class can create a prescribing-safety Note;
- warning-sign combinations can create a Check prompt;
- an unasked checklist question can create one quiet Ask prompt.

The doctor can inspect why the prompt appeared. Handled prompts do not repeatedly return. Control visits are expected to produce no prompt.

## Human oversight

Nothing is sent before the doctor taps. On the close screen the exact outputs are previewed before anything is sent. When Claude is configured, any accepted rewrite is fact-grounded, schema-checked, shown in that pre-approval preview and provenance-marked as `writer: "claude"`; invalid output falls back to the deterministic wording. The doctor can still edit the close list with short gated phrases such as “move follow-up to Wednesday”, “no letter” and “add CBC”. These commands do not become transcript facts, and the preview is regenerated immediately for confirmation.

## Data protection posture for this prototype

- no real patient data in the repository;
- no secrets committed;
- demo writes go to `.local/outbox` and are labelled demo;
- optional real integrations use local environment configuration;
- memory is local JSON;
- audio is streamed for recognition, not intentionally persisted by the application.

This posture is suitable for a hackathon prototype only. Production use would require clinical safety engineering, regulatory assessment, security review, incident response, backup/retention rules, independent audit-log review, model/service monitoring and a formal clinician-in-the-loop validation study.

## Validation summary

Current reproducible validation:

- 280/280 automated tests passing;
- 4/4 expected safety catches in the bench;
- zero false alarms in the control scenario;
- 16/16 planted mishearings corrected;
- 36/36 ordinary sentences left unchanged;
- 5/5 browser/server equivalence scenarios;
- 5/5 simulator proof scenarios passing.

These are necessary engineering checks, not clinical evidence.
