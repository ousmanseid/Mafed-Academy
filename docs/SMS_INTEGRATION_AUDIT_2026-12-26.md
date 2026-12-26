# SMS Integration Audit

Date: 2026-12-26. Branch: `develop`. Investigation only: no code, settings, database or live data was changed, and no SMS was sent.

**How this was checked:** by reading the code, running the existing notification tests (all pass), and taking read-only counts from the live database. No SMS provider was contacted, so nothing here proves that a real provider accepts the current request format.

## 1. Summary

- **SMS is partly built.** One generic HTTP sender exists in the background worker. It is not connected to a named provider, and no SMS has ever been recorded in the live database.
- **Setting only the API key will not activate it.** The sender also needs `SMS_GATEWAY_URL`, which is missing from every settings file and from the documentation. The Super Admin page would still say "Ready to send".
- **Do not switch it on yet.** Four faults would cause missing, repeated or unwanted messages (section 6, items 1 to 4).
- **Only two flows used by the website can reach the sender today:** payment receipts and period absence alerts. Most admission, results, fee, supplementary and progression events have no SMS connection.
- **Payment SMS is safe in one important respect:** it is triggered by an issued receipt, which requires a verified payment. A pending or failed payment does not trigger it.

## 2. What exists

| Part | File | State |
|---|---|---|
| SMS sender | `apps/worker/src/workers/notification-dispatcher.worker.ts:197` | Works in code. Sends `POST {to, sender, text}` with a Bearer key and a 5-second limit |
| Event routing | `apps/worker/src/workers/outbox-poller.worker.ts:310` onwards | Working. Reads stored events every 10 seconds |
| Event storage | `apps/api/src/events/outbox.service.ts`, table `outbox_event` | Working. Saved in the same transaction as the school record |
| Job queue | `apps/worker/src/queue/queue.service.ts` | In memory only. It is named BullMQ/Redis but does not use Redis, so jobs are lost on restart |
| API dispatcher | `apps/api/src/communications/notification-dispatcher.service.ts` | Creates "Pending" SMS rows that nothing ever sends |
| Manual send endpoint | `POST /communications/notifications/dispatch` (`communications.controller.ts:265`) | Accepts `SMS` as a channel but does not send it. No website page calls it |
| Delivery history | table `notification_delivery` | Has channel, status and provider reference. Recipients without an account are not recorded |
| Settings check | `apps/api/src/config/env.config.ts:82` | Knows `SMS_PROVIDER`, `SMS_API_KEY`, `SMS_SENDER_ID`. Does not know `SMS_GATEWAY_URL` |
| Status shown to Super Admin | `apps/api/src/iam/iam.service.ts:1453`, integrations and telemetry pages | Misleading: checks the API key only |
| User preferences | `apps/api/src/notification-preferences/` | In-app and email only. There is no SMS choice |
| Guardian "preferred channel" | `guardian.preferred_channel` | Saved and editable, but no sending code reads it |

There is no delivery-report endpoint, SMS history page, SMS on/off switch, cost or rate limit, or SMS activation/one-time code. Activation tokens are always created with channel `Email`.

### Live database (read-only counts)

- SMS delivery rows: **0**.
- Events waiting: **0**. All 39 stored events are marked processed, so switching SMS on would not release a backlog of old messages.
- The worker was running at the time of the check.
- Phone numbers: 10 of 10 applications, 4 of 4 guardians and 15 of 15 students have a valid Ethiopian mobile format.
- All 4 guardians have `EMAIL` as their preferred channel. The current code would text them anyway.
- One student shares a phone number with their guardian.

## 3. Message templates

There are no separate SMS templates. SMS uses the same text as the worker's plain email, written directly in the code.

| Type | Text (shortened) | Can carry a phone number? |
|---|---|---|
| `APPLICATION_CONFIRMATION` | Your application {no} has been received | Yes |
| `ADMISSION_OFFER` | Admission offer extended for {name}. Seat held for 7 days | Yes |
| `PAYMENT_RECEIPT` (2 versions) | Official payment receipt {no} has been issued for ETB {amount} | Yes |
| `ATTENDANCE_ALERT` (2 versions) | {student} was recorded absent on {date} during Period {n} | Yes |
| `RESULTS_PUBLISHED` | Term academic reports have been published | Yes |
| `SCHOOL_ANNOUNCEMENT` (2 versions) | A new announcement has been published | Only one version, which no event uses |
| `OFFER_EXPIRED` | The admission offer for {no} has expired | Yes |

"Seat held for 7 days" is fixed text, although staff can set another offer period. All text is English; no Amharic version exists.

## 4. Event triggers

