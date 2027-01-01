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
import { type Finish, finish } from "./sound.ts";

const API = "https://api.elevenlabs.io";
/** The only ElevenLabs model on the studio's reviewed list. */
export const MODEL = "eleven_text_to_sound_v3";
/** How a file records that the same model made it on the free plan, which the reviewed list allows only in games that are not sold. */
export const FREE_MODEL = `${MODEL}:free`;
/** The only music model on the reviewed list. Always named: ElevenLabs' own default is a model it is removing. */
export const MUSIC_MODEL = "music_v2";
const MUSIC_ONLY_PAID =
  "Music at ElevenLabs needs a paid plan: the free plan has no access to it. Nothing was sent or charged. Upgrade at elevenlabs.io, or set music back to WanGP in Settings.";
/** ElevenLabs takes no more than this in a description. */
const TEXT = 450;
const WAV = "wav_44100";
const MP3 = "mp3_44100_128";
const DONE: RenderJob["state"][] = ["ready", "failed", "cancelled"];
/** Plans that are paid for. Any other status but the free plan's, known or not, makes no sounds. */
const PAID = ["active", "trialing"];
const FREE_ONLY =
  'This key is on ElevenLabs\' free plan, which allows non-commercial use only, and this game is marked as one you sell. Nothing was sent or charged. Use a key from a paid ElevenLabs plan, or set the game to "Never sell it" on its Release tab.';
const LOOP = /\b(loop(s|ed|ing)?|ambien(ce|t)|repeat(s|ed|ing)?)\b/i;
/** Jobs carry this, so a job that was being made when the studio closed is told apart from one being made now. */
const RUN = crypto.randomUUID();
/** How long a reading of the plan serves the sounds approved after it, so ten approved at once ask ElevenLabs once. */
const FRESH = 15000;
/** How long ElevenLabs is left alone after it says there were too many requests. */
const QUIET = 20000;
const BUSY = "ElevenLabs is busy and could not show your plan just now. Nothing was sent or charged. The studio tries again by itself.";
const UNSURE = "ElevenLabs may have charged for it. Check the credits left in Settings, then make it again if you still want it.";

export interface ElevenLabsSettings {
  /** Where this studio keeps each job and its finished file. The key is never written here. */
  folder: string;
  key: string;
  /** Tests can supply an address, shorter waits, and a name for this run of the studio. */
  api?: string;
  timeout?: number;
  quiet?: number;
  run?: string;
}

interface Kept {
  id: string;
  run: string;
  started: string;
  ended?: string;
  state: RenderJob["state"];
  error: string | null;
  events: RenderJob["events"];
  body: ReturnType<typeof describe>;
  /** A music track, which is asked for elsewhere and kept as it arrives. */
  music?: ReturnType<typeof compose>;
  /** Made on the free plan, so only for a game that is not sold. */
  free?: true;
  finish: Finish;
  /** The finished file's name, next to this record. */
  file?: string;
  steps?: string[];
}

interface Answer {
  detail?: { status?: string; message?: string } | string;
  tier?: string;
  status?: string;
  character_count?: number;
  character_limit?: number;
}

/**
 * Makes sound effects with the user's own ElevenLabs key, which is billed from that plan's credits.
 * ElevenLabs answers a request with the sound itself and can't be asked about it afterwards, so nothing is ever sent twice.
 */
export class ElevenLabsProvider implements RenderProvider {
  readonly maker = "elevenlabs";
  readonly paid = true;
  /** Private at run time as well, so printing this object can't show it. */
  #key: string;
  private api: string;
  private run: string;
  /** One sound at a time, so a refusal can stop the ones behind it before they are sent. */
  private waiting: string[] = [];
  private sending = false;
  private stops = new Map<string, AbortController>();
  /** This plan was refused WAV, so MP3 is asked for from then on. */
  private noWav = false;
  /** Why a sound was refused, when asking about the plan can't show it: the key may not make sound effects. */
  private blocked = "";
  /** The plan as it was last read: before each sound is sent and after each one ends, so the credits left stay current. */
  seen: HostHealth | null = null;
  private readAt = 0;
  private reading: Promise<HostHealth> | null = null;
  private quietUntil = 0;

