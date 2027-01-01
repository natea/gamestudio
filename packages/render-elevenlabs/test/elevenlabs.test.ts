import { afterEach, beforeEach, expect, setDefaultTimeout, test } from "bun:test";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  type Asset,
  buildRequest,
  check,
  defaultLimits,
  evaluateModels,
  HostUnreachable,
  inspect,
  JobNotFound,
  type ProjectInfo,
  type RenderRequest,
  StudioError,
} from "@studio/core";
import { compose, describe, ElevenLabsProvider } from "../src/elevenlabs.ts";
import { droppingServer, fakeElevenLabs, KEY, outOfCredits } from "./fake-api.ts";

const project = { id: "p", name: "Fox", intent: "commercial", confirmations: [] } as unknown as ProjectInfo;
const request = (more: Partial<Asset> = {}, note?: string): RenderRequest =>
  buildRequest(
    crypto.randomUUID(),
    {
      id: "jump",
      type: "sfx",
      purpose: "When the player jumps",
      description: "A short soft hop",
      limits: defaultLimits("sfx"),
      current: 0,
      versions: [],
      ...more,
    },
    project,
    note,
    undefined,
    [],
    "elevenlabs",
  );

// Other work on the same computer can make every step slow.
setDefaultTimeout(60000);

let api: ReturnType<typeof fakeElevenLabs>;
let folder: string;
let maker: ElevenLabsProvider;
const open = (more: object = {}) => new ElevenLabsProvider({ folder, key: KEY, api: api.url, ...more });
/** Follows a job to its end, as the studio does. */
const follow = async (id: string, from = maker) => {
  for (let tries = 0; tries < 2000; tries++) {
    const job = await from.events(id, 0);
    if (job.state !== "queued" && job.state !== "running") return job;
    await Bun.sleep(20);
  }
  throw new Error("The job did not end.");
};
beforeEach(() => {
  api = fakeElevenLabs();
  folder = mkdtempSync(join(tmpdir(), "elevenlabs-"));
  maker = open();
});
afterEach(async () => {
  api.stop();
  // A request that was still open ends now, and writes its end.
  await Bun.sleep(50);
  rmSync(folder, { recursive: true, force: true });
});

test("a sound is made once, tidied here, and cleared for a game that is sold", async () => {
  expect(await maker.health()).toMatchObject({ ready: true, plan: "creator", balance: { credits: 99000 } });
  const wanted = request();
  expect((await maker.submit(wanted)).state).toBe("queued");
  const done = await follow(wanted.id);
  expect(done).toMatchObject({ state: "ready", result: { file: 0, models: [{ role: "generation", model: "eleven_text_to_sound_v3" }] } });
  expect(evaluateModels(done.result!.models, project)).toEqual([]);
  expect(done.files[0]!.steps).toContain("silence trimmed on this computer");
  const facts = inspect(await maker.download(wanted.id, 0));
  expect(facts.format).toBe("wav");
  expect(facts.seconds).toBeCloseTo(0.54, 2);
  expect(check("sfx", facts, defaultLimits("sfx"))).toEqual([]);
  // Sending the same job again asks for nothing.
  expect((await maker.submit(wanted)).state).toBe("ready");
  expect([api.sounds, api.formats]).toEqual([1, ["wav_44100"]]);
  expect((await maker.health()).balance).toEqual({ credits: 98900 });
  expect(maker.download("unknown", 0)).rejects.toThrow(JobNotFound);
});

test("a refused key, and a key that may not read the plan, are refused with ElevenLabs' reason", async () => {
  expect(await open({ key: "wrong" }).health()).toMatchObject({
    ready: false,
    refused: true,
    reason: expect.stringContaining("Invalid API key"),
  });
  api.stop();
  expect(await maker.health()).toMatchObject({ ready: false, reason: expect.stringContaining("does not answer") });
  expect(maker.health().then((health) => health.refused)).resolves.toBeUndefined();
});