| Event | Created by | Reaches SMS today? | Why |
|---|---|---|---|
| Receipt issued (`EV_08`) | `finance/receipt.service.ts:203`, used by Chapa and the finance receipt endpoint | **Yes, unreliably** | Often skipped because the email went first (section 6, item 1) |
| Period absence (`EV_11`) | `attendance/period-attendance.service.ts:261` | **Yes, unreliably** | Same fault |
| Offer expired | `offer-expiry-sweeper.worker.ts:180` | Yes, but unused | No website page creates offers |
| Application submitted (`EV_01`) | `admissions/admission-application.service.ts:109` | No | Old path. The real application flow never creates this event |
| Offer issued (`EV_02`) | `admissions/seat-reservation.service.ts:104` | No | Event has no phone number, and the worker does not look one up |
| Results published (`EV_06`) | `examinations/marks-lock.service.ts:242`, `marks-audit-adjustment.service.ts:259` | No | Same reason |
| Absence threshold (`EV_11`) | `attendance/attendance-absence-threshold.service.ts:283` | No | Same reason. No website page calls it |
| Announcement (`EV_11`) | `communications/announcement.service.ts:181` | No | Phone numbers are not read |
| Student enrolled (`EV_03`) | `students/registrar-enrollment.service.ts:198` | No | The worker has no rule for it |
| Guardian link changed (`EV_04`) | `parents/guardian-management.service.ts`, `parent-student-link.service.ts` | No | Email and in-app only |
| Marks submitted, tariff approved, appointment changed (`EV_05A`, `EV_09`, `EV_10`) | Mark entry, fee version, leadership appointment | No | Email and in-app only. Suitable as they are |
| Vacancy and leave events (`EV_11`) | `staff/hr-workflow.service.ts` | No | The worker finds no recipient |
| Payment verified (`EV_07`), security alert (`EV_14`) | Nobody | No | Defined but never created |

## 5. Actors and workflows

| Actor | SMS today | Missing or notable |
|---|---|---|
| Super Admin | None | Sees a misleading status. Security alert has no source event |
| Director | None | Circulars go by email and in-app |
| Admission Officer | None received | Approve, correction, waitlist and reject send email only (`portals/enrollment-workflow.service.ts:2568, 2649, 2698, 2768`) |
| Finance Officer | None received | Manual bank, mobile-money and cash payments create a receipt **without** an event (`finance/manual-payment.ts:147`, `enrollment-workflow.service.ts:3277`) |
| Registrar | None | Registration and activation are email only |
| Teacher | None | Marks and assignments are in-app and email |
| Department Head | None | Marks review is in-app and email |
| Head of Grade | None | Conference notice is in-app |
| Student | Receipt SMS, once configured | Results and assignments are in-app and email |
| Parent/Guardian | Receipt and period absence SMS, once configured | Results, fee reminders, refunds, supplementary exams and progression are not connected |

| Workflow | SMS state |
|---|---|
| Admission | Not connected in the flow the website uses |
| Registration | Not implemented |
| Payments | Connected for Chapa and the finance receipt endpoint. Not for manual payments, rejected payments, refunds or overdue reminders |
| Attendance | Connected for period attendance. Not for daily attendance or thresholds |
| Examinations | Event exists, recipients missing |
| Academic progression | No SMS or email. Leaving and graduation cases send families an in-app notice (`examinations/student-case.service.ts:331`); I found no family notice in the progression, bulk progression or year results services |
| Supplementary examinations | Not implemented. Records are created and updated without a notice (`examinations/academic-progression.service.ts:1004, 1063`) |
| School announcements | Email and in-app only, limited to the first 100 users |

## 6. Problems found

### Must be fixed before activation

1. **SMS is skipped when the email was already sent.** The API sends the email directly and records a key such as `fin_rct_{receipt}_{email}`. The worker uses the same key, finds it, and skips the whole message, including the SMS (`outbox-poller.worker.ts:305, 367, 413`). Whether a parent gets the SMS depends on which process runs first.
2. **The same SMS can be sent more than once.** There is no duplicate check for SMS.
   - If the email fails after the SMS succeeded, the event is retried up to 5 times and the SMS goes out each time (`outbox-poller.worker.ts:255`).
   - If one person in a group fails, the whole group is processed again.
   - Saving the same attendance again creates a new event.
   - People are matched by email, so a student and guardian sharing one number both trigger an SMS.
3. **User choices are ignored.** The SMS is sent before the preference check (`notification-dispatcher.worker.ts:197` against `:252`). There is no SMS preference, and the guardian's preferred channel is not read.
4. **The provider setting does nothing.** `SMS_PROVIDER` offers `ethiotelecom` or `twilio`, but the sender never reads it. The JSON and Bearer request does not match Twilio's API, which uses form fields and Basic authentication. Ethio Telecom's format must be confirmed from its own documentation.

### Important

