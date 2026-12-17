import { HostUnreachable, JobNotFound, type RenderJob, type RenderProvider, type RenderRequest } from "../src/index.ts";
import { glb, png, wav } from "./samples.ts";

const MODELS = {
  image: [{ role: "generation", model: "z_image" }],
  audio: [{ role: "generation", model: "ace_step_v1_5_turbo_lm_1_7b" }],
  "3d": [
    { role: "generation", model: "trellis2_shape" },
    { role: "texturing", model: "trellis2_texture" },
    { role: "reference image generation", model: "z_image" },
  ],
};

/** A render host in memory. Jobs finish when told to, or after `steps` looks at them. */
export class FakeProvider implements RenderProvider {
  jobs = new Map<string, RenderJob & { request: RenderRequest; looks: number }>();
  offline = false;
  loseNextReply = false;
  submits = 0;
  generated = 0;
  steps = 1;
  models: typeof MODELS.image | null = null;
  file: ((request: RenderRequest) => Uint8Array) | null = null;

  private reach() {
    if (this.offline) throw new HostUnreachable("The WanGP computer does not answer.");
  }

  private find(id: string) {
    this.reach();
    const job = this.jobs.get(id);
    if (!job) throw new JobNotFound("No such job.");
    return job;
  }

  async health() {
    this.reach();
    return { ready: true, reason: "", version: "21.33", gpu: "Fake GPU" };
  }

  async submit(request: RenderRequest) {
    this.reach();
    this.submits++;
    if (!this.jobs.has(request.id)) {
      this.generated++;
      this.jobs.set(request.id, {
        id: request.id,
        state: "queued",
        progress: null,
        seconds: 0,
        gpu: "Fake GPU",
        error: null,
        events: [],
        files: [],
        result: null,
        request,
        looks: 0,
      });
    }
    if (this.loseNextReply) {
      this.loseNextReply = false;
      throw new HostUnreachable("The connection dropped.");
    }
    return structuredClone(this.jobs.get(request.id)!);
  }

  async events(id: string, after: number) {
    const job = this.find(id);
    if (job.state === "queued" || job.state === "running") {
      job.state = "running";
      job.progress = { text: "Denoising", percent: 50 };
      job.seconds += 5;
      job.events.push({ n: job.events.length + 1, at: new Date().toISOString(), text: "Denoising" });
      if (++job.looks >= this.steps) this.finish(job);
    }
    return { ...structuredClone(job), events: job.events.filter((event) => event.n > after) };
  }

  private finish(job: RenderJob & { request: RenderRequest }) {
    const models = this.models ?? [
      ...MODELS[job.request.expect],
      ...(job.request.finish?.cutout ? [{ role: "background removal", model: "birefnet-general" }] : []),
    ];
    Object.assign(job, {
      state: "ready",
      progress: { text: "Ready", percent: 100 },
      files: [{ index: 0, models, prompt: job.request.prompt, steps: [] }],
      result: { file: 0, models },
    });
  }

  async cancel(id: string) {
    const job = this.find(id);
    if (job.state === "queued" || job.state === "running") job.state = "cancelled";
    return structuredClone(job);
  }

  async download(id: string) {
    const { request } = this.find(id);
    if (this.file) return this.file(request);
    return request.expect === "image" ? png() : request.expect === "3d" ? glb() : wav(12);
  }
}
