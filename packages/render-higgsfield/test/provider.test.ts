import { afterAll, describe, expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { HostUnreachable, inspect, JobNotFound, type RenderJob, type RenderRequest, StudioError } from "@studio/core";
import { png } from "../../core/test/samples.ts";
import { failure, HiggsfieldProvider } from "../src/index.ts";
import { square } from "./fake-api.ts";
import { fakeCli } from "./fake-cli.ts";

const PNG = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3]);
const files = Bun.serve({
  port: 0,
  fetch: (request) => {
    const { pathname } = new URL(request.url);
    if (pathname === "/out.png") return new Response(PNG);
    // As GPT Image returns a sprite: larger than asked, background already clear.
    if (pathname === "/clear.png") return new Response(new Uint8Array(png(1200, 1200)));
    if (pathname === "/solid.png") return new Response(new Uint8Array(square()));
    return new Response("gone", { status: 403 });
  },
});
afterAll(() => files.stop(true));

const make = ({ file = "out.png", ...options }: { lostAfterMs?: number; file?: string } = {}) => {
  const cli = fakeCli(`${files.url}${file}`);
  const folder = mkdtempSync(join(tmpdir(), "higgsfield-"));
  const provider = new HiggsfieldProvider({
    folder,
    models: { image: "gpt_image_2_6", "3d": "hyper3d_rodin_v2_5_fast_text_to_3d" },
    run: cli.run,
    ...options,
  });
  return { cli, provider, folder };
};

const request = (extra: Partial<RenderRequest> = {}): RenderRequest => ({
  id: `job-${crypto.randomUUID()}`,
  project: "glowberry",
  prompt: 'For the game "Glowberry", make: a small orange fox.\nIt is used as: The player.',
  instructions: "Use only Z-Image Turbo.",
  expect: "image",
  finish: { cutout: true, resize: { longest: 1024 } },
  media: [{ name: "style.png", title: "style reference", data: Buffer.from(PNG).toString("base64") }],
  asset: { type: "sprite", description: "a small orange fox." },
  ...extra,
});

const follow = async (provider: HiggsfieldProvider, id: string) => {
  let job: RenderJob;
  let seen = 0;
  do {
    job = await provider.events(id, seen);
    for (const event of job.events) expect(event.n).toBeGreaterThan(seen);
    seen = job.events.at(-1)?.n ?? seen;
  } while (job.state === "queued" || job.state === "running");
  return job;
};

