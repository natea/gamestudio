import { timingSafeEqual } from "node:crypto";
import type { LiveGame } from "@studio/minecraft";
import type { Upgrade } from "@studio/playtest";

/** One browser's connection to the screen of a live game. */
export interface LiveLink {
  live: LiveGame;
  /** The screen's socket, and the address on it. */
  to: string;
  protocols: string[];
  screen?: WebSocket;
  /** What the browser sent before the screen answered. */
  early: (string | Buffer<ArrayBuffer>)[];
  /** Whether the browser holds Escape down, and when it was last let go. */
  left: { down: boolean; at: number };
}

export const isLive = (path: string) => path.startsWith("/live/");

/**
 * The client only talks to this studio. The frame is shown by the studio's own page and no other.
 * It makes its workers and styles itself, so those are allowed from memory.
 */
const POLICY =
  "default-src 'self' blob: data:; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' blob:; style-src 'self' 'unsafe-inline'; connect-src 'self' blob: data:; worker-src 'self' blob: data:; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'";

const refused = () => new Response("Not found.", { status: 404, headers: { "cache-control": "no-store" } });

/** Passes the live game's picture, sound and input on. It listens on a private socket, so this is the only way to it. */
export async function showLive(live: LiveGame, request: Request, url: URL, upgrade: Upgrade<LiveLink>): Promise<Response | undefined> {
  const given = Buffer.from(url.pathname.slice(0, live.path.length));
  const wanted = Buffer.from(live.path);
  const { socket } = live;
  if (given.length !== wanted.length || !timingSafeEqual(given, wanted) || !socket || request.method !== "GET") return refused();
  const address = `${url.pathname}${url.search}`;
  if (request.headers.get("upgrade")?.toLowerCase() === "websocket") {
    const protocols = (request.headers.get("sec-websocket-protocol") ?? "")
      .split(",")
      .map((one) => one.trim())
      .filter(Boolean);
    return upgrade({ live, to: `ws+unix://${socket}:${address}`, protocols, early: [], left: { down: false, at: 0 } })
      ? undefined
      : refused();
  }
  const answer = await fetch(`http://localhost${address}`, {
    unix: socket,
    redirect: "manual",
    headers: { "accept-encoding": "identity" },
  }).catch(() => null);
  if (!answer) return refused();
  const headers = new Headers({
    "content-security-policy": POLICY,
    "cache-control": "no-store",
    "referrer-policy": "no-referrer",
    "x-content-type-options": "nosniff",
  });
  const type = answer.headers.get("content-type");
  if (type) headers.set("content-type", type);
  return new Response(answer.body, { status: answer.status, headers });
}

/** Keys, clicks and movement. Everything else the browser sends is about the picture, and is no sign of a player. */
const PLAYED = /^(kd|ku|kh|m|m2|pn),/;
/** The client says this when the browser lets go of the mouse, and sends keys by their X number. */
const FREED = "p,0";
const ESCAPE = 65307;

export const liveSockets: Bun.WebSocketHandler<LiveLink> = {
  // Video is already small, and a lost part would spoil the picture, so a browser that can't keep up connects again.
  perMessageDeflate: false,
  backpressureLimit: 16 * 1048576,
  closeOnBackpressureLimit: true,
  maxPayloadLength: 1048576,
  open(browser) {
    const { to, protocols, early } = browser.data;
    const screen = new WebSocket(to, protocols);
    screen.binaryType = "arraybuffer";
    browser.data.screen = screen;
    screen.onopen = () => {
      for (const message of early.splice(0)) screen.send(message);
    };
    screen.onmessage = ({ data }) => void browser.send(data);
    screen.onclose = ({ code, reason }) => browser.close(code >= 3000 || code === 1000 ? code : 1001, reason);
    screen.onerror = () => browser.close(1001);
  },
  message(browser, message) {
    const { screen, early, live, left } = browser.data;
    if (typeof message === "string" && PLAYED.test(message)) live.touch();
    if (message === `kd,${ESCAPE}`) left.down = true;
    if (message === `ku,${ESCAPE}`) Object.assign(left, { down: false, at: Date.now() });
    const pass = (one: string | Buffer<ArrayBuffer>) => {
      if (screen?.readyState === WebSocket.OPEN) screen.send(one);
      else if (early.length < 100) early.push(one);
    };
    pass(message as string | Buffer<ArrayBuffer>);
    // A browser keeps the Escape that frees the mouse for itself. The game then hears it too, so it pauses like it does at home.
    if (message === FREED && !left.down && Date.now() - left.at > 1000) for (const key of ["kd", "ku"]) pass(`${key},${ESCAPE}`);
  },
  close(browser) {
    browser.data.screen?.close();
  },
};
