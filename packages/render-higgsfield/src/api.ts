import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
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

const API = "https://api.higgsfield.ai";
/**
 * The only model the API offers that is on the studio's reviewed list. The better picture models and the 3D models
 * are only reached with the CLI and its browser sign-in. See openspec/changes/explore-higgsfield-assets/design.md.
 */
export const API_MODEL = "z-image/turbo";
/** The model takes no more than this. */
const PROMPT = 800;
const RATIOS = ["1:1", "2:3", "3:2", "3:4", "4:3", "7:9", "9:7", "9:16", "16:9", "21:9"];
/** Files are deleted at Higgsfield this many seconds after they are made. A day leaves time to fetch them after a restart. */
const KEEP = "86400";
const DONE: RenderJob["state"][] = ["ready", "failed", "cancelled"];

const ASK: Partial<Record<string, string>> = {
  sprite: "One subject alone, whole and centered, on a plain pure white background. No shadow, ground, text or border.",
  texture: "A square seamless texture that tiles in both directions, seen straight from above, evenly lit. No objects, text or shadows.",
  image: "One picture that fills the frame. No text, border or watermark.",
};

export interface HiggsfieldApiSettings {
  /** Where this studio keeps which request belongs to which job. The key is never written here. */
  folder: string;
  /** `id:secret`, as the Higgsfield console shows it. */
  key: string;
  /** Tests can supply an address. */
  api?: string;
}

interface Kept {
  id: string;
  request: string;
  prompt: string;
  started: string;
  state: RenderJob["state"];
  error: string | null;
  events: RenderJob["events"];
  finish: { cutout?: boolean; longest?: number };
  url?: string;
  ended?: string;
}

interface Answer {
  status?: string;
  request_id?: string;
  images?: { url?: string }[];
  usd?: string;
  detail?: unknown;
  code?: string;
}

/** Makes pictures with the user's own Higgsfield API key, which is billed from the balance at console.higgsfield.ai. */
export class HiggsfieldApiProvider implements RenderProvider {
  readonly maker = "higgsfield";
  readonly paid = true;
  /** Private at run time as well, so printing this object can't show it. */
  #key: string;
  private api: string;
  /** Higgsfield asked to be left alone until then. */
  private quietUntil = 0;

  constructor(private settings: HiggsfieldApiSettings) {
    this.#key = settings.key;
    this.settings = { ...settings, key: "" };
    this.api = settings.api ?? API;
    mkdirSync(settings.folder, { recursive: true, mode: 0o700 });
  }

  /** Asks for a price, which is free and needs a working key. The API has no way to ask for the balance. */
  async health(): Promise<HostHealth> {
    const not = (reason: string, refused?: true): HostHealth => ({ ready: false, reason, version: "", gpu: "", refused });
    try {
      const ask = () => this.call("POST", `/estimate/${API_MODEL}`, input("A red apple", "image", "16:9"));
      let { status, body } = await ask();
      // 401 is a key Higgsfield does not know. 403 is a key it knows but won't serve, and its reason says why.
      if (status === 401) {
        // The console shows the two parts apart, so they are easily pasted the other way round.
        const [first = "", ...rest] = this.#key.split(":");
        const typed = this.#key;
        this.#key = `${rest.join(":")}:${first}`;
        ({ status, body } = await ask());
        if (status === 401) {
          this.#key = typed;
          return not(
            `Higgsfield does not know this key (401: invalid credentials). Paste only the secret from console.higgsfield.ai, whole: it already begins with the key's ID. What you pasted has ${first.length} characters before the colon and ${rest.join(":").length} after.`,
            true,
          );
        }
      }
      if (status === 403) return not(`Higgsfield knows this key but refused it (403): ${said(body)}`, true);
      if (status !== 200) return not(`Higgsfield answered with an error (${status}): ${said(body)}`);
      const usd = Number(body.usd);
      return { ready: true, reason: "", version: "", gpu: "Higgsfield", ...(usd > 0 ? { price: { usd } } : {}) };
    } catch (error) {
      if (error instanceof HostUnreachable) return not(error.message);
      throw error;
    }
  }