  /** On the free plan, sounds are made only for games that are not sold. */
  get limited() {
    return this.seen?.nonCommercial === true;
  }

  constructor(private settings: ElevenLabsSettings) {
    this.#key = settings.key;
    this.settings = { ...settings, key: "" };
    this.api = settings.api ?? API;
    this.run = settings.run ?? RUN;
    mkdirSync(settings.folder, { recursive: true, mode: 0o700 });
  }

  /** Reads the plan, which is free. */
  async health(): Promise<HostHealth> {
    try {
      return await this.plan(true);
    } catch (error) {
      if (!(error instanceof HostUnreachable)) throw error;
      const now = { ready: false, reason: error.message, version: "", gpu: "" };
      // A plan that was read before is still the user's plan while ElevenLabs is busy for a moment.
      if (!(error.message === BUSY && this.seen?.plan !== undefined)) this.seen = now;
      return now;
    }
  }

  /** The user changed something at ElevenLabs and wants the key tried again. */
  forget() {
    this.blocked = "";
  }

  /**
   * The plan as ElevenLabs has it. A reading a few seconds old serves unless a new one is asked for, and readings under way are shared,
   * because ElevenLabs refuses a burst of them.
   */
  private async plan(fresh = false): Promise<HostHealth> {
    if (!fresh && this.seen && Date.now() - this.readAt < FRESH) return this.seen;
    if (Date.now() < this.quietUntil) throw new HostUnreachable(BUSY);
    this.reading ??= this.look().finally(() => {
      this.reading = null;
    });
    this.seen = await this.reading;
    this.readAt = Date.now();
    return this.seen;
  }

  private async look(): Promise<HostHealth> {
    const { status, body } = await this.call("/v1/user/subscription");
    const not = (reason: string, more: Partial<HostHealth> = {}): HostHealth => ({ ready: false, reason, version: "", gpu: "", ...more });
    if (status === 401)
      return code(body) === "missing_permissions"
        ? not(
            `ElevenLabs knows this key, but the key may not read your plan (${said(body)}). Give it access to "User" as well as "Sound Effects", so the studio can check the plan without spending credits.`,
            { refused: true },
          )
        : not(`ElevenLabs refused this key (401): ${said(body)}`, { refused: true });
    if (status === 429 || status >= 500) {
      // Not a fault of the key or the plan, and gone in a moment: whoever asked waits, and nothing fails.
      this.quietUntil = Date.now() + (this.settings.quiet ?? QUIET);
      throw new HostUnreachable(BUSY);
    }
    if (status !== 200) return not(`ElevenLabs answered with an error (${status}): ${said(body)}`);
    const plan = String(body.tier ?? "");
    const credits = Math.max(0, Number(body.character_limit) - Number(body.character_count)) || 0;
    const state = String(body.status ?? "");
    // Music is for paid plans only.
    const known = { gpu: "ElevenLabs", plan, balance: { credits }, music: plan !== "free" && PAID.includes(state) };
    // Either one saying so is enough: a free plan must never pass for a paid one.
    const free = plan === "free" || state.startsWith("free");
    if (state !== "free" && !PAID.includes(state))
      return not(`ElevenLabs says this plan's status is "${state}", not active. Sounds are made once the plan is active.`, known);
    const limit = free ? { nonCommercial: true as const } : {};
    if (!credits)
      return not("Your ElevenLabs plan has no credits left. Add some at elevenlabs.io, then check again.", { ...known, ...limit });
    if (this.blocked) return not(this.blocked, { ...known, ...limit });
    return { ready: true, reason: "", version: "", ...known, ...limit };
  }

