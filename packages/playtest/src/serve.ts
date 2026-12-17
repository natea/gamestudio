import { realpathSync, statSync } from "node:fs";
import { join, sep } from "node:path";

/**
 * What a game may do: load its own files and nothing else. No other address, no form, no popup.
 * Browsers have no working switch for WebRTC, so a hostile game could still send packets out, but it has no studio data to send.
 * The sandbox gives it an origin of its own, so it has no access to the studio's storage or cookies.
 */
const policy = (sandbox: boolean) =>
  [
    "default-src 'none'",
    "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' blob:",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "media-src 'self' data: blob:",
    "font-src 'self' data:",
    "connect-src 'self' data: blob:",
    "worker-src 'self' blob:",
    "form-action 'none'",
    "base-uri 'none'",
    "object-src 'none'",
    "frame-src 'none'",
    ...(sandbox ? ["sandbox allow-scripts allow-pointer-lock"] : []),
  ].join("; ");

export interface GameServer {
  port: number;
  url: string;
  stop(): void;
}

/** Serves one folder of a built game on its own port. `folder` is read on every request, so it can change. */
export function serveGame(folder: () => string | null, options: { port?: number; sandbox?: boolean } = {}): GameServer {
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: options.port ?? 0,
    fetch(request) {
      const { pathname, port } = new URL(request.url);
      const host = request.headers.get("host");
      // Refuse other names for this address, so a web page can't reach it through its own domain.
      if (host !== `127.0.0.1:${port}` && host !== `localhost:${port}`) return new Response("Wrong address.", { status: 403 });
      if (request.method !== "GET" && request.method !== "HEAD") return new Response("Not allowed.", { status: 405 });
      const root = folder();
      const headers: Record<string, string> = {
        "content-security-policy": policy(options.sandbox ?? false),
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
  });
  const port = server.port!;
  return { port, url: `http://127.0.0.1:${port}/`, stop: () => void server.stop(true) };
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
