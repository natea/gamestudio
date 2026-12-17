/** Writes docs/render-costs.md from the jobs the studio recorded: bun scripts/render-costs.ts <project folder> [...] */
import { readFileSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { costSummary, type JobRecord } from "../packages/core/src/index.ts";

const folders = process.argv.slice(2);
if (!folders.length) throw new Error("Name at least one project folder.");
const seconds = (value: number) => (value >= 100 ? `${Math.round(value / 6) / 10} min` : `${Math.round(value)} s`);
const middle = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor((values.length - 1) / 2)] ?? 0;
const table = (head: string[], rows: string[][]) =>
  [head, head.map(() => "---"), ...rows].map((row) => `| ${row.join(" | ")} |`).join("\n");

const parts = folders.map((folder) => {
  const jobs = JSON.parse(readFileSync(join(folder, ".studio/jobs.json"), "utf8")) as JobRecord[];
  const types = [...new Set(jobs.map((job) => job.type))];
  const byType = types.map((type) => {
    const mine = jobs.filter((job) => job.type === type);
    const ready = mine.filter((job) => job.state === "ready");
    const count = (state: string) => mine.filter((job) => job.state === state).length;
    return [
      type,
      String(new Set(ready.map((job) => job.asset)).size),
      String(mine.length),
      String(count("quarantined")),
      String(count("failed") + count("cancelled")),
      ready.length ? seconds(middle(ready.map((job) => job.seconds))) : "-",
      seconds(mine.reduce((sum, job) => sum + job.seconds, 0)),
    ];
  });
  const ready = jobs.filter((job) => job.state === "ready");
  const total = jobs.reduce((sum, job) => sum + job.seconds, 0);
  if (Math.abs(total - costSummary(jobs).seconds) > 0.1) throw new Error("The studio's own cost summary gives another total.");
  const used = ready.reduce((sum, job) => sum + job.seconds, 0);
  const rows = ready.map((job) => [
    job.asset,
    String(job.version ?? "-"),
    seconds(job.seconds),
    [...new Set(job.models.map((one) => one.model.replace(/^lora:(.*)\.safetensors$/, "$1 (add-on)")))].join(", "),
  ]);
  return `## ${basename(folder)}

${table(["Type", "Assets made", "Jobs", "Held back for license", "Failed or cancelled", "Typical time", "Total time"], byType)}

${seconds(total)} of render time in ${jobs.length} jobs, of which ${seconds(used)} went into files that could be used. GPU: ${[...new Set(jobs.map((job) => job.gpu).filter(Boolean))].join(", ")}.

### Files that could be used

${table(["Asset", "Version", "Time", "Models"], rows)}`;
});

const page = join(import.meta.dir, "../docs/render-costs.md");
let notes = "";
try {
  notes = readFileSync(page, "utf8").split("<!-- notes -->")[1] ?? "";
} catch {
  // First run.
}
writeFileSync(
  page,
  `# Render costs

Made by \`scripts/render-costs.ts\` from the studio's recorded jobs. "Typical time" is the median of the jobs whose file could be used. Times include Deepy's thinking and model loading, not waiting in line.

${parts.join("\n\n")}

<!-- notes -->${notes || "\n"}`,
);
console.log(`Wrote ${page}`);
