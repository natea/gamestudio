import { cpSync, existsSync, renameSync, rmSync } from "node:fs";
import { basename, join } from "node:path";
import { type AgentEvent, type AgentId, type AgentRunner, type Checks, type Limits, runRequest } from "@studio/agent-runner";
import * as core from "@studio/core";
import { type GameServer, serveGame } from "@studio/playtest";

export interface Message {
  from: "user" | "studio" | "problem";
  text: string;
  at: string;
}

interface Conversation {
  /** The agent the session belongs to. Missing in conversations from before agents could be chosen, which were Claude Code's. */
  agent?: AgentId;
  session?: string;
  messages: Message[];
}

export interface Tools {
  /** The chosen coding agent, asked again for every request. */
  agent: () => { id: AgentId; name: string; runner: AgentRunner };
  /** Write the instructions and skills every agent reads, undoing any change an agent made to them. */
  guidance?: () => void;
  checks: Checks;
  provider: () => core.RenderProvider | null;
  limits: () => Limits;
  /** Start making new assets without waiting for approval. */
  makeAssets?: () => boolean;
  butler?: string;
}

const FIRST = (description: string) => `Make the first playable version of this game:

${description}

Make it small but complete: a clear goal, something in the way, a win and a loss or an ending, and a way to start again. It should feel good to control. Show the controls on screen.
Use placeholders for all art and sound, and list everything worth generating in assets/plan.json: the main sprites or models, backgrounds or textures, one music loop and the important sounds. Write descriptions that share one art style.`;

/** One open game. Only one thing changes it at a time. */
export class OpenProject {
  readonly assets: core.AssetService;
  private talk: Conversation;
  private work: {
    kind: "request" | "assets" | "restore" | "release";
    stage: string;
    log: string[];
    started: number;
    stop?: AbortController;
  } | null = null;
  private server: GameServer;
  /** Changes whenever the preview has new content. */
  private preview = 0;

  constructor(
    readonly root: string,
    private tools: Tools,
  ) {
    this.assets = new core.AssetService(root, tools.provider);
    this.talk = existsSync(this.talkPath) ? (core.readJson(this.talkPath) as Conversation) : { messages: [] };
    this.server = serveGame(() => this.previewFolder, { sandbox: true });
  }

  get id() {
    return basename(this.root);
  }
  private get talkPath() {
    return join(this.root, ".studio", "conversation.json");
  }
  private get workPath() {
    return join(this.root, ".studio", "working.json");
  }
  private get previewFolder() {
    return join(this.root, ".studio", "preview");
  }

  private say(from: Message["from"], text: string) {
    this.talk.messages.push({ from, text, at: new Date().toISOString() });
    core.writeJson(this.talkPath, this.talk);
  }

  /** Run one change. Others are refused until it ends. */
  private async exclusive<T>(
    kind: NonNullable<typeof this.work>["kind"],
    stage: string,
    work: (signal: AbortSignal) => Promise<T>,
  ): Promise<T> {
    if (this.work) throw new core.StudioError("The game is being changed right now. Wait for that to finish, or stop it.");
    const stop = new AbortController();
    this.work = { kind, stage, log: [], started: Date.now(), stop };
    try {
      return await work(stop.signal);
    } finally {
      this.work = null;
    }
  }

  private stage(text: string) {
    if (this.work) this.work.stage = text;
  }

  private show() {
    const next = `${this.previewFolder}-next`;
    rmSync(next, { recursive: true, force: true });
    cpSync(join(this.root, "dist"), next, { recursive: true });
    rmSync(this.previewFolder, { recursive: true, force: true });
    renameSync(next, this.previewFolder);
    this.preview++;
  }

  /** First build of a new project, so there is always a state to return to. */
  async begin() {
    const info = core.openProject(this.root);
    this.say("user", info.description);
    await this.exclusive("request", "Setting up the project", async (signal) => {
      const built = await this.tools.checks.build(this.root, signal);
      if (!built.ok) throw new core.StudioError(built.error ?? "The project could not be built.");
      await core.saveCheckpoint(this.root, "Starting point");
      this.show();
    });
    await this.change(FIRST(info.description), "First playable version");
  }

  /** After the studio closed in the middle of a change, go back to the last state that worked. */
  async recover() {
    if (!existsSync(this.workPath)) return;
    await core.discardAttempt(this.root);
    rmSync(this.workPath, { force: true });
    this.say("problem", "The studio closed while it was changing the game, so that change was undone. Ask again to retry it.");
  }