test("the free plan makes sounds only for a game that is never sold, and each file says so", async () => {
  api.subscription = { ...api.subscription, tier: "free", status: "free" };
  expect(await maker.health()).toMatchObject({ ready: true, plan: "free", nonCommercial: true, balance: { credits: 99000 } });
  expect(maker.limited).toBe(true);
  // A game that is sold, and one that does not say, get nothing, and nothing is sent.
  for (const intent of ["commercial", undefined] as const) {
    const refused = await maker.submit({ ...request(), intent }).catch((error) => error);
    expect(refused).toBeInstanceOf(StudioError);
    expect(refused.message).toContain("Nothing was sent or charged");
  }
  expect(api.sounds).toBe(0);
  const wanted = { ...request(), intent: "non-commercial" as const };
  await maker.submit(wanted);
  const done = await follow(wanted.id);
  expect(done).toMatchObject({ state: "ready", result: { models: [{ role: "generation", model: "eleven_text_to_sound_v3:free" }] } });
  // ElevenLabs is asked for the same model: only the record differs.
  expect(api.bodies[0]).toMatchObject({ model_id: "eleven_text_to_sound_v3" });
  expect(evaluateModels(done.result!.models, { ...project, intent: "non-commercial" })).toEqual([]);
  expect(evaluateModels(done.result!.models, project)[0]!.reason).toContain("paid ElevenLabs plan");
  expect(api.sounds).toBe(1);
  // On a paid plan again, the mark is gone for new sounds.
  api.subscription = { ...api.subscription, tier: "creator", status: "active" };
  expect((await maker.health()).nonCommercial).toBeUndefined();
  expect(maker.limited).toBe(false);
});

const track = (more: Partial<Asset> = {}, note?: string, info: ProjectInfo = { ...project, intent: "non-commercial" }): RenderRequest =>
  buildRequest(
    crypto.randomUUID(),
    {
      id: "theme",
      type: "music",
      purpose: "Plays all the time",
      description: "Calm forest music",
      limits: defaultLimits("music"),
      current: 0,
      versions: [],
      ...more,
    },
    info,
    note,
    undefined,
    [],
    "elevenlabs",
  );

test("a music track is asked for once as an instrumental, kept as it arrives, and fits the game", async () => {
  expect(await maker.health()).toMatchObject({ ready: true, music: true });
  const wanted = track();
  await maker.submit(wanted);
  const done = await follow(wanted.id);
  expect(done).toMatchObject({ state: "ready", result: { file: 0, models: [{ role: "generation", model: "music_v2" }] } });
  expect(api.tracks).toEqual([
    {
      prompt: "Calm forest music. Instrumental only, with no vocals. It repeats as a loop, so it has no clear start or end.",
      music_length_ms: 30000,
      model_id: "music_v2",
      force_instrumental: true,
    },
  ]);
  expect(api.formats).toEqual(["mp3_44100_128"]);
  expect(api.bodies).toEqual([]);
  expect(done.files[0]!.steps).toEqual(["MP3 as ElevenLabs made it, with its ends untouched so a loop keeps its length"]);
  const data = await maker.download(wanted.id, 0);
  const facts = inspect(data);
  expect(facts.format).toBe("mp3");
  expect(facts.seconds).toBeCloseTo(30, 0);
  expect(check("music", facts, defaultLimits("music"))).toEqual([]);
  // Nothing to confirm in a game that is never sold, and two conditions in one that is.
  expect(evaluateModels(done.result!.models, { ...project, intent: "non-commercial" })).toEqual([]);
  expect(evaluateModels(done.result!.models, project)[0]!.conditions).toHaveLength(2);
  expect((await maker.submit(wanted)).state).toBe("ready");
  expect(api.sounds).toBe(1);
});

test("a track's length follows the asset, and the wanted change is added", () => {
  expect(compose(track({ limits: { ...defaultLimits("music"), maxSeconds: 12 } })).music_length_ms).toBe(12000);
  expect(compose(track({ limits: { ...defaultLimits("music"), maxSeconds: 9000 } })).music_length_ms).toBe(30000);
  expect(compose({ ...track(), asset: { type: "music", description: "x", seconds: 5000 } }).music_length_ms).toBe(600000);
  expect(compose({ ...track(), asset: { type: "music", description: "x", seconds: 1 } }).music_length_ms).toBe(3000);
  expect(compose(track({}, "slower")).prompt).toBe(
    "Calm forest music. slower. Instrumental only, with no vocals. It repeats as a loop, so it has no clear start or end.",
  );
  expect(compose(track({ description: "a".repeat(5000) })).prompt.length).toBeLessThanOrEqual(2000);
});

