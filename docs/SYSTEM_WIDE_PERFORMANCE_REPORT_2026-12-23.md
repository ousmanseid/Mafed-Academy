# System-wide performance pass — 23 December 2026

## Result

Returning to a page is now close to instant for most screens (median 433 ms before, 40 ms after), the slowest API reads are 30–40% faster, and saves make far fewer database trips. **Not every target is met.** First load, browser reload and uncached API reads are still above target, mainly because the API and the database are far apart (see "The remaining limit").

Nothing was committed or pushed. Production Neon was not touched.

| Measure (p50 / p95 / p99, ms) | Before | After | Target |
|---|---|---|---|
| Read endpoints, 100 ms simulated database delay | 353 / 1135 / 1813 | 330 / 787 / 1052 | 300 |
| Read endpoints, no delay | 35 / 358 / 876 | 26 / 260 / 543 | 300 |
| Opening a page the first time (menu click) | 590 / 2261 / 3846 | 480 / 1623 / 1886 | – |
| Returning to a page (menu click) | 433 / 1741 / 3178 | 40 / 786 / 1240 | 200 |
| First load of a role's home | 3274 / 5212 / 5212 | 3116 / 6814 / 6814 | 500 |
| Browser reload of a role's home | 1238 / 3407 / 3407 | 739 / 4170 / 4170 | 500 |

How this was measured: old and new builds side by side on the local copy of the database, with 100 ms of simulated delay per database trip. Browser times come from a headless browser clicking every menu item of 14 signed-in roles once, twice over, leaving each page as soon as it settles. That is faster than a person clicks, so it shows the worst case. Both builds shared one busy computer, so single figures can vary by several hundred milliseconds; the first-load and reload rows show no reliable change.

At a normal clicking pace (0.7 s per page), the Registrar's slowest return visit dropped from 2,358 ms to 711 ms.

With 50 simulated users: 17.6 → 19.6 requests per second, p95 4,885 → 3,300 ms, no errors in either.

## The 15 roles

The system has **15 roles, not 16**. Auditor was retired in migration 046. There is no separate Head of School role: its functions belong to Admin, School Director, Head of Grade and Registrar.

## What was causing the delays

1. **One database trip after another.** Requests asked the database a question, waited, then asked the next. They now ask together where the answers do not depend on each other, and write in batches.
2. **Saves reloaded everything before confirming.** Most now confirm as soon as the server accepts them and refresh the list behind.
3. **Pages forgot what they had just shown.** Moving between areas, a live update, or even the app's own page-speed telemetry threw away data that was still loading. Last-known data is now shown at once and checked with the server. A save still removes the old values for its area.
4. **Long tables froze the page.** Up to 900 rows were drawn in one step. The first 40 now appear at once and the rest follow, giving way to clicks.
5. **Typing one mark redrew the whole class.** Only that student's row is redrawn now.

## Saves with the largest gains (database trips)

| Action | Before | After |
|---|---|---|
| Re-save attendance for 150 students | 191 | 10 |
| Evaluate progression for 900 students | failed with an error | succeeds in 17.6 |
| Forward a section's results | 43 | 23 |
| Submit marks | 37.6 | 21.6 |
| Direct student registration | 109 | 72 |
| Import 3 students from Excel | 138 | 95 |
| Record a manual payment | 50 | 32.5 |
| Request a refund | 17–23 | 9.5 |
| Create a support ticket | 24 | 6 |
| Record a hiring decision | 56 | 27–34 |

No clear gain: grading, lesson creation, attendance correction, teacher assignment, disciplinary case creation, vacancy creation, shortlisting, contract sending, teacher registration, refund processing, account deletion, sign-in.

## Completion matrix

"Found" counts come from an automated scan of the source. The buttons were **not each pressed by hand**; their save behaviour was changed through shared code and the pages listed. "Shared" means the common data store, page cache and menu that every signed-in role uses.

### Pages, displays and controls

