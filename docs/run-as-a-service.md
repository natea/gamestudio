# Run the studio on a server

The studio can run all the time on a Linux computer that nobody is logged in to, such as one next to the graphics card. People open it over [Tailscale](https://tailscale.com). It starts with the computer, starts again after a crash, and is updated with one command from the computer you develop on.

The commands below use `spark` as the server's ssh name, which is also what the scripts use when you don't name one. They were written for Ubuntu on arm64.

## Set it up once

On the server you need:

- Tailscale, with the server's name on your network.
- Git, and Chromium's headless shell for the playtests: `bunx playwright install --only-shell chromium`. The full Chromium can hang on a server without a screen, so the headless shell is used when both are there.
- A coding agent, signed in. [Set up the coding agents](coding-agents.md) has the commands for a server. Over ssh, open the sign-in link on your own computer.
- For Minecraft mods: `sudo apt install unzip xvfb`. The studio downloads the rest after you agree in the browser. See [Make Minecraft mods](install.md#make-minecraft-mods).
- Lingering, so services run with nobody logged in: `loginctl enable-linger`.

Then, from a checkout of this repository on your own computer:

```sh
scripts/install-service.sh spark
bun scripts/deploy.ts
```

The first command copies [game-studio.service](../deploy/game-studio.service) and writes `~/.config/game-studio.env` on the server, with its Tailscale name and its browser. On a server with an NVIDIA card it also sets `CHROME_FLAGS`, so the playtest browser draws 3D on the card and not on the processor. The second builds the studio, puts it there and starts it.

To see the link, run this in a terminal and keep the answer to yourself. Whoever has it can do everything you can in the studio:

```sh
ssh spark '. ~/.config/game-studio.env; echo "http://$GAMESTUDIO_SHARE:4777/#$(cat ~/.gamestudio/link-key)"'
```

The link stays the same across restarts and updates.

## Speak your requests

On a server with an NVIDIA card and the CUDA toolkit, this adds a **Speak** button to the studio:

```sh
scripts/install-speech.sh spark
ssh spark systemctl --user restart game-studio   # when no game is being changed
```

It builds [whisper.cpp](https://github.com/ggml-org/whisper.cpp) on the server, downloads OpenAI's Whisper large-v3-turbo (1.6 GB, MIT license) and runs them as the service `game-studio-speech`. That answers only on the server itself, and uses about 2 GB of memory. Recordings go from the browser to the studio to that service, and are not saved.

Browsers only allow the microphone on a secure page. So the studio then also answers over HTTPS on the next port, 4778, with a certificate from Tailscale. The **Speak** link on the usual page opens it, and the usual address keeps working. This needs [HTTPS certificates](https://tailscale.com/kb/1153/enabling-https) turned on for your Tailscale network, and the studio's user allowed to ask for one: `sudo tailscale set --operator=$USER`. Tailscale's certificates are listed in a public log, so the server's name becomes public, but the server does not.

To use another whisper.cpp server, set `GAMESTUDIO_SPEECH` to its address. To remove speech, run `systemctl --user disable --now game-studio-speech` on the server and delete that line from `~/.config/game-studio.env`.

## Update it

```sh
bun scripts/deploy.ts
```

It deploys the commit you have checked out, which must be on `origin/main` with nothing uncommitted. Then it:

1. builds the program and copies it to `~/game-studio/releases/<version>-<commit>`
2. asks the studio to take no new changes, and waits until no game is being changed, tested or uploaded
3. starts the new version, and puts the old one back if the new one doesn't answer within a minute

Art and sound being made by WanGP don't hold it up. They enter their game after the restart.

| Option | |
| --- | --- |
| `--wait 60` | Wait up to 60 minutes for the studio to be idle, instead of 20. After that it stops and changes nothing |
| `--force` | Don't wait. A change in progress is undone, and its conversation says so |
| `--any-commit` | Deploy a commit that is not on `origin/main`, to try a branch |
| `--host name` | Another server |

**Settings**, **This studio** shows the version, the commit and when it was installed.

## Go back a version

The last five versions are kept. On the server, choose one and start it:

```sh
ls -t ~/game-studio/releases
ln -sfn releases/<version>-<commit> ~/game-studio/current
systemctl --user restart game-studio
```

`systemctl --user restart` doesn't wait for a change in progress. Check first that the health answer below says `"idle":true`.

## See how it is doing

The health check needs no key, and names no game or person:

```sh
curl http://<server's Tailscale name>:4777/health
```

| Field | |
| --- | --- |
| `version`, `commit`, `installed` | What is running, and since when it is there |
| `idle`, `busy` | Whether a restart would undo anything, and how many games are being changed |
| `backup`, `backupLate` | The last backup, and whether it is missing or more than 36 hours old |

On the server:

```sh
systemctl --user status game-studio
journalctl --user -u game-studio -f
```

If it doesn't start, the log says why. `Tailscale has no address here yet` means it is waiting for Tailscale, and it keeps trying.

The service may use up to 32 GB of memory and gives way to other programs on the CPU, so building a game doesn't stop WanGP on the same computer. Change the limits in the unit file and run `scripts/install-service.sh` again.

A Minecraft mod's build and tests run outside the service, one at a time, each with at most 10 GB of memory, 6 processor cores and the lowest priority. They end after 15 minutes at the latest. To see one while it runs: `systemctl --user list-units "gamestudio-mod-*"`.

A mod that is played in the browser also runs outside the service, in four units: the game with at most 8 GB of memory and 4 processor cores, and its screen, its sound and the program that sends both with at most 4 GB and 3 cores each. To see them: `systemctl --user list-units "gamestudio-play-*"`. When the service stops or restarts, the game saves its world and ends.

Playing from another computer needs a secure address, like [speaking](#speak-your-requests) does. The studio asks Tailscale for the certificate when it starts with the program for playing installed, so restart the service once after that download.

## Where keys and passwords are kept

A server has no unlocked keychain, so the service keeps them in `~/.gamestudio/secrets.json`. Only the user it runs as can read that file, but it is not encrypted: anything else running as that user can read it too. They are never in a game's folder, the log or a backup. Settings says which place is in use.

Without the service, the studio tries the keychain when it starts and uses the file only if saving there doesn't work. `GAMESTUDIO_SECRETS=file` always uses the file.

## Move your games there

This copies every game with its conversation, versions and assets, and the settings. Keys and passwords are not copied: enter them again in Settings on the server.

```sh
bun scripts/migrate-to-spark.ts        # shows what would be copied
bun scripts/migrate-to-spark.ts --go   # copies it, then builds and plays every game there
```

Stop the studio on your own computer before `--go`. Nothing on your computer is changed, so to go back, stop the service (`systemctl --user stop game-studio`) and start your own studio as before. Changes made on the server in the meantime are not copied back.

## Back up the games

A Mac can fetch a copy every night. Each run makes a folder in `~/Backups/game-studio`, and the last 14 days are kept. Files that didn't change share their space. Packages, builds and all keys are left out.

Try it once, then have it done every night at 3:30:

```sh
scripts/backup-from-spark.sh

app="$HOME/Library/Application Support/game-studio"
mkdir -p "$app"
cp scripts/backup-from-spark.sh "$app/"
sed "s#HOME_FOLDER#$HOME#" deploy/game-studio-backup.plist > ~/Library/LaunchAgents/game-studio-backup.plist
launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/game-studio-backup.plist
```

The script is copied because macOS keeps background jobs out of the Documents folder. The Mac must be able to `ssh spark` without typing a password. The log is `~/Library/Logs/game-studio-backup.log`. When a night is missed, Settings says so.

To restore one game, move what is left of it away on the server, then copy it back:

```sh
rsync -a ~/Backups/game-studio/<date>/Games/<game>/ spark:Games/<game>/
```

The Minecraft tools are not in the backup, because the studio can download them again.

## Publish to itch.io from a server

Uploading works. butler, itch.io's upload tool, has a build for Linux on arm64: put it in `~/.local/bin`, and run `butler login` over ssh. Open the address it shows on your own computer. The page it ends on doesn't load, so copy that page's address and paste it into the terminal.

Filling in the game's page does not work, because it needs a browser window you can sign in to. The Release tab says so, and offers the text and pictures to copy by hand. They are on the server, in the folder the tab names.

## Develop beside it

```sh
bun run studio:dev
```

This starts a studio on port 4787 with a "Development" label on every screen. It has its own settings (`~/.gamestudio-dev`), games (`~/Games-dev`) and link key, so it can't open or change the real games.