test("music needs a paid plan, and the free plan is refused before anything is sent", async () => {
  api.subscription = { ...api.subscription, tier: "free", status: "free" };
  expect(await maker.health()).toMatchObject({ ready: true, music: false, nonCommercial: true });
  const refused = await maker.submit(track()).catch((error) => error);
  expect(refused).toBeInstanceOf(StudioError);
  expect(refused.message).toContain("Music at ElevenLabs needs a paid plan");
  expect(api.sounds).toBe(0);
  // A key ElevenLabs refuses makes no music either.
  api.subscription = { ...api.subscription, tier: "creator", status: "active" };
  expect(open({ key: "wrong" }).submit(track())).rejects.toThrow("ElevenLabs refused this key (401): Invalid API key");
  api.subscription = { ...api.subscription, tier: "free", status: "free" };
  await maker.health();
  // Sound effects for a game that is never sold still work on it.
  const sound = { ...request(), intent: "non-commercial" as const };
  await maker.submit(sound);
  expect((await follow(sound.id)).state).toBe("ready");
  expect(api.tracks).toEqual([]);
});

test("a track is never sent twice: a refusal, a lost connection, a timeout and a restart all end it", async () => {
  api.refuse = outOfCredits;
  const poor = track();
  await maker.submit(poor);
  expect((await follow(poor.id)).error).toContain("too few credits left for this track, and nothing was charged");
  api.refuse = () => Response.json({ detail: { status: "too_many_concurrent_requests", message: "Busy" } }, { status: 429 });
  const busy = track();
  await maker.submit(busy);
  expect((await follow(busy.id)).error).toContain("busy right now, and charged nothing");
  api.refuse = null;
  expect(api.sounds).toBe(2);

  const dropping = droppingServer();
  const lost = open({ api: dropping.url });
  const dropped = track();
  await lost.submit(dropped);
  expect((await follow(dropped.id, lost)).error).toContain("lost before the track arrived. ElevenLabs may have charged for it");
  expect(dropping.sounds).toBe(1);
  dropping.stop();

  api.hang = true;
  const hasty = open({ timeout: 300 });
  const slow = track();
  await hasty.submit(slow);
  expect((await follow(slow.id, hasty)).error).toContain("ElevenLabs may have charged for it");
  expect(api.sounds).toBe(3);

  // Still being made when the studio closed: the next studio fails it and sends nothing.
  const closing = open({ run: "before" });
  const cut = track();
  await closing.submit(cut);
  while (api.sounds < 4) await Bun.sleep(10);
  const next = open({ run: "after" });
  expect((await next.events(cut.id, 0)).error).toContain("The studio closed while ElevenLabs was making this");
  await Bun.sleep(100);
  expect(api.sounds).toBe(4);
});

test("sounds approved together read the plan once, and a busy plan check waits without failing or sending", async () => {
  const wanted = Array.from({ length: 10 }, () => request());
  await Promise.all(wanted.map((one) => maker.submit(one)));
  for (const one of wanted) expect((await follow(one.id)).state).toBe("ready");
  expect(api.sounds).toBe(10);
  // One reading before the ten, and one for the credits left after the last.
  await Bun.sleep(100);
  expect(api.plans).toBe(2);

  // ElevenLabs says there were too many requests: the sound is neither failed nor sent, and ElevenLabs is left alone for a while.
  const patient = open({ quiet: 300 });
  await patient.health();
  api.tooMany = 1;
  expect((await patient.health()).reason).toContain("ElevenLabs is busy");
  // The plan read before is still shown.
  expect(patient.seen).toMatchObject({ ready: true, plan: "creator" });
  const before = api.plans;
  const late = request();
  // Older than a reading may be, as it is when sounds are approved a while after the last check.
  Object.assign(patient, { readAt: 0 });
  expect(await patient.submit(late).catch((error) => error)).toBeInstanceOf(HostUnreachable);
  expect(api.plans).toBe(before);
  expect(api.sounds).toBe(10);
  // The studio offers it again, as it does for a maker that could not be reached.
  await Bun.sleep(350);
  expect((await patient.submit(late)).state).toBe("queued");
  expect((await follow(late.id, patient)).state).toBe("ready");
  expect(api.sounds).toBe(11);
});

