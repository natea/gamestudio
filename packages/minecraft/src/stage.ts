import { createHash, randomBytes } from "node:crypto";
import { closeSync, existsSync, mkdirSync, mkdtempSync, openSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { cleanEnv } from "@studio/agent-runner";
import { StudioError } from "@studio/core";
import type { RunningGame, RunningScreen, Stage } from "./live.ts";

/** Each part runs in a unit of its own, so its limits hold and nothing it starts is left behind. */
const LIMITS = {
  screen: ["-p", "MemoryMax=4G", "-p", "CPUQuota=300%"],
  game: ["-p", "MemoryMax=8G", "-p", "CPUQuota=400%"],
};
/** Where sockets belong. Only this user can look inside. */
const RUN = process.env.XDG_RUNTIME_DIR || tmpdir();
/** How long the game may take to save its world. */
const SAVE_SECONDS = 20;

interface LinuxScreen extends RunningScreen {
  env: Record<string, string>;
}

/** The real thing: a virtual screen, a sound server, Selkies, and the game started by Gradle. */
export class LinuxStage implements Stage {
  private name: string;

  constructor(
    private places: {
      /** Where Selkies is unpacked. */
      selkies: string;
      /** The project that plays a file. */
      player: string;
      java: string;
      gradle: string;
      log: string;
    },
  ) {
    // Several studios can run on one computer, and each may only end its own games.
    this.name = `gamestudio-play-${createHash("sha256").update(places.player).digest("hex").slice(0, 8)}`;
  }

  private unit(part: string, limits: string[], command: string[]) {
    return ["systemd-run", "--user", "--scope", "-q", `--unit=${this.name}-${part}`, ...limits, ...command];
  }

  /** systemd is found through XDG_RUNTIME_DIR, so a program that needs another one gets it behind systemd-run. */
  private inside(folder: string, program: string) {
    return ["env", `XDG_RUNTIME_DIR=${folder}`, `PULSE_RUNTIME_PATH=${folder}`, program];
  }

  private async end(...parts: string[]) {
    const units = parts.map((part) => `${this.name}-${part}.scope`);
    await Bun.spawn(["systemctl", "--user", "stop", ...units], { stdin: "ignore", stdout: "ignore", stderr: "ignore" }).exited;
  }

  async clean() {
    await this.end("game");
    await this.end("screen", "sound", "display");
    for (const name of readdirSync(RUN)) if (name.startsWith(`${this.name}-`)) rmSync(join(RUN, name), { recursive: true, force: true });
  }

  async screen(path: string): Promise<LinuxScreen> {
    await this.end("screen", "sound", "display");
    const { selkies } = this.places;
    // Short, because a socket's path can have about 100 letters.
    const folder = mkdtempSync(join(RUN, `${this.name}-`));
    const log = openSync(this.places.log, "w", 0o600);
    const spawn = (command: string[], env: Record<string, string>) =>
      Bun.spawn(command, { cwd: folder, env: cleanEnv(env), stdin: "ignore", stdout: log, stderr: log });
    const stop = async () => {
      await this.end("screen", "sound", "display");
      rmSync(folder, { recursive: true, force: true });
    };
    try {
      const cookie = join(folder, "xauth");
      writeFileSync(cookie, xauth(), { mode: 0o600 });
      const display = Bun.spawn(
        this.unit("display", LIMITS.screen, [
          ...["Xvfb", "-displayfd", "1", "-screen", "0", "1280x720x24", "-auth", cookie],
          ...["-s", "0", "-dpms", "-nolisten", "tcp", "-noreset"],
        ]),
        { cwd: folder, env: cleanEnv(), stdin: "ignore", stdout: "pipe", stderr: log },
      );
      const number = await Promise.race([firstLine(display.stdout), Bun.sleep(10000).then(() => "")]);
      if (!/^\d+$/.test(number)) throw new StudioError("The virtual screen for the game did not start.");

      const sound = join(folder, "sound");
      const libraries = join(selkies, "lib", "selkies");
      spawn(
        this.unit("sound", LIMITS.screen, [
          ...this.inside(folder, join(selkies, "libexec", "selkies", "pulseaudio")),
          ...["-n", "--exit-idle-time=-1", "--disable-shm=true", "--use-pid-file=no", "-p", modules(libraries)],
          ...["-L", "module-null-sink sink_name=output", "-L", `module-native-protocol-unix socket=${sound} auth-anonymous=1`],
        ]),
        { LD_LIBRARY_PATH: `${libraries}:${join(libraries, "pulse")}` },
      );
      await appears(sound, "The game's sound did not start.");

      const env = { DISPLAY: `:${number}`, XAUTHORITY: cookie, PULSE_SERVER: `unix:${sound}` };
      const socket = join(folder, "screen");
      const settings: Record<string, string | number | boolean> = {
        UNIX_SOCKET: socket,
        // In the environment and not on the command line, where other users of this computer could read it.
        SUBFOLDER: path,
        ENABLE_BASIC_AUTH: false,
        ENABLE_HTTPS: false,
        ENABLE_CLIPBOARD: false,
        FILE_TRANSFERS: "none",
        FILE_DIALOGS: false,
        COMMAND_ENABLED: false,
        DESKTOP: false,
        WM: false,
        MICROPHONE_ENABLED: false,
        WEBCAM_ENABLED: false,
        PRINTING_ENABLED: false,
        GAMEPAD_ENABLED: false,
        ENABLE_SHARING: false,
        ENABLE_DUAL_MODE: false,
        ENABLE_RESIZE: false,
        FRAMERATE: 60,
        ENCODER: "h264enc",
        UI_SHOW_SIDEBAR: false,
        // A game is played, not typed in, so held letters must repeat.
        KEYBOARD_KEYS_ONLY: true,
        KEYBOARD_SHORTCUTS: false,
        // On a Mac, Control with a click is a right click, in Minecraft too. On other computers it stays sprinting with a click.
        MAC_CTRL_CLICK_AS_RIGHT_CLICK: true,
      };
      const flags = Object.entries(settings).map(([name, value]) => [`SELKIES_${name}`, String(value)]);
      // Started without an argument, it opens a whole desktop with a screen of its own, and the player would be in that.
      const show = [...this.inside(folder, join(selkies, "bin", "selkies")), "--wayland=false"];
      const screen = spawn(this.unit("screen", LIMITS.screen, show), {
        ...env,
        ...Object.fromEntries(flags),
      });
      await appears(socket, "The program that shows the game did not start.");
      return { socket, env, ended: Promise.race([display.exited, screen.exited]), stop };
    } catch (error) {
      await stop();
      throw error;
    } finally {
      closeSync(log);
    }
  }

  game(folder: string, screen: RunningScreen): RunningGame {
    const path = join(folder, "game.log");
    mkdirSync(folder, { recursive: true });
    const log = openSync(path, "w", 0o600);
    const { java, gradle, player } = this.places;
    const child = Bun.spawn(
      this.unit(
        "game",
        [...LIMITS.game, "-p", `TimeoutStopSec=${SAVE_SECONDS}`],
        ["nice", "-n", "10", "./gradlew", "play", `-Pfolder=${folder}`, "--offline", "--console=plain", "--no-daemon"],
      ),
      {
        cwd: player,
        env: cleanEnv({ ...(screen as LinuxScreen).env, ALSOFT_DRIVERS: "pulse", JAVA_HOME: java, GRADLE_USER_HOME: gradle }),
        stdin: "ignore",
        stdout: log,
        stderr: log,
      },
    );
    closeSync(log);
    let stopping: Promise<void> | null = null;
    return {
      ended: child.exited,
      log: () => readFileSync(path, "utf8"),
      stop: () => {
        // Asked again until it is gone: right after the start there is no unit to stop yet.
        stopping ??= (async () => {
          while (child.exitCode === null && child.signalCode === null) {
            await this.end("game");
            await Promise.race([child.exited, Bun.sleep(200)]);
          }
        })();
        return stopping;
      },
    };
  }

  heat() {
    const zones = "/sys/class/thermal";
    try {
      const found = readdirSync(zones)
        .filter((name) => name.startsWith("thermal_zone"))
        .flatMap((name) => {
          try {
            return [Number(readFileSync(join(zones, name, "temp"), "utf8")) / 1000];
          } catch {
            return [];
          }
        });
      return found.length ? Math.max(...found) : null;
    } catch {
      return null;
    }
  }
}

async function firstLine(stream: ReadableStream<Uint8Array>): Promise<string> {
  let text = "";
  for await (const part of stream) {
    text += new TextDecoder().decode(part);
    if (text.includes("\n")) break;
  }
  return text.trim();
}

async function appears(path: string, problem: string) {
  for (const end = Date.now() + 15000; !existsSync(path); await Bun.sleep(50)) if (Date.now() > end) throw new StudioError(problem);
}

function modules(libraries: string): string {
  const [found] = new Bun.Glob("**/module-null-sink.so").scanSync({ cwd: libraries, absolute: true });
  if (!found) throw new StudioError("The game's sound program is not complete. Set up live play again.");
  return join(found, "..");
}

/** A key for the virtual screen, valid for every name the computer has. Without it other users of the computer could look. */
function xauth(): Buffer {
  const field = (data: Buffer) => Buffer.concat([Buffer.from([data.length >> 8, data.length & 255]), data]);
  const none = Buffer.alloc(0);
  return Buffer.concat([Buffer.from([0xff, 0xff]), ...[none, none, Buffer.from("MIT-MAGIC-COOKIE-1"), randomBytes(16)].map(field)]);
}
