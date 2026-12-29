#!/usr/bin/env bash
# Runs Mafed Academy on its server. Guide: docs/DEPLOYMENT.md
#
#   mafed init                     make the settings file and fill in random secrets
#   mafed check                    check the settings, change nothing
#   mafed restore-database FILE    put a backup into the EMPTY database named in DIRECT_URL
#   mafed deploy [VERSION]         build a Git version, back up, change the database if needed, start, check, or go back
#   mafed rollback                 start the version that ran before
#   mafed update                   install the newest tested version from GitHub, if there is one (runs by itself)
#   mafed update approve|retry     install a waiting version with database changes | try a refused version again
#   mafed update off|on|status     pause, resume or show the automatic updates
#   mafed status | logs [SERVICE] | restart [SERVICE] | stop | start
#   mafed backup                   encrypted copy of database, files and settings, also away from the server
#   mafed verify-backup [FILE]     open a backup completely and count its rows
#   mafed migrations               show which database changes are waiting
#   mafed monitor                  one round of checks; e-mails a warning when something is wrong
#   mafed test-warning             send a test warning e-mail
set -Eeuo pipefail
trap 'echo "STOPPED: an unexpected error in line $LINENO ($BASH_COMMAND)" >&2' ERR

HOME_DIR="${MAFED_HOME:-/opt/mafed}"
APP="${MAFED_APP:-$(cd "$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")/.." && pwd)}"
SETTINGS="$HOME_DIR/config/production.env"
export MAFED_DATA="$HOME_DIR/data" MAFED_ENV_FILE="$SETTINGS"
STATE="$HOME_DIR/state"
KEEP_VERSIONS=3
KEEP_BACKUPS=30

say() { printf '%s %s\n' "$(date '+%F %T')" "$*"; }
die() { say "STOPPED: $*" >&2; exit 1; }
setting() { sed -n "s/^$1=//p" "$SETTINGS" | tail -1 | tr -d '\r'; }
own_database() { [ "$(setting DATABASE_ON_SERVER)" = yes ]; }
current() { cat "$STATE/current" 2>/dev/null || true; }

load() {
  [ -f "$SETTINGS" ] || die "no settings yet. Run: mafed init"
  SITE_ADDRESS="$(setting SITE_ADDRESS)"
  [ -n "$SITE_ADDRESS" ] || die "SITE_ADDRESS is empty in $SETTINGS"
  # An IP address needs the short certificate, a domain the normal one.
  if [[ "$SITE_ADDRESS" =~ ^[0-9.]+$ ]]; then ACME_PROFILE=shortlived; else ACME_PROFILE=classic; fi
  SITE_URL="https://$SITE_ADDRESS"
  export SITE_ADDRESS SITE_URL ACME_PROFILE MAFED_VERSION="${MAFED_VERSION:-$(current)}"
  if own_database; then
    export DATABASE_PASSWORD COMPOSE_PROFILES=database
    DATABASE_PASSWORD="$(setting DATABASE_PASSWORD)"
  fi
}
compose() { MAFED_VERSION="${MAFED_VERSION:-none}" docker compose -f "$APP/deploy/compose.yml" ${MAFED_COMPOSE_EXTRA:+-f "$MAFED_COMPOSE_EXTRA"} "$@"; }

# One change at a time.
lock() { mkdir -p "$STATE"; exec 9>"$STATE/lock"; flock -w "${LOCK_WAIT:-0}" 9 || die "another mafed command is still working"; }

cmd_init() {
  mkdir -p "$HOME_DIR/config" "$MAFED_DATA/uploads" "$MAFED_DATA/backups/app" "$MAFED_DATA/backups/daily" "$MAFED_DATA/backups/files" "$STATE"
  chmod 700 "$HOME_DIR/config" "$MAFED_DATA"
  # The containers run as user 1000.
  chown -R 1000:1000 "$MAFED_DATA/uploads" "$MAFED_DATA/backups"
  [ ! -e "$SETTINGS" ] || die "$SETTINGS exists already; it was not touched"
  umask 077
  while IFS= read -r line || [ -n "$line" ]; do
    line="${line%$'\r'}"
    case "$line" in \#*) ;; *=GENERATE) line="${line%GENERATE}$(openssl rand -hex 32)" ;; esac
    printf '%s\n' "$line"
  done < "$APP/.env.production.example" > "$SETTINGS"
  say "Made $SETTINGS with new random secrets. Fill in the empty values: nano $SETTINGS"
  say "Copy BACKUP_ENCRYPTION_KEY to a safe place away from this server now."
}

