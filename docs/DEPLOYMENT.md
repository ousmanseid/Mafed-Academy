# Mafed Academy on a server

How to put Mafed on a server at Oracle (free) or AletCloud (paid), update it, go back, back it up and repair it.
What has been tested and what has not is in [deployment-readiness-report-2026-12-29.md](deployment-readiness-report-2026-12-29.md).

Commands in boxes marked **server** are typed on the server. Those marked **school computer** are typed in PowerShell.

## 1. How it fits together

```
Internet ──443──> Caddy (HTTPS) ──> web (Next.js) ──> api (NestJS) ──> hosted PostgreSQL (Neon)
                                                       │    └──> clamav (virus check of uploads)
                                                       └──> /opt/mafed/data/uploads (uploaded files)
                                    worker (e-mail, SMS) ──> the same database
```

- Only Caddy can be reached from the internet. The API has no public port.
- **Uploaded files are on the server's disk.** Mafed does not use Supabase; there is no Supabase code in the project.
- Redis is not needed: nothing important uses it.
- Run only **one** API. Parts of it remember data in memory, so two of them would show different data.

| File | What it is |
|---|---|
| `Dockerfile` | builds the images `api`, `worker`, `web` and `migrate` |
| `deploy/compose.yml` | the services of the server |
| `deploy/Caddyfile` | HTTPS and the closed paths |
| `deploy/mafed.sh` | the command `mafed` for everything below |
| `deploy/setup-server.sh` | prepares a new Ubuntu server |
| `.env.production.example` | every setting, with an explanation and without values |

On the server:

| Folder | Content |
|---|---|
| `/opt/mafed/app` | the code from Git |
| `/opt/mafed/config/production.env` | the settings and secrets (only root can read it) |
| `/opt/mafed/data/uploads` | uploaded files |
| `/opt/mafed/data/backups` | backups |
| `/opt/mafed/state` | which version runs, and the list of deployments |

## 2. Decide first

1. **Database.** Since 2026-12-29, 13:30 the real data is in the Neon database **`mafed_academy`** (us-east-2, Ohio).
   **Plan: on moving day it goes onto the server itself** (`DATABASE_ON_SERVER=yes`, section 14). Neon's free plan stops
   after 100 computing hours a month and Mafed needs about 180, and one question to Ohio takes about 185 ms.
   Neon then stays untouched as a safety copy. Two older ones must not be used: `neondb` on Neon, and the local copy on
   the school computer.
2. **Place. Plan: Oracle "Always Free", home region Germany Central (Frankfurt).** Measured from the school's computer on
   2026-12-29: Marseille 81 ms, Frankfurt 95 ms, Ashburn 162 ms. Frankfurt has three data centres, so there are more
   chances for a free machine. The home region cannot be changed later.
   A paid virtual server at AletCloud in Addis Ababa is possible too; their "App hosting" is not (files are deleted at
   every restart). The Azure student server is only for the demo ([AZURE_DEMO.md](AZURE_DEMO.md)).
3. **Copies away from the server** (section 11) are a must with the database on the server: without them everything is
   lost together with it.
4. **Payments.** Leave the Chapa keys empty. Mafed accepts only test keys, and a test payment marks a fee as paid
   without real money.

## 3. Make the server

### At AletCloud

Prices were read on aletcloud.com on 2026-12-29; check them before you pay.

| Part | ETB a month |
|---|---|
| Pro: 2 processors, 4 GB memory, 30 GB disk | 4,500 |
| Public IPv4 address | 300 |
| 10 GB more disk | 1,000 |
| **Together** | **5,800** |

They charge by the minute, and the wallet must hold the cost of one day before a server can be made (about 195 ETB for
this one). Deleting the server ends the cost, so a short rehearsal is cheap. Ultra (8 GB memory, 40 GB disk) costs 8,000.
Mafed used about 1.3 GB when it was quiet. Building it with 4 GB has not been tried; the setup adds 4 GB of slower
memory on the disk for that. If it is too small, change the plan to Ultra. That needs one restart.

1. **Make a key on your computer** (PowerShell) and choose a passphrase:

   ```powershell
   ssh-keygen -t ed25519 -f $HOME\.ssh\mafed_server
   ```

   Then show the public part, which is the one to copy. Never share the file without `.pub`:

   ```powershell
   Get-Content $HOME\.ssh\mafed_server.pub
   ```

2. Add money to the wallet.
3. **VPS > Create**
   - Plan: **Pro**
   - Image: **Ubuntu 24.04**, the server image and not the desktop one
   - Login user: `mafed`
   - Sign-in: **SSH public key**, and paste the line from step 1
   - Extra disk: 10 GB
   - Public IPv4 address: **yes**
