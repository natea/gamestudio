import { randomBytes } from "node:crypto";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { readJson, StudioError, writeJson } from "@studio/core";

/** A mod's tested file, as the Play tab offers it. */
export interface Playable {
  path: string;
  version: string;
  sha512: string;
}

/** A game that was started. */
export interface RunningGame {
  /** Its exit code, once it has ended for whatever reason. */
  ended: Promise<number>;
  /** What the game has written so far. */
  log(): string;
  /** Lets the game save its world, and waits until it is gone. */
  stop(): Promise<void>;
}

/** The screen and speakers nobody sees, and the program that sends them to a browser. */
export interface RunningScreen {
  /** A private socket, so nothing else on the computer or the network can look. */
  socket: string;
  ended: Promise<unknown>;
  stop(): Promise<void>;
}

/** What a live game needs of the computer. Tests supply a stand-in. */
export interface Stage {
  /** Ends what an earlier studio left behind when it was cut off. */
  clean(): Promise<void>;
  /** `path` is the prefix the browser reaches the screen under. */
  screen(path: string): Promise<RunningScreen>;
  /** Plays what is in this folder. */
  game(folder: string, screen: RunningScreen): RunningGame;
  /** The chip's temperature in °C, or null where it can't be read. */
  heat(): number | null;
}

export type Phase = "starting" | "playing" | "restarting" | "stopping" | "stopped" | "failed";

export interface LiveState {
  /** The mod being played, or played last. */
  project: string;
  phase: Phase;
  version: string;
  /** Why it stopped or failed, for the user. */
  why: string;
  /** The part of the game's log that says what went wrong. */
  reason: string;
  /** Where the browser finds the screen. Whoever knows it can play. */
  path: string;
  /** A copy of the world was made before this version, under this name in the game's list. */
  kept: string;
  /** The browser tab that shows the game, or "" when none does. The screen goes to one at a time. */
  tab: string;
}

/** WanGP pauses its work at 84 °C. The live game stops a little before that, so it gives way first. */
export const HOT = 82;
const IDLE_MINUTES = 10;
const START_SECONDS = 180;
const KEEP_WORLDS = 3;

/** Without these the game would pause when the browser looks elsewhere, and ask a new player questions. */
const OPTIONS = `pauseOnLostFocus:false
maxFps:60
renderDistance:10
onboardAccessibility:false
tutorialStep:none
`;

export const playFolder = (root: string) => join(root, ".studio", "play");
const worldIn = (folder: string) => join(folder, "saves", "world");

/** The names of a mod's items and blocks. Minecraft drops what it doesn't know from a world for good. */
export function thingsIn(jar: string): string[] {
  const run = Bun.spawnSync(["unzip", "-Z1", jar], { stderr: "ignore" });
  const names = run.stdout.toString().split("\n");
  return names.filter((name) => /^assets\/[^/]+\/(items|blockstates)\/.+\.json$/.test(name)).sort();
}

const clean = (line: string) => line.replace(/^(\[[^\]]*\]:?\s*)+(\([^)]*\)\s*)?/, "").trim();
/** What the game always complains about without an account, and says nothing about the mod. */
const USUAL = /realms|authlib|MinecraftClientHttp|user properties|yggdrasil|SignedJWT|telemetry/i;

/** The first error of a crash, with what caused it and the mod's own lines. */
export function crashReason(text: string): string {
  const lines = text.split("\n");
  const fatal = lines.findIndex((line) => /---- Minecraft Crash Report ----|Reported exception thrown|Incompatible mods? found/.test(line));
  const from = Math.max(fatal, 0);
  const at = lines.findIndex(
    (line, n) => n >= from && /(Exception|Error)\b.*|Incompatible mods?/.test(line) && !/^\s+at /.test(line) && !USUAL.test(line),
  );
  if (at < 0)
    return lines
      .filter((line) => line.trim())
      .slice(-8)
      .map(clean)
      .join("\n")
      .slice(-1500);
  const found: string[] = [];
  let frames = 0;
  for (const line of lines.slice(at, at + 150)) {
    if (/^\s+at /.test(line)) {
      if (frames++ < 6) found.push(line.trimEnd());
    } else if (found.length === 0 || /^Caused by:|^\s+- /.test(line)) {
      found.push(clean(line) || line);
      frames = 0;
    } else if (!line.trim()) break;
  }
  return found.join("\n").slice(0, 2500);
}

