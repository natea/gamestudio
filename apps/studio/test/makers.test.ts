import { afterEach, expect, test } from "bun:test";
import { fakeCli } from "../../../packages/render-higgsfield/test/fake-cli.ts";
import { wangpFor } from "../src/ui/makers.ts";
import { openStudio } from "./browser.ts";
import { modStudio } from "./mod-setup.ts";

const ends: (() => unknown)[] = [];
afterEach(async () => {
  for (const end of ends.splice(0).reverse()) await end();
});

test("WanGP is only waited for by what it makes in this project", () => {
  const services = { pictures: "higgsfield-plan", sounds: "elevenlabs", music: "wangp" } as const;
  expect(wangpFor(services, true)).toEqual({ waits: "", others: "pictures" });
  expect(wangpFor(services, false)).toEqual({ waits: "music, voices and 3D models", others: "pictures and sound effects" });
  const wangp = { pictures: "wangp", sounds: "wangp", music: "wangp" } as const;
  expect(wangpFor(wangp, true)).toEqual({ waits: "pictures", others: "" });
  expect(wangpFor(wangp, false).others).toBe("");
});

test("the Assets tab speaks up for WanGP only where WanGP has something to make", async () => {
  const cli = fakeCli("http://127.0.0.1:1/none.png");
  const made = await modStudio({ hostSeconds: 0.1, higgsfieldCli: cli.run });
  ends.push(made.clean, made.stop);
  await made.studio.setHost({ address: "http://127.0.0.1:7860" });
  await made.mod();
  const web = await made.studio.create({ description: "A fox in a forest" });
  await made.settled(web.id);
  made.provider.offline = true;
  const user = await openStudio(made.server.url);
  ends.push(() => user.page.close());
  await user.click("Fox whistle");
  await user.click("Assets", "[role=tablist]");
  await user.see("The WanGP computer does not answer");
  expect(await user.text()).not.toContain("wait for WanGP");

  cli.state.signedIn = true;
  await made.studio.setPlan("gpt_image_2_6");
  await user.until("no warning", "!document.querySelector('[data-test=host-status]')");
  await user.see("This mod uses only Minecraft's own pictures");
  await user.picture("assets-mod-no-wangp");

  await user.click("← All games");
  await user.click("A fox in a forest");
  await user.click("Assets", "[role=tablist]");
  await user.see("Only sound effects, music, voices and 3D models wait for WanGP. Other services make the pictures.");
  await user.picture("assets-game-no-wangp");
  expect(user.errors).toEqual([]);
}, 60000);
