# Is Mafed ready for the server? (2026-12-29)

**The preparation is finished and tested on a practice server. The real server does not exist yet, so Mafed is not yet
proven in production.** Nothing was deployed or pushed, and no real database was changed.

The practice server was a separate Linux machine inside Docker on the school computer. It had its own PostgreSQL 18 in
place of Neon, its own certificate authority in place of Let's Encrypt, and made-up people. Exact instructions are in
[DEPLOYMENT.md](DEPLOYMENT.md).

## What differs from the brief

| Brief | What the project really does |
|---|---|
| Neon holds the important data | This was wrong in the morning and is **right since 13:30** (see below). |
| Files are in Supabase | There is no Supabase in the code. Files are on the disk: 123 files, 245 MB. |
| Redis (in the old setup) | Not needed, so it is left out. |

### The database, state of 2026-12-29 in the afternoon

- **Live: Neon `mafed_academy`** (us-east-2, PostgreSQL 18.7). It was filled today from the school computer.
- Compared read-only after the change: 150 tables and 8,754 rows in both, with the same number in every table.
- The local database is a frozen safety copy. `neondb` on Neon holds older data (7,657 rows) and must not be used.
- The server will use `mafed_academy` itself. On moving day only the uploaded files are copied, and the Mafed at school
  is blocked first ([guide, section 8](DEPLOYMENT.md#8-moving-day)).
- One question to the database takes about 185 ms from the school, compared with 2 ms before. Mafed at school will
  therefore be slower until the move, and it needs the internet.

## Tested, and it works

| Area | Result |
|---|---|
| Images | All four build. API, worker and web run as a normal user, not as root |
| ARM64 | API and worker images built for ARM64; their processor-specific parts load. The web part runs on ARM64 |
| Restore | 1,049,220 made-up rows restored into empty PostgreSQL 18, every row compared. A second try was refused |
| Real backup | The backup of 2026-12-28 restored into a temporary PostgreSQL 18: all 8,837 rows matched. The copy was deleted |
| First deployment | Backup, 3 database changes, start and check, with one command |
| HTTPS | Certificate for an IP address; `http://` goes to `https://`; settings for a domain are valid |
| Closed doors | API has no public port; health details, measurements, image converter, writes to pages and websockets refused |
| Sign-in and rights | Sign-in, secure cookie, 401 without sign-in, 403 for a student on Director data, CSRF, CORS |
| Uploads | A clean file is accepted. The scanner finds the standard test virus. With the scanner off, uploads are refused |
| Missing certificate | Noticed by the checks; the proxy was restarted and got a new one |
| Payment notice | A false Telebirr notice is refused |
| Crash | API and worker killed: both came back by themselves |
| Hang | A frozen worker was noticed and restarted by the checks |
| Orderly stop | API, web and worker stop in under half a second |
| Server restart | Everything healthy again in 57 seconds, without a command |
| Database away | Works again by itself when the database returns |
| Bad version | Did not start: the old version came back by itself |
| Dangerous change | A change that removes a column was refused |
| Rollback | One command; the site answered afterwards |
| Backup away from the server | Files and settings identical; all 1,050,802 rows matched after recovery; a wrong key is refused |
| Server setup script | Ran twice on a clean Ubuntu 24.04 (firewall and system services were stand-ins) |
| Memory | All services together about 1.3 GB when quiet |
| Tests | Web 528, worker 28, and API storage and sign-in 54 pass; 38 worker tests need a database and were skipped |

## Problems found and corrected

1. The old container setup could not build, and it used Node 20, which is no longer supported.
2. `.dockerignore` removed part of the API's own code from the images.
3. The old proxy had a fixed domain and no real certificate.
4. The worker had no sign of life; a frozen worker would have been silent.
5. The practice runs found four mistakes in my new scripts, all corrected: a first backup that stopped without a
   message, a backup check that could not read its file, a setup step that stopped too early, and the checks starting
   Mafed again after a deliberate stop.
6. The proxy Caddy 2.10.2 crashed once while asking for a certificate, and would have stayed without one. It did not
   happen in six more tries. The setup now uses 2.11.9, and the checks restart the proxy when the site does not answer.

Removed because the new files replace them: `apps/api/Dockerfile`, `apps/web/Dockerfile`, `apps/worker/Dockerfile` and
`docker/caddy/Caddyfile`. They are still in Git.

## Not tested

- Anything at Oracle: the machine, its network and its free capacity.
- A real Let's Encrypt certificate, and a real Neon connection from the server.
- Building the web part on ARM64. The emulated build was too slow, so I stopped it. On the server it is a normal build.
- Real e-mail, SMS, Chapa payments and Keleme from the server. Only their settings were checked.
- The copy to Google Drive or another outside place (a folder took its place), and the warning e-mail.
- The exact steps of moving day, including the practice branch in Neon.
- Many people using it at the same time on the real machine.

## Open risks

1. **Next.js.** Updated to 14.2.35, the last release of version 14. Holes found in 2026 are fixed only in versions 15 and
   16. The proxy closes the ways in that Mafed does not need (picture converter, connection upgrades), but a move to a
   supported version is still needed. It is a larger change with its own test round.
2. **Payments.** Mafed accepts only Chapa test keys. Leave them empty on the server: a test payment marks a fee as paid
   without money.
3. **Neon's free plan is too small, and this counts from today.** While Mafed runs, the worker keeps the database awake:
   about 180 computing hours a month without a break. The free plan includes 100; after that the database stops. The paid plan would cost roughly 19 dollars a month at the smallest size.
4. **Four older documents have no file** on the school computer: 96 of 100 are there.
5. **The daily backup of 2026-12-28, 21:48 failed** because Docker was off. A new backup was made today at 12:37 (8,754
   rows) and opened successfully.
6. Names in `schema.prisma` differ from the database. The server's way of changing the database is not affected.

## What only you can do

| # | Step | Kind |
|---|---|---|
| 1 | Allow the commit of these files | done 2026-12-29 |
| 2 | Allow the push to GitHub (the server gets the code there) | approval |
| 3 | Chosen: Oracle Always Free in Frankfurt, with the database on the server | done 2026-12-29 |
| 4 | Make the Oracle account (card, password, phone code) | account |
| 5 | Add the server's read-only key in GitHub | account |
| 6 | Enter the Gmail app password, SMS key and Gemini key on the server | secrets |
| 7 | Keep `BACKUP_ENCRYPTION_KEY` in a safe place away from the server | secret |
| 8 | Connect a place for backups away from the server | account |
| 9 | Choose the evening for the real move; stop and block Mafed at school (guide, section 8) | decision |
| 10 | Allow the larger update to Next.js 15 or 16 | approval |
| 11 | Later: domain, and live payments with Chapa's keys | decision, approval |