  async ask(text: string) {
    if (!text.trim()) throw new core.StudioError("Write what you want to change.");
    if (this.work) throw new core.StudioError("The game is being changed right now. Wait for that to finish, or stop it.");
    const status = await this.tools.agent().runner.detect();
    if (!status.ready) throw new core.StudioError(status.reason);
    this.say("user", text.trim());
    await this.change(text.trim(), text.trim());
  }

  private async change(request: string, label: string) {
    const agent = this.tools.agent();
    // Another agent can't continue this one's conversation. The game itself holds everything that matters.
    if ((this.talk.agent ?? "claude") !== agent.id && this.talk.session) {
      this.talk.session = undefined;
      this.say("studio", `${agent.name} takes over from here, in a new conversation. Every earlier version is still in History.`);
    }
    this.talk.agent = agent.id;
    try {
      this.tools.guidance?.();
      const result = await this.exclusive("request", "Starting", async (signal) => {
        core.writeJson(this.workPath, { label });
        try {
          return await runRequest({
            root: this.root,
            request,
            label,
            runner: agent.runner,
            checks: this.tools.checks,
            limits: this.tools.limits(),
            session: this.talk.session,
            signal,
            onEvent: (event) => this.hear(event),
          });
        } finally {
          rmSync(this.workPath, { force: true });
        }
      });
      this.talk.session = result.session;
      if (result.outcome === "ready") {
        this.show();
        this.say("studio", result.summary || "Done.");
        this.makeNew();
      } else if (result.outcome === "stopped") this.say("studio", "Stopped. The game is back to the last version that worked.");
      else
        this.say(
          "problem",
          `This change didn't work out, so the game is back to the last version that did.\n\n${result.problems.join("\n")}`,
        );
    } catch (error) {
      this.say("problem", error instanceof Error ? error.message : String(error));
    }
  }

  /**
   * Start making the assets that are still placeholders and were never asked for, unless the user approves each one.
   * An asset that was tried before, or that needs a license condition confirmed, waits for the user.
   */
  private makeNew() {
    if (!this.tools.makeAssets?.() || !this.tools.provider()) return;
    const info = core.openProject(this.root);
    const tried = new Set(this.assets.list().map((job) => job.asset));
    const ids = core
      .loadManifest(this.root)
      .assets.filter(
        (asset) => !asset.current && !tried.has(asset.id) && !core.unsupported(asset) && !core.modelsFor(asset.type, info).blockedBy.length,
      )
      .map((asset) => asset.id);
    if (!ids.length) return;
    try {
      this.assets.approve(ids);
      this.say(
        "studio",
        `Making ${ids.length} ${ids.length === 1 ? "asset" : "assets"}: ${ids.join(", ")}. Each one enters the game when it is ready.`,
      );
    } catch (error) {
      this.say("problem", error instanceof Error ? error.message : String(error));
    }
  }

  private hear(event: AgentEvent | { kind: "stage"; text: string }) {
    if (!this.work) return;
    if (event.kind === "stage") this.work.stage = event.text;
    if (this.work.log.at(-1) !== event.text) this.work.log.push(event.text);
    this.work.log.splice(0, this.work.log.length - 60);
  }

  stop() {
    this.work?.stop?.abort();
  }

  /** Build and play the game as it is now, then keep it as a checkpoint and show it. */
  private async check(label: string, signal: AbortSignal): Promise<string[]> {
    this.stage("Building");
    const built = await this.tools.checks.build(this.root, signal);
    if (!built.ok) return [built.error ?? "The build failed."];
    this.stage("Testing");
    const played = await this.tools.checks.playtest(this.root);
    if (!played.ok) return played.problems;
    await core.saveCheckpoint(this.root, label);
    this.show();
    return [];
  }

  /** Change which asset files are used. Undone if the game no longer passes its test. */
  async swap(label: string, change: () => void) {
    await this.exclusive("assets", "Updating assets", async (signal) => {
      await core.keepOutsideEdits(this.root);
      const before = core.loadManifest(this.root).assets.map((asset) => [asset.id, asset.current] as const);
      change();
      const problems = await this.check(label, signal);
      if (!problems.length) return;
      for (const [id, n] of before) core.useVersion(this.root, id, n);
      await core.saveCheckpoint(this.root, "Kept the previous assets");
      throw new core.StudioError(`The game failed its test with the new file, so it still uses the old one. ${problems.join(" ")}`);
    });
  }

  /** Edit the asset list. Nothing the game shows changes, so it needs no test. */
  async edit(label: string, change: () => void) {
    await this.exclusive("assets", "Saving", async () => {
      await core.keepOutsideEdits(this.root);
      change();
      await core.saveCheckpoint(this.root, label, true);
    });
  }

