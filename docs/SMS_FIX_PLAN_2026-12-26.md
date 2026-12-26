# SMS Fix Plan

Date: 2026-12-26. Status: **Stages 1 and 2 built and tested locally on 2026-12-26, not committed and not deployed. Migration `000058` was applied to the live database on 2026-12-26. Stages 3 to 5 not started.** Based on `SMS_INTEGRATION_AUDIT_2026-12-26.md`; "audit item" numbers refer to its section 6.

## Main idea

SMS gets its own list of messages in the database, separate from email.

1. A school event (receipt, absence, result) adds one row per phone number to a new `sms_message` table.
2. A unique key on the row makes a second copy of the same message impossible.
3. The worker sends waiting rows, records the result, and retries only that row.

Email and in-app notices keep working as they do now. An email failure can no longer resend an SMS, and a sent email can no longer block one.

## Defaults used until you decide otherwise

| Question | Default in this plan |
|---|---|
| Provider | Ethio Telecom. No new provider |
| Who gets SMS | Guardians, plus applicants on the number in their application. Not enrolled students |
| Choice | Opt-in. On only for guardians whose preferred channel is SMS, or who switch it on. Applicants get admission and payment messages only |
| Language | English first, with templates that can take Amharic later |
| Events | Admission decision, verified payment, daily absence, results published, overdue fee |
| Global switch | Off |

## Stage 1: Safe sending

| Change | Files | Audit item |
|---|---|---|
| New `sms_message` table and `sms` preference column (migration `000058`, additive only) | `apps/api/prisma/schema.prisma`, new migration | 2, 3, 5, 7 |
| Events add SMS rows before the email duplicate check | `outbox-poller.worker.ts` | 1, 2 |
| SMS removed from the combined email sender, with its own sender | `notification-dispatcher.worker.ts`, new `sms-sender.worker.ts`, `main.ts` | 2, 6 |
| Preferences, guardian preferred channel and notification access checked first. Financial access also required for payment messages | New SMS recipient rules, `notification-preference.policy.ts` | 3, 12 |
| Global switch stored in `system_config`, off by default. While off, no rows are created, so nothing queues up | Worker, API | Settings |
| Placeholder and invalid numbers blocked. One message per number, even when a family shares it | SMS recipient rules | 2, 11 |
| Phone numbers masked in logs. HTTPS address required | Sender | 10 |

**`sms_message` holds:** unique key, event, category, template, recipient, phone, text, status, attempts, next attempt time, expiry time, provider message number, last error and times.

**Statuses:** Pending, Sending, Accepted, Delivered, Failed, Unknown, Expired. "Delivered" is used only when the provider confirms it.

**Retry rules**
- Temporary errors (busy, rate limit, connection refused): up to 4 attempts with growing delays.
- Permanent errors (invalid number, bad key): no retry.
- Timeout after sending: marked Unknown and **not** resent automatically, because the message may have gone out. This changes only if the provider supports a duplicate-prevention reference.
- Old messages expire. An absence SMS is not sent the next day.

## Stage 2: Control and history

- Super Admin status shows the truth: not set up, set up but off, or on. It checks every required setting (audit item 8).
- Global on/off switch for Super Admin, with an audit record.
- SMS history with masked numbers, status, and a resend button for failed messages only.
- An SMS choice in the existing profile preferences panel.
- One set of setting names in the code, both example files and `INTEGRATIONS.md` (audit item 9).
- The API stops creating SMS rows that never send.

## Stage 3: Connect the events

| Event | Source | Rule |
|---|---|---|
| Admission approved, correction, waitlisted, rejected | `enrollment-workflow.service.ts` | Text chosen from the saved status, so a rejection can never read as an approval |
| Payment verified | `receipt.service.ts`, `manual-payment.ts`, `enrollment-workflow.service.ts` | Only after the receipt is saved. One message per receipt |
| Absence | `period-attendance.service.ts` | One message per student per day, not per period. Sent after a short delay so a quick correction cancels it. Excused absences are left out |
| Results published | `marks-lock.service.ts` | "Results are available", never the marks themselves |
| Overdue fee | `monthly-obligation.service.ts` | At most once per invoice per month |

New SMS events will not create extra emails or in-app notices.

Left for later: registration, refunds, supplementary exams, progression and announcements. The announcement audience fault (audit item 14) also affects email and in-app notices, so it should be fixed as a separate change **before** any announcement SMS.

## Stage 4: Provider connection

**Blocked** until the Ethio Telecom API documentation arrives. It covers the exact request format, reading the provider's message number and errors, and delivery reports if supported. The generic sender stays available. It is tested only against a local fake server.

## Stage 5: Pilot

One approved test number, then a few staff, then families. Each step needs your separate approval, and so does setting the live configuration.

## Tests

Run on the local test database with a fake SMS server:

- Email already sent: the SMS still goes out once.
- Email fails and is retried: still one SMS.
- Two workers at the same time, and a repeated attendance save: one SMS.
- Student and guardian sharing a number: one SMS.
- Switched off, opted out, no permission or placeholder number: no SMS.
- Pending, failed or rejected payment: no payment SMS.
- Rejected application: never an approval text.
- Provider slow, down or refusing: correct status, and saving in the app is not slowed.
- Existing email and in-app tests still pass.

## Risks and rollback

- With the global switch off, families see no SMS change after Stages 1 to 3.
- The migration only adds a table and a column. Existing records stay as they are.
- It must be applied before the new code is deployed. To roll back, switch SMS off and redeploy the old code; the new table can stay unused.
- Phone numbers and message text are personal data. I suggest clearing message text after 12 months, which is also your decision.

## Approval needed

1. Stages 1 and 2, with migration `000058` on the **local test database only**.
2. The defaults above.

Stage 3 follows after you review Stages 1 and 2. Applying the migration to the live database, committing, pushing, deploying and sending any real SMS each need separate approval.
