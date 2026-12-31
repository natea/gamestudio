import type { Runner } from "../src/index.ts";

interface Job {
  id: string;
  job_type: string;
  status: string;
  created_at: string;
  result_url: string | null;
  params: { prompt: string; model?: string };
  looks: number;
}

/** The Higgsfield CLI in memory. Jobs finish after `steps` looks, with the status in `finish`. */
export function fakeCli(file = "http://127.0.0.1:1/missing.png") {
  const jobs: Job[] = [];
  const state = {
    jobs,
    calls: [] as string[][],
    credits: 100,
    steps: 2,
    finish: "completed",
    signedIn: true,
    /** Error text for the next create, as the CLI would print it. */
    createError: "",
    /** How create prints the job: as the CLI did with --wait, or with only its id. */
    createShape: "list" as "list" | "id" | "nothing",
    /** Make the job, then lose the answer. */
    loseCreateAnswer: false,
    offline: false,
    file,
  };
  const ok = (value: unknown) => ({ code: 0, out: JSON.stringify(value), err: "" });
  const bad = (err: string) => ({ code: 1, out: "", err });
  const view = ({ looks: _, ...job }: Job) => job;
  const run: Runner = async (args) => {
    state.calls.push(args);
    if (state.offline) return bad('Error: Post "https://fnf.higgsfield.ai": dial tcp: lookup fnf.higgsfield.ai: no such host');
    if (!state.signedIn) return bad("Error: not logged in. Run `higgsfield auth login`.");
    const [group, command, ...rest] = args;
    if (group === "version") return { code: 0, out: "higgsfield 1.2.5 (40af5c2) built 2026-12-21T11:21:39Z\n", err: "" };
    if (group === "account") return ok({ credits: state.credits, email: "someone@example.com", subscription_plan_type: "plus" });
    if (group === "generate" && command === "cost") return ok({ credits: rest[0] === "nano_banana_3" ? 0.5 : 0.75 });
    if (group === "generate" && command === "create") {
      if (state.createError) {
        const err = state.createError;
        state.createError = "";
        return bad(err);
      }
      const at = (flag: string) => rest[rest.indexOf(flag) + 1]!;
      const job: Job = {
        id: crypto.randomUUID(),
        job_type: rest[0]!,
        status: "queued",
        created_at: new Date().toISOString(),
        result_url: null,
        params: { prompt: at("--prompt"), ...(rest[0] === "gpt_image_2_6" ? { model: "aurora-img-alpha" } : {}) },
        looks: 0,
      };
      jobs.push(job);
      state.credits -= 0.75;
      if (state.loseCreateAnswer) {
        state.loseCreateAnswer = false;
        return bad("Error: read tcp: connection reset by peer");
      }
      if (state.createShape === "id") return ok({ job_ids: [job.id], message: "queued" });
      if (state.createShape === "nothing") return ok({ message: "queued" });
      return ok([view(job)]);
    }
    if (group === "generate" && command === "get") {
      const job = jobs.find((one) => one.id === rest[0]);
      if (!job) return bad("Error: job not found (404)");
      job.looks++;
      if (job.status === "queued" || job.status === "in_progress") {
        job.status = job.looks >= state.steps ? state.finish : "in_progress";
        if (job.status === "completed") job.result_url = state.file;
      }
      return ok(view(job));
    }
    if (group === "generate" && command === "list") return ok(jobs.map(view).reverse());
    return bad(`Error: unknown command ${args.join(" ")}`);
  };
  return { run, state };
}