  async submit(request: RenderRequest): Promise<RenderJob> {
    if (this.read(request.id)) return this.events(request.id, 0);
    const music = request.asset?.type === "music";
    if (request.asset?.type !== "sfx" && !music)
      throw new StudioError("ElevenLabs makes sound effects and music only here. Voices, pictures and 3D models are made elsewhere.");
    // Free, and nothing has been sent yet: the plan must allow sounds in this game at the moment each one is asked for.
    const health = await this.plan();
    if (!health.ready) throw new StudioError(health.reason);
    if (music && !health.music) throw new StudioError(MUSIC_ONLY_PAID);
    // Only a game that says it is not sold gets a sound from the free plan.
    if (health.nonCommercial && request.intent !== "non-commercial") throw new StudioError(FREE_ONLY);
    const body = describe(request);
    const at = new Date().toISOString();
    const kept: Kept = {
      id: request.id,
      run: this.run,
      started: at,
      state: "queued",
      error: null,
      events: [{ n: 1, at, text: "Waiting to be sent to ElevenLabs" }],
      body,
      ...(music ? { music: compose(request) } : {}),
      ...(health.nonCommercial ? { free: true as const } : {}),
      finish: {
        trim: !body.loop && request.finish?.audio?.trim !== false,
        peakDb: request.finish?.audio?.peak_db ?? -3,
        maxBytes: request.asset?.maxBytes,
      },
    };
    this.write(kept);
    this.waiting.push(kept.id);
    void this.work();
    return this.view(kept, 0);
  }

  async events(id: string, after: number): Promise<RenderJob> {
    return this.view(this.current(this.find(id)), after);
  }

  async cancel(id: string): Promise<RenderJob> {
    const kept = this.current(this.find(id));
    if (kept.state === "queued") {
      this.waiting = this.waiting.filter((one) => one !== id);
      this.end(kept, "cancelled", null, "Cancelled before it was sent. Nothing was charged.");
    } else if (kept.state === "running") {
      this.end(kept, "cancelled", null, "Stopped waiting. ElevenLabs may still charge for this sound.");
      this.stops.get(id)?.abort();
    }
    return this.view(kept, 0);
  }

  async download(id: string, file: number): Promise<Uint8Array> {
    const kept = this.find(id);
    const path = kept.file && join(this.settings.folder, kept.file);
    if (file !== 0 || !path || !existsSync(path)) throw new JobNotFound("No such file.");
    return new Uint8Array(readFileSync(path));
  }

  /** A job from before the studio last closed: one that was sent may have been charged, and one that was not is sent now. */
  private current(kept: Kept) {
    if (kept.run === this.run || DONE.includes(kept.state)) return kept;
    if (kept.state === "running") this.end(kept, "failed", `The studio closed while ElevenLabs was making this. ${UNSURE}`);
    else {
      kept.run = this.run;
      this.write(kept);
      this.waiting.push(kept.id);
      void this.work();
    }
    return kept;
  }

  private async work() {
    if (this.sending) return;
    this.sending = true;
    try {
      // A sound whose record can't be written must not stop the ones behind it.
      for (let id = this.waiting.shift(); id; id = this.waiting.shift()) await this.send(id).catch((error) => console.error(error));
    } finally {
      this.sending = false;
    }
  }

  /** The one request this job ever gets. Whatever goes wrong after it has left, it is not sent again. */
  private async send(id: string) {
    const kept = this.read(id);
    if (kept?.state !== "queued") return;
    kept.state = "running";
    this.say(kept, "Sent to ElevenLabs");
    // On disk before it leaves, so a studio that closes now knows afterwards that this may have been charged.
    this.write(kept);
    const stop = new AbortController();
    this.stops.set(id, stop);
    try {
      let format = kept.music || this.noWav ? MP3 : WAV;
      let got = await this.ask(kept, format, stop.signal);
      if (
        !kept.music &&
        format === WAV &&
        got.status !== 200 &&
        /output.?format|\bwav|\bpcm/i.test(`${code(got.body)} ${said(got.body)}`)
      ) {
        // A refusal of the format is not a charge, and says so itself. Nothing else is ever asked for twice.
        this.noWav = true;
        format = MP3;
        got = await this.ask(kept, format, stop.signal);
      }
      if (stop.signal.aborted) return;
      if (got.status !== 200) return this.refuse(kept, got.status, got.body);
      if (!got.data.length) return this.end(kept, "failed", `ElevenLabs sent an empty file. ${UNSURE}`);
      const made = kept.music
        ? { data: got.data, steps: ["MP3 as ElevenLabs made it, with its ends untouched so a loop keeps its length"] }
        : format === WAV
          ? finish(got.data, kept.finish)
          : { data: got.data, steps: ["MP3 as ElevenLabs made it, not trimmed, because this plan can't have WAV"] };
      kept.file = `${name(id)}.${format === WAV ? "wav" : "mp3"}`;
      kept.steps = made.steps;
      writeFileSync(join(this.settings.folder, kept.file), made.data, { mode: 0o600 });
      this.end(kept, "ready", null, "Done");
    } catch {
      // Cancelled: its end is already written.
      if (stop.signal.aborted) return;
      this.end(kept, "failed", `The connection to ElevenLabs was lost before the ${kept.music ? "track" : "sound"} arrived. ${UNSURE}`);
    } finally {
      this.stops.delete(id);
      // The credits left, once the sounds approved together are through.
      if (!this.waiting.length) void this.health();
    }
  }

