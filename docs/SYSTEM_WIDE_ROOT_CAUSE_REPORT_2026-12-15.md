# Mafed Academy — system-wide root-cause report (2026-12-15)

This report covers inspection and measurement only. No application code was changed for it.
- **Measurements**: taken on the isolated local test database (`mafed_smis_e2e`) against the real Chapa TEST API.
- **Production (Neon)**: read only, inside a READ ONLY transaction.

## 1. Finance — tariffs look "locked" and cannot be deleted

**Production today (read-only):**

| Version | Status | Fee lines | Invoices (all / not cancelled) | Payments |
|---|---|---:|---:|---:|
| 3 | Superseded | 1 | 6 / 6 | 3 |
| 9 | Superseded | 2 | 6 / 0 | 1 |
| 10 | Superseded | 3 | 7 / 1 | 3 |
| 11 | Superseded | 1 | 0 / 0 | 0 |
| 12 | Active | 2 | 1 / 1 | 1 |

**Root causes:**
1. **Delete only works on Draft or Rejected tariffs** (`fee-version.service.ts:345`). A tariff that was ever approved can never be deleted, even with no invoices and no payments. Version 11 is an example: it is unused, but stays forever.
2. **The database blocks deleting any tariff an invoice points to** (`Invoice.feeVersion` and `InvoiceItem.feeItem` are `onDelete: Restrict`). That is correct for audit. But the list shows these historical tariffs next to the live one, with no way to retire them from view.
3. **Superseded and Deactivated tariffs stay in the main list.** Finance sees old tariffs as "locked" records it cannot act on.

**Fix (Stage 1):**
- **Unused tariffs:** Finance can permanently delete any tariff with no invoices, whatever its status. The Active tariff is the exception: it must first be replaced or deactivated, so billing always has one tariff. Delete runs in one transaction with a row lock and a dependency check, plus an audit entry.
- **Used tariffs:** kept, but moved to an "Archive" view and out of every selection and billing path. Invoices and receipts keep their snapshots.

## 2. Chapa — Pay takes seconds before the checkout opens

**Measured.** All runs are real Chapa TEST checkouts, 5 per row, p50:

| Setting | First Pay | Pay again (reuses checkout) | DB queries |
|---|---:|---:|---:|
| Local DB, no network delay | 276 ms | 38 ms | 14 / 9 |
| 30 ms DB round trip, `pgbouncer=true` (production mode) | **5,080 ms** | 1,765 ms | 14 / 9 |
| 30 ms DB round trip, `pgbouncer=false` | 2,459 ms | 743 ms | 14 / 9 |

The Chapa API call itself takes about 250 ms. **Nearly all of the wait is database round trips.**

**Root causes:**
1. **`pgbouncer=true` (added for Neon) wraps every query in extra statements**, multiplying round trips. This halves the time when turned off. It is a production configuration change awaiting your approval since 2026-12-05.
2. **The first checkout makes 14 sequential queries**, several inside row-locked transactions: invoice-number lock, attempt creation, application, tariff and invoice reads. Repeat checkouts still make 9 queries just to return an existing link.
3. **The guardian invoice list takes 1.2–1.8 s** at a 30 ms round trip (7 queries).

**Target:** first Pay at most 1.5 s, and a repeat Pay at most 300 ms, at a 30 ms database round trip. This needs both code changes (batched reads, fewer statements inside the lock, a fast path for reusing an open checkout) and `pgbouncer=false`.

## 3. Teacher marks entry

**Root causes, most severe first:**
1. **Teachers can only fill columns someone else created.** Assessment components (Test, Assignment, Final) must be set up by the Registrar, Admin or Department Head for each exam and subject. When they are missing, the page says "No assessment components configured" and no marks can be entered (`teacher/gradebook/page.tsx:367`).
2. **Saving one column throws away unsaved marks in the others.** Saving reloads the whole grid from the server (`page.tsx:54-61,133`), and there is no "save all".
3. **The class list ignores the semester, but saving checks it.** One student registered only for the other semester makes the whole column fail with `STUDENT_NOT_ENROLLED_IN_COURSE` (`teacher-ops.service.ts:460`, `mark-entry.service.ts:172`).
4. **Blank cells are saved as 0.** A missing mark looks like a real zero, and the "missing marks" error lists internal IDs instead of names.
5. **Submit requires the component maximums to total exactly 100.** Each of Test and Assignment may be set up to 40, so a subject configured as 40 + 40 + 60 can never be submitted.
6. **There is no year or semester selector, and Draft exams can be edited.**

