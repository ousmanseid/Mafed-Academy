# Mafed demo on Azure for Students

A Mafed for testing and presenting, with **made-up people only**. The real Mafed and its Neon database are not touched.
For the real school see [DEPLOYMENT.md](DEPLOYMENT.md).

- Type passwords and database addresses only where a step says so. Never send them in a chat.
- **Never enter the address of the real database (`mafed_academy`) here.**
- `SERVER_ADDRESS` below means the public IP address of your server, for example `20.10.30.40`.
- **PC** means PowerShell on your own computer. **SERVER** means the window that is connected to the server.

## The demo that runs since 2026-12-29

| | |
|---|---|
| Address | https://20.219.8.171 (permanent while the server exists) |
| Azure | subscription Azure for Students, resource group `mafed-test`, server `mafed-test`, Central India |
| Size | Standard_B2als_v2: 2 processors, 4 GB memory, 64 GB disk |
| Version | `9bff48baeb`: `c500c12` with Next.js 14.2.35 and the database on the server, a test version that is not in GitHub |
| Database | on the server itself (`DATABASE_ON_SERVER=yes`), not Neon |
| E-mail, SMS, payments, assistant | off |
| Sign-ins | `D:\Mafed Demo\sign-ins.txt` (not the password in TEST_COPY.md) |
| Server key | `C:\Users\ousma\.ssh\mafed_azure` |

Checked: build with 4 GB, valid certificate, sign-in of six roles, closed ports, a backup, a restart, an update from
`c500c12`, and the move of its database into the new setup (928 rows compared).
SSH is allowed only from the internet address the computer had that day. When it changes, correct the rule
`ssh-this-computer` in Azure > mafed-test-nsg.

It was installed without parts 3 and 5 below: the code was copied from the computer, and the database is on the server.
Use the parts below only to make another one by hand. Part 10 (saving credit) is valid for the running demo.

## The real Mafed since 2026-12-29 21:05

> **https://20.219.8.171 is the real Mafed now.** All new work is entered there. The old Mafed at school and the database on
> Neon are safety copies from that evening and get no new data. Do not start the old one.

- Moved: backup `mafed-2026-12-29_204609.mafedbak` (8758 rows, all compared) and 123 uploaded files.
- School computer: six lines in `.env` and in `apps/api/.env` are switched off with `#`; the daily backup task is disabled.
- E-mail works (Gmail, port 587). SMS is on, but the SMS Ethiopia test account reaches only verified numbers. Chapa: see below.
- Website open to everyone; SSH only from this computer's address (rule `ssh-this-computer`).
- **Do not delete the group `mafed-test` and do not stop the server.** The credit ends about March 2027: renew or move before.
- Backups every night at 01:30 on the server. The school computer copies them every day at 10:00, or when it is next on, to
  `D:\Mafed Backups\server` (task "Mafed Academy server backup copy", `scripts/fetch-server-backups.mjs`). Results are in
  `copy-log.txt` there. After 3 days without a copy a window warns. Nothing is ever deleted there.
- `backup-key.txt` in that folder opens these backups. Keep a second copy of it elsewhere, for example on a USB stick.
  The key in `apps/api/.env` is refused by the server as too simple; it opens only the backups made at school.
- The copy needs the rule `ssh-this-computer`. When the internet address of the school changes, it must be corrected.
- The made-up demo is kept in the volume `mafed_database_demo`, `/opt/mafed/data/uploads-demo` and `D:\Mafed Demo`.

The table above and part 10 below describe the time before the move.

## Chapa's test mode on the real Mafed

Switched on by the owner on 2026-12-29 for presenting. **Pretend payments are recorded like real ones**: fees show as paid,
receipts get real numbers, and families may get messages, but no money arrives. Finance corrects each one under
Refunds & Adjustments. On the school computer: `D:\r on`, `D:\r off`, `D:\r list` (all online payments since then). They run
`deploy/chapa-test.sh`, a copy of which is `/opt/mafed/chapa-test.sh`. Switch it off, and correct what the list shows, before
families pay for real.

