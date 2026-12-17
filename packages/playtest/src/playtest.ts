import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { findChrome, Page } from "./chrome.ts";
import { serveGame } from "./serve.ts";

export interface PlaytestReport {
  ok: boolean;
  problems: string[];
  fps: number;
  /** Parts of the game's state that changed because of a key press. */
  responded: string[];
  screenshots: string[];
}

export interface PlaytestOptions {
  /** Where to save screenshots. */
  out?: string;
  minFps?: number;
  loadSeconds?: number;
}

type State = Record<string, unknown>;

/** Open a built game, play it with real key presses, and report what is wrong with it. */
export async function playtest(folder: string, options: PlaytestOptions = {}): Promise<PlaytestReport> {
  const chrome = findChrome();
  if (!chrome) throw new Error("Chrome, Edge or Chromium is needed to test games. Install one and try again.");
  const problems = new Set<string>();
  const report = { fps: 0, responded: [] as string[], screenshots: [] as string[] };
  // Same rules as the preview, so a game that needs the internet fails here and not for the player.
  const server = serveGame(() => folder, { sandbox: true });
  let page: Page | null = null;
  try {
    page = await Page.open(chrome);
    const { send, evaluate } = { send: page.send.bind(page), evaluate: page.evaluate.bind(page) };
    watch(page, problems, server.url);
    await send("Page.navigate", { url: server.url });

    const read = async () => flatten(await evaluate<State | null>("window.__studio?.state?.() ?? null"));
    const deadline = Date.now() + (options.loadSeconds ?? 20) * 1000;
    let early = "";
    // The page may offer its state before the game can answer.
    const peek = () =>
      read().catch((error: Error) => {
        early = error.message;
        return null;
      });
    let state = await peek();
    while ((!state || /^(loading|boot)$/i.test(String(state.phase ?? ""))) && Date.now() < deadline && !problems.size) {
      await Bun.sleep(150);
      state = await peek();
    }
    if (!state)
      problems.add(
        early
          ? `window.__studio.state() fails: ${early}`
          : "The game never offered window.__studio.state(), so it can't be checked. Either it did not start or the hook was removed from src/main.ts.",
      );
    else if (/^(loading|boot)$/i.test(String(state.phase ?? ""))) problems.add("The game was still loading when time ran out.");
    else {
      report.screenshots.push(...(await shoot(page, options.out, "1-start")));
      // Anything that also changes on its own proves nothing about input.
      const restless = new Set<string>();
      for (let i = 0; i < 6; i++) {
        await Bun.sleep(150);
        for (const path of changed(state, await read())) restless.add(path);
      }
      const keys = await evaluate<string[]>("(window.__studio.keys ?? ['ArrowRight', 'Space', 'Enter']).slice(0, 8).map(String)");
      const responded = new Set<string>();
      for (const key of keys) {
        const before = await read();
        await page.key(key, "down");
        for (let i = 0; i < 4; i++) {
          await Bun.sleep(100);
          for (const path of changed(before, await read())) if (!restless.has(path)) responded.add(path);
        }
        await page.key(key, "up");
      }
      report.responded = [...responded];
      if (!responded.size)
        problems.add(
          `Nothing in the game's state changed after pressing ${keys.join(", ")}. The controls don't work, or the state leaves out what they change.`,
        );
      report.screenshots.push(...(await shoot(page, options.out, "2-after-input")));
      report.fps = await evaluate<number>(
        "new Promise((done) => { let frames = 0; const start = performance.now(); (function frame() { frames++; const spent = performance.now() - start; spent > 1500 ? done(Math.round((frames / spent) * 1000)) : requestAnimationFrame(frame); })(); })",
      );
      const least = options.minFps ?? Number(process.env.PLAYTEST_MIN_FPS || 30);
      if (report.fps < least) problems.add(`The game runs at ${report.fps} frames per second, under the ${least} needed to feel smooth.`);
    }
  } catch (error) {
    problems.add(error instanceof Error ? error.message : String(error));
  } finally {
    await page?.close();
    server.stop();
  }
  return { ok: !problems.size, problems: [...problems], ...report };
}

function watch(page: Page, problems: Set<string>, home: string) {
  const add = (text: string) => problems.size < 12 && problems.add(text.slice(0, 700));
  const asked = new Map<unknown, string>();
  page.on((method, params) => {
    if (method === "Network.requestWillBeSent") asked.set(params.requestId, (params.request as { url: string }).url);
    if (method === "Runtime.exceptionThrown") {
      const details = params.exceptionDetails as { text: string; exception?: { description?: string } };
      add(`Error: ${details.exception?.description ?? details.text}`);
    } else if (method === "Runtime.consoleAPICalled" && params.type === "error") {
      const parts = params.args as { value?: unknown; description?: string }[];
      add(`The game reported: ${parts.map((part) => part.description ?? String(part.value)).join(" ")}`);
    } else if (method === "Log.entryAdded") {
      const entry = params.entry as { source: string; level: string; text: string };
      if (entry.level === "error" && entry.source === "security") add(`The game tried something that is not allowed: ${entry.text}`);
    } else if (method === "Network.responseReceived") {
      const { status, url } = params.response as { status: number; url: string };
      if (status >= 400 && !url.endsWith("/favicon.ico")) add(`${url.replace(home, "")} is missing (${status}).`);
    } else if (method === "Network.loadingFailed" && !params.canceled) {
      // An isolated page sees a missing picture as a failed load, without a status.
      const url = asked.get(params.requestId) ?? "";
      const name = url.replace(home, "");
      if (url.startsWith(home) && name !== "favicon.ico" && ![...problems].some((one) => one.startsWith(`${name} is missing`)))
        add(`${name} is missing or can't be loaded.`);
    } else if (method === "Page.javascriptDialogOpening") {
      add("The game opened a browser dialog, which stops play.");
      page.send("Page.handleJavaScriptDialog", { accept: true }).catch(() => {});
    }
  });
}

async function shoot(page: Page, out: string | undefined, name: string) {
  if (!out) return [];
  mkdirSync(out, { recursive: true });
  const path = join(out, `${name}.png`);
  writeFileSync(path, await page.screenshot());
  return [path];
}

/** { player: { x: 1 } } becomes { "player.x": 1 }. */
function flatten(value: unknown, prefix = "", into: Record<string, unknown> = {}): Record<string, unknown> | null {
  if (value === null || value === undefined) return prefix ? into : null;
  for (const [key, inner] of Object.entries(value as State)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (inner && typeof inner === "object" && path.split(".").length < 6) flatten(inner, path, into);
    else into[path] = inner;
  }
  return into;
}

function changed(before: Record<string, unknown> | null, after: Record<string, unknown> | null) {
  const paths = new Set([...Object.keys(before ?? {}), ...Object.keys(after ?? {})]);
  return [...paths].filter((path) => before?.[path] !== after?.[path]);
}
