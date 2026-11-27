# Live validation runbook

Purpose: validate the real Google/Notion/Anthropic path with clinic-controlled accounts after the zero-key and localhost-sandbox proofs. Use only invented patients and test accounts. Never validate with real patient data.

## 1. Configure credentials

```bash
cp .env.example .env
npm run setup
```

Edit `.env` (gitignored):

- `CONSULT_TOKEN`: strong random token.
- `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET`: a testing-mode Google OAuth client with redirect URI `http://localhost:8787/oauth/callback`; add the demo Gmail account as a test user.
- `NOTION_TOKEN` / `NOTION_DATABASE_ID`: an internal integration shared with the test database. Keep `NOTION_TITLE_PROPERTY=Name` unless the database uses another title property.
- `ANTHROPIC_API_KEY`: clinic-controlled test key.
- `CLINIC_EMAIL`, `NURSE_EMAIL`, `PATIENT_EMAIL_OVERRIDE`: inboxes you control. The override keeps demo mail away from invented patient addresses.
- Optional `LAB_SENDER`: the sender used for the seeded lab email; the fixture default is `results@citylab.example`.

The Notion database needs a title property (default `Name`) plus `Patient` rich-text and `Date` date properties for the written visit page.

Then run `npm run preflight`; it checks configuration completeness and file/network safety without printing secret values.

## 2. Seed invented context

In the test Google account:

1. Send or receive an email from the configured `LAB_SENDER` containing exactly this invented lab body:

   ```text
   Patient: R. Menon
   INR: 3.8
   Collected: 26 Nov 2026
   ```

2. Create a near-future Calendar event titled `Consult · R. Menon` with description `Reason: Chest tightness`.

In the test Notion database, optionally create an older page whose title contains `R. Menon`, with an `Objective` heading containing `BP 152/94` and a `Plan` heading containing `start amlodipine 5mg`.

## 3. Connect Google and run the visit

```bash
npm run server:replay
npm run studio
```

In another terminal or browser tab:

1. Open `http://localhost:8787/connect` and approve the testing-mode Google app.
2. Open Studio with the configured token if needed, choose/reset **Menon**, give consent and start the replay.
3. Confirm the brief labels Calendar, INR/lab and Notion/last-visit context rather than the demo fallback.
4. At close, confirm the exact outputs are previewed before approval and `Claude rewrite` provenance appears only if Claude returned valid grounded wording.
5. Tap/click **Send all**.

## 4. Verify real writes

- Gmail: clinic note copy, patient letter and nurse order are in the expected controlled inboxes (or Gmail drafts if `GMAIL_MODE=draft`).
- Google Calendar: the follow-up event exists at the expected clinic-local time.
- Notion: one new visit page exists; retry must not duplicate it.
- Studio: every delivery is honestly `sent`/`drafted` or visibly `failed`; swipe up retries only failed deliveries.
- `.local/audit.jsonl`: hash-chained consent/preview/approval/delivery metadata exists and contains no transcript or output body.

Record this segment for the submission if it succeeds. State plainly in the video/README which account type was used; do not show secrets or real patient data.

## 5. If Google OAuth is unavailable

Use the SMTP fallback before the integration cutoff:

```env
GMAIL_TRANSPORT=smtp
SMTP_HOST=smtp.gmail.com
SMTP_PORT=465
SMTP_USER=<2fa-gmail-address>
SMTP_PASS=<gmail-app-password>
SMTP_FROM=<2fa-gmail-address>
CLINIC_EMAIL=<controlled-inbox>
```

The follow-up then becomes a clinic-only `.ics` `METHOD:REQUEST` email, never a patient invite. The localhost proof of this path is `docs/proof/smtp-fallback-sandbox/report.md`; live validation still requires the controlled SMTP account.

## 6. Clean up

Delete invented test messages/events/pages if desired, keep `.env` and `.local/` untracked, and rotate any credential that was accidentally shown in a recording or screenshot.
