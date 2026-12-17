import { parseArgs } from "node:util";
import { buildGame, makeRunner } from "@studio/agent-runner";
import type { Resources } from "@studio/core";
import { playtestCommand } from "@studio/playtest";
import { Home } from "./home.ts";
import { serveStudio } from "./server.ts";
import { Studio } from "./studio.ts";

const HELP = `Game Studio

  game-studio               Start the studio and open it in your browser
  --port <number>           Use a fixed port
  --no-open                 Do not open a browser
  --version                 Show the version

Settings are kept in ~/.gamestudio, or in GAMESTUDIO_HOME when that is set.`;

/** `command` is how to start this same program again. `resources` is only unpacked when the studio really starts. */
export async function start(version: string, command: string[], resources: (home: Home) => Promise<Resources & { ui: string }>) {
  const { values } = parseArgs({
    args: Bun.argv.slice(2),
    options: {
      port: { type: "string" },
      "no-open": { type: "boolean" },
      version: { type: "boolean" },
      help: { type: "boolean" },
      playtest: { type: "string" },
    },
  });
  if (values.help) return console.log(HELP);
  if (values.version) return console.log(version);
  if (values.playtest) process.exit(await playtestCommand(values.playtest, (root) => buildGame(root)));

  const home = new Home();
  const { ui, ...files } = await resources(home);
  const tools = home.tools(command);
  const studio = new Studio({ home, resources: files, runner: (id) => makeRunner(id, { tools }) });
  await studio.start();
  const server = serveStudio(studio, ui, { port: Number(values.port ?? 0) });
  console.log(`Game Studio is running. Open this link, and keep it to yourself:\n\n  ${server.url}\n\nPress Ctrl+C to stop.`);
  if (!values["no-open"]) open(server.url);
  const stop = () => {
    studio.stop();
    server.stop();
    process.exit(0);
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
}

function open(url: string) {
  const command = process.platform === "darwin" ? ["open", url] : process.platform === "win32" ? ["explorer", url] : ["xdg-open", url];
  try {
    Bun.spawn(command, { stdin: "ignore", stdout: "ignore", stderr: "ignore" }).unref();
  } catch {
    // The link is also printed.
  }
}