  /** Follow asset jobs. Finished files enter the game one batch at a time, never during another change. */
  async tick() {
    if (!this.assets.active.length) return;
    await this.assets.tick(false);
    if (this.work || !this.assets.active.some((job) => job.finished)) return;
    const before = core.loadManifest(this.root);
    await this.arrive(before, () => this.assets.tick());
  }

  private async arrive(before: core.Manifest, bring: () => Promise<string[]> | string[]) {
    try {
      await this.exclusive("assets", "Adding finished assets", async (signal) => {
        await core.keepOutsideEdits(this.root);
        const ids = await bring();
        if (!ids.length) return;
        const names = ids.join(", ");
        const problems = await this.check(`Added ${names}`, signal);
        if (!problems.length) return this.say("studio", `${names} ${ids.length > 1 ? "are" : "is"} in the game.`);
        for (const id of ids) core.useVersion(this.root, id, before.assets.find((asset) => asset.id === id)?.current ?? 0);
        await core.saveCheckpoint(this.root, "Kept the previous assets");
        this.say("problem", `The game failed its test with the new ${names}, so it still uses the old version.\n\n${problems.join("\n")}`);
      });
    } catch (error) {
      this.say("problem", error instanceof Error ? error.message : String(error));
    }
  }

  /** Files that were held back may be fine after the license list, a condition or the release intent changed. */
  async recheck() {
    if (this.assets.clearable.length) await this.arrive(core.loadManifest(this.root), () => this.assets.recheck());
  }

  async restore(id: string) {
    await this.exclusive("restore", "Going back", async (signal) => {
      await core.restoreCheckpoint(this.root, id);
      const label = (await core.listCheckpoints(this.root)).find((one) => one.id === id)?.label ?? "an earlier version";
      const built = await this.tools.checks.build(this.root, signal);
      if (built.ok) this.show();
      this.say(
        built.ok ? "studio" : "problem",
        built.ok
          ? `Back to "${label}". Later versions are still in the list.`
          : `Back to "${label}", but it no longer builds: ${built.error}`,
      );
    });
    // The agent's memory describes a game that is no longer there.
    this.talk.session = undefined;
    core.writeJson(this.talkPath, this.talk);
  }

  /** Project settings are not part of a change, so they wait for one to end. */
  async settings(change: (info: core.ProjectInfo) => void) {
    await this.exclusive("assets", "Saving", async () => {
      const info = core.openProject(this.root);
      change(info);
      core.saveProject(this.root, info);
      await core.saveCheckpoint(this.root, "Changed project settings", true);
    });
    await this.recheck();
  }

  get releaseFolder() {
    return join(this.root, "release");
  }

  async release() {
    return this.exclusive("release", "Making the release", async (signal) => {
      await core.keepOutsideEdits(this.root);
      return core.exportRelease(this.root, this.releaseFolder, {
        build: (root) => this.tools.checks.build(root, signal),
        playtest: async (folder) => this.tools.checks.playtest(folder),
      });
    });
  }

  async publish(target: string, version: string) {
    return this.exclusive("release", "Uploading to itch.io", () =>
      core.publishToItch(this.releaseFolder, target, version, this.tools.butler),
    );
  }

  file(asset: string, n: number): string | null {
    const version = core
      .loadManifest(this.root)
      .assets.find((one) => one.id === asset)
      ?.versions.find((one) => one.n === n);
    return version ? join(this.root, version.file) : null;
  }

  keptFile(job: string): string | null {
    const kept = this.assets.list().find((one) => one.id === job)?.kept;
    return kept ? join(this.root, kept) : null;
  }

  async state() {
    const info = core.openProject(this.root);
    const manifest = core.loadManifest(this.root);
    const jobs = this.assets.list();
    const released = join(this.releaseFolder, "index.html");
    return {
      id: this.id,
      info,
      messages: this.talk.messages,
      work: this.work && {
        kind: this.work.kind,
        stage: this.work.stage,
        log: this.work.log,
        seconds: Math.round((Date.now() - this.work.started) / 1000),
      },
      checkpoints: await core.listCheckpoints(this.root),
      preview: existsSync(this.previewFolder) ? { url: this.server.url, build: this.preview } : null,
      assets: manifest.assets.map((asset) => ({
        ...asset,
        problem: core.unsupported(asset),
        needs: core.modelsFor(asset.type, info).blockedBy,
        job: jobs.filter((job) => job.asset === asset.id).at(-1) ?? null,
      })),
      problems: core.releaseProblems(manifest.assets, info),
      cost: core.costSummary(jobs),
      release: existsSync(released) ? { folder: this.releaseFolder, made: Bun.file(released).lastModified } : null,
      disclosure: core.disclosure(info, manifest),
    };
  }

  close() {
    this.stop();
    this.server.stop();
  }
}
