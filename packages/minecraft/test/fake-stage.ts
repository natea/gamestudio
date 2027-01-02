import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { RunningGame, RunningScreen, Stage } from "../src/index.ts";

export class FakeGame implements RunningGame {
  text = "";
  stops = 0;
  private done = Promise.withResolvers<number>();
  ended = this.done.promise;
  /** What was in the folder when this game started. */
  jar: Buffer;
  constructor(
    readonly folder: string,
    private stage: FakeStage,
  ) {
    this.jar = readFileSync(join(folder, "mod.jar"));
    stage.now++;
    stage.most = Math.max(stage.most, stage.now);
    void this.ended.then(() => stage.now--);
  }
  log() {
    return this.text;
  }
  join() {
    this.text += "[Server thread/INFO]: System chat: Player joined the game\n";
  }
  end(code: number, text = "") {
    this.text += text;
    this.done.resolve(code);
  }
  async stop() {
    this.stops++;
    await Bun.sleep(this.stage.saving);
    this.done.resolve(143);
  }
}

/** A computer without a screen, sound or Minecraft. The screen is a small page that sends back what it gets. */
export class FakeStage implements Stage {
  cleaned = 0;
  screens = 0;
  games: FakeGame[] = [];
  now = 0;
  most = 0;
  degrees: number | null = 50;
  /** Games are in the world at once, unless a test wants to decide. */
  joins = true;
  saving = 5;
  /** What the browser sent. */
  heard: string[] = [];
  asked: string[] = [];
  screenEnds: () => void = () => {};
  /** The page shown in the frame. */
  html = `<!doctype html><title>Screen</title><body style="margin:0;background:#6a9a4a"><textarea id="overlayInput" style="position:absolute;inset:0;opacity:0"></textarea><script>
const socket = new WebSocket(location.href.replace("http", "ws") + "socket");
document.addEventListener("pointerlockchange", () => socket.send(document.pointerLockElement ? "p,1" : "p,0"));
addEventListener("keydown", (event) => socket.send("kd," + event.code));
</script>`;

  async clean() {
    this.cleaned++;
  }
  async screen(path: string): Promise<RunningScreen> {
    this.screens++;
    const folder = mkdtempSync(join(tmpdir(), "gs-"));
    const socket = join(folder, "screen");
    const end = Promise.withResolvers<void>();
    this.screenEnds = end.resolve;
    const server = Bun.serve({
      unix: socket,
      fetch: (request, server) => {
        const { pathname } = new URL(request.url);
        this.asked.push(pathname);
        if (!pathname.startsWith(path)) return new Response("Wrong prefix", { status: 404 });
        if (server.upgrade(request)) return;
        return new Response(this.html, { headers: { "content-type": "text/html", "x-from-the-screen": "yes" } });
      },
      websocket: {
        message: (one, text) => {
          this.heard.push(String(text));
          one.send(`heard ${text}`);
        },
      },
    });
    return {
      socket,
      ended: end.promise,
      stop: async () => {
        end.resolve();
        server.stop(true);
        rmSync(folder, { recursive: true, force: true });
      },
    };
  }
  game(folder: string) {
    const game = new FakeGame(folder, this);
    this.games.push(game);
    if (this.joins) game.join();
    return game;
  }
  heat() {
    return this.degrees;
  }
}
