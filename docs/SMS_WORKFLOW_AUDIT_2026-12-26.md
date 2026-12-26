# Stage 3 audit: is SMS connected to the school's real workflows?

> **Update, 26 December 2026:** step 3A is built and tested locally, not committed or deployed. It closes rows 5, 7 and 16, the queue fault in section 3, and the recheck before sending. Step 3B is also built and tested locally: rows 1, 3 and 4, and the "please correct" part of row 2 (accepted documents still send nothing). Step 3C (fee reminders before and after the due date) is built and tested locally too: off until Finance switches it on under Student Invoices & Billing; `FEE_REMINDER_SWEEP=false` stops the timer on one API server. The text below describes the system before these steps. Steps 3A to 3C were then committed (`910ad11`). Step 3D is built and tested locally, not committed or deployed: rows 11 to 15, 19 and 20. The API saves one `student.news` event with each step (`events/student-news-event.ts`), and the worker writes the notices and the SMS (`workers/student-news.ts`). Section changes go by email and in-app only. The table below describes the state before these steps. Step 3E is also built and tested locally, not committed or deployed: rows 22, 23 and 24, faults 1 and 5 in section 2, and the guardian's SMS choice for announcements and meetings (row 25). One rule decides who may read an announcement (`communications/announcement-audience.ts`) and who is told (`workers/announcement-news.ts`). Rows 17, 18 and 21, and confirming phone numbers (row 26), stay open.

Date: 26 December 2026. Investigation only: no code, settings or records changed, nothing committed, and no SMS sent.

**Answer: mostly not.** Of the 27 workflows checked, 1 is fully connected, 5 are partly connected and 21 are missing.

- **Fully** = the real action creates the right SMS for the right people. It still needs a provider and the switch turned on.
- **Partially** = some routes or people are covered, others are not.
- **Missing** = the real action never creates an SMS, even if it sends an email or an in-app notice.

The new SMS code (Stages 1 and 2) is not deployed, and SMS is off.

## 1. Findings by workflow

Paths are under `apps/api/src/` unless they start with `worker/`. `EWS` = `portals/enrollment-workflow.service.ts`. A line number marked ~ is approximate.

### Admission Officer

| # | Workflow | SMS | What happens today | Exactly what is missing |
|---|---|---|---|---|
| 1 | Application received | **Partial** | Applicant gets an email (`EWS:1341`). SMS code for this exists in the worker, but only the old `admissions/admission-application.service.ts:109` creates its event | The real submission must create the event, without a second email |
| 2 | Documents approved or rejected | **Missing** | Document check (`EWS` ~2120) and transfer clearance (`EWS` ~2235) tell the family **nothing on any channel**, even when a clearance is rejected and needs correcting | A notice for "please correct" and, if wanted, "documents accepted" |
| 3 | Admission accepted | **Missing** | Email to applicant, email and in-app to guardian (`EWS` ~2350) | Event and SMS. The text must say "approved, not yet enrolled" |
| 4 | Correction asked, waitlisted, rejected | **Missing** | Applicant email. The guardian is told only about a rejection (`EWS` ~2600, ~2663, ~2712) | Event and SMS. Guardian notice for correction and waitlist |
| 5 | Registration payment | **Partial** | Chapa payments create the receipt SMS. A payment verified by Finance (`EWS:2970`) saves the receipt and emails it, with no event | The same receipt event on the manual route |

### Finance Officer

| # | Workflow | SMS | What happens today | Exactly what is missing |
|---|---|---|---|---|
| 6 | Receipt, online (Chapa) payment | **Fully** | `finance/receipt.service.ts:203` saves an event with the receipt. The worker rechecks that the payment is verified before creating the SMS | Nothing |
| 7 | Receipt, school fee paid by bank, cash or mobile money | **Missing** | `finance/manual-payment.ts:62` saves payment and receipt, and sends **nothing: no email, in-app notice or SMS** | The receipt event. This also fixes the missing email |
| 8 | New unpaid fee | **Missing** | Email only (`finance/monthly-obligation.service.ts`) | SMS, only to guardians with fee access |
| 9 | Reminder before the due date | **Missing** | Nothing exists | A daily job and a chosen number of days |
| 10 | Overdue fee | **Missing** | An email reminder exists (`finance/monthly-obligation.service.ts:379`) but **no button or schedule ever runs it** | A daily job, SMS, and a rule on how often one invoice is chased |

