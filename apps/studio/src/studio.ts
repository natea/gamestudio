import { basename, join } from "node:path";
import {
  AGENTS,
  type AgentId,
  type AgentModel,
  type AgentRunner,
  type AgentStatus,
  agentInfo,
  buildGame,
  type Checks,
  isAgentId,
  isModelName,
  LEAST_CONTEXT,
  type ModelChoice,
  olderThan,
  servedModels,
} from "@studio/agent-runner";
import * as core from "@studio/core";
import { ItchPage } from "@studio/itch-page";
import { isStore, type ModWorkshop, STORES, type StoreId, type StoreOptions, Workshop } from "@studio/minecraft";
import { canShowWindow, findChrome, playtest, type Share } from "@studio/playtest";
import { ElevenLabsProvider } from "@studio/render-elevenlabs";
import { HiggsfieldApiProvider, HiggsfieldProvider, type Runner } from "@studio/render-higgsfield";
import { checkAddress, WanGPProvider } from "@studio/render-wangp";
import type { Build } from "./build.ts";
import { type Home, keychain, type SavedModel, type SecretStore, type SecretsPlace, type Settings } from "./home.ts";
import { hasPictures, OpenProject } from "./project.ts";
import { Speech } from "./speech.ts";

export interface StudioOptions {
  home: Home;
  resources: core.Resources;
  /** The runner for each supported agent. */
  runner: (id: AgentId, model?: ModelChoice) => AgentRunner;
  secrets?: SecretStore;
  /** Where those secrets are, for Settings to say. */
  secretsIn?: SecretsPlace;
  /** Which build this is. */
  build?: Build;
  checks?: Checks;
  /** Tests can supply a host. */
  connect?: (settings: { address: string; networkIsPrivate?: boolean; password?: string }) => core.RenderProvider;
  /** Tests can supply an address for Higgsfield. */
  higgsfieldApi?: string;
  /** Tests can supply an address for ElevenLabs. */
  elevenlabsApi?: string;
  /** Tests can supply a stand-in for the Higgsfield CLI. */
  higgsfieldCli?: Runner;
  butler?: string;
  /** Tests can supply a stand-in for itch.io. */
  itch?: ItchPage;
  /** Games are then played at this address too. */
  share?: Share;
  /** The address of a whisper.cpp server, so requests can be spoken. */
  speech?: string;
  /** How often the graphics computer is checked. */
  hostSeconds?: number;
  /** Tests can supply a stand-in for the Minecraft tools. */
  minecraft?: ModWorkshop;
  /** Tests can supply the addresses of stand-ins for the stores. */
  stores?: Partial<Record<StoreId, { api: string; seconds?: number }>>;
  /** Tests can say whether a browser window could be seen here. */
  canShowWindow?: boolean;
}

/** Play a project's fresh build, or a release folder as it is. */
const realChecks: Checks = {
  build: buildGame,
  async playtest(folder) {
    const built = join(folder, "dist");
    const isProject = await Bun.file(join(folder, "studio.json")).exists();
    return playtest(isProject ? built : folder, isProject ? { out: join(folder, ".playtest") } : {});
  },
};

/** A mod was asked for before the Minecraft tools were set up. The page then asks the user. */
export class SetupNeeded extends core.StudioError {}

const tokenName = (store: StoreId) => `${store} token`;
const MINECRAFT_WORK = "minecraft tools";

/** A nightly backup that is this old was missed. */
const BACKUP_HOURS = 36;
/** A drain ends by itself after this long, so a deploy that was cut off can't leave the studio refusing work. */
const DRAIN_SECONDS = 300;

const keyName = (address: string) => `model ${address}`;
const HIGGSFIELD = "higgsfield api key";
const ELEVENLABS = "elevenlabs api key";
/** The picture models of the plan route that are on the reviewed list, as the CLI names them. The first is the usual one. */
export const PLAN_MODELS = [
  { id: "gpt_image_2_6", name: "GPT Image 2.6" },
  { id: "nano_banana_3", name: "Nano Banana 3 (cheaper)" },
];
const PICTURES: core.AssetType[] = ["image", "sprite", "texture"];
const TYPES: core.AssetType[] = [...PICTURES, "model", "music", "sfx", "voice"];

