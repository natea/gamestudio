import { afterEach, expect, test } from "bun:test";
import { openStudio } from "./browser.ts";
import { studioFixture } from "./setup.ts";

const ends: (() => unknown)[] = [];
afterEach(async () => {
  for (const end of ends.splice(0).reverse()) await end();
});

test("the time of running work counts by itself, and the page says when the studio has gone quiet", async () => {
  const made = await studioFixture();
  ends.push(made.clean, made.stop);
  const { agent, studio, call } = made;
  let finish = () => {};
  agent.next = () => new Promise<void>((done) => (finish = done));
  ends.push(() => finish());
  const { id } = (await (await call("/api/projects", { description: "A walk in a forest" })).json()) as { id: string };
  const project = await studio.project(id);

  const user = await openStudio(made.server.url);
  ends.push(() => user.page.close());
  await user.click("A walk in a forest");
  await user.until("the work in progress", "document.querySelector('[data-test=work]')");
  const shown = () => user.page.evaluate<string>("document.querySelector('[data-test=work] .row').innerText");
  const seconds = async () => Number((await shown()).match(/(\d+) s/)![1]);
  const QUIET = "no word from the studio";
  const offline = (off: boolean) =>
    user.page.send("Network.emulateNetworkConditions", { offline: off, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });

  // The studio's answers stop. The time goes on, and for the first seconds nothing is said about it.
  await user.page.send("Network.enable");
  await offline(true);
  const start = await seconds();
  await Bun.sleep(5000);
  expect(await seconds()).toBeGreaterThanOrEqual(start + 4);
  expect(await shown()).not.toContain(QUIET);

  await user.until("the notice", `document.querySelector('[data-test=work]').innerText.includes(${JSON.stringify(QUIET)})`, 20);
  expect(await shown()).toMatch(/no word from the studio for 1\d s, still trying/);
  expect((await project.state()).work).not.toBeNull();

  // The answers come back, and the notice goes.
  await offline(false);
  await user.until("the notice gone", `!document.querySelector('[data-test=work]').innerText.includes(${JSON.stringify(QUIET)})`, 10);
  // The studio's own figure is back, a second or two behind what the page counted.
  expect(await seconds()).toBeGreaterThanOrEqual(start + 12);

  finish();
  await user.until("the work done", "!document.querySelector('[data-test=work]')");
}, 120000);
