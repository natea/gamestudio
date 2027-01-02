import { createHash } from "node:crypto";
import {
  chmodSync,
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statfsSync,
  writeFileSync,
} from "node:fs";
import { basename, join } from "node:path";
import { type Checks, cleanEnv, runProgram } from "@studio/agent-runner";
import { createProject, MINECRAFT, type Resources, readJson, StudioError, tryPlan, writeJson } from "@studio/core";
import { type Answer, answerAgent } from "./ask.ts";
import { buildMod, type Gradle, type ModTest, testFolder, testMod } from "./checks.ts";
import { LiveGame, type Stage } from "./live.ts";
import { LinuxStage } from "./stage.ts";

const JAVA = {
  version: "25.0.5.1+2",
  arm64: {
    url: "https://github.com/adoptium/temurin25-binaries/releases/download/jdk-25.0.5.1%2B2/OpenJDK25U-jdk_aarch64_linux_hotspot_25.0.5.1_2.tar.gz",
    sha256: "c37879e0d08eeb1baa69fcbb7758cd455b7b1c0ceab1e2a136ccb1713c530984",
  },
  x64: {
    url: "https://github.com/adoptium/temurin25-binaries/releases/download/jdk-25.0.5.1%2B2/OpenJDK25U-jdk_x64_linux_hotspot_25.0.5.1_2.tar.gz",
    sha256: "760f91b22c3efc9bd1b64ff950598231be82928cc807e30691a0e7a2995a62c0",
  },
};

/** Shows the game in the browser. Its license is the MPL 2.0, and it stays a program of its own. */
const SELKIES = {
  version: "2.3.2",
  arm64: {
    url: "https://github.com/selkies-project/selkies/releases/download/2.3.2/selkies-2.3.2-aarch64-linux-gnu.tar.gz",
    sha256: "31f1e5835a039d2fd0bcb3d91048092c52f35850c501b18680c7db57a361c985",
  },
  x64: {
    url: "https://github.com/selkies-project/selkies/releases/download/2.3.2/selkies-2.3.2-x86_64-linux-gnu.tar.gz",
    sha256: "781328904f983c90be4971f82d9f4202e6507c5ebc0115eda7a7620a5ef35ae1",
  },
};

/** What playing in the browser needs. Tools from before it existed get it when the user agrees. */
export const PLAY_DOWNLOADS = [
  { name: `Selkies ${SELKIES.version}, which shows the game in the Play tab`, from: "selkies-project on GitHub, MPL 2.0 license", mb: 48 },
];

/** What the user agrees to. Sizes are in MB, from a real setup. */
export const DOWNLOADS = [
  { name: `Java ${JAVA.version}`, from: "Eclipse Adoptium", mb: 140 },
  { name: "Gradle 9.9.4, which builds the mod", from: "gradle.org", mb: 135 },
  { name: `Minecraft ${MINECRAFT.version} and its sounds and pictures`, from: "Mojang", mb: 550 },
  {
    name: `Fabric loader ${MINECRAFT.loader}, Fabric API ${MINECRAFT.fabricApi} and build libraries`,
    from: "fabricmc.net and Maven",
    mb: 180,
  },
  ...PLAY_DOWNLOADS,
];
/** Room for the tools, a blank mod to try them with, and the first real one. */
export const SPACE_GB = 4;
const PLAY_SPACE_GB = 1;

/** Every version the tools were set up with. Another set means setting up again. */
const SETUP = JSON.stringify({ ...MINECRAFT, java: JAVA.version });
const PLAY_SETUP = JSON.stringify({ selkies: SELKIES.version });

/** The trial's limits: a mod's tests must leave room for WanGP on the same computer. */
const LIMITS = ["-p", "MemoryMax=10G", "-p", "CPUQuota=600%"];
const MINUTES = 15;
const NEEDED = ["git", "tar", "unzip", "xvfb-run", "systemd-run"];

export interface Support {
  ok: boolean;
  reason: string;
}

export interface WorkshopState {
  version: string;
  loader: string;
  fabricApi: string;
  supported: boolean;
  reason: string;
  ready: boolean;
  /** Whether a mod can also be played in the browser. */
  playable: boolean;
  /** What is being set up now. */
  stage: string;
  error: string;
  downloads: typeof DOWNLOADS;
  spaceGb: number;
}

