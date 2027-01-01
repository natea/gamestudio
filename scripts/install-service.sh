#!/bin/sh
# Installs the studio's service on a Linux computer, over ssh: scripts/install-service.sh [ssh name]
# It is turned on for the next start of the computer, but not started: scripts/deploy.ts does that with the first release.
set -eu
host=${1:-spark}
unit=$(dirname "$0")/../deploy/game-studio.service

# shellcheck disable=SC2016 # The variables belong to the other computer.
ssh "$host" '
set -eu
folder=$HOME/.config/systemd/user
mkdir -p "$folder" "$HOME/game-studio/releases"
cat > "$folder/game-studio.service.new"

share=$(tailscale status --self --json | sed -n "s/^ *\"DNSName\": \"\(.*\)\.\",*$/\1/p" | head -n 1)
[ -n "$share" ] || { echo "Tailscale is not running here." >&2; exit 1; }
# The headless shell comes first: it is made for a computer with no screen. The newest one wins.
chrome=$(ls -1d "$HOME"/.cache/ms-playwright/chromium_headless_shell-*/chrome-linux*/headless_shell 2>/dev/null | sort -V | tail -n 1)
[ -n "$chrome" ] || chrome=$(command -v chromium || command -v google-chrome || true)
[ -n "$chrome" ] || { echo "There is no Chromium for the playtests. Install one with: bunx playwright install --only-shell chromium" >&2; exit 1; }

env=$HOME/.config/game-studio.env
printf "GAMESTUDIO_SHARE=%s\nCHROME_PATH=%s\n" "$share" "$chrome" > "$env"
# With an NVIDIA card, the playtest browser draws 3D on it. Without these it uses the processor, many times slower.
[ ! -e /usr/share/vulkan/icd.d/nvidia_icd.json ] ||
  printf "CHROME_FLAGS=\"--use-angle=vulkan --enable-features=Vulkan --ignore-gpu-blocklist\"\n" >> "$env"
# Speech to text, when scripts/install-speech.sh has put it here.
[ ! -e "$folder/game-studio-speech.service" ] || echo "GAMESTUDIO_SPEECH=http://127.0.0.1:4779" >> "$env"
mv "$folder/game-studio.service.new" "$folder/game-studio.service"
systemctl --user daemon-reload
systemctl --user enable game-studio
[ "$(loginctl show-user "$(id -un)" --property=Linger --value)" = yes ] ||
  echo "Turn lingering on, or the studio only runs while you are logged in: loginctl enable-linger" >&2
echo "Installed. The studio starts with the first deploy: bun scripts/deploy.ts"
' < "$unit"
