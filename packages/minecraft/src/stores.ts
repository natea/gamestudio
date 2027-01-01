import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { StudioError } from "@studio/core";
import { curseforgeFiles } from "./guide.ts";
import type { ModRelease } from "./release.ts";

const FABRIC_API = { modrinth: "P7dR8mSH", curseforge: "fabric-api" };
const SECONDS = 120;

export interface StoreOptions {
  token: string;
  /** Tests supply the address of a stand-in. */
  api?: string;
  seconds?: number;
}

/** What came of an upload. `unknown` means the file may or may not be there, so it is never sent again by itself. */
export type Sent =
  | { state: "sent"; link: string; review: string }
  | { state: "refused"; reason: string }
  | { state: "unknown"; reason: string; link: string };

export interface ModrinthProject {
  id: string;
  slug: string;
  title: string;
  status: string;
  /** Empty when an upload may go on. */
  refused: string;
}

const headers = { "user-agent": "game-studio (mod upload)" };

/** Answers are only ever shown as text, and never with the token. */
async function said(response: Response, token: string): Promise<{ body: Record<string, unknown>; reason: string }> {
  const text = (await response.text()).slice(0, 20000);
  const body = (() => {
    try {
      return JSON.parse(text) as Record<string, unknown>;
    } catch {
      return {};
    }
  })();
  const words = String(body.description ?? body.errorMessage ?? body.message ?? "").trim();
  return { body, reason: (words || `It answered with code ${response.status}.`).replaceAll(token, "(token)").slice(0, 600) };
}

const modrinthApi = (options: StoreOptions) => (options.api ?? "https://api.modrinth.com/v2").replace(/\/$/, "");

const HIDDEN = ["draft", "private", "unlisted"];

/** Why a project can't get a mod made by an agent. Anything the studio doesn't know stops too. */
export function modrinthRefusal(status: unknown, requested: unknown): string {
  const rule =
    "Modrinth doesn't allow public pages for mods written by AI, so nothing was sent. Set the project to Unlisted on Modrinth: people with the link can still download it. Or use CurseForge.";
  if (!HIDDEN.includes(String(status))) return `This Modrinth project is ${status === "approved" ? "public" : `"${status}"`}. ${rule}`;
  if (requested !== null && requested !== undefined && !HIDDEN.includes(String(requested)))
    return `This Modrinth project asks to become ${requested === "approved" ? "public" : `"${requested}"`}. ${rule}`;
  return "";
}

