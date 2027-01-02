import type { StudioState } from "./api.ts";

type Choice = Pick<StudioState, "pictures" | "sounds" | "music">;

const list = (words: string[]) => (words.length > 1 ? `${words.slice(0, -1).join(", ")} and ${words.at(-1)}` : (words[0] ?? ""));

/** What a project needs WanGP for, and what other services make. A mod only has pictures made. */
export function wangpFor({ pictures, sounds, music }: Choice, isMod: boolean): { waits: string; others: string } {
  const jobs: [string, string][] = [["pictures", pictures]];
  if (!isMod) jobs.push(["sound effects", sounds], ["music", music], ["voices", "wangp"], ["3D models", "wangp"]);
  const named = (mine: boolean) => list(jobs.filter(([, maker]) => (maker === "wangp") === mine).map(([name]) => name));
  return { waits: named(true), others: named(false) };
}
