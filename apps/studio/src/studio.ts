import { basename, join } from "node:path";
import {
  AGENTS,
  type AgentId,
  type AgentRunner,
  type AgentStatus,
  agentInfo,
  buildGame,
  type Checks,
  isAgentId,
  olderThan,
} from "@studio/agent-runner";
import * as core from "@studio/core";
import { findChrome, playtest } from "@studio/playtest";
import { checkAddress, WanGPProvider } from "@studio/render-wangp";
import { type Home, keychain, type SecretStore, type Settings } from "./home.ts";
import { OpenProject } from "./project.ts";

export interface StudioOptions {
  home: Home;
  resources: core.Resources;
  /** The runner for each supported agent. */
  runner: (id: AgentId) => AgentRunner;
  secrets?: SecretStore;
  checks?: Checks;
  /** Tests can supply a host. */
  connect?: (settings: { address: string; networkIsPrivate?: boolean; password?: string }) => core.RenderProvider;
  butler?: string;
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

export class Studio {
  settings: Settings;
  private open = new Map<string, OpenProject>();
  private provider: core.RenderProvider | null = null;
  private runners = new Map<AgentId, AgentRunner>();
  private agents = new Map<AgentId, AgentStatus>();
  private health: (core.HostHealth & { checked: string }) | null = null;
  private secrets: SecretStore;
  /** Set when the system has no keychain: the password is then kept only until the studio closes. */
  private remembered: string | null = null;
  private note = "";
  private timer: Timer | null = null;

  constructor(private options: StudioOptions) {
    this.settings = options.home.load();
    this.secrets = options.secrets ?? keychain;
  }

  async start() {
    await this.connect();
    if (this.settings.agent) void this.checkAgents();
    else {
      // A new install: the first agent in the list that is ready, or Claude Code when none is.
      await this.checkAgents();
      this.settings.agent = AGENTS.find((agent) => this.agents.get(agent.id)?.ready)?.id ?? "claude";
      this.options.home.save(this.settings);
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
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
    for (const project of this.open.values()) project.close();
  }

  get agentId(): AgentId {
    return this.settings.agent ?? "claude";
  }

  /** Made again when the choice changes, so the next request goes to the chosen agent. */
  runner(id = this.agentId): AgentRunner {
    let runner = this.runners.get(id);
    if (!runner) {
      runner = this.options.runner(id);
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

  async setAgent(id: unknown) {
    if (!isAgentId(id)) throw new core.StudioError("Choose one of the coding agents in the list.");
    this.settings.agent = id;
    this.options.home.save(this.settings);
    return this.checkAgent();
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
    this.health = this.provider ? { ...(await this.provider.health()), checked: new Date().toISOString() } : null;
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

  async create(request: core.NewProject) {
    const agent = await this.checkAgent();
    if (!agent.ready) throw new core.StudioError(agent.reason);
    if (!findChrome() && !this.options.checks)
      throw new core.StudioError("Chrome, Edge or Chromium is needed to test games. Install one and try again.");
    const { root } = await core.createProject(this.settings.projects, this.options.resources, request);
    const project = await this.project(basename(root));
    void project.begin().catch((error) => console.error(error));
    return project;
  }

  async project(id: string): Promise<OpenProject> {
    const found = this.open.get(id);
    if (found) return found;
    const listed = core.listProjects(this.settings.projects).find((one) => basename(one.root) === id);
    if (!listed) throw new core.StudioError("There is no project with that name.");
    core.refreshInstructions(listed.root, this.options.resources);
    core.installGuidance(listed.root, this.options.resources);
    const project = new OpenProject(listed.root, {
      agent: () => ({ id: this.agentId, name: agentInfo(this.agentId).name, runner: this.runner() }),
      guidance: () => core.installGuidance(listed.root, this.options.resources),
      checks: this.options.checks ?? realChecks,
      provider: () => this.provider,
      limits: () => ({ repairs: this.settings.repairs, minutes: this.settings.minutes }),
      makeAssets: () => this.settings.askBeforeMaking !== true,
      butler: this.options.butler,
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
      agents: AGENTS.map(({ id, name, install, signIn, tested }) => {
        const status = this.agents.get(id) ?? null;
        return { id, name, install, signIn, chosen: id === this.agentId, status, old: olderThan(status?.version, tested) };
      }),
      browser: findChrome() !== null,
      host: host ? { ...host, health: this.health, note: this.note } : null,
      hostSkipped: hostSkipped === true,
      limits: { repairs, minutes, askBeforeMaking: askBeforeMaking === true },
      itch: itch ?? {},
      folder: projects,
      projects: core.listProjects(projects).map(({ root, info }) => ({
        id: basename(root),
        name: info.name,
        dimension: info.dimension,
        intent: info.intent,
        created: info.created,
      })),
      conditions: core.defaultPolicy.models.filter((model) => model.class === "conditional"),
    };
  }
}