# Writes the two addresses of the database on this server into the settings. Addresses of another database are not touched.
own_addresses() {
  own_database || return 0
  local url="postgresql://mafed:$(setting DATABASE_PASSWORD)@database:5432/mafed_academy" name
  [[ "$(setting DATABASE_PASSWORD)" =~ ^[A-Za-z0-9]{32,}$ ]] || die "DATABASE_PASSWORD must be 32 or more letters and digits"
  for name in DATABASE_URL DIRECT_URL; do
    [ -n "$(setting "$name")" ] || sed -i "s|^$name=.*|$name=$url$([ "$name" = DIRECT_URL ] || echo '?connection_limit=10')|" "$SETTINGS"
    [[ "$(setting "$name")" == *@database:5432/* ]] || die "DATABASE_ON_SERVER=yes, but $name opens another database. Empty it, or write DATABASE_ON_SERVER=no"
  done
}
start_database() { own_database || return 0; compose up -d --wait --wait-timeout 180 database >/dev/null 2>&1 || die "the database does not start: mafed logs database"; }

cmd_check() {
  local bad=0 v name
  own_addresses
  problem() { say "PROBLEM: $*"; bad=1; }
  for name in DATABASE_URL DIRECT_URL SESSION_SECRET BACKUP_ENCRYPTION_KEY ID_CARD_SIGNING_SECRET SMTP_USER SMTP_PASS; do
    [ -n "$(setting "$name")" ] || problem "$name is empty"
  done
  ! grep -nE '=GENERATE\s*$|=CHANGE_ME' "$SETTINGS" || problem "a secret still holds its placeholder"
  ! grep -nE "^[A-Z_]+=[\"']" "$SETTINGS" | cut -d= -f1 || problem "values must not have quotes"
  [[ "$SITE_ADDRESS" != *[/:]* ]] || problem "SITE_ADDRESS must be only an IP address or a name"
  for name in DATABASE_URL DIRECT_URL; do
    v="$(setting "$name")"
    [[ "$v" =~ @(localhost|127\.0\.0\.1)[:/] ]] && problem "$name points to this machine itself"
    [[ "$v" != *neon.tech* || "$v" == *sslmode=* ]] || problem "$name has no sslmode=require"
  done
  # Shown without user and password, so that nobody opens the wrong database by mistake.
  local pooled direct
  pooled="$(setting DATABASE_URL | sed -E 's#^[^@]*@([^/?]+)/([^?]*).*#\2 at \1#; s/-pooler\././')"
  direct="$(setting DIRECT_URL | sed -E 's#^[^@]*@([^/?]+)/([^?]*).*#\2 at \1#')"
  case "$pooled$direct" in *://*) problem "a database address cannot be read" ;; *) say "Database: $direct"; [ "$pooled" = "$direct" ] || problem "DATABASE_URL and DIRECT_URL open different databases" ;; esac
  [[ "$(setting DIRECT_URL)" != *-pooler.* ]] || problem "DIRECT_URL must be the direct address, without -pooler"
  [ "$(stat -c %a "$SETTINGS")" = 600 ] || problem "$SETTINGS can be read by others: chmod 600"
  [ -n "$(setting BACKUP_REMOTE)" ] || say "Warning: BACKUP_REMOTE is empty, backups stay only on this server"
  [ -n "$(setting SMS_API_KEY)" ] || say "Note: SMS_API_KEY is empty, no SMS will be sent"
  [ -z "$(setting CHAPA_SECRET_KEY)" ] || say "Warning: Chapa TEST keys are set. Families could mark fees as paid without real money"
  compose config -q || problem "the Compose file and the settings do not fit together"
  [ "$bad" = 0 ] || die "correct the problems above in $SETTINGS"
  say "Settings are complete."
}

# The database program of a version, with the settings of the server.
tool() { compose run --rm --no-deps -T "$@"; }

cmd_restore_database() {
  local file; file="$(readlink -f "${1:?name the backup file}")"
  own_addresses
  [ -n "$(current)" ] || [ "${MAFED_VERSION:-}" ] || cmd_build HEAD
  start_database
  say "Checking the file and restoring it into the empty database. A database that already holds tables is refused."
  compose run --rm --no-deps -T --user root --cap-add DAC_READ_SEARCH -v "$file:/restore.mafedbak:ro" -e BACKUP_RESTORE_TARGET_URL="$(setting DIRECT_URL)" \
    api node dist/iam/backup/restore-cli.js /restore.mafedbak --restore
}

cmd_build() {
  local ref="${1:-HEAD}" commit
  commit="$(git -C "$APP" rev-parse --verify --short=10 "$ref^{commit}")" || die "Git does not know the version '$ref'"
  export MAFED_VERSION="$commit"
  if [ -z "$(docker image ls -q "mafed-web:$commit")" ] || [ -z "$(docker image ls -q "mafed-migrate:$commit")" ]; then
    say "Building version $commit (the running version keeps working)"
    # Built from the Git version itself, never from changed files that happen to lie on the server.
    local src; src="$(mktemp -d)"
    git -C "$APP" archive "$commit" | tar -x -C "$src"
    local target
    # One after the other: a small server has too little memory for two builds. web is last, so it marks a full set.
    for target in migrate api worker web; do
      docker build --quiet --target "$target" -t "mafed-$target:$commit" "$src" > /dev/null || { rm -rf "$src"; die "building $target failed; nothing was changed"; }
    done
    rm -rf "$src"
  fi
  say "Version $commit is ready"
}

# Prints the names of the waiting changes; fails when the database cannot be asked.
pending() {
  local out code=0
  out="$(tool migrate node_modules/.bin/prisma migrate status 2>&1)" || code=$?
  if grep -q 'Database schema is up to date' <<< "$out"; then return 0; fi
  if grep -q 'have not yet been applied' <<< "$out"; then
    sed -n '/have not yet been applied/,$p' <<< "$out" | grep -E '^[0-9]{8,}_' || true
    return 0
  fi
  sed -E 's#postgres(ql)?://[^ ]+#[database address]#g' <<< "$out" >&2
  return 1
}

cmd_migrations() { local p; p="$(pending)" || die "the database could not be checked"; [ -n "$p" ] && printf 'Waiting:\n%s\n' "$p" || say "The database is up to date."; }

cmd_migrate() {
  local list name danger=""
  list="$(pending)" || die "the database could not be checked; nothing was changed"
  [ -n "$list" ] || { say "No database changes."; return 0; }
  say "Database changes waiting:"; printf '  %s\n' $list
  for name in $list; do
    if tool migrate cat "prisma/migrations/$name/migration.sql" | sed 's/--.*//' | grep -qiE '\b(drop[[:space:]]+(table|column|schema|type)|truncate|delete[[:space:]]+from)\b'; then danger="$danger $name"; fi
  done
  if [ -n "$danger" ] && [ "${ALLOW_DATA_REMOVAL:-}" != yes ]; then
    die "these changes remove something:$danger. Read them first. Only when that is right: ALLOW_DATA_REMOVAL=yes mafed deploy"
  fi
  cmd_backup
  tool migrate
  say "Database changes applied."
}

ready() { compose exec -T api wget -q -O - http://127.0.0.1:4000/api/v1/health/ready 2>/dev/null | grep -q '"database":{"status":"UP"'; }

# The whole way a visitor takes, with a certificate that browsers accept.
site_answers() { curl -fsS -o /dev/null --max-time 20 --connect-to "$SITE_ADDRESS:443:127.0.0.1:443" ${MAFED_TEST_CA:+--cacert "$MAFED_TEST_CA"} "$SITE_URL/login"; }

# Starts a version and waits until every part answers.
start_version() {
  export MAFED_VERSION="$1"
  rm -f "$STATE/stopped"
  start_database
  # Not waited for: the first time it downloads its virus lists for some minutes. Until then only uploads are refused.
  compose up -d clamav || return 1
  compose up -d --remove-orphans --wait --wait-timeout "${START_TIMEOUT:-300}" caddy web api worker && ready
}

remember() {
  local old; old="$(current)"
  if [ "$old" != "$1" ]; then [ -z "$old" ] || echo "$old" > "$STATE/previous"; echo "$1" > "$STATE/current"; fi
  echo "$(date '+%F %T') $1 $2" >> "$STATE/deployments.log"
}

cmd_deploy() {
  local ref="${1:-}" old new
  lock; cmd_check
  old="$(current)"
  if git -C "$APP" remote get-url origin >/dev/null 2>&1; then git -C "$APP" fetch --quiet --tags origin || say "Warning: GitHub could not be reached; using what is here"; fi
  [ -n "$ref" ] || ref="$(git -C "$APP" rev-parse --verify -q origin/main || echo HEAD)"
  # A branch means its newest state on GitHub.
  git -C "$APP" rev-parse --verify -q "origin/$ref" >/dev/null && ref="origin/$ref"
  cmd_build "$ref"; new="$MAFED_VERSION"
  start_database
  cmd_migrate
  # The start files (Compose, proxy) belong to the version too.
  git -C "$APP" checkout --quiet --detach "$new" || die "changed files in $APP are in the way; nothing was started"
  say "Starting $new"
  if start_version "$new"; then
    compose restart caddy >/dev/null   # reads a changed proxy file
    remember "$new" deployed
    say "Version $new is running at $SITE_URL"
    local try; for try in 1 2 3 4 5 6; do site_answers 2>/dev/null && break; sleep 5; done
    site_answers || say "Warning: https does not work yet. Is port 80 open? See: mafed logs caddy"
    prune
  else
    compose ps; compose logs --tail 40 api web worker 2>&1 | tail -80 | tee "$STATE/failed-$new.log"
    [ -n "$old" ] || die "the first start failed; see the lines above"
    say "The new version did not start correctly. Going back to $old"
    git -C "$APP" checkout --quiet --detach "$old"
    start_version "$old" || die "the old version does not start either: mafed logs"
    echo "$(date '+%F %T') $new FAILED, went back to $old" >> "$STATE/deployments.log"
    die "version $new was not used; $old is running again"
  fi
}

cmd_rollback() {
  local old; lock
  old="$(cat "$STATE/previous" 2>/dev/null)" || die "there is no earlier version"
  [ -n "$(docker image ls -q "mafed-web:$old")" ] || cmd_build "$old"
  git -C "$APP" checkout --quiet --detach "$old"
  say "Going back to $old. The database keeps its present form and every record."
  start_version "$old" || die "$old does not start: mafed logs"
  compose restart caddy >/dev/null
  # Otherwise the automatic update would install the same version again.
  local live; live="$(git -C "$APP" rev-parse -q --verify "origin/$LIVE_BRANCH" || true)"
  if [ -n "$live" ] && [ "$live" = "$(git -C "$APP" rev-parse "$(current)^{commit}")" ]; then echo "$live" >> "$STATE/refused"; fi
  remember "$old" "rolled back"
  say "Version $old is running"
}

# Automatic updates: the newest version of "main", once GitHub's tests of exactly that version have passed
# (.github/workflows/tests.yml). The server only reads from GitHub.
LIVE_BRANCH=main
tests_of() { # version: success, failure, waiting or unknown
  local repo; repo="$(git -C "$APP" remote get-url origin | sed -E 's#^https://github.com/##; s#\.git$##')"
  curl -sS --max-time 30 "${GITHUB_API:-https://api.github.com}/repos/$repo/actions/workflows/tests.yml/runs?head_sha=$1&branch=$LIVE_BRANCH&event=push" 2>/dev/null | python3 -c '
import json, sys
try: runs = [r for r in json.load(sys.stdin)["workflow_runs"] if r["head_sha"] == sys.argv[1]]
except Exception: print("unknown"); sys.exit()
newest = max(runs, key=lambda r: r["run_number"], default=None)
print("waiting" if not newest or newest["status"] != "completed" else "success" if newest["conclusion"] == "success" else "failure")' "$1"
}
tell_once() { # subject, text: one e-mail for each new state
  say "$1. $2"
  [ "$(cat "$STATE/update-told" 2>/dev/null)" != "$1 $2" ] || return 0
  printf '%s' "$1 $2" > "$STATE/update-told"; warn_by_mail "Mafed update: $1" "$2"
}
cmd_update() {
  local new old name changes
  case "${1:-}" in
    off) touch "$STATE/update-off"; say "Automatic updates are paused"; return ;;
    on) rm -f "$STATE/update-off"; say "Automatic updates are on"; return ;;
    status)
      [ -e "$STATE/update-off" ] && say "Automatic updates are paused" || say "Automatic updates are on"
      say "Running: $(current)"; tail -5 "$STATE/deployments.log" 2>/dev/null || true; cat "$STATE/update-told" 2>/dev/null || true; echo; return ;;
    ''|approve|retry) ;;
    *) die "unknown: mafed update $1" ;;
  esac
  [ -z "${1:-}" ] && { [ ! -e "$STATE/update-off" ] && [ ! -e "$STATE/stopped" ] || return 0; }
  exec 8>"$STATE/update-lock"; flock -n 8 || return 0
  git -C "$APP" remote get-url origin >/dev/null 2>&1 || die "the server is not connected to GitHub"
  timeout 120 git -C "$APP" fetch --quiet origin "+refs/heads/$LIVE_BRANCH:refs/remotes/origin/$LIVE_BRANCH" || { say "GitHub could not be reached, or has no version yet"; return 0; }
  new="$(git -C "$APP" rev-parse "origin/$LIVE_BRANCH")"; old="$(git -C "$APP" rev-parse "$(current)^{commit}")"; name="${new:0:10}"
  # Already running, or older than what runs.
  ! git -C "$APP" merge-base --is-ancestor "$new" "$old" || return 0
  if ! git -C "$APP" merge-base --is-ancestor "$old" "$new"; then
    tell_once "$name is waiting" "It does not contain the version that runs now ($(current)), so installing it would remove something. Merge develop into main first."; return 0
  fi
  if grep -qxF "$new" "$STATE/refused" 2>/dev/null; then
    [ "${1:-}" = retry ] || return 0
    sed -i "/^$new\$/d" "$STATE/refused"
  fi
  case "$(tests_of "$new")" in
    success) ;;
    failure) tell_once "$name was not installed" "Its tests failed on GitHub. $(current) is still used. See the page Actions of the project on GitHub."; return 0 ;;
    *) return 0 ;;
  esac
  # Only guides changed: nothing to install.
  ! git -C "$APP" diff --quiet "$old" "$new" -- . ':!docs' ':!*.md' ':!.github' || return 0
  changes="$(git -C "$APP" diff --name-only "$old" "$new" -- apps/api/prisma/migrations)"
  if [ -n "$changes" ] && [ "${1:-}" != approve ]; then
    tell_once "$name is waiting for a yes" "It changes the database. Install it with: mafed update approve"; return 0
  fi
  say "Installing $name from GitHub"
  if LOCK_WAIT=300 bash "$APP/deploy/mafed.sh" deploy "$new" 8>&-; then
    tell_once "$name is online" "$(git -C "$APP" log --no-merges --format='- %s' "$old..$new" | head -20)"
  else
    echo "$new" >> "$STATE/refused"
    tell_once "$name was not installed" "The version $(current) is still used. The reason is in: journalctl -u mafed-update"
    exit 1
  fi
}