/** Plays one mod at a time in the real game. What is asked last wins, and nothing overlaps. */
export class LiveGame {
  private now: Omit<LiveState, "path" | "tab"> | null = null;
  private screen: RunningScreen | null = null;
  private game: RunningGame | null = null;
  private turn = 0;
  private last: Promise<void> = Promise.resolve();
  private timer: Timer | null = null;
  private played = 0;
  private tab = "";
  /** The same for as long as the studio runs, because the browser keeps the screen's settings by it. */
  readonly path = `/live/${randomBytes(24).toString("base64url")}/`;

  constructor(
    private stage: Stage,
    /** The world every mod starts with. */
    private world: string,
    private options: { idleSeconds?: number; startSeconds?: number; everySeconds?: number } = {},
  ) {}

  start() {
    this.last = this.stage.clean().catch((error) => console.error(error));
    return this.last;
  }

  state(): LiveState | null {
    return this.now && { ...this.now, path: this.path, tab: this.tab };
  }

  /** The screen's socket for an address below `path`. */
  get socket(): string | null {
    return this.screen?.socket ?? null;
  }

  /** From now on this tab shows the game, and any other stops showing it. */
  show(tab: string) {
    this.tab = tab;
  }

  /** This tab was closed. Another one may have the game by then. */
  leave(tab: string) {
    if (this.tab === tab) this.tab = "";
  }

  /** Somebody pressed a key or moved the mouse. */
  touch() {
    this.played = Date.now();
  }

  /** Whether this mod's game is on, or about to be. */
  on(project: string) {
    return this.now?.project === project && ["starting", "playing", "restarting"].includes(this.now.phase);
  }

  /** Starts a mod's game, after ending the one that is on. `fresh` deletes its world first. */
  play(project: string, root: string, file: Playable, { fresh = false }: { fresh?: boolean } = {}): Promise<void> {
    const again = this.on(project);
    return this.next({ project, phase: again ? "restarting" : "starting", version: file.version, why: "", reason: "", kept: "" }, (still) =>
      this.run(root, file, fresh, still),
    );
  }

  /** Puts a new version in the running game. Nothing happens when this mod isn't being played. */
  replace(project: string, root: string, file: Playable): Promise<void> {
    return this.on(project) ? this.play(project, root, file) : Promise.resolve();
  }

  stop(why = ""): Promise<void> {
    if (!this.now || ["stopped", "failed"].includes(this.now.phase)) return this.last;
    return this.next({ ...this.now, phase: "stopping", why, reason: "" }, async () => {
      await this.close();
      this.now = { ...this.now!, phase: "stopped" };
    });
  }

  /** What was asked before is cut short, and its turn is waited for. */
  private next(now: NonNullable<typeof this.now>, work: (still: () => boolean) => Promise<void>): Promise<void> {
    const turn = ++this.turn;
    const before = this.last;
    this.now = now;
    void this.game?.stop().catch((error) => console.error(error));
    this.last = before.then(async () => {
      const still = () => turn === this.turn;
      if (!still()) return;
      try {
        await work(still);
      } catch (error) {
        if (!still()) return;
        await this.close();
        if (!(error instanceof StudioError)) console.error(error);
        this.fail(error instanceof StudioError ? error.message : "The game could not be started.", "");
      }
    });
    return this.last;
  }

  private fail(why: string, reason: string) {
    this.now = { ...this.now!, phase: "failed", why, reason };
  }

