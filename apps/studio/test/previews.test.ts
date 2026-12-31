import { afterEach, expect, test } from "bun:test";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { loadManifest } from "@studio/core";
import { openStudio } from "./browser.ts";
import { studioFixture } from "./setup.ts";

const ends: (() => unknown)[] = [];
afterEach(async () => {
  for (const end of ends.splice(0).reverse()) await end();
});

test("a preview loads when it is near the screen, not when the page opens", async () => {
  const made = await studioFixture();
  ends.push(made.clean, made.stop);
  const { agent, provider, studio, call } = made;
  provider.steps = 1;
  await studio.setHost({ address: "http://127.0.0.1:7860" });
  const MANY = 40;
  const plan = Array.from({ length: MANY }, (_, n) => ({
    id: `tree-${n}`,
    type: "sprite",
    purpose: `Tree ${n}`,
    description: "A pine tree, side view",
  }));
  agent.next = ({ root }) => writeFileSync(join(root, "assets/plan.json"), JSON.stringify(plan));
  const { id } = (await (await call("/api/projects", { description: "A walk in a forest" })).json()) as { id: string };
  const project = await studio.project(id);
  for (let i = 0; i < 900 && loadManifest(project.root).assets.filter((asset) => asset.current).length < MANY; i++) await Bun.sleep(100);
  while ((await project.state()).work) await Bun.sleep(100);

  const user = await openStudio(made.server.url, { width: 1280, height: 600 });
  ends.push(() => user.page.close());
  await user.click("A walk in a forest");
  await user.click("Assets");
  const count = (selector: string) => user.page.evaluate<number>(`document.querySelectorAll(${JSON.stringify(selector)}).length`);
  await user.until("the first pictures", "document.querySelector('[data-asset=tree-0] figure img')");
  await Bun.sleep(1500);
  // The first screens are ready, the far end of the list has not been asked for.
  const shown = await count(".versions img");
  expect(shown).toBeGreaterThan(2);
  expect(shown).toBeLessThan(MANY);
  expect(await count(".versions [data-waiting]")).toBe(MANY - shown);
  expect(await count(`[data-asset=tree-${MANY - 1}] [data-waiting]`)).toBe(1);

  // A picture one screen below the last one shown was loaded ahead of the scroll.
  const below = await user.page.evaluate<number>(
    "[...document.querySelectorAll('.versions img')].filter((one) => one.getBoundingClientRect().top > innerHeight).length",
  );
  expect(below).toBeGreaterThan(0);

  await user.page.evaluate(`document.querySelector('[data-asset=tree-${MANY - 1}]').scrollIntoView()`);
  await user.until("the last picture", `document.querySelector('[data-asset=tree-${MANY - 1}] figure img')`);
  expect(user.errors).toEqual([]);
}, 240000);