| Role | Dashboard | Pages inspected | Pages changed | Tables found | Information displays improved | Buttons found | Forms / writes found | Search and filters improved |
|---|---|---|---|---|---|---|---|---|
| Super Admin | `/admin/super` | 14 | 6 own (home, audit trail ×2, emails, roles, sessions) + shared | 14 | User list, audit trail, email log, roles, sessions | 109 | 12 / 37 | User search: a slow earlier answer can no longer replace the current one |
| Admin | `/admin` | 10 | 1 own (timetables) + shared | 6 | Announcements, calendar, facilities, sections, subjects (admin store) | 43 | 7 / 28 | Section picker |
| School Director | `/director` | 12 | Shared store | 9 | Overview, appeals, requests, analytics, faculty | 111 | 19 / 50 | Unchanged |
| Registrar | `/registrar` | 13 | 10 own + shared | 30 | Students, ID cards, progression, results, transcripts, sections, enrollments | 287 | 20 / 66 | Student search; section and grade pickers |
| Admission Officer | `/admissions/portal` | 11 | 8 own + shared | 6 | Applicants, documents, decisions, transfers, campaigns, inquiries | 101 | 7 / 43 | Applicant and inquiry search |
| HR Officer | `/hr` | 10 | Shared store | 6 | Employees, contracts, candidates, leaves, vacancies | 99 | 11 / 56 | Unchanged |
| Accountant (Finance) | `/finance` | 10 | 6 own (home, invoices, payments, receipts, reports, tariffs) + shared | 17 | Payments, receipts, tariffs, invoices, reports | 131 | 21 / 41 | Year and grade filters reuse their lists for a minute |
| Teacher | `/teacher` | 10 | 2 own (gradebook, students) + shared | 8 | Gradebook, student list, year results, attendance | 88 | 11 / 45 | Section and subject pickers |
| Department Head | `/teacher/department` | 8 | Shared store + results tables | 7 | Faculty, moderation, analytics, timetables, year results | 42 | 5 / 11 | Assignment picker |
| Head of Grade | `/teacher/grade` | 9 | Shared store + results tables | 7 | Year results, attendance, sections, timetable | 47 | 6 / 20 | Section filter |
| Student | `/student` | 11 | 1 own (requests) + results views | 12 | Semester results, year results, course list, timetable | 118 | 12 / 40 | Year and semester pickers |
| Parent/Guardian | `/parent` | 11 | 2 own (timetable, notifications) + results views | 15 | Children, results, timetable, attendance | 112 | 15 / 39 | Child switcher (answers are kept per child) |
| Public Visitor/Applicant | `/ and /applicant` | 17 | None in the web app | 2 | Unchanged | 129 | 19 / 51 | Unchanged |
| IT Support Officer | `/it-support` | 10 | Shared store | 6 | Tickets, workstations, software, hardware | 50 | 9 / 33 | Unchanged |
| School Board | `/board` | 10 | Shared store | 3 | Academics, fiduciary, governance, policies | 47 | 6 / 25 | Unchanged |

Shared by all roles: `/dashboard`, `/messages`, `/profile` (Messages and Profile improved).

### API and database

| Role | Read endpoints timed | Database queries run by them | API before p50 / p95 / p99 | API after p50 / p95 / p99 | Endpoints with ≥2 fewer trips | Under 300 ms |
|---|---|---|---|---|---|---|
| Super Admin | 119 | 285 | 385 / 1221 / 1803 | 348 / 734 / 927 | 15 | 43 |
| Admin | 103 | 267 | 350 / 1185 / 1392 | 333 / 735 / 900 | 23 | 45 |
| School Director | 122 | 284 | 357 / 1272 / 2028 | 331 / 729 / 922 | 24 | 50 |
| Registrar | 78 | 193 | 361 / 1304 / 1657 | 332 / 880 / 1163 | 14 | 35 |
| Admission Officer | 44 | 77 | 244 / 680 / 767 | 247 / 769 / 885 | 5 | 25 |
| HR Officer | 50 | 75 | 272 / 700 / 973 | 268 / 409 / 441 | 4 | 30 |
| Accountant (Finance) | 61 | 122 | 352 / 945 / 1145 | 258 / 686 / 1433 | 12 | 35 |
| Teacher | 61 | 182 | 365 / 1053 / 1895 | 317 / 812 / 1070 | 10 | 27 |
| Department Head | 75 | 248 | 446 / 1197 / 2454 | 355 / 902 / 1053 | 26 | 32 |
| Head of Grade | 76 | 233 | 411 / 1262 / 2026 | 372 / 911 / 1052 | 21 | 29 |
| Student | 51 | 150 | 345 / 1601 / 1775 | 370 / 1021 / 1046 | 8 | 23 |
| Parent/Guardian | 55 | 154 | 350 / 1232 / 2064 | 360 / 898 / 1154 | 14 | 25 |
| IT Support Officer | 46 | 70 | 288 / 615 / 839 | 256 / 426 / 544 | 4 | 28 |
| School Board | 41 | 73 | 221 / 755 / 766 | 256 / 530 / 1385 | 1 | 22 |

Reads only, using requests each role is allowed to make. Differences of one trip are normal variation. No index was added in this pass: the delay was the number of trips, not slow queries.

### Browser times (p50 / p95, ms)

