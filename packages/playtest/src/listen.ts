import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { networkInterfaces } from "node:os";
import type { Certificate, Pem } from "./certificate.ts";

/** Lets a connection become a WebSocket, which `sockets` then answers. False when it isn't one. */
export type Upgrade<T> = (data: T) => boolean;

/** One more address of this computer to answer on, and the name people type for it. */
export interface Share {
  name: string;
  address: string;
  /** With this, the address is also answered over HTTPS, on another port. */
  certificate?: Certificate;
}

/** Tailscale's own range. It encrypts everything between its computers, so plain HTTP is safe there and nowhere else. */
const onTailscale = (address: string) => {
  const [a, b] = address.split(".").map(Number);
  return a === 100 && b! >= 64 && b! < 128;
};

/** Find the address behind a Tailscale name. Anything that is not this computer's own Tailscale address is refused. */
export async function shareOn(name: string): Promise<Share> {
  const clean = name.trim().toLowerCase();
  const address = isIP(clean)
    ? clean
    : await lookup(clean, { family: 4 }).then(
        (found) => found.address,
        () => "",
      );
  const own = Object.values(networkInterfaces()).some((all) => all?.some((one) => one.address === address));
  if (!own || !onTailscale(address))
    throw new Error(`${name} is not this computer's Tailscale address. Check that Tailscale is on and see its name with: tailscale status`);
  return { name: clean, address };
}

/**
 * Answer on this computer only, and on the shared address when there is one, both on the same port.
 * HTTPS gets a port of its own, as soon as there is a certificate: `securePort`, or a free one.
 * Any other name for the address means a web page is trying to get in through its own domain, so it is refused.
 */
export function listen<T = undefined>(
  fetch: (request: Request, upgrade: Upgrade<T>) => Response | undefined | Promise<Response | undefined>,
  {
    port = 0,
    securePort = 0,
    share,
    sockets,
    ...options
  }: {
    port?: number;
    securePort?: number;
    share?: Share;
    maxRequestBodySize?: number;
    idleTimeout?: number;
    sockets?: Bun.WebSocketHandler<T>;
  } = {},
) {
  const names = ["127.0.0.1", "localhost", ...(share ? [share.name, share.address] : [])];
  const serve = (hostname: string, port: number, tls?: Pem) =>
    Bun.serve<T>({
      ...options,
      // Without a handler of its own nothing ever becomes a WebSocket.
      websocket: sockets ?? { message() {} },
      tls,
      hostname,
      port,
      fetch(request, server) {
        const host = request.headers.get("host");
        if (!names.some((name) => host === `${name}:${server.port}`)) return new Response("Wrong address.", { status: 403 });
        return fetch(request, (data) => sockets !== undefined && server.upgrade(request, { data } as never));
      },
    });
  for (let left = 20; ; left--) {
    const first = serve("127.0.0.1", port);
    try {
      const second = share && serve(share.address, first.port!);
      let secure: ReturnType<typeof serve> | null = null;
      const unwatch = share?.certificate?.watch((pem) => {
        // A renewed certificate keeps the port, so open pages go on.
        const same = secure?.port ?? securePort;
        void secure?.stop(true);
        secure = null;
        try {
          secure = serve(share.address, same, pem);
        } catch (error) {
          console.error(`The secure address could not be opened on port ${same}.`, error);
        }
      });
      return {
        port: first.port!,
        get securePort() {
          return secure?.port ?? null;
        },
        stop() {
          unwatch?.();
          void secure?.stop(true);
          void first.stop(true);
          void second?.stop(true);
        },
      };
    } catch (error) {
      // The free port found for the first address can be in use on the second.
      void first.stop(true);
      if (port || !left) throw error;
    }
  }
}
