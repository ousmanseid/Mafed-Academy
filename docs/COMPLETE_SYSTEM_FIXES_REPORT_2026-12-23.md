# Complete system fixes: implementation report (23 December 2026)

**Nothing here is deployed or applied to Neon.** All checks ran on local copies of the database.

## Before this can go live

1. Take a Neon backup, then apply migrations 000053, 000054 and 000055. The new code needs them.
2. Regenerate the Prisma client, then rebuild and restart the API, web and worker. The web build now downloads four fonts, so the build machine needs internet access.
3. Set these on the server:
   - `BACKUP_ENCRYPTION_KEY`: a new key, stored somewhere other than the server. A lost key means unreadable backups.
   - `BACKUP_STORAGE_PATH` and `BACKUP_RECOVERY_DATABASE_URL`: the second must be a separate, empty database.
   - `ID_CARD_SIGNING_SECRET`: currently missing.
   - `TRUST_PROXY` and `WEB_TRUSTED_PROXY_HOPS`: these decide whether visitor addresses are recorded correctly.
   - `PUBLIC_WEB_BASE_URL` and the `SMTP_*` settings: needed for newsletter confirmation emails.
   - `CHAPA_WEBHOOK_SECRET`: currently empty.
   - The session, cookie, token and CSRF secrets look like development values. Replace them for production.
4. Reprint ID cards. The QR code format changed, so old cards no longer verify.

## Implemented

| # | Requirement | What was done |
|---|---|---|
| 1 | Unified results | One register per grade and academic year, with Semester 1, Semester 2 and the year as columns. Newest first, older years by filter. Previous-school records are shown separately. |
| 2 | Student results | Preliminary marks removed from the page and the API. Students and guardians see only results the Registrar has published. |
| 3 | Promotion | Select some or all, confirm, then see who succeeded and who did not. "Repeat this grade" creates the next year's enrolment. A year fails if English, Mathematics or the overall average is below 50. |
| 4 | Results report | The Registrar sees every grade; a Head of Grade sees only their own. Filters for year, grade, section, student, subject, semester, result and publication. |
| 5, 17 | Speed | See "Speed" below. |
| 6 | Notifications | Browser alert boxes replaced by the app's own dialogs and messages. |
| 7, 8 | Roster | Redesigned table with a Pass / Fail / Pending column and one Actions menu. It now reaches every student; the old list stopped at the newest 300. |
| 9 | Transcript | Printable, from published results only, marks out of 100, with places for signature and stamp. |
| 10 | Welcome | Typed letter by letter on each role's dashboard; shown at once for people who prefer less motion. |
| 11 | Filters | Shared filter bar on the main lists, with clear and combined filters. |
| 12 | IP address | The visitor's address is read through the proxies and shown readably. |
| 13 | Backups | Encrypted snapshot, history, integrity check and restore test. A full local restore matched all 977,855 rows. |
| 14 | Cryptography | Simulated parts removed. The security page shows real settings without revealing keys. |
| 15 | Website | Invented pass rates removed. News page, newsletter sign-up with email confirmation, Telegram and TikTok links, Terms and Privacy Policy. |
| 16 | Wording | Rule codes, internal IDs and raw status codes removed from the main screens. |

## Database migrations and existing data

| Migration | What it does |
|---|---|
| `000053_backup_metadata` | Adds columns and indexes only |
| `000054_newsletter_subscription` | New table; copies older sign-ups and keeps the originals |
| `000055_academic_result_register` | New register table, linked to every existing enrolment. Deletes nothing. |

Counts were the same before and after on the local copy: 3,612 students, 161,100 marks, 900 published results, 3,608 payments, 902 decisions and 3,612 enrolments. No enrolment was left without a register.

**One change to existing decisions:** 000055 changes a "Pass" that has not been acted on yet to "Fail" when the English average is below 50, to follow the rule in requirement 3.

No old result tables were removed. The register now ties them together. Removing any of them is a separate step, best done after the new version has run on real data.

## Speed

Measured in a real browser on the production build, 14 roles and 158 pages, each opened twice. A 100 ms trip to the database was simulated.

| | Before | Now |
|---|---|---|
| First open of a role's home, median | 3,116 ms | 968 ms |
| First open of a role's home, 95% within | 6,814 ms | 1,568 ms |
| First visit to a page, median / 95% within | not compared | 302 / 940 ms |
| Returning to a page, median / 95% within | 40 ms / not compared | 21 / 264 ms |

No page failed to open. **The first open still misses the 500 ms target.**

Causes found and fixed:

- **Fonts:** every first load waited for Google's font server. The fonts now come with the app.
- **Session check:** each read waited for the sign-in check before starting. Both now run together, and nothing is sent until the check passes. Saves still wait for it.
- **Large lists:** the Registrar's home loaded hundreds of students at once (660 KB). It now loads what it shows (78 KB).
- **Registers list:** about 850 ms, now about 310 ms.
- **Invoice status filter:** about 3.1 s, now about 0.85 s. Old and new answers were identical in 15 comparisons.
- **Finance and fee pages:** started blank on every visit. They now show the last figures at once and refresh from the server.

Two causes outside the code:

- **Distance:** one trip from here to Neon in the US takes about 370 ms, so real times will be slower than the table unless the API runs close to the database.
- **`pgbouncer=true`** made reads at least twice as slow in tests. The value used in production is not known.

## Checks run

- Web: all 94 test files were run. The three tests that failed expected old wording; after updating them, they pass.
- API: 232 finance tests, plus promotion, roster, transcript and database-protection tests on a real local database.
- Browser: main screens for every role area, phone width for the roster and news, the transcript, bulk promotion dialog, withdraw dialog, Terms, and backups page.

## Not done or not verified

- **Reference image:** the roster request mentions one, but none was available. The design follows the written description.
- **YouTube and Instagram:** the configured links only led to those sites' home pages, so they were removed. Add the school's real addresses to `SCHOOL_SOCIAL_URLS` in `apps/web/src/components/landing/social-links.tsx`.
- **Newsletter:** sign-ups are stored, but there is no screen to send a newsletter or list subscribers.
- **Backups:** no automatic schedule and no off-site copy. Uploaded files are not included. Not tried on Neon or a real server.
- **Two-step sign-in** is not offered anywhere.
- **Website claims to confirm:** "1:20 teacher ratio", "10+ years", "100% commitment" and the Ministry accreditation text. The school should also read the Terms and Privacy Policy before publishing.
- **Filters:** application filters for grade, date and document cover the newest 250; the HR candidate list stops at 500.
- **Wording:** some technical terms remain, such as permission codes on the roles page.
- **Not opened in a browser:** ID card and receipt verification pages, and a completed bulk promotion (covered by a database test instead).