/** What the studio needs to make mods. Tests supply a stand-in. */
export interface ModWorkshop {
  state(): WorkshopState;
  start(): Promise<void>;
  setup(): Promise<void>;
  /** The readable code of the game, once it is there. */
  code: string | undefined;
  checks: Omit<Checks, "playtest"> & { playtest(root: string, signal?: AbortSignal): Promise<ModTest> };
  /** The game on the Play tab. */
  live: LiveGame;
  /** Whether the tools for playing in the browser are here. */
  readonly isPlayable: boolean;
  /** Runs an agent's `bun run build` and `playtest` until the returned function is called. */
  help(root: string): () => void;
  /** Lets a game that is on save its world first. */
  stop(): Promise<void>;
}

export interface WorkshopOptions {
  folder: string;
  resources: Resources;
  /** Tests can supply each of these. */
  gradle?: Gradle;
  support?: () => Promise<Support>;
  fetch?: (url: string, signal: AbortSignal) => Promise<Response>;
  freeBytes?: (folder: string) => number;
  java?: { url: string; sha256: string };
  selkies?: { url: string; sha256: string };
  stage?: Stage;
}

export async function linuxSupport(platform: string = process.platform, arch: string = process.arch): Promise<Support> {
  if (platform !== "linux")
    return {
      ok: false,
      reason:
        "Mods can only be built and tested by a studio on Linux for now. Run Game Studio on a Linux computer and open it from here: you can still play the mod on this computer.",
    };
  if (arch !== "arm64" && arch !== "x64") return { ok: false, reason: `Mods can't be tested on this computer's ${arch} processor.` };
  const missing = NEEDED.filter((name) => !Bun.which(name));
  if (missing.length)
    return {
      ok: false,
      reason: `Install ${missing.join(", ")} on the studio's computer first. On Ubuntu: sudo apt install git unzip xvfb`,
    };
  const limits = await runProgram(["systemd-run", "--user", "--scope", "-q", "true"], {
    cwd: "/",
    env: cleanEnv(),
    signal: AbortSignal.timeout(10000),
  }).catch(() => ({ code: 1 }));
  return limits.code === 0
    ? { ok: true, reason: "" }
    : {
        ok: false,
        reason: "systemd doesn't let the studio limit how much memory a mod's test may use, so mods can't be tested safely here.",
      };
}

export class Workshop implements ModWorkshop {
  private support: Support = { ok: false, reason: "Checking this computer." };
  private stage = "";
  private error = "";
  private last: Promise<unknown> = Promise.resolve();
  private stopping = new AbortController();
  readonly checks: ModWorkshop["checks"];
  readonly live: LiveGame;

  constructor(private options: WorkshopOptions) {
    const gradle: Gradle = (root, tasks, more) => this.one(() => this.gradle(root, tasks, more), more.signal);
    this.checks = {
      failed: "The mod failed its check. Find the cause of each problem and fix it. Do not weaken or remove a test to make it pass.",
      build: (root, signal) => buildMod(gradle, root, signal),
      playtest: (root, signal) => testMod(gradle, root, signal),
    };
    const stage = options.stage ?? new LinuxStage({ ...this.places, log: this.at("screen.log") });
    this.live = new LiveGame(stage, join(options.resources.templates, "play", "world"));
  }

  private get places() {
    return { selkies: this.at("selkies"), player: this.at("player"), java: this.at("java"), gradle: this.at("gradle") };
  }

  private at(...names: string[]) {
    return join(this.options.folder, ...names);
  }
  private get isReady() {
    return existsSync(this.at("ready.json")) && (readJson(this.at("ready.json")) as { setup?: string }).setup === SETUP;
  }
  /** Whether the tools for playing in the browser are here. */
  get isPlayable() {
    return this.isReady && existsSync(this.at("play.json")) && (readJson(this.at("play.json")) as { setup?: string }).setup === PLAY_SETUP;
  }
  get code() {
    return this.isReady ? this.at("code") : undefined;
  }

  state(): WorkshopState {
    // Only what is missing is asked for.
    const more = this.isReady && !this.isPlayable;
    return {
      version: MINECRAFT.version,
      loader: MINECRAFT.loader,
      fabricApi: MINECRAFT.fabricApi,
      supported: this.support.ok,
      reason: this.support.reason,
      ready: this.support.ok && this.isReady,
      playable: this.support.ok && this.isPlayable,
      stage: this.stage,
      error: this.error,
      downloads: more ? PLAY_DOWNLOADS : DOWNLOADS,
      spaceGb: more ? PLAY_SPACE_GB : SPACE_GB,
    };
  }