4. Note the address and sign in: `ssh -i $HOME\.ssh\mafed_server mafed@SERVER_ADDRESS`
5. If AletCloud shows a firewall for the server, allow TCP 22, 80 and 443 and UDP 443, and nothing else.
6. Turn on their automatic backups as a second safety. They do not replace the backups of section 11, because they stay
   at the same company.

### At Oracle (the free alternative)

1. Create the account and choose the home region.
2. **Compute > Instances > Create instance**
   - Image: **Ubuntu 24.04**
   - Shape: **VM.Standard.A1.Flex** (ARM), 2 OCPU and 12 GB memory
   - Boot volume: 100 GB
   - Networking: give it a public IPv4 address
   - SSH keys: save the private key in a safe place
3. "Out of capacity" means that Oracle has no free machine at that moment. Try another availability domain or try later.
   Free capacity is not guaranteed.
4. Make the address permanent: **Networking > Reserved public IPs**, then assign it to the server.
5. **Networking > Virtual cloud network > Security list**, ingress rules:

   | Source | Protocol | Port |
   |---|---|---|
   | your own address `/32` | TCP | 22 |
   | `0.0.0.0/0` | TCP | 80 |
   | `0.0.0.0/0` | TCP | 443 |
   | `0.0.0.0/0` | UDP | 443 |

   Change the existing rule for port 22, which is open to everyone.
6. Mafed needs about 1.5 GB of memory when it is quiet, and more while a new version is built. A server with 8 GB is
   enough; 1 GB (the small free AMD machine) is not.
7. Oracle may take back a free server that is almost unused for 7 days. A paid account ("Pay As You Go") that stays
   inside the free limits is not affected in the same way; check Oracle's present rules.

## 4. Prepare the server

**Server** (sign in with `ssh -i YOUR_KEY USER@SERVER_ADDRESS`; the user is `mafed` at AletCloud and `ubuntu` at Oracle):

The code is in a private GitHub repository. Make a key that can only read it:

```bash
sudo ssh-keygen -t ed25519 -N "" -f /root/.ssh/id_ed25519
sudo cat /root/.ssh/id_ed25519.pub
```

Add the printed line in GitHub: **repository > Settings > Deploy keys**, without write access. Then:

```bash
sudo mkdir -p /opt/mafed
sudo git clone -b develop git@github.com:ousmanseid/Mafed-Academy.git /opt/mafed/app
sudo bash /opt/mafed/app/deploy/setup-server.sh
sudo mafed init
```

`setup-server.sh` installs Docker, opens ports 80 and 443, allows SSH only with keys, installs security updates
automatically, and starts the daily backup (01:30) and the checks (every 5 minutes). It can be run again.
Before you close the window, open a second one and check that you can still sign in. If you cannot, use the web terminal
in the AletCloud console.

**Copy `BACKUP_ENCRYPTION_KEY` to a safe place away from the server.** Without it no backup can ever be opened.

```bash
sudo grep ^BACKUP_ENCRYPTION_KEY= /opt/mafed/config/production.env
```

## 5. A practice database

**Never practise with the real database:** test entries would become real, and waiting messages would really be sent.

1. In Neon, open the project and make a **branch**, for example `rehearsal`. It is a separate copy; changes in it never
   reach the real data.
2. Copy its two addresses for the database `mafed_academy`: the **pooled** one (with `-pooler`) and the **direct** one.
3. Delete the branch after the move.

## 6. Fill in the settings

**Server:**

```bash
sudo nano /opt/mafed/config/production.env
```

| Setting | Value |
|---|---|
| `SITE_ADDRESS` | the server's public IP address, without `https://` |
| `DATABASE_URL` | pooled address of the **practice branch** first (section 8 changes it), ending in `?sslmode=require&connection_limit=10` |
| `DIRECT_URL` | direct address of the same branch, ending in `?sslmode=require` |
| `BACKUP_ENCRYPTION_PREVIOUS_KEYS` | the `BACKUP_ENCRYPTION_KEY` from `apps/api/.env` on the school computer |
| `SMTP_USER`, `SMTP_PASS` | the school's Gmail address and its app password. **For the rehearsal a wrong password** |
| `SMS_API_KEY` | the SMS Ethiopia key. **Leave it empty until section 8** |
| `KELEME_AI_API_KEY` | the Gemini key |
| `BACKUP_REMOTE` | see section 11 |