prune() {
  local keep image
  keep="$(printf '%s\n' "$(current)" "$(cat "$STATE/previous" 2>/dev/null || true)" $(docker image ls mafed-web --format '{{.Tag}}' | head -$KEEP_VERSIONS))"
  for image in $(docker image ls --format '{{.Repository}}:{{.Tag}}' | grep -E '^mafed-(web|api|worker|migrate):'); do
    grep -qxF "${image#*:}" <<< "$keep" || docker image rm "$image" >/dev/null 2>&1 || true
  done
  docker builder prune -f --filter until=336h >/dev/null 2>&1 || true
}

cmd_backup() {
  local day dir key; day="$(date +%F_%H%M%S)"; dir="$MAFED_DATA/backups"
  mkdir -p "$dir/files"
  say "Backing up the database"
  tool api node /app/scripts/backup-database.mjs || die "the database backup failed"
  # Uploaded files and settings, encrypted with the same key.
  key="$(setting BACKUP_ENCRYPTION_KEY)"
  tar -C "$HOME_DIR" -cz --warning=no-file-changed data/uploads config state \
    | gpg --batch --yes --quiet --symmetric --cipher-algo AES256 --passphrase-fd 3 -o "$dir/files/files-$day.tar.gz.gpg.partial" 3<<< "$key" || die "the copy of the files failed"
  gpg --batch --quiet --decrypt --passphrase-fd 3 "$dir/files/files-$day.tar.gz.gpg.partial" 3<<< "$key" 2>/dev/null | tar -tz > /dev/null || die "the copy of the files cannot be read back"
  mv "$dir/files/files-$day.tar.gz.gpg.partial" "$dir/files/files-$day.tar.gz.gpg"
  ls -1 "$dir"/files/files-*.tar.gz.gpg | sort -r | tail -n +$((KEEP_BACKUPS + 1)) | xargs -r rm --
  local remote; remote="$(setting BACKUP_REMOTE)"
  if [ -n "$remote" ]; then
    # copy, not sync: nothing is ever removed at the other place.
    rclone copy "$dir/daily" "$remote/daily" --include '*.mafedbak' && rclone copy "$dir/files" "$remote/files" --include '*.gpg' || die "the copy away from this server failed"
    say "Copied to $remote"
  fi
  date +%s > "$STATE/last-backup"
  say "Backup complete"
}

