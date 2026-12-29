#!/usr/bin/env bash
# Prepares a new Ubuntu 24.04 server (ARM64 or amd64) for Mafed Academy. Safe to run again.
#   sudo bash deploy/setup-server.sh
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "Run it with sudo"; exit 1; }
APP="$(cd "$(dirname "$(readlink -f "$0")")/.." && pwd)"

echo "== Programs"
export DEBIAN_FRONTEND=noninteractive
apt-get update -q
apt-get install -yq ca-certificates curl git gnupg rclone openssl unattended-upgrades fail2ban iptables-persistent
if ! docker compose version >/dev/null 2>&1; then
  install -m 0755 -d /etc/apt/keyrings
  curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
  echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo "$VERSION_CODENAME") stable" > /etc/apt/sources.list.d/docker.list
  apt-get update -q
  apt-get install -yq docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
fi
systemctl enable --now docker

echo "== Time zone and extra memory for builds"
timedatectl set-timezone Africa/Addis_Ababa
if [ ! -f /swapfile ]; then
  fallocate -l 4G /swapfile; chmod 600 /swapfile; mkswap /swapfile >/dev/null; swapon /swapfile
  echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

echo "== Firewall: only SSH, 80 and 443"
# Oracle's Ubuntu image refuses everything except SSH. These lines go before that refusal.
for rule in "-p tcp --dport 80" "-p tcp --dport 443" "-p udp --dport 443"; do
  iptables -C INPUT $rule -j ACCEPT 2>/dev/null || iptables -I INPUT 1 $rule -j ACCEPT
done
# Only the rules of this computer are kept. Docker writes its own again at every start.
{ iptables-save | grep -vE 'DOCKER|docker0|br-[0-9a-f]{12}' || true; } > /etc/iptables/rules.v4

echo "== SSH: keys only"
if grep -qsE '^(ssh|ecdsa|sk-)' /home/*/.ssh/authorized_keys; then
  printf 'PasswordAuthentication no\nKbdInteractiveAuthentication no\nPermitRootLogin no\nX11Forwarding no\nMaxAuthTries 4\n' > /etc/ssh/sshd_config.d/00-mafed.conf
  sshd -t && systemctl reload ssh
else
  echo "No SSH key found for a normal user: password sign-in was left as it is"
fi
systemctl enable --now fail2ban unattended-upgrades

echo "== The command 'mafed', the daily backup and the checks every 5 minutes"
chmod +x "$APP/deploy/mafed.sh"
ln -sf "$APP/deploy/mafed.sh" /usr/local/bin/mafed
unit() { cat > "/etc/systemd/system/$1"; }
unit mafed-backup.service <<< $'[Unit]\nDescription=Mafed daily backup\nAfter=docker.service\n[Service]\nType=oneshot\nExecStart=/usr/local/bin/mafed backup'
unit mafed-backup.timer <<< $'[Unit]\nDescription=Mafed daily backup\n[Timer]\nOnCalendar=*-*-* 01:30:00\nPersistent=true\n[Install]\nWantedBy=timers.target'
unit mafed-monitor.service <<< $'[Unit]\nDescription=Mafed checks\nAfter=docker.service\n[Service]\nType=oneshot\nExecStart=/usr/local/bin/mafed monitor'
unit mafed-monitor.timer <<< $'[Unit]\nDescription=Mafed checks\n[Timer]\nOnBootSec=6min\nOnUnitActiveSec=5min\n[Install]\nWantedBy=timers.target'
# Automatic updates from GitHub. Switched on by hand: docs/DEPLOYMENT.md
unit mafed-update.service <<< $'[Unit]\nDescription=Mafed update from GitHub\nAfter=docker.service network-online.target\n[Service]\nType=oneshot\nExecStart=/usr/local/bin/mafed update'
unit mafed-update.timer <<< $'[Unit]\nDescription=Mafed update from GitHub\n[Timer]\nOnBootSec=10min\nOnUnitInactiveSec=3min\n[Install]\nWantedBy=timers.target'
systemctl daemon-reload
systemctl enable --now mafed-backup.timer mafed-monitor.timer
echo "Ready. Next: sudo mafed init"
