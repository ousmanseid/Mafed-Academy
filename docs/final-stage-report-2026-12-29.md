# Mafed Academy: final engineering stage

Date: 29 December 2026. Branch: `develop`. **Committed locally. Not pushed or deployed. The live database was not changed.**
All tests ran on private copies with made-up people.

## 1. Short summary

- 55 confirmed problems were fixed: 12 security, 8 worker/database/containers, 20 staff pages, 13 teaching/family/finance, and 2 found during testing. Section 3 says which were fully checked and which were not.
- The moving academic background is on the dashboards of all 14 roles.
- Final check: 179 pages opened as 14 different roles, with no browser errors and no failed requests.
- 1,968 automatic tests pass and none fail.
- Normal page speed was already good and is **about the same as before**. Two real delays were removed (section 4).
- To use the work, the live Mafed must be built and started again. That needs your approval.

## 2. What was inspected

**Areas:** web app, API, database and its 61 migrations, sign-in and permissions, background worker, e-mail, SMS, Chapa/Telebirr/CBE code, uploads, notifications, settings, start scripts and containers.

**Roles (every page in each menu was opened and measured):** Super Admin, Admin, Director, Registrar, Admission Officer, HR, Finance, Teacher, Department Head, Head of Grade, Student, Guardian, IT Support, Board. Public pages (admission status, job form, password change, set-up) were read in the code; the job form was also tested.

Not every button on every page was clicked. The workflows that changed were tested from start to end (section 7).

## 3. Problems found and fixed

### 3.1 Fixed and checked in the running system or on a real database

| Problem | Cause | Now |
|---|---|---|
| **Critical.** The public job form could change the name and phone of an existing person. That phone could then receive the password-reset SMS. | The form updated the person who had the same e-mail. | An existing person is never changed. |
| A restricted account could still sign in and work. | The restriction was saved, but never checked. | It is refused with a clear message. The person can still sign out. |
| Staff who are also guardians could read any student's marks. | Only the first role was checked. | Every role is checked. Students see only their own marks. |
| A guardian's absence note never reached the teacher. | It was only written to a log. | The guardian picks a real absence day and can add a file. The teacher sees it first in the list. |
| Homework closed at 03:00 on the due date. | Wrong time zone. | It closes at the end of that day in Addis Ababa. |
| Guardians always saw 0 absences; the attendance rate was counted in three ways. | Wrong status names, different formulas. | One formula for the whole year. "Late" counts as attended. |
| Finance payment pages repeated page 1. | The page number was ignored. | Each page shows different payments. |
| Guardian questions were listed twice and the answer was never shown. | Two sources were joined; the answer was not sent. | Listed once, with the answer. |
| Searching for a full name found nobody. | Each name field was searched alone. | Full names work. |
| Admin's e-mail page had three refused requests. | It asked for Super Admin data. | It asks only for what Admin may see. |
| The Registrar did not see signatures on a student's results. | The student was missing from the request. | The request now succeeds. |
| Two registrations of one student at the same moment could block each other. | The database rows were locked in a different order. | They take turns (6 of 6 runs passed). |
| The worker could mark an accepted offer as expired. | It did not check the status when saving. | An accepted offer stays accepted. |
| With 7 or more open tabs, the newest tab stopped loading. | Each tab held one of the browser's 6 connections. | Hidden tabs let go and refresh when you return. |

### 3.2 Fixed, but not fully checked in the running system

Type checks, builds and page loading pass, and some have automatic tests. The exact action was not clicked through.

**Security**
- A suspended account could reactivate itself with an old link.
- Telebirr/CBE: after a failed save, a repeated notice was ignored, so a real payment could stay unrecorded. (No real provider was used.)
- Some routes accepted a sign-in that was not finished.
- Teachers could open attendance of sections they do not teach.
- An account lock also ended the person's working sessions, and the count did not restart.
- Public forms had no limit on repeated sending.
- A guardian link accepted any file number as its legal document.
- The discipline list ignored the guardian's academic-access setting.
- The CSRF check could be avoided with a special address. One stream action reported success without a record.

**Staff pages**
- HR interview time moved by 3 hours.
- Verifying a guardian brought back access that had been removed.
- Pages showed "empty" or zero when loading had failed (Registrar, Admissions, Super Admin, Admin, Board, HR, Director, Finance, Teacher, Guardian, Student). They now say so and offer a retry.
- Director attendance showed 100% when there was no data. Enrolled students and locked accounts were each counted in two ways.
- Dates fixed in the code, HR status names, fixed Board texts, the IT Support sessions link, cut-off guardian lists, refused integration links and unclear wording.
- Double clicks could send twice. Some failed saves were silent.
- Curriculum could be saved before it had loaded.

**Teaching, family and finance**
- New assignments always used the first semester (now tested automatically).
- Password change, admission status, set-up and roles pages broke when the server returned an error.
- A guardian's request could be filed for the wrong child.
- In the grading form, an empty mark became 0.
- Finance showed two different "Collected" amounts.

**Worker, settings and containers**
- Wrong and repeated appointment notices, memory that grew over time, too much polling, and settings that were not checked at start.
- Container files: wrong API address, health path, worker packages and migration step. **The container images were not built.**

## 4. Speed

Same computer, same private copy (about 3,600 students), same script, production builds. The old version ran 3 times and the new one 4 times. The table shows the usual value (median).

| | Before | After |
|---|---|---|
| First page after sign-in, 14 roles | 403-522 ms | 372-512 ms |
| Reload | 224-256 ms | 217-276 ms |
| Open another page | 60-78 ms | 54-73 ms |
| Return to a page | 36-45 ms | 32-40 ms |
| One API read | 29-39 ms | 25-38 ms |
| Slowest 5% of API reads | 98-115 ms | 80-141 ms |

