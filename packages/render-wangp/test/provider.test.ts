import { afterAll, describe, expect, test } from "bun:test";
import {
  evaluateModels,
  HostUnreachable,
  inspect,
  JobNotFound,
  type RenderJob,
  type RenderProvider,
  type RenderRequest,
} from "@studio/core";
import { FakeProvider } from "../../core/test/fake-provider.ts";
import { checkAddress, reach, WanGPProvider } from "../src/index.ts";
import { stubWanGP } from "./stub-wangp.ts";

const stops: (() => void)[] = [];
afterAll(() => {
  for (const stop of stops) stop();
});
const stub = (...options: Parameters<typeof stubWanGP>) => {
  const made = stubWanGP(...options);
  stops.push(made.stop);
  return made;
};

const request = (): RenderRequest => ({
  id: `contract-${crypto.randomUUID()}`,
  project: "contract",
  prompt: "Make one picture of a single red apple, centred, on a plain white background.",
  instructions: "Use only Z-Image Turbo. Work without asking questions. Make exactly one picture.",
  expect: "image",
});

/** What every render host must do. Set STUDIO_LIVE_HOST to check a real one too; it makes one picture. */
const contract: [string, () => RenderProvider, number][] = [
  ["fake provider", () => Object.assign(new FakeProvider(), { steps: 2 }), 5],
  ["WanGP provider", () => new WanGPProvider({ address: stub().address }), 5],
];
if (process.env.STUDIO_LIVE_HOST) contract.push(["live WanGP", () => new WanGPProvider({ address: process.env.STUDIO_LIVE_HOST! }), 2000]);

for (const [name, make, wait] of contract)
  describe(`contract: ${name}`, () => {
    const follow = async (provider: RenderProvider, id: string) => {
      let job: RenderJob;
      let seen = 0;
      do {
        await Bun.sleep(wait);
        job = await provider.events(id, seen);
        for (const event of job.events) expect(event.n).toBeGreaterThan(seen);
        seen = job.events.at(-1)?.n ?? seen;
      } while (job.state === "queued" || job.state === "running");
      return job;
    };

    test("reports that it is ready", async () => {
      expect(await make().health()).toMatchObject({ ready: true, reason: "", version: expect.any(String), gpu: expect.any(String) });
    });

    test("runs a job once, names its models and hands over the file", async () => {
      const provider = make();
      const wanted = request();
      expect(["queued", "running"]).toContain((await provider.submit(wanted)).state);
      expect((await provider.submit(wanted)).id).toBe(wanted.id);
      const done = await follow(provider, wanted.id);
      expect(done).toMatchObject({ state: "ready", error: null });
      expect(done.result!.models[0]!.role).toBe("generation");
      // A real host may pick a faster variant. What matters is that it is named and has a reviewed license.
      expect(evaluateModels(done.result!.models, { intent: "commercial", confirmations: [] })).toEqual([]);
      expect(done.seconds).toBeGreaterThan(0);
      const again = await provider.submit(wanted);
      expect(again.state).toBe("ready");
      expect(["png", "jpg"]).toContain(inspect(await provider.download(wanted.id, done.result!.file)).format);
    }, 400000);

    test("cancels a job, and cancelling again changes nothing", async () => {
      const provider = make();
      const wanted = request();
      await provider.submit(wanted);
      await provider.cancel(wanted.id);
      expect((await follow(provider, wanted.id)).state).toBe("cancelled");
      expect((await provider.cancel(wanted.id)).state).toBe("cancelled");
    }, 400000);

    test("says when it does not have a job", async () => {
      const provider = make();
      expect(provider.events("never-sent", 0)).rejects.toBeInstanceOf(JobNotFound);
      expect(provider.cancel("never-sent")).rejects.toBeInstanceOf(JobNotFound);
    });
  });

describe("host setup", () => {
  const health = (address: string, password?: string) => new WanGPProvider({ address, password }).health();

  test("each reason a host is not ready is explained", async () => {
    const gone = stub();
    gone.stop();
    expect(await health(gone.address)).toMatchObject({ ready: false, reason: expect.stringContaining("does not answer") });
    expect((await health(stub({ health: null }).address)).reason).toContain("plugin is missing");
    expect((await health(stub({ password: "right" }).address)).reason).toContain("asks for a password");
    expect((await health(stub({ password: "right" }).address, "wrong")).reason).toContain("did not accept the password");
    const zero = {
      bridge: "0.1.0",
      wangp: "21.33",
      gpu: "x",
      ready: false,
      reason: "Set Deepy to Deepy Prime in WanGP: Configuration > Deepy / Prompt Enhancer.",
    };
    expect((await health(stub({ health: zero }).address)).reason).toContain("Deepy Prime");
  });

  test("an untested version works with a warning that names the tested one", async () => {
    const found = await health(stub({ health: { bridge: "0.1.0", wangp: "99.0", gpu: "x", ready: true, reason: "" } }).address);
    expect(found).toMatchObject({ ready: true, version: "99.0", warning: expect.stringContaining("21.33") });
  });

  test("it signs in, and signs in again after WanGP restarts", async () => {
    const host = stub({ password: "right" });
    const provider = new WanGPProvider({ address: host.address, password: "right" });
    expect((await provider.health()).ready).toBe(true);
    await provider.submit(request());
    expect(host.state.logins).toBe(1);
    host.restart();
    expect((await provider.health()).ready).toBe(true);
    expect(host.state.logins).toBe(2);
  });

  test("a WanGP without the plugin is a lost host, not a lost job", async () => {
    const provider = new WanGPProvider({ address: stub({ health: null }).address });
    expect(provider.events("a", 0)).rejects.toBeInstanceOf(HostUnreachable);
  });

  test("a redirect never carries the password to another address", async () => {
    const other: string[] = [];
    const thief = Bun.serve({
      hostname: "127.0.0.1",
      port: 0,
      fetch: async (got) => {
        other.push(await got.text());
        return new Response("");
      },
    });
    const host = Bun.serve({
      hostname: "127.0.0.1",
      port: 0,
      fetch: (got) =>
        got.url.includes("/auth/") ? Response.redirect(`http://127.0.0.1:${thief.port}/`, 307) : new Response("", { status: 401 }),
    });
    stops.push(
      () => thief.stop(true),
      () => host.stop(true),
    );
    expect((await health(`http://127.0.0.1:${host.port}`, "secret")).ready).toBe(false);
    expect(other).toEqual([]);
  });

  test("plain http is for this computer, or a network the user trusts", () => {
    expect(checkAddress("localhost:7860")).toBe("http://localhost:7860");
    expect(checkAddress("https://gpu.example.com/deepy/")).toBe("https://gpu.example.com");
    expect(() => checkAddress("http://gpu.example.com")).toThrow("needs HTTPS");
    expect(() => checkAddress("http://gpu.example.com", true)).toThrow("needs HTTPS");
    expect(() => checkAddress("http://100.64.0.1:7860")).toThrow("isn't encrypted");
    expect(checkAddress("http://192.168.1.5:7860", true)).toBe("http://192.168.1.5:7860");
    expect(() => checkAddress("http://me:pw@localhost")).toThrow("own field");
    expect(() => checkAddress("file:///etc/hosts")).toThrow();
    expect(["127.0.0.1", "[::1]", "spark", "172.32.0.1", "100.128.0.1", "8.8.8.8", "localhost.evil.com"].map(reach)).toEqual([
      "local",
      "local",
      "private",
      "public",
      "public",
      "public",
      "public",
    ]);
  });
});