/** Reads the project as it is on Modrinth now. */
export async function modrinthProject(project: string, options: StoreOptions): Promise<ModrinthProject> {
  const id = project
    .trim()
    .replace(/^https?:\/\/(www\.)?modrinth\.com\/(mod|project)\//, "")
    .replace(/[/?#].*$/, "");
  if (!/^[\w!@$()`.+,"\-']{3,64}$/.test(id)) throw new StudioError("Write the address of the Modrinth project, or the last part of it.");
  const response = await fetch(`${modrinthApi(options)}/project/${encodeURIComponent(id)}`, {
    headers: { ...headers, authorization: options.token },
    signal: AbortSignal.timeout((options.seconds ?? 20) * 1000),
  }).catch(() => {
    throw new StudioError("Modrinth did not answer, so nothing was sent. Try again later.");
  });
  if (response.status === 404)
    throw new StudioError("Modrinth shows no such project to you. Check its address, and that your token may read your projects.");
  if (response.status === 401) throw new StudioError("Modrinth refused the token. Make a new one and save it in Settings.");
  const { body, reason } = await said(response, options.token);
  if (!response.ok) throw new StudioError(`Modrinth did not show the project: ${reason}`);
  if (typeof body.id !== "string" || typeof body.slug !== "string" || typeof body.title !== "string")
    throw new StudioError("Modrinth's answer about the project could not be read, so nothing was sent.");
  return {
    id: body.id,
    slug: body.slug,
    title: body.title,
    status: String(body.status),
    refused:
      body.project_type !== undefined && body.project_type !== "mod" && body.project_type !== "project"
        ? `This Modrinth project is a ${body.project_type}, not a mod.`
        : modrinthRefusal(body.status, body.requested_status),
  };
}

const SIDES: Record<string, { modrinth: string; curseforge: string[] }> = {
  "*": { modrinth: "client_and_server", curseforge: ["Client", "Server"] },
  client: { modrinth: "client_only", curseforge: ["Client"] },
  server: { modrinth: "server_only", curseforge: ["Server"] },
};
const sides = (release: ModRelease) => SIDES[release.environment] ?? SIDES["*"]!;
const channel = (version: string) => (/-alpha/.test(version) ? "alpha" : /-(beta|rc)/.test(version) ? "beta" : "release");

/** The release's file, only when it is still the one that was tested. */
function fileOf(release: ModRelease, path: string): File {
  const data = readFileSync(path);
  if (createHash("sha512").update(data).digest("hex") !== release.sha512)
    throw new StudioError("The release's file is not the one that was tested. Make the release again.");
  return new File([data], release.file, { type: "application/java-archive" });
}

/** Sends a form once. Only an answer from the store itself counts as one. */
async function send(url: string, form: FormData, auth: Record<string, string>, options: StoreOptions) {
  try {
    const response = await fetch(url, {
      method: "POST",
      body: form,
      headers: { ...headers, ...auth },
      redirect: "error",
      signal: AbortSignal.timeout((options.seconds ?? SECONDS) * 1000),
    });
    return { response, ...(await said(response, options.token)) };
  } catch {
    return null;
  }
}

export async function uploadToModrinth(project: ModrinthProject, release: ModRelease, path: string, options: StoreOptions): Promise<Sent> {
  if (project.refused) throw new StudioError(project.refused);
  const form = new FormData();
  form.set(
    "data",
    JSON.stringify({
      project_id: project.id,
      name: `${project.title} ${release.full}`,
      version_number: release.full,
      changelog: release.changelog,
      dependencies: [{ project_id: FABRIC_API.modrinth, dependency_type: "required" }],
      game_versions: [release.minecraft],
      version_type: channel(release.version),
      loaders: ["fabric"],
      environment: sides(release).modrinth,
      featured: false,
      file_parts: ["file"],
      primary_file: "file",
    }),
  );
  form.set("file", fileOf(release, path));
  const page = `https://modrinth.com/project/${project.slug}/versions`;
  const answer = await send(`${modrinthApi(options)}/version`, form, { authorization: options.token }, options);
  if (!answer || answer.response.status >= 500 || (answer.response.ok && typeof answer.body.id !== "string"))
    return { state: "unknown", reason: "Modrinth did not say whether it got the file.", link: page };
  if (!answer.response.ok) return { state: "refused", reason: answer.reason };
  return {
    state: "sent",
    link: `https://modrinth.com/project/${project.slug}/version/${answer.body.id}`,
    review: "Modrinth may still review the project. Search doesn't show it: share its link.",
  };
}

/** After a lost answer: whether the file is on Modrinth. Null when Modrinth can't say. */
export async function findOnModrinth(project: string, release: ModRelease, options: StoreOptions): Promise<Sent | null> {
  const response = await fetch(`${modrinthApi(options)}/project/${encodeURIComponent(project)}/version`, {
    headers: { ...headers, authorization: options.token },
    signal: AbortSignal.timeout((options.seconds ?? 20) * 1000),
  }).catch(() => null);
  if (!response?.ok) return null;
  const versions = (await response.json().catch(() => null)) as { id?: string; files?: { hashes?: { sha512?: string } }[] }[] | null;
  if (!Array.isArray(versions)) return null;
  const found = versions.find((one) => one.files?.some((file) => file.hashes?.sha512 === release.sha512));
  return found
    ? {
        state: "sent",
        link: `https://modrinth.com/project/${project}/version/${found.id}`,
        review: "Found on Modrinth after its answer was lost.",
      }
    : { state: "refused", reason: "The file is not on Modrinth, so you can send it again." };
}

export async function uploadToCurseForge(
  project: { id: string; name: string },
  release: ModRelease,
  path: string,
  /** The approved file stays hidden until the user releases it on CurseForge. */
  waitForMe: boolean,
  options: StoreOptions,
): Promise<Sent> {
  if (!/^\d{1,12}$/.test(project.id))
    throw new StudioError("Write the project's number. It is on the project's page, under About Project.");
  const form = new FormData();
  form.set(
    "metadata",
    JSON.stringify({
      changelog: release.changelog,
      changelogType: "markdown",
      displayName: `${project.name} ${release.full}`,
      gameVersionNames: [release.minecraft, "Fabric", "Java 25", ...sides(release).curseforge],
      releaseType: channel(release.version),
      isMarkedForManualRelease: waitForMe,
      relations: { projects: [{ slug: FABRIC_API.curseforge, type: "requiredDependency" }] },
    }),
  );
  form.set("file", fileOf(release, path));
  const api = (options.api ?? "https://minecraft.curseforge.com/api").replace(/\/$/, "");
  const answer = await send(`${api}/projects/${project.id}/upload-file`, form, { "x-api-token": options.token }, options);
  const page = curseforgeFiles(project.id);
  if (!answer || answer.response.status >= 500 || (answer.response.ok && typeof answer.body.id !== "number"))
    return { state: "unknown", reason: "CurseForge did not say whether it got the file.", link: page };
  if (!answer.response.ok)
    return {
      state: "refused",
      reason: [401, 403].includes(answer.response.status) ? `CurseForge refused the token or the project: ${answer.reason}` : answer.reason,
    };
  return {
    state: "sent",
    link: page,
    review: waitForMe
      ? "Sent for review. After CurseForge approves it, release it there yourself."
      : "Sent for review. It goes live when CurseForge approves it.",
  };
}
