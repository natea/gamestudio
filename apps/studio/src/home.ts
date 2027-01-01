import { randomBytes } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { type AgentId, isAgentId } from "@studio/agent-runner";
import { readJson, writeJson } from "@studio/core";

export interface SavedModel {
  model: string;
  server?: { address: string; networkIsPrivate: boolean; context?: number; sees?: boolean };
}

export interface Settings {
  projects: string;
  /** The coding agent that builds the games. Missing only on a new install, until the studio picks the first one that is ready. */
  agent?: AgentId;
  /** The model each agent uses, when it is not the agent's own default. A server's key is in the keychain. */
  models?: Partial<Record<AgentId, SavedModel>>;
  host?: { address: string; networkIsPrivate: boolean };
  /** The user chose to start without a render host. */
  hostSkipped?: boolean;
  /** Who makes images, sprites and textures. WanGP when missing. The Higgsfield key is in the keychain. */
  pictures?: "higgsfield";
  /** Who makes sound effects. WanGP when missing. The ElevenLabs key is in the keychain. */
  sounds?: "elevenlabs";
  /** Who makes music. WanGP when missing, and while the ElevenLabs plan can't make music. */
  music?: "elevenlabs";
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

  /** The key in the studio's link. It is kept, so the link still works after a restart. Deleting the file makes a new one. */
  linkKey(): string {
    const path = join(this.folder, "link-key");
    const saved = existsSync(path) ? readFileSync(path, "utf8").trim() : "";
    if (/^[\w-]{32,}$/.test(saved)) return saved;
    const key = randomBytes(24).toString("base64url");
    writeFileSync(path, key, { mode: 0o600 });
    chmodSync(path, 0o600);
    return key;
  }

  /** The browser profile the user signs in to itch.io with. It holds a live session, so it is never given to a game or an agent. */
  get itchBrowser() {
    return join(this.folder, "itch-browser");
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
    // A login shell can reset the PATH the agent was started with, so this puts the folder back in front.
    writeFileSync(join(folder, "path.sh"), `export PATH=${quote(folder)}:"$PATH"\n`);
    if (process.platform === "win32") {
      writeFileSync(join(folder, "bun.cmd"), `@set BUN_BE_BUN=1\r\n@"${process.execPath}" %*\r\n`);
      writeFileSync(join(folder, "playtest.cmd"), `@${command.map((part) => `"${part}"`).join(" ")} --playtest "%CD%"\r\n`);
    }
    return folder;
  }
}
