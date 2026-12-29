#!/usr/bin/env bash
# Chapa's TEST mode on the real Mafed. Pretend payments are recorded like real ones: see docs/AZURE_DEMO.md.
#   chapa-test.sh on       read a Chapa TEST key from the input and switch online payment on
#   chapa-test.sh off      remove the key; families pay at the Finance Office again
#   chapa-test.sh list     every online payment recorded since test mode was first switched on
set -Eeuo pipefail
trap 'echo "STOPPED: line $LINENO" >&2' ERR
HOME_DIR="${MAFED_HOME:-/opt/mafed}"; SETTINGS="$HOME_DIR/config/production.env"; SINCE="$HOME_DIR/state/chapa-test-since"
MAFED="${MAFED_COMMAND:-mafed}"
die() { echo "STOPPED: $*" >&2; exit 1; }
apply() { # the new key, or nothing
  local old; old="$(mktemp -p "$HOME_DIR/config")"; cp -p "$SETTINGS" "$old"
  [ "$(grep -c '^CHAPA_SECRET_KEY=' "$SETTINGS")" = 1 ] || { rm "$old"; die "CHAPA_SECRET_KEY is not once in the settings"; }
  sed -i "s|^CHAPA_SECRET_KEY=.*|CHAPA_SECRET_KEY=$1|; s|^CHAPA_MODE=.*|CHAPA_MODE=test|" "$SETTINGS"
  if "$MAFED" start </dev/null >"$HOME_DIR/state/chapa-test.log" 2>&1; then rm "$old"; return 0; fi
  mv "$old" "$SETTINGS"; "$MAFED" start </dev/null >>"$HOME_DIR/state/chapa-test.log" 2>&1 || true
  die "Mafed did not start with this setting. The old setting is back."
}
case "${1:-}" in
  on)
    k="$(tr -d '\r\n\357\273\277 ')"
    [[ "$k" =~ ^[A-Za-z0-9_-]{20,}$ ]] || die "no key arrived"
    [[ "$k" =~ ^CHAPA_TEST_ || "$k" =~ _TEST- ]] || die "this is not a TEST key; nothing was changed"
    apply "$k"; [ -s "$SINCE" ] || date -Is > "$SINCE"
    echo "Chapa TEST mode is ON in the real Mafed" ;;
  off) apply ""; echo "Chapa is OFF in the real Mafed" ;;
  list)
    [ -s "$SINCE" ] || die "test mode was never on"
    docker exec "$(docker compose -p mafed ps -q database)" psql -U mafed -d mafed_academy -c "select p.created_at::timestamp(0), p.amount, p.status, i.invoice_number, p.provider_reference from payment p left join invoice i on i.id=p.invoice_id where p.provider='chapa' and p.created_at>='$(cat "$SINCE")' order by 1" </dev/null ;;
  *) sed -n '2,5p' "${BASH_SOURCE[0]}" ;;
esac