| Role | First open, old | First open, new | Return visit, old | Return visit, new |
|---|---|---|---|---|
| Super Admin | 64 / 3542 | 58 / 1086 | 42 / 1741 | 29 / 720 |
| Admin | 68 / 1588 | 72 / 1996 | 40 / 780 | 41 / 892 |
| School Director | 471 / 1126 | 485 / 1444 | 35 / 544 | 36 / 492 |
| Registrar | 81 / 4611 | 401 / 1765 | 626 / 3822 | 106 / 1845 |
| Admission Officer | 510 / 903 | 492 / 930 | 452 / 648 | 86 / 844 |
| HR Officer | 507 / 1010 | 534 / 793 | 30 / 751 | 27 / 77 |
| Accountant (Finance) | 857 / 2067 | 780 / 1886 | 463 / 1650 | 172 / 1240 |
| Teacher | 912 / 2192 | 704 / 1623 | 659 / 2465 | 48 / 180 |
| Department Head | 1009 / 2340 | 745 / 1642 | 840 / 2633 | 61 / 926 |
| Head of Grade | 919 / 3846 | 532 / 1668 | 826 / 2587 | 45 / 786 |
| Student | 166 / 1723 | 171 / 990 | 107 / 1955 | 36 / 542 |
| Parent/Guardian | 638 / 2518 | 443 / 1260 | 74 / 1965 | 58 / 779 |
| IT Support Officer | 441 / 649 | 452 / 943 | 37 / 669 | 23 / 500 |
| School Board | 27 / 707 | 36 / 466 | 38 / 439 | 21 / 32 |

### Remaining issues by role

| Role | What remains |
|---|---|
| Super Admin | AI assistant settings and the audit trail still wait up to ~0.7 s on a quick revisit |
| Admin | Revisits were already fast; slowest (audit, timetables) ~0.7–0.9 s, no clear gain |
| School Director | First opens did not get faster in the browser; tariff and refund approvals always read fresh amounts |
| Registrar | Progression sends 1.6 MB and the student list ~650 KB: both need server-side paging |
| Admission Officer | Smallest gain of all roles. The last fix (empty lists, inquiries) is tested but was made after the browser timing |
| HR Officer | Creating a vacancy, shortlisting and sending a contract showed no clear gain |
| Accountant (Finance) | Invoices, ledgers and refunds always read amounts from the server, so revisits take 0.4–1.2 s |
| Teacher | Grading, lesson creation and attendance correction showed no gain |
| Department Head | Faculty and moderation each send ~0.5 MB; assigning a teacher showed no gain |
| Head of Grade | Timetable and attendance revisits still ~0.6–0.8 s |
| Student | Fees always read fresh (~0.5 s) |
| Parent/Guardian | Fees always read fresh (~0.8 s) |
| Public Visitor/Applicant | Pages were inventoried but NOT timed in a browser; no page change was made. Applying for a job makes fewer database trips |
| IT Support Officer | Password-reset directory loads 200 people (~0.5 s) |
| School Board | None found in this pass |

## The remaining limit

A database trip from Addis Ababa to the current Neon region (US East) takes about 370 ms, and each request needs one just to check the session. An uncached request therefore cannot finish within 300 ms, whatever the code does. Running the API in the same region as the database removes most of that wait. This is a hosting decision.

A smaller option is to remember a session check for a few seconds. It saves one trip per request, but a revoked session would keep working for those seconds, so it was not done.

## Behaviour changes to know about

- Many notifications and emails now go out just after the reply instead of before it. If one fails, the person saving no longer sees it in that reply.
- Forwarding a section approves four mark sheets at a time. If one fails, up to three others may already be approved.
- Policy and AI assistant settings check every field before saving any of them.
- A list row can show its old status for about a second after a save.
- The gradebook opens with the last seen marks **locked** until the server confirms them.

## Fixed along the way

- Students and guardians got a server error when opening message contacts.
- Some pages said "nothing here" while still loading.
- An older, slower search answer could replace a newer one (user list, contact inquiries).

## Found, not fixed

- **Fixed after this report:** two payments posted to the same fee at the same moment could lose one update. Payments, refunds and discounts now take turns on the invoice (`lockInvoicesTx`), proven by `apps/api/test/integration/payment-allocation.db.spec.ts`.
- Curriculum sync drops Semester 1 registrations when a subject has separate rows for each semester.
- Mapping a subject does not check that the section belongs to the chosen year and grade.
- Four read endpoints return a server error instead of "invalid request" when parameters are missing: component validation, daily attendance, period attendance and student portfolio.
- The optional database integration test file is out of date: 3 of its 17 tests fail on the old code too.

## Checks

Run on the finished code:

- Web tests: 470 passed.
- API tests: 1,334 passed, 17 skipped (they need a separate test database).
- Worker tests: 22 passed.
- Web and API typechecks: clean.

The final Admissions fix (empty lists and contact inquiries) was made after the browser timing, so its effect on speed was not measured.

The web app has no ESLint configuration, so it was not linted.
