import type { Fill, LivePage } from "./form.ts";

export const FIELDS = {
  title: "Title",
  short: "Short text",
  description: "Description",
  genre: "Genre",
  tags: "Tags",
  size: "Player size",
  ai: "AI disclosure",
  cover: "Cover",
  screenshots: "Screenshots",
} as const;
export type Field = keyof typeof FIELDS;

/** A picture file and a short fingerprint of what is in it. */
export interface PictureFile {
  path: string;
  hash: string;
}

/** Everything the studio wants on the page. `size` is left out when the user doesn't set one. */
export interface Wanted extends Required<Omit<Fill, "size">> {
  size?: Fill["size"];
  cover: PictureFile | null;
  screenshots: PictureFile[];
}

/** What the studio saved last, so later edits made on itch.io can be noticed. */
export interface Saved {
  live: LivePage;
  cover: string;
  screenshots: string[];
}

export interface Change {
  field: Field;
  label: string;
  now: string;
  next: string;
  /** The page holds something the studio didn't put there. */
  edited: boolean;
}

const entity: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', nbsp: " ", apos: "'" };
const decode = (text: string) =>
  text.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (all, name: string) => {
    if (name[0] !== "#") return entity[name.toLowerCase()] ?? all;
    const code = /^#x/i.test(name) ? Number.parseInt(name.slice(2), 16) : Number(name.slice(1));
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : all;
  });

/** The words of a piece of HTML, one block per line. */
export const plain = (html: string) =>
  decode(
    html
      .replace(/<li\b[^>]*>/gi, "\n- ")
      .replace(/<\/?(p|h[1-6]|ul|ol|div|br|blockquote|pre|hr)\b[^>]*>/gi, "\n")
      .replace(/<[^>]*>/g, ""),
  )
    .split("\n")
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join("\n");

/** The words with the markup that matters, so that the same text written in another way counts as equal. */
const shape = (html: string) =>
  plain(
    html
      .replace(/<(\/?)(?:b|strong)\b[^>]*>/gi, "[$1b]")
      .replace(/<(\/?)(?:i|em)\b[^>]*>/gi, "[$1i]")
      .replace(/<(h[1-6])\b[^>]*>/gi, "<$1>[h]")
      .replace(/<a\b[^>]*href="([^"]*)"[^>]*>/gi, "[$1]"),
  );

const aiText = (ai: LivePage["ai"] | Wanted["ai"]) => {
  const kinds = [ai.graphics && "graphics", ai.sound && "sound", ai.text && "text", ai.code && "code"].filter(Boolean);
  if ("generated" in ai && ai.generated === null) return "Not answered";
  if ("generated" in ai && !ai.generated) return "No AI used";
  return `Made with AI: ${kinds.join(", ") || "nothing chosen"}${ai.note ? `\n${ai.note}` : ""}`;
};
const sizeText = (size: LivePage["size"]) => (size ? `${size.width} × ${size.height}` : "");
const count = (n: number) => `${n} ${n === 1 ? "screenshot" : "screenshots"}`;

/** Each text field as one comparable string, and as the words shown to the user. */
const VALUES: Record<Exclude<Field, "cover" | "screenshots">, { key: (page: LivePage) => string; show: (page: LivePage) => string }> = {
  title: { key: (page) => page.title.trim(), show: (page) => page.title },
  short: { key: (page) => page.short.trim(), show: (page) => page.short },
  description: { key: (page) => shape(page.description), show: (page) => plain(page.description) },
  genre: { key: (page) => page.genre.toLowerCase(), show: (page) => page.genre },
  tags: { key: (page) => [...page.tags].sort().join(), show: (page) => page.tags.join(", ") },
  size: { key: (page) => sizeText(page.size), show: (page) => sizeText(page.size) },
  ai: { key: (page) => aiText(page.ai).replace(/\s+/g, " ").trim(), show: (page) => aiText(page.ai) },
};

/** The page as it would be with the wanted values. */
const asLive = (live: LivePage, wanted: Wanted): LivePage => ({
  ...live,
  ...wanted,
  size: live.size && (wanted.size ?? live.size),
  ai: { generated: Object.values({ ...wanted.ai, note: "" }).some(Boolean), ...wanted.ai },
  cover: live.cover,
  screenshots: live.screenshots,
});

/** Every field that would change, with what is there now. */
export function compare(live: LivePage, wanted: Wanted, saved?: Saved): Change[] {
  const next = asLive(live, wanted);
  const changes: Change[] = [];
  for (const [field, { key, show }] of Object.entries(VALUES) as [keyof typeof VALUES, (typeof VALUES)["title"]][]) {
    if (key(live) === key(next)) continue;
    const empty = field === "ai" ? live.ai.generated === null : !key(live);
    // itch.io gives every new page a title and a player size, so those only count as edits once the studio has saved some.
    const edited = saved ? key(live) !== key(saved.live) : !empty && field !== "title" && field !== "size";
    changes.push({ field, label: FIELDS[field], now: show(live), next: show(next), edited });
  }
  if (wanted.cover && !(saved && saved.cover === wanted.cover.hash && saved.live.cover === live.cover))
    changes.push({
      field: "cover",
      label: FIELDS.cover,
      now: live.cover ? "A cover" : "",
      next: "The cover chosen here",
      edited: live.cover !== "" && live.cover !== saved?.live.cover,
    });
  const added = newScreenshots(live, wanted, saved);
  if (added.length)
    changes.push({
      field: "screenshots",
      label: FIELDS.screenshots,
      now: live.screenshots.length ? count(live.screenshots.length) : "",
      next: live.screenshots.length ? `${count(added.length)} added after the ones already there` : count(added.length),
      edited: live.screenshots.length > 0,
    });
  return changes;
}

/** Screenshots that still have to be uploaded. Those already on the page stay: the studio never deletes pictures on itch.io. */
export function newScreenshots(live: LivePage, wanted: Wanted, saved?: Saved): PictureFile[] {
  const there = saved?.live.screenshots.every((id) => live.screenshots.includes(id)) ? saved.screenshots : [];
  return wanted.screenshots.filter((one) => !there.includes(one.hash));
}

/** What did not stick after saving, in words for the user. */
export function missed(before: LivePage, after: LivePage, wanted: Wanted, fields: Field[], uploads: number): string[] {
  const next = asLive(after, wanted);
  return fields.flatMap((field) => {
    if (field === "cover") return after.cover && after.cover !== before.cover ? [] : ["The cover was not saved."];
    if (field === "screenshots") {
      const lost = before.screenshots.length + uploads - after.screenshots.length;
      return lost > 0 ? [`${count(lost)} of ${uploads} not saved.`] : [];
    }
    if (field === "tags") {
      const gone = wanted.tags.filter((tag) => !after.tags.includes(tag));
      const extra = after.tags.filter((tag) => !wanted.tags.includes(tag));
      return [
        ...(gone.length ? [`itch.io dropped ${gone.length === 1 ? "the tag" : "the tags"} ${gone.join(", ")}.`] : []),
        ...(extra.length ? [`itch.io kept ${extra.length === 1 ? "the tag" : "the tags"} ${extra.join(", ")}.`] : []),
      ];
    }
    const same =
      field === "description" ? plain(after.description) === plain(next.description) : VALUES[field].key(after) === VALUES[field].key(next);
    return same ? [] : [`${FIELDS[field]} did not stick. The page has: ${VALUES[field].show(after).slice(0, 200) || "nothing"}`];
  });
}
