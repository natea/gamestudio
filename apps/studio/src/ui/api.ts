import type { OpenProject } from "../project.ts";
import type { Studio } from "../studio.ts";

export type ProjectState = Awaited<ReturnType<OpenProject["state"]>>;
/** `secure` is the studio's HTTPS address, when it has one. */
export type StudioState = ReturnType<Studio["state"]> & { secure: string | null };
export type AssetState = ProjectState["assets"][number];

// The token arrives after the # of the studio's link, so it is never sent in an address.
const fromLink = location.hash.slice(1);
if (fromLink) {
  localStorage.setItem("token", fromLink);
  history.replaceState(null, "", location.pathname);
}
// Kept in this browser, so a bookmark of the bare address works too.
const token = localStorage.getItem("token") ?? "";
const headers = { "x-studio-token": token };

/** The same studio at its secure address, which needs the key again: a browser keeps it for each address. */
export const secureLink = (address: string) => `${address}#${token}`;

/** Takes the key from a studio link and starts the page again with it. */
export function openLink(link: string) {
  const key = link.trim().split("#").pop();
  if (!key) return;
  localStorage.setItem("token", key);
  history.replaceState(null, "", location.pathname);
  location.reload();
}
// Opening the link in a tab that already shows the studio changes only the part after the #, which does not load the page again.
addEventListener("hashchange", () => openLink(location.hash));

async function answer<T>(response: Response): Promise<T> {
  const body = (await response.json().catch(() => ({ error: "The studio gave an unreadable answer." }))) as T & { error?: string };
  if (!response.ok) throw new Error(body.error ?? "Something went wrong.");
  return body;
}

const reach = (path: string, options: RequestInit = {}) =>
  fetch(`/api/${path}`, { ...options, headers: { ...headers, ...options.headers } }).catch(() => {
    throw new Error("The studio has stopped. Start it again, then open its link.");
  });

export const get = async <T>(path: string) => answer<T>(await reach(path));
export const post = async <T = object>(path: string, body: object = {}) =>
  answer<T>(await reach(path, { method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json" } }));
/** Something to say while this page goes away. Nobody waits for the answer. */
export const sayLast = (path: string, body: object) =>
  void reach(path, { method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json" }, keepalive: true }).catch(
    () => {},
  );
export const upload = async (path: string, file: File) => answer(await reach(path, { method: "POST", body: file }));
export const speech = async (recording: Blob) => answer<{ text: string }>(await reach("speech", { method: "POST", body: recording }));

/** Files need the token too, so they are fetched and shown from memory. */
export async function fileUrl(path: string, type: string): Promise<string> {
  const response = await reach(path);
  if (!response.ok) throw new Error("This file is missing.");
  return URL.createObjectURL(new Blob([await response.arrayBuffer()], { type }));
}
