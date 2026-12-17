import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AgentRun, AgentRunner } from "@studio/agent-runner";
import type { RenderProvider } from "@studio/core";
import { FakeProvider } from "../../../packages/core/test/fake-provider.ts";
import { Home, type SecretStore } from "../src/home.ts";
import { serveStudio } from "../src/server.ts";
import { Studio, type StudioOptions } from "../src/studio.ts";
import { buildUi } from "../src/ui.ts";

export const top = join(import.meta.dir, "../../..");
export const resources = { templates: join(top, "templates"), skills: join(top, "vendor/gamedev-skills") };

export const PLAN = [
  { id: "hero", type: "sprite", purpose: "The player", description: "A brave fox, side view" },
  { id: "theme", type: "music", purpose: "Plays all the time", description: "Calm forest music" },
  { id: "jump", type: "sfx", purpose: "When the player jumps", description: "A short soft hop" },
];

/** A coding agent that does what the test says. */
export class ScriptedAgent implements AgentRunner {
  ready = true;
  prompts: string[] = [];
  next: (run: AgentRun) => Promise<void> | void = () => {};
  async detect() {
    return {
      ready: this.ready,
      name: "Claude Code",
      reason: this.ready ? "" : "Claude Code isn't installed. Get it from https://claude.com/claude-code.",
    };
  }
  async run(run: AgentRun) {
    this.prompts.push(run.prompt);
    run.onEvent({ kind: "action", text: "Writing main.ts" });
    await this.next(run);
    return { ok: !run.signal.aborted, summary: "The game is ready to play.", session: "one" };
  }
}

export const edit = (root: string, file: string, change: (text: string) => string) =>
  writeFileSync(join(root, file), change(readFileSync(join(root, file), "utf8")));
export const writePlan = (root: string) => writeFileSync(join(root, "assets/plan.json"), JSON.stringify(PLAN));

export class MemorySecrets implements SecretStore {
  values = new Map<string, string>();
  async get(name: string) {
    return this.values.get(name) ?? null;
  }
  async set(name: string, value: string | null) {
    if (value === null) this.values.delete(name);
    else this.values.set(name, value);
  }
}

const ui = join(mkdtempSync(join(tmpdir(), "studio-ui-")), "ui");
let built: Promise<void> | null = null;

export async function studioFixture(options: Partial<StudioOptions> & { folder?: string } = {}) {
  built ??= buildUi(ui);
  await built;
  const folder = options.folder ?? mkdtempSync(join(tmpdir(), "studio-test-"));
  const home = new Home(join(folder, "home"));
  home.save({ ...home.load(), projects: join(folder, "Games") });
  const agent = new ScriptedAgent();
  const provider = new FakeProvider();
  const secrets = new MemorySecrets();
  const studio = new Studio({ home, resources, runner: agent, secrets, connect: (): RenderProvider => provider, ...options });
  await studio.start();
  const server = serveStudio(studio, ui);
  const call = (path: string, body?: object, headers: Record<string, string> = {}) =>
    fetch(`http://127.0.0.1:${server.port}${path}`, {
      method: body ? "POST" : "GET",
      body: body && JSON.stringify(body),
      headers: { "x-studio-token": server.token, ...headers },
    });
  return {
    folder,
    home,
    agent,
    provider,
    secrets,
    studio,
    server,
    call,
    stop() {
      studio.stop();
      server.stop();
    },
    clean() {
      rmSync(folder, { recursive: true, force: true, maxRetries: 5 });
    },
  };
}