### Registrar

| # | Workflow | SMS | What happens today | Exactly what is missing |
|---|---|---|---|---|
| 11 | New student registered | **Missing** | Account emails to student and guardian (`EWS:4248`, `EWS:4845`) | Event and SMS. Never put a password in an SMS |
| 12 | Registered for the next academic year | **Missing** | Returning-student route emails (`EWS:6957`). The registrar's direct route (`EWS:5252`) sends **nothing** | One shared event for both routes |
| 13 | Grade or section assigned or changed | **Missing** | Only refreshes open pages (`academic-ops/leadership-ops.service.ts:3536`) | A notice on any channel |
| 14 | Promoted | **Missing** | Nothing sent, single (`examinations/academic-progression.service.ts:1281`) or bulk (`examinations/bulk-progression.service.ts:54`) | A notice on any channel, one per student per year, on both routes |
| 15 | Not promoted (repeating) | **Missing** | Nothing sent (`examinations/academic-progression.service.ts:1499`, and bulk) | The same, with careful wording |

### Teacher

| # | Workflow | SMS | What happens today | Exactly what is missing |
|---|---|---|---|---|
| 16 | Student absent | **Partial** | `attendance/period-attendance.service.ts:252` creates one SMS per student per day | (a) Excused absences are texted too. (b) No waiting time, so a quick correction does not stop the SMS |
| 17 | Late, repeated absence, corrected attendance | **Missing** | Late and corrected: nothing sent. The repeated-absence alert (`attendance/attendance-absence-threshold.service.ts:281`) emails guardians, but no page calls it and its event has a different shape, so the SMS step ignores it | Decide which matter, then connect them |

### Head of Grade

| # | Workflow | SMS | What happens today | Exactly what is missing |
|---|---|---|---|---|
| 18 | Examination schedule | **Missing** | An examination stores only a start and end date for the whole grade. **There is no timetable by subject**, and creating or activating one tells nobody | An SMS can give the exam period now. Subject dates need a new feature first |
| 19 | Supplementary examination | **Missing** | Authorising it (`examinations/academic-progression.service.ts:917`), with an optional exam date, tells **nobody**. Nor does the outcome (`:1103`) | A notice on any channel for permission, date and outcome |
| 20 | Results published or corrected | **Missing** | Publishing sends in-app and email (`examinations/marks-lock.service.ts:240`). Corrected results do not appear to be announced | SMS saying results are ready, with no marks in it |

### Department Head and Director

| # | Workflow | SMS | What happens today | Exactly what is missing |
|---|---|---|---|---|
| 21 | Department Head announcements | **Missing** | A Department Head has no page or permission to create one | A feature with its own audience (own department) |
| 22 | School announcements | **Missing** | Email and in-app through the worker, to the **wrong audience** (section 2) | Fix the audience first, then an "also send by SMS" option |
| 23 | Emergency notices | **Missing** | No such feature exists | A separate, confirmed action, and a decision on whether it overrides preferences |
| 24 | Parent meetings | **Missing** | In-app only (`academic-ops/leadership-ops.service.ts:3764`), to the first verified guardian. Later status changes tell nobody | SMS to the correct guardians, and notices for changes. There is no whole-school parent meeting feature |

### Guardian and Student

| # | Workflow | SMS | What happens today | Exactly what is missing |
|---|---|---|---|---|
| 25 | Guardian preferences | **Partial** | Guardians choose SMS for attendance and fees | Choices for academic news, and announcements and meetings |
| 26 | Correct guardian number | **Partial** | SMS uses the number on the guardian's own record, reached through the student's verified, active link. Known placeholder numbers are blocked | Numbers are never confirmed with a code. A number changed on the profile page is saved without a server format check (`staff/staff-profile.service.ts:1355`); an invalid one is skipped silently |
| 27 | Student exam and academic notices | **Missing** | Students get some email and in-app notices. No SMS goes to enrolled students | Decide whether students should get SMS at all |

