import { randomBytes } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { type AgentId, isAgentId } from "@studio/agent-runner";
import { readJson, writeJson } from "@studio/core";
import { within } from "@studio/playtest";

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
  pictures?: "higgsfield" | "higgsfield-plan";
  /** Set when the user connected the Higgsfield CLI's own sign-in. The sign-in itself stays with the CLI. */
  higgsfieldPlan?: { model: string };
  /** Who makes sound effects. WanGP when missing. The ElevenLabs key is in the keychain. */
  sounds?: "elevenlabs";
  /** Who makes music. WanGP when missing, and while the ElevenLabs plan can't make music. */
  music?: "elevenlabs";
  repairs: number;
  minutes: number;
  /** Wait for the user to approve each asset, for example when every job costs money. Off by default. */
  askBeforeMaking?: boolean;
  itch?: Record<string, string>;
  /** Each mod's pages on the stores. The tokens are in the keychain. */
  stores?: Record<string, { modrinth?: string; curseforge?: { id: string; name: string } }>;
}

/** Where passwords live: the system keychain, or a file on a computer that has none. */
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

/** For a computer with no usable keychain, such as a server nobody logs in to. Only the user the studio runs as can read the file. */
export class FileSecrets implements SecretStore {
  constructor(private folder: string) {}

  private get path() {
    return join(this.folder, "secrets.json");
  }

  private load(): Record<string, string> {
    return existsSync(this.path) ? (readJson(this.path) as Record<string, string>) : {};
  }

  async get(name: string) {
    const all = this.load();
    return Object.hasOwn(all, name) ? all[name]! : null;
  }

  async set(name: string, value: string | null) {
    const { [name]: _, ...others } = this.load();
    const next = `${this.path}.${process.pid}`;
    chmodSync(this.folder, 0o700);
    writeFileSync(next, JSON.stringify(value === null ? others : { ...others, [name]: value }), { mode: 0o600 });
    chmodSync(next, 0o600);
    renameSync(next, this.path);
  }
}

export type SecretsPlace = "keychain" | "file";

/**
 * Tries the keychain by saving something: a locked one still answers when it is only read.
 * Once there is a file it stays in use, so a keychain that is unlocked one day and not the next can't hide a saved key.
 */
export async function chooseSecrets(
  folder: string,
  { store = keychain, seconds = 3 }: { store?: SecretStore; seconds?: number } = {},
): Promise<{ secrets: SecretStore; secretsIn: SecretsPlace }> {
  const file = { secrets: new FileSecrets(folder), secretsIn: "file" as const };
  if (process.env.GAMESTUDIO_SECRETS === "file" || existsSync(join(folder, "secrets.json"))) return file;
  const attempt = async () => {
    await store.set("probe", "works");
    if ((await store.get("probe")) !== "works") throw new Error("The keychain did not keep what was saved.");
    await store.set("probe", null);
  };
  try {
    await within(seconds * 1000, "The keychain did not answer.", attempt());
    return { secrets: store, secretsIn: "keychain" };
  } catch {
    return file;
  }
}

/** The studio's own folder, outside every project. */
export class Home {
  constructor(readonly folder = process.env.GAMESTUDIO_HOME || join(homedir(), ".gamestudio")) {
    mkdirSync(folder, { recursive: true, mode: 0o700 });
  }

  private get path() {
    return join(this.folder, "settings.json");
  }

  load(): Settings {
    // A development studio names its own games folder, so it can never open the real games.
    const own = process.env.GAMESTUDIO_GAMES;
    const usual = { projects: own || join(homedir(), "Games"), repairs: 3, minutes: 45 };
    if (!existsSync(this.path)) return usual;
    const saved = readJson(this.path) as Partial<Settings>;
    // Settings saved before agents could be chosen belong to Claude Code.
    const agent = isAgentId(saved.agent) ? saved.agent : "claude";
    return { ...usual, ...saved, ...(own ? { projects: own } : {}), agent };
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

  /** When the games were last backed up. The backup writes this file from the computer it copies to. */
  lastBackup(): string | null {
    const path = join(this.folder, "last-backup");
    const at = existsSync(path) ? Date.parse(readFileSync(path, "utf8").trim()) : Number.NaN;
    return Number.isNaN(at) ? null : new Date(at).toISOString();
  }

  /** The browser profile the user signs in to itch.io with. It holds a live session, so it is never given to a game or an agent. */
  get itchBrowser() {
    return join(this.folder, "itch-browser");
  }

  /** Small commands the coding agent may run: `bun`, `playtest`, and `mod-build` for the build of a mod. All are this program. */
  tools(command: string[]): string {
    const folder = join(this.folder, "bin");
    mkdirSync(folder, { recursive: true });
    const quote = (text: string) => `'${text.replaceAll("'", "'\\''")}'`;
    const scripts = {
      bun: `#!/bin/sh\nBUN_BE_BUN=1 exec ${quote(process.execPath)} "$@"\n`,
      playtest: `#!/bin/sh\nexec ${command.map(quote).join(" ")} --playtest "$PWD"\n`,
      "mod-build": `#!/bin/sh\nexec ${command.map(quote).join(" ")} --mod-build "$PWD"\n`,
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
