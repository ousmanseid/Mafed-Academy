#!/usr/bin/env bash
# The public demo with made-up people and Chapa's TEST mode. Guide: docs/AZURE_DEMO.md
#
#   demo.sh setup NAME    make its settings; NAME is its own internet name, never the address of the real Mafed
#   demo.sh key           read a Chapa TEST key from the input (sent by the school computer)
#   demo.sh start         start it with the program version of the real Mafed
#   demo.sh open | close  show it at its name, or take it off the internet
#   demo.sh stop | status
set -Eeuo pipefail
trap 'echo "STOPPED: line $LINENO ($BASH_COMMAND)" >&2' ERR
APP="$(cd "$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")/../.." && pwd)"
export DEMO_HOME="${DEMO_HOME:-/opt/mafed-demo}"
SETTINGS="$DEMO_HOME/demo.env"
SITES="${MAFED_SITES:-/opt/mafed/sites}"
REAL="${MAFED_HOME:-/opt/mafed}"
die() { echo "STOPPED: $*" >&2; exit 1; }
setting() { sed -n "s/^$1=//p" "$SETTINGS" | tail -1; }
put() { sed -i "s|^$1=.*|$1=$2|" "$SETTINGS"; grep -q "^$1=" "$SETTINGS" || echo "$1=$2" >> "$SETTINGS"; }

setup() {
  local name="${1:-}" line pw n
  [[ "$name" =~ ^[a-z0-9][a-z0-9.-]+\.[a-z]+$ ]] || die "name the demo's own internet name"
  [ "$name" != "$(sed -n 's/^SITE_ADDRESS=//p' "$REAL/config/production.env")" ] || die "this name belongs to the real Mafed"
  [ ! -e "$SETTINGS" ] || die "$SETTINGS exists already"
  umask 077; mkdir -p "$DEMO_HOME/uploads" "$DEMO_HOME/tools"; chown 1000:1000 "$DEMO_HOME/uploads"
  while IFS= read -r line || [ -n "$line" ]; do
    line="${line%$'\r'}"
    case "$line" in \#*|'') continue ;; *=GENERATE) line="${line%GENERATE}$(openssl rand -hex 32)" ;; esac
    printf '%s\n' "$line"
  done < "$APP/.env.production.example" > "$SETTINGS"
  pw="$(setting DATABASE_PASSWORD)"
  put SITE_ADDRESS "$name"; put DATABASE_ON_SERVER no
  for n in DATABASE_URL DIRECT_URL; do put $n "postgresql://mafed:$pw@demo-db:5432/mafed_academy"; done
  # Nothing leaves the demo except the test payments.
  put SMTP_HOST 127.0.0.1; put SMTP_USER off@mafed.test; put SMTP_PASS off
  for n in SMTP_FROM_EMAIL SMTP_REPLY_TO HR_RECRUITMENT_EMAIL CONTACT_RECEIVER_EMAIL SUPER_ADMIN_ALERT_EMAIL; do put $n test@mafed.test; done
  for n in SMS_API_KEY KELEME_AI_API_KEY ALERT_WEBHOOK_URL BACKUP_REMOTE CHAPA_PUBLIC_KEY CHAPA_SECRET_KEY CHAPA_ENCRYPTION_KEY CHAPA_WEBHOOK_SECRET; do put $n ""; done
  put KELEME_AI_ENABLED false; put CHAPA_MODE test
  echo "Settings made for $name"
}

load() {
  [ -f "$SETTINGS" ] || die "no settings yet: demo.sh setup NAME"
  export DEMO_NAME DEMO_DATABASE_PASSWORD DEMO_VERSION
  DEMO_NAME="$(setting SITE_ADDRESS)"; DEMO_DATABASE_PASSWORD="$(setting DATABASE_PASSWORD)"
  DEMO_VERSION="$(cat "$DEMO_HOME/version" 2>/dev/null || cat "$REAL/state/current")"
}
compose() { docker compose -f "$APP/deploy/demo/compose.yml" "$@"; }

key() {
  local k; k="$(tr -d '\r\n\357\273\277 ')"
  [[ "$k" =~ ^[A-Za-z0-9_-]{20,}$ ]] || die "no key arrived"
  [[ "$k" =~ ^CHAPA_TEST_ || "$k" =~ _TEST- ]] || die "this is not a TEST key; it was not saved"
  put CHAPA_SECRET_KEY "$k"
  echo "Saved for the demo: the Chapa test key"
  [ -z "$(compose ps -q demo-api)" ] || { compose up -d --wait demo-api >/dev/null 2>&1; echo "The demo uses it now"; }
}

start() {
  DEMO_VERSION="$(cat "$REAL/state/current")"
  if [ -z "$(docker image ls -q "mafed-demo-web:$DEMO_VERSION")" ]; then
    echo "Building the demo's website with its yellow bar"
    local src; src="$(mktemp -d)"
    git -C "$APP" archive "$DEMO_VERSION" | tar -x -C "$src"
    docker build --quiet -f "$APP/Dockerfile" --target web --build-arg TEST_COPY=true -t "mafed-demo-web:$DEMO_VERSION" "$src" >/dev/null || { rm -rf "$src"; die "building failed"; }
    rm -rf "$src"
  fi
  docker volume inspect mafed_database_demo >/dev/null
  compose up -d --wait demo-db
  # A database that existed before keeps its old password otherwise.
  compose exec -T demo-db psql -q -U mafed -d mafed_academy -c "ALTER USER mafed PASSWORD '$DEMO_DATABASE_PASSWORD'" </dev/null
  compose run --rm -T demo-migrate </dev/null | tail -1
  compose up -d --remove-orphans --wait --wait-timeout 300 demo-api demo-worker demo-web
  echo "$DEMO_VERSION" > "$DEMO_HOME/version"
  cp "$APP/scripts/test-copy/seed.mjs" "$APP/deploy/demo/fees.mjs" "$DEMO_HOME/tools/"; chmod 755 "$DEMO_HOME/tools"; chmod 644 "$DEMO_HOME"/tools/*
  compose exec -T demo-api node /tools/fees.mjs </dev/null
  echo "The demo runs, version $DEMO_VERSION"
}

real_proxy() { docker compose -p mafed ps -q caddy; }
open() {
  mkdir -p "$SITES"
  printf 'https://%s {\n\theader X-Robots-Tag noindex\n\timport mafed demo-web:3000\n}\n' "$DEMO_NAME" > "$SITES/demo.caddy"
  docker exec "$(real_proxy)" caddy validate --config /etc/caddy/Caddyfile >/dev/null 2>&1 || { rm "$SITES/demo.caddy"; die "the proxy does not accept it; nothing was changed"; }
  docker restart "$(real_proxy)" >/dev/null
  echo "Open at https://$DEMO_NAME"
}
close() { rm -f "$SITES/demo.caddy"; docker restart "$(real_proxy)" >/dev/null; echo "The demo is off the internet"; }

command="${1:-help}"; shift || true
case "$command" in
  setup) setup "$@"; exit 0 ;;
  key|start|open|close) load; "$command" ;;
  stop) load; compose stop; echo "Stopped" ;;
  status) load; compose ps --format 'table {{.Service}}\t{{.Status}}'; docker stats --no-stream --format 'table {{.Name}}\t{{.MemUsage}}' $(compose ps -q) ;;
  *) sed -n '2,/^set/{/^#/s/^# \{0,1\}//p}' "${BASH_SOURCE[0]}" ;;
esac
