import { join } from "node:path";
import { parseArgs } from "node:util";
import { buildGame, makeRunner } from "@studio/agent-runner";
import { openProject, type Resources } from "@studio/core";
import { askStudio } from "@studio/minecraft";
import { playtestCommand, shareOn, tailscaleCertificate } from "@studio/playtest";
import type { Build } from "./build.ts";
import { chooseSecrets, Home } from "./home.ts";
import { serveStudio } from "./server.ts";
import { Studio } from "./studio.ts";

const HELP = `Game Studio

  game-studio               Start the studio and open it in your browser
  --port <number>           Use a fixed port
  --no-open                 Do not open a browser
  --share <name>            Also let your other Tailscale computers in, at this computer's Tailscale name
  --label <text>            Show a label on every screen, such as Development
  --version                 Show the version

Settings are kept in ~/.gamestudio, or in GAMESTUDIO_HOME when that is set. GAMESTUDIO_GAMES chooses the games folder.
GAMESTUDIO_SECRETS=file keeps passwords and keys in a file there, for a computer with no keychain.
GAMESTUDIO_SPEECH is the address of a whisper.cpp server, so requests can be spoken: see docs/run-as-a-service.md.`;

/** `command` is how to start this same program again. `resources` is only unpacked when the studio really starts. */
export async function start(build: Build, command: string[], resources: (home: Home) => Promise<Resources & { ui: string }>) {
  const { values } = parseArgs({
    args: Bun.argv.slice(2),
    options: {
      port: { type: "string" },
      "no-open": { type: "boolean" },
      share: { type: "string" },
      label: { type: "string" },
      version: { type: "boolean" },
      help: { type: "boolean" },
      playtest: { type: "string" },
      "mod-build": { type: "string" },
    },
  });
  if (values.help) return console.log(HELP);
  if (values.version) return console.log(build.commit ? `${build.version} (${build.commit.slice(0, 7)})` : build.version);
  if (values["mod-build"]) process.exit(await askStudio(values["mod-build"], "build"));
  if (values.playtest && isMod(values.playtest)) process.exit(await askStudio(values.playtest, "playtest"));
  if (values.playtest) process.exit(await playtestCommand(values.playtest, (root) => buildGame(root)));

  const share = values.share
    ? await shareOn(values.share).catch((error: Error) => {
        console.error(error.message);
        process.exit(1);
      })
    : undefined;
  const home = new Home();
  const speech = process.env.GAMESTUDIO_SPEECH;
  const { ui, ...files } = await resources(home);
  const tools = home.tools(command);
  const studio = new Studio({
    home,
    resources: files,
    share,
    build,
    speech,
    ...(await chooseSecrets(home.folder)),
    runner: (id, model) => makeRunner(id, { tools, model }),
  });
  await studio.start();
  // Only speaking and playing a mod need a secure page. The certificate makes this computer's name public, so nobody gets one for nothing.
  if (share?.name.endsWith(".ts.net") && (speech || studio.minecraft.isPlayable))
    share.certificate = tailscaleCertificate(share.name, join(home.folder, "certificate"));
  const server = serveStudio(studio, ui, { port: Number(values.port ?? 0), share, token: home.linkKey(), label: values.label?.trim() });
  console.log(`Game Studio is running. Open this link, and keep it to yourself:\n\n  ${server.url}\n\nPress Ctrl+C to stop.`);
  if (server.shared)
    console.log(
      `From your other Tailscale computers:\n\n  ${server.shared}\n\nWhoever has this link can do everything you can in the studio, with your coding agent's account.`,
    );
  if (!values["no-open"]) open(server.url);
  let stopping = false;
  const stop = async () => {
    // Asked a second time, it doesn't wait any longer.
    if (stopping) process.exit(0);
    stopping = true;
    server.stop();
    // A game that is being played saves its world. A service manager gives the studio 20 seconds.
    await Promise.race([studio.stop().catch((error) => console.error(error)), Bun.sleep(15000)]);
    process.exit(0);
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
}

function isMod(root: string) {
  try {
    return openProject(root).kind === "minecraft";
  } catch {
    return false;
  }
}

function open(url: string) {
  const command = process.platform === "darwin" ? ["open", url] : process.platform === "win32" ? ["explorer", url] : ["xdg-open", url];
  try {
    Bun.spawn(command, { stdin: "ignore", stdout: "ignore", stderr: "ignore" }).unref();
  } catch {
    // The link is also printed.
  }
}