cmd_verify_backup() {
  local file="${1:-$(ls -1 "$MAFED_DATA"/backups/daily/*.mafedbak 2>/dev/null | sort | tail -1)}"
  [ -n "$file" ] || die "there is no backup"
  file="$(readlink -f "$file")"; say "Opening $(basename "$file")"
  compose run --rm --no-deps -T --user root --cap-add DAC_READ_SEARCH -v "$file:/check.mafedbak:ro" api node dist/iam/backup/restore-cli.js /check.mafedbak
}

cmd_status() {
  say "Running: $(current)   before: $(cat "$STATE/previous" 2>/dev/null || echo none)   address: $SITE_URL"
  compose ps --format 'table {{.Service}}\t{{.Status}}'
  docker stats --no-stream --format 'table {{.Name}}\t{{.CPUPerc}}\t{{.MemUsage}}' $(compose ps -q)
  df -h "$HOME_DIR" | tail -1 | awk '{print "Disk: " $5 " used, " $4 " free"}'
  [ ! -f "$STATE/last-backup" ] || say "Last backup: $(date -d "@$(cat "$STATE/last-backup")" '+%F %T')"
}

warn_by_mail() {
  local to user; to="$(setting SUPER_ADMIN_ALERT_EMAIL)"; user="$(setting SMTP_USER)"
  [ -n "$to" ] && [ -n "$user" ] || return 0
  printf 'From: %s\r\nTo: %s\r\nSubject: %s\r\nContent-Type: text/plain; charset=utf-8\r\n\r\n%s\r\n' "$user" "$to" "$1" "$2" \
    | curl -sS --max-time 30 --ssl-reqd "$([ "$(setting SMTP_PORT)" = 465 ] && echo smtps || echo smtp)://$(setting SMTP_HOST):$(setting SMTP_PORT)" --mail-from "$user" --mail-rcpt "$to" -T - \
        -K <(printf 'user = "%s:%s"\n' "$user" "$(setting SMTP_PASS)") || { say "The warning e-mail could not be sent"; return "${MAIL_MUST_WORK:-0}"; }
}

