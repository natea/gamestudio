import { afterEach, expect, test } from "bun:test";
import { inspect, loadManifest } from "@studio/core";
import { png } from "../../../packages/core/test/samples.ts";
import { fakeCli } from "../../../packages/render-higgsfield/test/fake-cli.ts";
import { openStudio } from "./browser.ts";
import { studioFixture, writePlan } from "./setup.ts";

const ends: (() => unknown)[] = [];
afterEach(async () => {
  for (const end of ends.splice(0).reverse()) await end();
});

test("pictures are made with the Higgsfield plan's sign-in, after the user approves", async () => {
  // As GPT Image returns a sprite: larger than asked, background already clear.
  const files = Bun.serve({ port: 0, fetch: () => new Response(new Uint8Array(png(1200, 1200))) });
  const cli = fakeCli(`http://127.0.0.1:${files.port}/sprite.png`);
  cli.state.steps = 4;
  const made = await studioFixture({ higgsfieldCli: cli.run });
  ends.push(() => files.stop(true), made.clean, made.stop);
  const { studio, agent, call, secrets } = made;
  await studio.removeHost();

  const user = await openStudio(made.server.url);
  ends.push(() => user.page.close());
  await user.click("No WanGP");
  await user.click("Higgsfield");

  // Not signed in: the studio says what to run, and nothing changes.
  cli.state.signedIn = false;
  await user.click("Connect", "[data-test=higgsfield-plan]");
  await user.see("higgsfield auth login");
  expect(studio.state()).toMatchObject({ pictures: "wangp", higgsfieldPlan: null });

  cli.state.signedIn = true;
  await user.click("Connect", "[data-test=higgsfield-plan]");
  await user.see("Higgsfield is signed in. A picture costs about $0.037. You have 100 credits left, about $4.90.");
  expect(studio.state()).toMatchObject({ pictures: "higgsfield-plan", higgsfieldPlan: { model: "gpt_image_2_6" } });
  // Connecting is a check, not a secret.
  expect(secrets.values.size).toBe(0);

  // The cheaper model, and back.
  await user.fill("[data-test=plan-model]", "nano_banana_3");
  await user.see("A picture costs about $0.025.");
  await user.fill("[data-test=plan-model]", "gpt_image_2_6");
  await user.see("A picture costs about $0.037.");
  await user.click("← Back to your games");
  await user.see("Higgsfield ready");

  agent.next = ({ root }) => writePlan(root);
  const { id } = (await (await call("/api/projects", { description: "A fox in a forest" })).json()) as { id: string };
  const project = await studio.project(id);
  while ((await project.state()).work) await Bun.sleep(100);
  await Bun.sleep(2500);
  const creates = () => cli.state.calls.filter(([group, command]) => group === "generate" && command === "create");
  expect(creates()).toEqual([]);

  await user.page.evaluate("location.reload()");
  await user.click("A fox in a forest");
  await user.click("Assets");
  await user.see("Higgsfield charges up to about $0.037 for these.");
  await user.click("Make 1 asset");
  while (creates().length === 0) await Bun.sleep(50);
  // The job stays with the maker that has it when the choice changes.
  expect((await call("/api/pictures", { maker: "wangp" })).ok).toBe(true);
  expect(studio.state()).toMatchObject({ pictures: "wangp" });
  await user.until("the picture", `document.querySelector('[data-asset=hero] figure img')`, 40);
  expect(creates()).toHaveLength(1);
  expect(creates()[0]).toContain("gpt_image_2_6");

  const hero = loadManifest(project.root).assets.find((one) => one.id === "hero")!;
  expect(hero).toMatchObject({ current: 1, versions: [{ provenance: { models: [{ model: "gpt_image_2_6" }] } }] });
  expect(inspect(await Bun.file(`${project.root}/${hero.versions[0]!.file}`).bytes())).toMatchObject({ transparent: true });
  while ((await project.state()).work) await Bun.sleep(100);
  expect(user.errors).toEqual([]);

  await call("/api/higgsfield-plan/remove", {});
  expect(studio.state()).toMatchObject({ higgsfieldPlan: null });
}, 120000);