test("a plan that is not active and an empty plan make nothing", async () => {
  for (const [subscription, reason] of [
    [{ tier: "free", status: "free_disabled" }, '"free_disabled"'],
    [{ tier: "creator", status: "past_due" }, '"past_due"'],
    [{ tier: "creator", status: "active", character_count: 100000 }, "no credits left"],
  ] as const) {
    api.subscription = { ...api.subscription, ...subscription };
    expect(await maker.health()).toMatchObject({ ready: false, reason: expect.stringContaining(reason) });
    expect((await maker.health()).refused).toBeUndefined();
    expect(await maker.submit(request()).catch((error) => error)).toBeInstanceOf(StudioError);
  }
  expect(api.sounds).toBe(0);
});

test("when the credits run out, the sounds behind are not sent until the user tries again", async () => {
  api.refuse = outOfCredits;
  const gate = Promise.withResolvers<void>();
  api.gate = gate.promise;
  const wanted = [request(), request(), request()];
  for (const one of wanted) await maker.submit(one);
  gate.resolve();
  const [first, second, third] = await Promise.all(wanted.map((one) => follow(one.id)));
  expect(first!.error).toContain("too few credits left for this sound, and nothing was charged");
  for (const behind of [second, third])
    expect(behind).toMatchObject({ state: "failed", error: expect.stringContaining("before this sound was sent") });
  expect(api.sounds).toBe(1);
  api.refuse = null;
  const again = request();
  await maker.submit(again);
  expect((await follow(again.id)).state).toBe("ready");
  expect(api.sounds).toBe(2);
});

test("a key without the sound effects permission is not ready until the user has it checked again", async () => {
  api.permission = false;
  const wanted = request();
  await maker.submit(wanted);
  expect(await follow(wanted.id)).toMatchObject({ state: "failed", error: expect.stringContaining('"Sound Effects" permission') });
  expect(await maker.health()).toMatchObject({ ready: false, reason: expect.stringContaining("missing the permission sound_generation") });
  expect(await maker.submit(request()).catch((error) => error)).toBeInstanceOf(StudioError);
  expect(api.sounds).toBe(1);
  maker.forget();
  expect((await maker.health()).ready).toBe(true);
});

test("a busy answer and a refused description fail without a charge, and are not sent again", async () => {
  for (const [status, said] of [
    [429, "busy right now, and charged nothing"],
    [422, "charged nothing. Change the description"],
  ] as const) {
    api.refuse = () => Response.json({ detail: { status: "refused", message: "No." } }, { status });
    const wanted = request();
    await maker.submit(wanted);
    expect(await follow(wanted.id)).toMatchObject({ state: "failed", error: expect.stringContaining(said) });
  }
  await Bun.sleep(100);
  expect(api.sounds).toBe(2);
});

test("a dropped connection, a silent server and an unknown error may have been charged, and are never sent again", async () => {
  const sent = async (at: { url: string; sounds: number }, said: string, more: object = {}) => {
    const one = open({ api: at.url, ...more });
    const wanted = request();
    await one.submit(wanted);
    const failed = await follow(wanted.id, one);
    expect(failed.state).toBe("failed");
    expect(failed.error).toContain(said);
    expect(failed.error).toContain("ElevenLabs may have charged for it");
    // Looking again, sending the same job again and a studio that starts again all leave it failed.
    await one.events(wanted.id, 0);
    await one.submit(wanted);
    expect((await open({ api: at.url, run: "after a restart" }).submit(wanted)).state).toBe("failed");
    await Bun.sleep(50);
    expect(at.sounds).toBe(1);
  };
  const dropping = droppingServer();
  await sent(dropping, "connection to ElevenLabs was lost").finally(dropping.stop);
  api.refuse = () => new Response("oops", { status: 502 });
  await sent(api, "answered with an error (502");
  api.stop();
  api = fakeElevenLabs();
  api.hang = true;
  await sent(api, "connection to ElevenLabs was lost", { timeout: 300 });
});

test("a sound being made when the studio closed is failed, and one that was never sent is sent once", async () => {
  api.hang = true;
  const [first, second] = [request(), request()];
  await maker.submit(first);
  await maker.submit(second);
  // Until the request has arrived, not only left.
  while (api.sounds < 1) await Bun.sleep(10);
  expect((await maker.events(first.id, 0)).state).toBe("running");
  expect((await maker.events(second.id, 0)).state).toBe("queued");
  expect(api.sounds).toBe(1);

  api.hang = false;
  const next = open({ run: "after a restart" });
  expect(await next.events(first.id, 0)).toMatchObject({ state: "failed", error: expect.stringContaining("The studio closed while") });
  expect((await next.events(first.id, 0)).error).toContain("may have charged");
  expect((await follow(second.id, next)).state).toBe("ready");
  expect(api.sounds).toBe(2);
});