## The public demo with Chapa's test mode

A second Mafed on the same server, with made-up people only: **https://mafed-academy-demo.centralindia.cloudapp.azure.com**.
Every page has a yellow bar. It has its own database (`mafed_database_demo`), files, secrets and sign-ins
(`D:\Mafed Demo\sign-ins.txt`). It shares only the front door (Caddy) and the program images with the real Mafed.

- **Never enter real students or real payments here.**
- E-mail, SMS, the assistant and uploads are off. Only Chapa TEST keys are accepted.
- Settings: `/opt/mafed-demo/demo.env`. The name is a DNS label of the server's public address in Azure (free).
- It may use at most 1 processor per part and is stopped first when memory runs out.

On the server, in `/opt/mafed/app`:

```
sudo bash deploy/demo/demo.sh status
sudo bash deploy/demo/demo.sh start    # after an update of the real Mafed: the same version for the demo
sudo bash deploy/demo/demo.sh close    # off the internet; "open" shows it again
sudo bash deploy/demo/demo.sh stop     # saves memory; do "close" first
```

`open` and `close` restart the front door, so the real website is away for a few seconds.
A new Chapa test key: save it with `D:\c`, then send it to the demo with `D:\s` on the school computer.

To test a payment: sign in as a parent, **Tuition & Fees**, **Pay now**, **Pay with Chapa**, number `0900123456`.

## Part 1. Credit

1. Sign in at portal.azure.com with the university account.
2. Search for **Subscriptions**. **Azure for Students** must be there with the status **Active**. If not, stop here.

## Part 2. Make the server

1. Search for **Virtual machines** > **Create** > **Virtual machine**.

   | Field | Choice |
   |---|---|
   | Subscription | Azure for Students |
   | Resource group | Create new: `mafed-test` |
   | Virtual machine name | `mafed-test` |
   | Region | One in Europe, if the list allows it |
   | Image | Ubuntu Server 24.04 LTS, x64 |
   | Azure Spot discount | Off |
   | Size | B2als_v2 (4 GB). If missing: B2s |
   | Authentication type | SSH public key |
   | Username | `mafed` |
   | SSH public key source | Generate new key pair, name `mafed-test` |
   | Inbound ports | SSH (22), HTTP (80), HTTPS (443) |

2. Page **Disks**: Standard SSD, 64 GB.
3. **Review + create**. Read the price, then **Create**.
4. Choose **Download private key and create resource**. The file `mafed-test.pem` goes to your Downloads folder. It is the
   key to the server: keep it, and never send it to anyone.
5. When it is ready: **Go to resource**. Write down the **Public IP address**.

## Part 3. Make an empty database

1. Sign in at console.neon.tech and click **New project**. Name `mafed-demo`, region Europe (Frankfurt).
   Do not use the existing project: the real data is there.
2. Click **Connect**. You need two addresses later. Keep this page open:
   - with **Connection pooling on**: the *pooled* address (it contains `-pooler`)
   - with **Connection pooling off**: the *direct* address

## Part 4. Connect to the server

**PC**, one after the other. The first line is needed only once; it lets only you read the key.

```powershell
icacls "$HOME\Downloads\mafed-test.pem" /inheritance:r /grant:r "$($env:USERNAME):R"
```

```powershell
scp -i "$HOME\Downloads\mafed-test.pem" "D:\Mafed Demo\mafed-demo.mafedbak" mafed@SERVER_ADDRESS:
```

```powershell
ssh -i "$HOME\Downloads\mafed-test.pem" mafed@SERVER_ADDRESS
```

Answer `yes` when it asks about the unknown server. The window now shows `mafed@mafed-test`: this is the SERVER.

## Part 5. Let the server read the code

**SERVER:**

```bash
sudo ssh-keygen -t ed25519 -N "" -f /root/.ssh/id_ed25519
sudo cat /root/.ssh/id_ed25519.pub
```

