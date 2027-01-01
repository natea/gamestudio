import { type ChildProcess, spawn } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import type { Readable, Writable } from "node:stream";

const PLACES: Partial<Record<NodeJS.Platform, string[]>> = {
  darwin: ["Google Chrome", "Chromium", "Microsoft Edge", "Brave Browser"].map(
    (name) => `/Applications/${name}.app/Contents/MacOS/${name}`,
  ),
  linux: ["google-chrome", "google-chrome-stable", "chromium", "chromium-browser", "microsoft-edge"],
  win32: [process.env.PROGRAMFILES, process.env["PROGRAMFILES(X86)"], process.env.LOCALAPPDATA].flatMap((folder) =>
    folder ? [join(folder, "Google/Chrome/Application/chrome.exe"), join(folder, "Microsoft/Edge/Application/msedge.exe")] : [],
  ),
};

/** An installed Chrome, Edge or Chromium, or null. CHROME_PATH overrides the search. CHROME_FLAGS adds flags to the hidden browser. */
export function findChrome(): string | null {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  for (const place of PLACES[process.platform] ?? []) {
    if (place.includes("/") || place.includes("\\")) {
      if (existsSync(place)) return place;
    } else {
      const found = Bun.which(place);
      if (found) return found;
    }
  }
  return null;
}

/** Whether a person could see a browser window opened here. A server has no screen, and Chrome's headless shell has no windows. */
export function canShowWindow(chrome = findChrome(), env: Record<string, string | undefined> = process.env, platform = process.platform) {
  if (chrome && /headless/i.test(basename(chrome))) return false;
  return platform !== "linux" || Boolean(env.DISPLAY || env.WAYLAND_DISPLAY);
}

type Message = {
  id?: number;
  method?: string;
  params?: Record<string, unknown>;
  result?: unknown;
  error?: { message: string };
  sessionId?: string;
};

/** How messages reach Chrome: a local socket for hidden test browsers, a private pipe for the one the user signs in with. */
interface Link {
  send(text: string): void;
  /** Ends Chrome and waits until it has gone. */
  end(): Promise<void>;
  onmessage: (text: string) => void;
  onclose: () => void;
}

/** A small client for Chrome's own debugging protocol, so the studio needs no browser library. */
export class Page {
  private next = 1;
  private waiting = new Map<number, { resolve: (value: never) => void; reject: (error: Error) => void }>();
  private listeners: ((method: string, params: Record<string, unknown>) => void)[] = [];
  private session = "";

  private slow = "The game stopped responding.";

  private constructor(private link: Link) {
    link.onmessage = (text) => {
      const message = JSON.parse(text) as Message;
      if (message.id) {
        const waiter = this.waiting.get(message.id);
        this.waiting.delete(message.id);
        if (message.error) waiter?.reject(new Error(message.error.message));
        else waiter?.resolve(message.result as never);
      } else if (message.method === "Target.detachedFromTarget" && this.session && message.params?.sessionId === this.session) {
        // The window was closed. On a Mac Chrome keeps running without it, so this is the only sign.
        link.onclose();
      } else if (message.method && message.sessionId === this.session)
        for (const listener of this.listeners) listener(message.method, message.params ?? {});
    };
    link.onclose = () => {
      this.closed = true;
      for (const { reject } of this.waiting.values()) reject(new Error("Chrome closed."));
      this.waiting.clear();
    };
  }

  /** True once the browser has gone, for example because the user closed its window. */
  closed = false;

  /** A hidden browser with a profile of its own that is deleted afterwards. */
  static async open(chrome: string, size = { width: 1280, height: 720 }): Promise<Page> {
    const page = new Page(await hidden(chrome, size));
    try {
      const { targetId } = await page.send<{ targetId: string }>("Target.createTarget", { url: "about:blank" });
      await page.attach(targetId);
      await page.send("Emulation.setDeviceMetricsOverride", { ...size, deviceScaleFactor: 1, mobile: false });
      return page;
    } catch (error) {
      await page.close();
      throw error;
    }
  }

  /**
   * A browser the user signs in with, in a profile that is kept. No port is opened, so no other program can steer it.
   * `headless` is for tests.
   */
  static async openKept(chrome: string, profile: string, headless = false): Promise<Page> {
    const page = new Page(kept(chrome, profile, headless));
    page.slow = "The browser stopped responding.";
    try {
      let target: { targetId: string } | undefined;
      for (let i = 0; !target; i++) {
        const { targetInfos } = await page.send<{ targetInfos: { targetId: string; type: string }[] }>("Target.getTargets");
        target = targetInfos.find((one) => one.type === "page");
        if (!target && i > 50) throw new Error("Chrome did not open a window.");
        if (!target) await Bun.sleep(100);
      }
      // Only Page: sites behind Cloudflare treat a window with Runtime turned on as a bot and never let the sign-in through.
      await page.attach(target.targetId, ["Page"]);
      return page;
    } catch (error) {
      await page.close();
      throw error;
    }
  }

