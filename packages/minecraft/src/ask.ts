import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

/** What a coding agent can ask the studio to do with its mod. */
export type Wanted = "build" | "playtest";
export interface Answer {
  ok: boolean;
  text: string;
}

const folder = (root: string) => join(root, ".studio", "check");
const put = (path: string, text: string) => {
  writeFileSync(`${path}.tmp`, text);
  renameSync(`${path}.tmp`, path);
};

/**
 * The `mod-build` and `playtest` commands of a mod. They only leave a note for the running studio and wait for its answer: building
 * a mod needs the internet and folders outside the project, which an agent's own sandbox may refuse, and one build runs at a time.
 */
export async function askStudio(
  root: string,
  wanted: Wanted,
  { say = console.log as (text: string) => void, patience = 15000, every = 300 } = {},
): Promise<number> {
  const id = crypto.randomUUID();
  const at = (kind: string) => join(folder(root), `${id}.${kind}`);
  mkdirSync(folder(root), { recursive: true });
  put(at("ask"), wanted);
  const began = Date.now();
  let told = began;
  try {
    while (!existsSync(at("answer"))) {
      if (!existsSync(at("started")) && Date.now() - began > patience) {
        say("Game Studio isn't working on this mod right now. Open it in the studio and ask for the change there.");
        return 1;
      }
      // Some agents end a command that stays quiet.
      if (Date.now() - told > 30000) {
        told = Date.now();
        say(`Still working (${Math.round((told - began) / 1000)} seconds)`);
      }
      await Bun.sleep(every);
    }
    const answer = JSON.parse(readFileSync(at("answer"), "utf8")) as Answer;
    say(answer.text);
    return answer.ok ? 0 : 1;
  } finally {
    for (const kind of ["ask", "started", "answer"]) rmSync(at(kind), { force: true });
  }
}

/** Answers those notes while an agent works. Returns a function that stops it. */
export function answerAgent(root: string, work: (wanted: Wanted, signal: AbortSignal) => Promise<Answer>, every = 300): () => void {
  rmSync(folder(root), { recursive: true, force: true });
  const stop = new AbortController();
  const serve = async () => {
    while (!stop.signal.aborted) {
      const ask = existsSync(folder(root)) && readdirSync(folder(root)).find((name) => name.endsWith(".ask"));
      if (!ask) {
        await Bun.sleep(every);
        continue;
      }
      const path = join(folder(root), ask.slice(0, -4));
      try {
        const wanted = readFileSync(`${path}.ask`, "utf8") === "build" ? "build" : "playtest";
        rmSync(`${path}.ask`, { force: true });
        put(`${path}.started`, "");
        const answer = await work(wanted, stop.signal).catch((error: Error): Answer => ({ ok: false, text: error.message }));
        if (!stop.signal.aborted) put(`${path}.answer`, JSON.stringify(answer));
      } catch {
        // The command ended and took its note along.
      }
    }
  };
  void serve();
  return () => stop.abort();
}