  async submit(request: RenderRequest): Promise<RenderJob> {
    if (this.read(request.id)) return this.events(request.id, 0);
    const type = request.asset?.type ?? "image";
    if (request.expect !== "image") throw new StudioError("With an API key, Higgsfield makes pictures only. Use WanGP for sounds and 3D.");
    if (request.media?.some((one) => one.title.startsWith("reference")))
      throw new StudioError(
        "With an API key, Higgsfield can't look at pictures. Remove the reference picture and describe the change in words.",
      );
    const body = input(words(request), type, ratio(request));
    // The job's id makes it safe to send again after a lost answer: Higgsfield returns the first request and charges once.
    const answer = await this.call("POST", `/${API_MODEL}`, body, { "Idempotency-Key": request.id, "Hf-Expires-After": KEEP });
    if (answer.status !== 200 && answer.status !== 201 && answer.status !== 202) throw this.refusal(answer.status, answer.body);
    if (!answer.body.request_id) throw new HostUnreachable("Higgsfield gave an answer the studio could not read.");
    const at = new Date().toISOString();
    const kept: Kept = {
      id: request.id,
      request: answer.body.request_id,
      prompt: body.prompt,
      started: at,
      state: "queued",
      error: null,
      events: [{ n: 1, at, text: "Sent to Higgsfield" }],
      finish: { cutout: request.finish?.cutout, longest: request.finish?.resize?.longest },
    };
    this.write(kept);
    return this.view(kept, 0);
  }

  async events(id: string, after: number): Promise<RenderJob> {
    const kept = this.find(id);
    if (!DONE.includes(kept.state)) {
      const { status, body } = await this.call("GET", `/requests/${encodeURIComponent(kept.request)}/status`);
      if (status === 404) throw new JobNotFound("Higgsfield no longer has this request.");
      // The job may well be fine, so a refusal here never ends it.
      if (status !== 200) throw new HostUnreachable(this.refusal(status, body).message);
      this.update(kept, body);
    }
    return this.view(kept, after);
  }

  async cancel(id: string): Promise<RenderJob> {
    const kept = this.find(id);
    if (!DONE.includes(kept.state)) {
      const { status } = await this.call("POST", `/requests/${encodeURIComponent(kept.request)}/cancel`);
      // Once it has started it can't be stopped, and is charged. The studio then waits for the end and drops the result.
      if (status !== 202 && status !== 200) return this.events(id, 0);
      this.end(kept, "cancelled", null, "Cancelled at Higgsfield");
    }
    return this.view(kept, 0);
  }

  async download(id: string, file: number): Promise<Uint8Array> {
    const kept = this.find(id);
    if (file !== 0 || !kept.url) throw new JobNotFound("No such file.");
    let data: Uint8Array;
    try {
      // The file is on another server, which must not get the key.
      const response = await fetch(kept.url, { signal: AbortSignal.timeout(120000) });
      if (response.status === 403 || response.status === 404) throw new JobNotFound("This file has expired at Higgsfield.");
      if (!response.ok) throw new Error(String(response.status));
      data = await response.bytes();
    } catch (error) {
      if (error instanceof JobNotFound) throw error;
      throw new HostUnreachable("The download from Higgsfield failed. Check the internet connection.");
    }
    return finish(data, kept.finish);
  }

  private update(kept: Kept, body: Answer) {
    const { status } = body;
    if (status === "completed") {
      const url = body.images?.[0]?.url;
      if (!url) return this.end(kept, "failed", "Higgsfield finished without a picture.");
      kept.url = url;
      return this.end(kept, "ready", null, "Done");
    }
    if (status === "nsfw")
      return this.end(
        kept,
        "failed",
        "Higgsfield refused this as unsafe content, and charged nothing. Change the description and try again.",
      );
    if (status === "failed") return this.end(kept, "failed", "Higgsfield could not make this, and charged nothing. Make it again.");
    if (status === "canceled") return this.end(kept, "cancelled", null, "Cancelled at Higgsfield");
    const state = status === "in_progress" ? "running" : "queued";
    if (state === kept.state) return;
    kept.state = state;
    this.say(kept, "Higgsfield is making it");
    this.write(kept);
  }

  private say(kept: Kept, text: string) {
    kept.events.push({ n: kept.events.length + 1, at: new Date().toISOString(), text });
  }

  private end(kept: Kept, state: RenderJob["state"], error: string | null, text = error ?? "") {
    Object.assign(kept, { state, error, ended: new Date().toISOString() });
    this.say(kept, text);
    this.write(kept);
  }