Type addresses, passwords and keys only into this file, never into a chat or an e-mail.
No quotes and no spaces around `=`. The other secrets are random and already filled in. New secrets are fine: people
only have to sign in again. Then:

```bash
sudo mafed check
```

It prints the name and the server of the database it will open. Compare them with Neon before you go on.

### All settings

- **Public (reach the browser): none.** `NEXT_PUBLIC_API_URL` must not be set on the server.
- **Web:** `API_BASE_URL`, `WEB_TRUSTED_PROXY_HOPS`. Set in `compose.yml`.
- **Set automatically from `SITE_ADDRESS`:** `API_BASE_URL`, `WEB_BASE_URL`, `PUBLIC_WEB_BASE_URL`, `CORS_ALLOWED_ORIGINS`.
- **Set in `compose.yml`:** storage and backup folders, virus scanner, `TRUST_PROXY`, `NODE_ENV`, time zone.
- **Private, in `production.env`:** everything else. The template explains each one.

## 7. Rehearsal

The school keeps working on the old system. The server uses the practice branch.

> **Before you start:** `SMTP_PASS` holds a wrong password and `SMS_API_KEY` is empty. The branch can contain waiting
> messages, and the server would send them a second time.

**School computer:** send the uploaded files. They are not in the database.

```powershell
tar -czf "$env:TEMP\uploads.tgz" -C apps/api/storage/private_uploads .
```

```powershell
scp -i YOUR_KEY "$env:TEMP\uploads.tgz" USER@SERVER_ADDRESS:uploads.tgz
```

**Server:**

```bash
sudo tar -xzf ~/uploads.tgz -C /opt/mafed/data/uploads
sudo chown -R 1000:1000 /opt/mafed/data/uploads
sudo mafed deploy develop
sudo mafed status
```

- The first deployment builds the images, so it takes longest. Later ones reuse most of the work.
- `develop` is right while the work is on that branch. When it is merged into `main`, plain `sudo mafed deploy` uses `main`.
- Uploads are refused for some minutes after the first start, until the virus lists are downloaded.

Check at `https://SERVER_ADDRESS`:

- [ ] the browser shows no certificate warning
- [ ] Director, Registrar, Finance, a teacher, a student and a guardian can sign in
- [ ] numbers of students and payments are the same as at school
- [ ] an existing document opens, and a new one can be uploaded
- [ ] a transcript PDF looks right
- [ ] `sudo mafed backup` and `sudo mafed verify-backup` succeed

Then `sudo mafed stop`.

## 8. Moving day

Choose a quiet evening. The order matters: **only one Mafed may work on the real database at a time.** Two workers could
send a message twice, and two APIs would show old data.

1. Tell everyone that Mafed is closed.
2. **School computer:** stop Mafed with Ctrl+C in its window (web, API and worker). Check that nothing answers:

   ```powershell
   Get-NetTCPConnection -LocalPort 3000,4000 -State Listen -ErrorAction SilentlyContinue
   ```

   It must print nothing.
3. **School computer:** make a last backup. It must end with `OK`.

   ```powershell
   node scripts/backup-database.mjs
   ```

4. **School computer: make sure the old Mafed cannot start again.** In **both** `.env` and `apps/api/.env`, put `#` in
   front of the lines that begin with `DATABASE_URL`, `DIRECT_URL`, `MIGRATION_DATABASE_URL`,
   `AI_READONLY_DATABASE_URL`, `SMTP_PASS` and `SMS_API_KEY`. `pnpm start` then stops with "DATABASE_URL is not set",
   and a worker started alone has no database and no way to send. Keep the files; the backup key in them is still needed.
5. **School computer:** switch off its daily backup, which would only report errors. The server makes backups from now on.

   ```powershell
   Disable-ScheduledTask -TaskName "Mafed Academy daily backup"
   ```

