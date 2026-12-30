import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  type Asset,
  buildRequest,
  evaluateModels,
  HostUnreachable,
  inspect,
  JobNotFound,
  type ProjectInfo,
  type RenderRequest,
  StudioError,
} from "@studio/core";
import { png } from "../../core/test/samples.ts";
import { HiggsfieldApiProvider } from "../src/api.ts";
import { finish } from "../src/picture.ts";
import { fakeApi, KEY, square } from "./fake-api.ts";

const project = { id: "p", name: "Fox", intent: "commercial", confirmations: [] } as unknown as ProjectInfo;
const asset = (type: Asset["type"], more: Partial<Asset> = {}): Asset => ({
  id: "hero",
  type,
  purpose: "The player",
  description: "A brave orange fox, side view",
  limits: { maxBytes: 1e7 },
  current: 0,
  versions: [],
  ...more,
});
const request = (type: Asset["type"] = "sprite", note?: string, more: Partial<Asset> = {}): RenderRequest =>
  buildRequest(crypto.randomUUID(), asset(type, more), project, note, { name: "style.png", data: new Uint8Array([1]) });

let api: ReturnType<typeof fakeApi>;
let folder: string;
let maker: HiggsfieldApiProvider;
beforeEach(() => {
  api = fakeApi();
  folder = mkdtempSync(join(tmpdir(), "higgsfield-api-"));
  maker = new HiggsfieldApiProvider({ folder, key: KEY, api: api.url });
});
afterEach(() => {
  api.stop();
  rmSync(folder, { recursive: true, force: true });
});

test("a good key is ready with a price, and a bad one is refused", async () => {
  expect(await maker.health()).toMatchObject({ ready: true, price: { usd: 0.01 } });
  const bad = new HiggsfieldApiProvider({ folder, key: "no:no", api: api.url });
  expect(await bad.health()).toMatchObject({ ready: false, refused: true });
  api.stop();
  expect(await maker.health()).toMatchObject({ ready: false, reason: expect.stringContaining("does not answer") });
});

test("a sprite is made, cut out here, and cleared for a game that is sold", async () => {
  const wanted = request();
  expect((await maker.submit(wanted)).state).toBe("queued");
  expect((await maker.events(wanted.id, 0)).state).toBe("running");
  const done = await maker.events(wanted.id, 0);
  expect(done).toMatchObject({ state: "ready", result: { file: 0 } });
  expect(evaluateModels(done.result!.models, project)).toEqual([]);
  expect(inspect(await maker.download(wanted.id, 0))).toMatchObject({ format: "png", transparent: true, width: 100 });
  expect(api.keyAtFiles).toBe(false);
});

test("the prompt fits the model and keeps the rules and the change", async () => {
  await maker.submit(request("sprite", "with a red scarf", { description: "a very long story ".repeat(100) }));
  await maker.submit(request("image", undefined, { limits: { maxBytes: 1e7, maxWidth: 1080, maxHeight: 1920 } }));
  const [sprite, picture] = [...api.requests.values()].map((one) => one.body);
  expect((sprite!.prompt as string).length).toBeLessThanOrEqual(800);
  expect(sprite!.prompt).toContain("with a red scarf. One subject alone");
  expect(sprite!.prompt).not.toContain("style reference");
  expect(sprite).toMatchObject({ aspect_ratio: "1:1", resolution: "1k" });
  expect(picture).toMatchObject({ aspect_ratio: "9:16", resolution: "2k" });
});

test("a lost answer never pays twice", async () => {
  const wanted = request();
  api.loseNextAnswer = true;
  expect(maker.submit(wanted)).rejects.toThrow(HostUnreachable);
  await Bun.sleep(50);
  await maker.submit(wanted);
  // The same job after a restart is not even sent.
  await new HiggsfieldApiProvider({ folder, key: KEY, api: api.url }).submit(wanted);
  expect([api.requests.size, api.submits]).toEqual([1, 2]);
});

test("an empty balance, a refusal and a full queue each say what to do", async () => {
  api.refuse = Response.json({ detail: "not_enough_credits" }, { status: 403 });
  expect(await maker.submit(request()).catch((error) => error)).toMatchObject({
    message: expect.stringContaining("API balance is too low"),
  });
  api.finish = "nsfw";
  api.steps = 1;
  const wanted = request();
  await maker.submit(wanted);
  expect(await maker.events(wanted.id, 0)).toMatchObject({ state: "failed", error: expect.stringContaining("charged nothing") });
  api.refuse = Response.json({ detail: { code: "account_queue_full" } }, { status: 429, headers: { "retry-after": "30" } });
  const { submits } = api;
  for (let again = 0; again < 2; again++) expect(await maker.submit(request()).catch((error) => error)).toBeInstanceOf(HostUnreachable);
  // The second try waited as asked instead of calling again.
  expect(api.submits).toBe(submits + 1);
});

test("a waiting job is cancelled, and a started one runs on", async () => {
  const [first, second] = [request(), request()];
  await maker.submit(first);
  expect((await maker.cancel(first.id)).state).toBe("cancelled");
  await maker.submit(second);
  api.started = true;
  expect((await maker.cancel(second.id)).state).toBe("running");
  expect(maker.cancel("unknown")).rejects.toThrow(JobNotFound);
});

test("what this way can't do is refused before anything is sent", async () => {
  expect(maker.submit({ ...request(), expect: "audio" })).rejects.toThrow(StudioError);
  const withPicture = buildRequest("x", asset("sprite"), project, "like this", undefined, [{ name: "a.png", data: new Uint8Array([1]) }]);
  expect(maker.submit(withPicture)).rejects.toThrow("can't look at pictures");
  await Bun.sleep(20);
  expect(api.submits).toBe(0);
});

test("the key is not in the kept files or a printed provider", async () => {
  await maker.submit(request());
  const files = readdirSync(folder).map((name) => readFileSync(join(folder, name), "utf8"));
  expect(files).toHaveLength(1);
  expect([...files, Bun.inspect(maker, { depth: 9 }), JSON.stringify(maker)].join("\n")).not.toContain("test-secret-value");
});

test("finishing shrinks, and leaves a file it can't read alone", () => {
  expect(inspect(finish(square(), { cutout: true, longest: 40 }))).toMatchObject({ width: 40, height: 40, transparent: true });
  expect(inspect(finish(square(), { longest: 50 }))).toMatchObject({ width: 50, transparent: false });
  const flat = finish(png(64, 64, true), { cutout: true });
  expect(inspect(flat).transparent).toBe(false);
  const other = new Uint8Array([0xff, 0xd8, 1, 2, 3]);
  expect(finish(other, { cutout: true })).toBe(other);
});