  private view(kept: Kept, after: number): RenderJob {
    const models: ModelUse[] = [{ role: "generation", model: API_MODEL }];
    const { cutout, longest } = kept.finish;
    const steps = [
      cutout ? "background cleared on this computer" : "",
      longest ? `at most ${longest} pixels on the longest side` : "",
    ].filter(Boolean);
    return {
      id: kept.id,
      state: kept.state,
      progress: { text: kept.state === "queued" ? "Waiting at Higgsfield" : "Higgsfield is making it", percent: null },
      seconds: Math.round(((kept.ended ? Date.parse(kept.ended) : Date.now()) - Date.parse(kept.started)) / 1000),
      gpu: "Higgsfield",
      error: kept.error,
      events: kept.events.filter((event) => event.n > after),
      files: kept.url ? [{ index: 0, models, prompt: kept.prompt, steps }] : [],
      result: kept.url ? { file: 0, models } : null,
    };
  }

  /** Only what is worth trying again by itself is HostUnreachable. */
  private refusal(status: number, body: Answer): Error {
    if (status === 401) return new StudioError("Higgsfield did not accept the key. Check it in Settings.");
    if (status === 403)
      return /credit|balance|fund/i.test(said(body))
        ? new StudioError(
            "Your Higgsfield API balance is too low. It is separate from a Higgsfield plan's credits. Add to it at console.higgsfield.ai, then make this again.",
          )
        : new StudioError(`Higgsfield refused this key: ${said(body)}`);
    if (status === 429) return new HostUnreachable("Higgsfield is busy right now. The studio will try again.");
    if (status === 423 || status >= 500)
      return new HostUnreachable(`Higgsfield can't make this right now (${status}). The studio will try again.`);
    return new StudioError(`Higgsfield refused the request (${status}): ${said(body)}`);
  }

  private async call(method: string, path: string, body?: object, extra: Record<string, string> = {}) {
    if (Date.now() < this.quietUntil) throw new HostUnreachable("Higgsfield is busy right now. The studio will try again.");
    let response: Response;
    let text: string;
    try {
      response = await fetch(this.api + path, {
        method,
        headers: { authorization: `Key ${this.#key}`, ...(body ? { "content-type": "application/json" } : {}), ...extra },
        body: body && JSON.stringify(body),
        signal: AbortSignal.timeout(30000),
        // The key must not travel to another address.
        redirect: "manual",
      });
      text = await response.text();
    } catch {
      throw new HostUnreachable("Higgsfield does not answer. Check the internet connection.");
    }
    if (response.status === 429)
      this.quietUntil = Date.now() + Math.min(600, Math.max(1, Number(response.headers.get("retry-after")) || 10)) * 1000;
    let answer: Answer = {};
    try {
      answer = (JSON.parse(text) ?? {}) as Answer;
    } catch {
      // A cancel has no body, and a proxy's error page is no use to the user.
    }
    return { status: response.status, body: answer };
  }

  private path = (id: string) => join(this.settings.folder, `${id.replace(/[^\w-]/g, "_")}.json`);
  private read = (id: string) => (existsSync(this.path(id)) ? (JSON.parse(readFileSync(this.path(id), "utf8")) as Kept) : null);
  private find(id: string) {
    const kept = this.read(id);
    if (!kept) throw new JobNotFound("No such job.");
    return kept;
  }
  private write(kept: Kept) {
    writeFileSync(`${this.path(kept.id)}.tmp`, JSON.stringify(kept, null, 2), { mode: 0o600 });
    renameSync(`${this.path(kept.id)}.tmp`, this.path(kept.id));
  }
}

const input = (prompt: string, type: string, aspect_ratio: string) => ({
  prompt,
  resolution: type === "image" ? "2k" : "1k",
  aspect_ratio,
  prompt_extend: false,
});

const said = ({ detail, code }: Answer) =>
  [typeof detail === "string" ? detail : JSON.stringify(detail ?? "no reason given"), code].filter(Boolean).join(", ").slice(0, 300);

/** What to draw, short enough for the model. The description is shortened first, never the rules or the wanted change. */
function words(request: RenderRequest) {
  const { type = "image", description = request.prompt, note } = request.asset ?? {};
  const rules = ASK[type] ?? "";
  const change = note ? ` ${note.trim().slice(0, 250).replace(/\.?$/, ".")}` : "";
  const room = PROMPT - rules.length - change.length - 2;
  return `${description.trim().slice(0, room).replace(/\.?$/, ".")}${change} ${rules}`;
}

function ratio(request: RenderRequest) {
  const { type, width, height } = request.asset ?? {};
  if (type !== "image") return "1:1";
  if (!width || !height) return "16:9";
  const off = (text: string) => {
    const [across, down] = text.split(":").map(Number);
    return Math.abs(Math.log(across! / down! / (width / height)));
  };
  return RATIOS.reduce((best, one) => (off(one) < off(best) ? one : best));
}
