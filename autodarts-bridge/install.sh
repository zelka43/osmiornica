#!/bin/sh
# Instaluje mostek jako usługę: startuje sam po włączeniu mini PC i po awarii.
# Uruchom ponownie po podmianie plików albo przeniesieniu folderu.
set -e
cd "$(dirname "$0")"
DIR=$(pwd)
RUN_AS=${SUDO_USER:-$(id -un)}

fail() { echo "BŁĄD: $1" >&2; exit 1; }

PYTHON=$(command -v python3) || fail "brak python3 (Debian/Ubuntu: sudo apt install python3)"
command -v systemctl >/dev/null || fail "brak systemd, uruchamiaj ręcznie: ./start.sh"
[ -f .env ] || fail "brak pliku .env (skopiuj .env.example do .env i uzupełnij)"
for key in SUPABASE_URL SUPABASE_ANON_KEY; do
  grep -Eq "^[[:space:]]*$key[[:space:]]*=[[:space:]]*[^[:space:]]" .env || fail "w pliku .env brakuje $key"
done

echo "Instaluję usługę osmiornica-bridge (system może zapytać o hasło)."
sudo tee /etc/systemd/system/osmiornica-bridge.service >/dev/null <<EOF
[Unit]
Description=Mostek Autodarts -> Osmiornica
Wants=network-online.target
After=network-online.target

[Service]
WorkingDirectory=$DIR
ExecStart="$PYTHON" -u bridge.py
Restart=always
RestartSec=5
User=$RUN_AS

[Install]
WantedBy=multi-user.target
EOF
sudo systemctl daemon-reload
sudo systemctl enable osmiornica-bridge
sudo systemctl restart osmiornica-bridge
sleep 3
systemctl is-active --quiet osmiornica-bridge || fail "usługa nie wystartowała, sprawdź: journalctl -u osmiornica-bridge -n 30"

echo "Gotowe. Mostek działa i będzie startował sam."
echo "W aplikacji, na ekranie meczu, włącz przycisk Kamery."
echo "Podgląd logów: journalctl -u osmiornica-bridge -f"