  async start() {
    this.support = await (this.options.support ?? linuxSupport)();
    if (!this.isPlayable || !this.support.ok) return;
    // A newer studio can play files in another way.
    this.makePlayer();
    await this.live.start();
  }

  stop() {
    this.stopping.abort();
    return this.live.stop();
  }

  /** One build or test at a time, in the order they were asked for. */
  private async one<T>(work: () => Promise<T>, signal?: AbortSignal): Promise<T> {
    const before = this.last;
    const mine = before.then(() => {
      signal?.throwIfAborted();
      return work();
    });
    this.last = mine.catch(() => {});
    return mine;
  }

  private async gradle(root: string, tasks: string[], { screen, signal }: Parameters<Gradle>[2]) {
    if (this.options.gradle) return this.options.gradle(root, tasks, { screen, signal });
    const unit = `gamestudio-mod-${crypto.randomUUID()}`;
    const limit = AbortSignal.timeout(MINUTES * 60000);
    const end = AbortSignal.any([limit, this.stopping.signal, ...(signal ? [signal] : [])]);
    // Gradle starts helpers that outlive it when it is ended. Stopping the unit ends them all.
    const stop = () => void Bun.spawn(["systemctl", "--user", "stop", `${unit}.scope`], { stdout: "ignore", stderr: "ignore" });
    end.addEventListener("abort", stop, { once: true });
    try {
      const run = await runProgram(
        [
          ...["systemd-run", "--user", "--scope", "-q", `--unit=${unit}`, ...LIMITS, "nice", "-n", "19"],
          ...(screen ? ["xvfb-run", "-a", "-s", "-screen 0 1280x720x24"] : []),
          ...["./gradlew", ...tasks, "--console=plain", "--no-daemon"],
        ],
        { cwd: root, env: cleanEnv({ JAVA_HOME: this.at("java"), GRADLE_USER_HOME: this.at("gradle") }), signal: end },
      );
      if (limit.aborted) return { code: 1, log: `What went wrong:\nIt took longer than ${MINUTES} minutes and was stopped.` };
      return { code: run.code, log: `${run.out}\n${run.err}` };
    } finally {
      end.removeEventListener("abort", stop);
    }
  }

  help(root: string) {
    return answerAgent(root, async (wanted, signal): Promise<Answer> => {
      const wrong = tryPlan(root);
      if (wrong.length) return { ok: false, text: `The list of pictures needs a change first:\n${wrong.join("\n")}` };
      const built = wanted === "build" && (await this.checks.build(root, signal));
      if (built) return { ok: built.ok, text: built.ok ? "The mod and its tests compile." : `The build failed:\n${built.error}` };
      const tested = await this.checks.playtest(root, signal);
      const shots = tested.screenshots.map((name) => `.studio/playtest/${name}`).join(", ");
      const look = shots && `\nLook at these screenshots before you finish: ${shots}`;
      return tested.ok
        ? { ok: true, text: `The mod passed its tests, on a server and in the real game.${look}` }
        : {
            ok: false,
            text: `The mod failed:\n${tested.problems.map((problem) => `- ${problem}`).join("\n")}\nFull logs: .studio/playtest/server.log and client.log${look}`,
          };
    });
  }

  /** Downloads everything once, after the user agreed, and proves it with a blank mod. Started again after a problem, it starts clean. */
  async setup() {
    if (!this.support.ok) throw new StudioError(this.support.reason);
    if (this.stage) throw new StudioError("The Minecraft tools are being set up already.");
    if (this.isPlayable) return;
    this.error = "";
    this.stage = "Checking the disk";
    const { signal } = this.stopping;
    try {
      mkdirSync(this.options.folder, { recursive: true });
      const free = this.options.freeBytes?.(this.options.folder) ?? spaceIn(this.options.folder);
      const { spaceGb } = this.state();
      if (free < spaceGb * 1e9)
        throw new StudioError(`There is ${(free / 1e9).toFixed(1)} GB free, and the Minecraft tools need ${spaceGb} GB.`);
      if (!this.isReady) await this.getTools(signal);
      await this.getSelkies(signal);
      this.makePlayer();
      writeJson(this.at("play.json"), { setup: PLAY_SETUP, at: new Date().toISOString() });
    } catch (error) {
      this.error = error instanceof Error ? error.message : String(error);
      throw error;
    } finally {
      this.stage = "";
    }
  }