## 2. Faults that affect more than SMS

1. **Announcements reach the wrong people.** The Director's page offers "Staff & Faculty" and "Specific Grade Cohort", but saves neither a role nor a grade (`director-ops/director-ops.service.ts`, `createCircular`). The worker then notifies **any 100 active users, parents and students included** (`worker/src/workers/outbox-poller.worker.ts` ~745). "Public website & parents" notifies nobody. This must be fixed before announcements use SMS.
2. **Manual school-fee payments give the family no confirmation at all** (row 7).
3. **Overdue reminders never go out** (row 10).
4. **Promotion, repeating, supplementary exams and rejected clearances are silent** (rows 2, 14, 15, 19).
5. **A meeting notice can go to the wrong guardian.** It takes the first verified link without checking that the link is still active or allows notices.
6. **Fee emails ignore fee access.** New-fee and overdue emails check only that a guardian accepts notices, not that they may see fees. SMS receipts check both.

## 3. Your requirements

| Requirement | Result |
|---|---|
| Real database events | **Met** for the connected workflows. Most workflows create no event |
| No fake notices | **Met.** A receipt SMS needs a verified payment |
| Respect preferences and settings | **Mostly met.** A choice, link or number changed after a message is queued is not checked again before sending |
| No duplicates | **Met** where connected: a unique key in the database, tested with several workers at once |
| Asynchronous | **Met.** About 60 messages a minute, so a message to 1,000 families takes about 17 minutes. Emergency notices would need more |
| SMS never blocks school work | **Met.** Payments, admissions and registrations never call the SMS code |
| Correct guardian for the student | **Met** for receipts and absences. **Not met** for meeting notices and announcements (section 2) |
| Email and SMS retry separately | **Partly met.** Once queued, they are separate: a failed email does not repeat an SMS. But **if an SMS cannot be queued, that event's email is not sent on that attempt either**. I confirmed this with a test. Fix: catch the SMS error separately |
| Preserve existing data | **Met** |

## 4. Live data today (counts only)

- **SMS would reach no guardian today.** Of 13 active students, only 1 has a verified, active guardian link. All 4 guardians prefer email. Four other links are still "Pending".
- 18 invoices are overdue, and none can trigger a reminder automatically.
- All 11 receipted Chapa payments have a receipt event. None of the 4 receipted Telebirr or CBE Birr payments do.
- 11 students are marked promoted. That step sends no notice.
- No parent meetings or supplementary exams are recorded yet.

## 5. Suggested order, if you approve

| Step | Work | Migration |
|---|---|---|
| 3A | Queue fault (section 3), manual payment receipts, excused absences, waiting time, recheck before sending | None expected |
| 3B | Admission: received, correction needed, approved, waitlisted, rejected | None expected |
| 3C | Overdue and upcoming fee reminders | None expected |
| 3D | Registration, section, promotion, repeating, supplementary, results | None expected |
| 3E | Announcement audience, meetings, then SMS for both | To be checked |
| Later | Emergency notices, Department Head announcements, exam timetable by subject | Likely |

Steps 3B to 3E would reuse the same queue, unique keys and switch. No second SMS system is needed.

## 6. Decisions needed

1. Should students get SMS, or guardians only? Suggested: guardians only, plus applicants during admission.
2. Which academic messages are worth an SMS? Suggested: results ready, supplementary exam, promoted or repeating. Section changes by email and in-app only.
3. Fee reminders: how many days before the due date, and how often after it? Suggested: 3 days before, then once a week, at most 3 times.
4. Absence: how long to wait before texting? Suggested: 30 minutes, unexcused only.
5. May an emergency notice reach guardians who did not choose SMS? Suggested: yes, sent only by the Director after a confirmation.

## 7. How this was checked

- Read the code behind each workflow and the pages that call it.
- Ran the 14 worker SMS tests on a temporary local database with a fake provider: all passed.
- Ran a temporary test for the queue fault: with a working SMS table the email was sent; with a failing one it was not.
- Read counts from the live database in a read-only transaction.
- Not done: I did not click through each workflow in the browser.
