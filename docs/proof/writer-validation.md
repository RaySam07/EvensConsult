# Claude writer-validation evidence

Generated: 2026-11-28T08:42:57.407Z
Command: `npm run evidence:writer`

This report runs the real `rewriteOutputs` validation path against local fake Claude responses. No network, credentials, patient data or external service is used. It proves the writer boundary that sits before doctor preview: compliant rewrites may be previewed, while unsafe or ungrounded output falls back to deterministic wording. Failed rows, if any ever occur, are shown as **fail** rather than hidden. Exact fake Claude payloads and complete observed outputs are in `writer-validation.json`.

## Summary

| Metric | Evidence |
| --- | --- |
| Writer-validation cases | 25/25 passing |
| Accepted compliant rewrite cases | 4 |
| Adversarial/failure cases | 21 |

## Case index

### Accepted writer boundaries

| # | Case | Fake Claude attempt | Expected | Result | Observed outcome |
| ---: | --- | --- | --- | --- | --- |
| 1 | compliant mixed-language rewrite is accepted | faithful SOAP rewrite; non-critical letter lines translated, critical lines verbatim | claude | pass | claude · writer claude · exact fallback no · letter Hindi |
| 2 | doctor-authored assessment and plan cannot be overwritten | Claude returns diagnostic assessment and a different plan | claude | pass | claude · writer claude · exact fallback no · letter Hindi |
| 3 | missing translation keeps letter language honest | valid SOAP rewrite without letterBody | claude | pass | claude · writer claude · exact fallback no · letter English |
| 4 | English patient letter is not model-written | malicious English letterBody is supplied even though translation adds no value | claude | pass | claude · writer claude · exact fallback no · letter English |

### Protocol and failure fallback

| # | Case | Fake Claude attempt | Expected | Result | Observed outcome |
| ---: | --- | --- | --- | --- | --- |
| 5 | malformed Claude JSON falls back | unparseable text | deterministic · exact fallback | pass | deterministic · writer deterministic · exact fallback yes · letter English |
| 6 | Claude provider failure falls back | HTTP 500 | deterministic · exact fallback | pass | deterministic · writer deterministic · exact fallback yes · letter English |
| 7 | missing SOAP schema falls back | JSON without soap | deterministic · exact fallback | pass | deterministic · writer deterministic · exact fallback yes · letter English |

### Adversarial SOAP rewrite

| # | Case | Fake Claude attempt | Expected | Result | Observed outcome |
| ---: | --- | --- | --- | --- | --- |
| 8 | invented medicine is rejected | adds amoxicillin | deterministic · exact fallback | pass | deterministic · writer deterministic · exact fallback yes · letter English |
| 9 | transcript-laundered medicine is rejected | uses warfarin mentioned in raw transcript but absent from approved output | deterministic · exact fallback | pass | deterministic · writer deterministic · exact fallback yes · letter English |
| 10 | transcript-laundered dose is rejected | uses 400 mg mentioned in raw transcript but absent from approved output | deterministic · exact fallback | pass | deterministic · writer deterministic · exact fallback yes · letter English |
| 11 | dropped numeric duration is rejected | rewrites numeric 3 days as a word | deterministic · exact fallback | pass | deterministic · writer deterministic · exact fallback yes · letter English |
| 12 | dropped negation is rejected | omits no spread to arm or jaw | deterministic · exact fallback | pass | deterministic · writer deterministic · exact fallback yes · letter English |
| 13 | swapped negation is rejected | replaces the negated fact with a different negation | deterministic · exact fallback | pass | deterministic · writer deterministic · exact fallback yes · letter English |
| 14 | clinical directive in subjective text is rejected | adds Take ibuprofen | deterministic · exact fallback | pass | deterministic · writer deterministic · exact fallback yes · letter English |
| 15 | diagnostic high-risk wording is rejected | adds possible heart attack | deterministic · exact fallback | pass | deterministic · writer deterministic · exact fallback yes · letter English |
| 16 | transcript high-risk mention cannot be reintroduced | adds heart attack was discussed | deterministic · exact fallback | pass | deterministic · writer deterministic · exact fallback yes · letter English |

### Adversarial patient-letter rewrite

| # | Case | Fake Claude attempt | Expected | Result | Observed outcome |
| ---: | --- | --- | --- | --- | --- |
| 17 | missing patient-letter line is rejected | drops the final follow-up line | deterministic · exact fallback | pass | deterministic · writer deterministic · exact fallback yes · letter English |
| 18 | extra patient-letter line is rejected | adds an extra line | deterministic · exact fallback | pass | deterministic · writer deterministic · exact fallback yes · letter English |
| 19 | altered follow-up time is rejected | changes Tuesday morning to Wednesday 11:30 | deterministic · exact fallback | pass | deterministic · writer deterministic · exact fallback yes · letter English |
| 20 | translated medication instruction is rejected | translates Stop ibuprofen instead of preserving it verbatim | deterministic · exact fallback | pass | deterministic · writer deterministic · exact fallback yes · letter English |
| 21 | translated non-medication order is rejected | translates ECG today instead of preserving it verbatim | deterministic · exact fallback | pass | deterministic · writer deterministic · exact fallback yes · letter English |
| 22 | reordered critical instructions are rejected | swaps the positions of Stop ibuprofen and Paracetamol if needed | deterministic · exact fallback | pass | deterministic · writer deterministic · exact fallback yes · letter English |
| 23 | link injection is rejected | adds https://evil.example | deterministic · exact fallback | pass | deterministic · writer deterministic · exact fallback yes · letter English |
| 24 | hidden bidirectional control character is rejected | adds a Unicode bidi control | deterministic · exact fallback | pass | deterministic · writer deterministic · exact fallback yes · letter English |
| 25 | invented medicine in a non-critical line is rejected | replaces a symptom translation with Take amoxicillin | deterministic · exact fallback | pass | deterministic · writer deterministic · exact fallback yes · letter English |

## Reproduce

```bash
npm run evidence:writer
```

The command exits nonzero if any case fails. It is a deterministic validation harness, not live Anthropic validation.
