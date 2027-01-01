/** Only what a coding agent needs. Nothing about the studio, its render host or other services reaches it. */
const KEEP =
  /^(PATH|HOME|USER|LOGNAME|SHELL|LANG|LC_\w+|TERM|TMPDIR|TEMP|TMP|TZ|USERPROFILE|APPDATA|LOCALAPPDATA|PROGRAMFILES|PROGRAMDATA|SYSTEMROOT|SYSTEMDRIVE|COMSPEC|PATHEXT|HOMEDRIVE|HOMEPATH|XDG_\w+|HTTPS?_PROXY|NO_PROXY|NODE_EXTRA_CA_CERTS|SSL_CERT_FILE|CHROME_PATH|CHROME_FLAGS|CHROME_NO_SANDBOX|PLAYTEST_MIN_FPS)$/i;

export function cleanEnv(extra: Record<string, string | undefined> = {}, also: RegExp = /^$/): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [name, value] of Object.entries(process.env))
    if (value !== undefined && (KEEP.test(name) || also.test(name))) env[name] = value;
  for (const [name, value] of Object.entries(extra)) if (value !== undefined) env[name] = value;
  return env;
}

export interface Finished {
  code: number;
  out: string;
  err: string;
}

/** Runs a program and everything it starts, and ends all of it when the signal fires. */
export async function runProgram(
  command: string[],
  options: { cwd: string; env: Record<string, string>; signal?: AbortSignal; input?: string; onLine?: (line: string) => void },
): Promise<Finished> {
  options.signal?.throwIfAborted();
  const child = Bun.spawn(command, {
    cwd: options.cwd,
    env: options.env,
    stdin: options.input === undefined ? "ignore" : new TextEncoder().encode(options.input),
    stdout: "pipe",
    stderr: "pipe",
    detached: process.platform !== "win32",
  });
  const stop = () => {
    if (process.platform === "win32") Bun.spawnSync(["taskkill", "/PID", String(child.pid), "/T", "/F"]);
    else {
      try {
        process.kill(-child.pid, "SIGTERM");
      } catch {}
      setTimeout(() => {
        try {
          process.kill(-child.pid, "SIGKILL");
        } catch {}
      }, 3000).unref();
    }
  };
  options.signal?.addEventListener("abort", stop, { once: true });
  const errors = new Response(child.stderr).text();
  const decoder = new TextDecoder();
  let out = "";
  let rest = "";
  for await (const part of child.stdout) {
    const text = decoder.decode(part, { stream: true });
    if (options.onLine) {
      rest += text;
      const lines = rest.split("\n");
      rest = lines.pop()!;
      for (const line of lines) options.onLine(line);
    } else out += text;
  }
  if (rest) options.onLine?.(rest);
  const [err, code] = await Promise.all([errors, child.exited]);
  options.signal?.removeEventListener("abort", stop);
  return { code, out, err };
}
