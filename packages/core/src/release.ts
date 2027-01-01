import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { loadManifest } from "./manifest.ts";
import { defaultPolicy, findModel, releaseProblems } from "./policy.ts";
import { ENGINES, openProject } from "./project.ts";
import { type AssetType, type Manifest, type ProjectInfo, StudioError, type WebProject } from "./types.ts";

const html = (text: string) => text.replace(/[&<>"']/g, (letter) => `&#${letter.charCodeAt(0)};`);
const inUse = (manifest: Manifest) =>
  manifest.assets.flatMap((asset) => {
    const version = asset.versions.find((one) => one.n === asset.current);
    return version ? [{ asset, version }] : [];
  });

/** Credits for what is really in the build: engine, models, required notices and the user's own files. */
export function credits(root: string, project: WebProject, manifest: Manifest): string {
  const used = inUse(manifest);
  const models = new Map(
    used.flatMap(({ version }) =>
      version.provenance.models.map((one) => {
        const known = findModel(one.model);
        return [
          known?.id ?? one.model,
          { name: known?.name ?? one.model, license: known?.license ?? "license not reviewed", link: known?.link, notice: known?.notice },
        ] as const;
      }),
    ),
  );
  const library = project.engine;
  const folder = join(root, "node_modules", library);
  const license = existsSync(folder) && readdirSync(folder).find((name) => /^licen[cs]e/i.test(name));
  if (!license) throw new StudioError(`The license of ${ENGINES[library].name} was not found. Run bun install in the project.`);
  const item = (text: string, link?: string) =>
    `<li>${link ? `<a href="${html(link)}" rel="noopener">${html(text)}</a>` : html(text)}</li>`;
  const own = used.filter(({ version }) => version.provenance.source === "user");
  const generated = used.some(({ version }) => version.provenance.source === "generated");
  const notices = [...models.values()].flatMap((model) => model.notice ?? []);
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Credits: ${html(project.name)}</title>
<style>body{font:16px/1.6 system-ui;max-width:44rem;margin:3rem auto;padding:0 1.25rem;background:#14121f;color:#eeeaf8}a{color:#ffc24b}pre{white-space:pre-wrap;font-size:.8rem;color:#b9b2cf}</style></head><body>
<p><a href="./index.html">Back to the game</a></p>
<h1>${html(project.name)}</h1>
${
  generated
    ? `<p>Made with <a href="https://wangp.ai" rel="noopener">WanGP</a></p>${notices.map((notice) => `<p>${html(notice)}</p>`).join("\n")}
<h2>AI models</h2><ul>${[...models.values()].map((model) => item(`${model.name} (${model.license})`, model.link)).join("")}</ul>`
    : ""
}
${own.length ? `<h2>Other files</h2><ul>${own.map(({ asset, version }) => item(`${version.provenance.originalName ?? asset.id}: ${version.provenance.license ?? "license not given"}`)).join("")}</ul>` : ""}
<h2>${ENGINES[library].name}</h2><pre>${html(readFileSync(join(folder, license), "utf8").trim())}</pre>
</body></html>
`;
}

const KIND: Record<AssetType, string> = {
  image: "Graphics",
  sprite: "Graphics",
  texture: "Graphics",
  model: "Graphics",
  music: "Sound",
  sfx: "Sound",
  voice: "Sound",
};
const LABEL: Record<AssetType, string> = {
  image: "pictures",
  sprite: "sprites",
  texture: "textures",
  model: "3D models",
  music: "music",
  sfx: "sound effects",
  voice: "voice lines",
};

export interface AiAnswers {
  /** What was generated, or an empty string when nothing was. */
  graphics: string;
  sound: string;
  /** Whether the words in the game and on its page were written with AI. Null until the user says. */
  text: boolean | null;
  /** Always true, because an AI agent wrote it. */
  code: true;
}

/** Answers to a store's questions about AI, from the records of what is in the game. */
export function aiAnswers(manifest: Manifest, text: boolean | null = null): AiAnswers {
  const describe = (kind: string) =>
    (Object.keys(LABEL) as AssetType[])
      .flatMap((type) => {
        const made = inUse(manifest).filter(
          ({ asset, version }) => asset.type === type && KIND[type] === kind && version.provenance.source === "generated",
        );
        if (!made.length) return [];
        const names = new Set(
          made.flatMap(({ version }) => version.provenance.models.map((one) => findModel(one.model)?.name ?? one.model)),
        );
        const label = made.length === 1 && type !== "music" ? LABEL[type].slice(0, -1) : LABEL[type];
        return [`${made.length} ${label} (${[...names].join(", ")})`];
      })
      .join("; ");
  return { graphics: describe("Graphics"), sound: describe("Sound"), text, code: true };
}

const CODE = "Written by an AI coding agent under the author's direction.";

/** The answers in a few sentences, for a form's free text field. */
export function aiNote(answers: AiAnswers): string {
  return [
    answers.graphics && `Graphics: ${answers.graphics}.`,
    answers.sound && `Sound: ${answers.sound}.`,
    `Code: ${CODE}`,
    answers.text && "Text: the words in the game and on this page were written with AI.",
  ]
    .filter(Boolean)
    .join(" ");
}

/** Text for a store's AI disclosure form. */
export function disclosure(project: ProjectInfo, manifest: Manifest, text: boolean | null = null): string {
  const answers = aiAnswers(manifest, text);
  const line = (kind: string, made: string) => (made ? `- ${kind}: yes. ${made}.` : `- ${kind}: no AI-generated files.`);
  const words =
    text === null
      ? "check this yourself. Text inside the game may have been written by the coding agent."
      : text
        ? "yes. Written with AI."
        : "no AI-generated text.";
  return `AI disclosure for ${project.name}

${line("Graphics", answers.graphics)}
${line("Sound", answers.sound)}
- Code: yes. ${CODE}
- Text and story: ${words}

Before you publish on itch.io, fill in the AI disclosure section on the game's edit page with these answers.
License list reviewed: ${defaultPolicy.reviewed_by.map((one) => `${one.who}, ${one.date}`).join("; ")}.
`;
}

export interface ReleaseChecks {
  build(root: string): Promise<{ ok: boolean; error?: string }>;
  playtest(folder: string): Promise<{ ok: boolean; problems: string[] }>;
}

/** Makes a release folder that runs from any static web server. Refuses, changing nothing, if a check fails. */
export async function exportRelease(root: string, target: string, checks: ReleaseChecks, text: boolean | null = null) {
  const project = openProject(root);
  if (project.kind !== "web") throw new StudioError("A mod has its own kind of release.");
  const manifest = loadManifest(root);
  const blocked = releaseProblems(manifest.assets, project);
  if (blocked.length)
    throw new StudioError(
      `This game can't be released yet.\n${blocked.map((one) => `${one.asset}: ${one.findings.map((finding) => finding.reason).join(" ")}`).join("\n")}`,
    );
  const built = await checks.build(root);
  if (!built.ok) throw new StudioError(`The build failed: ${built.error}`);
  const work = join(dirname(target), `.export-${crypto.randomUUID()}`);
  try {
    mkdirSync(work, { recursive: true });
    cpSync(join(root, "dist"), work, { recursive: true });
    writeFileSync(join(work, "credits.html"), credits(root, project, manifest));
    const page = join(work, "index.html");
    const link = `<a href="./credits.html" style="position:fixed;right:8px;bottom:6px;z-index:10;font:12px system-ui;color:#fff;opacity:.6;text-shadow:0 0 3px #000">Credits</a>`;
    writeFileSync(page, readFileSync(page, "utf8").replace("</body>", `${link}</body>`));
    // Play the exact files that will be released.
    const played = await checks.playtest(work);
    if (!played.ok) throw new StudioError(`The release failed its playtest: ${played.problems.join(" ")}`);
    rmSync(target, { recursive: true, force: true });
    renameSync(work, target);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
  return { folder: target, disclosure: disclosure(project, manifest, text) };
}

export const isItchTarget = (text: string) => /^[a-z0-9_-]+\/[a-z0-9_-]+$/i.test(text);

/** Uploads a release with itch.io's own tool. It can only add a build: visibility and price stay as they are on itch.io. */
export async function publishToItch(folder: string, target: string, version: string, butler = "butler") {
  if (!isItchTarget(target)) throw new StudioError("Write the itch.io project as username/game.");
  if (!/^[\w.-]{1,40}$/.test(version)) throw new StudioError("Use a version such as 1.0.2.");
  if (!existsSync(join(folder, "credits.html"))) throw new StudioError("Export a release first.");
  const run = (() => {
    try {
      return Bun.spawn([butler, "push", folder, `${target}:html5`, "--userversion", version], {
        stdin: "ignore",
        stdout: "pipe",
        stderr: "pipe",
      });
    } catch {
      throw new StudioError(
        "butler, itch.io's upload tool, is not installed. Get it from https://itch.io/docs/butler/installing.html, then run: butler login",
      );
    }
  })();
  const [out, err, code] = await Promise.all([new Response(run.stdout).text(), new Response(run.stderr).text(), run.exited]);
  if (code !== 0 && /BUTLER_API_KEY|No credentials/i.test(`${err}\n${out}`))
    throw new StudioError(
      "butler, itch.io's upload tool, isn't signed in, so nothing was published. Run butler login in a terminal and sign in to itch.io in the browser it opens, then upload again.",
    );
  if (code !== 0 && /invalid game/i.test(`${err}\n${out}`))
    throw new StudioError(
      `itch.io has no game page at ${target} yet, so nothing was published. Create it at https://itch.io/game/new with the address ${target.split("/")[1]} and the kind of project set to HTML, save it as a draft, then upload again.`,
    );
  if (code !== 0)
    throw new StudioError(`itch.io did not accept the upload, so nothing was published.\n${(err || out).trim().slice(-1500)}`);
  const [user, game] = target.split("/");
  return { channel: "html5", version, link: `https://${user}.itch.io/${game}` };
}
