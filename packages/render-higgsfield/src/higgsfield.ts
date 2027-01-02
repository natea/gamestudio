import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  type HostHealth,
  HostUnreachable,
  JobNotFound,
  type ModelUse,
  type RenderJob,
  type RenderProvider,
  type RenderRequest,
  StudioError,
} from "@studio/core";
import { finish } from "./picture.ts";

/** What a plan credit cost on the Plus plan, paid monthly, when this was written. Shown as a guide only. */
export const USD_PER_CREDIT = 0.049;

/** Settings sent with each model. Models not listed get the prompt and pictures only. */
const SETTINGS: Record<string, (request: RenderRequest) => string[]> = {
  gpt_image_2_6: (request) => [...aspect(request), ...transparent(request)],
  nano_banana_3: (request) => [...aspect(request), ...transparent(request)],
  hyper3d_rodin_v2_5_fast_text_to_3d: () => ["--quality_mesh_option", "20K Triangle", "--material", "PBR"],
  meshy_v7_1_text_to_3d: () => ["--target_polycount", "20000", "--enable_pbr", "true"],
};

const RATIOS = ["1:1", "16:9", "9:16", "4:3", "3:4", "3:2", "2:3"];
function aspect(request: RenderRequest): string[] {
  const { type, width, height } = request.asset ?? {};
  if (type === "sprite" || type === "texture" || !width || !height) return ["--aspect_ratio", type === "image" ? "16:9" : "1:1"];
  const wanted = width / height;
  const ratio = (text: string) => Number(text.split(":")[0]) / Number(text.split(":")[1]);
  const closest = RATIOS.reduce((best, one) =>
    Math.abs(Math.log(ratio(one) / wanted)) < Math.abs(Math.log(ratio(best) / wanted)) ? one : best,
  );
  return ["--aspect_ratio", closest];
}
const transparent = (request: RenderRequest) => (request.finish?.cutout ? ["--background", "transparent"] : []);

/** Runs the Higgsfield CLI. Tests pass a fake. */
export type Runner = (args: string[], timeout: number) => Promise<{ code: number; out: string; err: string }>;

export interface HiggsfieldSettings {
  /** Where this studio keeps what it sent, so a retry never pays twice. */
  folder: string;
  /** The model for each kind of file, as Higgsfield names it. */
  models: { image: string; "3d": string };
  /** The CLI to run. By default the one on PATH. */
  cli?: string;
  run?: Runner;
  /** A job not found at Higgsfield this long after it was sent was never made. */
  lostAfterMs?: number;
}

interface Kept {
  id: string;
  model: string;
  prompt: string;
  started: string;
  job?: string;
  url?: string;
  state: RenderJob["state"];
  error: string | null;
  events: RenderJob["events"];
  models: ModelUse[];
  /** What is left to do on this computer when the picture arrives. */
  finish?: { cutout?: boolean; longest?: number };
  ended?: string;
}

interface CliJob {
  id: string;
  job_type?: string;
  display_name?: string;
  status?: string;
  created_at?: string;
  result_url?: string | null;
  params?: { prompt?: string; model?: string };
}

const DONE: RenderJob["state"][] = ["ready", "failed", "cancelled"];

/** Makes pictures and 3D models with the user's own Higgsfield account, through the Higgsfield CLI and its sign-in. */
export class HiggsfieldProvider implements RenderProvider {
  readonly maker = "higgsfield-plan";
  readonly paid = true;
  private run: Runner;

  constructor(private settings: HiggsfieldSettings) {
    mkdirSync(settings.folder, { recursive: true, mode: 0o700 });
    this.run = settings.run ?? spawnCli(settings.cli ?? "higgsfield");
  }

