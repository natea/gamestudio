import { realpathSync, statSync } from "node:fs";
import { join, sep } from "node:path";
import { listen, type Share } from "./listen.ts";

/**
 * What a game may do: load its own files and nothing else. No other address, no form, no popup.
 * Browsers have no working switch for WebRTC, so a hostile game could still send packets out, but it has no studio data to send.
 * The sandbox gives it an origin of its own, so it has no access to the studio's storage or cookies.
 * Safari, and every browser on an iPhone, then no longer counts the game's files as 'self', so `own` names their address too.
 */
const policy = (own: string, sandbox: boolean) =>
  [
    "default-src 'none'",
    `script-src 'self' ${own} 'unsafe-inline' 'wasm-unsafe-eval' blob:`,
    `style-src 'self' ${own} 'unsafe-inline'`,
    `img-src 'self' ${own} data: blob:`,
    `media-src 'self' ${own} data: blob:`,
    `font-src 'self' ${own} data:`,
    `connect-src 'self' ${own} data: blob:`,
    `worker-src 'self' ${own} blob:`,
    "form-action 'none'",
    "base-uri 'none'",
    "object-src 'none'",
    "frame-src 'none'",
    ...(sandbox ? ["sandbox allow-scripts allow-pointer-lock"] : []),
  ].join("; ");

export interface GameServer {
  port: number;
  url: string;
  /** The port for a page that was itself opened over HTTPS, which can show nothing else. */
  readonly securePort: number | null;
  stop(): void;
}

/** Serves one folder of a built game on its own port. `folder` is read on every request, so it can change. */
export function serveGame(folder: () => string | null, options: { port?: number; sandbox?: boolean; share?: Share } = {}): GameServer {
  const server = listen(
    (request) => {
      const { pathname, origin } = new URL(request.url);
      if (request.method !== "GET" && request.method !== "HEAD") return new Response("Not allowed.", { status: 405 });
      const root = folder();
      const headers: Record<string, string> = {
        "content-security-policy": policy(origin, options.sandbox ?? false),
        "cache-control": "no-store",
        "x-content-type-options": "nosniff",
        "referrer-policy": "no-referrer",
        "permissions-policy": "camera=(), microphone=(), geolocation=(), display-capture=(), usb=(), serial=(), bluetooth=(), midi=()",
        // A sandboxed game has no origin, so its own files need this to load as modules and by fetch.
        "access-control-allow-origin": "null",
      };
      const file = root && find(root, pathname);
      if (!file) return new Response("Not found.", { status: 404, headers });
      return new Response(Bun.file(file), { headers });
    },
    { port: options.port, share: options.share },
  );
  return {
    port: server.port,
    url: `http://127.0.0.1:${server.port}/`,
    get securePort() {
      return server.securePort;
    },
    stop: server.stop,
  };
}

function find(root: string, pathname: string): string | null {
  try {
    const base = realpathSync(root);
    const path = realpathSync(join(base, decodeURIComponent(pathname === "/" ? "/index.html" : pathname)));
    // Links that lead out of the game's folder are not followed.
    return path.startsWith(base + sep) && statSync(path).isFile() ? path : null;
  } catch {
    return null;
  }
}
