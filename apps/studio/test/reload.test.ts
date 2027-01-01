import { afterEach, expect, test } from "bun:test";
import { openStudio } from "./browser.ts";
import { studioFixture, writePlan } from "./setup.ts";

const ends: (() => unknown)[] = [];
afterEach(async () => {
  for (const end of ends.splice(0).reverse()) await end();
});

test("new assets reload the game, or wait until the player loads them", async () => {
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

  const user = await openStudio(made.server.url);
  ends.push(() => user.page.close());
  await user.click("A walk in a forest");
  await user.until("the game", "document.querySelector('iframe')");
  const remember = () => user.page.evaluate("void (window.game = document.querySelector('iframe'))");
  const same = "window.game === document.querySelector('iframe')";
  const toggle = () => user.page.evaluate("document.querySelector('[name=auto-reload]').click()");
  const notice = "document.querySelector('[data-test=new-version]')";
  const build = async () => (await project.state()).preview!.build;
  /** Makes one more asset on the Assets tab and waits until it is in the newest version. */
  const makeOne = async (type: string) => {
    const before = await build();
    await user.click("Assets");
    await user.click(type, ".kinds");
    await user.click("Make 1 asset");
    for (let i = 0; i < 300 && (await build()) === before; i++) await Bun.sleep(100);
    while ((await project.state()).work) await Bun.sleep(100);
    expect(await build()).toBe(before + 1);
    await user.click("Play");
  };

  // Turning it off does not touch the game, and a finished asset then waits.
  await remember();
  await toggle();
  await makeOne("Sprites");
  await user.until("the notice", notice);
  expect(await user.page.evaluate<boolean>(same)).toBe(true);
  await user.picture("new-version-waits");

  await user.click("Load it now");
  await user.until("the new version", `!(${same}) && !${notice}`);
  const source = await user.page.evaluate<string>("document.querySelector('iframe').src");
  expect(source).toContain(`build=${await build()}-`);

  // The choice is still there after the page is opened again.
  await user.page.send("Page.reload");
  await user.until("the choice", "document.querySelector('[name=auto-reload]')?.checked === false && !window.game");

  // Turned on, the next asset reloads the game by itself.
  await toggle();
  await remember();
  await makeOne("Music");
  await user.until("the game to reload", `!(${same})`);
  expect(await user.page.evaluate<boolean>(`Boolean(${notice})`)).toBe(false);
  expect(user.errors).toEqual([]);
}, 240000);
