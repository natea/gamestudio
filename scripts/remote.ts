/** The other computer, for the scripts that set up and update the studio on it. */

export interface Ran {
  code: number;
  out: string;
  err: string;
}

/** Runs a shell script there. `input` is sent to it, for example a file to unpack. */
export type Remote = (script: string, input?: Blob) => Promise<Ran>;

export async function run(command: string[], input?: Blob): Promise<Ran> {
  const child = Bun.spawn(command, { stdin: input ?? "ignore", stdout: "pipe", stderr: "pipe" });
  const [out, err, code] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text(), child.exited]);
  return { code, out: out.trim(), err: err.trim() };
}

export const overSsh =
  (host: string): Remote =>
  (script, input) =>
    run(["ssh", "-o", "ConnectTimeout=15", host, script], input);

/** The same, for a step the rest can't go on without. */
export async function must(remote: Remote, script: string, input?: Blob) {
  const { code, out, err } = await remote(script, input);
  if (code) throw new Error(err || out || `A command on the other computer ended with code ${code}.`);
  return out;
}

export const PORT = 4777;

/**
 * A curl command for the studio there. The key is read there and given to curl on its input, so it is never on this
 * computer, in a list of processes or in anything printed.
 */
export const askStudio = (port: number, path: string, body: object) =>
  `printf 'x-studio-token: %s' "$(cat "$HOME/.gamestudio/link-key")" | curl -sS --max-time 240 -H @- -H 'content-type: application/json' --data '${JSON.stringify(body)}' http://127.0.0.1:${port}${path}`;

export interface Health {
  ok: boolean;
  version: string;
  commit: string | null;
  idle: boolean;
}

/** The studio's health there, or null when it does not answer. */
export async function health(remote: Remote, port: number): Promise<Health | null> {
  const { code, out } = await remote(`curl -s --max-time 5 http://127.0.0.1:${port}/health`);
  try {
    const answer = code ? null : (JSON.parse(out) as Health);
    return answer?.ok ? answer : null;
  } catch {
    return null;
  }
}
