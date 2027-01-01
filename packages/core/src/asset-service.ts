import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { readJson, writeJson } from "./files.ts";
import { inspect } from "./inspect.ts";
import { addVersion, getAsset, loadManifest } from "./manifest.ts";
import { evaluateModels, type Finding } from "./policy.ts";
import { openProject } from "./project.ts";
import { buildRequest, type StyleReference } from "./prompts.ts";
import { HostUnreachable, JobNotFound, type MakerId, type RenderProvider, type RenderRequest } from "./render.ts";
import { type AssetType, type ModelUse, StudioError } from "./types.ts";

/**
 * rejected: the file failed its checks. quarantined: its models are not cleared for this project.
 * Both keep the game's current asset.
 */
export type JobState = "queued" | "running" | "disconnected" | "ready" | "failed" | "rejected" | "quarantined" | "cancelled";
const ACTIVE: JobState[] = ["queued", "running", "disconnected"];
const NOT_CONNECTED: Record<MakerId, string> = {
  wangp: "No WanGP computer is connected.",
  higgsfield: "Higgsfield is not connected",
  "higgsfield-plan": "Higgsfield is not connected",
  elevenlabs: "ElevenLabs is not connected",
};

export interface JobRecord {
  id: string;
  asset: string;
  type: AssetType;
  /** Who makes it. Missing on jobs from before there was a choice, which were WanGP's. */
  maker?: MakerId;
  state: JobState;
  note?: string;
  created: string;
  ended?: string;
  /** False until the host has confirmed the job. Sending it again is safe, because the host knows its id. */
  confirmed: boolean;
  cancelling?: boolean;
  /** Finished on the host, and not yet in the game. */
  finished?: boolean;
  progress: string;
  percent: number | null;
  seconds: number;
  gpu: string;
  models: ModelUse[];
  error?: string;
  findings?: Finding[];
  /** Version made from this job. */
  version?: number;
  /** Kept file of a quarantined or rejected result, inside .studio/. */
  kept?: string;
  seen: number;
}

/** Runs asset jobs for one project. Every change is on disk before it is acted on, so a restart loses nothing. */
export class AssetService {
  private request = new Map<string, RenderRequest>();
  private busy: Promise<unknown> = Promise.resolve();

  constructor(
    readonly root: string,
    /** The maker the user chose for this type, or the named one for a job it already has. Null while it is not set up. */
    private provider: (type: AssetType, maker?: MakerId) => RenderProvider | null,
  ) {}

  private get path() {
    return join(this.root, ".studio", "jobs.json");
  }

  list(): JobRecord[] {
    return existsSync(this.path) ? (readJson(this.path) as JobRecord[]) : [];
  }

  private put(job: JobRecord) {
    const jobs = this.list();
    const at = jobs.findIndex((one) => one.id === job.id);
    if (at < 0) jobs.push(job);
    else jobs[at] = job;
    writeJson(this.path, jobs);
  }

  get active() {
    return this.list().filter((job) => ACTIVE.includes(job.state));
  }

  /** Start generating assets the user approved. */
  approve(ids: string[], note?: string, references: StyleReference[] = []): JobRecord[] {
    const manifest = loadManifest(this.root);
    const running = new Set(this.active.map((job) => job.asset));
    const jobs = ids.map((id) => {
      const asset = getAsset(manifest, id);
      if (running.has(id)) throw new StudioError(`${id} is already being made.`);
      const provider = this.provider(asset.type);
      if (!provider) throw new StudioError(`Nothing is connected that can make ${id}. Connect a maker in Settings first.`);
      const job: JobRecord = {
        id: crypto.randomUUID(),
        asset: id,
        type: asset.type,
        maker: provider.maker,
        state: "queued",
        note: note?.trim() || undefined,
        created: new Date().toISOString(),
        confirmed: false,
        progress: "Waiting",
        percent: null,
        seconds: 0,
        gpu: "",
        models: [],
        seen: 0,
      };
      const built = buildRequest(job.id, asset, openProject(this.root), job.note, this.style(), references, provider);
      this.request.set(job.id, built);
      // The exact request is kept, so sending it again after a restart can't differ.
      writeJson(this.requestPath(job.id), built);
      return job;
    });
    for (const job of jobs) this.put(job);
    return jobs;
  }

  private requestPath = (id: string) => join(this.root, ".studio", "requests", `${id}.json`);

  private style(): StyleReference | undefined {
    const { style } = openProject(this.root);
    const version =
      style &&
      loadManifest(this.root)
        .assets.find((one) => one.id === style.asset)
        ?.versions.find((one) => one.n === style.version);
    if (!version || !["png", "jpg"].includes(version.facts.format)) return undefined;
    return { name: basename(version.file), data: readFileSync(join(this.root, version.file)) };
  }

  async cancel(id: string) {
    await this.alone(async () => {
      const job = this.list().find((one) => one.id === id);
      if (!job || !ACTIVE.includes(job.state)) return;
      job.cancelling = true;
      this.put(job);
      await this.step(job, false);
    });
  }

  /**
   * Bring every active job up to date. Pass bring = false while the game's code is being changed:
   * finished files then wait on the host. Returns the assets that got a new version.
   */
  tick(bring = true): Promise<string[]> {
    return this.alone(async () => {
      const changed: string[] = [];
      for (const job of this.active) if (await this.step(job, bring)) changed.push(job.asset);
      return changed;
    });
  }

  /** One thing at a time, so two callers never import the same file twice. */
  private alone<T>(work: () => Promise<T>): Promise<T> {
    const next = this.busy.then(work, work);
    this.busy = next.catch(() => {});
    return next;
  }