  private async attach(targetId: string, domains = ["Page", "Runtime", "Network", "Log"]) {
    this.session = (await this.send<{ sessionId: string }>("Target.attachToTarget", { targetId, flatten: true })).sessionId;
    for (const domain of domains) await this.send(`${domain}.enable`);
  }

  send<T = unknown>(method: string, params: Record<string, unknown> = {}): Promise<T> {
    if (this.closed) return Promise.reject(new Error("Chrome closed."));
    const id = this.next++;
    const reply = new Promise<T>((resolve, reject) => {
      this.waiting.set(id, { resolve: resolve as (value: never) => void, reject });
    });
    this.link.send(JSON.stringify({ id, method, params, sessionId: this.session || undefined }));
    return within(15000, this.slow, reply);
  }

  on(listener: (method: string, params: Record<string, unknown>) => void) {
    this.listeners.push(listener);
  }

  async evaluate<T>(expression: string): Promise<T> {
    const answer = await this.send<{ result: { value: T }; exceptionDetails?: { text: string; exception?: { description?: string } } }>(
      "Runtime.evaluate",
      {
        expression,
        returnByValue: true,
        awaitPromise: true,
      },
    );
    if (answer.exceptionDetails) throw new Error(answer.exceptionDetails.exception?.description ?? answer.exceptionDetails.text);
    return answer.result.value;
  }

  async key(code: string, type: "down" | "up") {
    const known: Record<string, [string, number, string?]> = {
      Space: [" ", 32, " "],
      Enter: ["Enter", 13, "\r"],
      Escape: ["Escape", 27],
      ArrowLeft: ["ArrowLeft", 37],
      ArrowUp: ["ArrowUp", 38],
      ArrowRight: ["ArrowRight", 39],
      ArrowDown: ["ArrowDown", 40],
      ShiftLeft: ["Shift", 16],
    };
    const letter = /^Key([A-Z])$/.exec(code)?.[1] ?? /^Digit(\d)$/.exec(code)?.[1];
    const [key, number, text] = known[code] ?? (letter ? [letter.toLowerCase(), letter.charCodeAt(0), letter.toLowerCase()] : [code, 0]);
    await this.send("Input.dispatchKeyEvent", {
      type: type === "up" ? "keyUp" : text ? "keyDown" : "rawKeyDown",
      code,
      key,
      windowsVirtualKeyCode: number,
      ...(type === "down" && text ? { text } : {}),
    });
  }