6. Send the uploaded files again, as in section 7. New ones may have been added since the rehearsal.
7. **Server:** in `production.env`, put the two addresses of the **real** database `mafed_academy` (Neon's main branch),
   the real `SMTP_PASS` and the real `SMS_API_KEY`.
8. **Server:**

   ```bash
   sudo mafed check
   sudo mafed backup
   sudo mafed deploy develop
   ```

   `check` must show `mafed_academy` and the address of the main branch, not of the practice branch.
9. Do the checks of section 7 again. Then `sudo mafed test-warning`, and one real SMS to yourself.
10. Tell everyone the new address. Delete the practice branch.

The local database on the school computer stays as a safety copy of 2026-12-29. Do not delete it. It gets no new data.

**Going back to the school computer:** first `sudo mafed stop` on the server, then remove the `#` signs of step 4 and
start Mafed there. The data is the same database, so nothing is lost. Copy back files uploaded on the server:
they are in `/opt/mafed/data/uploads`.

**Working on the program after the move:** use the test copy ([TEST_COPY.md](TEST_COPY.md)). It has made-up people and
its own database, and it does not need the lines from step 4.

## 9. Update Mafed

1. Change the program on the school computer and try it in the [test copy](TEST_COPY.md), never on the real database.
2. Commit, and push to GitHub.
3. **Server:** `sudo mafed deploy develop`

That one command:

1. checks the settings
2. gets the new version and builds it while the old one keeps running
3. shows waiting database changes
4. **stops if a change would remove something**
5. makes a backup before any database change
6. applies the changes
7. starts the new version and waits until every part answers
8. **goes back to the old version by itself** if one does not answer

People notice a short interruption during step 7. Every version keeps the name of its Git commit. The last three stay on
the server. `mafed deploy 1a2b3c4` deploys one exact version.

### Automatic updates from GitHub

`develop` only saves and tests work. **A merge into `main` goes online by itself**, usually within 20 minutes:

1. GitHub tests that version (`.github/workflows/tests.yml`, page **Actions**).
2. The server looks at `main` every 3 minutes (`mafed-update.timer`). It installs the newest version when its tests passed.
   It then does the same as `mafed deploy`: build, start, check, and go back by itself when the new version does not start.
3. The result is e-mailed to SUPER_ADMIN_ALERT_EMAIL.

It does not install by itself: a version whose tests failed, one with **database changes**, one that lacks something that
already runs, one that was refused or rolled back, and changes in guides only.

```
sudo mafed update status     # running version and the last result
sudo mafed update approve    # install the waiting version with its database changes; it makes a backup first
sudo mafed update retry      # try a refused version again
sudo mafed update off        # pause, for example before a presentation; "on" resumes
```

Everyone who can push to `main` can change the real website. Switch it on once per server:

```
sudo git -C /opt/mafed/app remote add origin https://github.com/ousmanseid/Mafed-Academy.git
sudo systemctl enable --now mafed-update.timer
```

This needs a project that everyone can read. If it becomes private, the server needs a key for GitHub first.

### Go back

```bash
sudo mafed rollback
```

This starts the version that ran before. The **database is not changed back**, and no record is lost. That works as long as
database changes only add things. So in a new version only add tables and columns; remove old ones in a later version,
when no running version uses them.

## 10. Database changes

- On the server only `mafed deploy` changes the database, with `prisma migrate deploy`. It never resets anything.
- `sudo mafed migrations` shows what is waiting.
- A change with DROP TABLE, DROP COLUMN, TRUNCATE or DELETE is refused. Read it, make a backup, and only then use
  `sudo ALLOW_DATA_REMOVAL=yes mafed deploy develop`.
- **Never run on the live database:** `prisma migrate dev`, `prisma migrate reset`, `prisma db push`. At present
  `migrate dev` would also remove 7 search indexes, because names in `schema.prisma` differ from the database.
- If a change fails halfway, the old version keeps running. Read the message, then ask for help before trying again.

## 11. Backups

| What | When | Kept |
|---|---|---|
| Database (encrypted) | daily 01:30, and before database changes | last 30 on the server; away from it, all |
| Uploaded files and settings (encrypted) | the same | last 30 on the server; away from it, all |
| Neon's own history | always | depends on the Neon plan |
| Code | every push | GitHub |

**A backup that stays on the server is lost together with the server.** Set up another place, for example Google Drive:

```bash
sudo rclone config
```

Make a destination called `mafed-backup`, put `BACKUP_REMOTE=mafed-backup:mafed-backups` in `production.env`, and run:

```bash
sudo mafed backup
sudo mafed verify-backup
```

Old copies there are never deleted automatically. Look at the space from time to time.

Once a month, open the newest backup with `verify-backup`. Every three months, restore it into an empty database.

### Get everything back on a new server

You need: the backup files, `BACKUP_ENCRYPTION_KEY`, and access to GitHub.

1. Prepare a new server (sections 3 and 4) and a new, empty database in Neon.
2. Get the newest `daily/*.mafedbak` and `files/*.gpg`.
3. Bring back files and settings, and type the key when asked:
   `gpg --decrypt files-DATE.tar.gz.gpg | sudo tar -xz -C /opt/mafed`
4. In `production.env`, put the new `SITE_ADDRESS`, `DATABASE_URL` and `DIRECT_URL`.
5. `sudo rm -f /opt/mafed/state/current /opt/mafed/state/previous`
6. `sudo mafed restore-database FILE.mafedbak`, then `sudo mafed deploy develop`

If only the database is damaged: do steps 4 to 6 with a new empty database. Do not empty the damaged one; it may
still hold something you need.

## 12. Address and domain

Without a domain, Mafed uses a certificate for the IP address. It is valid for 6 days and renews itself, so port 80
must stay open.

When the school has a domain:

1. At the domain company, make an **A record** that points to the server's address. Wait until it works.
2. Put the name in `SITE_ADDRESS` (without `https://`).
3. `sudo mafed check`, then `sudo mafed stop && sudo mafed start`
4. If Chapa is in use, change its callback address to `https://NAME/api/v1/finance/webhooks/chapa`.

No code changes. Links in e-mails sent earlier still show the old address.

## 13. Watch and repair

Every 5 minutes the server checks each service, the database, the website, disk (85 %), memory, processor, and whether
the last backup is older than 30 hours. It restarts a service that hangs, and sends an e-mail to `SUPER_ADMIN_ALERT_EMAIL`.
Test it once with `sudo mafed test-warning`.

These checks run on the server itself. If the whole server is off, no e-mail comes. A free outside service that opens
`https://ADDRESS/api/v1/health/live` every few minutes closes this gap.

| See | Command |
|---|---|
| everything at a glance | `sudo mafed status` |
| messages of a service | `sudo mafed logs api` (or `web`, `worker`, `caddy`, `clamav`) |
| results of the checks | `sudo journalctl -u mafed-monitor --since today` |
| the last backup | `sudo journalctl -u mafed-backup -n 30` |
| list of deployments | `cat /opt/mafed/state/deployments.log` |

| Problem | What to do |
|---|---|
| The site does not open at all | `sudo mafed status`. All healthy? Then check the public address and the firewall (at Oracle: the security list). |
| Certificate warning | `sudo mafed logs caddy`. Port 80 must be open and `SITE_ADDRESS` correct. |
| Pages open, but no data | `sudo mafed logs api`. Usually the database: check in Neon that it is running. |
| No e-mails or SMS | `sudo mafed logs worker`. Check `SMTP_PASS` and `SMS_API_KEY`. |
| "Antivirus scanner is temporarily unavailable" | Wait 5 minutes, then `sudo mafed logs clamav`. |
| Disk is full | `sudo docker system df`, then `sudo docker builder prune`. **Never** `docker system prune --volumes`. |
| Everything is strange | `sudo mafed restart`, then `sudo reboot`. All parts start again by themselves. |

## 14. The database on the server

With `DATABASE_ON_SERVER=yes` PostgreSQL 18 runs next to Mafed. No port is open to the internet. `mafed` makes its password
and addresses itself. Sections 5 to 8 stay the same, with these differences.

**Settings (section 6).** Leave `DATABASE_URL` and `DIRECT_URL` empty and write `DATABASE_ON_SERVER=yes`.
`sudo mafed check` must then show `Database: mafed_academy at database:5432`.

**Rehearsal (section 7), instead of a Neon branch.** Keep e-mail and SMS off as described there. Send the newest backup:

```powershell
scp -i YOUR_KEY (Get-ChildItem "D:\Mafed Backups\*.mafedbak" | Sort-Object LastWriteTime | Select-Object -Last 1).FullName USER@SERVER_ADDRESS:mafed.mafedbak
```

```bash
sudo mafed restore-database ~/mafed.mafedbak
sudo mafed deploy develop
```

It refuses a database that already has tables, and compares every row and the structure afterwards.

**Moving day (section 8).** Do steps 1 to 6. The backup of step 3 is the one that moves. Send it as above. Step 7: only the
real `SMTP_PASS` and `SMS_API_KEY`. Before step 8, replace the data of the rehearsal:

> This deletes the database on the server. Do it **only on moving day**, when it holds nothing but the rehearsal.

```bash
sudo mafed stop
sudo docker rm mafed-database-1
sudo docker volume rm mafed_database
sudo mafed restore-database ~/mafed.mafedbak
```

Then go on with step 8. Compare the number of rows with the last line of `D:\Mafed Backups\backup-log.txt`.

**Afterwards.** Leave `mafed_academy` on Neon untouched until everything has worked for some weeks. It gets no new data. Going
back to the school computer then means: `sudo mafed backup`, take the newest file from
`/opt/mafed/data/backups/daily`, and restore it there; otherwise everything entered since the move is missing.

This uses Mafed's own backup program, not `pg_dump`, so different PostgreSQL versions (16 and 18) are no problem.
