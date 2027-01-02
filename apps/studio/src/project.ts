import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { type AgentEvent, type AgentId, type AgentRunner, type Checks, type Limits, runRequest } from "@studio/agent-runner";
import * as core from "@studio/core";
import type { ItchPage } from "@studio/itch-page";
import {
  curseforgeFiles,
  disclosures,
  findModFile,
  findOnModrinth,
  type LiveGame,
  type ModFile,
  type ModRelease,
  type ModTest,
  makeModRelease,
  modrinthProject,
  nextVersion,
  type Sent,
  STORES,
  type StoreId,
  type StoreOptions,
  setLicense,
  testFolder,
  uploadToCurseForge,
  uploadToModrinth,
} from "@studio/minecraft";
import { type GameServer, type Share, serveGame } from "@studio/playtest";
import { StorePage, WRITE_PAGE } from "./store-page.ts";

export interface Message {
  from: "user" | "studio" | "problem";
  text: string;
  at: string;
  /** Files the user attached, kept in `.studio/attachments`. */
  files?: Attachment[];
}

/** A new asset version the agent asked for, waiting for the user. */
export interface Proposal {
  note: string;
  /** Attachment ids. */
  references: string[];
  at: string;
}

/** A picture on its way into a mod. Testing is not a state here, because a test ends with the studio. */
export interface Trial {
  version: number;
  /** held: it can't be read at its size. failed: the mod didn't pass with it. Both wait for the user. */
  state: "waiting" | "held" | "failed";
  why?: string;
}

interface Trials {
  waiting: Record<string, Trial>;
  /** What is in the mod right now only to be tested, and what was there before. Written down, so a restart can put it back. */
  run?: Record<string, { version: number; before: number; size: core.PixelSize }>;
}

/** Whether a mod has pictures waiting for their test, without opening it. */
export function hasPictures(root: string): boolean {
  const path = join(root, ".studio", "pictures.json");
  if (!existsSync(path)) return false;
  const { waiting, run } = core.readJson(path) as Trials;
  return run !== undefined || Object.values(waiting).some(({ state }) => state === "waiting");
}

/** The tested mod on the Play tab. */
export type ShownMod = Omit<ModFile, "path"> & { screenshots: string[]; made: string };

const PICTURE = /\.(png|jpe?g|webp)$/i;

export interface Attachment {
  id: string;
  name: string;
}

/** Most bytes for one attached file, and most files with one message. */
export const ATTACH_BYTES = 25 * 1048576;
export const ATTACH_COUNT = 10;
const ATTACHMENT_ID = /^[a-z0-9]{12}-[A-Za-z0-9._-]{1,120}$/;

interface Conversation {
  /** The agent the session belongs to. Missing in conversations from before agents could be chosen, which were Claude Code's. */
  agent?: AgentId;
  /** The user's own model server it was held on, when there was one. */
  server?: string;
  session?: string;
  messages: Message[];
}

export interface Tools {
  /** The chosen coding agent, asked again for every request. */
  agent: () => { id: AgentId; name: string; runner: AgentRunner; server?: string };
  /** Write the instructions and skills every agent reads, undoing any change an agent made to them. */
  guidance?: () => void;
  checks: Checks;
  provider: (type: core.AssetType, maker?: core.MakerId) => core.RenderProvider | null;
  limits: () => Limits;
  /** Start making new assets without waiting for approval. */
  makeAssets?: () => boolean;
  butler?: string;
  itch: () => ItchPage;
  share?: Share;
  /** The studio is about to restart, so nothing new begins by itself. */
  closing?: () => boolean;
  /** For a mod: answers the agent's build and test commands, the folder with the game's code, and the game on the Play tab. */
  mod?: { help: (root: string) => () => void; reads?: () => string | undefined; live: LiveGame; playable: () => boolean };
}

/** What became of sending a mod to one store. */
export type Upload = (Sent | { state: "sending"; link: string }) & {
  project: string;
  name: string;
  version: string;
  sha512: string;
  at: string;
};

interface ModReleaseRecord extends ModRelease {
  checkpoint: string;
  name: string;
  uploads: Partial<Record<StoreId, Upload>>;
}

/** What the user saw and agreed to, sent back as the confirmation. */
export interface StoreUpload {
  project: string;
  name: string;
  confirm: string;
  waitForMe?: boolean;
  disclosed?: boolean;
  /** The user looked and the file isn't there. */
  again?: boolean;
}
export const confirmation = (store: StoreId, project: string, name: string, release: Pick<ModRelease, "full" | "sha512">) =>
  `${store} ${project} ${name} ${release.full} ${release.sha512}`;

/** Which version of the game a release holds, and what was uploaded. */
interface ReleaseRecord {
  checkpoint: string;
  name: string;
  uploaded?: { target: string; version: string; checkpoint: string; at: string };
}

const FIRST = (description: string) => `Make the first playable version of this game:

${description}

Make it small but complete: a clear goal, something in the way, a win and a loss or an ending, and a way to start again. It should feel good to control. Show the controls on screen.
Use placeholders for all art and sound, and list everything worth generating in assets/plan.json: the main sprites or models, backgrounds or textures, one music loop and the important sounds. Write descriptions that share one art style.`;

