import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { answerAgent, buildMod, DOWNLOADS, LiveGame, type ModWorkshop, PLAY_DOWNLOADS, SPACE_GB, testMod } from "@studio/minecraft";
import { FakeStage } from "../../../packages/minecraft/test/fake-stage.ts";
import { FakeStores } from "../../../packages/minecraft/test/fake-stores.ts";
import { FakeGradle } from "../../../packages/minecraft/test/stand-ins.ts";
import { studioFixture, top } from "./setup.ts";

/** The Minecraft tools without Java or Minecraft. */
export class FakeWorkshop implements ModWorkshop {
  gradle = new FakeGradle();
  ready = true;
  playable = true;
  screen = new FakeStage();
  live = new LiveGame(this.screen, join(top, "templates/play/world"), { everySeconds: 0.05 });
  supported = true;
  stage = "";
  error = "";
  setups = 0;
  code = "/tools/minecraft/code";
  checks: ModWorkshop["checks"] = {
    build: (root, signal) => buildMod(this.gradle.run, root, signal),
    playtest: (root, signal) => testMod(this.gradle.run, root, signal),
  };
  state() {
    return {
      version: "26.4.1",
      loader: "0.20.1",
      fabricApi: "0.170.1+26.4.1",
      supported: this.supported,
      reason: this.supported ? "" : "Mods can only be built and tested by a studio on Linux for now.",
      ready: this.supported && this.ready,
      stage: this.stage,
      error: this.error,
      playable: this.supported && this.ready && this.playable,
      downloads: this.ready ? PLAY_DOWNLOADS : DOWNLOADS,
      spaceGb: SPACE_GB,
    };
  }
  get isPlayable() {
    return this.playable;
  }
  async start() {}
  async setup() {
    this.setups++;
    this.stage = "Downloading Java";
    await Bun.sleep(1500);
    this.stage = "";
    this.ready = true;
    this.playable = true;
  }
  help = (root: string) => answerAgent(root, async (wanted) => ({ ok: true, text: `did ${wanted}` }), 10);
  stop() {
    return this.live.stop();
  }
}

export const WISH = "Make a Minecraft mod that adds a fox whistle";

/** What the scripted agent changes. It goes into the mod file. */
export const CODE = "src/main/resources/assets/lang.txt";

const change = (root: string, next: (text: string) => string) => {
  const path = join(root, CODE);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, next(existsSync(path) ? readFileSync(path, "utf8") : ""));
};

/** A studio with stand-ins for the tools and both stores. */
export async function modStudio(options: Parameters<typeof studioFixture>[0] = {}) {
  const workshop = new FakeWorkshop();
  const stores = new FakeStores();
  const made = await studioFixture({
    minecraft: workshop,
    stores: { modrinth: { api: stores.modrinth, seconds: 1 }, curseforge: { api: stores.curseforge, seconds: 1 } },
    ...options,
  });
  let count = 0;
  made.agent.next = ({ root }) =>
    change(
      root,
      (text) => `${text}// Change ${++count}
`,
    );
  // biome-ignore lint/suspicious/noExplicitAny: each test looks at its own part of an answer.
  type Answer = { status: number; body: Record<string, any> };
  const ask = async (path: string, body?: object): Promise<Answer> => {
    const response = await made.call(`/api/${path}`, body);
    return { status: response.status, body: (await response.json()) as Answer["body"] };
  };
  const settled = async (id: string) => {
    const project = await made.studio.project(id);
    while ((await project.state()).work) await Bun.sleep(20);
    return project.state();
  };
  return {
    ...made,
    workshop,
    stores,
    ask,
    settled,
    /** A mod that has passed its first tests. */
    async mod() {
      const { body } = await ask("projects", { description: WISH });
      await settled(body.id);
      return body.id as string;
    },
    /** That mod, with a release of 1.0.0. */
    async released() {
      const id = await this.mod();
      await ask(`projects/${id}/license`, { license: "MIT", holder: "Sam" });
      await ask(`projects/${id}/release`, { version: "1.0.0" });
      const state = await settled(id);
      if (!state.mod?.release) throw new Error(`No release: ${state.mod?.problem}`);
      return { id, release: state.mod.release };
    },
    async stop() {
      await made.stop();
      stores.stop();
    },
  };
}
