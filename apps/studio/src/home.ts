import { chmodSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { type AgentId, isAgentId } from "@studio/agent-runner";
import { readJson, writeJson } from "@studio/core";

export interface Settings {
  projects: string;
  /** The coding agent that builds the games. Missing only on a new install, until the studio picks the first one that is ready. */
  agent?: AgentId;
  host?: { address: string; networkIsPrivate: boolean };
  /** The user chose to start without a render host. */
  hostSkipped?: boolean;
  repairs: number;
  minutes: number;
  /** Wait for the user to approve each asset, for example when every job costs money. Off by default. */
  askBeforeMaking?: boolean;
  itch?: Record<string, string>;
}

/** Where passwords live. The real one is the system keychain. */
export interface SecretStore {
  get(name: string): Promise<string | null>;
  set(name: string, value: string | null): Promise<void>;
}

const SERVICE = "game-studio";

export const keychain: SecretStore = {
  get: (name) => Bun.secrets.get({ service: SERVICE, name }),
  async set(name, value) {
    if (value === null) await Bun.secrets.delete({ service: SERVICE, name });
    else await Bun.secrets.set({ service: SERVICE, name, value });
  },
};

/** The studio's own folder, outside every project. */
export class Home {
  constructor(readonly folder = process.env.GAMESTUDIO_HOME || join(homedir(), ".gamestudio")) {
    mkdirSync(folder, { recursive: true, mode: 0o700 });
  }

  private get path() {
    return join(this.folder, "settings.json");
  }

  load(): Settings {
    if (!existsSync(this.path)) return { projects: join(homedir(), "Games"), repairs: 3, minutes: 45 };
    const saved = readJson(this.path) as Partial<Settings>;
    // Settings saved before agents could be chosen belong to Claude Code.
    const agent = isAgentId(saved.agent) ? saved.agent : "claude";
    return { projects: join(homedir(), "Games"), repairs: 3, minutes: 45, ...saved, agent };
  }

  save(settings: Settings) {
    writeJson(this.path, settings);
  }

  /** Small commands the coding agent may run: `bun` and `playtest`. Both are this program. */
  tools(command: string[]): string {
    const folder = join(this.folder, "bin");
    mkdirSync(folder, { recursive: true });
    const quote = (text: string) => `'${text.replaceAll("'", "'\\''")}'`;
    const scripts = {
      bun: `#!/bin/sh\nBUN_BE_BUN=1 exec ${quote(process.execPath)} "$@"\n`,
      playtest: `#!/bin/sh\nexec ${command.map(quote).join(" ")} --playtest "$PWD"\n`,
    };
    for (const [name, script] of Object.entries(scripts)) {
      writeFileSync(join(folder, name), script);
      chmodSync(join(folder, name), 0o755);
    }
    if (process.platform === "win32") {
      writeFileSync(join(folder, "bun.cmd"), `@set BUN_BE_BUN=1\r\n@"${process.execPath}" %*\r\n`);
      writeFileSync(join(folder, "playtest.cmd"), `@${command.map((part) => `"${part}"`).join(" ")} --playtest "%CD%"\r\n`);
    }
    return folder;
  }
}
