import { afterEach, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { loadManifest } from "@studio/core";
import { fakeApi, KEY } from "../../../packages/render-higgsfield/test/fake-api.ts";
import { openStudio } from "./browser.ts";
import { studioFixture, writePlan } from "./setup.ts";

const ends: (() => unknown)[] = [];
afterEach(async () => {
  for (const end of ends.splice(0).reverse()) await end();
});

const SECRET = KEY.split(":")[1]!;
const search = (folder: string) =>
  readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && !entry.parentPath.includes("node_modules"))
    .filter((entry) => readFileSync(join(entry.parentPath, entry.name)).includes(SECRET));

test("pictures are made with a Higgsfield key alone, and only after the user approves", async () => {
  const api = fakeApi();
  const made = await studioFixture({ higgsfieldApi: api.url });
  ends.push(api.stop, made.clean, made.stop);
  const { studio, agent, call, secrets } = made;
  // Nothing asks first by default, but what costs money always does.
  expect(studio.settings.askBeforeMaking).not.toBe(true);
  await studio.removeHost();

  const user = await openStudio(made.server.url);
  ends.push(() => user.page.close());
  await user.click("No WanGP");
  await user.click("Higgsfield");
  await user.page.evaluate("document.querySelector('[data-test=way-key]').click()");
  await user.fill("[data-test=higgsfield-key]", "wrong:key");
  await user.click("Connect API key", "[data-test=higgsfield]");
  await user.see("does not know this key (401");
  expect(secrets.values.size).toBe(0);
  await user.fill("[data-test=higgsfield-key]", KEY);
  await user.click("Connect API key", "[data-test=higgsfield]");
  await user.see("Higgsfield accepts your key. A picture costs up to about $0.010.");
  expect([...secrets.values.values()]).toEqual([KEY]);
  await user.click("← Back to your games");
  await user.see("Higgsfield ready");

  agent.next = ({ root }) => writePlan(root);
  const { id } = (await (await call("/api/projects", { description: "A fox in a forest" })).json()) as { id: string };
  const project = await studio.project(id);
  while ((await project.state()).work) await Bun.sleep(100);
  await Bun.sleep(2500);
  expect(api.submits).toBe(0);

  await user.page.evaluate("location.reload()");
  await user.click("A fox in a forest");
  await user.click("Assets");
  await user.see("Connect WanGP to make the other 1 (music). Higgsfield charges up to about $0.010 for these.");
  await user.click("Make 1 asset");
  await user.until("the picture", `document.querySelector('[data-asset=hero] figure img')`, 40);
  expect(loadManifest(project.root).assets.find((one) => one.id === "hero")).toMatchObject({
    current: 1,
    versions: [{ provenance: { models: [{ model: "z-image/turbo" }] } }],
  });

  // The game is built again with the new picture.
  while ((await project.state()).work) await Bun.sleep(100);
  // Nothing on disk, in an answer or in what the agent was told.
  expect(search(made.folder)).toEqual([]);
  expect([await (await call("/api/state")).text(), ...agent.prompts].join("\n")).not.toContain(SECRET);
  expect(user.errors).toEqual([]);

  await call("/api/higgsfield/remove", {});
  expect(secrets.values.size).toBe(0);
  expect(studio.state()).toMatchObject({ pictures: "wangp", higgsfield: null, makes: [] });
}, 120000);
