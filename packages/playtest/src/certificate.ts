import { mkdirSync } from "node:fs";
import { join } from "node:path";

export interface Pem {
  cert: string;
  key: string;
}

/** A certificate that can arrive later and be renewed. Whoever serves with it is told each time. */
export class Certificate {
  private watchers = new Set<(pem: Pem) => void>();
  constructor(private pem: Pem | null = null) {}

  set(next: Pem) {
    if (next.cert === this.pem?.cert && next.key === this.pem.key) return;
    this.pem = next;
    for (const watcher of this.watchers) watcher(next);
  }

  /** Calls back now when there is a certificate, and for every new one. Returns how to stop. */
  watch(watcher: (pem: Pem) => void): () => void {
    this.watchers.add(watcher);
    if (this.pem) watcher(this.pem);
    return () => this.watchers.delete(watcher);
  }
}

const HOUR = 3600000;

/**
 * Keeps a certificate for this computer's Tailscale name. Browsers only allow the microphone, and a game that holds the mouse, on a secure page.
 * Without one, for example when HTTPS is off for the Tailscale network, everything else works as before.
 */
export function tailscaleCertificate(name: string, folder: string): Certificate {
  const certificate = new Certificate();
  mkdirSync(folder, { recursive: true, mode: 0o700 });
  const [cert, key] = [join(folder, "cert.pem"), join(folder, "key.pem")];
  const program = Bun.which("tailscale") ?? "/Applications/Tailscale.app/Contents/MacOS/Tailscale";
  let told = false;
  const ask = async () => {
    let wait = HOUR;
    try {
      // Tailscale answers from its own store, and renews there when it is time.
      const run = Bun.spawn([program, "cert", "--cert-file", cert, "--key-file", key, name], {
        stdin: "ignore",
        stdout: "ignore",
        stderr: "pipe",
        timeout: 120000,
      });
      const problem = await new Response(run.stderr).text();
      if (await run.exited) throw new Error(problem.trim());
      certificate.set({ cert: await Bun.file(cert).text(), key: await Bun.file(key).text() });
      wait = 24 * HOUR;
    } catch (error) {
      if (!told)
        console.error(`There is no secure address, so speaking and playing mods only work on this computer. ${(error as Error).message}`);
      told = true;
    }
    setTimeout(ask, wait).unref();
  };
  void ask();
  return certificate;
}
