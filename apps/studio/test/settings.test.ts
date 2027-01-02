import { afterEach, expect, test } from "bun:test";
import { openStudio } from "./browser.ts";
import { studioFixture, writePlan } from "./setup.ts";

const ends: (() => unknown)[] = [];
afterEach(async () => {
  for (const end of ends.splice(0).reverse()) await end();
});

const standing = (job: string) => `document.querySelector('[data-test=job-${job}]')?.dataset.standing`;

test("the checklist says what each kind of thing is made by, and whether it works", async () => {
  const made = await studioFixture();
  ends.push(made.clean, made.stop);
  await made.studio.removeHost();
  const user = await openStudio(made.server.url);
  ends.push(() => user.page.close());

  await user.click("Settings");
  await user.until("the agent ready", `${standing("games")} === 'ready'`);
  for (const job of ["pictures", "models", "sounds", "music", "voices", "speech"])
    expect(await user.page.evaluate<string>(standing(job))).toBe("missing");
  await user.see("You can make games now.");

  // Set up leads to the service, and the marks turn when it is connected.
  await user.click("Set up", "[data-test=job-music]");
  await user.until("WanGP", "document.querySelector('[data-test=section-wangp]').getAttribute('aria-current')");
  await user.see("Password, if WanGP asks for one");
  await made.studio.setHost({ address: "http://127.0.0.1:7860" });
  for (const job of ["pictures", "models", "sounds", "music", "voices"]) await user.until(job, `${standing(job)} === 'ready'`);
  await user.see("Everything a game needs is connected.");
  await user.see("Pictures, 3D models, sound effects, music, voices");

  // Disconnecting asks first.
  await user.click("Disconnect");
  await user.see("The address and password will be forgotten.");
  expect(made.studio.state().host).not.toBeNull();
  await user.click("Keep it");
  await user.click("Disconnect");
  await user.click("Yes, disconnect");
  await user.until("WanGP gone", `${standing("music")} === 'missing'`);
  expect(made.studio.state().host).toBeNull();
  expect(user.errors).toEqual([]);
}, 60000);

test("Settings fills the page, keeps what was being typed in the game, and is left with the browser's Back", async () => {
  const made = await studioFixture();
  ends.push(made.clean, made.stop);
  made.agent.next = ({ root }) => writePlan(root);
  const { id } = (await (await made.call("/api/projects", { description: "A fox in a forest" })).json()) as { id: string };
  const project = await made.studio.project(id);
  while ((await project.state()).work) await Bun.sleep(100);
  const user = await openStudio(made.server.url);
  ends.push(() => user.page.close());
  await user.click("A fox in a forest");
  await user.fill(".chat textarea", "Make the berries glow");

  await user.click("Settings");
  await user.until("the page", "document.querySelector('main.settings')");
  expect(await user.page.evaluate<boolean>("document.querySelector('.chat').checkVisibility()")).toBe(false);
  // What was typed in one part is kept while another is open.
  await user.click("ElevenLabs");
  await user.fill("[data-test=elevenlabs-key]", "half a key");
  await user.click("About");
  await user.see("open source under the Apache 2.0 license");
  await user.click("ElevenLabs");
  expect(await user.page.evaluate<string>("document.querySelector('[data-test=elevenlabs-key]').value")).toBe("half a key");

  await user.page.evaluate("history.back()");
  await user.until("the game again", "!document.querySelector('.settings') && document.querySelector('.chat').checkVisibility()");
  expect(await user.page.evaluate<string>("document.querySelector('.chat textarea').value")).toBe("Make the berries glow");
  expect(user.errors).toEqual([]);
}, 60000);
