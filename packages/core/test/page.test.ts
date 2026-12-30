import { expect, test } from "bun:test";
import * as core from "../src/index.ts";

const text: core.PageText = { short: "Hi", description: "A fox.", genre: "Puzzle", tags: ["first-person", "3d"] };

test("page text is limited to what a store page can hold", () => {
  expect(core.pageProblems(text)).toEqual([]);
  const bad = (changes: Partial<core.PageText>) => core.pageProblems({ ...text, ...changes }).join();
  expect(bad({ short: "" })).toContain("empty");
  expect(bad({ short: "x".repeat(151) })).toContain("151 characters");
  expect(bad({ genre: "Fun" })).toContain("Choose a genre");
  expect(bad({ tags: ["Two Words"] })).toContain("Two Words");
  expect(bad({ tags: Array.from({ length: 11 }, (_, n) => `t${n}`) })).toContain("at most 10");
  for (const description of [
    "<script>x</script>",
    '<img src=x onerror="x">',
    "</p>",
    "<!-- x -->",
    "[x](javascript:x)",
    "[x](data:text/html,x)",
  ])
    expect(bad({ description })).not.toBe("");
  expect(bad({ description: "2 < 3 and a > b" })).toBe("");
});

test("the description becomes plain HTML, with everything else escaped", () => {
  expect(core.pageHtml("A **fox** & *owl*\nsame line\n\n## Keys\n- one\n- two\n  more\n\n1. first\nend [site](https://a.b/?c=1&d=2)")).toBe(
    [
      "<p>A <strong>fox</strong> &amp; <em>owl</em> same line</p>",
      "<h2>Keys</h2>",
      "<ul><li>one</li><li>two more</li></ul>",
      "<ol><li>first</li></ol>",
      '<p>end <a href="https://a.b/?c=1&amp;d=2">site</a></p>',
    ].join("\n"),
  );
  expect(core.pageHtml('<b onclick="x">')).toBe("<p>&lt;b onclick=&quot;x&quot;&gt;</p>");
  expect(core.pageHtml('[a](https://x.y/"onclick="x)')).not.toContain('"onclick');
});

test("AI answers follow from what is in the game, and text waits for the user", () => {
  const manifest: core.Manifest = {
    version: 1,
    assets: [
      {
        id: "fox",
        type: "sprite",
        purpose: "",
        description: "",
        limits: { maxBytes: 1 },
        current: 1,
        versions: [
          {
            n: 1,
            file: "x",
            facts: { format: "png", bytes: 1 },
            provenance: { source: "generated", date: "", steps: [], models: [{ role: "generation", model: "z_image" }] },
          },
        ],
      },
    ],
  };
  const answers = core.aiAnswers(manifest);
  expect(answers).toEqual({ graphics: "1 sprite (Z-Image Turbo)", sound: "", text: null, code: true });
  expect(core.aiNote(answers)).toBe(
    "Graphics: 1 sprite (Z-Image Turbo). Code: Written by an AI coding agent under the author's direction.",
  );
  expect(core.aiNote({ ...answers, text: true })).toContain("Text: the words");
  const info = { name: "Fox" } as core.ProjectInfo;
  expect(core.disclosure(info, manifest)).toContain("check this yourself");
  expect(core.disclosure(info, manifest, false)).toContain("no AI-generated text");
  expect(core.disclosure(info, manifest, true)).toContain("- Sound: no AI-generated files.");
});