  async health(): Promise<HostHealth> {
    const not = (reason: string): HostHealth => ({ ready: false, reason, version: "", gpu: "" });
    let version = "";
    let account: { credits?: number };
    try {
      // `version` prints text, not JSON: "higgsfield 1.2.5 (...)".
      version = (await this.run(["version"], 15000).catch(() => ({ out: "" }))).out.match(/\d+\.\d+\.\d+/)?.[0] ?? "";
      account = await this.cli<{ credits?: number }>(["account", "status"]);
    } catch (error) {
      if (error instanceof StudioError || error instanceof HostUnreachable) return not(error.message);
      throw error;
    }
    const credits = Number(account.credits ?? 0);
    // Free, and exact in the spike. Without it the studio still works, and shows no price.
    const cost = await this.cli<{ credits?: number }>([
      "generate",
      "cost",
      this.settings.models.image,
      "--prompt",
      "A red apple",
      "--aspect_ratio",
      "1:1",
    ]).catch(() => ({ credits: 0 }));
    const each = Number(cost.credits ?? 0);
    return {
      ready: credits > 0,
      reason: credits > 0 ? "" : "Your Higgsfield account has no credits left. Add some at higgsfield.ai, then try again.",
      version,
      gpu: "Higgsfield",
      balance: { credits, usd: Math.round(credits * USD_PER_CREDIT * 100) / 100 },
      ...(each > 0 ? { price: { usd: Math.round(each * USD_PER_CREDIT * 1000) / 1000 } } : {}),
    };
  }

  async submit(request: RenderRequest): Promise<RenderJob> {
    const kept = this.read(request.id);
    if (kept) {
      // Sent before: find what Higgsfield made of it instead of paying again.
      if (DONE.includes(kept.state)) return this.view(kept, 0);
      if (kept.job || (await this.recover(kept))) return this.events(request.id, 0);
      if (Date.now() - Date.parse(kept.started) < (this.settings.lostAfterMs ?? 120000)) return this.view(kept, 0);
      // Long enough ago, and not at Higgsfield: it was never made. Send it again below.
    }
    if (request.expect === "audio") throw new StudioError("Higgsfield makes pictures and 3D models here. Sounds are made with WanGP.");
    const model = this.settings.models[request.expect];
    const prompt = request.expect === "3d" ? subject(request) : request.prompt;
    const args = ["generate", "create", model, "--prompt", prompt, ...(SETTINGS[model]?.(request) ?? [])];
    if (request.expect === "image") for (const file of this.media(request)) args.push("--image-references", file);
    const record: Kept = {
      id: request.id,
      model,
      prompt,
      started: new Date().toISOString(),
      state: "queued",
      error: null,
      events: [{ n: 1, at: new Date().toISOString(), text: `Sent to Higgsfield (${model})` }],
      models: [],
      ...(request.expect === "image" ? { finish: { cutout: request.finish?.cutout, longest: request.finish?.resize?.longest } } : {}),
    };
    // Written before sending: if the answer is lost, the job is found again by its prompt, not sent twice.
    this.write(record);
    let made: unknown;
    try {
      made = await this.cli<unknown>(args, 300000);
    } catch (error) {
      if (error instanceof StudioError) this.forget(request.id);
      throw error;
    }
    const job = firstJob(made);
    if (job) {
      record.job = job.id;
      this.update(record, job);
    } else if (!(await this.recover(record))) {
      // Not in the list yet. The next look finds it by its prompt, or fails it once it is clearly lost.
      this.write(record);
    }
    return this.view(record, 0);
  }

  async events(id: string, after: number): Promise<RenderJob> {
    const kept = this.read(id);
    if (!kept) throw new JobNotFound("No such job.");
    if (!DONE.includes(kept.state)) {
      if (!kept.job && !(await this.recover(kept))) {
        if (Date.now() - Date.parse(kept.started) > (this.settings.lostAfterMs ?? 120000))
          this.end(kept, "failed", "The job never reached Higgsfield, so nothing was charged. Make it again.");
      } else if (kept.job) this.update(kept, await this.cli<CliJob>(["generate", "get", kept.job]));
    }
    return this.view(kept, after);
  }

  async cancel(id: string): Promise<RenderJob> {
    const kept = this.read(id);
    if (!kept) throw new JobNotFound("No such job.");
    // The CLI can't stop a job. The studio stops waiting, and Higgsfield may still finish and charge for it.
    if (!DONE.includes(kept.state))
      this.end(kept, "cancelled", null, "Stopped waiting. Higgsfield may still finish this job and charge for it.");
    return this.view(kept, 0);
  }