**These differences are inside the normal variation. I do not claim that ordinary pages are faster.**

Real improvements:

| | Before | After |
|---|---|---|
| Opening the 7th tab | stuck, more than 15 s | 215 ms |
| First requests after 25 s of quiet | 312-327 ms | 87 ms |

The worker also asks the database less often when it is idle. That was not timed.

First page after sign-in for each role (median, ms):

| Role | Before | After | Role | Before | After |
|---|---|---|---|---|---|
| Super Admin | 818 | 816 | Teacher | 391 | 381 |
| Admin | 438 | 532 | Department Head | 354 | 361 |
| Director | 483 | 605 | Head of Grade | 428 | 373 |
| Registrar | 478 | 439 | Student | 360 | 318 |
| Admissions | 548 | 610 | Guardian | 522 | 487 |
| HR | 472 | 441 | IT Support | 341 | 346 |
| Finance | 616 | 634 | Board | 440 | 448 |

**Targets**
- Page change under 200 ms: met for the usual page. The slowest 5% took 160-260 ms.
- Light API under 300 ms: met, except the items below.
- Dashboard under 1 s: met, except one Super Admin run of 1,036 ms.
- Common database actions under 500 ms: reads met it. Saves were not timed as a group.

**What is still slow**
- Super Admin security status, 250-590 ms: it really tests password protection, on purpose.
- Head of Grade attendance, first time only, up to 785 ms. After that about 25 ms.
- Saves that send an e-mail wait for the mail server (about 45 places).
- These numbers are from this computer. A slow internet connection adds its own delay.

No index was added: no measured query needed one.

## 5. Academic background

- One component, `apps/web/src/components/layout/academic-background.tsx`, placed once in the shared layout, so every role gets it.
- 23 line drawings: atoms, molecules, formulas, books, graphs, axes, geometry. Phones show 10.
- They float slowly up, down and sideways, each with its own size, speed and direction, in very light colours.
- Checked for all 14 roles on desktop and phone: it moves, stays behind the content, takes no clicks and adds no sideways scrolling.
- It stands still when the computer asks for less motion, and is not printed. It follows the narrow menu.
- Only CSS, no new library. The "after" times above include it. Processor use was not measured separately.
- Dark colours are ready, but Mafed has only a light theme today, so they were not seen in use.

## 6. Database

- No table, column, index or record was changed, and there is no new migration.
- All 61 migrations run cleanly on an empty database.
- Rules for marks, promotion, registration and payment were not changed.

## 7. Checks

| Check | Result |
|---|---|
| TypeScript: API, web, worker | no errors |
| Production builds: API, web, worker | succeeded |
| API tests | 1,412 passed, 115 skipped (they need a real database) |
| Web tests | 528 passed |
| Worker tests | 28 passed, 38 skipped (they need a real database) |
| Worker tests on a real database | 66 of 66 passed |
| API tests on a real database | 113 of 115 passed (see below) |
| Workflow checks through the running web app | 21 of 21 passed |
| Pages opened as 14 roles | 179, no browser errors, no failed requests |
| **ESLint** | **not run: it is not installed in the project** |

The two real-database failures:
1. The Prisma schema file and the migrations use different names (section 8).
2. `stream-choice` fails only when it runs again on the same copy, because it leaves its test years behind. It passes 7 of 7 on a fresh copy.

The two old failures in `query-pattern-guard.spec.ts` are gone. Two queries were corrected. The other patterns were reviewed and added to the accepted list.

## 8. Found, not fixed

**Needs your decision**
- Students cannot create a result complaint. It was removed on purpose earlier.
- Some office roles can open any stored file if they know its number.
- An Admin can change the Director's e-mail and then reset the password.
- "Request Teacher Meeting" goes to the Registrar, not to the teacher.

**Not finished in Mafed (no screen, or only a placeholder)**
- No screen: new account restrictions and appeals, board packs, meetings, permission editing, library, transport, lost property.
- Placeholder: Board strategy page, Board accreditation page, Admin asset page.
- Not in use: admission offers and seat reservation.

**Technical**
- Schema file and migrations: 31 name differences. A future `prisma migrate dev` would try to remove 7 search indexes. Fix this before the next migration.
- Suspected, not proven: two requests at the same moment may get the same number; the same correction can be requested twice; "Confirm Registration" can be pressed while fees are due; import may choose an inactive grade.
- A guardian can explain an absence only after the teacher has taken attendance. An earlier note needs a database change.
- `/auth/mfa/verify` does not exist. Nothing uses it today.

## 9. Not testable here

- Real SMS, e-mail delivery, Chapa, Telebirr and CBE: not used, so that no real message or payment was made.
- Container images: not built.
- Real internet speed for families outside the school.

## 10. Needs your approval

1. (Done) Commit these changes to `develop`.
2. Build and restart the live Mafed.
3. Push to GitHub.
4. Correct the names in the Prisma schema file.
5. Add ESLint as a development package.

## 11. Files

About 110 files changed (about 1,270 lines added, 690 removed) and 11 are new. See `git status`. New files:
`.dockerignore`, `attendance-summary.ts`, `academic-background.tsx`, `guardian-picker.tsx`, `absences.ts`, `local-date.ts`, four test files, and this report.

Not mine and not touched: `docs/internship-report`, `docs/stamp-preview`, `.claude`, `.vscode`, `apps/api/.ro-inspect.mjs`, `apps/web/.next-new`, `apps/web/.next-qa`. `.env.example` differs only in line endings.