cmd_monitor() {
  local found="" s id health used mem load
  exec 9>"$STATE/lock"; flock -n 9 || exit 0   # an update is running
  [ -n "$(current)" ] || exit 0
  [ ! -e "$STATE/stopped" ] || { say "Mafed was stopped on purpose"; exit 0; }
  problem() { found="$found- $*"$'\n'; }
  for s in $(own_database && echo database) caddy web api worker clamav; do
    id="$(compose ps -aq "$s" | head -1)"
    [ -n "$id" ] || { problem "$s is missing"; continue; }
    health="$(docker inspect -f '{{.State.Status}} {{if .State.Health}}{{.State.Health.Status}}{{end}}' "$id")"
    case "$health" in
      "running healthy"|"running "|"running starting") ;;
      # Docker starts a stopped program again by itself, but not one that hangs.
      *) problem "$s was '$health' and has been restarted"; compose restart "$s" >/dev/null 2>&1 || true ;;
    esac
  done
  ready || problem "the API cannot reach the database"
  if ! site_answers; then
    # A new start makes the proxy ask for its certificate again.
    problem "the site did not answer at $SITE_URL; the proxy has been restarted"
    compose restart caddy >/dev/null 2>&1 || true
  fi
  used="$(df --output=pcent "$HOME_DIR" | tail -1 | tr -dc 0-9)"; [ "$used" -lt 85 ] || problem "the disk is $used% full"
  mem="$(awk '/MemTotal/{t=$2}/MemAvailable/{a=$2}END{print int(a*100/t)}' /proc/meminfo)"; [ "$mem" -ge 10 ] || problem "only $mem% of the memory is free"
  load="$(awk -v n="$(nproc)" '{print int($2*100/n)}' /proc/loadavg)"; [ "$load" -lt 200 ] || problem "the processors are overloaded ($load%)"
  [ "$(( $(date +%s) - $(cat "$STATE/last-backup" 2>/dev/null || echo 0) ))" -lt 108000 ] || problem "there has been no good backup for more than 30 hours"
  local before; before="$(cat "$STATE/warned" 2>/dev/null || true)"
  if [ -n "$found" ]; then
    printf '%s' "$found"
    # One e-mail for each kind of trouble, again after 6 hours.
    if [ "$before" != "$found" ] || [ -n "$(find "$STATE/warned" -mmin +360 2>/dev/null)" ]; then
      printf '%s' "$found" > "$STATE/warned"; [ "$before" = "$found" ] || true
      warn_by_mail "Mafed server: attention needed" "$found"
    fi
    exit 1
  fi
  if [ -n "$before" ]; then rm -f "$STATE/warned"; warn_by_mail "Mafed server: everything works again" "The earlier trouble is over."; fi
  say "Everything works"
}

