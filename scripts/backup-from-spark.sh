#!/bin/bash
# Copies the server's games and settings to this computer, as one folder per run. Files that did not change are shared
# with the run before, so a night takes little space. Keys and passwords are never copied.
#   BACKUP_HOST  the server's ssh name (spark). Empty means this computer, for tests.
#   BACKUP_FROM  the home folder there, when it is not the one ssh starts in
#   BACKUP_TO    where the copies go (~/Backups/game-studio)
# To restore one game: rsync -a <copy>/Games/<game>/ spark:Games/<game>/
set -euo pipefail
host=${BACKUP_HOST-spark}
from=${BACKUP_FROM:-.}
to=${BACKUP_TO:-$HOME/Backups/game-studio}
keep_days=14

remote() {
  if [ -n "$host" ]; then ssh -o BatchMode=yes -o ConnectTimeout=30 "$host" "$1"; else sh -c "$1"; fi
}
copy() {
  local code=0
  rsync -a "$@" || code=$?
  # 24: a file was deleted while it was copied, which is normal while a game is being changed.
  [ "$code" = 0 ] || [ "$code" = 24 ]
}
copies() { find "$to" -mindepth 1 -maxdepth 1 -type d -name '20??-??-??_??????' | sort; }

umask 077
mkdir -p "$to"
last=$(copies | tail -n 1)
name=$(date +%Y-%m-%d_%H%M%S)
work=$to/$name.partial
rm -rf "$to"/*.partial
mkdir -p "$work/Games" "$work/settings"

copy ${last:+"--link-dest=$last/Games"} \
  --exclude='/*/node_modules/' --exclude='/*/dist/' --exclude=secrets.json --exclude=link-key \
  "${host:+$host:}$from/Games/" "$work/Games/"
# Named one by one: everything else there is a secret or can be made again.
copy "${host:+$host:}$from/.gamestudio/settings.json" "$work/settings/"

# Only a finished copy gets its real name, and only then is it reported.
mv "$work" "$to/$name"
remote "date -u +%Y-%m-%dT%H:%M:%SZ > '$from/.gamestudio/last-backup'"

oldest=$(date -v-${keep_days}d +%Y-%m-%d_%H%M%S 2>/dev/null || date -d "$keep_days days ago" +%Y-%m-%d_%H%M%S)
copies | while read -r one; do
  if [[ $(basename "$one") < $oldest ]]; then rm -rf "$one"; fi
done
echo "Saved $to/$name"
