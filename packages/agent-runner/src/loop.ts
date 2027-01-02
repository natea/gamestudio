import {
  changedRecords,
  discardAttempt,
  guardRecords,
  importPlan,
  keepOutsideEdits,
  type PageText,
  type RedoRequest,
  restoreHead,
  StudioError,
  saveCheckpoint,
  takePageText,
  takeRedoRequests,
} from "@studio/core";
import type { AgentEvent, AgentRunner } from "./runner.ts";

export interface Checks {
  build(root: string, signal: AbortSignal): Promise<{ ok: boolean; error?: string }>;
  playtest(root: string, signal?: AbortSignal): Promise<{ ok: boolean; problems: string[] }>;
  /** What to tell the agent when a check fails, when it isn't a web game. */
  failed?: string;
}

const FAILED = "The game failed its check. Find the cause of each problem and fix it. Do not weaken the playtest hook to make it pass.";

export interface Limits {
  /** How many times the agent may try to fix a game that fails its checks. */
  repairs: number;
  minutes: number;
}

export const defaultLimits: Limits = { repairs: 3, minutes: 45 };

export interface RequestOptions {
  root: string;
  request: string;
  /** Short name for the checkpoint. */
  label: string;
  runner: AgentRunner;
  /** A folder outside the project the agent may read. */
  reads?: string;
  checks: Checks;
  limits?: Limits;
  session?: string;
  signal: AbortSignal;
  onEvent(event: AgentEvent | { kind: "stage"; text: string }): void;
}

export interface RequestResult {
  outcome: "ready" | "failed" | "stopped" | "timeout";
  summary: string;
  problems: string[];
  checkpoint?: string;
  session?: string;
  /** New versions of existing assets the agent asked for. Only set when the request is ready. */
  redo?: RedoRequest[];
  /** Text for the game's store page, when the agent wrote some. Only set when the request is ready. */
  page?: PageText;
}

/** Request, build, play, repair. Ends on a new passing checkpoint or back on the last one, never in between. */
export async function runRequest(options: RequestOptions): Promise<RequestResult> {
  const { root, runner, checks, reads, onEvent } = options;
  const limits = options.limits ?? defaultLimits;
  const status = await runner.detect();
  if (!status.ready) throw new StudioError(status.reason);
  await keepOutsideEdits(root);
  let guard = await guardRecords(root);
  const time = AbortSignal.timeout(limits.minutes * 60000);
  const signal = AbortSignal.any([options.signal, time]);
  let { session } = options;
  let prompt = options.request;
  let problems: string[] = [];
  let summary = "";
  const redo: RedoRequest[] = [];
  let page: PageText | undefined;
  try {
    for (let attempt = 0; attempt <= limits.repairs; attempt++) {
      onEvent({ kind: "stage", text: attempt ? `Fixing what the test found (${attempt} of ${limits.repairs})` : "Building" });
      let result = await runner.run({ root, prompt, reads, session, signal, onEvent });
      // An old conversation may be gone. The project itself holds everything that matters, so start a new one.
      if (!result.ok && session && !attempt && !signal.aborted) result = await runner.run({ root, prompt, reads, signal, onEvent });
      signal.throwIfAborted();
      session = result.session ?? session;
      if (!result.ok) {
        problems = [result.error ?? "The coding agent stopped."];
        break;
      }
      summary = result.summary || summary;
      // Checked here for every agent, whatever its own limits could express.
      const touched = await changedRecords(root, guard);
      if (touched.length) {
        problems = [protectedProblem(touched)];
        break;
      }
      onEvent({ kind: "stage", text: "Testing" });
      const asked = takeRedoRequests(root);
      redo.push(...asked.requests);
      const written = takePageText(root);
      page = written.text ?? page;
      problems = [...importPlan(root), ...asked.problems, ...written.problems];
      guard = await guardRecords(root, guard.head);
      if (!problems.length) {
        const built = await checks.build(root, signal);
        signal.throwIfAborted();
        problems = built.ok ? (await checks.playtest(root, signal)).problems : [`The build failed:\n${built.error}`];
      }
      signal.throwIfAborted();
      if (!problems.length) {
        const checkpoint = await saveCheckpoint(root, options.label);
        return { outcome: "ready", summary, problems, checkpoint, session, redo, page };
      }
      prompt = `${checks.failed ?? FAILED}\n\n${problems.map((problem) => `- ${problem}`).join("\n")}`;
    }
  } catch (error) {
    if (!signal.aborted) problems = [error instanceof Error ? error.message : String(error)];
  }
  await restoreHead(root, guard.head);
  await discardAttempt(root);
  if (options.signal.aborted) return { outcome: "stopped", summary: "", problems: [], session };
  if (time.aborted)
    return { outcome: "timeout", summary: "", problems: [`It was not finished within ${limits.minutes} minutes.`, ...problems], session };
  return { outcome: "failed", summary, problems, session };
}

function protectedProblem(files: string[]): string {
  const named = files.map((file) => (file === ".git" ? "the checkpoint history (.git)" : file));
  const list = named.length > 1 ? `${named.slice(0, -1).join(", ")} and ${named.at(-1)}` : named[0];
  return `The coding agent changed ${list}, which only Game Studio may change, so the change was undone.`;
}