## 4. Approval chain and student results

- **Department Head:** approve and return-with-reason work. The list is scoped to the department, and self-approval is blocked. The list has no academic-year filter.
- **Head of Grade:** approve and return work, scoped to the grade. There is no rank review and no explicit "forward to Registrar" step; approval simply makes the package ready. The list is capped at 250 rows.
- **Registrar:** publish works and refuses incomplete grades. There is no history page.
- **Student and Guardian:** both read `students/me/semester-results`.
  - They show Test, Assignment and Final per subject, plus total, average and one grade rank.
  - Section is missing.
  - The older "academic history" view still returns per-subject ranks and defaults to section ranking. This contradicts the agreed rules.
- **Notifications:** sent at every handover except the following.
  - The teacher is not told when the Head of Grade or Registrar returns marks, or when results are published.
  - The teacher, Department Head and Head of Grade pages do not refresh live.

## 5. Real-time updates

- **One live stream** (`GET /realtime/stream`) sends "refetch" signals per domain.
- **In-memory only:** a second API instance would not receive events from the first. Events are lost during a reconnect.
- **Notifications are stored but never pushed.** The bell badge probably always shows 0: the shell expects `{unreadCount}`, but the API returns a plain list (`authenticated-layout.tsx:449`).
- **Scoping is coarse:**
  - Teachers and heads receive every results event, not just their classes.
  - HR receives only `academics`.
  - The scope is fixed at connect time, so a revoked session keeps its open stream.

## 6. Messaging between actors

- **Not built.** The `Conversation` and `Message` tables exist but no code uses them. There is no participant list, read status, attachments or channel type.
- **What exists instead:** request tickets (parents and students to staff), one-way announcements, and notifications.
- **Security gap:** `POST /communications/notifications/dispatch` lets teachers and several staff roles send free text to any user, with no relationship check.

## 7. Actors and dashboard speed

- **Actor list:** ACT-16 is **Auditor & Inspector**. Keleme AI is not an actor; it is an assistant module inside every dashboard (MOD-14). Department Head (ACT-09) and Head of Grade (ACT-10) use the teacher dashboard with their own desks.
- **Dashboard loading:**
  - Every dashboard is a client page that fetches after login checks finish. Most make 1–4 requests.
  - The student dashboard makes 8 requests and repeats 5 of them every 60 s.
- **Per-request overhead:** every API request runs a session "live check" SQL, even on a cache hit.
- **Known slow endpoints** (earlier reports): `registrar/guardians` (about 950 ms, 12 queries), `superadmin/actors` (about 870 ms), `gradehead/attendance` (about 620 ms), `teacher/overview` (about 600 ms).

## 8. Proposed stages

Each stage is built and tested on the isolated database, reported with measurements, and then waits for your approval before the next.

| Stage | Scope | Size |
|---|---|---|
| 1 | Tariff delete and archive; Chapa checkout speed (code side) | Small |
| 2 | Teacher marks grid (bulk save, blanks, semester roster, component setup); approval-chain gaps; student and guardian result fixes | Medium |
| 3 | Live updates: push notifications, bell count fix, live refresh on teacher/head/HR/director pages, tighter scoping | Medium |
| 4 | Messaging: conversations, participants, read status, attachments, permission rules for all actors, live delivery, UI per dashboard | Large (new module) |
| 5 | System-wide speed pass with before/after measurements for all 16 dashboards, concurrent-user load test | Medium |

**Decisions only you can make:**
- **`pgbouncer=false` on production.** This is the largest single speed gain: it halves checkout time and helps every page. It is a configuration change only.
- **Number of production API instances.** With more than one, live updates and messaging need Redis or Postgres LISTEN/NOTIFY instead of the current in-memory broker.