  async download(id: string, file: number): Promise<Uint8Array> {
    const kept = this.read(id);
    if (!kept || file !== 0) throw new JobNotFound("No such file.");
    if (!kept.url) throw new JobNotFound("No such file.");
    let response: Response;
    try {
      response = await fetch(kept.url, { signal: AbortSignal.timeout(300000), redirect: "follow" });
    } catch {
      throw new HostUnreachable("The download from Higgsfield failed. Check the internet connection.");
    }
    // Higgsfield deletes files after a while. The job then has to be made again.
    if (response.status === 403 || response.status === 404) throw new JobNotFound("This file has expired at Higgsfield. Make it again.");
    if (!response.ok) throw new HostUnreachable(`Higgsfield's file server answered with an error (${response.status}).`);
    const data = new Uint8Array(await response.arrayBuffer());
    // These models clear a sprite's background themselves. The cutout only runs when one came back solid.
    return kept.finish ? finish(data, kept.finish) : data;
  }

  /** Looks for a job sent without an answer, by its model and exact prompt. */
  private async recover(kept: Kept): Promise<boolean> {
    if (kept.job) return true;
    const recent = await this.cli<CliJob[] | { items?: CliJob[]; jobs?: CliJob[] }>(["generate", "list", "--size", "50"]);
    const list = Array.isArray(recent) ? recent : (recent.items ?? recent.jobs ?? []);
    const found = list.find(
      (job) =>
        job.job_type === kept.model &&
        job.params?.prompt === kept.prompt &&
        Date.parse(job.created_at ?? "") >= Date.parse(kept.started) - 60000,
    );
    if (!found) return false;
    kept.job = found.id;
    this.update(kept, found);
    return true;
  }

  private update(kept: Kept, job: CliJob) {
    const status = String(job.status ?? "").toLowerCase();
    const say = (text: string) => {
      if (kept.events.at(-1)?.text !== text) kept.events.push({ n: (kept.events.at(-1)?.n ?? 0) + 1, at: new Date().toISOString(), text });
    };
    if (["completed", "complete", "succeeded", "success", "done"].includes(status)) {
      if (!job.result_url) return this.end(kept, "failed", "Higgsfield finished without a file.");
      kept.url = job.result_url;
      kept.models = [
        { role: "generation", model: job.job_type ?? kept.model, ...(job.params?.model ? { weights: job.params.model } : {}) },
      ];
      return this.end(kept, "ready", null, "Done");
    }
    if (status === "nsfw")
      return this.end(
        kept,
        "failed",
        "Higgsfield refused this as unsafe content, and nothing was charged. Change the description and make it again.",
      );
    if (["failed", "error"].includes(status))
      return this.end(kept, "failed", "Higgsfield could not make this, and nothing was charged. Make it again.");
    if (["canceled", "cancelled"].includes(status)) return this.end(kept, "cancelled", null, "Cancelled at Higgsfield");
    kept.state = ["in_progress", "processing", "running", "generating"].includes(status) ? "running" : "queued";
    say(kept.state === "running" ? "Higgsfield is making it" : "Waiting in Higgsfield's queue");
    this.write(kept);
  }

  private end(kept: Kept, state: RenderJob["state"], error: string | null, text = error ?? "") {
    kept.state = state;
    kept.error = error;
    kept.ended = new Date().toISOString();
    kept.events.push({ n: (kept.events.at(-1)?.n ?? 0) + 1, at: kept.ended, text });
    this.write(kept);
  }

  private view(kept: Kept, after: number): RenderJob {
    const end = kept.ended ? Date.parse(kept.ended) : Date.now();
    return {
      id: kept.id,
      state: kept.state,
      progress: kept.state === "running" ? { text: "Higgsfield is making it", percent: null } : null,
      seconds: Math.round((end - Date.parse(kept.started)) / 1000),
      gpu: "Higgsfield",
      error: kept.error,
      events: kept.events.filter((event) => event.n > after),
      files: kept.url ? [{ index: 0, models: kept.models, prompt: kept.prompt }] : [],
      result: kept.url ? { file: 0, models: kept.models } : null,
    };
  }

  private media(request: RenderRequest): string[] {
    const folder = join(this.settings.folder, safe(request.id));
    mkdirSync(folder, { recursive: true, mode: 0o700 });
    // The style reference comes first, as the studio orders them.
    return (request.media ?? []).map((one, at) => {
      const file = join(folder, `${at}-${safe(one.name)}`);
      writeFileSync(file, Buffer.from(one.data, "base64"), { mode: 0o600 });
      return file;
    });
  }