  async click(x: number, y: number) {
    for (const type of ["mousePressed", "mouseReleased"])
      await this.send("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1 });
  }

  async screenshot(format: "png" | "jpeg" = "png"): Promise<Uint8Array> {
    const { data } = await this.send<{ data: string }>("Page.captureScreenshot", { format, ...(format === "jpeg" ? { quality: 90 } : {}) });
    return Buffer.from(data, "base64");
  }

  /** Give files to a file input, found by an expression that returns it. */
  async choose(expression: string, files: string[]) {
    const { result } = await this.send<{ result: { objectId?: string } }>("Runtime.evaluate", { expression });
    if (!result.objectId) throw new Error("The page did not ask for a file.");
    await this.send("DOM.setFileInputFiles", { objectId: result.objectId, files });
  }

  close(): Promise<void> {
    return this.link.end();
  }
}

async function hidden(chrome: string, size: { width: number; height: number }): Promise<Link> {
  const profile = mkdtempSync(join(tmpdir(), "playtest-"));
  const flags = [
    "--headless=new",
    "--remote-debugging-port=0",
    `--user-data-dir=${profile}`,
    `--window-size=${size.width},${size.height}`,
    "--no-first-run",
    "--no-default-browser-check",
    "--disable-extensions",
    "--disable-background-networking",
    "--autoplay-policy=no-user-gesture-required",
    // Games still play sound, but into nothing. Muting alone opens the real speakers for every browser, and macOS's
    // audio service was twice found holding about 200 sessions of browsers long gone, using over three processor cores.
    "--disable-audio-output",
    "--enable-unsafe-swiftshader",
    // Containers and CI machines often can't start Chrome's own sandbox. Only use this with games you trust.
    ...(process.env.CHROME_NO_SANDBOX ? ["--no-sandbox"] : []),
    // A computer with no screen draws 3D on its processor unless it is told how to reach its graphics card.
    ...(process.env.CHROME_FLAGS?.split(/\s+/).filter(Boolean) ?? []),
  ];
  const child = Bun.spawn([chrome, ...flags, "about:blank"], { stdin: "ignore", stdout: "ignore", stderr: "pipe" });
  const release = guard(child.pid, profile);
  const end = async () => {
    child.kill("SIGKILL");
    await child.exited;
    // Chrome's helpers can hold files for a moment after it ends.
    rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    release();
  };
  try {
    const address = await within(15000, "Chrome did not start.", readAddress(child.stderr));
    const socket = new WebSocket(address);
    await within(
      10000,
      "Chrome did not answer.",
      new Promise<void>((resolve, reject) => {
        socket.onopen = () => resolve();
        socket.onerror = () => reject(new Error("Chrome did not answer."));
      }),
    );
    const link: Link = {
      send: (text) => socket.send(text),
      end: () => {
        socket.close();
        return end();
      },
      onmessage: () => {},
      onclose: () => {},
    };
    socket.onmessage = (event) => link.onmessage(String(event.data));
    socket.onclose = () => link.onclose();
    return link;
  } catch (error) {
    await end();
    throw error;
  }
}

/**
 * Ends the browser and deletes its profile if this program dies before it can, for example when a test run is killed.
 * A small shell waits on a pipe that closes with this program, however it ends. Returns a function that calls it off.
 */
function guard(pid: number, profile: string): () => void {
  if (process.platform === "win32") return () => {};
  const script = 'read -r done && exit; kill -9 "$1"; sleep 1; rm -rf "$2"';
  const shell = Bun.spawn(["/bin/sh", "-c", script, "sh", String(pid), profile], {
    stdin: "pipe",
    stdout: "ignore",
    stderr: "ignore",
    // Out of reach of a Ctrl-C or kill meant for the whole group.
    detached: true,
  });
  shell.unref();
  return () => {
    shell.stdin.write("done\n");
    shell.stdin.end();
  };
}

function kept(chrome: string, profile: string, headless: boolean): Link {
  mkdirSync(profile, { recursive: true, mode: 0o700 });
  chmodSync(profile, 0o700);
  const flags = [
    ...(headless ? ["--headless=new"] : []),
    ...(process.env.CHROME_NO_SANDBOX ? ["--no-sandbox"] : []),
    "--remote-debugging-pipe",
    // The debugging pipe sets navigator.webdriver, and Cloudflare then shows its check on every itch.io page,
    // again and again, even after the user ticks it by hand. This window is the user's own, signed in by them.
    "--disable-blink-features=AutomationControlled",
    `--user-data-dir=${profile}`,
    "--window-size=1200,900",
    "--no-first-run",
    "--no-default-browser-check",
    "--disable-extensions",
    "--disable-sync",
  ];
  // Chrome talks on files 3 and 4. A shell maps them to stdin and stdout, because Bun at times closes extra pipes too early.
  const windows = process.platform === "win32";
  const child: ChildProcess = windows
    ? spawn(chrome, [...flags, "about:blank"], { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"] })
    : spawn("/bin/sh", ["-c", 'exec "$0" "$@" 3<&0 4>&1 </dev/null >/dev/null', chrome, ...flags, "about:blank"], {
        stdio: ["pipe", "pipe", "ignore"],
      });
  const input = child.stdio[windows ? 3 : 0] as Writable;
  const output = child.stdio[windows ? 4 : 1] as Readable;
  const gone = new Promise<void>((resolve) => {
    child.once("exit", () => resolve());
    child.once("error", () => resolve());
  });
  const link: Link = {
    send: (text) => void input.write(`${text}\0`),
    async end() {
      // Asked to close instead of killed, so Chrome saves the sign-in.
      input.write(`${JSON.stringify({ id: 0, method: "Browser.close" })}\0`);
      const late = setTimeout(() => child.kill("SIGKILL"), 5000);
      await gone;
      clearTimeout(late);
    },
    onmessage: () => {},
    onclose: () => {},
  };
  input.on("error", () => {});
  output.on("error", () => {});
  let waiting: Buffer[] = [];
  output.on("data", (part: Buffer) => {
    for (let rest = part; ; ) {
      const at = rest.indexOf(0);
      if (at < 0) {
        waiting.push(rest);
        return;
      }
      const text = Buffer.concat([...waiting, rest.subarray(0, at)]).toString();
      waiting = [];
      link.onmessage(text);
      rest = rest.subarray(at + 1);
    }
  });
  void gone.then(() => link.onclose());
  return link;
}

async function readAddress(stream: ReadableStream<Uint8Array>): Promise<string> {
  const decoder = new TextDecoder();
  let text = "";
  for await (const part of stream) {
    text += decoder.decode(part, { stream: true });
    const address = /DevTools listening on (ws:\/\/\S+)/.exec(text)?.[1];
    if (address) return address;
  }
  throw new Error(`Chrome did not start. ${text.trim().slice(-300)}`);
}

export async function within<T>(ms: number, message: string, work: Promise<T>): Promise<T> {
  let timer: Timer | undefined;
  try {
    return await Promise.race([
      work,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(message)), ms);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}