  private async getTools(signal: AbortSignal) {
    await this.getJava(signal);
    this.stage = "Downloading Minecraft and Fabric, and making a blank mod";
    const parent = this.at("trying");
    rmSync(parent, { recursive: true, force: true });
    const { root } = await createProject(parent, this.options.resources, {
      kind: "minecraft",
      name: "Blank mod",
      description: "Blank mod",
    });
    const sources = await this.one(() => this.gradle(root, ["genSources"], { signal }), signal);
    if (sources.code !== 0) throw new StudioError(`Minecraft could not be prepared.\n${tailOf(sources.log)}`);
    this.stage = "Testing the blank mod in the game";
    const tested = await this.checks.playtest(root, signal);
    if (!tested.ok) throw new StudioError(`A blank mod did not pass its test on this computer.\n${tested.problems.join("\n")}`);
    cpSync(testFolder(root), this.at("blank-test"), { recursive: true });
    this.stage = "Unpacking the game's code for the coding agent";
    await this.getCode(root, signal);
    rmSync(parent, { recursive: true, force: true });
    writeJson(this.at("ready.json"), { setup: SETUP, at: new Date().toISOString() });
  }

  /** The project that plays a mod's file. It is the studio's own, so an agent can change a mod while it is being played. */
  private makePlayer() {
    const { player } = this.places;
    const { templates } = this.options.resources;
    mkdirSync(player, { recursive: true });
    for (const part of ["gradle", "gradlew"]) cpSync(join(templates, "fabric", part), join(player, part), { recursive: true });
    chmodSync(join(player, "gradlew"), 0o755);
    cpSync(join(templates, "play", "build.gradle"), join(player, "build.gradle"));
    const values: Record<string, string> = {
      ID: "player",
      MINECRAFT: MINECRAFT.version,
      LOADER: MINECRAFT.loader,
      LOOM: MINECRAFT.loom,
      FABRIC_API: MINECRAFT.fabricApi,
    };
    for (const name of ["gradle.properties", "settings.gradle"])
      writeFileSync(
        join(player, name),
        readFileSync(join(templates, "fabric", name), "utf8").replace(/\{\{([A-Z_]+)\}\}/g, (_, key) => values[key]!),
      );
  }

  private async download(url: string, signal: AbortSignal): Promise<Response> {
    const response = await (this.options.fetch ?? ((address, end) => fetch(address, { signal: end })))(url, signal).catch(() => null);
    if (!response?.ok || !response.body)
      throw new StudioError(`${new URL(url).host} did not send the file${response ? ` (${response.status})` : ""}. Try again later.`);
    return response;
  }

  private async getJava(signal: AbortSignal) {
    if (existsSync(this.at("java", "release"))) return;
    this.stage = `Downloading Java ${JAVA.version}`;
    await this.getArchive("java", "Java", this.options.java ?? JAVA[process.arch === "arm64" ? "arm64" : "x64"], signal);
  }

  private async getSelkies(signal: AbortSignal) {
    this.stage = `Downloading Selkies ${SELKIES.version}`;
    const from = this.options.selkies ?? SELKIES[process.arch === "arm64" ? "arm64" : "x64"];
    await this.getArchive("selkies", "Selkies", from, signal);
  }

  /** Downloads one program, checks that it is the expected file, and unpacks it in its place. */
  private async getArchive(place: string, name: string, from: { url: string; sha256: string }, signal: AbortSignal) {
    const file = this.at(`${place}.tar.gz.part`);
    const fresh = this.at(`${place}-new`);
    rmSync(fresh, { recursive: true, force: true });
    try {
      const response = await this.download(from.url, signal);
      const hash = await save(response, file).catch(() => {
        throw new StudioError(`The download of ${name} was cut off. Try again.`);
      });
      if (hash !== from.sha256)
        throw new StudioError(
          `The ${name} download is not the file this version of Game Studio expects, so it was deleted and nothing was installed.`,
        );
      mkdirSync(fresh, { recursive: true });
      const unpacked = await runProgram(["tar", "-xzf", file, "-C", fresh, "--strip-components=1"], {
        cwd: fresh,
        env: cleanEnv(),
        signal,
      });
      if (unpacked.code !== 0) throw new StudioError(`${name} could not be unpacked. ${unpacked.err.trim().slice(-300)}`);
      rmSync(this.at(place), { recursive: true, force: true });
      renameSync(fresh, this.at(place));
    } finally {
      rmSync(file, { force: true });
    }
  }

