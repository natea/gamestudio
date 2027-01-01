import { afterEach, expect, test } from "bun:test";
import { openStudio } from "./browser.ts";
import { studioFixture, writePlan } from "./setup.ts";

const ends: (() => unknown)[] = [];
afterEach(async () => {
  for (const end of ends.splice(0).reverse()) await end();
});

test("the assets can be narrowed to one type", async () => {
  const made = await studioFixture();
  ends.push(made.clean, made.stop);
  const { agent, studio, call } = made;
  agent.next = ({ root }) => writePlan(root);
  const { id } = (await (await call("/api/projects", { description: "A walk in a forest" })).json()) as { id: string };
  const project = await studio.project(id);
  while ((await project.state()).work) await Bun.sleep(100);

  const user = await openStudio(made.server.url);
  ends.push(() => user.page.close());
  await user.click("A walk in a forest");
  await user.click("Assets");
  const listed = () => user.page.evaluate<string[]>("[...document.querySelectorAll('.asset')].map((one) => one.dataset.asset)");
  const pressed = () => user.page.evaluate<string>("document.querySelector('.kinds [aria-pressed=true]').innerText.trim()");
  await user.until("the types", "document.querySelector('[data-test=kinds]')");
  expect(await user.page.evaluate<string>("document.querySelector('[data-test=kinds]').innerText.replace(/\\s+/g, ' ').trim()")).toBe(
    "Show All 3 Sprites 1 Music 1 Sound effects 1",
  );
  expect((await listed()).sort()).toEqual(["hero", "jump", "theme"]);

  await user.click("Sound effects", ".kinds");
  expect(await listed()).toEqual(["jump"]);
  expect(await pressed()).toStartWith("Sound effects");

  await user.click("All", ".kinds");
  expect((await listed()).length).toBe(3);
  expect(user.errors).toEqual([]);
}, 120000);

test("with one type shown, the button makes that type only", async () => {
  const made = await studioFixture();
  ends.push(made.clean, made.stop);
  const { agent, provider, studio, call } = made;
  provider.steps = 1;
  await studio.setHost({ address: "http://127.0.0.1:7860" });
  await studio.setLimits({ askBeforeMaking: true });
  agent.next = ({ root }) => writePlan(root);
  const { id } = (await (await call("/api/projects", { description: "A walk in a forest" })).json()) as { id: string };
  const project = await studio.project(id);
  while ((await project.state()).work) await Bun.sleep(100);
  expect(provider.submits).toBe(0);

  const user = await openStudio(made.server.url);
  ends.push(() => user.page.close());
  await user.click("A walk in a forest");
  await user.click("Assets");
  const button = () => user.page.evaluate<string>("document.querySelector('[data-test=generate]').innerText.trim()");
  await user.until("the button", "document.querySelector('[data-test=generate]')");
  // More than the sprite alone can be made here, so the sprite alone is the choice at work.
  expect(await button()).toMatch(/^Make [23] assets$/);
  await user.click("Sprites", ".kinds");
  expect(await button()).toBe("Make 1 asset");

  await user.click("Make 1 asset");
  const asset = async (name: string) => (await project.state()).assets.find((one) => one.id === name)!;
  for (let i = 0; i < 300 && !(await asset("hero")).current; i++) await Bun.sleep(100);
  while ((await project.state()).work) await Bun.sleep(100);
  expect((await asset("hero")).current).toBe(1);
  expect(provider.submits).toBe(1);
  for (const name of ["theme", "jump"]) {
    expect((await asset(name)).job).toBeFalsy();
    expect((await asset(name)).versions).toEqual([]);
  }
  expect(user.errors).toEqual([]);
}, 120000);