  private async close() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    const { game, screen } = this;
    this.game = null;
    this.screen = null;
    await game?.stop();
    await screen?.stop();
  }

  private async run(root: string, file: Playable, fresh: boolean, still: () => boolean) {
    await this.game?.stop();
    if (!still()) return;
    this.game = null;
    const heat = this.stage.heat();
    if (heat !== null && heat >= HOT)
      throw new StudioError(
        `The studio's computer is too hot to start the game (${Math.round(heat)} °C). Let it cool down, then play again.`,
      );
    const folder = playFolder(root);
    this.now!.kept = this.prepare(folder, file, fresh);
    if (!this.screen) {
      const screen = await this.stage.screen(this.path);
      this.screen = screen;
      void screen.ended.then(() => {
        if (this.screen !== screen) return;
        ++this.turn;
        this.last = this.last
          .then(() => this.close())
          .then(() => this.fail("The picture of the game stopped. Play again to start it.", ""));
      });
    }
    if (!still()) return;
    const game = this.stage.game(folder, this.screen);
    this.game = game;
    this.touch();
    this.timer ??= setInterval(() => this.watch(), (this.options.everySeconds ?? 1) * 1000);
    const limit = Date.now() + (this.options.startSeconds ?? START_SECONDS) * 1000;
    let code: number | null = null;
    void game.ended.then((ended) => {
      code = ended;
    });
    const joined = () => /joined the game/.test(game.log());
    while (code === null && !joined() && still() && Date.now() < limit) await Bun.sleep(100);
    if (!still()) return;
    if (code !== null || !joined()) {
      const late = code === null;
      await this.close();
      return this.fail(
        late ? "The game took too long to open the world." : "The game stopped before you were in the world.",
        crashReason(crash(folder) || game.log()),
      );
    }
    this.now!.phase = "playing";
    this.touch();
    void game.ended.then((ended) => this.left(game, folder, ended));
  }

  /** The game ended, and nobody here asked it to. */
  private left(game: RunningGame, folder: string, code: number) {
    if (this.game !== game || this.now?.phase !== "playing") return;
    const report = crash(folder);
    ++this.turn;
    this.last = this.last
      .then(() => this.close())
      .then(() => {
        if (code === 0 && !report) this.now = { ...this.now!, phase: "stopped", why: "You left the game." };
        else this.fail("The game crashed.", crashReason(report || game.log()));
      });
  }

  private watch() {
    if (!this.now || !["playing", "starting", "restarting"].includes(this.now.phase)) return;
    const heat = this.stage.heat();
    if (heat !== null && heat >= HOT)
      void this.stop(
        `The studio's computer got too hot (${Math.round(heat)} °C), so the game was saved and stopped. Play again when it has cooled down. If it is making pictures or sounds, wait for those first.`,
      );
    else if (this.now.phase === "playing" && Date.now() - this.played >= (this.options.idleSeconds ?? IDLE_MINUTES * 60) * 1000)
      void this.stop(`Nobody played for ${IDLE_MINUTES} minutes, so the game was saved and stopped.`);
  }

  /** Puts the mod's file and a world in the folder. Gives the name of the world's copy when one was needed. */
  private prepare(folder: string, file: Playable, fresh: boolean): string {
    const world = worldIn(folder);
    const record = join(folder, "played.json");
    const jar = join(folder, "mod.jar");
    mkdirSync(join(folder, "saves"), { recursive: true });
    if (fresh) rmSync(world, { recursive: true, force: true });
    cpSync(file.path, `${jar}.new`);
    renameSync(`${jar}.new`, jar);
    // An old report must not pass for a new one.
    rmSync(join(folder, "crash-reports"), { recursive: true, force: true });
    if (!existsSync(join(folder, "options.txt"))) writeFileSync(join(folder, "options.txt"), OPTIONS);
    const things = thingsIn(jar);
    let kept = "";
    if (existsSync(world)) {
      const before = existsSync(record) ? (readJson(record) as { things: string[]; version: string }) : null;
      if (before?.things.some((one) => !things.includes(one))) kept = keep(folder, before.version);
    } else {
      cpSync(this.world, `${world}.new`, { recursive: true });
      renameSync(`${world}.new`, world);
    }
    writeJson(record, { things, version: file.version });
    return kept;
  }
}

/** Copies the world beside itself, where the game lists it too. The newest few are kept. */
function keep(folder: string, version: string): string {
  const saves = join(folder, "saves");
  const at = new Date().toISOString().slice(0, 19).replace("T", " ").replaceAll(":", ".");
  const name = `before ${at} (${version.replace(/[^\w.+-]/g, "")})`;
  cpSync(worldIn(folder), join(saves, name), { recursive: true });
  const old = readdirSync(saves)
    .filter((one) => one.startsWith("before "))
    .sort()
    .slice(0, -KEEP_WORLDS);
  for (const one of old) rmSync(join(saves, one), { recursive: true, force: true });
  return name;
}

/** The newest crash report of this run. */
function crash(folder: string): string {
  const reports = join(folder, "crash-reports");
  if (!existsSync(reports)) return "";
  const [newest] = readdirSync(reports)
    .map((name) => join(reports, name))
    .sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs);
  return newest ? readFileSync(newest, "utf8") : "";
}