  /** Mojang's and Fabric's code for agents to look names up in. Kept here only: it never enters a project or a release. */
  private async getCode(root: string, signal: AbortSignal) {
    const fresh = this.at("code-new");
    writable(fresh);
    rmSync(fresh, { recursive: true, force: true });
    const unzip = async (jar: string, folder: string, ...only: string[]) => {
      mkdirSync(folder, { recursive: true });
      // 11 means that nothing in the file matched.
      const run = await runProgram(["unzip", "-q", "-o", jar, ...only, "-d", folder], {
        cwd: this.options.folder,
        env: cleanEnv(),
        signal,
      });
      if (run.code > 1 && run.code !== 11) throw new StudioError(`${basename(jar)} could not be unpacked. ${run.err.trim().slice(-300)}`);
    };
    const find = (folder: string, pattern: string) =>
      existsSync(folder) ? [...new Bun.Glob(pattern).scanSync({ cwd: folder, absolute: true, dot: true })] : [];
    const sources = [
      ...find(join(root, ".gradle"), "**/*-sources.jar"),
      ...find(this.at("gradle", "caches", "fabric-loom"), "**/*-sources.jar"),
    ];
    for (const jar of sources.filter((path) => /minecraft/.test(path))) await unzip(jar, join(fresh, "minecraft"));
    // Loom splits the game into parts. Only the whole client has the data files.
    const client = this.at("gradle", "caches", "fabric-loom", MINECRAFT.version, "minecraft-client.jar");
    if (existsSync(client)) await unzip(client, join(fresh, "minecraft"), "data/*", "assets/*.json");
    if (!existsSync(join(fresh, "minecraft", "net", "minecraft")) || !existsSync(join(fresh, "minecraft", "data")))
      throw new StudioError("The game's code was not found after the setup, so agents could not look names up. Try again.");
    // Fabric publishes the readable code of each part next to the part itself.
    const parts = find(this.at("gradle", "caches", "modules-2", "files-2.1", "net.fabricmc.fabric-api"), "*/*/*/*.jar").filter(
      (path) => !/-sources\.jar$/.test(path),
    );
    for (const path of parts) {
      const [name, version] = path.split("net.fabricmc.fabric-api/")[1]!.split("/") as [string, string];
      const url = `https://maven.fabricmc.net/net/fabricmc/fabric-api/${[name, version, `${name}-${version}-sources.jar`].map(encodeURIComponent).join("/")}`;
      const jar = this.at("part-sources.jar");
      const response = await this.download(url, signal).catch(() => null);
      // A few parts have no code of their own.
      if (!response) continue;
      await save(response, jar);
      await unzip(jar, join(fresh, "fabric-api"));
      rmSync(jar, { force: true });
    }
    if (!existsSync(join(fresh, "fabric-api", "net"))) throw new StudioError("Fabric API's code could not be downloaded. Try again.");
    // Nobody changes these files, including an agent that was given the folder to read.
    await runProgram(["chmod", "-R", "a-w", fresh], { cwd: this.options.folder, env: cleanEnv(), signal });
    writable(this.at("code"));
    rmSync(this.at("code"), { recursive: true, force: true });
    chmodSync(fresh, 0o755);
    renameSync(fresh, this.at("code"));
  }
}

/** Writes a download to a file, and gives its hash. A connection that breaks off or goes quiet for a minute is an error. */
async function save(response: Response, path: string): Promise<string> {
  const hash = createHash("sha256");
  const file = Bun.file(path).writer();
  const reader = response.body!.getReader();
  try {
    while (true) {
      const quiet = Promise.withResolvers<never>();
      const timer = setTimeout(() => quiet.reject(new Error("quiet")), 60000);
      const { done, value } = await Promise.race([reader.read(), quiet.promise]).finally(() => clearTimeout(timer));
      if (done) return hash.digest("hex");
      hash.update(value);
      file.write(value);
      await file.flush();
    }
  } finally {
    void reader.cancel().catch(() => {});
    await file.end();
  }
}

const spaceIn = (folder: string) => {
  const { bavail, bsize } = statfsSync(folder);
  return bavail * bsize;
};
const tailOf = (log: string) => log.trim().slice(-1500);

/** Makes an old read-only copy deletable. */
function writable(folder: string) {
  if (!existsSync(folder)) return;
  chmodSync(folder, 0o755);
  for (const entry of readdirSync(folder, { withFileTypes: true })) if (entry.isDirectory()) writable(join(folder, entry.name));
}