  private path = (id: string) => join(this.settings.folder, `${safe(id)}.json`);
  private read(id: string): Kept | null {
    return existsSync(this.path(id)) ? (JSON.parse(readFileSync(this.path(id), "utf8")) as Kept) : null;
  }
  private write(kept: Kept) {
    const temp = `${this.path(kept.id)}.tmp`;
    writeFileSync(temp, JSON.stringify(kept, null, 2), { mode: 0o600 });
    renameSync(temp, this.path(kept.id));
  }
  private forget(id: string) {
    rmSync(this.path(id), { force: true });
    rmSync(join(this.settings.folder, safe(id)), { recursive: true, force: true });
  }

  private async cli<T>(args: string[], timeout = 60000): Promise<T> {
    let result: Awaited<ReturnType<Runner>>;
    try {
      result = await this.run([...args, "--json"], timeout);
    } catch (error) {
      if (error instanceof StudioError) throw error;
      throw new HostUnreachable("The Higgsfield CLI did not answer. Check the internet connection.");
    }
    if (result.code !== 0) throw failure(`${result.err}\n${result.out}`);
    try {
      return JSON.parse(result.out) as T;
    } catch {
      throw new HostUnreachable("The Higgsfield CLI gave an answer the studio could not read.");
    }
  }
}

/** The job in what `generate create --json` printed, in whichever shape it came. */
function firstJob(made: unknown): CliJob | null {
  const seen = (one: unknown): CliJob | null => {
    if (!one || typeof one !== "object") return null;
    if (Array.isArray(one)) return one.map(seen).find(Boolean) ?? null;
    const job = one as Record<string, unknown>;
    if (typeof job.id === "string" && (job.job_type || job.status)) return job as unknown as CliJob;
    if (typeof job.job_id === "string") return { ...(job as object), id: job.job_id } as CliJob;
    return Object.values(job).map(seen).find(Boolean) ?? null;
  };
  return seen(made);
}

/** For 3D: the object alone. The studio's picture prompt asks for a reference picture and TRELLIS.2 settings. */
function subject(request: RenderRequest) {
  const description = request.asset?.description ?? request.prompt.split("\n")[0]!.replace(/^For the game "[^"]*", make: /, "");
  return `${description.trim().replace(/\.?$/, ".")} One object alone, game asset.`;
}

/** Turns what the CLI printed into a message for the user. Only things worth retrying are HostUnreachable. */
export function failure(text: string): Error {
  const said = text.toLowerCase();
  if (/not (logged|signed) in|unauthori[sz]ed|\b401\b|login required|auth login/.test(said))
    return new StudioError("The Higgsfield CLI isn't signed in. Run `higgsfield auth login` in a terminal, then try again.");
  if (/not enough credits|insufficient|no credits|balance/.test(said))
    return new StudioError("Your Higgsfield account doesn't have enough credits for this. Add some at higgsfield.ai, then try again.");
  if (/\b429\b|too many requests|rate limit|queue (is )?full/.test(said))
    return new HostUnreachable("Higgsfield is busy right now. The studio will try again.");
  if (/nsfw|moderat|safety|content policy/.test(said))
    return new StudioError("Higgsfield refused this as unsafe content. Change the description and try again.");
  if (/unknown (job type|model)|not found.*model|invalid (param|value)/.test(said))
    return new StudioError(`Higgsfield refused the request: ${firstLine(text)}`);
  if (/\b5\d\d\b|timeout|timed out|connection|network|eof|no such host|dial tcp/.test(said))
    return new HostUnreachable("Higgsfield does not answer. Check the internet connection.");
  return new StudioError(`Higgsfield refused the request: ${firstLine(text)}`);
}

const firstLine = (text: string) => text.trim().split("\n")[0]!.slice(0, 300) || "no reason given";
const safe = (name: string) => name.replace(/[^\w.-]/g, "_").slice(0, 120);

function spawnCli(cli: string): Runner {
  return async (args, timeout) => {
    let child: ReturnType<typeof Bun.spawn>;
    try {
      child = Bun.spawn([cli, ...args, "--no-color"], { stdout: "pipe", stderr: "pipe", stdin: "ignore" });
    } catch {
      throw new StudioError(
        "The Higgsfield CLI isn't installed. Install it from https://higgsfield.ai/cli and sign in with `higgsfield auth login`.",
      );
    }
    const timer = setTimeout(() => child.kill(), timeout);
    const [out, err, code] = await Promise.all([
      new Response(child.stdout as ReadableStream).text(),
      new Response(child.stderr as ReadableStream).text(),
      child.exited,
    ]);
    clearTimeout(timer);
    return { code, out, err };
  };
}