/** The same rules as the render host's address, keeping the path: `http://spark:30000` becomes `http://spark:30000/v1`. */
function serverAddress(text: string, networkIsPrivate: boolean): string {
  const origin = checkAddress(text, networkIsPrivate);
  const path = new URL(/^[a-z]+:\/\//i.test(text) ? text : `http://${text}`).pathname.replace(/\/+$/, "");
  return `${origin}${path || "/v1"}`;
}

export class Studio {
  settings: Settings;
  private open = new Map<string, OpenProject>();
  private provider: core.RenderProvider | null = null;
  private runners = new Map<AgentId, AgentRunner>();
  private agents = new Map<AgentId, AgentStatus>();
  private health: (core.HostHealth & { checked: string }) | null = null;
  private higgsfield: HiggsfieldApiProvider | null = null;
  private higgsfieldHealth: core.HostHealth | null = null;
  private higgsfieldNote = "";
  private elevenlabs: ElevenLabsProvider | null = null;
  private elevenlabsNote = "";
  private plan: HiggsfieldProvider | null = null;
  private planHealth: core.HostHealth | null = null;
  private secrets: SecretStore;
  /** Set when the system has no keychain: the password is then kept only until the studio closes. */
  private remembered: string | null = null;
  private note = "";
  /** The keys of the user's own model servers, read once from the keychain. */
  private keys = new Map<string, string>();
  private timer: Timer | null = null;
  private hostTimer: Timer | null = null;
  /** Changes being asked for, by game, from the moment they arrive until they are done. */
  private held = new Map<string, number>();
  private drainUntil = 0;
  readonly itch: ItchPage;
  readonly minecraft: ModWorkshop;
  private tokens = new Map<StoreId, string>();
  private tokenNote = "";
  readonly speech: Speech | null;

  constructor(private options: StudioOptions) {
    this.settings = options.home.load();
    this.secrets = options.secrets ?? keychain;
    this.speech = options.speech ? new Speech(options.speech) : null;
    this.itch = options.itch ?? new ItchPage({ profile: options.home.itchBrowser });
    this.minecraft = options.minecraft ?? new Workshop({ folder: join(options.home.folder, "minecraft"), resources: options.resources });
  }

  async start() {
    await this.connect();
    void this.minecraft.start().catch((error) => console.error(error));
    for (const store of Object.keys(STORES) as StoreId[]) {
      const token = await this.secrets.get(tokenName(store)).catch(() => null);
      if (token) this.tokens.set(store, token);
    }
    const higgsfieldKey = await this.secrets.get(HIGGSFIELD).catch(() => null);
    if (higgsfieldKey) {
      this.higgsfield = this.makeHiggsfield(higgsfieldKey);
      void this.checkHiggsfield().catch((error) => console.error(error));
    }
    const elevenlabsKey = await this.secrets.get(ELEVENLABS).catch(() => null);
    if (elevenlabsKey) {
      this.elevenlabs = this.makeElevenLabs(elevenlabsKey);
      void this.elevenlabs.health().catch((error) => console.error(error));
    }
    if (this.settings.higgsfieldPlan) {
      this.plan = this.makePlan(this.settings.higgsfieldPlan.model);
      void this.checkPlan().catch((error) => console.error(error));
    }
    for (const saved of Object.values(this.settings.models ?? {})) {
      const key = saved?.server && (await this.secrets.get(keyName(saved.server.address)).catch(() => null));
      if (key) this.keys.set(saved.server!.address, key);
    }
    if (this.settings.agent) void this.checkAgents();
    else {
      // A new install: the first agent in the list that is ready, or Claude Code when none is.
      await this.checkAgents();
      this.settings.agent = AGENTS.find((agent) => this.agents.get(agent.id)?.ready)?.id ?? "claude";
      this.options.home.save(this.settings);
    }
    // A game with an asset still being made is opened at once, so the asset enters it without anyone looking at the game.
    for (const { root } of core.listProjects(this.settings.projects)) {
      const { active } = new core.AssetService(root, () => null);
      // So is a mod with a picture that still has to be tested.
      if (active.length || hasPictures(root)) void this.project(basename(root)).catch((error) => console.error(error));
    }
    let busy = false;
    this.timer = setInterval(async () => {
      if (busy) return;
      busy = true;
      try {
        await Promise.all([...this.open.values()].map((project) => project.tick().catch((error) => console.error(error))));
      } finally {
        busy = false;
      }
    }, 2000);
    // WanGP or the way to it can stop at any time, and come back.
    let checking = false;
    this.hostTimer = setInterval(
      async () => {
        if (checking || !this.provider || this.health?.refused) return;
        checking = true;
        await this.checkHost().catch((error) => console.error(error));
        checking = false;
      },
      (this.options.hostSeconds ?? 20) * 1000,
    );
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
    if (this.hostTimer) clearInterval(this.hostTimer);
    for (const project of this.open.values()) project.close();
    return this.minecraft.stop();
  }

  /** The studio will restart as soon as nothing is being changed, so nothing new may begin. */
  get draining() {
    return Date.now() < this.drainUntil;
  }

  /** Counts a change as work until it ends, also in the moments when its game is not being changed yet. */
  async hold<T>(id: string, work: () => Promise<T>): Promise<T> {
    this.held.set(id, (this.held.get(id) ?? 0) + 1);
    try {
      return await work();
    } finally {
      const left = this.held.get(id)! - 1;
      if (left) this.held.set(id, left);
      else this.held.delete(id);
    }
  }

  /** Starts a change someone asked for, unless the studio is about to restart. */
  async change<T>(id: string, work: () => Promise<T>): Promise<T> {
    if (this.draining) throw new core.StudioError("The studio is about to restart. Try again in a minute.");
    return this.hold(id, work);
  }

  /** The games being changed, tested or uploaded. Assets being made elsewhere don't count: they are found again after a restart. */
  busy(): { name: string; doing: string }[] {
    const ids = new Set([...this.held.keys(), ...[...this.open].filter(([, project]) => project.isBusy).map(([id]) => id)]);
    return [...ids].map((id) => {
      const project = this.open.get(id);
      if (id === MINECRAFT_WORK) return { name: "The Minecraft tools", doing: this.minecraft.state().stage || "Starting" };
      return { name: project ? core.openProject(project.root).name : "A new game", doing: project?.doing || "Starting" };
    });
  }

  /** Refuse new changes, and answer when nothing is being changed any more or after `seconds`. */
  async drain(seconds: number) {
    const end = Date.now() + seconds * 1000;
    this.drainUntil = end + DRAIN_SECONDS * 1000;
    while (this.busy().length && Date.now() < end && this.draining) await Bun.sleep(200);
    const games = this.busy();
    return { idle: this.draining && !games.length, busy: games.length, games };
  }

  cancelDrain() {
    this.drainUntil = 0;
  }

  /** The last nightly backup. Null when this studio isn't one that is backed up. */
  backup(): { at: string | null; late: boolean } | null {
    const at = this.options.home.lastBackup();
    if (!at && !this.options.build?.installed) return null;
    return { at, late: !at || Date.now() - Date.parse(at) > BACKUP_HOURS * 3600000 };
  }

  /** For anyone who asks, so it says nothing about the games or the people. */
  healthCheck() {
    const { version = "source", commit = null, installed = null } = this.options.build ?? {};
    const busy = this.busy().length;
    const backup = this.backup();
    return { ok: true, version, commit, installed, idle: !busy, busy, backup: backup?.at ?? null, backupLate: backup?.late ?? false };
  }

  get agentId(): AgentId {
    return this.settings.agent ?? "claude";
  }

  /** Made again when the choice changes, so the next request goes to the chosen agent. */
  runner(id = this.agentId): AgentRunner {
    let runner = this.runners.get(id);
    if (!runner) {
      runner = this.options.runner(id, this.model(id));
      this.runners.set(id, runner);
    }
    return runner;
  }

  /** Every agent at once, each with a time limit, so one that hangs can't hold up the rest. */
  async checkAgents() {
    await Promise.all(
      AGENTS.map(async ({ id, name }) => {
        const late: AgentStatus = { id, name, ready: false, reason: `${name} did not answer within 20 seconds. Check it in a terminal.` };
        const status = await Promise.race([
          this.runner(id)
            .detect()
            .catch((): AgentStatus => late),
          Bun.sleep(25000).then(() => late),
        ]);
        this.agents.set(id, status);
      }),
    );
  }

  /** The chosen agent, checked again. */
  async checkAgent() {
    const status = await this.runner().detect();
    this.agents.set(status.id ?? this.agentId, status);
    return status;
  }

  /** What the agent offers this account, asked each time so that new models show up. Empty when it can't say. */
  async agentModels(id: unknown): Promise<AgentModel[]> {
    if (!isAgentId(id)) throw new core.StudioError("Choose one of the coding agents in the list.");
    return (await this.runner(id).models?.()) ?? [];
  }

  async setAgent(id: unknown) {
    if (!isAgentId(id)) throw new core.StudioError("Choose one of the coding agents in the list.");
    this.settings.agent = id;
    this.options.home.save(this.settings);
    return this.checkAgent();
  }

  /** The chosen model with its server's key, or nothing for the agent's own default. */
  private model(id: AgentId): ModelChoice | undefined {
    const saved = this.settings.models?.[id];
    if (!saved?.server) return saved && { model: saved.model };
    const { address, context, sees } = saved.server;
    return { model: saved.model, server: { address, context, sees, key: this.keys.get(address) } };
  }

  /** Choose an agent's model. An empty model and address go back to the agent's own default. A server that is off is still saved. */
  async setModel(input: {
    agent: unknown;
    model: string;
    address?: string;
    key?: string;
    networkIsPrivate?: boolean;
    context?: number;
    sees?: boolean;
  }) {
    const { agent: id, context } = input;
    if (!isAgentId(id)) throw new core.StudioError("Choose one of the coding agents in the list.");
    const info = agentInfo(id);
    let { model } = input;
    let server: NonNullable<SavedModel["server"]> | undefined;
    if (input.address) {
      if (!info.ownServer) throw new core.StudioError(`${info.name} can't use your own model server in Game Studio. OpenCode can.`);
      if (context !== undefined && !(Number.isInteger(context) && context >= LEAST_CONTEXT && context <= 10_000_000))
        throw new core.StudioError(`The context must be a whole number of tokens, at least ${LEAST_CONTEXT}.`);
      const networkIsPrivate = input.networkIsPrivate === true;
      const address = serverAddress(input.address, networkIsPrivate);
      server = { address, networkIsPrivate, context, sees: input.sees === true };
      const key = input.key ?? this.keys.get(address);
      if (!model) {
        const offered = await servedModels({ address, key }).catch((error: Error) => {
          throw new core.StudioError(error.message);
        });
        if (offered.length !== 1)
          throw new core.StudioError(`Type the model to use. This server has: ${offered.map((one) => one.id).join(", ") || "none"}.`);
        model = offered[0]!.id;
      }
    }
    if (model && !isModelName(model)) throw new core.StudioError("A model name has no spaces and doesn't start with a dash.");
    if (server && input.key) {
      this.keys.set(server.address, input.key);
      // Without a keychain the key is kept only until the studio closes.
      await this.secrets.set(keyName(server.address), input.key).catch(() => {});
    }
    const before = this.settings.models?.[id]?.server?.address;
    if (before && before !== server?.address) {
      this.keys.delete(before);
      await this.secrets.set(keyName(before), null).catch(() => {});
    }
    this.settings.models = { ...this.settings.models, [id]: model ? { model, server } : undefined };
    this.options.home.save(this.settings);
    this.runners.delete(id);
    const status = await this.runner(id).detect();
    this.agents.set(id, status);
    return status;
  }

  private make(password?: string) {
    const { host } = this.settings;
    if (!host) return null;
    const settings = { ...host, password };
    return this.options.connect ? this.options.connect(settings) : new WanGPProvider(settings);
  }

  private async password() {
    const { host } = this.settings;
    if (!host) return undefined;
    return this.remembered ?? (await this.secrets.get(host.address).catch(() => null)) ?? undefined;
  }

  private async connect() {
    this.provider = this.make(await this.password());
    this.health = null;
    if (this.provider) void this.checkHost();
  }

  async checkHost() {
    const { provider } = this;
    const found = await provider?.health().catch((error): core.HostHealth => {
      if (error instanceof core.HostUnreachable) return { ready: false, reason: error.message, version: "", gpu: "" };
      throw error;
    });
    // The settings can change while an old host is still being asked.
    if (provider === this.provider) this.health = found ? { ...found, checked: new Date().toISOString() } : null;
    return this.health;
  }

  /** Checks a host before it is saved as ready. A host that answers but isn't ready is saved with the reason. */
  async setHost(input: { address: string; password?: string; networkIsPrivate?: boolean }) {
    const networkIsPrivate = input.networkIsPrivate === true;
    const address = checkAddress(String(input.address ?? ""), networkIsPrivate);
    const same = this.settings.host?.address === address;
    const password = input.password || (same ? await this.password() : undefined);
    this.settings = { ...this.settings, host: { address, networkIsPrivate }, hostSkipped: undefined };
    this.remembered = null;
    this.note = "";
    if (input.password) {
      try {
        await this.secrets.set(address, input.password);
      } catch {
        this.remembered = input.password;
        this.note = "This computer has no keychain the studio can use, so you will need to type the password again next time.";
      }
    }
    this.options.home.save(this.settings);
    this.provider = this.make(password);
    return this.checkHost();
  }

  async removeHost() {
    const { host } = this.settings;
    if (host) await this.secrets.set(host.address, null).catch(() => {});
    this.settings = { ...this.settings, host: undefined, hostSkipped: true };
    this.options.home.save(this.settings);
    this.remembered = null;
    await this.connect();
  }

  private makeHiggsfield = (key: string) =>
    new HiggsfieldApiProvider({ key, folder: join(this.options.home.folder, "higgsfield"), api: this.options.higgsfieldApi });

  /** Asked only at the start and when the user wants it: every check goes to a service on the internet. */
  async checkHiggsfield() {
    const { higgsfield } = this;
    const found = (await higgsfield?.health()) ?? null;
    if (higgsfield === this.higgsfield) this.higgsfieldHealth = found;
  }

  /** Checks a Higgsfield API key, keeps it in the keychain and makes pictures with it from now on. A refused key is not kept. */
  async setHiggsfield(key: string) {
    if (!key) {
      if (!this.higgsfield) throw new core.StudioError("Paste your Higgsfield API key first.");
      return this.checkHiggsfield();
    }
    // Some keys already begin with their ID, and people add the ID in front again.
    const [id, ...rest] = key.split(":");
    if (rest.length === 2 && rest[0] === id) key = rest.join(":");
    // The shape of a key is Higgsfield's to judge: only text that cannot be one is turned away here.
    if (!/^[\x21-\x7e]+$/.test(key))
      throw new core.StudioError("That is not a whole Higgsfield API key. Paste the key copied from open.higgsfield.ai as it is.");
    const higgsfield = this.makeHiggsfield(key);
    const health = await higgsfield.health();
    if (health.refused) throw new core.StudioError(health.reason);
    this.higgsfieldNote = "";
    await this.secrets.set(HIGGSFIELD, key).catch(() => {
      this.higgsfieldNote = "This computer has no keychain the studio can use, so you will need to paste the key again next time.";
    });
    this.higgsfield = higgsfield;
    this.higgsfieldHealth = health;
    this.setPictures("higgsfield");
  }

  async removeHiggsfield() {
    await this.secrets.set(HIGGSFIELD, null).catch(() => {});
    this.higgsfield = null;
    this.higgsfieldHealth = null;
    if (this.settings.pictures === "higgsfield") this.setPictures("wangp");
  }

  private makePlan = (model: string) =>
    new HiggsfieldProvider({
      folder: join(this.options.home.folder, "higgsfield-plan"),
      models: { image: model, "3d": "hyper3d_rodin_v2_5_fast_text_to_3d" },
      run: this.options.higgsfieldCli,
    });

  async checkPlan() {
    const { plan } = this;
    const found = (await plan?.health()) ?? null;
    if (plan === this.plan) this.planHealth = found;
  }

  /**
   * Makes pictures with the Higgsfield CLI's own sign-in and the plan's credits from now on. The studio never reads that
   * sign-in: it only asks the CLI whether it works. Nothing is kept when it does not.
   */
  async setPlan(model: unknown) {
    const wanted = model || this.settings.higgsfieldPlan?.model || PLAN_MODELS[0]!.id;
    if (!PLAN_MODELS.some((one) => one.id === wanted)) throw new core.StudioError("Choose one of the listed picture models.");
    const plan = this.makePlan(String(wanted));
    const health = await plan.health();
    if (!health.ready) throw new core.StudioError(health.reason);
    this.plan = plan;
    this.planHealth = health;
    this.settings.higgsfieldPlan = { model: String(wanted) };
    this.setPictures("higgsfield-plan");
  }

  removePlan() {
    this.plan = null;
    this.planHealth = null;
    this.settings.higgsfieldPlan = undefined;
    if (this.settings.pictures === "higgsfield-plan") this.setPictures("wangp");
    else this.options.home.save(this.settings);
  }

  setPictures(maker: unknown) {
    if (maker !== "wangp" && maker !== "higgsfield" && maker !== "higgsfield-plan")
      throw new core.StudioError("Choose WanGP or Higgsfield.");
    if (maker === "higgsfield" && !this.higgsfield) throw new core.StudioError("Connect Higgsfield with an API key first.");
    if (maker === "higgsfield-plan" && !this.plan) throw new core.StudioError("Connect Higgsfield with your plan first.");
    this.settings.pictures = maker === "wangp" ? undefined : maker;
    this.options.home.save(this.settings);
  }

  private makeElevenLabs = (key: string) =>
    new ElevenLabsProvider({ key, folder: join(this.options.home.folder, "elevenlabs"), api: this.options.elevenlabsApi });

  /**
   * Checks an ElevenLabs API key without spending credits, keeps it in the keychain and makes sound effects with it from now on.
   * Only a key ElevenLabs accepted is kept. One on the free plan makes sounds only for games that are not sold.
   */
  async setElevenLabs(key: string) {
    key = key.trim();
    if (!key) {
      if (!this.elevenlabs) throw new core.StudioError("Paste your ElevenLabs API key first.");
      // The user may have changed the key's permissions at ElevenLabs.
      this.elevenlabs.forget();
      await this.elevenlabs.health();
      return;
    }
    if (!/^[\x21-\x7e]+$/.test(key)) throw new core.StudioError("That is not a whole ElevenLabs API key. Paste it without spaces.");
    const elevenlabs = this.makeElevenLabs(key);
    const health = await elevenlabs.health();
    // Without a plan in the answer, ElevenLabs refused the key or did not answer at all.
    if (health.plan === undefined) throw new core.StudioError(health.reason);
    this.elevenlabsNote = "";
    await this.secrets.set(ELEVENLABS, key).catch(() => {
      this.elevenlabsNote = "This computer has no keychain the studio can use, so you will need to paste the key again next time.";
    });
    this.elevenlabs = elevenlabs;
    if (health.ready) this.setSounds("elevenlabs");
  }

  async removeElevenLabs() {
    await this.secrets.set(ELEVENLABS, null).catch(() => {});
    this.elevenlabs = null;
    this.setSounds("wangp");
    this.setMusic("wangp");
  }

  /** Music costs far more credits than a sound effect, so it goes to ElevenLabs only when the user says so. */
  setMusic(maker: unknown) {
    if (maker !== "wangp" && maker !== "elevenlabs") throw new core.StudioError("Choose WanGP or ElevenLabs.");
    if (maker === "elevenlabs" && !this.elevenlabs) throw new core.StudioError("Connect ElevenLabs first.");
    if (maker === "elevenlabs" && !this.elevenlabs?.seen?.music)
      throw new core.StudioError("Music at ElevenLabs needs a paid plan: the free plan has no access to it.");
    this.settings.music = maker === "elevenlabs" ? maker : undefined;
    this.options.home.save(this.settings);
  }

  /** Who makes music now. A plan that stopped being paid for sends music back to WanGP until it is paid for again. */
  private get music() {
    return this.settings.music === "elevenlabs" && this.elevenlabs?.seen?.music !== false ? "elevenlabs" : undefined;
  }

  setSounds(maker: unknown) {
    if (maker !== "wangp" && maker !== "elevenlabs") throw new core.StudioError("Choose WanGP or ElevenLabs.");
    if (maker === "elevenlabs" && !this.elevenlabs) throw new core.StudioError("Connect ElevenLabs first.");
    this.settings.sounds = maker === "elevenlabs" ? maker : undefined;
    this.options.home.save(this.settings);
  }

  /** The maker the user chose for a type, or the one that already has a job. Voices and 3D models are always WanGP's. */
  private maker(type: core.AssetType, has?: core.MakerId): core.RenderProvider | null {
    const choice = PICTURES.includes(type)
      ? this.settings.pictures
      : type === "sfx"
        ? this.settings.sounds
        : type === "music"
          ? this.music
          : undefined;
    const chosen = has ?? choice ?? "wangp";
    return chosen === "higgsfield"
      ? this.higgsfield
      : chosen === "higgsfield-plan"
        ? this.plan
        : chosen === "elevenlabs"
          ? this.elevenlabs
          : this.provider;
  }

  setLimits(input: { repairs?: number; minutes?: number; askBeforeMaking?: boolean }) {
    const within = (value: unknown, least: number, most: number, usual: number) =>
      Number.isFinite(Number(value)) ? Math.min(most, Math.max(least, Number(value))) : usual;
    this.settings.repairs = Math.round(within(input.repairs, 0, 10, this.settings.repairs));
    this.settings.minutes = within(input.minutes, 1, 240, this.settings.minutes);
    if (typeof input.askBeforeMaking === "boolean") this.settings.askBeforeMaking = input.askBeforeMaking;
    this.options.home.save(this.settings);
  }

  rememberItch(project: string, target: string) {
    this.settings.itch = { ...this.settings.itch, [project]: target };
    this.options.home.save(this.settings);
  }

  /** Keeps a store's token with the other secrets. It is never shown again. An empty one is refused. */
  async setToken(store: unknown, token: string) {
    if (!isStore(store)) throw new core.StudioError("Choose Modrinth or CurseForge.");
    if (!/^[\x21-\x7e]{8,400}$/.test(token))
      throw new core.StudioError(`That is not a whole ${STORES[store].name} token. Paste it as it is.`);
    this.tokenNote = "";
    await this.secrets.set(tokenName(store), token).catch(() => {
      this.tokenNote = "This computer has no keychain the studio can use, so you will need to paste the token again next time.";
    });
    this.tokens.set(store, token);
  }

  async removeToken(store: unknown) {
    if (!isStore(store)) throw new core.StudioError("Choose Modrinth or CurseForge.");
    this.tokens.delete(store);
    await this.secrets.set(tokenName(store), null);
  }

  /** What an upload needs. Only the upload itself gets the token. */
  storeOptions(store: StoreId): StoreOptions {
    const token = this.tokens.get(store);
    if (!token) throw new core.StudioError(`Save your ${STORES[store].name} token in Settings first.`);
    return { token, ...this.options.stores?.[store] };
  }

  rememberStore(project: string, page: { modrinth?: string; curseforge?: { id: string; name: string } }) {
    this.settings.stores = { ...this.settings.stores, [project]: { ...this.settings.stores?.[project], ...page } };
    this.options.home.save(this.settings);
  }

  /** Downloads the Minecraft tools. Only ever called because the user agreed to the list on the page. */
  setUpMinecraft() {
    const now = this.minecraft.state();
    if (!now.supported) throw new core.StudioError(now.reason);
    if (now.stage || (now.ready && now.playable)) return;
    void this.change(MINECRAFT_WORK, () => this.minecraft.setup()).catch((error) => console.error(error));
  }

  /** The studio's own files, with the game's code once it is there. */
  private get resources(): core.Resources {
    return { ...this.options.resources, minecraftCode: this.minecraft.code };
  }

  async create(request: core.NewProject) {
    const kind = core.chooseKind(request);
    if (kind === "minecraft") {
      const { supported, reason, ready } = this.minecraft.state();
      if (!supported) throw new core.StudioError(reason);
      if (!ready) throw new SetupNeeded("The Minecraft tools have to be set up once before the first mod.");
    }
    const agent = await this.checkAgent();
    if (!agent.ready) throw new core.StudioError(agent.reason);
    if (kind === "web" && !findChrome() && !this.options.checks)
      throw new core.StudioError("Chrome, Edge or Chromium is needed to test games. Install one and try again.");
    const { root } = await core.createProject(this.settings.projects, this.resources, { ...request, kind });
    const project = await this.project(basename(root));
    void project.begin().catch((error) => console.error(error));
    return project;
  }

  async project(id: string): Promise<OpenProject> {
    const found = this.open.get(id);
    if (found) return found;
    const listed = core.listProjects(this.settings.projects).find((one) => basename(one.root) === id);
    if (!listed) throw new core.StudioError("There is no project with that name.");
    core.refreshInstructions(listed.root, this.resources);
    core.installGuidance(listed.root, this.resources);
    const isMod = listed.info.kind === "minecraft";
    const project = new OpenProject(listed.root, {
      agent: () => ({
        id: this.agentId,
        name: agentInfo(this.agentId).name,
        runner: this.runner(),
        server: this.settings.models?.[this.agentId]?.server?.address,
      }),
      guidance: () => core.installGuidance(listed.root, this.resources),
      checks: isMod ? this.minecraft.checks : (this.options.checks ?? realChecks),
      mod: isMod
        ? {
            help: (root) => this.minecraft.help(root),
            reads: () => this.minecraft.code,
            live: this.minecraft.live,
            playable: () => this.minecraft.state().playable,
          }
        : undefined,
      provider: (type, has) => this.maker(type, has),
      limits: () => ({ repairs: this.settings.repairs, minutes: this.settings.minutes }),
      makeAssets: () => this.settings.askBeforeMaking !== true,
      butler: this.options.butler,
      itch: () => this.itch,
      share: this.options.share,
      closing: () => this.draining,
    });
    this.open.set(id, project);
    await project.recover();
    void project.recheck();
    return project;
  }

  state() {
    const { host, hostSkipped, repairs, minutes, askBeforeMaking, projects, itch } = this.settings;
    const agent = this.agents.get(this.agentId) ?? null;
    return {
      agent,
      agents: AGENTS.map(({ id, name, install, signIn, tested, models, ownServer }) => {
        const status = this.agents.get(id) ?? null;
        const saved = this.settings.models?.[id];
        const server = saved?.server && { ...saved.server, hasKey: this.keys.has(saved.server.address) };
        const model = { name: saved?.model ?? "", hint: models, ownServer: ownServer === true, server: server ?? null };
        return { id, name, install, signIn, chosen: id === this.agentId, status, old: olderThan(status?.version, tested), model };
      }),
      speech: this.speech !== null,
      browser: findChrome() !== null,
      canShowWindow: this.options.canShowWindow ?? canShowWindow(),
      build: this.options.build ?? null,
      secretsIn: this.options.secretsIn ?? "keychain",
      backup: this.backup(),
      host: host ? { ...host, health: this.health, note: this.note } : null,
      hostSkipped: hostSkipped === true,
      higgsfield: this.higgsfield && { health: this.higgsfieldHealth, note: this.higgsfieldNote },
      /** The Higgsfield CLI's sign-in and the plan's credits. */
      higgsfieldPlan: this.plan && { health: this.planHealth, model: this.settings.higgsfieldPlan?.model ?? "", models: PLAN_MODELS },
      pictures: this.settings.pictures ?? "wangp",
      // The plan is read again around every sound, so the credits left are current.
      elevenlabs: this.elevenlabs && { health: this.elevenlabs.seen, note: this.elevenlabsNote },
      sounds: this.settings.sounds ?? "wangp",
      music: this.music ?? "wangp",
      /** The types something is connected for, and those that cost money each time. */
      makes: TYPES.filter((type) => this.maker(type) !== null),
      paid: TYPES.filter((type) => this.maker(type)?.paid),
      limits: { repairs, minutes, askBeforeMaking: askBeforeMaking === true },
      itch: itch ?? {},
      itchSignedIn: this.itch.remembered,
      minecraft: {
        ...this.minecraft.state(),
        /** Whether a token is saved. The tokens themselves never leave the studio. */
        tokens: { modrinth: this.tokens.has("modrinth"), curseforge: this.tokens.has("curseforge") },
        tokenNote: this.tokenNote,
      },
      stores: this.settings.stores ?? {},
      folder: projects,
      projects: core.listProjects(projects).map(({ root, info }) => ({
        id: basename(root),
        name: info.name,
        kind: info.kind,
        what: info.kind === "web" ? info.dimension : `Minecraft ${info.minecraft.version} mod`,
        intent: info.intent,
        created: info.created,
      })),
      conditions: core.defaultPolicy.models.filter((model) => model.class === "conditional"),
    };
  }
}