command="${1:-help}"; shift || true
case "$command" in
  help|-h|--help) sed -n '2,/^[^#]/{/^#/s/^# \{0,1\}//p}' "$(readlink -f "${BASH_SOURCE[0]}")"; exit 0 ;;
  init) cmd_init; exit 0 ;;
esac
load
case "$command" in
  check) cmd_check ;;
  build) cmd_build "${1:-HEAD}" ;;
  deploy) cmd_deploy "${1:-}" ;;
  rollback) cmd_rollback ;;
  update) cmd_update "${1:-}" ;;
  restore-database) cmd_restore_database "$@" ;;
  migrations) cmd_migrations ;;
  backup) lock; cmd_backup ;;
  verify-backup) cmd_verify_backup "$@" ;;
  monitor) cmd_monitor ;;
  test-warning) MAIL_MUST_WORK=1; warn_by_mail "Mafed server: test" "This is a test. Warnings from the Mafed server arrive here."; say "Sent to $(setting SUPER_ADMIN_ALERT_EMAIL). Look in the inbox." ;;
  status) cmd_status ;;
  logs) compose logs --tail 200 -f "$@" ;;
  restart) compose restart "$@" ;;
  # The checks leave Mafed alone after a stop on purpose, until the next start or deploy.
  stop) touch "$STATE/stopped"; compose stop; say "Stopped. It stays off until: mafed start" ;;
  start) start_version "$(current)" ;;
  *) die "unknown command '$command'. Try: mafed help" ;;
esac