test("a waiting sound is cancelled free of charge, and one that was sent says it may be charged", async () => {
  api.hang = true;
  const [first, second] = [request(), request()];
  await maker.submit(first);
  await maker.submit(second);
  // Until the request has arrived, not only left.
  while (api.sounds < 1) await Bun.sleep(10);
  expect((await maker.events(first.id, 0)).state).toBe("running");
  expect((await maker.cancel(second.id)).events.at(-1)!.text).toContain("Nothing was charged");
  const stopped = await maker.cancel(first.id);
  expect(stopped).toMatchObject({ state: "cancelled" });
  expect(stopped.events.at(-1)!.text).toContain("may still charge");
  await Bun.sleep(50);
  expect((await maker.events(first.id, 0)).state).toBe("cancelled");
  expect(api.sounds).toBe(1);
  expect(maker.cancel("unknown")).rejects.toThrow(JobNotFound);
});

test("a plan without WAV gets MP3 as it comes, and says so", async () => {
  api.wav = false;
  const [first, second] = [request(), request()];
  await maker.submit(first);
  const done = await follow(first.id);
  expect(done.files[0]!.steps).toEqual(["MP3 as ElevenLabs made it, not trimmed, because this plan can't have WAV"]);
  expect(check("sfx", inspect(await maker.download(first.id, 0)), defaultLimits("sfx"))).toEqual([]);
  await maker.submit(second);
  await follow(second.id);
  // The refused format was not a sound, and is not asked for again.
  expect([api.sounds, api.formats]).toEqual([2, ["wav_44100", "mp3_44100_128", "mp3_44100_128"]]);
});

test("only sound effects and music are taken", async () => {
  expect(maker.submit({ ...request(), asset: { type: "voice", description: "A greeting" } })).rejects.toThrow(
    "sound effects and music only",
  );
  await Bun.sleep(20);
  expect(api.sounds).toBe(0);
});

test("the key is not in the kept files or a printed provider", async () => {
  const wanted = request();
  await maker.submit(wanted);
  await follow(wanted.id);
  const files = readdirSync(folder).map((name) => readFileSync(join(folder, name), "latin1"));
  expect(files).toHaveLength(2);
  expect([...files, Bun.inspect(maker, { depth: 9 }), JSON.stringify(maker)].join("\n")).not.toContain(KEY);
});

test("a jump is short, an ambience is a loop as long as the asset allows, and nothing is asked for beyond 30 seconds", async () => {
  expect(describe(request())).toEqual({
    text: "A short soft hop. Only this sound, close up, with no music, voice or background noise.",
    duration_seconds: 2,
    loop: false,
    model_id: "eleven_text_to_sound_v3",
  });
  expect(describe(request({ limits: { maxBytes: 1e6, maxSeconds: 1 } })).duration_seconds).toBe(1);
  const wind = { purpose: "Looping ambience for the cave level", description: "Wind in a cave" };
  expect(describe(request(wind))).toMatchObject({
    text: "Wind in a cave. A seamless loop of only this sound, with no music or voice.",
    duration_seconds: 10,
    loop: true,
  });
  expect(describe(request({ ...wind, limits: { maxBytes: 1e7, maxSeconds: 60 } })).duration_seconds).toBe(30);
  expect(describe(request({ limits: { maxBytes: 1e6, maxSeconds: 0.2 } })).duration_seconds).toBe(0.5);
  const long = describe(request({ description: "a very long story ".repeat(100) }, "make it deeper"));
  expect(long.text.length).toBeLessThanOrEqual(450);
  expect(long.text).toContain("make it deeper. Only this sound");

  // A loop keeps its ends when it is made.
  const loop = request(wind);
  await maker.submit(loop);
  const done = await follow(loop.id);
  expect(done.files[0]!.steps).toEqual(["peak set to -3 dB"]);
  expect(inspect(await maker.download(loop.id, 0)).seconds).toBeCloseTo(1, 3);
  expect(api.bodies[0]).toMatchObject({ loop: true, duration_seconds: 10 });
});
