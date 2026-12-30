import { existsSync, readdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { readJson } from "./files.ts";

/** The words on a game's store page. Nothing here belongs to one store. */
export interface PageText {
  short: string;
  /** Markdown: paragraphs, headings, lists, bold, italics and links. */
  description: string;
  genre: string;
  tags: string[];
}

export const GENRES = [
  "Action",
  "Adventure",
  "Card Game",
  "Educational",
  "Fighting",
  "Interactive Fiction",
  "Platformer",
  "Puzzle",
  "Racing",
  "Rhythm",
  "Role Playing",
  "Shooter",
  "Simulation",
  "Sports",
  "Strategy",
  "Survival",
  "Visual Novel",
  "Other",
];
export const TEXT_FIELDS = ["short", "description", "genre", "tags"] as const;
export const SHORT_LENGTH = 120; // itch.io refuses a longer short description.
export const DESCRIPTION_LENGTH = 10000;
export const TAG_COUNT = 10;

/** What has to change before this text can go on a page. Fields that are missing are not checked. */
export function pageProblems(text: Partial<PageText>): string[] {
  const problems: string[] = [];
  const { short, description, genre, tags } = text;
  if (short !== undefined) {
    if (!short.trim()) problems.push("The short text is empty.");
    if (short.length > SHORT_LENGTH) problems.push(`The short text has ${short.length} characters. Use at most ${SHORT_LENGTH}.`);
    if (/[\r\n]/.test(short)) problems.push("The short text must be one line.");
  }
  if (description !== undefined) {
    if (!description.trim()) problems.push("The description is empty.");
    if (description.length > DESCRIPTION_LENGTH)
      problems.push(`The description has ${description.length} characters. Use at most ${DESCRIPTION_LENGTH}.`);
    if (/<[a-z!/?]/i.test(description))
      problems.push("The description can't hold HTML. Write it as text, with **bold**, # headings and - lists.");
    if (/\]\(\s*(?!https?:\/\/)/i.test(description)) problems.push("Links in the description must start with https://.");
  }
  if (genre !== undefined && !GENRES.includes(genre)) problems.push(`Choose a genre from this list: ${GENRES.join(", ")}.`);
  if (tags !== undefined) {
    if (tags.length > TAG_COUNT) problems.push(`Use at most ${TAG_COUNT} tags.`);
    const bad = tags.filter((tag) => !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(tag) || tag.length > 30);
    if (bad.length) problems.push(`Tags use lowercase letters, numbers and dashes. Change: ${bad.join(", ")}.`);
  }
  return problems;
}

/** Take the text the coding agent wrote in store/page.json, and delete the file so it never ships with the game. */
export function takePageText(root: string): { text: PageText | null; problems: string[] } {
  const folder = join(root, "store");
  const path = join(folder, "page.json");
  if (!existsSync(path)) return { text: null, problems: [] };
  let value: Partial<PageText> | null;
  try {
    value = readJson(path) as Partial<PageText> | null;
  } catch {
    return { text: null, problems: ["store/page.json is not valid JSON."] };
  }
  if (
    !value ||
    typeof value.short !== "string" ||
    typeof value.description !== "string" ||
    typeof value.genre !== "string" ||
    !Array.isArray(value.tags) ||
    !value.tags.every((tag) => typeof tag === "string")
  )
    return { text: null, problems: ['store/page.json needs "short", "description", "genre" and a list of "tags".'] };
  const { short, description, genre, tags } = value as PageText;
  const text = { short: short.trim(), description: description.trim(), genre, tags: [...new Set(tags)] };
  const problems = pageProblems(text).map((problem) => `store/page.json: ${problem}`);
  if (problems.length) return { text: null, problems };
  rmSync(path);
  if (!readdirSync(folder).length) rmSync(folder, { recursive: true });
  return { text, problems: [] };
}

const safe = (text: string) => text.replace(/[&<>"]/g, (letter) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[letter]!);

const inline = (text: string): string =>
  safe(text)
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2">$1</a>')
    .replace(/\*\*([^*]+?)\*\*/g, "<strong>$1</strong>")
    .replace(/(?<![\w*])\*([^*\s][^*]*?)\*(?!\w)/g, "<em>$1</em>");

/** The description as HTML. Everything is escaped first, so the only tags are the ones written here. */
export function pageHtml(markdown: string): string {
  const blocks: string[] = [];
  let list = null as { tag: "ul" | "ol"; items: string[] } | null;
  let words: string[] = [];
  const end = () => {
    if (words.length) blocks.push(`<p>${inline(words.join(" "))}</p>`);
    if (list) blocks.push(`<${list.tag}>${list.items.map((item) => `<li>${inline(item)}</li>`).join("")}</${list.tag}>`);
    words = [];
    list = null;
  };
  for (const line of markdown.replace(/\r\n/g, "\n").split("\n")) {
    const heading = /^#{1,6}\s+(.+)$/.exec(line);
    const item = /^\s*(?:([-*+])|\d+[.)])\s+(.+)$/.exec(line);
    if (!line.trim()) end();
    else if (heading) {
      end();
      blocks.push(`<h2>${inline(heading[1]!.trim())}</h2>`);
    } else if (item) {
      const tag = item[1] ? "ul" : "ol";
      if (list?.tag !== tag) {
        end();
        list = { tag, items: [] };
      }
      list!.items.push(item[2]!.trim());
    } else if (list && /^\s/.test(line)) list.items[list.items.length - 1] += ` ${line.trim()}`;
    else {
      if (list) end();
      words.push(line.trim());
    }
  }
  end();
  return blocks.join("\n");
}