const FIRST_MOD = (description: string) => `Make the first version of this Minecraft mod:

${description}

Make it small but complete: it does what is described, a player can get it in Survival and find it in the Creative inventory, and every name and hint is written out. It must work on a server and leave everything else in the game as it is.
Add a server test for each rule, and a client test that uses the mod like a player and takes screenshots that show it. Replace "First version." in CHANGELOG.md with what the mod does, and put a sentence about it at the start of the description in fabric.mod.json.`;

/** One open game or mod. Only one thing changes it at a time. */
export class OpenProject {
  readonly assets: core.AssetService;
  readonly page: StorePage;
  private talk: Conversation;
  private work: {
    kind: "request" | "assets" | "pictures" | "restore" | "release" | "page";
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
    this.page = new StorePage(root, {
      itch: tools.itch,
      build: (signal) => tools.checks.build(root, signal),
      playtest: () => tools.checks.playtest(root),
    });
    this.talk = existsSync(this.talkPath) ? (core.readJson(this.talkPath) as Conversation) : { messages: [] };
    this.server = serveGame(() => this.previewFolder, { sandbox: true, share: tools.share });
  }

  get id() {
    return basename(this.root);
  }
  get isMod() {
    return core.openProject(this.root).kind === "minecraft";
  }
  /** What to call it in a sentence. */
  private get thing() {
    return this.isMod ? "mod" : "game";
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

  private say(from: Message["from"], text: string, files?: Attachment[]) {
    this.talk.messages.push({ from, text, at: new Date().toISOString(), ...(files?.length ? { files } : {}) });
    core.writeJson(this.talkPath, this.talk);
  }

  /** Run one change. Others are refused until it ends. */
  private async exclusive<T>(
    kind: NonNullable<typeof this.work>["kind"],
    stage: string,
    work: (signal: AbortSignal) => Promise<T>,
  ): Promise<T> {
    if (this.work) throw this.inUse();
    const stop = new AbortController();
    this.work = { kind, stage, log: [], started: Date.now(), stop };
    try {
      return await work(stop.signal);
    } finally {
      this.work = null;
    }
  }

  private inUse() {
    return new core.StudioError(`The ${this.thing} is being changed right now. Wait for that to finish, or stop it.`);
  }

  private stage(text: string) {
    if (this.work) this.work.stage = text;
  }

  private async show() {
    const next = `${this.previewFolder}-next`;
    rmSync(next, { recursive: true, force: true });
    if (this.isMod) {
      // The file that just passed its tests, with the pictures from the game.
      const { path, ...file } = await findModFile(this.root);
      const shots = readdirSync(testFolder(this.root)).filter((name) => name.endsWith(".png"));
      mkdirSync(next, { recursive: true });
      cpSync(path, join(next, file.name));
      for (const name of shots) cpSync(join(testFolder(this.root), name), join(next, name));
      core.writeJson(join(next, "mod.json"), { ...file, screenshots: shots.sort(), made: new Date().toISOString() } satisfies ShownMod);
    } else cpSync(join(this.root, "dist"), next, { recursive: true });
    rmSync(this.previewFolder, { recursive: true, force: true });
    renameSync(next, this.previewFolder);
    this.preview++;
    // Whoever is playing the mod gets the version that just passed.
    const file = this.playable;
    if (file) void this.tools.mod?.live.replace(this.id, this.root, file);
  }

  /** The tested file, for the game on the Play tab. */
  private get playable() {
    const { shown } = this;
    return shown && { path: join(this.previewFolder, shown.name), version: shown.version, sha512: shown.sha512 };
  }

  /** Starts the real game with the tested mod. It takes a while, so the page follows it through the project's state. */
  play({ fresh = false, tab = "" } = {}) {
    const { mod } = this.tools;
    if (!mod) throw new core.StudioError("Only a Minecraft mod is played this way.");
    if (!mod.playable()) throw new core.StudioError("Playing in the browser is not set up yet.");
    if (!this.playable) throw new core.StudioError("There is no tested version to play yet.");
    mod.live.show(tab);
    void mod.live.play(this.id, this.root, this.playable, { fresh });
  }

  /** The running game moves to this browser tab, or the tab lets go of it. */
  showPlaying(tab: string, here: boolean) {
    const live = this.tools.mod?.live;
    if (here && live?.state()?.project === this.id) live.show(tab);
    if (!here) live?.leave(tab);
  }

  stopPlaying() {
    const live = this.tools.mod?.live;
    if (live?.state()?.project === this.id) void live.stop();
  }

  /** First build of a new project, so there is always a state to return to. */
  async begin() {
    const info = core.openProject(this.root);
    this.say("user", info.description);
    await this.exclusive("request", "Setting up the project", async (signal) => {
      const built = await this.tools.checks.build(this.root, signal);
      if (!built.ok) throw new core.StudioError(built.error ?? "The project could not be built.");
      await core.saveCheckpoint(this.root, "Starting point");
      // A blank mod has nothing to see, and only tested mods are offered for download.
      if (info.kind === "web") await this.show();
    });
    if (info.kind === "minecraft") await this.change(FIRST_MOD(info.description), "First version");
    else await this.change(FIRST(info.description), "First playable version");
  }

  /** After the studio closed in the middle of a change, go back to the last state that worked. */
  async recover() {
    // A picture's test also ends with the studio. What was there before goes back, and the test starts again by itself.
    if (this.trials().run) await this.putBack();
    if (!existsSync(this.workPath)) return;
    await core.discardAttempt(this.root);
    rmSync(this.workPath, { force: true });
    this.say("problem", `The studio closed while it was changing the ${this.thing}, so that change was undone. Ask again to retry it.`);
  }

  private get attachmentFolder() {
    return join(this.root, ".studio", "attachments");
  }

  /** Keep a file the user attached to a message. It stays outside the game, so it never ships. */
  attach(name: string, data: Uint8Array): Attachment {
    if (!data.length) throw new core.StudioError("That file is empty.");
    if (data.length > ATTACH_BYTES) throw new core.StudioError(`That file is larger than ${ATTACH_BYTES / 1048576} MB.`);
    const clean =
      basename(name)
        .replace(/[^A-Za-z0-9._-]+/g, "-")
        .replace(/^[.-]+/, "")
        .slice(-120) || "file";
    const id = `${crypto.randomUUID().replaceAll("-", "").slice(0, 12)}-${clean}`;
    mkdirSync(this.attachmentFolder, { recursive: true });
    writeFileSync(join(this.attachmentFolder, id), data);
    return { id, name: basename(name).slice(0, 200) || clean };
  }

  attachment(id: string): string | null {
    const path = join(this.attachmentFolder, id);
    return ATTACHMENT_ID.test(id) && existsSync(path) ? path : null;
  }

  /** The attachments a message names. Refused before anything is sent when one is missing. */
  attachments(files: Attachment[]): Attachment[] {
    if (files.length > ATTACH_COUNT) throw new core.StudioError(`Attach at most ${ATTACH_COUNT} files to one message.`);
    for (const file of files)
      if (!this.attachment(file.id)) throw new core.StudioError(`${file.name} is no longer attached. Add it again.`);
    return files.map((file) => ({ id: file.id, name: String(file.name).slice(0, 200) }));
  }

  async ask(text: string, files: Attachment[] = []) {
    const attached = this.attachments(files);
    if (!text.trim() && !attached.length) throw new core.StudioError("Write what you want to change.");
    if (this.work) throw this.inUse();
    const status = await this.tools.agent().runner.detect();
    if (!status.ready) throw new core.StudioError(status.reason);
    const said = text.trim();
    this.say("user", said, attached);
    const label = said || `Attached ${attached.map((file) => file.name).join(", ")}`;
    await this.change(attached.length ? `${said}\n\n${describeAttachments(attached)}` : said, label);
  }

  private async change(request: string, label: string) {
    const agent = this.tools.agent();
    // Another agent can't continue this one's conversation. The game itself holds everything that matters.
    const another = (this.talk.agent ?? "claude") !== agent.id;
    // A conversation from a large model can be too long for a local one, so it doesn't move between servers either.
    if ((another || this.talk.server !== agent.server) && this.talk.session) {
      this.talk.session = undefined;
      const who = another ? `${agent.name} takes over` : `${agent.name} continues with another model`;
      this.say("studio", `${who} from here, in a new conversation. Every earlier version is still in History.`);
    }
    this.talk.agent = agent.id;
    this.talk.server = agent.server;
    try {
      this.tools.guidance?.();
      const result = await this.exclusive("request", "Starting", async (signal) => {
        core.writeJson(this.workPath, { label });
        const done = this.isMod ? this.tools.mod?.help(this.root) : undefined;
        try {
          return await runRequest({
            root: this.root,
            request,
            label,
            runner: agent.runner,
            reads: this.isMod ? this.tools.mod?.reads?.() : undefined,
            checks: this.tools.checks,
            limits: this.tools.limits(),
            session: this.talk.session,
            signal,
            onEvent: (event) => this.hear(event),
          });
        } finally {
          done?.();
          rmSync(this.workPath, { force: true });
        }
      });
      this.talk.session = result.session;
      if (result.outcome === "ready") {
        await this.show();
        this.say("studio", result.summary || "Done.");
        this.makeNew();
        if (result.redo?.length) await this.redo(result.redo);
        if (result.page) {
          const offered = this.page.receive(result.page);
          this.say(
            "studio",
            `The store page is written. Read it on the Release tab.${offered.length ? " You had changed some of it, so your words stay until you choose the new ones." : ""}`,
          );
          await this.takePictures();
        }
      } else if (result.outcome === "stopped") this.say("studio", `Stopped. The ${this.thing} is back to the last version that worked.`);
      else
        this.say(
          "problem",
          `This change didn't work out, so the ${this.thing} is back to the last version that did.\n\n${result.problems.join("\n")}`,
        );
    } catch (error) {
      this.say("problem", error instanceof Error ? error.message : String(error));
    }
  }

  /**
   * Start making the assets that are still placeholders and were never asked for, unless the user approves each one.
   * An asset that was tried before, or that needs a license condition confirmed, waits for the user.
   */
  private get proposalPath() {
    return join(this.root, ".studio", "proposals.json");
  }

  /** New versions the agent asked for, waiting for the user's approval. */
  private proposals(): Record<string, Proposal> {
    return existsSync(this.proposalPath) ? (core.readJson(this.proposalPath) as Record<string, Proposal>) : {};
  }

  private propose(id: string, proposal: Proposal | null) {
    const all = this.proposals();
    if (proposal) all[id] = proposal;
    else delete all[id];
    core.writeJson(this.proposalPath, all);
  }

  /** Pictures the user attached to this game, as references for a render job. */
  private references(ids: string[]): core.StyleReference[] {
    return ids.map((id) => {
      const path = this.attachment(id);
      if (!path || !PICTURE.test(id)) throw new core.StudioError("A reference must be a PNG, JPEG or WebP picture you attached.");
      return { name: id, data: readFileSync(path) };
    });
  }

  /** Carry out the agent's requests for new versions of existing assets. Requests that can't be done are reported. */
  private async redo(requests: core.RedoRequest[]) {
    for (const request of requests) {
      const asset = core.loadManifest(this.root).assets.find((one) => one.id === request.id);
      const auto = asset !== undefined && this.makesAlone(asset.type);
      const refused = !asset
        ? `there is no asset called ${request.id}`
        : this.assets.active.some((job) => job.asset === request.id)
          ? `${request.id} is already being made`
          : (() => {
              const foreign = request.references.find((path) => {
                const id = path.replace(/^\.?\/?\.studio\/attachments\//, "");
                return id === path || !this.attachment(id) || !PICTURE.test(id);
              });
              return foreign ? `${foreign} is not a picture the user attached` : "";
            })();
      if (refused) {
        this.say("problem", `The coding agent asked for a new version of ${request.id}, but ${refused}, so nothing was made.`);
        continue;
      }
      try {
        if (request.description && request.description !== asset!.description)
          await this.edit(`Changed the description of ${request.id}`, () =>
            core.planAssets(this.root, [{ ...asset!, description: request.description! }]),
          );
        const references = request.references.map((path) => path.replace(/^\.?\/?\.studio\/attachments\//, ""));
        if (auto) {
          this.assets.approve([request.id], request.note, this.references(references));
          this.say("studio", `Making a new version of ${request.id}: ${request.note}`);
        } else {
          this.propose(request.id, { note: request.note, references, at: new Date().toISOString() });
          this.say("studio", `A new version of ${request.id} is waiting for your approval on the Assets tab: ${request.note}`);
        }
      } catch (error) {
        this.say("problem", error instanceof Error ? error.message : String(error));
      }
    }
  }

  /**
   * Start jobs the user approved on the Assets tab. A new version the agent proposed brings its note and references,
   * unless the user wrote their own.
   */
  generate(ids: string[], note?: string, references: string[] = []) {
    const proposals = this.proposals();
    const own = this.references(references);
    for (const id of ids) {
      const proposed = proposals[id];
      const useProposal = proposed && !note?.trim() && !references.length;
      this.assets.approve(
        [id],
        useProposal ? proposed.note : note,
        useProposal ? this.references(proposed.references.filter((one) => this.attachment(one))) : own,
      );
      if (proposed) this.propose(id, null);
    }
  }

  /** Whether this type is made without asking. What costs money always waits for the user. */
  private makesAlone(type: core.AssetType) {
    const maker = this.tools.provider(type);
    return this.tools.makeAssets?.() === true && maker !== null && !maker.paid;
  }

  private makeNew() {
    const info = core.openProject(this.root);
    const tried = new Set(this.assets.list().map((job) => job.asset));
    const ids = core
      .loadManifest(this.root)
      .assets.filter(
        (asset) =>
          this.makesAlone(asset.type) &&
          !asset.current &&
          // A mod's picture can be there already, and not be in use.
          !(asset.use && asset.versions.length) &&
          !tried.has(asset.id) &&
          !core.unsupported(asset) &&
          !core.modelsFor(asset.type, info, this.tools.provider(asset.type) ?? undefined).blockedBy.length,
      )
      .map((asset) => asset.id);
    if (!ids.length) return;
    try {
      this.assets.approve(ids);
      this.say(
        "studio",
        `Making ${ids.length} ${ids.length === 1 ? "asset" : "assets"}: ${ids.join(", ")}. Each one enters the ${this.thing} when it is ready.`,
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
    const played = await this.tools.checks.playtest(this.root, signal);
    if (!played.ok) return played.problems;
    await core.saveCheckpoint(this.root, label);
    await this.show();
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
    if (this.assets.active.length) {
      await this.assets.tick(false);
      if (!this.work && !this.tools.closing?.() && this.assets.active.some((job) => job.finished)) {
        if (this.isMod) await this.collect(() => this.assets.tick());
        else await this.arrive(core.loadManifest(this.root), () => this.assets.tick());
      }
    }
    // Not waited for: a mod's test takes minutes, and other projects are followed by the same clock.
    void this.testPictures().catch((error) => console.error(error));
  }

  private get trialPath() {
    return join(this.root, ".studio", "pictures.json");
  }

  /** A mod's pictures that are not in it yet, without those whose version is gone, such as after going back to an older mod. */
  private trials(): Trials {
    if (!existsSync(this.trialPath)) return { waiting: {} };
    const { waiting, run } = core.readJson(this.trialPath) as Trials;
    const { assets } = core.loadManifest(this.root);
    const there = ([id, { version }]: [string, { version: number }]) =>
      assets.some((asset) => asset.id === id && (version === 0 || asset.versions.some(({ n }) => n === version)));
    return { waiting: Object.fromEntries(Object.entries(waiting).filter(there)), ...(run ? { run } : {}) };
  }

  private saveTrials(change: (trials: Trials) => void) {
    const trials = this.trials();
    change(trials);
    core.writeJson(this.trialPath, trials);
  }

  /**
   * Ask for a version of a mod's picture to be used. It is tested with the others that wait, as soon as nothing else changes the mod.
   * One that can't be read at its size is held back, unless the user wants it anyway.
   */
  usePicture(id: string, n: number, anyway = false) {
    const asset = core.getAsset(core.loadManifest(this.root), id);
    const version = asset.versions.find((one) => one.n === n);
    if (!asset.use || (n !== 0 && !version)) throw new core.StudioError(`${id} has no version ${n}.`);
    const why = anyway ? undefined : version?.pixel?.problem;
    this.saveTrials(({ waiting, run }) => {
      if (n === asset.current && !run?.[id]) delete waiting[id];
      else waiting[id] = why ? { version: n, state: "held", why } : { version: n, state: "waiting" };
    });
  }

  /** Add a version of a mod's picture, from the user's own file or in another size. Also during a test, which doesn't look at it. */
  async addPicture(id: string, label: string, add: () => core.AssetVersion) {
    let version: core.AssetVersion | undefined;
    if (this.work?.kind === "pictures") version = add();
    else
      await this.edit(label, () => {
        version = add();
      });
    this.usePicture(id, version!.n);
  }

  /** Makes a mod's picture at another size, from the newest version or the one named. A stand-in just gets its size. */
  async resizePicture(id: string, size: core.PixelSize, n?: number) {
    const asset = core.getAsset(core.loadManifest(this.root), id);
    const from = n || asset.current || asset.versions.at(-1)?.n;
    if (from) return this.addPicture(id, `Made ${id} ${size}×${size}`, () => core.resizePicture(this.root, id, from, size));
    await this.edit(`Set the size of ${id}`, () => core.setPictureSize(this.root, id, size));
  }

  /** A mod's finished pictures become versions. They are not in use yet, so nothing needs a test here. */
  private async collect(bring: () => Promise<string[]> | string[]) {
    try {
      await this.exclusive("assets", "Adding finished pictures", async () => {
        await core.keepOutsideEdits(this.root);
        const ids = await bring();
        if (!ids.length) return;
        await core.saveCheckpoint(this.root, `Received ${ids.join(", ")}`);
        const { assets } = core.loadManifest(this.root);
        for (const id of ids) this.usePicture(id, assets.find((asset) => asset.id === id)!.versions.at(-1)!.n);
        const { waiting } = this.trials();
        for (const id of ids)
          if (waiting[id]?.state === "held")
            this.say("problem", `The picture for ${id} is not in the mod yet. ${waiting[id].why} Decide on the Assets tab.`);
      });
    } catch (error) {
      this.say("problem", error instanceof Error ? error.message : String(error));
    }
  }

  /** Put all waiting pictures in the mod and test it once. It keeps them together, or goes back to what it had. */
  async testPictures() {
    if (this.work || this.tools.closing?.() || !existsSync(this.trialPath)) return;
    const { assets } = core.loadManifest(this.root);
    const run = Object.fromEntries(
      Object.entries(this.trials().waiting).flatMap(([id, { version, state }]) => {
        const asset = assets.find((one) => one.id === id)!;
        return state === "waiting" ? [[id, { version, before: asset.current, size: asset.use!.size }]] : [];
      }),
    );
    const ids = Object.keys(run);
    if (!ids.length) return;
    const names = ids.join(", ");
    try {
      await this.exclusive("pictures", "Starting the test", async (signal) => {
        await core.keepOutsideEdits(this.root);
        this.saveTrials((trials) => {
          trials.run = run;
        });
        for (const id of ids) core.useVersion(this.root, id, run[id]!.version);
        const problems = await this.check(ids.length > 1 ? `New pictures: ${names}` : `New picture: ${names}`, signal).catch((error) => [
          error instanceof Error ? error.message : String(error),
        ]);
        if (!problems.length) {
          this.saveTrials((trials) => {
            delete trials.run;
            // The user may have asked for another version during the test.
            for (const id of ids) if (trials.waiting[id]?.version === run[id]!.version) delete trials.waiting[id];
          });
          return this.say("studio", `${names} ${ids.length > 1 ? "are" : "is"} in the mod.`);
        }
        const why = signal.aborted ? "You stopped its test." : problems.join("\n");
        await this.putBack(why);
        if (signal.aborted) return this.say("studio", "Stopped. The mod still has the pictures it had.");
        const apart = ids.length > 1 ? " You can try each one again by itself on the Assets tab." : "";
        this.say("problem", `The mod failed its test with the new ${names}, so it still has the pictures it had.${apart}\n\n${why}`);
      });
    } catch (error) {
      this.say("problem", error instanceof Error ? error.message : String(error));
    }
  }

  /** After a test that didn't pass, or that the studio's end cut off when no reason is given. */
  private async putBack(failed?: string) {
    const { run = {} } = this.trials();
    const { assets } = core.loadManifest(this.root);
    for (const [id, { before, size }] of Object.entries(run)) {
      if (!assets.some((asset) => asset.id === id)) continue;
      core.useVersion(this.root, id, before);
      core.setPictureSize(this.root, id, size);
    }
    await core.saveCheckpoint(this.root, "Kept the previous pictures");
    this.saveTrials((trials) => {
      delete trials.run;
      if (failed === undefined) return;
      for (const [id, { version }] of Object.entries(run))
        if (trials.waiting[id]?.version === version) trials.waiting[id] = { version, state: "failed", why: failed };
    });
  }

  /** Takes a picture out of the list and the mod. Refused while the mod still names it. */
  async removePicture(id: string) {
    await this.edit(`Removed ${id}`, () => {
      const info = core.openProject(this.root);
      const { use } = core.getAsset(core.loadManifest(this.root), id);
      const user = use && info.kind === "minecraft" ? core.textureUser(this.root, info.minecraft.id, use) : null;
      if (user) throw new core.StudioError(`The mod still uses ${id}, in ${user}. Ask in the chat to take it out of the mod first.`);
      core.removeAsset(this.root, id);
      // Otherwise the agent's list would bring it back with the next request.
      const plan = join(this.root, "assets", "plan.json");
      const planned = existsSync(plan) ? core.readJson(plan) : null;
      if (Array.isArray(planned))
        core.writeJson(
          plan,
          planned.filter((one) => (one as { id?: string } | null)?.id !== id),
        );
    });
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
    if (!this.assets.clearable.length || this.tools.closing?.()) return;
    if (this.isMod) await this.collect(() => this.assets.recheck());
    else await this.arrive(core.loadManifest(this.root), () => this.assets.recheck());
  }

  async restore(id: string) {
    await this.exclusive("restore", "Going back", async (signal) => {
      await core.restoreCheckpoint(this.root, id);
      const label = (await core.listCheckpoints(this.root)).find((one) => one.id === id)?.label ?? "an earlier version";
      let built = await this.tools.checks.build(this.root, signal);
      // A mod is offered for download, so the file made again is tested again.
      if (built.ok && this.isMod) {
        this.stage("Testing");
        const { ok, problems } = await this.tools.checks.playtest(this.root, signal);
        built = { ok, error: problems.join("\n") };
      }
      if (built.ok) await this.show();
      this.say(
        built.ok ? "studio" : "problem",
        built.ok
          ? `Back to "${label}". Later versions are still in the list.`
          : `Back to "${label}", but it no longer ${this.isMod ? "passes its tests" : "builds"}: ${built.error}`,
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

  async rename(name: string) {
    await this.exclusive("assets", `Renaming the ${this.thing}`, async () => {
      await core.keepOutsideEdits(this.root);
      core.renameProject(this.root, name);
      const { name: now } = core.openProject(this.root);
      await core.saveCheckpoint(this.root, `Renamed to ${now}`, true);
      await this.page.renamed(now);
    });
  }

  /** Ask the coding agent for the store page's text and for moments to picture. */
  async writePage() {
    this.say("user", "Write the store page, and choose moments for its pictures.");
    await this.change(WRITE_PAGE, "Wrote the store page");
  }

  /** Problems go to the conversation, because taking pictures also follows a request. */
  async takePictures() {
    try {
      const problems = await this.exclusive("page", "Taking pictures", (signal) =>
        this.page.take(core.openProject(this.root).name, (text) => this.stage(text), signal),
      );
      if (problems.length) this.say("problem", `Some pictures could not be taken.\n\n${problems.join("\n")}`);
    } catch (error) {
      this.say("problem", error instanceof Error ? error.message : String(error));
    }
  }

  async makeCover(picture: string) {
    await this.exclusive("page", "Making the cover", () => this.page.cover(picture, core.openProject(this.root).name));
  }

  /** Open itch.io and work out what would change. */
  async comparePage(target: string) {
    const { name } = core.openProject(this.root);
    await this.exclusive("page", "Opening itch.io", (signal) => this.page.compare(target, name, (text) => this.stage(text), signal));
  }

  async savePage(confirmed: ReturnType<StorePage["confirmed"]>) {
    const { name } = core.openProject(this.root);
    await this.exclusive("page", "Opening itch.io", (signal) => this.page.send(confirmed, name, (text) => this.stage(text), signal));
  }

  get isBusy() {
    return this.work !== null;
  }
  /** What is happening now, in a few words. */
  get doing() {
    return this.work?.stage ?? "";
  }
  /** The page's text and pictures are being read, so they must not change. */
  get isUsingPage() {
    return this.work?.kind === "page";
  }

  get releaseFolder() {
    return join(this.root, "release");
  }

  private get releasePath() {
    return join(this.root, ".studio", "release.json");
  }

  /** Why the last release of a mod was not made. */
  private releaseProblem = "";

  /** The tested mod on the Play tab, or null before there is one. */
  private get shown(): ShownMod | null {
    const path = join(this.previewFolder, "mod.json");
    return existsSync(path) ? (core.readJson(path) as ShownMod) : null;
  }

  /** The mod's file or one of its pictures, by name. */
  modFile(name: string): string | null {
    const { shown } = this;
    return shown && (name === shown.name || shown.screenshots.includes(name)) ? join(this.previewFolder, name) : null;
  }

  releaseFile(name: string): string | null {
    const made = this.modRelease;
    return made && (name === made.file || name === "CHANGELOG.md") ? join(this.releaseFolder, name) : null;
  }

  private get modRelease(): ModReleaseRecord | null {
    if (!existsSync(this.releasePath)) return null;
    const record = core.readJson(this.releasePath) as ModReleaseRecord;
    return record.sha512 && existsSync(join(this.releaseFolder, record.file)) ? record : null;
  }

  async license(id: string, holder: string) {
    await this.edit("Chose the license", () => setLicense(this.root, id, holder));
  }

  /** Makes a mod's release. The version number becomes part of the mod, and the tested file is the one kept. */
  async releaseMod(version: string) {
    this.releaseProblem = "";
    try {
      return await this.makeMod(version);
    } catch (error) {
      // Testing takes minutes, so the page learns this from the project's state.
      this.releaseProblem = error instanceof Error ? error.message : String(error);
      throw error;
    }
  }

  private makeMod(version: string) {
    return this.exclusive("release", "Testing the release", async (signal) => {
      await core.keepOutsideEdits(this.root);
      const made = await makeModRelease(this.root, this.releaseFolder, version, async (root) => {
        const tested: Partial<ModTest> & { ok: boolean; problems: string[] } = await this.tools.checks.playtest(root, signal);
        return { screenshots: [], ...tested };
      });
      const checkpoint = await core.saveCheckpoint(this.root, `Release ${made.version}`);
      await this.show();
      const { name } = core.openProject(this.root);
      const uploads = existsSync(this.releasePath) ? ((core.readJson(this.releasePath) as Partial<ModReleaseRecord>).uploads ?? {}) : {};
      core.writeJson(this.releasePath, { ...made, checkpoint, name, uploads } satisfies ModReleaseRecord);
      return { version: made.full };
    });
  }

  private noteUpload(store: StoreId, upload: Upload | undefined) {
    const record = this.modRelease!;
    core.writeJson(this.releasePath, { ...record, uploads: { ...record.uploads, [store]: upload } } satisfies ModReleaseRecord);
  }

  /** Reads a project on Modrinth, so the user confirms its real name. */
  async lookAtModrinth(project: string, options: StoreOptions) {
    return modrinthProject(project, options);
  }

  /** Sends the release to one store, once, after the user confirmed exactly this. */
  async sendMod(store: StoreId, wanted: StoreUpload, options: StoreOptions): Promise<Upload> {
    return this.exclusive("release", `Uploading to ${STORES[store].name}`, async () => {
      const release = this.modRelease;
      if (!release) throw new core.StudioError("Make a release first.");
      if (wanted.confirm !== confirmation(store, wanted.project, wanted.name, release))
        throw new core.StudioError("Confirm the store, the project, the version and the file first.");
      const before = release.uploads[store];
      const same = before?.sha512 === release.sha512 ? before.state : undefined;
      if (same === "sent") throw new core.StudioError(`${STORES[store].name} already has this release.`);
      if ((same === "unknown" || same === "sending") && wanted.again !== true)
        throw new core.StudioError(`The last upload may have arrived. Look on ${STORES[store].name} before you send it again.`);
      const path = join(this.releaseFolder, release.file);
      const about = {
        project: wanted.project,
        name: wanted.name,
        version: release.full,
        sha512: release.sha512,
        at: new Date().toISOString(),
      };
      let upload: () => Promise<Sent>;
      let link = curseforgeFiles(wanted.project);
      if (store === "modrinth") {
        if (wanted.disclosed !== true) throw new core.StudioError("Tick the AI disclosures on Modrinth first, then say so here.");
        // Read again right before sending: the page may have become public since the user looked.
        const project = await modrinthProject(wanted.project, options);
        if (project.id !== wanted.project || project.title !== wanted.name)
          throw new core.StudioError("The project on Modrinth changed since you looked. Look at it again.");
        if (project.refused) throw new core.StudioError(project.refused);
        link = `https://modrinth.com/project/${project.slug}/versions`;
        upload = () => uploadToModrinth(project, release, path, options);
      } else
        upload = () => uploadToCurseForge({ id: wanted.project, name: wanted.name }, release, path, wanted.waitForMe !== false, options);
      // Written down first, so a studio that stops in the middle doesn't forget that the file may have arrived.
      this.noteUpload(store, { ...about, state: "sending", link });
      try {
        const sent = { ...(await upload()), ...about };
        this.noteUpload(store, sent);
        return sent;
      } catch (error) {
        // Refused here, before anything was sent.
        this.noteUpload(store, before);
        throw error;
      }
    });
  }

  /** After a lost answer, asks Modrinth whether the file is there. */
  async findUpload(options: StoreOptions) {
    return this.exclusive("release", "Asking Modrinth", async () => {
      const release = this.modRelease;
      const upload = release?.uploads.modrinth;
      if (!release || !upload) throw new core.StudioError("Nothing was sent to Modrinth.");
      if (upload.sha512 !== release.sha512) throw new core.StudioError("That upload was an older release. Look for it on Modrinth.");
      const found = await findOnModrinth(upload.project, release, options);
      if (!found) throw new core.StudioError("Modrinth did not answer. Try again later, or look at its page.");
      const { project, name, version, sha512, at } = upload;
      this.noteUpload("modrinth", { ...found, project, name, version, sha512, at });
    });
  }

  /** What the screens of a mod show. Null for a game. */
  private async modState(info: core.ProjectInfo) {
    if (info.kind !== "minecraft") return null;
    const record = this.modRelease;
    const uploads = Object.entries(record?.uploads ?? {}).flatMap(([store, upload]) => {
      if (!upload) return [];
      // Sending can't be true when nothing is being sent: the studio stopped in between.
      const lost = upload.state === "sending" && this.work?.kind !== "release";
      const now = lost ? { ...upload, state: "unknown" as const, reason: "The studio stopped before the store answered." } : upload;
      return [{ store: store as StoreId, ...now, old: upload.sha512 !== record!.sha512 }];
    });
    return {
      ...info.minecraft,
      loader: core.MINECRAFT.loader,
      fabricApi: core.MINECRAFT.fabricApi,
      shown: this.shown,
      /** The game on the Play tab. Only one mod is played at a time, so it can be another one. */
      live: this.tools.mod?.live.state() ?? null,
      nextVersion: nextVersion(this.root),
      problem: this.releaseProblem,
      uploads,
      release: record && {
        full: record.full,
        file: record.file,
        sha512: record.sha512,
        bytes: record.bytes,
        changelog: record.changelog,
        license: record.license,
        made: record.made,
        old: record.name !== info.name || (await core.changedSince(this.root, record.checkpoint)),
        disclosures: disclosures(record),
      },
    };
  }

  async release() {
    return this.exclusive("release", "Making the release", async (signal) => {
      await core.keepOutsideEdits(this.root);
      const [now] = await core.listCheckpoints(this.root);
      const { name } = core.openProject(this.root);
      const made = await core.exportRelease(
        this.root,
        this.releaseFolder,
        {
          build: (root) => this.tools.checks.build(root, signal),
          playtest: async (folder) => this.tools.checks.playtest(folder),
        },
        this.page.textByAi,
      );
      const { uploaded } = await this.releaseRecord();
      core.writeJson(this.releasePath, { checkpoint: now?.id ?? "", name, uploaded } satisfies ReleaseRecord);
      return made;
    });
  }

  /** Releases from before records were kept are matched to the newest checkpoint that was there when they were made. */
  private async releaseRecord(checkpoints?: core.Checkpoint[]): Promise<Partial<ReleaseRecord>> {
    if (existsSync(this.releasePath)) return core.readJson(this.releasePath) as ReleaseRecord;
    const made = Bun.file(join(this.releaseFolder, "index.html")).lastModified;
    const list = checkpoints ?? (await core.listCheckpoints(this.root));
    return { checkpoint: list.find((one) => Date.parse(one.date) <= made)?.id };
  }

  private async releaseState(info: core.ProjectInfo, checkpoints: core.Checkpoint[]) {
    const index = join(this.releaseFolder, "index.html");
    if (!existsSync(index)) return null;
    const { checkpoint = "", name, uploaded } = await this.releaseRecord(checkpoints);
    return {
      folder: this.releaseFolder,
      made: Bun.file(index).lastModified,
      /** The game or its name changed after this release was made. */
      old: (name !== undefined && name !== info.name) || (await core.changedSince(this.root, checkpoint)),
      uploaded: uploaded ? { ...uploaded, old: uploaded.checkpoint !== checkpoint } : null,
    };
  }

  async publish(target: string, version: string) {
    return this.exclusive("release", "Uploading to itch.io", async () => {
      const published = await core.publishToItch(this.releaseFolder, target, version, this.tools.butler);
      const { checkpoint = "", name = core.openProject(this.root).name } = await this.releaseRecord();
      const uploaded = { target, version, checkpoint, at: new Date().toISOString() };
      core.writeJson(this.releasePath, { checkpoint, name, uploaded } satisfies ReleaseRecord);
      return published;
    });
  }

  /** A version's file, or the small picture made from it for a mod. */
  file(asset: string, n: number, small = false): string | null {
    const version = core
      .loadManifest(this.root)
      .assets.find((one) => one.id === asset)
      ?.versions.find((one) => one.n === n);
    const file = small ? version?.pixel?.file : version?.file;
    return file ? join(this.root, file) : null;
  }

  keptFile(job: string): string | null {
    const kept = this.assets.list().find((one) => one.id === job)?.kept;
    return kept ? join(this.root, kept) : null;
  }

  async state() {
    const info = core.openProject(this.root);
    const manifest = core.loadManifest(this.root);
    const jobs = this.assets.list();
    const proposals = this.proposals();
    const trials = this.trials();
    const checkpoints = await core.listCheckpoints(this.root);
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
      checkpoints,
      preview:
        info.kind === "web" && existsSync(this.previewFolder)
          ? { url: this.server.url, securePort: this.server.securePort, build: this.preview }
          : null,
      assets: manifest.assets.map((asset) => ({
        ...asset,
        problem: core.unsupported(asset),
        needs: core.modelsFor(asset.type, info, this.tools.provider(asset.type) ?? undefined).blockedBy,
        proposal: proposals[asset.id] ?? null,
        trial: trials.waiting[asset.id]
          ? { ...trials.waiting[asset.id]!, testing: trials.run?.[asset.id]?.version === trials.waiting[asset.id]!.version }
          : null,
        job: jobs.filter((job) => job.asset === asset.id).at(-1) ?? null,
      })),
      problems: core.releaseProblems(manifest.assets, info),
      // Time at a paid service is not time on the user's own graphics card.
      cost: core.costSummary(jobs.filter((job) => !job.maker || job.maker === "wangp")),
      mod: await this.modState(info),
      release: info.kind === "web" ? await this.releaseState(info, checkpoints) : null,
      page: this.page.state(),
      disclosure: info.kind === "web" ? core.disclosure(info, manifest, this.page.textByAi) : "",
    };
  }

  close() {
    this.stop();
    this.server.stop();
  }
}

/** Tells the agent where the attached files are and how to use them. */
function describeAttachments(files: Attachment[]): string {
  const list = files.map((file) => `- .studio/attachments/${file.id} (${file.name})`).join("\n");
  return `The user attached ${files.length === 1 ? "this file" : "these files"} to the request above:
${list}

Open each one before you change anything. Look at pictures with your file reading tool. They are feedback and references, such as a screenshot of a problem or an example of a look, not part of the game. Never edit or move them. If the user wants one of them used as an asset in the game, say they can choose "Use my own file" for that asset on the Assets tab.`;
}