  private async ask(kept: Kept, format: string, stop: AbortSignal) {
    // A track of some minutes takes ElevenLabs minutes to make.
    const patience = this.settings.timeout ?? (kept.music ? 600000 : 180000);
    const response = await fetch(`${this.api}${kept.music ? "/v1/music" : "/v1/sound-generation"}?output_format=${format}`, {
      method: "POST",
      headers: { "xi-api-key": this.#key, "content-type": "application/json" },
      body: JSON.stringify(kept.music ?? kept.body),
      signal: AbortSignal.any([stop, AbortSignal.timeout(patience)]),
      // A connection of its own. On one that was used before, Bun sends the request a second time by itself when the
      // connection closes during the answer, and ElevenLabs would charge for both.
      keepalive: false,
      // The key must not travel to another address.
      redirect: "manual",
    });
    const data = await response.bytes();
    return { status: response.status, data, body: response.status === 200 ? {} : parse(new TextDecoder().decode(data)) };
  }

  /** ElevenLabs said no. Most refusals are certain not to have been charged, and say so. */
  private refuse(kept: Kept, status: number, body: Answer) {
    const why = code(body);
    const what = kept.music ? "track" : "sound";
    if (status === 402 || /quota|credit/i.test(why)) {
      this.end(
        kept,
        "failed",
        `Your ElevenLabs plan has too few credits left for this ${what}, and nothing was charged. Add credits at elevenlabs.io, then make it again.`,
      );
      return this.drop(
        "ElevenLabs ran out of credits before this sound was sent, so nothing was charged. Add credits, then make it again.",
      );
    }
    if (why === "missing_permissions" && kept.music)
      // Sound effects may still be allowed, so only this track stops.
      return this.end(
        kept,
        "failed",
        `This key may not make music (${said(body)}). Give it access to "Music" at elevenlabs.io, then make it again. Nothing was charged.`,
      );
    if (why === "missing_permissions") {
      this.blocked = `This key may not make sound effects (${said(body)}). Give it the "Sound Effects" permission at elevenlabs.io, then check it again in Settings.`;
      this.end(kept, "failed", `${this.blocked} Nothing was charged.`);
      return this.drop(`${this.blocked} This sound was not sent.`);
    }
    if (status === 401) {
      this.end(kept, "failed", `ElevenLabs refused the key (${said(body)}), and nothing was charged. Check it in Settings.`);
      return this.drop("ElevenLabs refused the key before this sound was sent, so nothing was charged. Check the key in Settings.");
    }
    if (status === 400 || status === 422)
      return this.end(
        kept,
        "failed",
        `ElevenLabs refused this request (${status}: ${said(body)}), and charged nothing. Change the description and make it again.`,
      );
    if (status === 429) return this.end(kept, "failed", "ElevenLabs is busy right now, and charged nothing. Make it again in a minute.");
    this.end(kept, "failed", `ElevenLabs answered with an error (${status}: ${said(body)}). ${UNSURE}`);
  }

  /** Sounds that were waiting behind a refusal are not sent. */
  private drop(reason: string) {
    for (const id of this.waiting.splice(0)) {
      const kept = this.read(id);
      if (kept?.state === "queued") this.end(kept, "failed", reason);
    }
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
    const models: ModelUse[] = [{ role: "generation", model: kept.music?.model_id ?? (kept.free ? FREE_MODEL : kept.body.model_id) }];
    return {
      id: kept.id,
      state: kept.state,
      progress: { text: kept.state === "queued" ? "Waiting to be sent to ElevenLabs" : "ElevenLabs is making it", percent: null },
      seconds: Math.round(((kept.ended ? Date.parse(kept.ended) : Date.now()) - Date.parse(kept.started)) / 1000),
      gpu: "ElevenLabs",
      error: kept.error,
      events: kept.events.filter((event) => event.n > after),
      files: kept.file ? [{ index: 0, models, prompt: kept.music?.prompt ?? kept.body.text, steps: kept.steps ?? [] }] : [],
      result: kept.file ? { file: 0, models } : null,
    };
  }

  private async call(path: string) {
    let response: Response;
    let text: string;
    try {
      response = await fetch(this.api + path, {
        headers: { "xi-api-key": this.#key },
        signal: AbortSignal.timeout(30000),
        redirect: "manual",
      });
      text = await response.text();
    } catch {
      throw new HostUnreachable("ElevenLabs does not answer. Check the internet connection.");
    }
    return { status: response.status, body: parse(text) };
  }

  private path = (id: string) => join(this.settings.folder, `${name(id)}.json`);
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

const name = (id: string) => id.replace(/[^\w-]/g, "_");

function parse(text: string): Answer {
  try {
    return (JSON.parse(text) ?? {}) as Answer;
  } catch {
    // A proxy's error page is no use to the user.
    return {};
  }
}

const code = ({ detail }: Answer) => (typeof detail === "object" ? (detail?.status ?? "") : "");
const said = ({ detail }: Answer) =>
  (typeof detail === "string" ? detail : (detail?.message ?? detail?.status ?? "no reason given")).slice(0, 300);

/**
 * What ElevenLabs is asked for. A sound that repeats is asked for as a loop, as long as the asset allows; any other is short.
 * The description is shortened first, never the rules or the wanted change.
 */
export function describe(request: RenderRequest) {
  const { description = request.prompt, purpose = "", note, maxSeconds } = request.asset ?? {};
  const loop = LOOP.test(`${purpose} ${description} ${note ?? ""}`);
  const rules = loop
    ? "A seamless loop of only this sound, with no music or voice."
    : "Only this sound, close up, with no music, voice or background noise.";
  const change = note ? ` ${note.trim().slice(0, 150).replace(/\.?$/, ".")}` : "";
  const room = TEXT - rules.length - change.length - 2;
  const seconds = loop ? (maxSeconds ?? 10) : Math.min(2, maxSeconds ?? 2);
  return {
    text: `${description.trim().slice(0, room).replace(/\.?$/, ".")}${change} ${rules}`,
    duration_seconds: Math.min(30, Math.max(0.5, seconds)),
    loop,
    model_id: MODEL,
  };
}

/**
 * What ElevenLabs is asked for when it is music: an instrumental of the length the studio asks every maker for.
 * ElevenLabs has no setting for a loop, so the description asks for one.
 */
export function compose(request: RenderRequest) {
  const { description = request.prompt, note, seconds = 30, maxSeconds = 600 } = request.asset ?? {};
  const rules = "Instrumental only, with no vocals. It repeats as a loop, so it has no clear start or end.";
  const change = note ? ` ${note.trim().slice(0, 300).replace(/\.?$/, ".")}` : "";
  return {
    prompt: `${description
      .trim()
      .slice(0, 2000 - rules.length - change.length - 2)
      .replace(/\.?$/, ".")}${change} ${rules}`,
    music_length_ms: Math.round(Math.min(600, maxSeconds, Math.max(3, seconds)) * 1000),
    model_id: MUSIC_MODEL,
    force_instrumental: true,
  };
}
