import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const PLACES: Partial<Record<NodeJS.Platform, string[]>> = {
  darwin: ["Google Chrome", "Chromium", "Microsoft Edge", "Brave Browser"].map(
    (name) => `/Applications/${name}.app/Contents/MacOS/${name}`,
  ),
  linux: ["google-chrome", "google-chrome-stable", "chromium", "chromium-browser", "microsoft-edge"],
  win32: [process.env.PROGRAMFILES, process.env["PROGRAMFILES(X86)"], process.env.LOCALAPPDATA].flatMap((folder) =>
    folder ? [join(folder, "Google/Chrome/Application/chrome.exe"), join(folder, "Microsoft/Edge/Application/msedge.exe")] : [],
  ),
};

/** An installed Chrome, Edge or Chromium, or null. CHROME_PATH overrides the search. */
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

type Message = {
  id?: number;
  method?: string;
  params?: Record<string, unknown>;
  result?: unknown;
  error?: { message: string };
  sessionId?: string;
};

/** A small client for Chrome's own debugging protocol, so the studio needs no browser library. */
export class Page {
  private next = 1;
  private waiting = new Map<number, { resolve: (value: never) => void; reject: (error: Error) => void }>();
  private listeners: ((method: string, params: Record<string, unknown>) => void)[] = [];
  private session = "";

  private constructor(
    private socket: WebSocket,
    private process: Bun.Subprocess,
    private profile: string,
  ) {
    socket.onmessage = (event) => {
      const message = JSON.parse(String(event.data)) as Message;
      if (message.id) {
        const waiter = this.waiting.get(message.id);
        this.waiting.delete(message.id);
        if (message.error) waiter?.reject(new Error(message.error.message));
        else waiter?.resolve(message.result as never);
      } else if (message.method && message.sessionId === this.session)
        for (const listener of this.listeners) listener(message.method, message.params ?? {});
    };
    socket.onclose = () => {
      for (const { reject } of this.waiting.values()) reject(new Error("Chrome closed."));
      this.waiting.clear();
    };
  }

  static async open(chrome: string, size = { width: 1280, height: 720 }): Promise<Page> {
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
      "--mute-audio",
      "--enable-unsafe-swiftshader",
      // Containers and CI machines often can't start Chrome's own sandbox. Only use this with games you trust.
      ...(process.env.CHROME_NO_SANDBOX ? ["--no-sandbox"] : []),
    ];
    const child = Bun.spawn([chrome, ...flags, "about:blank"], { stdin: "ignore", stdout: "ignore", stderr: "pipe" });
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
      const page = new Page(socket, child, profile);
      const { targetId } = await page.send<{ targetId: string }>("Target.createTarget", { url: "about:blank" });
      page.session = (await page.send<{ sessionId: string }>("Target.attachToTarget", { targetId, flatten: true })).sessionId;
      await page.send("Emulation.setDeviceMetricsOverride", { ...size, deviceScaleFactor: 1, mobile: false });
      for (const domain of ["Page", "Runtime", "Network", "Log"]) await page.send(`${domain}.enable`);
      return page;
    } catch (error) {
      child.kill("SIGKILL");
      rmSync(profile, { recursive: true, force: true });
      throw error;
    }
  }

  send<T = unknown>(method: string, params: Record<string, unknown> = {}): Promise<T> {
    const id = this.next++;
    const reply = new Promise<T>((resolve, reject) => {
      this.waiting.set(id, { resolve: resolve as (value: never) => void, reject });
    });
    this.socket.send(JSON.stringify({ id, method, params, sessionId: this.session || undefined }));
    return within(15000, "The game stopped responding.", reply);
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

  async screenshot(): Promise<Uint8Array> {
    const { data } = await this.send<{ data: string }>("Page.captureScreenshot", { format: "png" });
    return Buffer.from(data, "base64");
  }

  async close() {
    this.socket.close();
    this.process.kill("SIGKILL");
    await this.process.exited;
    // Chrome's helpers can hold files for a moment after it ends.
    rmSync(this.profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }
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