Copy the line that starts with `ssh-ed25519`. In GitHub open the Mafed repository > **Settings** > **Deploy keys** >
**Add deploy key**, title `mafed-test`, paste the line. Leave **Allow write access** off.

## Part 6. Install

**SERVER**, one after the other. Answer `yes` when it asks about github.com.

```bash
sudo mkdir -p /opt/mafed
sudo git clone -b develop git@github.com:ousmanseid/Mafed-Academy.git /opt/mafed/app
sudo bash /opt/mafed/app/deploy/setup-server.sh
sudo mafed init
```

## Part 7. Settings

**SERVER.** Put your address in place of `SERVER_ADDRESS` in the first line, then run all of them. They switch off e-mail,
SMS and the assistant, and give the key of the demo file (it opens only made-up data).

```bash
sudo sed -i 's|^SITE_ADDRESS=.*|SITE_ADDRESS=SERVER_ADDRESS|' /opt/mafed/config/production.env
sudo sed -i 's|^SMTP_HOST=.*|SMTP_HOST=127.0.0.1|; s|^SMTP_USER=.*|SMTP_USER=off@mafed.test|; s|^SMTP_PASS=.*|SMTP_PASS=off|' /opt/mafed/config/production.env
sudo sed -i 's|^KELEME_AI_ENABLED=.*|KELEME_AI_ENABLED=false|; s|^BACKUP_ENCRYPTION_PREVIOUS_KEYS=.*|BACKUP_ENCRYPTION_PREVIOUS_KEYS=test-copy-only-backup-0123456789abcdef0123456789|' /opt/mafed/config/production.env
sudo nano /opt/mafed/config/production.env
```

In nano, go down to these two lines and paste the addresses of the project **`mafed-demo`**, without quotes:

- `DATABASE_URL=` the pooled address. Replace everything from the `?` on with `?sslmode=require&connection_limit=10`
- `DIRECT_URL=` the direct address. Replace everything from the `?` on with `?sslmode=require`

Save with **Ctrl+O**, **Enter**, and leave with **Ctrl+X**. Then:

```bash
sudo mafed check
```

It must end with `Settings are complete.` Look at the line `Database:`. It must **not** say `mafed_academy`.

## Part 8. Fill the database and start

**SERVER:**

```bash
sudo mafed restore-database ~/mafed-demo.mafedbak
sudo mafed deploy develop
sudo mafed status
```

The first command also builds Mafed, so it takes longest. Leave the window open. It must end with
`Restored and compared: every one of the 902 rows`.

## Part 9. Open it

Open `https://SERVER_ADDRESS`. The sign-ins are in [TEST_COPY.md](TEST_COPY.md), for example `test.director`.

That password is written in the project, and this server is on the internet. **Change the passwords of `test.admin` and
`test.director` first**, and never enter real people here.

## Part 10. Save credit

The credit goes down while the server runs, and the free database has 100 computing hours a month.

- After use: Azure > the server > **Stop**. The status must be **Stopped (deallocated)**. The disk and address still cost
  a little.
- Before a presentation: **Start**, wait some minutes, and open the address.
- When you no longer need it: delete the resource group `mafed-test` in Azure. This also deletes its database. If you used
  parts 3 and 5, delete the project `mafed-demo` in Neon and the deploy key in GitHub too.

## If something stops

| You see | Do |
|---|---|
| The size or region is not allowed | Choose another region. Student accounts often have only a few |
| `Permission denied (publickey)` with ssh | Run the `icacls` line again, and check the user name `mafed` |
| `Permission denied` with git clone | The deploy key of part 5 is missing in GitHub |
| `Killed` or a stop while building | Too little memory. Change the size to 8 GB (B2as_v2), then run the same command again |
| "a database that already holds tables" | It was restored already. Go on with `sudo mafed deploy develop` |
| The browser warns about the certificate | Check that port 80 is open in Azure > Networking, then `sudo mafed logs caddy` |