describe("Higgsfield provider", () => {
  test("it costs money, says what one picture costs, and has its own name for its jobs", async () => {
    const { provider, cli } = make();
    expect(provider).toMatchObject({ paid: true, maker: "higgsfield-plan" });
    // 0.75 credits at $0.049.
    expect((await provider.health()).price).toEqual({ usd: 0.037 });
    expect(cli.state.jobs).toHaveLength(0);
  });

  test("a sprite the model already cleared is only made smaller", async () => {
    const { provider } = make({ file: "clear.png" });
    const wanted = request({ finish: { cutout: true, resize: { longest: 512 } } });
    await provider.submit(wanted);
    await follow(provider, wanted.id);
    const data = await provider.download(wanted.id, 0);
    expect(inspect(data)).toMatchObject({ format: "png", transparent: true, width: 512, height: 512 });
  });

  test("a sprite that came back solid is cut out on this computer", async () => {
    const { provider } = make({ file: "solid.png" });
    const wanted = request();
    await provider.submit(wanted);
    await follow(provider, wanted.id);
    expect(inspect(await provider.download(wanted.id, 0))).toMatchObject({ format: "png", transparent: true });
  });

  test("health reports the balance in credits and dollars, and no email", async () => {
    const { provider } = make();
    const health = await provider.health();
    expect(health).toMatchObject({ ready: true, reason: "", version: "1.2.5", gpu: "Higgsfield", balance: { credits: 100, usd: 4.9 } });
    expect(JSON.stringify(health)).not.toContain("@");
  });

  test("health says how to sign in, and when the credits are gone", async () => {
    const { provider, cli } = make();
    cli.state.signedIn = false;
    expect((await provider.health()).reason).toContain("higgsfield auth login");
    cli.state.signedIn = true;
    cli.state.credits = 0;
    expect(await provider.health()).toMatchObject({ ready: false, reason: expect.stringContaining("no credits") });
  });

  test("makes a sprite once, with the style reference, transparency, and the model on the file", async () => {
    const { provider, cli } = make();
    const wanted = request();
    await provider.submit(wanted);
    const job = await follow(provider, wanted.id);
    expect(job.state).toBe("ready");
    expect(job.result).toEqual({ file: 0, models: [{ role: "generation", model: "gpt_image_2_6", weights: "aurora-img-alpha" }] });
    const create = cli.state.calls.find((call) => call[1] === "create")!;
    expect(create).toContain("--image-references");
    expect(create.join(" ")).toContain("--background transparent");
    expect(create.join(" ")).toContain("--aspect_ratio 1:1");
    expect(await provider.download(wanted.id, 0)).toEqual(PNG);
  });

  test("the same id again returns the first job and pays once", async () => {
    const { provider, cli } = make();
    const wanted = request();
    const first = await provider.submit(wanted);
    const again = await provider.submit(wanted);
    expect(again.id).toBe(first.id);
    expect(cli.state.jobs.length).toBe(1);
  });

  test("a lost answer to create is found again by its prompt, not sent twice", async () => {
    const { provider, cli } = make();
    const wanted = request();
    cli.state.loseCreateAnswer = true;
    await expect(provider.submit(wanted)).rejects.toBeInstanceOf(HostUnreachable);
    await provider.submit(wanted);
    expect(cli.state.jobs.length).toBe(1);
    expect((await follow(provider, wanted.id)).state).toBe("ready");
  });

  test("a job that never reached Higgsfield fails after a while, and is sent again on the next submit", async () => {
    const { provider, cli } = make({ lostAfterMs: 0 });
    const wanted = request();
    cli.state.offline = true;
    await expect(provider.submit(wanted)).rejects.toBeInstanceOf(HostUnreachable);
    cli.state.offline = false;
    expect(cli.state.jobs.length).toBe(0);
    await provider.submit(wanted);
    expect(cli.state.jobs.length).toBe(1);
  });

  test("a wide picture asks for a wide frame; 3D gets the object alone with the mesh settings", async () => {
    const { provider, cli } = make();
    await provider.submit(
      request({ finish: { resize: { longest: 2048 } }, asset: { type: "image", description: "title", width: 1920, height: 1080 } }),
    );
    expect(cli.state.calls.at(-1)!.join(" ")).toContain("--aspect_ratio 16:9");
    expect(cli.state.calls.at(-1)!.join(" ")).not.toContain("--background");
    await provider.submit(
      request({
        expect: "3d",
        finish: undefined,
        prompt: "First make a reference picture... TRELLIS.2",
        asset: { type: "model", description: "A cube-shaped supply crate, bright orange" },
      }),
    );
    const create = cli.state.calls.at(-1)!;
    expect(create[2]).toBe("hyper3d_rodin_v2_5_fast_text_to_3d");
    expect(create[create.indexOf("--prompt") + 1]).toBe("A cube-shaped supply crate, bright orange. One object alone, game asset.");
    expect(create).toContain("20K Triangle");
    expect(create).not.toContain("--image-references");
  });

  test("finds the job however create prints it, and still pays once", async () => {
    for (const shape of ["id", "nothing"] as const) {
      const { provider, cli } = make();
      cli.state.createShape = shape;
      const wanted = request();
      await provider.submit(wanted);
      await provider.submit(wanted);
      expect(cli.state.jobs.length).toBe(1);
      expect((await follow(provider, wanted.id)).state).toBe("ready");
    }
  });

  test("sounds are refused: they stay with WanGP", async () => {
    const { provider } = make();
    await expect(provider.submit(request({ expect: "audio" }))).rejects.toThrow("WanGP");
  });

  test("not enough credits is a clear refusal, and the next try sends it again", async () => {
    const { provider, cli } = make();
    const wanted = request();
    cli.state.createError = "Error: not enough credits (403)";
    await expect(provider.submit(wanted)).rejects.toThrow("enough credits");
    await provider.submit(wanted);
    expect(cli.state.jobs.length).toBe(1);
  });

  test("429 is retried later, not reported as a refusal", async () => {
    const { provider, cli } = make({ lostAfterMs: 0 });
    cli.state.createError = "Error: 429 Too Many Requests: account_queue_full";
    await expect(provider.submit(request())).rejects.toBeInstanceOf(HostUnreachable);
  });

  test("nsfw and failed jobs fail with what to do, and say nothing was charged", async () => {
    for (const [finish, text] of [
      ["nsfw", "unsafe"],
      ["failed", "could not make"],
    ]) {
      const { provider, cli } = make();
      cli.state.finish = finish!;
      const wanted = request();
      await provider.submit(wanted);
      const job = await follow(provider, wanted.id);
      expect(job.state).toBe("failed");
      expect(job.error).toContain(text!);
      expect(job.error).toContain("nothing was charged");
      expect(job.files).toEqual([]);
    }
  });

  test("an expired file asks for the job to be made again", async () => {
    const { provider, cli } = make();
    cli.state.file = `${files.url}expired.png`;
    const wanted = request();
    await provider.submit(wanted);
    await follow(provider, wanted.id);
    await expect(provider.download(wanted.id, 0)).rejects.toThrow("expired");
    await expect(provider.download(wanted.id, 0)).rejects.toBeInstanceOf(JobNotFound);
  });

  test("cancel stops waiting and warns that it may still be charged", async () => {
    const { provider, cli } = make();
    cli.state.steps = 99;
    const wanted = request();
    await provider.submit(wanted);
    const job = await provider.cancel(wanted.id);
    expect(job.state).toBe("cancelled");
    expect(job.events.at(-1)!.text).toContain("may still finish");
    expect((await provider.events(wanted.id, 0)).state).toBe("cancelled");
  });

  test("an unknown job is not found", async () => {
    const { provider } = make();
    await expect(provider.events("nope", 0)).rejects.toBeInstanceOf(JobNotFound);
  });

  test("CLI messages become messages a user can act on", () => {
    expect(failure("Error: unauthorized (401)")).toBeInstanceOf(StudioError);
    expect(failure("Error: dial tcp: i/o timeout")).toBeInstanceOf(HostUnreachable);
    expect(failure("Error: 503 Service Unavailable")).toBeInstanceOf(HostUnreachable);
    expect(failure("Error: something odd").message).toContain("something odd");
  });
});