  private end(job: JobRecord, state: JobState, error?: string) {
    Object.assign(job, { state, error, ended: new Date().toISOString(), cancelling: undefined, finished: undefined });
    this.put(job);
    rmSync(this.requestPath(job.id), { force: true });
    this.request.delete(job.id);
    return false;
  }

  private async step(job: JobRecord, bring: boolean): Promise<boolean> {
    const maker = job.maker ?? "wangp";
    const provider = this.provider(job.type, maker);
    if (!provider) return this.disconnect(job, NOT_CONNECTED[maker]);
    try {
      if (job.cancelling) {
        const cancelled = await provider.cancel(job.id);
        job.seconds = cancelled.seconds;
        job.gpu = cancelled.gpu;
        if (cancelled.state === "ready" || cancelled.state === "failed" || cancelled.state === "cancelled")
          return this.end(job, "cancelled");
        job.progress = "Stopping";
        this.put(job);
        return false;
      }
      const remote = job.confirmed
        ? await provider.events(job.id, job.seen)
        : await provider.submit(this.request.get(job.id) ?? (readJson(this.requestPath(job.id)) as RenderRequest));
      Object.assign(job, {
        confirmed: true,
        seconds: remote.seconds,
        gpu: remote.gpu,
        seen: remote.events.at(-1)?.n ?? job.seen,
        progress: remote.progress?.text ?? (remote.state === "queued" ? "Waiting for the computer" : "Working"),
        percent: remote.progress?.percent ?? null,
      });
      if (remote.state === "queued" || remote.state === "running") {
        job.state = remote.state;
        this.put(job);
        return false;
      }
      if (remote.state === "cancelled") return this.end(job, "cancelled");
      if (remote.state === "failed" || !remote.result) return this.end(job, "failed", remote.error ?? "The host reported no result.");
      job.models = remote.result.models;
      if (!bring) {
        job.state = "running";
        job.finished = true;
        job.progress = "It is added when the current change to the game is done";
        this.put(job);
        return false;
      }
      return this.bring(job, await provider.download(job.id, remote.result.file), remote.files[remote.result.file]);
    } catch (error) {
      if (error instanceof HostUnreachable) return this.disconnect(job, error.message);
      if (error instanceof JobNotFound)
        return job.cancelling
          ? this.end(job, "cancelled")
          : this.end(job, "failed", "The host no longer has this job. Its data may have been deleted.");
      return this.end(job, "failed", error instanceof Error ? error.message : String(error));
    }
  }

  private disconnect(job: JobRecord, reason: string) {
    job.state = "disconnected";
    job.progress = reason;
    this.put(job);
    return false;
  }

  /** Check a finished file, then add it to the game or set it aside with the reason. */
  private bring(job: JobRecord, data: Uint8Array, file?: { prompt?: string | null; steps?: string[] }): boolean {
    const project = openProject(this.root);
    const findings = evaluateModels(job.models, project);
    if (findings.length) {
      job.findings = findings;
      job.kept = this.keep(job.id, data);
      return this.end(job, "quarantined", findings.map((one) => one.reason).join(" "));
    }
    try {
      const version = addVersion(this.root, job.asset, data, {
        source: "generated",
        date: new Date().toISOString(),
        prompt: file?.prompt ?? undefined,
        models: job.models,
        steps: file?.steps ?? [],
        jobId: job.id,
      });
      job.version = version.n;
    } catch (error) {
      if (!(error instanceof StudioError)) throw error;
      job.kept = this.keep(job.id, data);
      return this.end(job, "rejected", error.message);
    }
    this.end(job, "ready");
    return true;
  }

  private keep(id: string, data: Uint8Array) {
    let format = "bin";
    try {
      format = inspect(data).format;
    } catch {
      // Damaged file: keep it as it is.
    }
    mkdirSync(join(this.root, ".studio", "kept"), { recursive: true });
    const name = `.studio/kept/${id}.${format}`;
    writeFileSync(join(this.root, name), data);
    return name;
  }

  /** Held back files whose models are now cleared for this project. */
  get clearable() {
    const project = openProject(this.root);
    return this.list().filter((job) => job.state === "quarantined" && job.kept && !evaluateModels(job.models, project).length);
  }

  /** After the user confirms a license condition, quarantined files that are now fine can enter the game. */
  recheck(): string[] {
    const released: string[] = [];
    for (const job of this.clearable) {
      const kept = join(this.root, job.kept!);
      if (!existsSync(kept)) continue;
      const data = readFileSync(kept);
      Object.assign(job, { findings: undefined, kept: undefined });
      if (this.bring(job, data)) released.push(job.asset);
      rmSync(kept, { force: true });
    }
    return released;
  }
}

export interface CostRow {
  type: AssetType;
  jobs: number;
  seconds: number;
  /** Seconds spent on jobs whose result did not enter the game. */
  wastedSeconds: number;
}

export function costSummary(jobs: JobRecord[]) {
  const rows = new Map<AssetType, CostRow>();
  for (const job of jobs) {
    const row = rows.get(job.type) ?? { type: job.type, jobs: 0, seconds: 0, wastedSeconds: 0 };
    row.jobs++;
    row.seconds += job.seconds;
    if (["failed", "rejected", "quarantined", "cancelled"].includes(job.state)) row.wastedSeconds += job.seconds;
    rows.set(job.type, row);
  }
  const all = [...rows.values()];
  const seconds = all.reduce((sum, row) => sum + row.seconds, 0);
  const wasted = all.reduce((sum, row) => sum + row.wastedSeconds, 0);
  return { rows: all, seconds, wastedShare: seconds ? wasted / seconds : 0 };
}