5. **"Delivered" is recorded too early.** Any successful HTTP reply is saved as delivered, though it only means accepted. The provider's message number is not saved; the text `SMS_SENT:200` is stored instead.
6. **A failed SMS is not retried if the email succeeded.** The event is marked complete.
7. **No history for people without accounts.** Applicants would receive an SMS with no record of it.
8. **Status page is misleading** (section 2).
9. **Setting names conflict.** The code reads `SMS_API_KEY`; `.env.production.example` says `SMS_GATEWAY_API_KEY`; `docs/INTEGRATIONS.md` says `SMS_API_URL` and `SMS_PROVIDER_ENABLED`.
10. **Full phone numbers are written to the log** when sending fails (`notification-dispatcher.worker.ts:228`).
11. **Placeholder numbers can be stored.** Missing phones become `+251900000000` in the student import and one guardian path (`portals/academic-records.service.ts:1734`, `parents/guardian-management.service.ts:1399`). This passes the format check, so an SMS could go to a stranger.
12. **Receipt SMS ignores the financial-access permission.** Guardians are selected by notification access only (`outbox-poller.worker.ts:446`).
13. **One absence SMS per period.** A full-day absence could produce several messages for each guardian. Excused absences are included, and a later correction sends nothing.
14. **Announcements for a grade or section are not limited to that group.** The worker filters only by role, so other audiences go to all active users, up to 100 (`outbox-poller.worker.ts:745`). This already affects email and in-app notices.

### Duplicate or unnecessary triggers

- Receipts and period absences are emailed by the API and handled again by the worker. The shared key hides this for email but causes problem 1.
- Chapa payments also create a separate "Payment received" in-app notice next to the receipt notice.
- The API dispatcher's `dispatchStudentAlertToGuardians` defaults to SMS but nothing calls it.
- `EV_01`, `EV_02` and the offer-expiry SMS belong to an older admission path.

## 7. Classification

| Class | Items |
|---|---|
| **Implemented and working** (not SMS itself) | Event storage, worker polling, event retries and failed-event list, phone format checks, receipt-after-verification rule |
| **Implemented but not configured** | The generic SMS sender |
| **Partially implemented** | Receipt SMS, period absence SMS, delivery status, retries, SMS history, guardian preferred channel |
| **Not implemented** | Provider-specific adapters, delivery reports, SMS preferences, global on/off switch, duplicate protection, SMS templates and Amharic text, registration, daily attendance, overdue fee, refund, supplementary and progression SMS, activation by SMS |
| **Incorrectly connected** | Results, offers, absence thresholds, application submitted, API "Pending" SMS rows, provider setting, Super Admin status |
| **Duplicate or unnecessary** | See the end of section 6 |

## 8. Your technical requirements

| Requirement | Met? |
|---|---|
| Only the correct registered number | Partly: verified guardian links are used, but see items 11 and 12 |
| Real event-driven notifications | Partly: true for two flows |
| Asynchronous | Yes: the worker sends in the background |
| No duplicates | **No** |
| Sending and delivery statuses | Partly: accepted is shown as delivered |
| Safe failures and retries | **No** |
| Preferences and on/off settings | **No** |
| Credentials protected | Mostly: the key is read from settings, and the root and API `.env` files are ignored by Git. The code does not require an HTTPS address |
| No false payment success | Yes for the current receipt trigger |
| No false admission success | Not at risk today, because the event sends nothing. The offer rule uses fixed "offer extended" text for any decision, so it must check the status before being connected |

## 9. Configuration needed

**Existing integration:** a generic HTTP gateway sender. Ethio Telecom is the default name in the settings and Twilio is the alternative, but neither has its own code. I recommend keeping Ethio Telecom as the intended provider and adding no new one.

Settings the worker reads now:

| Setting | Purpose | State |
|---|---|---|
| `SMS_GATEWAY_URL` | Provider's sending address | **Missing everywhere** |
| `SMS_API_KEY` | Provider's secret key | Present but empty in the local files |
| `SMS_SENDER_ID` | Name shown to the recipient | Present; the example files disagree (`MAFED` and `MAFED-ACAD`) |

These must be available to the **worker**, not only the API. I could not see the settings on your hosting service.

Needed from the provider: a signed account, an approved sender name, the sending address, API documentation, whether delivery reports and a duplicate-prevention reference are supported, message limits, price, Amharic support, and a test mode.

## 10. Recommended order of work (not started)

1. **Make sending safe:** separate SMS duplicate protection, separate SMS retries, a global switch that is off by default, preference checks, masked logs, placeholder numbers blocked, honest status page.
2. **Provider adapter:** built from the provider's documentation and tested against a fake server.
3. **Delivery tracking:** sent, accepted, delivered and failed, with history for applicants too.
4. **Connect the important events:** admission decisions, manual payments, results, one daily absence message, overdue fees, supplementary exams and progression.
5. **Pilot:** one approved test number, then real families.

Steps 1 and 3 probably need a small database migration: an SMS preference, a duplicate-prevention key, and records for recipients without an account. It would need your approval first.

## 11. Decisions needed from you

1. Is Ethio Telecom confirmed, and can you get its API documentation?
2. Which events should send SMS? My suggestion is admission decision, verified payment, daily absence, results published and overdue fees, with everything else kept to email and in-app.
3. Should families have to opt in, or receive essential messages unless they switch them off?
4. Should students receive SMS, or guardians only?
5. English, Amharic or both?
6. May I add the migration described in section 10?
