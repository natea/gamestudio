/** The coding agents the studio can drive, in the order a new install tries them. */
export const AGENT_IDS = ["claude", "codex", "opencode", "gemini", "grok"] as const;
export type AgentId = (typeof AGENT_IDS)[number];

export interface AgentInfo {
  id: AgentId;
  name: string;
  /** The command that starts the agent. */
  program: string[];
  /** Where to get it. */
  install: string;
  /** How to sign in once it is installed. */
  signIn: string;
  /** The agent's own sign-in variables. Every other variable is left out of its environment. */
  env: RegExp;
  /** The version the studio was tested with, when it has been. */
  tested: string;
  /** What its model names look like. */
  models: string;
  /** It can use a model server of the user's own. */
  ownServer?: boolean;
}

export const AGENTS: AgentInfo[] = [
  {
    id: "claude",
    name: "Claude Code",
    program: ["claude"],
    install: "https://claude.com/claude-code",
    signIn: "Run claude in a terminal and sign in.",
    env: /^(ANTHROPIC_\w+|CLAUDE_CONFIG_DIR|CLAUDE_CODE_OAUTH_TOKEN)$/,
    tested: "2.1.350",
    models: "Such as opus or sonnet, or a full model name.",
  },
  {
    id: "codex",
    name: "Codex",
    program: ["codex"],
    install: "https://developers.openai.com/codex/cli",
    signIn: "Run codex login in a terminal.",
    env: /^(OPENAI_\w+|CODEX_HOME)$/,
    tested: "0.177.4",
    models: "A name from the /model list in Codex.",
  },
  {
    id: "opencode",
    name: "OpenCode",
    program: ["opencode"],
    install: "https://opencode.ai",
    signIn: "Run opencode auth login in a terminal and sign in to a provider.",
    env: /^(OPENCODE_\w+)$/,
    tested: "2.4.5",
    models: "Provider and model, as `opencode models` lists them.",
    ownServer: true,
  },
  {
    id: "gemini",
    name: "Gemini CLI",
    program: ["gemini"],
    install: "https://github.com/google-gemini/gemini-cli",
    signIn: "Run gemini in a terminal and sign in with Google, or set GEMINI_API_KEY.",
    env: /^(GEMINI_\w+|GOOGLE_\w+)$/,
    tested: "0.47.0",
    models: "A name from the /model list in Gemini CLI.",
  },
  {
    id: "grok",
    name: "Grok Build",
    // Grok Build's own agent, built on Cursor's agent CLI.
    program: ["grok-build", "agent"],
    install: "https://docs.grok.com/build",
    signIn: "Run grok-build agent login in a terminal, or set GROK_BUILD_API_KEY.",
    env: /^(GROK_BUILD_\w+|CURSOR_\w+)$/,
    tested: "2026.12.15",
    models: "A name from `grok-build agent models`.",
  },
];

export const isAgentId = (value: unknown): value is AgentId => AGENT_IDS.includes(value as AgentId);

export function agentInfo(id: AgentId): AgentInfo {
  return AGENTS.find((agent) => agent.id === id)!;
}

const others = (id: AgentId) => {
  const names = AGENTS.filter((agent) => agent.id !== id).map((agent) => agent.name);
  return `${names.slice(0, -1).join(", ")} or ${names.at(-1)}`;
};

/** What to do when the chosen agent can't run yet, and which others would do. */
export function notReady(id: AgentId, problem: "install" | "sign-in"): string {
  const { name, install, signIn } = agentInfo(id);
  const fix =
    problem === "install"
      ? `${name} builds the games, and it isn't installed. Get it from ${install}. ${signIn} Then try again.`
      : `${name} is installed but not signed in. ${signIn} Then try again.`;
  return `${fix} Game Studio can also use ${others(id)}: choose one in Settings.`;
}

/** Is the first number in a line older than the tested one? */
export function olderThan(version: string | undefined, tested: string): boolean {
  if (!version) return false;
  const parts = (text: string) => (text.match(/\d+(\.\d+)*/)?.[0] ?? "").split(".").map(Number);
  const [a, b] = [parts(version), parts(tested)];
  for (let i = 0; i < Math.max(a.length, b.length); i++) if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) < (b[i] ?? 0);
  return false;
}
